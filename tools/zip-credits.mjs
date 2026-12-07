// Gives every model UnsanctionedMagic authored a download ZIP and puts a Credits.txt with the
// catalogue credits into each of them. Other entries are copied byte for byte.
// A model without a ZIP gets downloads/<id>.zip with its MDX files, listed in downloadOptions
// (not downloadPack, so adding it does not count as a model update for Update me emails).
//   node tools/zip-credits.mjs [--site dist] [--check]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const CREDITS_NAME='Credits.txt';
const OWNER='UnsanctionedMagic';
const SITE='https://www.lowpolyworks.com';
const nameOf=author=>typeof author==='string'?author:author?.name||'';
export const ownModel=model=>(model.authors||[]).some(author=>nameOf(author)===OWNER);
const zipPaths=model=>[...new Set([model.downloadPack,...(model.downloadOptions||[]).map(option=>option.path)].filter(file=>/\.zip$/i.test(file||'')))];

// ZIP path -> the authored models it is downloaded from.
export function creditedZips(catalogue){
 const zips=new Map();
 for(const model of catalogue)if(ownModel(model))for(const file of zipPaths(model)){
  if(!zips.has(file))zips.set(file,[]);
  zips.get(file).push(model);
 }
 return zips;
}

const block=model=>{
 const lines=['Authors: '+(model.authors||[]).map(nameOf).filter(Boolean).join(', ')];
 const credits=String(model.credits||'').replace(/\r\n?/g,'\n').trim();
 if(credits)lines.push('','Credits',...credits.split('\n').map(line=>line.trimEnd()));
 const links=(model.creditLinks||[]).filter(link=>link?.text&&link?.url);
 if(links.length)lines.push('','Links',...links.map(link=>link.text+' - '+link.url));
 return lines.join('\n');
};

export function creditsText(models){
 const groups=new Map();
 for(const model of models){
  const key=block(model);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(model);
 }
 const parts=['By '+OWNER+' / www.lowpolyworks.com'];
 for(const [text,group] of groups)parts.push(group.map(model=>model.name+'\n'+SITE+'/model/'+(model.slug||model.id)+'/').join('\n')+'\n\n'+text);
 return '﻿'+parts.join('\n\n\n').replace(/\n/g,'\r\n')+'\r\n';
}

function entries(zip){
 let end=zip.length-22;
 while(end>=0&&zip.readUInt32LE(end)!==0x06054b50)end--;
 if(end<0)throw Error('Not a ZIP file');
 const count=zip.readUInt16LE(end+10),start=zip.readUInt32LE(end+16),list=[];
 for(let at=start,i=0;i<count;i++){
  if(zip.readUInt32LE(at)!==0x02014b50)throw Error('Broken ZIP directory');
  const size=46+zip.readUInt16LE(at+28)+zip.readUInt16LE(at+30)+zip.readUInt16LE(at+32);
  list.push({name:zip.subarray(at+46,at+46+zip.readUInt16LE(at+28)).toString('utf8'),central:zip.subarray(at,at+size),offset:zip.readUInt32LE(at+42)});
  at+=size;
 }
 list.sort((a,b)=>a.offset-b.offset);
 list.forEach((entry,i)=>entry.local=zip.subarray(entry.offset,i+1<list.length?list[i+1].offset:start));
 return list;
}

export function readEntry(zip,name){
 const entry=entries(zip).find(row=>row.name===name);
 if(!entry)return null;
 const local=entry.local,method=local.readUInt16LE(8),size=entry.central.readUInt32LE(20);
 const data=local.subarray(30+local.readUInt16LE(26)+local.readUInt16LE(28)).subarray(0,size);
 return method===8?zlib.inflateRawSync(data):Buffer.from(data);
}

// Fixed timestamp so the same credits always give the same ZIP bytes.
const DOS_TIME=0,DOS_DATE=((2026-1980)<<9)|(12<<5)|7;
export const withCredits=(zip,text)=>withFile(zip,CREDITS_NAME,Buffer.from(text,'utf8'));
const EMPTY_ZIP=Buffer.from([0x50,0x4b,5,6,...Array(18).fill(0)]);
export function withFile(zip,file,raw){
 const kept=entries(zip).filter(entry=>entry.name!==file),name=Buffer.from(file);
 const data=zlib.deflateRawSync(raw,{level:9}),crc=zlib.crc32(raw);
 const local=Buffer.alloc(30),central=Buffer.alloc(46),parts=[],directory=[];
 let offset=0;
 for(const entry of kept){
  const row=Buffer.from(entry.central);row.writeUInt32LE(offset,42);
  parts.push(entry.local);directory.push(row);offset+=entry.local.length;
 }
 local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(0x0800,6);local.writeUInt16LE(8,8);
 local.writeUInt16LE(DOS_TIME,10);local.writeUInt16LE(DOS_DATE,12);local.writeUInt32LE(crc,14);
 local.writeUInt32LE(data.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(name.length,26);
 central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);local.copy(central,6,4,30);central.writeUInt32LE(offset,42);
 parts.push(local,name,data);directory.push(central,name);
 offset+=local.length+name.length+data.length;
 const cd=Buffer.concat(directory),end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(kept.length+1,8);end.writeUInt16LE(kept.length+1,10);
 end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...parts,cd,end]);
}

const mdxPaths=model=>model.downloadOptions?model.downloadOptions.map(option=>option.path).filter(file=>/\.mdx(\?|$)/i.test(file)):['models/'+model.file];
// Creates the missing ZIPs and their catalogue download options; returns the model ids.
export function addMissingZips(site,{check=false}={}){
 const file=path.join(site,'catalogue.json'),catalogue=JSON.parse(fs.readFileSync(file,'utf8')),added=[];
 for(const model of catalogue){
  if(!ownModel(model)||zipPaths(model).length)continue;
  added.push(model.id);
  if(check)continue;
  const target='downloads/'+model.id+'.zip';
  if(fs.existsSync(path.join(site,target)))throw Error('Already exists: '+target);
  let zip=EMPTY_ZIP;
  for(const mdx of mdxPaths(model)){const clean=decodeURIComponent(mdx.split('?')[0]);zip=withFile(zip,path.posix.basename(clean),fs.readFileSync(path.join(site,clean)));}
  fs.writeFileSync(path.join(site,target),zip);
  model.downloadOptions=[...(model.downloadOptions||[{label:'Download MDX',path:'models/'+model.file+(model.sha256?'?v='+model.sha256:'')}]),{label:'Download ZIP',path:target}];
 }
 if(added.length&&!check)fs.writeFileSync(file,JSON.stringify(catalogue,null,2)+'\n');
 return added;
}

// Returns the ZIPs whose Credits.txt is missing or stale; writes them unless check is set.
export function updateCredits(site,{check=false}={}){
 const catalogue=JSON.parse(fs.readFileSync(path.join(site,'catalogue.json'),'utf8')),stale=[];
 for(const [file,models] of creditedZips(catalogue)){
  const target=path.join(site,decodeURIComponent(file));
  if(!fs.existsSync(target))continue;
  const zip=fs.readFileSync(target),text=creditsText(models);
  if(readEntry(zip,CREDITS_NAME)?.toString('utf8')===text)continue;
  stale.push(file);
  if(!check)fs.writeFileSync(target,withCredits(zip,text));
 }
 return stale;
}

if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
 const args=process.argv.slice(2),at=args.indexOf('--site');
 const site=path.resolve(at>=0?args[at+1]:path.join(path.dirname(fileURLToPath(import.meta.url)),'..','dist'));
 const check=args.includes('--check'),added=addMissingZips(site,{check}),stale=updateCredits(site,{check});
 if(check&&(added.length||stale.length)){console.error('Model ZIP or Credits.txt missing or stale. Run node tools/zip-credits.mjs:\n'+[...added,...stale].join('\n'));process.exit(1);}
 if(added.length)console.log('Added ZIPs for:\n'+added.join('\n'));
 console.log(stale.length?'Updated credits in:\n'+stale.join('\n'):'Credits up to date.');
}

import {timingSafeEqual} from 'node:crypto';
// Removed Vault cards stay as named tombstones so their earlier downloads remain readable.
export const unitsOf=state=>[...state.unitCards||[],...Object.entries(state.removedCards||{}).map(([id,row])=>({id,name:row.name,deletedAt:row.removedAt,downloads:[]}))];
const savedUnits=async()=>{const {blobState}=await import('./publishing-state.js');return unitsOf((await blobState.read()).state);};
export async function trackedModels({loadUnits=savedUnits,includeRemoved=false,includeChest=true}={}){
 // A fresh query bypasses the Pages CDN copy, so a just-published model is accepted at once.
 const response=await fetch('https://www.lowpolyworks.com/catalogue.json?tracking='+Date.now(),{cache:'no-store'});
 if(!response.ok)throw Error('Tracking catalogue unavailable (HTTP '+response.status+')');
 const base=(await response.json()).map(model=>({
  id:model.id,name:model.name,slug:model.slug||model.id,
  hasPack:Boolean(model.downloadPack||model.downloadOptions?.some(file=>file.path.endsWith('.zip')))
 }));
 if(includeChest)base.push({id:"krell",name:"Krell",slug:"krell",hasPack:false});
 const units=await loadUnits();return [...base,...units.filter(card=>includeRemoved||!card.deletedAt).map(card=>({id:card.id,name:card.name,slug:card.id,url:'https://www.lowpolyworks.com/#model/'+card.id,hasPack:card.downloads.some(file=>/\.zip$/i.test(file.name))}))];
}
// Usage days follow Amsterdam time (CET/CEST), the owner's calendar day.
export const dayZone='Europe/Amsterdam';
const dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:dayZone,year:'numeric',month:'2-digit',day:'2-digit'});
export const localDay=(time=new Date())=>dayFormat.format(new Date(time));
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const regionNames=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'});
export function countryCode(value){
 const code=typeof value==='string'?value.trim().toUpperCase():'';
 return /^[A-Z]{2}$/.test(code)&&code!=='ZZ'&&regionNames.of(code)?code:'ZZ';
}
export const allowedOrigins=new Set(['https://www.lowpolyworks.com','https://lowpolyworks.com']);
export function authorized(header,secret){
 if(!secret||typeof header!=='string')return false;
 const actual=Buffer.from(header),expected=Buffer.from('Bearer '+secret);
 return actual.length===expected.length&&timingSafeEqual(actual,expected);
}
// Shredder interactions arrive as one batched count per page session; the counts live in the event path
// (for example peek2.grab1.feed1.crack0.follow0.attack1) so reports can still be built from Blob listings alone.
// Paths recorded before Bird Attack end at follow and read as attack0.
export const shredderKinds=['peek','grab','feed','crack','follow','attack','chest'];
export function shredderCounts(counts){
 if(!counts||typeof counts!=='object'||Array.isArray(counts)||Object.keys(counts).some(key=>!shredderKinds.includes(key)))return null;
 const values=shredderKinds.map(kind=>counts[kind]??0);
 if(values.some(value=>!Number.isInteger(value)||value<0||value>999)||!values.some(Boolean))return null;
 return shredderKinds.map((kind,index)=>kind+values[index]).join('.');
}
function parseShredderCounts(segment){
 const parts=String(segment).split('.');
 if(parts.length===5)parts.push('attack0');
 if(parts.length===6)parts.push('chest0');
 if(parts.length!==shredderKinds.length)return null;
 const counts={};
 for(const [index,kind] of shredderKinds.entries()){const match=new RegExp('^'+kind+'(\\d{1,3})$').exec(parts[index]);if(!match)return null;counts[kind]=Number(match[1]);}
 return counts;
}
// An MDLxL tutorial opening: the tutorial (or the library page) and the language it was read in.
const tutorialId=/^[a-z0-9-]{1,40}$/,tutorialLanguage=/^[a-z]{2,10}$/;
// The MDLxL app sends a bare ping per update it installs; its version is the event format.
export const appVersion=/^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
export function validateEvent(input,models=[],{app=false}={}){
 if(!input||typeof input!=='object'||!['visit','download','view','shredder','update','tutorial'].includes(input.kind)||!uuid.test(input.id||'')||input.visitorId!==undefined&&!uuid.test(input.visitorId))return null;
 const visitor=input.visitorId?{visitorId:input.visitorId.toLowerCase()}:{};
 // Update events come only from the app, and the app sends nothing else.
 if(app||input.kind==='update')return app&&input.kind==='update'&&appVersion.test(input.version||'')?{id:input.id,kind:'update',model:'mdlxl',format:input.version,testing:false}:null;
 if(input.kind==='visit')return {id:input.id,kind:'visit',model:'site',format:'none',testing:input.testing===true,...visitor};
 // A model view is one opening of a model page, counted per model.
 if(input.kind==='view')return models.some(model=>model.id===input.model)?{id:input.id,kind:'view',model:input.model,format:'none',testing:input.testing===true,...visitor}:null;
 if(input.kind==='tutorial')return tutorialId.test(input.model||'')&&tutorialLanguage.test(input.format||'')?{id:input.id,kind:'tutorial',model:input.model,format:input.format,testing:input.testing===true,...visitor}:null;
 if(input.kind==='shredder'){const counts=shredderCounts(input.counts);return counts?{id:input.id,kind:'shredder',model:counts,format:'session',testing:input.testing===true,...visitor}:null;}
 if(input.model==='mdlxl')return input.format==='zip'?{id:input.id,kind:'download',model:'mdlxl',format:'zip',testing:input.testing===true,...visitor}:null;
 const model=models.find(model=>model.id===input.model);
 if(!model||!['mdx','pack'].includes(input.format)||input.format==='pack'&&!model.hasPack)return null;
 return {id:input.id,kind:'download',model:input.model,format:input.format,testing:input.testing===true,...visitor};
}
export function eventPath(event,now=new Date()){
 if(event.country!==undefined)return `${event.testing?'testing':'live'}/v3/${localDay(now)}/${event.kind}/${event.model}/${event.format}/${event.visitorId||'anonymous'}/${countryCode(event.country)}/${event.id}.json`;
 return `${event.testing?'testing':'live'}/${event.visitorId?'v2':'v1'}/${localDay(now)}/${event.kind}/${event.model}/${event.format}/${event.visitorId?event.visitorId+'/':''}${event.id}.json`;
}
// Lists every live event blob page by page, then summarizes the listing.
export const listSummary=listBlobs=>async options=>{const blobs=[];let cursor;do{const page=await listBlobs({prefix:'live/',limit:1000,cursor});blobs.push(...page.blobs);cursor=page.hasMore?page.cursor:undefined;}while(cursor);return summarize(blobs,options);};
export const measurement='Unique visitors are anonymous browser IDs, not unique people. Earlier page loads without an ID are excluded from unique counts. Countries are estimated from network location; each browser uses its first known country in the reporting period. Earlier or unavailable locations are Unknown. Downloads are button clicks, not completed transfers. MDLxL counts cover the enabled LowPolyWorks application download button. Model views count a browser opening a model page, at most once per model per day. Tutorial opens count a browser opening an MDLxL tutorial, at most once per tutorial per day.';
export function summarize(blobs,{from='',to='',models=[]}={}){
 const totals={pageLoads:0,downloadClicks:0,modelViews:0,uniqueVisitors:0},timeline=new Map(),applications=[{id:'mdlxl',name:'MDLxL',zipClicks:0,total:0}],daily=new Map(),byModel=new Map(),visitors=new Set(),dailyVisitors=new Map(),visitorCountries=new Map(),coverage={identifiedPageLoads:0,unidentifiedPageLoads:0};let lastRecordedAt=null;
 // Every tracked model is listed, including new ones that have no downloads yet.
 for(const row of models)byModel.set(row.id,{id:row.id,name:row.name,mdxClicks:0,packClicks:0,total:0,views:0});
 // Shredder's Stash is kept apart from the site totals: interaction counts, and the browsers behind each kind.
 const shredderTotals=Object.fromEntries(shredderKinds.map(kind=>[kind,0])),shredderPeople=Object.fromEntries(shredderKinds.map(kind=>[kind,new Set()])),shredderPlayers=new Set();let shredderLastAt=null;
 // MDLxL in-app updates are kept apart too, counted per version.
 const updateVersions=new Map();let updateDownloads=0,updateLastAt=null;
 // MDLxL tutorial opens, per tutorial, with the browsers behind them.
 const tutorialRows=new Map(),tutorialPeople=new Set();let tutorialOpens=0,tutorialLastAt=null;
 for(const blob of blobs){
  const [namespace,version,date,kind,model,format,visitorId,country]=blob.pathname.split('/');
  if(kind==='shredder'){
   const counts=namespace==='live'&&version==='v3'&&format==='session'&&!(from&&date<from||to&&date>to)?parseShredderCounts(model):null;
   if(!counts||visitorId!=='anonymous'&&!uuid.test(visitorId))continue;
   const id=uuid.test(visitorId)?visitorId.toLowerCase():null,at=new Date(blob.uploadedAt).toISOString();
   for(const type of shredderKinds)if(counts[type]){shredderTotals[type]+=counts[type];if(id)shredderPeople[type].add(id);}
   if(id)shredderPlayers.add(id);
   if(!shredderLastAt||at>shredderLastAt)shredderLastAt=at;
   continue;
  }
  if(kind==='tutorial'){
   if(namespace!=='live'||version!=='v3'||!tutorialId.test(model)||!tutorialLanguage.test(format)||from&&date<from||to&&date>to||visitorId!=='anonymous'&&!uuid.test(visitorId))continue;
   const at=new Date(blob.uploadedAt).toISOString(),entry=tutorialRows.get(model)||{id:model,opens:0,browsers:new Set(),languages:{}};
   entry.opens++;entry.languages[format]=(entry.languages[format]||0)+1;if(uuid.test(visitorId)){entry.browsers.add(visitorId.toLowerCase());tutorialPeople.add(visitorId.toLowerCase());}
   tutorialRows.set(model,entry);tutorialOpens++;
   if(!tutorialLastAt||at>tutorialLastAt)tutorialLastAt=at;
   continue;
  }
  if(kind==='update'){
   if(namespace!=='live'||version!=='v3'||model!=='mdlxl'||!appVersion.test(format)||from&&date<from||to&&date>to||visitorId!=='anonymous'&&!uuid.test(visitorId))continue;
   const at=new Date(blob.uploadedAt).toISOString(),entry=updateVersions.get(format)||{version:format,downloads:0};
   updateDownloads++;entry.downloads++;updateVersions.set(format,entry);
   if(!updateLastAt||at>updateLastAt)updateLastAt=at;
   continue;
  }
  if(namespace!=='live'||!['v1','v2','v3'].includes(version)||from&&date<from||to&&date>to||!['visit','download','view'].includes(kind))continue;
  if(version==='v2'&&!uuid.test(visitorId)||version==='v3'&&visitorId!=='anonymous'&&!uuid.test(visitorId))continue;
  const identified=version!=='v1'&&uuid.test(visitorId),at=new Date(blob.uploadedAt).toISOString();
  // Stored downloads were validated when recorded, so a model later renamed or removed keeps its clicks.
  if(kind==='download'&&(model==='mdlxl'?format!=='zip':!/^[a-z0-9-]{1,100}$/.test(model)||!['mdx','pack'].includes(format)))continue;
  if(kind==='view'&&(!/^[a-z0-9-]{1,100}$/.test(model)||model==='mdlxl'))continue;
  if(!daily.has(date)){daily.set(date,{date,pageLoads:0,downloadClicks:0,uniqueVisitors:0});dailyVisitors.set(date,new Set());}
  const day=daily.get(date);
  if(identified){
   const id=visitorId.toLowerCase();visitors.add(id);dailyVisitors.get(date).add(id);
   const code=version==='v3'?countryCode(country):'ZZ',previous=visitorCountries.get(id);
   if(code!=='ZZ'&&(!previous||at<previous.at||at===previous.at&&code<previous.code))visitorCountries.set(id,{code,at});
  }
  if(kind==='visit'){totals.pageLoads++;day.pageLoads++;coverage[identified?'identifiedPageLoads':'unidentifiedPageLoads']++;}
  if(kind!=='visit'){const key=date+'|'+kind+'|'+model+'|'+format;timeline.set(key,(timeline.get(key)||0)+1);}
  if(kind==='view'){
   totals.modelViews++;
   if(!byModel.has(model))byModel.set(model,{id:model,name:model,mdxClicks:0,packClicks:0,total:0,views:0,unlisted:true});
   byModel.get(model).views++;
  }
  if(kind==='download'){
   totals.downloadClicks++;day.downloadClicks++;
   if(model==='mdlxl'){applications[0].total++;applications[0].zipClicks++;}
   else{
    if(!byModel.has(model))byModel.set(model,{id:model,name:model,mdxClicks:0,packClicks:0,total:0,views:0,unlisted:true});
    const entry=byModel.get(model);entry.total++;entry[format==='pack'?'packClicks':'mdxClicks']++;
   }
  }
  if(!lastRecordedAt||at>lastRecordedAt)lastRecordedAt=at;
 }
 totals.uniqueVisitors=visitors.size;for(const [date,ids] of dailyVisitors)daily.get(date).uniqueVisitors=ids.size;
 const byCountry=new Map();for(const id of visitors){const code=visitorCountries.get(id)?.code||'ZZ';byCountry.set(code,(byCountry.get(code)||0)+1);}
 const countries=[...byCountry].map(([code,uniqueVisitors])=>({code,name:code==='ZZ'?'Unknown':regionNames.of(code),uniqueVisitors,share:uniqueVisitors/totals.uniqueVisitors})).sort((a,b)=>(a.code==='ZZ')-(b.code==='ZZ')||b.uniqueVisitors-a.uniqueVisitors||a.name.localeCompare(b.name));
 const shredder={people:shredderPlayers.size,lastPlayedAt:shredderLastAt,interactions:Object.fromEntries(shredderKinds.map(kind=>[kind,{count:shredderTotals[kind],people:shredderPeople[kind].size}]))};
 const newest=(a,b)=>b.split('.').reduce((order,part,i)=>order||Number(part)-Number(a.split('.')[i]),0);
 const updates={downloads:updateDownloads,lastDownloadedAt:updateLastAt,versions:[...updateVersions.values()].sort((a,b)=>newest(a.version,b.version))};
 const tutorials={opens:tutorialOpens,people:tutorialPeople.size,lastOpenedAt:tutorialLastAt,tutorials:[...tutorialRows.values()].map(({browsers,...row})=>({...row,people:browsers.size})).sort((a,b)=>b.opens-a.opens||a.id.localeCompare(b.id))};
 return {totals,coverage,lastRecordedAt,countries,shredder,updates,tutorials,daily:[...daily.values()].sort((a,b)=>a.date.localeCompare(b.date)),models:[...byModel.values()].sort((a,b)=>b.total-a.total||b.views-a.views||a.name.localeCompare(b.name)),applications,
  // Compact per-day counts, [date, kind, model, format, count], for charts at any granularity.
  timeline:[...timeline].map(([key,count])=>[...key.split('|'),count]).sort((a,b)=>a[0].localeCompare(b[0])),measurement};
}

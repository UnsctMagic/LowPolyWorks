import {timelineMarkup,mountTimeline} from './viewer-timeline.js?v=20261122-emitter-drag';
import {effectControlsMarkup,mountEffectControls} from './viewer-effect-controls.js?v=20261113-viewer-events';
import {prepareMobileLayout} from './mobile-layout.js?v=20261018-mobile-layout';
import {groupModelUpdate,modelUpdateTagMarkup,mountModelUpdateTags} from './model-update-tags.js?v=20261122-new-badge-priority';
import {modelFollowMarkup,mountModelFollow} from './model-follows.js?v=20261207-signup-hint';
import {uploadedModelCard,renderUnitCard} from './unit-card.js?v=20261207-signup-hint';
import {browserVisitorId} from './visitor-id.js';
import {startFrameSnap} from './frame-snap.js?v=20261202-army-card-gap';
import {countShredder} from './shredder-stats.js?v=20261203-krell';
import {wheelSelect} from './wheel-select.js?v=20261022-wheel-animations';
import {TEAM_COLORS} from './vendor/mdlxl/src/team-colors.js';
import {usageAllowed,recordUsage} from './usage.js?v=20261025-amsterdam-days';
import {renderJournal} from './journal.js?v=20261207-signup-hint';
import {readMdlxlRoute,mdlxlHref} from './mdlxl-routes.js?v=20261127-cut-tutorial';
const initialMdlxl=readMdlxlRoute(location);if(initialMdlxl&&location.hash.startsWith('#project/mdlxl'))history.replaceState(null,'',mdlxlHref(initialMdlxl.section,initialMdlxl.tutorial,location.search));
const app=document.querySelector('#app');
let baseCatalogue=[],armies=[],variantGroups=[],armyCardOrder=[],catalogueLoad;
function loadCatalogue(){
 return catalogueLoad??=(async()=>{
  [baseCatalogue,armies,variantGroups]=await Promise.all([
   fetch('catalogue.json?v=20261202-lord-of-change-tzeentch',{priority:'high'}).then(r=>r.json()),
   fetch('armies.json?v=20261113-daemons-spelling').then(r=>r.json()),
   fetch('variants.json?v=20261202-lord-of-change-tzeentch').then(r=>r.json()).catch(()=>[])
  ]);
  // Keep the first three army cards fixed and shuffle the remaining cards once per load.
  const pinnedArmyIds=['warriors-of-chaos','vampire-counts','demons-of-chaos'];
  armyCardOrder=armies.filter(army=>!pinnedArmyIds.includes(army.id));
  for(let i=armyCardOrder.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[armyCardOrder[i],armyCardOrder[j]]=[armyCardOrder[j],armyCardOrder[i]];}
  armyCardOrder.unshift(...pinnedArmyIds.map(id=>armies.find(army=>army.id===id)));
  catalogue=[...baseCatalogue];
 })();
}
const descriptionParagraphs=text=>text.trim().split(/\r?\n\s*\r?\n/).map(paragraph=>`<p>${escape(paragraph.trim()).replace(/\r?\n/g,'<br>')}</p>`).join('');
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const neutralTextColor=hex=>{const rgb=[1,3,5].map(offset=>Number.parseInt(hex.slice(offset,offset+2),16)/255),luminance=rgb.map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4).reduce((sum,value,index)=>sum+value*[.2126,.7152,.0722][index],0);return luminance>.36?'#111111':'#ffffff';};
let catalogue=[...baseCatalogue],uploadedCards=[],hiddenModels=[];
let viewer,stopUpdateTags,routeVersion=0,swapping=false,carry=null;const thumbs=new Map();
// Bird Attack: one per model per minute, forgotten on reload. birdDecay plays Decay Flesh once Death ends.
const BIRD_ATTACK_REST=60000,birdAttacks=new Map();let birdDecay=null,loopChoice=null;
const armBirdAttack=(button,id)=>{const wait=(birdAttacks.get(id)??-Infinity)+BIRD_ATTACK_REST-performance.now();button.disabled=wait>0;button.title=wait>0?'Shredder is catching his breath':'';if(wait>0)setTimeout(()=>{if(button.isConnected)armBirdAttack(button,id);},wait);};
const groupOf=id=>variantGroups.find(group=>group.variants.some(v=>v.id===id));
const liveVariants=group=>group.variants.map(v=>({...v,row:catalogue.find(r=>r.id===v.id)})).filter(v=>v.row);
const isGroupLead=row=>{const group=groupOf(row.id);return !group||liveVariants(group)[0]?.id===row.id;};
// Promote the latest release or model update across live variants; keep ties stable.
const armyActivityTime=(row,updates)=>Math.max(0,...(groupOf(row.id)?liveVariants(groupOf(row.id)).map(variant=>variant.row):[row]).flatMap(model=>[model.publishedAt,model.updatedAt,updates[model.id]?.publishedAt,updates[model.id]?.updatedAt].map(timestamp=>Date.parse(timestamp)||0)));
// Army cards cycle through Unit variations; Hero versions are selected on the model page.
function groupCard(group,lead,cardIndex=0){
 const live=liveVariants(group);
 const variants=live.filter(variant=>!/\bhero\b/i.test(variant.label));
 const preferred=variants.findIndex(variant=>variant.id===group.cardFirst);
 if(preferred>0)variants.unshift(variants.splice(preferred,1)[0]);
 const unit=variants.findIndex(variant=>variant.label==='Unit');
 const index=preferred>=0||variants.length<2?0:(lead.army==='warriors-of-chaos'||group.id==='nurgling-of-nurgle')?chooseChaosGroupPicture(group,variants):Math.max(unit,0),first=variants[index]??live[0],army=armies.find(a=>a.id===lead.army),href=v=>`/model/${v.row.slug||v.id}/`;const data=escape(JSON.stringify(variants.map(v=>({href:href(v),src:cardThumbnail(v.id),label:v.label,name:v.row.name}))));return `<article class="model-card slab has-variants" data-variants="${data}" data-index="${index}"><div class="variant-stage"><a class="model-open" href="${href(first)}" aria-label="Open ${escape(first.row.name)}"><div class="card-portrait" style="--aura:${army.colour}"><img class="variant-shot" loading="${cardIndex<4?'eager':'lazy'}" decoding="async" src="${cardThumbnail(first.id)}" alt="${escape(first.row.name)}">${modelUpdateTagMarkup(group.id)}</div></a>${variants.length>1?`<button type="button" class="variant-arrow prev" data-step="-1" aria-label="Previous variant">‹</button><button type="button" class="variant-arrow next" data-step="1" aria-label="Next variant">›</button><div class="variant-dots">${variants.map((v,i)=>`<button type="button" data-pick="${i}" aria-label="${escape(v.label)}" title="${escape(v.label)}" aria-pressed="${i===index}"></button>`).join('')}</div>`:''}</div><div class="card-text"><a class="card-name" href="${href(first)}">${escape(group.name)}</a><small class="card-author">By: ${authorLinks(lead)}</small></div></article>`;}
// Native lazy loading can request an entire army at once on slow connections.
// Observe the sized portrait frames so offscreen pictures keep their layout and full resolution.
let cardObserver;
function renderCardGrid(markup){
 const template=document.createElement('template');
 template.innerHTML=markup;
 const frames=template.content.querySelectorAll('.army-picture,.card-portrait');
 const lead=frames[0]?.querySelector('img');
 if(lead)lead.fetchPriority='high';
 if('IntersectionObserver' in window){
  cardObserver=new IntersectionObserver((entries,observer)=>{
   for(const entry of entries){
    if(!entry.isIntersecting)continue;
    for(const image of entry.target.querySelectorAll('img[data-card-src]')){
     image.src=image.dataset.cardSrc;
     delete image.dataset.cardSrc;
    }
    observer.unobserve(entry.target);
   }
  },{rootMargin:'120px 0px'});
  for(const frame of frames){
   if(frame===frames[0])continue;
   for(const image of frame.querySelectorAll('img[src]')){
    image.dataset.cardSrc=image.getAttribute('src');
    image.removeAttribute('src');
   }
   cardObserver.observe(frame);
  }
 }
 app.replaceChildren(template.content);
}
function mountVariantCards(root){root.onclick=event=>{const button=event.target.closest('[data-step],[data-pick]'),card=button?.closest('[data-variants]');if(!card)return;event.preventDefault();const variants=JSON.parse(card.dataset.variants),index=button.dataset.pick!==undefined?+button.dataset.pick:(+card.dataset.index+ +button.dataset.step+variants.length)%variants.length,v=variants[index];card.dataset.index=index;const shot=card.querySelector('.variant-shot');delete shot.dataset.cardSrc;shot.src=v.src;shot.alt=v.name;for(const link of card.querySelectorAll('.model-open,.card-name'))link.href=v.href;card.querySelector('.model-open').setAttribute('aria-label','Open '+v.name);for(const pick of card.querySelectorAll('[data-pick]'))pick.setAttribute('aria-pressed',String(+pick.dataset.pick===index));};}
function variantTabs(row){const group=groupOf(row.id),variants=group?liveVariants(group):[];if(variants.length<2)return '';return `<div class="variant-tabs" role="tablist" aria-label="${escape(group.name)} variants">${variants.map(v=>{
 const full=thumbnail(v.id),icon=full.replace('thumbs/unit-','thumbs/tabs/').replace('.png?','.webp?');
 return `<a role="tab" href="/model/${v.row.slug||v.id}/" data-variant="${escape(v.row.slug||v.id)}" aria-selected="${v.id===row.id}"${v.id===row.id?' tabindex="0"':' tabindex="-1"'}><img src="${full}" srcset="${icon} 136w, ${full} 1024w" sizes="(max-width:900px) 28px, 34px" alt="" aria-hidden="true">${escape(v.label)}</a>`;}).join('')}</div>`;}
// Cycle eligible Chaos and Nurgling Unit variations once per page load; keep the choice during navigation.
const chaosGroupPictures=new Map();
function chooseChaosGroupPicture(group,variants){if(!chaosGroupPictures.has(group.id)){const key='lpw-chaos-group-picture-'+group.id,previous=sessionStorage.getItem(key),index=(variants.findIndex(variant=>variant.id===previous)+1)%variants.length;chaosGroupPictures.set(group.id,variants[index].id);sessionStorage.setItem(key,variants[index].id);}return variants.findIndex(variant=>variant.id===chaosGroupPictures.get(group.id));}
let alternateChaosArmy;
function chooseChaosArmyPicture(){if(alternateChaosArmy===undefined){alternateChaosArmy=sessionStorage.getItem('lpw-chaos-army-picture')!=='alternate';sessionStorage.setItem('lpw-chaos-army-picture',alternateChaosArmy?'alternate':'original');}return alternateChaosArmy;}
const thumbnail=id=>`thumbs/unit-${id}.png?v=${baseCatalogue.find(row=>row.id===id)?.imageVersion??(id==='khorne-axe'?'20261104-axe04':['slaanesh-champion','slaanesh-champion-hero'].includes(id)?'20261104-pixel-aligned':id==='warrior-of-khorne-basher'?'20261031-basher02-as01':id==='warrior-of-slaanesh-slayer'?'20261031-slaanesh-slayer':id==='khorne-flail'?'20261104-flail-final':id==='khorne-flail-unit'?'20261104-flail-final':['khorne-flail','khorne-flail-unit','nurgle-champion','nurgle-champion-unit'].includes(id)?'20261028-champions-order':['khorne-flail','khorne-flail-unit'].includes(id)?'20261028-khorne-champion':['kurgan-warlord','kurgan-warlord-unit'].includes(id)?'20261027-kurgan-hero':['aspiring','aspiring-unit'].includes(id)?'20261027-kurgan-hero':id==='warrior-of-slaanesh'?'20261027-slaanesh-gw':id==='warrior-of-tzeentch'?'20261022-tzeentch-original-size':['warrior-of-khorne-cleaver','warrior-of-khorne-cleaver-hero'].includes(id)?'20261106-cleaver-unit-hero':id==='chaos-warrior-of-nurgle-heavy-flail'?'20261030-nurgle-heavy-flail-v2':id==='chaos-warrior-of-nurgle'?'20261030-nurgle-standard-card-fit':['nurgle-heavy','nurgle-standard'].includes(id)?'20261018-nurgle-original-helm-jaw-bounds':id==='warrior-of-khorne-berserker'?'20261031-berserker-compact':id==='warrior-of-khorne'?'20261031-bruiser-animations':['tzeentch-sword','tzeentch-lance'].includes(id)?'20261018-tzeentch07':['undivided-sword','undivided-lance','tzeentch-sword','tzeentch-lance'].includes(id)?'20261018-knights-star-horns':['slaanesh-axe','slaanesh-lance'].includes(id)?'20261017-main-author-credits-2':id==='nurgle-champion'?'20261018-nurgle-elbow':['undivided-sword','undivided-lance'].includes(id)?'20261017-unshaded':['khorne-axe','khorne-flail'].includes(id)?'20261017-khorne-unshaded':['nurgle-heavy','nurgle-standard'].includes(id)?'20261018-nurgle-elbow':'20261013-warboss-hero-framing')}`;
const cardThumbnail=id=>id==='chaos-warrior-of-nurgle-heavy-flail'?'thumbs/card-chaos-warrior-of-nurgle-heavy-flail.png?v=20261030-nurgle-card-both-eyes':thumbnail(id);
const authorLinks=row=>row.authors.map(author=>`<a href="${escape(author.url)}" target="_blank" rel="noopener noreferrer">${escape(author.name)}</a>`).join(', ');
function creditText(row,text){
 const links=(row.creditLinks||[]).filter(link=>/^https?:\/\//.test(link.url)).sort((a,b)=>b.text.length-a.text.length);
 if(!links.length)return escape(text);
 const pattern=new RegExp('(?<![\\p{L}\\p{N}_])(?:'+links.map(link=>link.text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')(?![\\p{L}\\p{N}_])','giu');
 let html='',offset=0;
 for(const match of text.matchAll(pattern)){const link=links.find(link=>link.text.toLowerCase()===match[0].toLowerCase());html+=escape(text.slice(offset,match.index))+`<a href="${escape(link.url)}" target="_blank" rel="noopener noreferrer">${escape(match[0])}</a>`;offset=match.index+match[0].length;}
 return html+escape(text.slice(offset));
}
// Vault edits replace a catalogue card's text and credits; files and pictures stay as published.
const edited=(row,edit)=>edit?{...row,name:edit.name,army:edit.army,description:edit.description,credits:edit.credits,authors:edit.authors,creditLinks:edit.creditLinks}:row;
function modelCard(row,index=0){if(row.models)return uploadedModelCard(row,armies.find(a=>a.id===row.army)?.colour,index<4?'eager':'lazy');const group=groupOf(row.id);if(group&&group.showCardVariants!==false&&liveVariants(group).length>1)return groupCard(group,row,index);return `<article class="model-card slab"><a class="model-open" href="/model/${row.slug || row.id}/" aria-label="Open ${escape(row.name)}"><div class="card-portrait" style="--aura:${armies.find(a=>a.id===row.army).colour}"><img loading="${index<4?'eager':'lazy'}" decoding="async" src="${thumbnail(row.id)}" alt="${escape(row.name)}">${modelUpdateTagMarkup(row.id)}</div></a><div class="card-text"><a class="card-name" href="/model/${row.slug || row.id}/">${escape(row.name)}</a><small class="card-author">By: ${authorLinks(row)}</small></div></article>`;}

const modelFileSize=bytes=>(bytes/1024).toFixed(1)+' KB';
const modelDownloadOptions=row=>row.downloadOptions.map(file=>`<div><a class="iron-button" href="${escape(file.path)}" data-model="${escape(row.id)}" data-download="${file.path.endsWith('.zip')?'pack':'mdx'}" download>${escape(file.label)}</a></div>`).join('');
const modelFileSizes=row=>row.downloadOptions?.filter(file=>file.bytes).length>1?row.downloadOptions.filter(file=>file.bytes).map((file,i)=>`<div>${i===0?'Full':escape(file.label)} <strong>${modelFileSize(file.bytes)}</strong></div>`).join('')+(row.projectileBytes?`<div>Lance projectile <strong>${modelFileSize(row.projectileBytes)}</strong></div>`:''):`<strong>${modelFileSize(row.bytes)}</strong>`;
const modelNotes=row=>(row.settings?.length?`<div style="color:#98ce77"><strong>Suggested Settings:</strong><ul>${row.settings.map(text=>`<li>${escape(text)}</li>`).join('')}</ul></div>`:'')+(row.optimizedNote?`<p style="color:#e9ac73"><strong>Optimized version:</strong> ${escape(row.optimizedNote)}</p>`:'');

function sideMenus(army,row,confirmation=''){
 document.querySelector('#army-menu-title').textContent=army?.name||'Browse armies';
 document.querySelector('#army-navigation').innerHTML='<a class="all-armies" href="/warhammercraft/"'+(!army?' aria-current="page"':'')+'>Armies</a>'+armies.map(a=>`<a href="/army/${a.id}/" ${army?.id===a.id?'aria-current="page"':''}>${escape(a.name)}</a>`).join('');
 const count=army?catalogue.filter(r=>r.army===army.id).length:catalogue.length;
 document.querySelector('#catalogue-summary').innerHTML=`<h2>Catalogue</h2>${!army?`<div class="side-stat"><strong>${armies.length}</strong><span>Armies</span></div>`:''}<div class="side-stat"><strong>${count}</strong><span>Models</span></div>${row?`<div class="side-downloads">${row.downloadOptions?modelDownloadOptions(row):`${row.downloadPackOnly?'':`<a class="iron-button" href="models/${row.file}${["greenskin-black-orc-native-reskin","slaanesh-champion","slaanesh-champion-hero","warrior-of-khorne-basher","blood-dragon","warrior-of-tzeentch","warrior-of-khorne","warrior-of-khorne-berserker","warrior-of-khorne-cleaver","warrior-of-khorne-cleaver-hero","chaos-warrior-of-nurgle","chaos-warrior-of-nurgle-heavy-flail","graveguard","von-carstein","von-carstein-dread-knight","strigoi-vampire","necrarch-vampire","khorne-axe","khorne-flail","khorne-flail-unit","nurgle-heavy","nurgle-standard","nurgle-champion","nurgle-champion-unit","slaanesh-axe","slaanesh-lance","undivided-sword","undivided-lance","aspiring","aspiring-unit","tzeentch-sword","tzeentch-lance","chaos-ogre","warrior-of-slaanesh","kurgan-warlord","kurgan-warlord-unit","zombie-dragon-riderless","zombie-dragon-von-carstein","zombie-dragon-von-carstein-hero","nurgling-of-nurgle","nurgling-of-nurgle-one-eyed-knight","nurgling-of-nurgle-spoon-gladiator","great-unclean-one-of-nurgle","great-unclean-one-of-nurgle-hero","daemonette-of-slaanesh-team-color"].includes(row.id)?'?v='+row.sha256:''}" data-model="${escape(row.id)}" data-download="mdx" download>Download MDX</a>`}${row.downloadPack?`<a class="iron-button" href="${escape(row.downloadPack)}${row.downloadPackOnly?'?v=20261108-custom-skin-zips':row.downloadPack==='downloads/knight-of-nurgle.zip'?'?v=20261028-no-legacy':["von-carstein","von-carstein-dread-knight","khorne-flail","khorne-flail-unit","nurgle-heavy","nurgle-standard","nurgle-champion","nurgle-champion-unit","slaanesh-axe","slaanesh-lance","undivided-sword","undivided-lance","aspiring","aspiring-unit","tzeentch-sword","tzeentch-lance","kurgan-warlord","kurgan-warlord-unit"].includes(row.id)?'?v='+row.sha256:''}" data-model="${escape(row.id)}" data-download="pack" download>${row.downloadPackOnly?'Download ZIP':'Download pack'}</a>`:''}`}</div>${row.id==='krell'?'':modelFollowMarkup()}`:''}`;
 prepareMobileLayout(document.querySelector('.side-left'));
 if(row&&row.id!=='krell')mountModelFollow(document.querySelector('#catalogue-summary .model-follow'),row,{confirmation});
}
// The share page knows the exact dependencies of its published MDX. Start those
// requests only after the live catalogue has selected that same model revision.
function prepareModelAssets(row){
 const assets=document.getElementById('model-preview-assets');
 if(!assets||assets.dataset.id!==row.id||assets.dataset.file!==row.file||assets.dataset.revision!==(row.sha256||''))return row;
 const textureFiles={};
 for(const link of assets.content.querySelectorAll('link[data-texture]'))textureFiles[link.dataset.texture]=link.getAttribute('href');
 if(!assets.dataset.preloaded){
  document.head.append(assets.content.cloneNode(true));
  assets.dataset.preloaded='true';
 }
 return {...row,previewTextureFiles:textureFiles};
}
async function route(){cardObserver?.disconnect();prepareMobileLayout(document.querySelector('.masthead'));const version=++routeVersion,swap=swapping;swapping=false;const carried=swap?carry:null;carry=null;viewer?.dispose();viewer=null;stopUpdateTags?.();stopUpdateTags=null;const pagePath=location.pathname.match(/^\/(army|model)\/([a-z0-9-]+)\/?$/);const confirmation=location.hash.startsWith('#follow-confirm=')?new URLSearchParams(location.hash.slice(1)).get('follow-confirm')||'':new URLSearchParams(location.search).get('follow-confirm')||'';const [,kind,id]=((location.hash.startsWith('#follow-confirm=')?'':location.hash)||(pagePath?'#'+pagePath[1]+'/'+pagePath[2]:'')).match(/^#(army|model)\/(.+)$/)||[];const mdlxlState=readMdlxlRoute(location),keepMdlxl=!!(mdlxlState&&app.querySelector('.mdlxl-hero'));if(keepMdlxl)app.classList.remove('route-enter');if(!swap&&!keepMdlxl){app.classList.remove('route-enter');void app.offsetWidth;app.classList.add('route-enter');window.scrollTo(0,0);}
 const legacyCatalogue=location.hash==='#project/warhammercraft'||location.hash==='#armies';
 if(legacyCatalogue)history.replaceState(null,'','/warhammercraft/'+location.search);
 const isCatalogue=legacyCatalogue||(!location.hash&&/^\/warhammercraft\/?$/.test(location.pathname))||Boolean(kind);document.body.classList.toggle('journal',!isCatalogue);
 const isMdlxl=!!mdlxlState;document.body.classList.toggle('mdlxl',isMdlxl);
 for(const link of document.querySelectorAll('.masthead nav a')){const selected=link.pathname==='/mdlxl/'?isMdlxl:link.pathname==='/warhammercraft/'&&isCatalogue;if(selected)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');}
 if(isMdlxl){document.querySelector('.masthead a[href="/mdlxl/"]').setAttribute('aria-current','page');const {renderMdlxl}=await import('./mdlxl.js?v=20261127-cut-tutorial');if(version!==routeVersion)return;await renderMdlxl(app,()=>version===routeVersion,recordUsage);return;}
 if(!isCatalogue){await renderJournal(app,()=>version===routeVersion);return;}
 const krellPage=kind==='model'&&id==='krell';
 let updates;
 try{
  const publishing=!swap&&!krellPage?fetch('https://lowpolyworks-vault.lowpolyworks-internal-tracker.workers.dev/api/publishing?action=catalogue',{cache:'no-store',priority:'high'}).then(response=>{
   if(!response.ok)throw Error('Unit cards are temporarily unavailable.');
   return response.json();
  }):null;
  const updateRequest=kind==='army'?fetch('model-updates.json?v=20261124-tzeentch-sorcerer',{cache:'no-store',priority:'high'}).then(response=>response.json()):null;
  const [,data,modelUpdates]=await Promise.all([loadCatalogue(),publishing,updateRequest]);
  if(version!==routeVersion)return;
  updates=modelUpdates;
  if(data){
   uploadedCards=data.cards;hiddenModels=data.hiddenModels;
   const edits=data.modelEdits||{};
   catalogue=[...baseCatalogue.filter(row=>!hiddenModels.includes(row.id)).map(row=>edited(row,edits[row.id])),...uploadedCards.filter(card=>card.projectId==='warhammercraft')];
  }
 }catch(error){if(version===routeVersion)app.innerHTML='<p class="viewer-error">'+escape(error.message)+'</p>';return;}
 if(kind==='model'&&id.startsWith('unit-')){const card=uploadedCards.find(c=>c.id===id);if(!card){app.innerHTML='<h1>Unit card not found</h1>';return;}const army=armies.find(a=>a.id===card.army);sideMenus(army);recordUsage('view',card.id);history.replaceState(null,'','/#model/'+card.id);document.title=card.name+' — LowPolyWorks';viewer=await renderUnitCard(app,card,{isCurrent:()=>version===routeVersion,recordUsage,confirmation,colour:card.teamColour||army?.teamColour||army?.colour});return;}
 if(kind==='army'){const army=armies.find(a=>a.id===id);if(!army){location.hash='armies';return;}const rows=catalogue.filter(r=>r.army===id&&isGroupLead(r));if(id==='warriors-of-chaos'){const champions=['khorne-flail','nurgle-champion','aspiring'].map(id=>rows.splice(rows.findIndex(row=>row.id===id),1)[0]);rows.splice(4,0,...champions);const axe=rows.splice(rows.findIndex(row=>row.id==='khorne-axe'),1)[0];rows.splice(rows.findLastIndex(row=>['warrior-of-khorne','warrior-of-slaanesh','chaos-warrior-of-nurgle','warrior-of-tzeentch'].includes(row.id))+1,0,axe);}rows.sort((a,b)=>armyActivityTime(b,updates.models)-armyActivityTime(a,updates.models));history.replaceState(null,'','/army/'+army.id+'/'+location.search);document.title=army.name+' Models for Warcraft III — LowPolyWorks';sideMenus(army);renderCardGrid(`<div class="model-grid">${rows.map(modelCard).join('')}</div>`);mountVariantCards(app.querySelector('.model-grid'));stopUpdateTags=mountModelUpdateTags(app,{...updates.models,...Object.fromEntries(variantGroups.map(group=>[group.id,groupModelUpdate(liveVariants(group).map(variant=>variant.id),updates.models)])),...Object.fromEntries(rows.filter(row=>row.models).map(row=>[row.id,{publishedAt:row.publishedAt,updatedAt:row.updatedAt}]))});return;}
 if(kind==='model'){const row=krellPage?await fetch('model/krell/unit.json',{cache:'no-store'}).then(r=>r.ok?r.json():null):catalogue.find(r=>(r.slug||r.id)===id);if(version!==routeVersion)return;if(!row){if(krellPage){location.replace('/model/krell/');return;}location.hash='armies';return;}recordUsage('view',row.id);history.replaceState(null,'','/model/'+(row.slug||row.id)+'/'+location.search);const army=armies.find(a=>a.id===row.army);document.title=row.name+' — Warcraft III Model — LowPolyWorks';sideMenus(army,row,confirmation);app.innerHTML=`<div class="model-title"><h1>${escape(row.name)}</h1><p class="byline">By: ${authorLinks(row)}</p></div>${variantTabs(row)}<div class="model-layout"><section class="viewer slab" aria-label="Live model viewer"><div class="viewport"><div class="model-stage"><canvas id="model-canvas" aria-label="Live ${escape(row.name)} model. Touch: drag to rotate, pinch to zoom, two fingers to pan. Drag in Rotation mode or Alt-drag to rotate. Right-drag to pan. Shift for fine movement. Scroll to zoom in place. Middle-click toggles Work and Rotation."></canvas><img class="portrait-frame" src="ui/human-portrait-frame.png" alt="" aria-hidden="true"></div><div class="viewport-hint"><span class="mouse-hint">Drag to rotate · Right-drag to pan · Scroll to zoom</span><span class="touch-hint">Drag to rotate · Pinch to zoom · Two fingers to pan</span></div><div id="viewer-message" class="viewer-error">Loading model…</div></div><div class="controls">${timelineMarkup()}<div class="control-row control-sequence model-playback"><label for="sequence">Animation</label><select id="sequence" disabled>${row.sequences.map((s,i)=>`<option value="${i}" ${(s==='Stand'||s==='Stand - 1')?'selected':''}>${escape(s)}</option>`).join('')}</select><button id="loop-animation" class="iron-button" type="button" aria-pressed="false" disabled>Loop <span aria-hidden="true">Off</span></button><button id="play" class="iron-button" disabled>Pause</button></div><details class="viewer-settings mobile-disclosure" open><summary>Viewer settings</summary><div class="control-row control-fields"><label for="team">Team colour</label><select class="team-input" id="team" style="background-color:${TEAM_COLORS[0].rgbHex};color:${neutralTextColor(TEAM_COLORS[0].rgbHex)}" disabled>${TEAM_COLORS.map(colour=>`<option value="${colour.rgbHex}" style="background-color:${colour.rgbHex};color:${neutralTextColor(colour.rgbHex)}">${escape(colour.index===null?'Black (Neutral Hostile)':colour.name)}</option>`).join('')}</select><label for="lighting">Lighting</label><select id="lighting" disabled><option value="game">In game</option><option value="portrait">Portrait</option><option value="none">None</option></select><label for="speed">Speed</label><span class="control-range"><input id="speed" class="range" type="range" min=".25" max="2" step=".25" value="1" disabled><output id="speed-label">1×</output></span><label for="orbit-speed">Orbit speed</label><span class="control-range"><input id="orbit-speed" class="range" type="range" min=".25" max="12" step=".25" value="1" disabled><output id="orbit-speed-label">1×</output></span></div><div class="control-row control-actions model-actions">${effectControlsMarkup()}<button id="orbit" class="iron-button" aria-pressed="false" disabled>Orbit</button><button id="bird-attack" class="iron-button" disabled>Bird Attack</button><button id="reset" class="iron-button" disabled>Reset view</button></div></details></div></section><section class="details slab"><div class="tabs" role="tablist" aria-label="Model information"><button id="tab-description" role="tab" aria-selected="true" aria-controls="tab-content">Description</button><button id="tab-credits" role="tab" aria-selected="false" aria-controls="tab-content" tabindex="-1">Credits</button><button id="tab-changelog" role="tab" aria-selected="false" aria-controls="tab-content" tabindex="-1">Updates (Last:${row.changelog?.[0]?.date ? escape(new Date(row.changelog[0].date).toLocaleDateString('en-GB',{day:'2-digit',month:'2-digit'})) : 'none'})</button></div><div id="tab-content" class="tab-content" role="tabpanel" aria-labelledby="tab-description"></div></section></div>`;
 prepareMobileLayout(app);
 const panel=document.querySelector('#tab-content');const tabNames=['description','credits','changelog'];function tab(name){for(const tabName of tabNames){const b=document.querySelector('#tab-'+tabName),selected=tabName===name;b.setAttribute('aria-selected',selected);b.tabIndex=selected?0:-1;}panel.setAttribute('aria-labelledby','tab-'+name);panel.classList.remove('entering');void panel.offsetWidth;panel.classList.add('entering');panel.scrollTop=0;
 if(name==='description'){panel.innerHTML=`<h2>${escape(row.name)}</h2><div class="lore">${modelNotes(row)}${descriptionParagraphs(row.description)}</div><div class="facts"><div class="fact"><small>Army</small><strong>${army.name}</strong></div><div class="fact"><small>Format</small><strong>Warcraft III · MDX</strong></div><div class="fact"><small>Geometry</small><strong>${row.geosets.length} geosets</strong></div><div class="fact"><small>File size</small>${modelFileSizes(row)}</div></div>`;return;}
 if(name==='changelog'){const entries=row.changelog||[];panel.innerHTML=`<h2>Change Log</h2>${entries.length?entries.map(entry=>`<div class="changelog-entry"><strong>${escape(entry.date)}</strong><p>${escape(entry.text)}</p></div>`).join(''):'<p>Coming soon.</p>'}`;return;}
 const lines=row.credits.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);panel.innerHTML=`<h2>Credits</h2><p class="credit-intro">By: ${authorLinks(row)}</p>${lines.map(line=>{const parts=line.match(/^(.*?)\s+-\s*(.*)$/);return `<div class="credit-row"><strong>${parts?.[2].startsWith(parts[1]+' by ')?escape(parts[1]):creditText(row,parts?parts[1]:line)}</strong>${parts?`<p>${creditText(row,parts[2])}</p>`:''}</div>`;}).join('')}${row.author?`<p class="credit-policy">${escape(row.creditPolicy??`Model by ${row.authors.map(a=>a.name).join(', ')}. Reproduced with permission. Credit the original author when using this model.`)}</p><p><a href="${escape(row.sourceUrl)}" target="_blank" rel="noopener">Original Hive resource · ${escape(row.sourcePack)}</a></p>`:row.authors[0]?.name==='UnsanctionedMagic'?'<p class="credit-policy">You may use this model freely, respecting the original authors’ requests. Credit is not required for UnsanctionedMagic; the original contributors retain their own credit requirements.</p>':''}`;}
 for(const name of tabNames)document.querySelector('#tab-'+name).onclick=()=>tab(name);document.querySelector('.tabs').onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const current=tabNames.findIndex(name=>document.querySelector('#tab-'+name).getAttribute('aria-selected')==='true');const next=e.key==='Home'?0:e.key==='End'?tabNames.length-1:(current+(e.key==='ArrowRight'?1:-1)+tabNames.length)%tabNames.length;tab(tabNames[next]);document.querySelector('#tab-'+tabNames[next]).focus();}};tab(carried?.tab||'description');
 const variantBar=document.querySelector('.variant-tabs');if(variantBar){variantBar.onclick=e=>{const link=e.target.closest('a[data-variant]');if(!link||e.ctrlKey||e.metaKey||e.shiftKey||e.button)return;e.preventDefault();if(link.getAttribute('aria-selected')==='true')return;carry={team:document.querySelector('#team').value,lighting:document.querySelector('#lighting').value,tab:tabNames.find(name=>document.querySelector('#tab-'+name).getAttribute('aria-selected')==='true')};swapping=true;history.pushState(null,'','/model/'+link.dataset.variant+'/');route();};variantBar.onkeydown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const links=[...variantBar.querySelectorAll('a')],current=links.findIndex(a=>a.getAttribute('aria-selected')==='true');links[(current+(e.key==='ArrowRight'?1:-1)+links.length)%links.length].click();};}
 const viewport=document.querySelector('.viewport');
 const updateTimeline=mountTimeline(app,time=>{birdDecay=null;viewer.seek(time);});
 for(const button of app.querySelectorAll('#reset, #reset-viewpoint'))button.onclick=()=>viewer.reset();
 const loopButton=document.querySelector('#loop-animation');
 function updateLoopButton(looping){
  loopButton.setAttribute('aria-pressed',looping);
  loopButton.firstElementChild.textContent=looping?'On':'Off';
 }
 try{const previewRow=prepareModelAssets(row);const {createViewer}=await import('./viewer.js?v=20261204-model-loading');if(version!==routeVersion)return;const next=await createViewer(document.querySelector('#model-canvas'),previewRow,{teamColor:carried?.team||army.teamColour||TEAM_COLORS[0].rgbHex,onTimeChange:time=>{if(version===routeVersion)updateTimeline(time);},onPortraitModeChange:active=>{viewport.classList.toggle('portrait-mode',active);},onLightingChange:mode=>{if(version===routeVersion)document.querySelector('#lighting').value=mode;},onPlayingChange:playing=>{if(version!==routeVersion)return;document.querySelector('#play').textContent=playing?'Pause':'Play';if(!playing&&birdDecay?.version===version){const index=birdDecay.index;birdDecay=null;document.querySelector('#sequence').value=index;updateLoopButton(viewer.sequence(index));viewer.play();}}});if(version!==routeVersion){next.dispose();return;}viewer=next;mountEffectControls(app,viewer);const teamInput=document.querySelector('#team');teamInput.value=carried?.team||army.teamColour||TEAM_COLORS[0].rgbHex;teamInput.style.backgroundColor=teamInput.value;teamInput.style.color=neutralTextColor(teamInput.value);document.querySelector('#viewer-message').remove();for(const input of document.querySelectorAll('.controls button,.controls input:not(#animation-time),.controls select'))input.disabled=false;loopChoice=null;
 updateLoopButton(viewer.looping());
 loopButton.onclick=()=>{
  birdDecay=null;
  loopChoice=!viewer.looping();
  viewer.loop(loopChoice);
  updateLoopButton(loopChoice);
  if(loopChoice)viewer.play();
 };
 document.querySelector('#sequence').onchange=e=>{
  birdDecay=null;
  if(viewer.sequence(+e.target.value)!==loopChoice&&loopChoice!==null)viewer.loop(loopChoice);
  updateLoopButton(viewer.looping());
  viewer.play();
 };
 wheelSelect(document.querySelector('#team'));
 wheelSelect(document.querySelector('#lighting'));
 wheelSelect(document.querySelector('#sequence'));document.querySelector('#play').onclick=e=>e.target.textContent=viewer.pause()?'Pause':'Play';document.querySelector('#speed').oninput=e=>{viewer.speed(+e.target.value);document.querySelector('#speed-label').textContent=e.target.value+'×';};document.querySelector('#orbit-speed').oninput=e=>{viewer.orbitSpeed(+e.target.value);document.querySelector('#orbit-speed-label').textContent=e.target.value+'×';};document.querySelector('#team').onchange=async e=>{await viewer.colour(e.target.value);e.target.style.backgroundColor=e.target.value;e.target.style.color=neutralTextColor(e.target.value);};document.querySelector('#orbit').onclick=e=>e.target.setAttribute('aria-pressed',viewer.rotate());document.querySelector('#lighting').value=viewer.lighting();document.querySelector('#lighting').onchange=e=>viewer.lighting(e.target.value);const birdButton=document.querySelector('#bird-attack'),death=row.sequences.findIndex(name=>/^death/i.test(name)),decay=row.sequences.findIndex(name=>/^decay flesh/i.test(name));if(death<0){birdButton.disabled=true;birdButton.title='This model has no Death animation';}else{armBirdAttack(birdButton,row.id);birdButton.onclick=()=>{birdAttacks.set(row.id,performance.now());armBirdAttack(birdButton,row.id);const strike=()=>{if(version!==routeVersion)return;document.querySelector('#sequence').value=death;viewer.sequence(death);viewer.loop(false);updateLoopButton(false);birdDecay=decay>=0?{version,index:decay}:null;viewer.play();};if(window.dispatchEvent(new CustomEvent('lowpolyworks:bird-attack',{cancelable:true,detail:{element:document.querySelector('#model-canvas'),onHit:strike}})))strike();else countShredder('attack');};}if(carried){if(carried.lighting){viewer.lighting(carried.lighting);document.querySelector('#lighting').value=carried.lighting;}document.querySelector('.variant-tabs [aria-selected=true]')?.focus({preventScroll:true});}window.__modelReady=true;}catch(e){if(version===routeVersion)document.querySelector('#viewer-message').textContent='The preview could not load: '+e.message;console.error(e);}return;}
 document.title='Warhammer Fantasy Models for Warcraft III — WarhammerCraft';sideMenus();renderCardGrid(`<div class="army-grid">${armyCardOrder.map((a,armyIndex)=>`<a class="army-card slab" href="/army/${a.id}/"><i class="chain left" aria-hidden="true"></i><i class="chain right" aria-hidden="true"></i><div class="army-picture" data-army="${a.id}" style="--aura:${a.colour}">${a.image?`<img class="army-composite" loading="${armyIndex<3?'eager':'lazy'}" decoding="async" src="${escape(a.image)}?v=${escape(a.imageVersion)}" alt="${escape(a.name)}">`:a.id==='warriors-of-chaos'&&chooseChaosArmyPicture()?"<img class=\"army-alternate\" src=\"thumbs/army-chaos-four-warriors.png?v=d32d9fd35398\" alt=\"Khorne Basher and dual-sword Slaanesh in front, with Tzeentch and Nurgle on the flanks\">":a.models.map((id,index)=>`<img loading="${armyIndex<3?'eager':'lazy'}" decoding="async" class="formation-unit ${['front','rear-left','rear-right'][index]}" style="--body-height:${baseCatalogue.find(r=>r.id===id).formationBodyHeight??1}" src="thumbs/formation-${id}-${['front','left','right'][index]}.png?v=${id==='aspiring'?'20261027-aspiring15':id==='blood-dragon'?'20261122-blood-dragon-formation-97ca3904':'20261020-approved-formations'}" alt="${escape(baseCatalogue.find(r=>r.id===id).name)}">`).join('')}</div><div class="army-caption"><h2>${a.name}</h2><div class="caption-meta"><span>${catalogue.filter(r=>r.army===a.id).length} model variants</span></div></div></a>`).join('')}</div>`);
}
document.querySelector('#catalogue-summary').addEventListener('click',event=>{const link=event.target.closest('a[data-download]');if(link)recordUsage('download',link.dataset.model,link.dataset.download);});
recordUsage('visit');
document.addEventListener('click',event=>{if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;const link=event.target.closest('a[href]');if(!link||link.target||link.hasAttribute('download'))return;const url=new URL(link.href,location.href);if(url.origin!==location.origin)return;if(/^\/(?:warhammercraft|army\/[a-z0-9-]+)\/$/.test(url.pathname)&&!url.hash){event.preventDefault();const href=url.pathname+url.search;if(location.pathname+location.search+location.hash!==href){history.pushState(null,'',href);route();}return;}const next=readMdlxlRoute(url);if(!next)return;event.preventDefault();const search=new URLSearchParams(url.search),language=document.getElementById('tutorial-language')?.value||new URLSearchParams(location.search).get('lang');if(language&&!search.has('lang'))search.set('lang',language);const href=mdlxlHref(next.section,next.tutorial,search);if(location.pathname+location.search+location.hash!==href)history.pushState(null,'',href);route();});
window.addEventListener('hashchange',route);window.addEventListener('popstate',()=>{if(/^\/model\//.test(location.pathname)&&/^\/model\//.test(document.querySelector('.variant-tabs a')?.pathname||''))swapping=true;route();});route();
startFrameSnap();
import('./menu-visitor.js?v=20261203-instant-test').then(({startMenuVisitor})=>startMenuVisitor({onInteraction:countShredder,chestTracking:()=>{
 if(!usageAllowed())return {};
 const headers={'x-lpw-count':'1'};
 try{headers['x-lpw-visitor']=browserVisitorId();}catch{}
 if(new URLSearchParams(location.search).has('tracking-test'))headers['x-lpw-testing']='1';
 return headers;
}}));

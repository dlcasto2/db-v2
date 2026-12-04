'use strict';
const projects=['DevonCraft','nspGL','Related projects'];
const kinds=['Repository','Branch','Commit','Conflict','CI run','Artifact','Test','Crash','Terrain','Texture','Chunk loading','Compatibility','Fix','Build'];
const states=['Outstanding issue','Planned fix','Untested change','Confirmed fix','Reported result','Verified good'];
const definitions=[
 ['title','Title','text',true],['project','Project',projects],['kind','Record type',kinds],['status','Status',states],['date','Date','date'],['target','Device / OS','text'],['branch','Branch','text'],['commit','Commit SHA','text'],['url','Repository / evidence URL','url'],['artifact','Artifact name or path','text'],['ci','CI run URL','url'],['result','Test result / reproduction','textarea'],['terrain','Terrain generation','textarea'],['textures','Textures','textarea'],['chunks','Chunk loading','textarea'],['native','Native code / frozen plumbing','textarea'],['assets','Resource / UI assets','textarea'],['notes','Notes / next action','textarea']
];
const cas='OG TI-Nspire CAS / Clickpad · OS 3.9.0.463';
const seed=(id,project,kind,status,title,extra={})=>({id,project,kind,status,title,...extra});
const initial=[
 seed('dc','DevonCraft','Repository','Reported result','DevonCraft repository',{url:'https://github.com/dlcasto2/DevonCraft'}),
 seed('gl','nspGL','Repository','Reported result','nspGL repository',{url:'https://github.com/dlcasto2/nspGL'}),
 seed('db','Related projects','Repository','Reported result','db-v2 / Abyssal Transcendence',{url:'https://github.com/dlcasto2/db-v2'}),
 seed('template-cas','nspGL','Compatibility','Untested change','Original non-color CAS startup',{target:cas,result:'Check launch, quit, document reopen and restart on original hardware.'}),
 seed('template-ndless','nspGL','Compatibility','Untested change','Ndless install and launch',{target:cas,result:'Record installer version and confirm app launch on the calculator.'}),
 seed('template-timer','nspGL','Compatibility','Untested change','Clickpad timer and grayscale',{target:cas,result:'Check timer wrap, grayscale levels and display packing on hardware.'}),
 seed('template-stack','nspGL','Compatibility','Untested change','QuickJS stack safety',{target:cas,result:'Check stack limits and verify deep calls on hardware.'}),
 seed('template-desktop','Related projects','Compatibility','Untested change','Windows 7 and desktop support',{target:'Windows 7 / desktop',result:'Record build, launch, input and save/load results.'}),
];
const key='devon-apps-v1';
const clean=x=>Object.fromEntries(['id',...definitions.map(d=>d[0])].filter(k=>typeof x[k]==='string').map(k=>[k,x[k]]));
let data={records:initial,baselines:[]};
try{const saved=localStorage.getItem(key);if(saved)data=JSON.parse(saved)}catch{}
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link=(v,label)=>{try{const u=new URL(v);if(['http:','https:'].includes(u.protocol))return '<a target="_blank" rel="noopener noreferrer" href="'+esc(u.href)+'">'+esc(label)+'</a>'}catch{}return '—'};
const save=(next,message)=>{try{localStorage.setItem(key,JSON.stringify(next));data=next;render();$('notice').textContent=message;return true}catch{$('notice').textContent='Storage is unavailable or full. Your previous records are intact.';alert($('notice').textContent);return false}};
const views=[['overview','Overview','◈'],['DevonCraft','DevonCraft','▦'],['nspGL','nspGL','▤'],['Related projects','Related projects','◇'],['regression','Regression log','△'],['compatibility','Compatibility','✓'],['baseline','Verified baseline','▣']];
const names=Object.fromEntries(views.map(([v,n])=>[v,n]));
const active=()=>{try{const v=decodeURIComponent(location.hash.slice(1));return Object.hasOwn(names,v)?v:'overview'}catch{return 'overview'}};
const pills=s=>'<span class="pill '+({'Outstanding issue':'issue','Verified good':'good','Confirmed fix':'good','Untested change':'untested'}[s]||'')+'">'+esc(s)+'</span>';
const byId=id=>data.records.find(r=>r.id===id);
const visible=r=>!r.archived;
function table(records){
 return records.length?'<div class="rows"><table><thead><tr><th>Record</th><th>Type</th><th>Status</th><th>Evidence</th></tr></thead><tbody>'+records.map(r=>'<tr><td><button class="titlebutton" data-edit="'+esc(r.id)+'">'+esc(r.title)+'</button><small>'+esc([r.project,r.target,r.date,r.branch].filter(Boolean).join(' · '))+'</small></td><td>'+esc(r.kind)+'</td><td>'+pills(r.status)+'</td><td>'+[r.url&&link(r.url,'Link'),r.ci&&link(r.ci,'CI run'),r.artifact&&'<small>'+esc(r.artifact)+'</small>'].filter(Boolean).join(' ')+'</td></tr>').join('')+'</tbody></table></div>':'<p>No matching records.</p>';
}
const summaries={overview:'Track builds, device tests, and regressions across your projects.',DevonCraft:'Terrain, textures, chunk loading, and calculator and desktop builds.',nspGL:'Clickpad startup, display, timing and QuickJS runtime.', 'Related projects':'Track db-v2, Abyssal Transcendence, and desktop integration.',regression:'Review crashes, merge conflicts, and changes that affect working builds.',compatibility:'Record evidence for the original CAS, Ndless, and desktop targets.',baseline:'Pin verified builds and compare terrain, textures, and device results.'};
let left='', right='', query='', status='', type='';
function baseView(records){
 const options=(selected,includePins)=>'<option value="">Select a build</option>'+ (includePins?data.baselines.map(b=>'<option value="pin:'+esc(b.id)+'" '+(selected==='pin:'+b.id?'selected':'')+'>'+esc(b.snapshot.title)+' (pinned)</option>').join(''):'')+records.map(r=>'<option value="'+esc(r.id)+'" '+(selected===r.id?'selected':'')+'>'+esc(r.title)+'</option>').join('');
 if(!left)left=data.baselines.length?'pin:'+data.baselines.at(-1).id:'';
 const pinned=left.startsWith('pin:')?data.baselines.find(b=>'pin:'+b.id===left)?.snapshot:byId(left);
 const candidate=byId(right);
 return '<section class="panel"><h2>Pinned snapshots</h2><p>Pin a record after you verify the specific build. Each snapshot keeps its original values; future edits can be pinned as another snapshot.</p>'+
 (data.baselines.length?data.baselines.map(b=>'<p>'+esc(b.snapshot.project+' · '+b.snapshot.title+' · '+b.snapshot.commit+' · '+b.date)+'</p>').join(''):'<p>No exact build has been verified and pinned yet.</p>')+
 '<div class="toolbar"><label>Verified build<select id="pinChoice"><option value="">Select a verified build</option>'+records.filter(r=>r.status==='Verified good').map(r=>'<option value="'+esc(r.id)+'">'+esc(r.title)+'</option>').join('')+'</select></label><button id="pin">Pin snapshot</button></div></section>'+
 '<section class="panel"><h2>Build comparison</h2><div class="toolbar"><label>Baseline or older build<select id="left">'+options(left,true)+'</select></label><label>Candidate build<select id="right">'+options(right,false)+'</select></label></div>'+
 '<table class="comparison"><thead><tr><th>Field</th><th>'+esc(pinned?.title||'Older build')+'</th><th>'+esc(candidate?.title||'Candidate build')+'</th></tr></thead><tbody>'+definitions.filter(d=>['status','target','branch','commit','artifact','result','terrain','textures','chunks','native','assets','notes'].includes(d[0])).map(([k,label])=>'<tr><th>'+esc(label)+'</th><td>'+esc(pinned?.[k]||'—')+'</td><td>'+esc(candidate?.[k]||'—')+'</td></tr>').join('')+'</tbody></table></section>'+
 '<section class="panel"><h2>Frozen plumbing</h2><p>Keep known-good startup and other frozen paths unless Devon explicitly approves a change. Record native changes and resource/UI asset changes in their own fields. Capture the exact revision and evidence before promoting a candidate.</p></section>';
}
function render(){
 const view=active(), all=data.records.filter(visible);
 $('nav').innerHTML=views.map(([v,n,i],idx)=>([0,1,4].includes(idx)?'<p>'+({0:'WORKSPACE',1:'PROJECTS',4:'QUALITY'}[idx])+'</p>':'')+'<button data-view="'+esc(v)+'" '+(view===v?'aria-current="page"':'')+'><span>'+i+'</span>'+n+'</button>').join('');
 $('crumb').textContent='Workspace / '+names[view];
 $('hero').innerHTML='<section class="hero"><div><div class="eyebrow">'+(projects.includes(view)?'Project workspace':'Development workspace')+'</div><h1>'+names[view]+'</h1><p>'+summaries[view]+'</p></div><button class="primary" id="add">+ Add record</button></section>';
 let rows=all.filter(r=>projects.includes(view)?r.project===view:view==='compatibility'?r.kind==='Compatibility':view==='regression'?['Crash','Conflict','Terrain','Texture','Chunk loading'].includes(r.kind)||r.status==='Outstanding issue':true);
 const overview=view==='overview'?'<div class="grid">'+[['Tracked records',all.length],['Outstanding issues',all.filter(r=>r.status===states[0]).length],['Untested changes',all.filter(r=>r.status===states[2]).length],['Pinned baselines',data.baselines.length]].map(([s,n])=>'<div class="card"><small>'+s+'</small><div class="metric">'+n+'</div></div>').join('')+'</div>':'';
 const select=(id,vals,value,label)=>'<select id="'+id+'" aria-label="'+label+'"><option value="">All '+label.toLowerCase()+'</option>'+vals.map(v=>'<option '+(v===value?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select>';
 $('content').innerHTML=view==='baseline'?baseView(all):overview+'<section class="panel"><div class="panelhead"><h2>'+({overview:'Development records',compatibility:'Device checklist',regression:'Logged regressions'}[view]||'Project records')+'</h2></div><div class="toolbar"><input id="search" type="search" aria-label="Search records" placeholder="Search records" value="'+esc(query)+'">'+select('status',states,status,'Statuses')+select('type',kinds,type,'Types')+'</div><div id="results"></div></section>';
 if(view==='baseline'){
  $('left').onchange=e=>{left=e.target.value;render()};$('right').onchange=e=>{right=e.target.value;render()};
  $('pin').onclick=()=>{const r=byId($('pinChoice').value);if(!r||r.status!=='Verified good'||!r.commit?.trim()||!r.target?.trim()||!r.result?.trim()){ $('notice').textContent='Choose a verified record with a commit, target and test result.';return }const b={id:crypto.randomUUID(),date:new Date().toISOString().slice(0,10),snapshot:{...r}};if(save({...data,baselines:[...data.baselines,b]},'Verified snapshot pinned.')){left='pin:'+b.id;render()}};
 }else{
  const filter=()=>{$('results').innerHTML=table(rows.filter(r=>(!status||r.status===status)&&(!type||type===r.kind)&&Object.values(r).join(' ').toLowerCase().includes(query.trim().toLowerCase())))};
  $('search').oninput=e=>{query=e.target.value;filter()};$('status').onchange=e=>{status=e.target.value;filter()};$('type').onchange=e=>{type=e.target.value;filter()};filter();
 }
}
let editing='';
function edit(r){
 editing=r?.id||'';
 const view=active();
 const defaults={project:projects.includes(view)?view:projects[0],kind:view==='compatibility'?'Compatibility':view==='regression'?'Crash':view==='baseline'?'Build':'Commit',status:view==='regression'?states[0]:states[2]};
 $('formtitle').textContent=r?'Edit record':'Add record';
 $('fields').innerHTML=definitions.map(([k,label,spec,required])=>{
  const v=r?.[k]??defaults[k]??'';
  const control=Array.isArray(spec)?'<select name="'+k+'">'+spec.map(o=>'<option '+(v===o?'selected':'')+'>'+esc(o)+'</option>').join('')+'</select>':spec==='textarea'?'<textarea name="'+k+'">'+esc(v)+'</textarea>':'<input name="'+k+'" type="'+spec+'" '+(required?'required ':'')+'value="'+esc(v)+'">';
  return '<label '+(spec==='textarea'?'class="wide"':'')+'>'+label+control+'</label>';
 }).join('');
 $('archive').hidden=!r;
 $('dialog').showModal();
}
$('editor').onsubmit=e=>{
 e.preventDefault();
 const r={id:editing||crypto.randomUUID(),...Object.fromEntries([...new FormData(e.target)].map(([k,v])=>[k,v.trim()]))};
 if(!r.title){e.target.elements.title.focus();return}
 const records=editing?data.records.map(x=>x.id===editing?r:x):[r,...data.records];
 if(save({...data,records},'Record saved.'))$('dialog').close();
};
$('close').onclick=()=>$('dialog').close();
$('archive').onclick=()=>{if(confirm('Archive this record? Pinned snapshots will remain available.'))if(save({...data,records:data.records.map(r=>r.id===editing?{...r,archived:true}:r)},'Record archived.'))$('dialog').close()};
document.addEventListener('click',e=>{
 const button=e.target.closest('button');if(!button)return;
 if(button.dataset.view)location.hash=encodeURIComponent(button.dataset.view);
 if(button.dataset.edit){const r=byId(button.dataset.edit);if(r)edit(r)}
 if(button.id==='add')edit();
});
window.addEventListener('hashchange',()=>{query=status=type='';$('notice').textContent='';render()});
$('export').onclick=()=>{
 const url=URL.createObjectURL(new Blob([JSON.stringify({schema:1,...data},null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='devon-apps-records.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('import').onclick=()=>$('file').click();
$('file').onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return;
 try{
  const incoming=JSON.parse(await f.text());
  const valid=r=>r&&typeof r.id==='string'&&r.id&&typeof r.title==='string'&&r.title.trim()&&projects.includes(r.project)&&kinds.includes(r.kind)&&states.includes(r.status);
  if(incoming.schema!==1||!Array.isArray(incoming.records)||!Array.isArray(incoming.baselines)||!incoming.records.every(valid)||!incoming.baselines.every(b=>b&&typeof b.id==='string'&&typeof b.date==='string'&&valid(b.snapshot)&&b.snapshot.status==='Verified good'&&b.snapshot.commit&&b.snapshot.target&&b.snapshot.result))throw Error();
  const records=new Map(data.records.map(r=>[r.id,r])), baselines=new Map(data.baselines.map(b=>[b.id,b]));
  let added=0;
  for(const item of incoming.records)if(!records.has(item.id)){records.set(item.id,{...clean(item),archived:item.archived===true});added++}
  for(const b of incoming.baselines)if(!baselines.has(b.id)){baselines.set(b.id,{id:b.id,date:b.date,snapshot:clean(b.snapshot)});added++}
  save({records:[...records.values()],baselines:[...baselines.values()]},added+' new records or snapshots imported. Existing entries kept.');
 }catch{$('notice').textContent='Choose a valid devon://apps JSON export.'}
};
render();

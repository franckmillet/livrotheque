const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const script=fs.readFileSync(process.argv[2]||'app.js','utf8');
const range=(start,end)=>{
  const a=script.indexOf(start),b=script.indexOf(end,a+start.length);
  assert.ok(a>=0&&b>a,start);return script.slice(a,b);
};
const fixture={type:'livre_partage',shareVersion:1,collection:{name:'Origine',kind:'collection',editions:[{name:'Éditeur',country:'FR',books:[{title:'Livre test',author:'Auteur',publisher:'Éditeur',isbn:'9782070360249',owned:true,read:true,loan:'Expéditeur'}]}]}};
const state={
  data:[{id:'p',name:'Publique',kind:'collection',editions:[]},{id:'a',name:'Privée vide',kind:'private',editions:[]},{id:'b',name:'Privée remplie',kind:'private',editions:[{id:'e',name:'Éditeur',books:[{id:'old',title:'Autre livre',owned:true}]}]}],
  profiles:[],activeProfile:'first',current:null,edition:null, pendingBackup:null,
  sessionImages:new Map(),structuredClone,console,
  elements:{},html:'',modal:{open:false,querySelectorAll:()=>[]},
  books:c=>c.editions.flatMap(e=>e.books),
  esc:v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),
  btn:(label,action)=>'<button onclick="'+action+'">'+label+'</button>',
  coverThumb:()=>'<img>',collectionImage:()=>'',placeholder:()=> 'data:image/png;base64,abc',
  norm:v=>String(v??'').toLowerCase(),publisherKey:v=>String(v??'').toLowerCase(),
  sameEdition:(a,b)=>a.isbn&&b.isbn?a.isbn===b.isbn:a.title===b.title&&a.author===b.author,
  isMoved:()=>false,uid:(()=>{let i=0;return()=>String(++i)})(),
  show(html){state.html=html;state.modal.open=true;state.elements={sharedPrivateOwned:{checked:false},sharedPrivateRead:{checked:false},sharedPrivateImport:{disabled:true}}},
  closeM(){state.modal.open=false},render(){},msg(){},alert(m){throw Error(m)},
  syncProfile(){state.profiles.find(p=>p.id===state.activeProfile).data=state.data},
  async save(){state.syncProfile();state.saved=structuredClone(state.profiles)},
  $:id=>state.elements[id],
};
state.profiles=[{id:'first',data:state.data},{id:'second',data:[{id:'other',name:'Privée autre profil',kind:'private',editions:[]}]}];
const ctx=vm.createContext(state);
vm.runInContext(range('function destinationRow(','function chooseDestinationEdition(')+
  range('async function importBackup(','async function restoreAll(')+
  script.slice(script.indexOf('/* Portable, typed sharing files.')),ctx);
const run=s=>vm.runInContext(s,ctx);
async function input(raw){
  const element={files:[{text:async()=>JSON.stringify(raw)}],value:'selected'};
  await state.importBackup(element);assert.equal(element.value,'');state.chooseSharedDestination();
}
function rows(){return [...state.html.matchAll(/class="destination-name"><b>(.*?)<\/b>/g)].map(m=>m[1])}
function confirm(index,flags){
  state.confirmSharedPrivate(index);
  const {sharedPrivateOwned:o,sharedPrivateRead:r,sharedPrivateImport:a}=state.elements;
  assert.equal(o.checked,false);assert.equal(r.checked,false);assert.equal(a.disabled,true);
  o.checked=flags.owned;r.checked=flags.read;o.onchange();assert.equal(a.disabled,false);a.onclick();
}
(async()=>{
  await input({...fixture,type:'collection_partagee'});
  assert.deepEqual(rows(),['Privée vide','Privée remplie','Publique']);
  assert.ok(!state.html.includes('Privée autre profil'));
  confirm(1,{owned:false,read:true});await new Promise(r=>setImmediate(r));
  const b=state.books(state.data[1])[0];
  assert.deepEqual([b.title,b.owned,b.read,b.loan,state.data.length],['Livre test',false,true,'',3]);
  assert.equal(state.saved[0].data[1].editions[0].books[0].title,'Livre test');
  assert.equal(state.profiles[1].data[0].editions.length,0);
  await input(fixture);confirm(1,{owned:true,read:false});await new Promise(r=>setImmediate(r));
  assert.equal(state.books(state.data[1]).length,1);assert.equal(state.books(state.data[1])[0].owned,false);
  const multiple=structuredClone(fixture);multiple.type='collection_partagee';multiple.collection.editions[0].books.push({title:'Second'});
  await input(multiple);assert.deepEqual(rows(),['Publique']);
  await state.applySharedImport('existing',1,{owned:true});assert.equal(state.books(state.data[1]).length,1);
  // A stale dialog cannot import into a different active profile.
  await input(fixture);state.activeProfile='second';state.data=state.profiles[1].data;
  await state.applySharedImport('existing',0,{owned:true});assert.equal(state.books(state.data[0]).length,0);
  await input(fixture);assert.deepEqual(rows(),['Privée autre profil']);
  confirm(0,{owned:true,read:false});await new Promise(r=>setImmediate(r));
  assert.equal(state.books(state.data[0])[0].owned,true);
  state.data.push({id:'empty',kind:'private',name:'Privée manuelle vide',editions:[]});
  state.chooseExisting();assert.ok(!rows().includes('Privée manuelle vide'));
  console.log('PASS',process.argv[2],'import JSON/TXT logique réelle, privées vides/remplies, état local, doublons, multi-livre exclu, profil actif, parcours manuel');
})().catch(e=>{console.error(e);process.exit(1)});

const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{xml2js}=require('xml-js');
const app=fs.readFileSync(process.argv[2]||__dirname+'/app.js','utf8');
const range=(a,b)=>{const start=app.indexOf(a),end=app.indexOf(b,start+1);assert.ok(start>=0&&end>start,a);return app.slice(start,end)};
class Element{
 constructor(raw,parentElement){this.raw=raw;this.parentElement=parentElement;this.localName=(raw.name||'').split(':').pop();this.children=(raw.elements||[]).filter(x=>x.type==='element').map(x=>new Element(x,this))}
 getAttribute(k){return this.raw.attributes?.[k]||null}
 get textContent(){return (this.raw.elements||[]).map(x=>x.type==='text'?x.text:x.type==='cdata'?x.cdata:new Element(x,this).textContent).join('')}
 getElementsByTagNameNS(ns,tag){return this.children.flatMap(x=>[...(x.localName===tag?[x]:[]),...x.getElementsByTagNameNS(ns,tag)])}
}
const title="L'herbe bleue", isbn="9782266132640";
const openFixture={docs:[{title:'Go Ask Alice',author_name:['Beatrice Sparks'],editions:{docs:[{title:"L'Herbe bleue",key:'/books/OL8890530M',language:['fre'],isbn:[isbn,'2266132644'],publisher:['Pocket'],publish_date:['2003']}]}},{title,author_name:['Anonymous'],editions:{docs:[{title,key:'/books/OL32700656M',language:['fre'],isbn:['9782266027151'],publisher:['Les Presses de la Cité'],publish_date:['1973']}]}}]};
const googleFixture={totalItems:1,items:[{volumeInfo:{title,authors:['Beatrice Sparks'],publisher:'Pocket',publishedDate:'2003',language:'fr',industryIdentifiers:[{type:'ISBN_13',identifier:isbn}]}}]};
const noBooks='<searchRetrieveResponse><numberOfRecords>0</numberOfRecords></searchRetrieveResponse>',diagnostic='<searchRetrieveResponse><diagnostics><diagnostic><message>erreur de traitement</message></diagnostic></diagnostics></searchRetrieveResponse>';
let scenario='partial',calls=[];
const dom={query:{value:title},results:{isConnected:true,innerHTML:''},searchStatus:{isConnected:true,textContent:''},voiceStatus:{isConnected:true,textContent:''},m_title:{value:title},m_author:{value:''},m_publisher:{value:''},m_isbn:{value:''}};
const context=vm.createContext({$:id=>dom[id],results:[],catalog:false,publisherMode:'',col:()=>null,enrichCovers:async()=>{},btn:()=>'',esc:s=>String(s??''),placeholder:()=>'',manualKeys:['title','author','publisher','isbn'],stopBookVoice:()=>{},showManualResults:()=>{dom.manualShown=true},manualRetry:r=>{dom.retry=r},identifyBook:()=>{dom.identified=true},console,URL,URLSearchParams,AbortSignal,DOMParser:class{parseFromString(raw){return new Element(xml2js(raw,{compact:false}))}},localStorage:{getItem:()=>''},fetch:async(url)=>{
 const u=new URL(url);calls.push(u.hostname);let payload,status=200;
 if(u.hostname==='catalogue.bnf.fr')payload=scenario==='live'?fs.readFileSync(process.env.BNF_FIXTURE,'utf8'):scenario==='empty'?noBooks:diagnostic;
 else if(u.hostname==='www.googleapis.com'){if(scenario==='merge')payload=googleFixture;else if(scenario==='empty')payload={totalItems:0};else status=429;}
 else if(u.hostname==='openlibrary.org'){if(scenario==='allFailed')status=503;else if(scenario==='empty')payload={docs:[]};else if(scenario==='live')payload=JSON.parse(fs.readFileSync(process.env.OL_FIXTURE,'utf8'));else payload=openFixture;}
 return {ok:status===200,status,text:async()=>payload,json:async()=>payload};
},bookLang:'fre'});
vm.runInContext(range('function countryLabel','function isbnFailure')+range('function isbnFailure','async function enrichCovers')+range('async function json(url)','let bookSearchGeneration')+'\n'+range('let bookSearchGeneration','async function importSelected')+range('function groupBooks','let catalog=false')+range('let manualDraft=null;','function showManualResults')+'\n'+range('function coverISBN(raw)','function coverTitleKey')+range('function normalizeBnfArk(raw)','function directCoverCandidates')+'\n'+app.match(/function authorKey\([^}]+}/)[0],context);
context.placeholder=()=>'';
(async()=>{
 const run=async s=>{scenario=s;calls=[];return JSON.parse(JSON.stringify(await context.searchText(title,{isConnected:true})))};
 let a=await run('partial');assert.equal(a.books.length,2);assert.deepEqual(a.errors,['BnF','Google Books']);assert.match(context.textSearchMessage(a.errors,a.books.length),/Recherche partielle/);console.log('PASS BnF diagnostic + Google 429 : deux éditions conservées');
 a=await run('merge');assert.equal(a.books.length,2);assert.deepEqual(a.books.find(b=>b.isbn===isbn).sources,['Google Books','Open Library']);console.log('PASS fusion ISBN, éditions distinctes préservées');
 a=await run('allFailed');assert.equal(a.books.length,0);assert.match(context.textSearchMessage(a.errors,0),/Recherche indisponible/);console.log('PASS échec total non masqué');
 a=await run('empty');assert.equal(a.books.length,0);assert.match(context.textSearchMessage(a.errors,0),/Aucun livre trouvé/);console.log('PASS aucun résultat distingué');
 scenario='partial';await context.runSearch();assert.equal(context.results.length,2);assert.match(dom.searchStatus.textContent,/Recherche partielle/);assert.match(dom.results.innerHTML,/Herbe bleue/i);console.log('PASS parcours recherche, affichage résultats et avertissement'); 
 await context.manualIdentify();assert.equal(context.results.length,2);assert.equal(dom.manualShown,true);console.log('PASS parcours saisie manuelle / vocale par titre seul');
 a=await context.searchText(title,{isConnected:true},()=>false);assert.equal(a.books.length,0);console.log('PASS annulation / recherche périmée');
 if(process.env.BNF_FIXTURE&&process.env.OL_FIXTURE){a=await run('live');assert.ok(a.books.some(b=>b.isbn===isbn));assert.ok(a.books.some(b=>b.title.toLowerCase().includes("herbe bleue")));assert.deepEqual(a.errors,['Google Books']);console.log('PASS réponses réelles BnF/Open Library + Google 429 :',a.books.length,'références')}
})().catch(e=>{console.error(e);process.exit(1)});

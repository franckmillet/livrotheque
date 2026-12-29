const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const native = fs.existsSync(path.join(root, 'native.js'));
const fixture = {type:'livre_partage',shareVersion:1,collection:{name:'Origine',kind:'collection',editions:[{name:'Éditeur',country:'FR',books:[{title:'Livre partagé',author:'Auteur test',publisher:'Éditeur',isbn:'9782070360249',owned:true,read:true,loan:'Expéditeur'}]}]}};
(async()=>{
  const server=http.createServer((req,res)=>{
    const pathname=new URL(req.url,'http://localhost').pathname;
    const file=path.join(root,pathname==='/'?'index.html':pathname);
    try {res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':file.endsWith('.png')?'image/png':'application/json'});res.end(fs.readFileSync(file))}
    catch {res.writeHead(404);res.end()}
  }).listen(0,'127.0.0.1');
  await new Promise(r=>server.once('listening',r));
  let browser;
  try {
    browser=await chromium.launch({executablePath:process.env.CHROMIUM || chromium.executablePath(),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
    const page=await browser.newPage({viewport:{width:393,height:873}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://**',r=>r.abort());await page.route('**/sw.js',r=>r.abort());
    if(native)await page.addInitScript(()=>{window.LivroAndroid={saveText(){return ''},finishApp(){},stopSpeaking(){}}});
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.waitForFunction(()=>typeof previewShared==='function'&&db);
    await page.evaluate(async()=>{
      profiles=[{id:'p1',name:'Franck',language:'fre',data:[
        {id:'public',name:'Collection publique',kind:'collection',editions:[]},
        {id:'private1',name:'Ma collection privée',kind:'private',editions:[]},
        {id:'private2',name:'Autre collection privée',kind:'private',editions:[{id:'ed2',name:'Éditeur',books:[{id:'book2',title:'Autre livre',author:'Auteur',publisher:'Éditeur',read:true}]}]}
      ]},{id:'p2',name:'Autre utilisateur',language:'fre',data:[{id:'other',name:'Privée autre utilisateur',kind:'private',editions:[]}]}];
      activateProfile('p1');await save();render();
    });
    async function importFile(raw,name='partage.txt'){
      await page.locator('#restore').setInputFiles({name,mimeType:name.endsWith('.json')?'application/json':'text/plain',buffer:Buffer.from(JSON.stringify(raw))});
      await page.locator('#modal').getByRole('heading',{name:raw.type==='livre_partage'?'Importer un livre':'Importer une collection'}).waitFor();
      await page.getByText(raw.type==='livre_partage'?'Choisir une autre collection':'Fusionner avec une collection existante',{exact:true}).click();
    }
    const modal=page.locator('#modal');
    const names=()=>modal.locator('.destination-name b').allTextContents();
    // Before: the first scenario below missed private collections solely because the type was collection_partagee.
    await importFile({...fixture,type:'collection_partagee'},'collection.json');
    assert.deepEqual(await names(),['Ma collection privée','Autre collection privée','Collection publique']);
    assert.equal(await modal.getByText('Privée autre utilisateur',{exact:true}).count(),0);
    await modal.getByText('Ma collection privée',{exact:true}).click();
    assert.equal(await page.locator('#sharedPrivateImport').isDisabled(),true);
    assert.equal(await page.locator('#sharedPrivateOwned').isChecked(),false);
    assert.equal(await page.locator('#sharedPrivateRead').isChecked(),false);
    await page.locator('#sharedPrivateRead').check();
    await page.locator('#sharedPrivateImport').click();
    await page.waitForFunction(()=>!modal.open&&!sharedImportBusy);
    assert.deepEqual(await page.evaluate(()=>{const b=books(data.find(c=>c.id==='private1'))[0];return [b.title,b.owned,b.read,b.loan,data.length,profiles[1].data[0].editions.length]}),['Livre partagé',false,true,'',3,0]);
    // Reload confirms IndexedDB persistence.
    await page.reload();await page.waitForFunction(()=>activeProfile==='p1'&&data.some(c=>c.id==='private1'&&books(c).length===1));
    // Native single-book sharing still works; duplicate must not overwrite flags.
    await importFile(fixture);assert.deepEqual(await names(),['Ma collection privée','Autre collection privée','Collection publique']);
    await modal.getByText('Ma collection privée',{exact:true}).click();
    await page.locator('#sharedPrivateOwned').check();await page.locator('#sharedPrivateImport').click();
    await page.waitForFunction(()=>!modal.open&&!sharedImportBusy);
    assert.deepEqual(await page.evaluate(()=>books(data.find(c=>c.id==='private1')).map(b=>[b.owned,b.read])),[[false,true]]);
    // Truly multi-book collection remains barred from private import.
    const multiple=structuredClone(fixture);multiple.type='collection_partagee';multiple.collection.editions[0].books.push({title:'Second livre',author:'Auteur'});
    await importFile(multiple);assert.deepEqual(await names(),['Collection publique']);
    await page.evaluate(()=>closeM());
    // Manual chooser unchanged: empty private destination remains excluded.
    await page.evaluate(async()=>{data.push({id:'empty',kind:'private',name:'Privée vide manuelle',editions:[]});await save();chooseExisting()});
    assert.equal(await modal.getByText('Privée vide manuelle',{exact:true}).count(),0);await page.evaluate(()=>closeM());
    // Switch profiles; only the new active user can select their own private destination.
    await page.evaluate(()=>headerSwitch('p2'));await importFile(fixture);
    assert.deepEqual(await names(),['Privée autre utilisateur']);
    await modal.getByText('Privée autre utilisateur',{exact:true}).click();await page.locator('#sharedPrivateOwned').check();await page.locator('#sharedPrivateImport').click();
    await page.waitForFunction(()=>!modal.open&&!sharedImportBusy);
    assert.deepEqual(await page.evaluate(()=>books(data[0]).map(b=>[b.owned,b.read])),[[true,false]]);
    assert.deepEqual(errors,[]);
    console.log('PASS',root,'TXT/JSON, 1 livre/collection de 1 livre, privées vides et remplies, statut local, persistance, doublons, multi-livre exclu, profil actif, règle manuelle');
  } finally {if(browser)await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});

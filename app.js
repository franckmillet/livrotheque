const $=id=>document.getElementById(id), view=$('view'), modal=$('modal');let data=[], current=null, edition=null, filter='all', db, results=[], waitingSW;const uid=()=>crypto.randomUUID(), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));let statusTimer;const msg=(s,duration=0)=>{clearTimeout(statusTimer);const status=$('status');status.textContent=s;if(duration>0)statusTimer=setTimeout(()=>{if(status.textContent===s)status.textContent=''},duration);};const btn=(s,fn,red=false)=>`<button ${red?'class="red"':''} onclick="${fn}">${s}</button>`;const field=(id,label,value='',search=false)=>`<label for="${id}">${label}</label><div class="field"><input id="${id}" value="${esc(value)}" ${search?'onkeydown="if(event.key===\'Enter\')runSearch()"':''}><button class="mic" aria-label="Dicter ${label}" onclick="dictate('${id}',this,${search})">🎙</button></div>`;function dictate(id,b,search){const R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R){alert('Dictée indisponible dans ce navigateur. Utilisez le clavier.');return}const r=new R();r.lang='fr-FR';r.onstart=()=>b.classList.add('active');r.onend=()=>b.classList.remove('active');r.onerror=e=>msg('Dictée : '+e.error);r.onresult=e=>{$(id).value=e.results[0][0].transcript;$(id).dispatchEvent(new Event('input'));if(search)runSearch()};try{r.start()}catch(e){msg(e.message)}}
function openDB(){return new Promise((ok,no)=>{const r=indexedDB.open('livrotheque',1);r.onupgradeneeded=()=>r.result.createObjectStore('state');r.onsuccess=()=>ok(r.result);r.onerror=no})}let profiles=[],activeProfile='';function syncProfile(){let p=profiles.find(p=>p.id===activeProfile);if(p){p.data=data;p.language=bookLang}}function activateProfile(id){let p=profiles.find(p=>p.id===id);if(!p)return;activeProfile=id;data=p.data;bookLang=p.language||'fre';current=null;edition=null;sessionImages.clear()}function save(){syncProfile();return new Promise((ok,no)=>{const t=db.transaction('state','readwrite');t.objectStore('state').put({profiles,activeProfile},'data');t.oncomplete=ok;t.onerror=()=>{msg('Échec de sauvegarde locale');no(t.error)}})}async function changed(){await save();render()}function col(){return data.find(c=>c.id===current)}function ed(){return col()?.editions.find(e=>e.id===edition)}function books(c){return c.editions.flatMap(e=>e.books)}function stats(b){const groups=groupBooks(b),owned=groups.filter(g=>g.some(x=>x.owned)).length;return `${owned} / ${groups.length} possédés<progress aria-label="Livres possédés" max="${groups.length||1}" value="${owned}"></progress>`}function readStats(b){const groups=groupBooks(b),read=groups.filter(g=>g.some(x=>x.read)).length;return `<div class="tile-read-progress">${read} / ${groups.length} lus<progress aria-label="Livres lus" max="${groups.length||1}" value="${read}"></progress></div>`}function show(html){modal.classList.toggle('settings-dialog',/Paramètres|Gérer les utilisateurs|Renommer/.test(html.slice(0,100)));modal.innerHTML=html;if(!modal.open)modal.showModal()}function closeM(){stopBookVoice();stopScan();modal.close()}let bookLang=localStorage.getItem('livro-language')||'fre';const languages={fre:'Français',eng:'Anglais',ger:'Allemand',spa:'Espagnol',ita:'Italien',all:'Toutes les langues'};function manageUsers(){if(!profiles.length){firstUser();return}show('<h2>Gérer les utilisateurs</h2>'+profiles.map((p,i)=>'<div class="row"><b style="flex:1">'+esc(p.name)+'</b>'+btn('Renommer','renameUser('+i+')')+' '+(profiles.length>1?trash('deleteUser('+i+')','Supprimer cet utilisateur'):'')+'</div>').join('')+field('newUser','Nouvel utilisateur')+btn('Ajouter','addUser()',true)+' '+btn('Fermer','closeM()',true))}async function addUser(){let n=$('newUser').value.trim();if(!n)return;syncProfile();profiles.push({id:uid(),name:n,data:[],language:'fre'});await changed();manageUsers()}function renameUser(i){show('<h2>Renommer</h2>'+field('renameUserName','Nom',profiles[i].name)+btn('Enregistrer','saveUserName('+i+')',true)+' '+btn('Fermer','manageUsers()',true))}async function saveUserName(i){let n=$('renameUserName').value.trim();if(n)profiles[i].name=n;await changed();manageUsers()}async function deleteUser(i){if(profiles.length<2||!confirm('Supprimer cet utilisateur et ses livres ?'))return;let id=profiles[i].id;syncProfile();profiles.splice(i,1);if(id===activeProfile)activateProfile(profiles[0].id);await changed();manageUsers()}async function switchUser(id){syncProfile();activateProfile(id);await changed();settings()}function settings(){backupFolderReady.then(()=>{let el=$('backupFolderPath');if(el)el.textContent=backupFolderLabel()});show(`<h2>Paramètres</h2><label>Utilisateur actif</label><select onchange="switchUser(this.value)">${profiles.map(p=>`<option value="${p.id}" ${p.id===activeProfile?'selected':''}>${esc(p.name)}</option>`).join('')}</select> ${btn('Gérer les utilisateurs','manageUsers()',true)}<label>Langue des livres recherchés</label><select onchange="bookLang=this.value;save()">${Object.entries(languages).map(([k,v])=>`<option value="${k}" ${k===bookLang?'selected':''}>${v}</option>`).join('')}</select><p>Le français inclut le Québec.</p>${addMethodSettings()}<fieldset class="add-method-settings"><legend>Recherche ISBN</legend><label for="googleBooksKey">Clé API Google Books (facultative)</label><input id="googleBooksKey" type="password" autocomplete="off" value="${esc(googleBooksKey())}" style="width:100%"><p><small>La BnF et Open Library fonctionnent indépendamment de cette clé.</small></p>${btn('Enregistrer la clé','saveGoogleBooksKey()')}<p id="googleBooksKeyStatus" role="status"></p></fieldset><fieldset style="margin:16px 0;border:1px solid #555;border-radius:8px;padding:12px;overflow-wrap:anywhere"><legend>Dossier de sauvegarde</legend><p id="backupFolderPath">${esc(backupFolderLabel())}</p>${btn('Modifier l’emplacement','changeBackupFolder()',true)}</fieldset>${btn('Fermer','closeM()',true)}`)}const addMethods=[
  {id:'isbn',label:'Scanner un ISBN',action:'scanDialog()'},
  {id:'search',label:'Recherche manuelle ou vocale',action:'searchDialog(false)'},
  {id:'manual',label:'Saisie manuelle',action:'manualNew()'}
];
function enabledAddMethods(profile=profiles.find(p=>p.id===activeProfile)){
  const saved=profile?.addMethods, valid=Array.isArray(saved)?addMethods.filter(m=>saved.includes(m.id)):[];
  return valid.length?valid:addMethods;
}
function addMethodSettings(){
  const enabled=enabledAddMethods().map(m=>m.id);
  return '<fieldset class="add-method-settings"><legend>Menu d’ajout d’un livre</legend>'+addMethods.map(m=>'<label class="row"><input type="checkbox" class="add-method-choice" value="'+m.id+'" '+(enabled.includes(m.id)?'checked':'')+' onchange="changeAddMethods(this)">'+esc(m.label)+'</label>').join('')+'<p id="addMethodsStatus" role="status"></p></fieldset>';
}
async function changeAddMethods(input){
  const profile=profiles.find(p=>p.id===activeProfile);
  if(!profile)return;
  const checks=[...modal.querySelectorAll('.add-method-choice')], status=$('addMethodsStatus');
  const selected=checks.filter(c=>c.checked).map(c=>c.value);
  if(!selected.length){input.checked=true;if(status)status.textContent='Conservez au moins une méthode.';return}
  const previous=profile.addMethods;profile.addMethods=selected;
  checks.forEach(c=>c.disabled=true);
  try{await save();if(status)status.textContent='Préférences enregistrées.'}
  catch(e){if(previous===undefined)delete profile.addMethods;else profile.addMethods=previous;const restored=enabledAddMethods(profile).map(m=>m.id);checks.forEach(c=>c.checked=restored.includes(c.value));if(status)status.textContent='Impossible d’enregistrer les préférences.'}
  finally{checks.forEach(c=>c.disabled=false)}
}
function collectionAddMenu(){
  const c=col();if(!c){addMenu();return}
  show('<h2>Ajouter un livre</h2><p>Destination : '+esc(c.name)+'</p><div class="add-options">'+btn('Ajouter un nouveau livre','addMenu()',true)+btn('Ajouter un livre existant','privatePicker()',true)+btn('Fermer','closeM()',true)+'</div>');
}
function addMenu(){
  if(!profiles.length){firstUser();return}
  const methods=enabledAddMethods();
  if(methods.length===1){const action=methods[0].id;if(action==='isbn')scanDialog();else if(action==='search')searchDialog(false);else manualNew();return}
  show('<h2>Ajouter un livre</h2>'+(col()?'<p>Destination : '+esc(col().name)+(contextPublisher()?' · '+esc(contextPublisher()):'')+'</p>':'')+'<div class="add-options">'+methods.map(m=>btn(m.label,m.action,true)).join('')+btn(col()?'Retour':'Fermer',col()?'collectionAddMenu()':'closeM()',true)+'</div>');
}let voiceSession=0,activeBookRecognition=null;
const manualKeys=['title','author','isbn','publisher'],voiceKeys=['title','author','publisher'];
function stopBookVoice(){
  voiceSession++;
  let r=activeBookRecognition;activeBookRecognition=null;
  if(r){try{r.abort()}catch{}}
  window.speechSynthesis?.cancel();
  modal.querySelectorAll('.voice-active').forEach(el=>{el.classList.remove('voice-active');el.removeAttribute('data-voice')});
}
modal.addEventListener('cancel',stopBookVoice);
function manualNew(){show('<h2>Saisie manuelle</h2><div class="add-options">'+btn('🎙 Saisie vocale complète','voiceBook()',true)+'</div><p id="voiceStatus" aria-live="polite">Dites « Rechercher » à tout moment pendant la saisie vocale.</p>'+manualKeys.map(k=>field('m_'+k,fields[k]+(['isbn','publisher'].includes(k)?' (facultatif)':''),k==='author'?contextAuthor():k==='publisher'?contextPublisher():'')).join('')+'<div class="manual-actions">'+btn('Identifier le livre','manualIdentify()',true)+' '+btn('Fermer','closeM()',true)+'</div>')}
async function voiceBook(){
  let R=window.SpeechRecognition||window.webkitSpeechRecognition,st=$('voiceStatus');
  if(!R){st.textContent='Reconnaissance vocale indisponible';return}
  stopBookVoice();
  let token=voiceSession;
  const alive=()=>token===voiceSession&&st.isConnected&&modal.open;
  const canSearch=()=>!!($('m_title')?.value.trim()||$('m_isbn')?.value.trim());
  const command=s=>s.trim().toLowerCase().replace(/[.!?…]+$/,'').trim();
  for(let k of voiceKeys){
    if(!alive())return;
    let input=$('m_'+k);
    if(input.value.trim())continue;
    let prompt=k==='title'?'Dites le titre du livre':k==='author'?'Dites le nom de l’auteur':'Dites le nom de l’éditeur, ou passer';
    input.scrollIntoView({block:'center',behavior:'smooth'});
    st.textContent=prompt+' — dites « Rechercher » pour lancer la recherche.';
    await new Promise(ok=>{
      if(!window.speechSynthesis){ok();return}
      let u=new SpeechSynthesisUtterance(prompt);u.lang='fr-FR';u.onend=u.onerror=ok;speechSynthesis.speak(u)
    });
    if(!alive())return;
    let value=await new Promise(ok=>{
      let r=new R(),answer=null,done=false,field=input.closest('.field');
      activeBookRecognition=r;r.lang='fr-FR';
      const finish=()=>{if(done)return;done=true;if(activeBookRecognition===r)activeBookRecognition=null;if(alive()){field.classList.remove('voice-active');field.removeAttribute('data-voice')}ok(answer)};
      r.onstart=()=>{if(!alive()){try{r.abort()}catch{};return}st.textContent='Micro ouvert — '+fields[k]+' · dites « Rechercher »';field.classList.add('voice-active');field.setAttribute('data-voice','Micro ouvert')};
      r.onresult=e=>{answer=e.results[0][0].transcript};
      r.onerror=finish;r.onend=finish;
      try{r.start()}catch{finish()}
    });
    if(!alive())return;
    if(value===null){st.textContent='Dictée interrompue. Complétez au clavier ou relancez la saisie vocale.';return}
    if(['rechercher','recherche','lancer la recherche','identifier le livre'].includes(command(value))){
      if(canSearch()){manualIdentify();return}
      st.textContent='Renseignez au moins le titre avant de rechercher, puis relancez la saisie vocale.';
      return
    }
    if(command(value)!=='passer')input.value=value;
  }
  if(alive()){if(canSearch())manualIdentify();else st.textContent='Renseignez au moins le titre avant de rechercher.'}
}
let manualDraft=null;let manualISBNNote='';
async function manualIdentify(){
  let b=Object.fromEntries(manualKeys.map(k=>[k,$('m_'+k).value.trim()]));
  if(!b.title&&!b.isbn){$('voiceStatus').textContent='Renseignez au moins le titre ou l’ISBN avant de rechercher.';return}
  stopBookVoice();let n=isbnQueryValue(b.isbn);
  if(b.isbn&&!n&&!b.title){$('voiceStatus').textContent='ISBN invalide : corrigez-le ou renseignez le titre.';return}
  let invalid=!!b.isbn&&!n;b.isbn=n;manualDraft=b;manualISBNNote='';
  let st=$('voiceStatus'),active=()=>st.isConnected&&(typeof modal==='undefined'||modal.open);if(st.classList?.contains('search-working'))return;searchBusy(st,'Identification multibase…');
  try{
    let list=[],fallback=false,errors=[],textErrors=null;
    if(n){let r=await searchISBN(n,st,active);list=r.books;errors=r.errors;if(!active())return}
    if(!list.length&&b.title){
      fallback=!!n||invalid;
      const lookup=await searchText([b.title,b.author].filter(Boolean).join(' '),st,active,{title:b.title,author:b.author});list=lookup.books;textErrors=lookup.errors;
      if(!active())return;
      if(b.publisher)list=list.filter(x=>publisherKey(x.publisher)===publisherKey(b.publisher));
      list=list.filter(x=>norm(x.title).includes(norm(b.title)));
      if(fallback)manualISBNNote=(invalid?'ISBN invalide.':isbnFailure(errors))+' Résultats par titre : vérifiez l’édition et son ISBN.';
      if(textErrors.length&&list.length)manualISBNNote=[manualISBNNote,textSearchMessage(textErrors,list.length)].filter(Boolean).join(' ');
    }
    if(!list.length){manualRetry(textErrors?textSearchMessage(textErrors,0):n?isbnFailure(errors):'Aucun livre trouvé');return}
    await enrichCovers(list,st,active);if(!active())return;
    await searchPhase(st,'Préparation de l’affichage…',active);if(!active())return;
    results=list;if(list.length===1&&!fallback){identifyBook(list[0],showManualResults);return}showManualResults()
  }catch(e){if(active())manualRetry('Recherche indisponible : '+e.message)}finally{searchIdle(st)}
}
function showManualResults(){let list=results;show('<h2>Choisir le livre ou son édition</h2>'+(manualISBNNote?'<p>'+esc(manualISBNNote)+'</p>':'')+'<div class="result-scroll">'+list.map((x,i)=>'<div class="result-line">'+coverThumb(x)+'<div><b>'+esc(x.title)+'</b><br>'+esc(x.author)+'<br>'+esc(x.publisher)+' · '+esc(x.year)+'<br>'+esc(x.isbn)+'<br><small>'+esc(isbnSourceLabel(x))+'</small>'+isbnConflictHTML(x)+'</div>'+btn('Choisir','identifyBook(results['+i+'],showManualResults)',true)+'</div>').join('')+'</div>'+btn('Compléter manuellement','manualFallback()',true)+' '+btn('Fermer','closeM()',true))}
function manualRetry(reason){show('<h2>'+esc(reason)+'</h2><p id="voiceStatus" aria-live="polite"></p>'+manualKeys.map(k=>field('m_'+k,fields[k],manualDraft?.[k]||'')).join('')+'<div class="add-options">'+btn('Relancer la recherche','manualIdentify()',true)+btn('Compléter manuellement','retryFallback()')+btn('Fermer','closeM()',true)+'</div>')}function retryFallback(){manualDraft=Object.fromEntries(manualKeys.map(k=>[k,$('m_'+k).value.trim()]));manualFallback()}function manualFallback(reason='Compléter la fiche'){let b=manualDraft||{};show('<h2>'+esc(reason)+'</h2>'+Object.entries(fields).filter(([k])=>k!=='loan').map(([k,v])=>field('mf_'+k,v,b[k]||'')).join('')+field('mf_collection','Collection éditoriale',b.collection||'')+btn('Continuer','manualFinish()',true)+' '+btn('Fermer','closeM()',true))}function manualFinish(){let b=Object.fromEntries(Object.keys(fields).filter(k=>k!=='loan').map(k=>[k,$('mf_'+k).value.trim()]));if(!b.title)return;b.collection=$('mf_collection').value.trim()||(col()?.kind==='collection'?col().name:'');b.isbn=cleanISBN(b.isbn);if(!b.cover){b.cover=placeholder(b);b.coverSource='Provisoire'}manualDraft=b;identifyBook(b,()=>manualFallback())}let publisherFilter='all';function authorCollection(c){if(c.kind==='private')return false;return c.kind==='author'||c.editions.some(e=>e.name==='Bibliographie')}function expandAuthor(c){if(!authorCollection(c))return;let old=c.editions.filter(e=>e.name==='Bibliographie');for(let e of old){for(let b of e.books){let variants=groupAlternatives([b,...(b.alternatives||[])]);for(let v of variants){let name=v.publisher||'Non renseigné';let dest=c.editions.find(x=>x.name===name&&x!==e);if(!dest){dest={id:uid(),name,country:v.country,books:[]};c.editions.push(dest)}let existing=dest.books.find(x=>sameEdition(x,v));let {alternatives,...copy}=v;if(!existing)dest.books.push({...copy,id:uid(),owned:sameEdition(b,v)&&!!b.owned,read:sameEdition(b,v)&&!!b.read,loan:sameEdition(b,v)?b.loan:''});else if(sameEdition(b,v)&&b.owned)existing.owned=true}}}c.editions=c.editions.filter(e=>!old.includes(e))}function visibleBooks(c){let list=publisherFilter==='all'?books(c):c.editions.filter(e=>e.id===publisherFilter).flatMap(e=>e.books);return !c.outside&&c.kind!=='private'?groupBooks(list).flatMap(g=>g.some(b=>b.owned)?g.filter(b=>b.owned):[preferred(g)]):list}function render(){if(!col()&&cleanEmptyCollections())save().catch(()=>msg('Échec de sauvegarde locale'));document.body.classList.toggle('collection-open',!!col());renderHeader();msg('');if(!profiles.length){view.innerHTML='<div class="empty-start"><h2>Bienvenue dans Livrothèque</h2><p>Créez votre utilisateur pour commencer votre collection.</p>'+btn('Créer un utilisateur','firstUser()',true)+'</div>';return}if(!col()&&!data.length){view.innerHTML='<div class="empty-start"><h2>Votre bibliothèque est vide</h2><p>Ajoutez votre premier livre pour commencer votre collection.</p>'+btn('+ Ajouter un livre','addMenu()',true)+'</div>';return}if(!col()){current=null;view.innerHTML=`${btn('+ Collection privée','newPrivate()',true)}${field('homeQ','Rechercher une collection')}<div id="tiles" class="grid"></div>`;$('homeQ').oninput=homeTiles;homeTiles();return}const c=col();expandAuthor(c);normalizePublishers(c);if(publisherFilter!=='all'&&!c.editions.some(e=>e.id===publisherFilter))publisherFilter='all';const e=c.editions.find(e=>e.id===publisherFilter),visible=visibleBooks(c);view.innerHTML=`<div class="collection-heading"><h2>${esc(c.name)}</h2>${btn('Modifier','editCollection()')}${books(c).length?shareIcon('Partager cette collection','shareCurrentCollection()'):''}<span style="flex:1"></span>${btn('Fermer','home()',true)}</div><div class="collection-heading">${btn('+ Un livre','collectionAddMenu()',true)}${c.editions.length&&c.kind!=='private'?btn(c.kind==='personal'?'Compléter la bibliographie':'Actualiser catalogue','refreshCatalogue()',true):''}${books(c).some(needsCover)?'<button class="red" style="flex:0 0 auto;padding:6px 9px" aria-label="Rechercher les couvertures manquantes" title="Rechercher les couvertures manquantes" onclick="missingCoverDialog()">🖼️</button>':''}<div class="compact-progress">${stats(visible)}</div></div><div class="row catalogue-controls"><select onchange="publisherFilter=this.value;edition=this.value;render()"><option value="all" ${publisherFilter==='all'?'selected':''}>Tous les éditeurs</option>${c.editions.map(x=>`<option value="${x.id}" ${x.id===publisherFilter?'selected':''}>${esc((x.country?.match(/^[\u{1F1E6}-\u{1F1FF}]{2}/u)?.[0]||'')+' '+x.name)}</option>`).join('')}</select><select onchange="filter=this.value;bookTiles()">${['all','owned','wanted'].map((f,i)=>`<option value="${f}" ${filter===f?'selected':''}>${['Tous les livres','Possédés','Souhaités'][i]}</option>`).join('')}</select></div>${c.editions.length?`<div class="field book-search"><input id="bookQ" placeholder="Filtrer les livres" aria-label="Filtrer les livres"><button class="mic" onclick="dictate('bookQ')">🎙</button></div><div class="grid" id="bookTiles"></div>`:''}`;if(c.editions.length){$('bookQ').oninput=bookTiles;bookTiles()}}const sessionImages=new Map();
function collectionCoverCandidates(c){
  // Generated placeholders are never eligible as cover art for the collection tile.
  const real=books(c).filter(b=>b.cover&&['BnF','Open Library','Google Books','The Books API','Personnalisée'].includes(b.coverSource));
  const personal=real.filter(b=>b.coverSource==='Personnalisée');
  return personal.length?personal:real
}
function collectionImage(c){
  const pool=collectionCoverCandidates(c),cached=sessionImages.get(c.id);
  // A stale candidate is discarded, including one from a lower priority source.
  if(cached&&pool.some(b=>b.cover===cached))return cached;
  const cover=pool.length?pool[Math.floor(Math.random()*pool.length)].cover:'';
  sessionImages.set(c.id,cover);return cover
}function homeTiles(){let q=$('homeQ').value.toLowerCase();$('tiles').innerHTML=data.filter(c=>c.name.toLowerCase().includes(q)).map(c=>`<div class="tile" onclick="enter('${c.id}')" role="button" tabindex="0"><b class="tile-collection-name">${esc(c.name)}</b>${collectionImage(c)?`<img src="${esc(collectionImage(c))}">`:'<div class="tile-collection-placeholder">📚</div>'}<div class="tile-progress">${readStats(books(c))}${stats(books(c))}</div></div>`).join('')}function bookTiles(){let q=$('bookQ').value.toLowerCase();$('bookTiles').innerHTML=visibleBooks(col()).filter(b=>(filter==='all'||(filter==='owned')===b.owned)&&[b.title,b.author,b.isbn].join(' ').toLowerCase().includes(q)).map(b=>`<div class="tile ${b.owned?'':'missing'}" data-book="${esc(b.id)}" tabindex="0" aria-label="${esc(b.title)} — double-clic pour les détails">${b.owned?'<span class="owned-mark">✓</span>':''}${b.cover?`<img src="${esc(b.cover)}" loading="lazy">`:'<div style="font-size:55px;text-align:center">📖</div>'}<b>${esc(b.title)}</b><p><small>${esc(b.author)}</small></p>${b.owned&&b.loan?`<span style="display:inline-block;background:#a71920;color:white;border-radius:12px;padding:3px 8px;font-size:12px;overflow-wrap:anywhere">Prêté à : ${esc(b.loan)}</span>`:''}<div class="tile-actions">${b.owned?'<span style="color:#65d78a;font-size:13px">✓ Possédé</span>':btn('→ Possédé',`toggle('${b.id}')`,true)} ${b.read?'<span class="read-mark">✓ Lu</span>':btn('Lu',`markRead('${b.id}')`)} ${b.alternatives?.length>1?btn('Éditions',`chooseStoredEdition('${b.id}')`):''}</div></div>`).join('');for(const tile of $('bookTiles').querySelectorAll('[data-book]')){let last=0;tile.addEventListener('dblclick',e=>{if(!e.target.closest('button'))bookForm(tile.dataset.book)});tile.addEventListener('pointerup',e=>{if(e.pointerType==='mouse'||e.target.closest('button'))return;let now=Date.now();if(now-last<350){last=0;e.preventDefault();let id=tile.dataset.book;setTimeout(()=>{if(!modal.open&&col())bookForm(id)},320)}else last=now});tile.addEventListener('keydown',e=>{if(e.target===tile&&e.key==='Enter')bookForm(tile.dataset.book)})}}function enter(id){current=id;edition='all';publisherFilter='all';filter='all';expandAuthor(col());normalizePublishers(col());save();render()}function home(){closeM();current=null;edition=null;publisherFilter='all';render()}function outside(){let c=data.find(x=>x.outside);if(!c){c={id:uid(),name:'Hors collection',outside:true,editions:[{id:uid(),name:'Livres indépendants',books:[]}]};data.push(c);save()}enter(c.id)}let publisherMode='';function newCollection(){publisherMode='new';publisherDialog('')}function newEdition(){publisherMode='add';publisherDialog(col().name)}function publisherDialog(name){show(`<h2>Choisir les éditeurs</h2>${field('query','Collection',name,true)}${btn('Rechercher','runSearch()',true)}<p id="searchStatus"></p><div id="results">${btn('Fermer','closeM()',true)}</div>`);catalog=true;if(name)runSearch()}function editCollection(){show(`<div class="dialogtop"><h2>Collection</h2><button class="red" autofocus onclick="closeM()">Fermer</button></div>${field('cn','Nom',col().name)}${btn('Enregistrer','saveCollection()',true)} ${trash('deleteCollection()','Supprimer cette collection')}`);modal.querySelector('[autofocus]')?.focus({preventScroll:true})}async function saveCollection(){col().name=$('cn').value||col().name;closeM();await changed()}function readFile(f){return new Promise((ok,no)=>{let r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(f)})}function deleteCollection(){if(col()?.kind==='private'&&books(col()).length){alert('Déplacez les livres avant de supprimer cette collection.');return}if(confirm('Supprimer cette collection ?')){data=data.filter(c=>c.id!==current);current=null;closeM();changed()}}function editEdition(){show(`<h2>Édition</h2>${field('en','Nom',ed().name)}${btn('Enregistrer','ed().name=$(\'en\').value;closeM();changed()',true)} ${trash('deleteEdition()','Supprimer cette édition')} ${btn('Fermer','closeM()',true)}`)}function deleteEdition(){if(col()?.kind==='private'&&ed()?.books.length){alert('Déplacez les livres avant de supprimer cet éditeur.');return}if(confirm('Supprimer cette édition et ses livres ?')){col().editions=col().editions.filter(e=>e.id!==edition);edition=null;closeM();changed()}}function toggle(id){let b=books(col()).find(b=>b.id===id);if(!b||b.owned)return;if(books(col()).some(x=>x.owned&&sameTitle(x,b))&&!confirm('Ajouter cette autre édition en doublon ?'))return;b.owned=true;updateBookStatus(b,'owned')}function markRead(id){let b=books(col()).find(x=>x.id===id);if(!b||b.read)return;b.read=true;updateBookStatus(b,'read')}function updateBookStatus(b,key){const tile=[...document.querySelectorAll('#bookTiles [data-book]')].find(t=>t.dataset.book===b.id);const main=document.querySelector('main');const scroll=main?.scrollTop||0;const pageScroll=window.scrollY;const progress=document.querySelector('.compact-progress');if(progress)progress.innerHTML=stats(visibleBooks(col()));if(key==='owned'&&filter==='wanted'){tile?.remove()}else if(tile){const button=[...tile.querySelectorAll('.tile-actions button')].find(x=>x.textContent.trim()===(key==='owned'?'→ Possédé':'Lu'));if(button){const mark=document.createElement('span');mark.className='read-mark';mark.textContent=key==='owned'?'✓ Possédé':'✓ Lu';button.replaceWith(mark)}if(key==='owned'){tile.classList.remove('missing');if(!tile.querySelector('.owned-mark')){const mark=document.createElement('span');mark.className='owned-mark';mark.textContent='✓';tile.prepend(mark)}}}renderHeader();if(main)main.scrollTop=scroll;if(window.scrollY!==pageScroll)window.scrollTo(0,pageScroll);save().catch(()=>msg('Échec de sauvegarde locale'))}const fields={title:'Titre',author:'Auteur',publisher:'Éditeur',year:'Année',isbn:'ISBN',pages:'Pages',country:'Pays',loan:'Prêté à'};function manualInCollection(){edition=publisherFilter;if(!ed()){show('<div class="dialogtop"><h2>Choisir une édition</h2>'+btn('Fermer','closeM()',true)+'</div><div class="add-options result-scroll">'+col().editions.map(e=>btn('<span class="publisher-mark">'+esc(e.name.slice(0,2).toUpperCase())+'</span> '+esc(e.name),"edition='"+e.id+"';bookForm()",true)).join('')+'</div>');return}bookForm()}let isbnDraftCover=null;
function detailCoverIdentity(b){
  return JSON.stringify([b.title,b.author,b.publisher,coverISBN(b.isbn)||isbn(b.isbn)].map(v=>String(v||'').trim()))
}
function detailDraftCoverMatches(b,original){
  return !!isbnDraftCover&&isbnDraftCover.form===$('f_isbn')&&isbnDraftCover.identity===detailCoverIdentity(b)&&isbnDraftCover.original===original
}
function detailDraftBook(saved){
  let b={...saved};
  for(let key of Object.keys(fields)){let input=$('f_'+key);if(input)b[key]=input.value.trim()}
  if(detailDraftCoverMatches(b,saved.cover)){b.cover=isbnDraftCover.cover;b.coverSource=isbnDraftCover.coverSource}
  else if(!saved.cover||saved.coverSource==='Provisoire'){b.cover=placeholder(b);b.coverSource='Provisoire'}
  return b
}
function refreshDetailPreview(saved){
  if(!$('detailPreviewTitle'))return;
  let b=detailDraftBook(saved);
  $('detailPreviewTitle').textContent=b.title;
  $('detailPreviewAuthor').textContent=b.author;
  $('detailPreviewPublisher').textContent=b.publisher;
  const image=modal.querySelector('.detail-cover img');
  if(image&&b.cover&&image.getAttribute('src')!==b.cover)image.src=b.cover
}
function bookForm(id){isbnDraftCover=null;if(id)edition=col().editions.find(e=>e.books.some(b=>b.id===id)).id;let b=ed().books.find(b=>b.id===id)||{};show(`<div class="dialogtop book-detail-top"><h2>Détails du livre</h2>${btn('Enregistrer',`saveBook('${id||''}')`,true)}${id?shareIcon('Partager la fiche enregistrée',`shareSelectedBook('${id}')`):''}<button class="red" autofocus onclick="closeM()">Fermer</button></div>${id?`<div class="detail-cover">${coverThumb(b)}<div><b id="detailPreviewTitle">${esc(b.title)}</b><p id="detailPreviewAuthor">${esc(b.author)}</p><p id="detailPreviewPublisher">${esc(b.publisher)}</p>${b.owned?'<span style="color:#65d78a">✓ Possédé</span>':''}<p class="detail-cover-status" id="detailCoverStatus" role="status"></p></div><button type="button" class="red book-cover-search" data-cover-book="${esc(id)}" title="Rechercher une couverture" aria-label="Rechercher une couverture pour ce livre" onclick="findDetailCover(this.dataset.coverBook,this)">🖼️</button></div><button type="button" id="detailISBNUpdate" class="red detail-isbn-action" onclick="openDetailISBN()" ${cleanISBN(b.isbn)?'':'disabled'}>↻ Actualiser la fiche par ISBN</button><p id="detailISBNNotice" role="status"></p>`:''}${Object.entries(fields).map(([k,v])=>k==='isbn'&&id?detailISBNField(b[k]):field('f_'+k,v,b[k])).join('')}${id&&b.loan?btn('Rendu',`returnBook('${id}')`,true):''}<label><input type="checkbox" id="owned" ${b.owned?'checked':''}> Possédé</label><label><input type="checkbox" id="read" ${b.read?'checked':''}> Lu</label>${id?`<button type="button" class="red book-transfer" data-transfer-book="${esc(id)}" onclick="transferFromDetails(this.dataset.transferBook)" ${b.owned||b.read?'':'disabled title="Le livre doit être possédé ou lu."'}>⇄ Transférer vers une collection</button>`:''}<div class="row">${id&&b.owned?btn('Retirer de ma collection',`removeOwned('${id}')`,true):''}${id&&col().kind!=='private'?trash(`deleteBook('${id}')`,'Supprimer des éditions'):''}</div>`);modal.querySelector('[autofocus]')?.focus({preventScroll:true});if(id){$('f_isbn').addEventListener('input',updateDetailISBNButton);for(let key of ['title','author','publisher','isbn','country'])$('f_'+key)?.addEventListener('input',()=>refreshDetailPreview(b));updateDetailISBNButton();const inputs=[...modal.querySelectorAll('input:not([type=checkbox]),textarea')];for(const input of inputs){input.readOnly=true;input.blur()}modal.querySelector('[autofocus]')?.focus({preventScroll:true});setTimeout(()=>{for(const input of inputs)input.readOnly=false},350);const cover=modal.querySelector('.detail-cover img');if(cover){cover.style.touchAction='manipulation';cover.style.cursor='pointer';cover.title='Double-tap pour changer la couverture';let last=0;cover.addEventListener('dblclick',e=>{e.preventDefault();openCoverPicker(id)});cover.addEventListener('pointerup',e=>{if(e.pointerType==='mouse')return;let now=Date.now();if(now-last<350){last=0;e.preventDefault();setTimeout(()=>{if(cover.isConnected)openCoverPicker(id)},300)}else last=now})}}}function isClipboardCoverImage(type){return /^image\/(?:png|jpe?g|webp|gif|avif|bmp|heic|heif|tiff|x-ms-bmp)$/i.test(String(type||''))}
async function readCoverClipboard(){
  if(!navigator.clipboard?.read)throw Error('Clipboard unavailable');
  const items=await navigator.clipboard.read();
  for(const item of items)for(const type of item.types||[])if(isClipboardCoverImage(type)){
    const blob=await item.getType(type);if(blob?.size)return blob
  }
  return null
}
function coverImageFromPaste(data){
  for(const item of data?.items||[])if(item.kind==='file'&&isClipboardCoverImage(item.type)){let file=item.getAsFile();if(file?.size)return file}
  return [...(data?.files||[])].find(file=>isClipboardCoverImage(file.type)&&file.size)||null
}
async function compressCoverImage(file){
  const src=await readFile(file),img=new Image();img.src=src;await img.decode();
  if(!img.width||!img.height)throw Error('Image vide');
  const scale=Math.min(1,900/Math.max(img.width,img.height)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/jpeg',0.85)
}
/* Recadrage local d'une couverture : la photo originale reste intacte jusqu'à validation. */
async function cropCoverImage(file,panel,kind){
  const url=URL.createObjectURL(file),im=new Image();
  try{im.src=url;await im.decode();if(!im.naturalWidth||!im.naturalHeight)throw Error('Image vide');
    if(!panel.isConnected||!modal.open)return {action:'cancel'};
    return await new Promise((resolve,reject)=>{
      const dialog=document.createElement('dialog');dialog.id='coverCropDialog';dialog.setAttribute('aria-labelledby','coverCropTitle');
      dialog.innerHTML=`<h2 id="coverCropTitle">Recadrer la couverture</h2><p class="crop-help">Ajustez les coins du cadre, puis déplacez ou zoomez la photo.</p><div class="crop-stage"><canvas id="coverCropCanvas" aria-label="Photo et cadre de recadrage"></canvas></div><div class="crop-zoom"><button type="button" id="cropMinus" aria-label="Réduire le zoom">−</button><input id="cropZoom" type="range" min="100" max="500" step="1" value="100" aria-label="Zoom de la photo"><button type="button" id="cropPlus" aria-label="Agrandir le zoom">+</button><output id="cropZoomValue">100 %</output></div><div class="crop-actions"><button type="button" id="cropCancel" autofocus>Annuler</button><button type="button" id="cropRetake">${kind==='Camera'?'Reprendre':'Autre image'}</button><button type="button" class="red" id="cropApply">Valider</button></div>`;
      const stage=dialog.querySelector('.crop-stage'),canvas=dialog.querySelector('canvas'),ctx=canvas.getContext('2d'),slider=dialog.querySelector('#cropZoom'),value=dialog.querySelector('#cropZoomValue');
      const iw=im.naturalWidth,ih=im.naturalHeight,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
      let w=0,h=0,base=1,scale=1,x=0,y=0,rect=null,done=false,gesture=null;
      const points=new Map(),margin=14;
      let observer,watch;
      function finish(result,error){if(done)return;done=true;observer?.disconnect();watch?.disconnect();modal.removeEventListener('close',cancel);if(dialog.open)dialog.close();dialog.remove();if(error)reject(error);else resolve(result)}
      const cancel=()=>finish({action:'cancel'});
      function constrain(){x=clamp(x,rect.r-iw*scale,rect.l);y=clamp(y,rect.b-ih*scale,rect.t)}
      function controls(){const minimum=Math.max(base,(rect.r-rect.l)/iw,(rect.b-rect.t)/ih);slider.min=String(Math.ceil(minimum/base*100-0.0001));slider.max=String(Math.max(500,Math.ceil(scale/base*100)));slider.value=String(Math.round(scale/base*100));value.textContent=Math.round(scale/base*100)+' %';dialog.querySelector('#cropMinus').disabled=Number(slider.value)<=Number(slider.min);dialog.querySelector('#cropPlus').disabled=Number(slider.value)>=Number(slider.max)}
      function render(){if(!rect||!w||!h)return;const dpr=Math.min(3,window.devicePixelRatio||1);if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#0b0b0b';ctx.fillRect(0,0,w,h);ctx.drawImage(im,x,y,iw*scale,ih*scale);const {l,t,r,b}=rect;ctx.fillStyle='rgba(0,0,0,.62)';ctx.fillRect(0,0,w,t);ctx.fillRect(0,b,w,h-b);ctx.fillRect(0,t,l,b-t);ctx.fillRect(r,t,w-r,b-t);ctx.strokeStyle='#ff4b55';ctx.lineWidth=2;ctx.strokeRect(l,t,r-l,b-t);ctx.strokeStyle='rgba(255,255,255,.48)';ctx.lineWidth=1;for(let i=1;i<=2;i++){let px=l+(r-l)*i/3,py=t+(b-t)*i/3;ctx.beginPath();ctx.moveTo(px,t);ctx.lineTo(px,b);ctx.moveTo(l,py);ctx.lineTo(r,py);ctx.stroke()}ctx.lineWidth=5;ctx.strokeStyle='#fff';ctx.lineCap='round';for(const [px,py,dx,dy] of [[l,t,1,1],[r,t,-1,1],[l,b,1,-1],[r,b,-1,-1]]){const len=Math.min(20,(r-l)/3,(b-t)/3);ctx.beginPath();ctx.moveTo(px+dx*len,py);ctx.lineTo(px,py);ctx.lineTo(px,py+dy*len);ctx.stroke()}controls()}
      function layout(){if(done)return;const nw=stage.clientWidth,nh=stage.clientHeight;if(nw<40||nh<40||nw===w&&nh===h)return;
        let source=rect&&{l:(rect.l-x)/scale,t:(rect.t-y)/scale,w:(rect.r-rect.l)/scale,h:(rect.b-rect.t)/scale};w=nw;h=nh;base=Math.min((w-2*margin)/iw,(h-2*margin)/ih);if(!source){scale=base;x=(w-iw*scale)/2;y=(h-ih*scale)/2;rect={l:x,t:y,r:x+iw*scale,b:y+ih*scale}}else{scale=Math.max(base,Math.min(base*5,(w-2*margin)/source.w,(h-2*margin)/source.h));const rw=source.w*scale,rh=source.h*scale;rect={l:(w-rw)/2,t:(h-rh)/2,r:(w+rw)/2,b:(h+rh)/2};x=rect.l-source.l*scale;y=rect.t-source.t*scale;constrain()}gesture=null;points.clear();render()}
      function zoomTo(next,anchorX,anchorY){if(!rect)return;const min=Math.max(base,(rect.r-rect.l)/iw,(rect.b-rect.t)/ih),target=clamp(next,min,Math.max(base*5,scale));x=anchorX-(anchorX-x)*target/scale;y=anchorY-(anchorY-y)*target/scale;scale=target;constrain();render()}
      function setZoom(percent){zoomTo(base*percent/100,(rect.l+rect.r)/2,(rect.t+rect.b)/2)}
      slider.oninput=()=>setZoom(Number(slider.value));dialog.querySelector('#cropMinus').onclick=()=>setZoom(Number(slider.value)-20);dialog.querySelector('#cropPlus').onclick=()=>setZoom(Number(slider.value)+20);
      const position=e=>{const box=canvas.getBoundingClientRect();return {x:e.clientX-box.left,y:e.clientY-box.top}};
      function hit(p){const {l,t,r,b}=rect,near=23;let dx=Math.abs(p.x-l)<Math.abs(p.x-r)?'l':'r',dy=Math.abs(p.y-t)<Math.abs(p.y-b)?'t':'b';if(Math.abs(p.x-rect[dx])>near||p.y<t-near||p.y>b+near)dx='';if(Math.abs(p.y-rect[dy])>near||p.x<l-near||p.x>r+near)dy='';return dx+dy||'move'}
      function startPinch(){const [a,b]=[...points.values()];gesture={mode:'pinch',distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),cx:(a.x+b.x)/2,cy:(a.y+b.y)/2,scale,x,y}}
      canvas.onpointerdown=e=>{if(!rect||points.size>=2)return;e.preventDefault();canvas.setPointerCapture(e.pointerId);const p=position(e);points.set(e.pointerId,p);if(points.size===2)startPinch();else gesture={mode:hit(p),point:p,rect:{...rect},x,y};};
      canvas.onpointermove=e=>{if(!gesture||!points.has(e.pointerId))return;const p=position(e);points.set(e.pointerId,p);const g=gesture;
        if(g.mode==='pinch'&&points.size===2){const [a,b]=[...points.values()],cx=(a.x+b.x)/2,cy=(a.y+b.y)/2,min=Math.max(base,(rect.r-rect.l)/iw,(rect.b-rect.t)/ih);scale=clamp(g.scale*Math.hypot(a.x-b.x,a.y-b.y)/g.distance,min,base*5);x=cx-(g.cx-g.x)*scale/g.scale;y=cy-(g.cy-g.y)*scale/g.scale;constrain();render();return}
        const dx=p.x-g.point.x,dy=p.y-g.point.y;if(g.mode==='move'){x=g.x+dx;y=g.y+dy;constrain()}else{const old=g.rect,minw=Math.min(44,old.r-old.l),minh=Math.min(44,old.b-old.t);rect={...old};const lowX=Math.max(margin,x),highX=Math.min(w-margin,x+iw*scale),lowY=Math.max(margin,y),highY=Math.min(h-margin,y+ih*scale);if(g.mode.includes('l'))rect.l=clamp(old.l+dx,Math.min(lowX,old.l),old.r-minw);if(g.mode.includes('r'))rect.r=clamp(old.r+dx,old.l+minw,Math.max(highX,old.r));if(g.mode.includes('t'))rect.t=clamp(old.t+dy,Math.min(lowY,old.t),old.b-minh);if(g.mode.includes('b'))rect.b=clamp(old.b+dy,old.t+minh,Math.max(highY,old.b));constrain()}render()};
      function endPointer(e){points.delete(e.pointerId);if(points.size===1){const p=[...points.values()][0];gesture={mode:'move',point:p,rect:{...rect},x,y}}else gesture=null}
      canvas.onpointerup=endPointer;canvas.onpointercancel=endPointer;canvas.onlostpointercapture=endPointer;canvas.addEventListener('wheel',e=>{e.preventDefault();const p=position(e);zoomTo(scale*Math.exp(-e.deltaY*.002),p.x,p.y)},{passive:false});
      dialog.querySelector('#cropCancel').onclick=cancel;dialog.querySelector('#cropRetake').onclick=()=>finish({action:'retake'});
      dialog.querySelector('#cropApply').onclick=()=>{try{if(!rect)return;const sx=clamp((rect.l-x)/scale,0,iw),sy=clamp((rect.t-y)/scale,0,ih),sw=Math.min(iw-sx,(rect.r-rect.l)/scale),sh=Math.min(ih-sy,(rect.b-rect.t)/scale);if(sw<1||sh<1)throw Error('Cadre trop petit');const ratio=Math.min(1,900/Math.max(sw,sh)),out=document.createElement('canvas');out.width=Math.max(1,Math.round(sw*ratio));out.height=Math.max(1,Math.round(sh*ratio));out.getContext('2d').drawImage(im,sx,sy,sw,sh,0,0,out.width,out.height);finish({action:'apply',image:out.toDataURL('image/jpeg',.85)})}catch(e){finish(null,e)}};
      dialog.addEventListener('cancel',e=>{e.preventDefault();cancel()});dialog.addEventListener('close',cancel,{once:true});modal.addEventListener('close',cancel,{once:true});document.body.append(dialog);dialog.showModal();observer=new ResizeObserver(layout);observer.observe(stage);watch=new MutationObserver(()=>{if(!panel.isConnected||!modal.open)cancel()});watch.observe(modal,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});layout();
    });
  }finally{URL.revokeObjectURL(url)}
}

function openCoverPicker(id){
  if(modal.querySelector('#coverPicker'))return;
  const panel=document.createElement('div');panel.id='coverPicker';panel.style.cssText='position:absolute;inset:0;z-index:10;background:#171717;padding:16px;overflow:auto';
  panel.innerHTML='<h2>Changer la couverture</h2><div class="add-options"><button class="red" id="coverCamera">Prendre une photo</button><button class="red" id="coverGallery">Choisir une image</button><button class="red" id="coverPaste">📋 Coller une image</button><input id="coverCameraInput" type="file" accept="image/*" capture="environment" hidden><input id="coverGalleryInput" type="file" accept="image/*" hidden><p id="coverPasteStatus" role="status" hidden></p><div id="coverPasteZone" contenteditable="true" role="textbox" aria-label="Zone de collage de la couverture" spellcheck="false" tabindex="0" hidden>Appui long ici, puis Coller</div><img id="coverPreview" style="display:none;max-width:100%;max-height:45vh;object-fit:contain;margin:auto"><button class="red" id="coverConfirm" disabled>Valider</button><button id="coverCancel">Annuler</button></div>';
  modal.append(panel);let selected='',busy=false;
  const status=panel.querySelector('#coverPasteStatus'),zone=panel.querySelector('#coverPasteZone'),pasteButton=panel.querySelector('#coverPaste'),confirm=panel.querySelector('#coverConfirm');
  function report(text,showZone=false){if(!panel.isConnected)return;status.hidden=!text;status.textContent=text;zone.hidden=!showZone}
  function setBusy(value){busy=value;for(const key of ['coverCamera','coverGallery','coverPaste'])panel.querySelector('#'+key).disabled=value;confirm.disabled=value||!selected}
  async function prepare(file,kind='Gallery'){
    const result=await cropCoverImage(file,panel,kind);if(!panel.isConnected)return false;
    if(result.action==='retake')return true;
    if(result.action!=='apply')return false;
    selected=result.image;
    const preview=panel.querySelector('#coverPreview');preview.src=selected;preview.style.display='block';report('');return false
  }
  async function receive(file,kind='Gallery'){
    if(!file||busy)return;setBusy(true);let retry=false;
    try{retry=await prepare(file,kind)}catch{report('Impossible de lire cette image. Choisissez une autre image.')}
    finally{if(panel.isConnected)setBusy(false)}
    if(retry&&panel.isConnected&&modal.open)panel.querySelector('#cover'+kind).click()
  }
  panel.querySelector('#coverCancel').onclick=()=>panel.remove();
  for(const kind of ['Camera','Gallery']){
    const input=panel.querySelector('#cover'+kind+'Input');panel.querySelector('#cover'+kind).onclick=()=>input.click();
    input.onchange=()=>{const file=input.files?.[0];input.value='';if(file)receive(file,kind)}
  }
  pasteButton.onclick=async()=>{
    if(busy)return;setBusy(true);report('Lecture du presse-papiers…');
    try{
      const image=await readCoverClipboard();
      if(!panel.isConnected)return;
      if(image){selected=await compressCoverImage(image);if(!panel.isConnected)return;const preview=panel.querySelector('#coverPreview');preview.src=selected;preview.style.display='block';report('')}
      else report('Aucune image détectée. Copiez l’image elle-même, pas son adresse, ou utilisez le collage manuel.',true)
    }catch{report('Lecture directe indisponible. Faites un appui long dans la zone ci-dessous puis Coller, ou choisissez une image.',true)}
    finally{if(panel.isConnected)setBusy(false)}
  };
  panel.addEventListener('paste',event=>{
    event.preventDefault();if(busy)return;
    const image=coverImageFromPaste(event.clipboardData);
    if(image)receive(image);
    else report('Le presse-papiers ne contient pas d’image exploitable. Copiez l’image elle-même ou choisissez une image.',true)
  });
  zone.addEventListener('beforeinput',event=>{if(event.inputType!=='insertFromPaste')event.preventDefault()});
  panel.querySelector('#coverConfirm').onclick=async()=>{if(!selected)return;const book=books(col()).find(x=>x.id===id);if(!book)return;const old=book.cover,source=book.coverSource;book.cover=selected;book.coverSource='Personnalisée';try{await save()}catch(e){book.cover=old;book.coverSource=source;alert('Impossible de sauvegarder la couverture');return}const collection=col();sessionImages.set(collection.id,selected);const cover=modal.querySelector('.detail-cover img');if(cover)cover.src=selected;const tile=[...document.querySelectorAll('#bookTiles [data-book]')].find(t=>t.dataset.book===id);const thumb=tile?.querySelector('img');if(thumb)thumb.src=selected;panel.remove()};
  panel.querySelector('#coverCancel').focus()
}
async function returnBook(id){let b=books(col()).find(x=>x.id===id);if(!b)return;b.loan='';closeM();await changed()}async function removeOwned(id){let b=books(col()).find(x=>x.id===id);if(!b)return;b.owned=false;b.loan='';closeM();await changed()}function isbn(s){return String(s||'').replace(/[^0-9X]/gi,'').toUpperCase()}function duplicate(b,id){return ed().books.some(x=>x.id!==id&&(isbn(b.isbn)&&isbn(x.isbn)===isbn(b.isbn)||!isbn(b.isbn)&&!isbn(x.isbn)&&x.title.toLowerCase()===b.title.toLowerCase()&&x.author===b.author))}function saveBook(id){let b=Object.fromEntries(Object.keys(fields).map(k=>[k,$('f_'+k).value.trim()]));b.isbn=isbn(b.isbn);if(!b.title)return;if(duplicate(b,id)||(id&&coverISBN(b.isbn)&&ed().books.some(x=>x.id!==id&&isbnRecordMatches(x.isbn,b.isbn)))){alert('Livre déjà référencé dans cette édition');return}let previous=ed().books.find(x=>x.id===id);if(detailDraftCoverMatches(b,previous?.cover)){b.cover=isbnDraftCover.cover;b.coverSource=isbnDraftCover.coverSource;if(b.coverSource==='Personnalisée'||sessionImages.get(col().id)===previous?.cover)sessionImages.set(col().id,b.cover)}if(!b.cover&&(!previous?.cover||previous.coverSource==='Provisoire')){b.cover=placeholder({...previous,...b});b.coverSource='Provisoire';if(previous?.cover&&sessionImages.get(col().id)===previous.cover)sessionImages.set(col().id,b.cover)}Object.assign(b,{id:id||uid(),owned:$('owned').checked,read:$('read').checked});if(!b.owned)b.loan='';if(id)ed().books=ed().books.map(x=>x.id===id?{...x,...b}:x);else ed().books.push(b);closeM();changed()}function trash(fn,label='Supprimer',id=''){return '<button type="button" class="trash-action" '+(id?'id="'+id+'" ':'')+'title="'+esc(label)+'" aria-label="'+esc(label)+'" onclick="'+esc(fn)+'"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button>'}function deleteBook(id){if(col()?.kind==='private'){privateOut(id);return}let b=books(col()).find(x=>x.id===id);if(!b)return;let list=books(col()).filter(x=>sameTitle(x,b));show('<h2>Supprimer des éditions</h2><p>'+esc(b.title)+' — '+esc(b.author)+'</p><div class="row"><label><input id="deleteAll" type="checkbox" onchange="selectDeleteAll(this.checked)"> Tout sélectionner</label><span style="flex:1"></span>'+trash('deleteSelected()','Supprimer la sélection','deleteTrash')+'</div><div class="result-scroll">'+list.map(x=>'<label class="result-line"><input class="delete-choice" type="checkbox" value="'+esc(x.id)+'" onchange="deleteSelectionChanged()">'+coverThumb(x)+'<div><b>'+esc(x.publisher)+'</b><br>'+esc(x.year)+'<br>'+esc(x.isbn)+(x.owned?'<br><span style="color:#65d78a">✓ Possédé</span>':'')+'</div></label>').join('')+'</div><p id="deleteCount"></p>'+btn('Fermer','closeM()',true));deleteSelectionChanged()}function selectDeleteAll(v){modal.querySelectorAll('.delete-choice').forEach(x=>x.checked=v);deleteSelectionChanged()}function deleteSelectionChanged(){let all=[...modal.querySelectorAll('.delete-choice')],n=all.filter(x=>x.checked).length;$('deleteTrash').disabled=!n;$('deleteAll').checked=n===all.length;$('deleteAll').indeterminate=n>0&&n<all.length;$('deleteCount').textContent=n+' édition(s) sélectionnée(s)'}async function deleteSelected(){let ids=new Set([...modal.querySelectorAll('.delete-choice:checked')].map(x=>x.value));if(!ids.size||!confirm('Supprimer '+ids.size+' édition(s) sélectionnée(s) ?'))return;for(let e of col().editions)e.books=e.books.filter(b=>!ids.has(b.id));closeM();await changed()}
function countryLabel(raw){return raw.split(' ; ').filter(Boolean).map(v=>{let code=v.trim().toUpperCase();try{if(/^[A-Z]{2}$/.test(code)){let flag=String.fromCodePoint(...[...code].map(c=>127397+c.charCodeAt(0)));return flag+' '+new Intl.DisplayNames(['fr'],{type:'region'}).of(code)+' ('+code+')'}}catch(e){}return v}).join(' ; ')||'Non renseigné'}
function bnfLinkId(raw){return String(raw||'').match(/(?:^|FRBNF|cb)([0-9]{8})(?:[0-9a-z])?(?:$|\b)/i)?.[1]||''}
function bnfMembership(record){
  const fields=Array.from(record.getElementsByTagNameNS('*','datafield'));
  const sub=(f,code)=>Array.from(f.getElementsByTagNameNS('*','subfield')).find(x=>x.getAttribute('code')===code)?.textContent.trim()||'';
  const by=tag=>fields.filter(x=>x.getAttribute('tag')===tag);
  const links=tag=>by(tag).map(f=>({name:sub(f,'t'),id:bnfLinkId(sub(f,'0')),volume:sub(f,'v')})).filter(x=>x.name||x.id);
  const mentions=by('225').map(f=>({name:sub(f,'a'),volume:sub(f,'v'),ensemble:f.getAttribute('ind2')==='9'})).filter(x=>x.name);
  const seriesLinks=links('461'),seriesMentions=mentions.filter(x=>x.ensemble),linkedNames=seriesLinks.map(x=>x.name).filter(Boolean),seriesNames=[...new Set((linkedNames.length?linkedNames:seriesMentions.map(x=>x.name)).map(norm))];
  const seriesName=seriesNames.length===1?(seriesLinks.find(x=>x.name)?.name||seriesMentions[0]?.name||''):'';
  const seriesIds=[...new Set(seriesLinks.map(x=>x.id).filter(Boolean))];
  const seriesId=seriesName&&seriesIds.length===1?seriesIds[0]:'';
  const seriesVolume=seriesName&&(seriesLinks.find(x=>norm(x.name)===norm(seriesName))?.volume||mentions.find(x=>norm(x.name)===norm(seriesName))?.volume||by('200').map(f=>sub(f,'h')).find(Boolean)||'');
  // Do not mistake a 225 mention of an identified ensemble for an editorial collection.
  const editorialLinks=links('410');
  const editorialMentions=mentions.filter(x=>!x.ensemble&&!seriesNames.includes(norm(x.name)));
  const editorial=editorialLinks.find(x=>x.name)?.name||editorialMentions[0]?.name||'';
  return {Collection:editorial,CollectionAliases:[...new Set([...editorialLinks.map(x=>x.name),...editorialMentions.map(x=>x.name)].filter(Boolean))],CollectionLinked:!!editorialLinks.length,Series:seriesName,SeriesId:seriesId,SeriesVolume:seriesVolume}
}
function bnf(raw){let d=new DOMParser().parseFromString(raw,'application/xml');let nodes=(n,t)=>Array.from(n.getElementsByTagNameNS('*',t));let records=nodes(d,'record').filter(n=>Array.from(n.children).some(x=>x.localName==='datafield'));return records.map(n=>{let f=(tag,code)=>nodes(n,'datafield').filter(x=>x.getAttribute('tag')===tag).flatMap(x=>nodes(x,'subfield').filter(y=>y.getAttribute('code')===code).map(y=>y.textContent)).join(' ; ');const membership=bnfMembership(n),baseTitle=f('200','a'),partTitle=f('200','i'),number=f('200','h')||membership.SeriesVolume;const title=membership.Series&&norm(baseTitle)===norm(membership.Series)?[baseTitle,number,partTitle].filter(Boolean).join(' — '):baseTitle;return {Langue:f('101','a'),Titre:title,Auteur:[f('700','b'),f('700','a')].filter(Boolean).join(' '),Éditeur:f('210','c')||f('214','c'),...membership,Pays:countryLabel(f('102','a')),Ville:f('210','a')||f('214','a'),ISBNbrut:f('010','a'),ISBN:cleanISBN(f('010','a')),Ark:nodes(n,'controlfield').find(x=>x.getAttribute('tag')==='003')?.textContent||nodes(n.parentElement?.parentElement||n,'recordIdentifier')[0]?.textContent||'',Année:(f('210','d')||f('214','d')).match(/\b\d{4}\b/)?.[0]||'',Pages:f('215','a').match(/(\d+)\s*(?:p\.|pages?\b)/i)?.[1]||f('215','a')}})}
function cleanISBN(raw){let parts=String(raw||'').split(/[;,]/).map(x=>x.replace(/[^0-9X]/gi,'').toUpperCase());function valid(x){if(/^97[89]\d{10}$/.test(x))return [...x].reduce((n,c,i)=>n+Number(c)*(i%2?3:1),0)%10===0;if(/^\d{9}[\dX]$/.test(x))return [...x].reduce((n,c,i)=>n+(c==='X'?10:Number(c))*(10-i),0)%11===0;return false}let candidates=[];for(let p of parts){if(valid(p))candidates.push(p);else if(p.length>13){let walk=(at,found)=>{if(at===p.length)return found;for(let len of [13,10]){let x=p.slice(at,at+len);if(valid(x)){let result=walk(at+len,[...found,x]);if(result)return result}}return null};if(p.length<=130)candidates.push(...(walk(0,[])||[]))}}return candidates.find(x=>x.length===13)||candidates[0]||''}
function norm(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
function publisher(v){let p=String(v||'').split(';')[0].trim().replace(/^\[|\]$/g,'').trim(),k=norm(p).replace(/^(?:editions?|ed)\s+/,'').replace(/\s+(?:editions?|ed)$/,'').trim();return ({'contre dires':'Contre-Dires','ada':'AdA','corbeau':'Corbeau','j ai lu':"J'ai lu",'france loisirs':'France Loisirs','le grand livre du mois':'Le Grand Livre du Mois','grand livre du mois':'Le Grand Livre du Mois','presses de la cite':'Presses de la Cité','de la seine':'Éditions de la Seine','editeur non renseigne':'Éditeur non renseigné','non renseigne':'Éditeur non renseigné'})[k]||p||'Éditeur non renseigné'}
function publisherKey(v){return norm(publisher(v)).replace(/^(?:editions?|ed)\s+/,'').replace(/\s+(?:editions?|ed)$/,'').trim()}
function normalizePublishers(c){if(c.outside||c.kind==='private')return;let groups=new Map();for(let e of c.editions){if(e.name==='Bibliographie'){groups.set(e.id,e);continue}let name=publisher(e.name),key=publisherKey(name);let dest=groups.get(key);if(!dest){dest={...e,name,books:[]};groups.set(key,dest)}else{if(publisherFilter===e.id)publisherFilter=dest.id;if(edition===e.id)edition=dest.id}for(let b of e.books){let copy={...b,publisher:publisher(b.publisher||name)};let cleaned=cleanISBN(copy.isbn);if(cleaned!==copy.isbn){copy.isbnOriginal=copy.isbn;copy.isbn=cleaned;if(copy.coverSource==='Provisoire'||(copy.coverSource!=='Personnalisée'&&copy.cover?.startsWith('data:image/png')))copy.cover=placeholder(copy)}let old=dest.books.find(x=>sameEdition(x,copy));if(!old)dest.books.push(copy);else{old.owned=!!(old.owned||copy.owned);old.read=!!(old.read||copy.read);old.loan=old.loan||copy.loan;if(!old.cover||old.coverSource==='Provisoire'||(copy.coverSource==='Personnalisée'&&old.coverSource!=='Personnalisée')){if(copy.cover){old.cover=copy.cover;old.coverSource=copy.coverSource}}if(copy.alternatives)old.alternatives=groupAlternatives([...(old.alternatives||[]),...copy.alternatives])}}}c.editions=[...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'fr',{sensitivity:'base'}))}
function bnfSeriesMatches(candidate,series){
  if(!candidate.Series||!series?.name)return false;
  if(series.id&&candidate.SeriesId)return candidate.SeriesId===series.id;
  return norm(candidate.Series)===norm(series.name)&&(!series.author||authorKey(candidate.Auteur)===authorKey(series.author))
}
async function bnfSearch(q,collection,is,authorMode=false,onProgress=null,series=null,textMode=null){let base='https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=unimarcxchange&maximumRecords=50&query=',safe=q.replace(/"/g,''),seriesTitleQuery='bib.set all "'+safe+'"'+(series?.author?' and bib.author all "'+series.author.replace(/"/g,'')+'"':''),query=series?(series.id?'bib.ens2bib any "'+series.id+'"':seriesTitleQuery):is?isbnVariants(q).map(n=>'bib.isbn adj "'+n+'"').join(' or '):authorMode?'bib.author all "'+safe+'"':collection?'bib.serialtitle all "'+safe+'"':'bib.anywhere all "'+safe+'"';if(textMode&&!textMode.anywhere){const clean=v=>String(v||'').replace(/["\\]/g,' ');query=textMode.title?'bib.title all "'+clean(textMode.title)+'"'+(textMode.author?' and bib.author all "'+clean(textMode.author)+'"':''):'(bib.title all "'+clean(q)+'" or bib.author all "'+clean(q)+'")'}async function page(pos){let res=await fetch(base+encodeURIComponent(query)+'&startRecord='+pos,{signal:AbortSignal.timeout(20000)});if(!res.ok)throw Error('HTTP '+res.status);let raw=await res.text(),d=new DOMParser().parseFromString(raw,'application/xml');return {books:bnf(raw),total:Number(d.getElementsByTagNameNS('*','numberOfRecords')[0]?.textContent||0),next:Number(d.getElementsByTagNameNS('*','nextRecordPosition')[0]?.textContent||0),bad:d.getElementsByTagNameNS('*','diagnostic').length}}let p=await page(1);if(series?.id&&(p.bad||!p.books.length)){query=seriesTitleQuery;p=await page(1)}if(collection&&(p.bad||!p.books.length)){query='bib.anywhere all "'+safe+'"';p=await page(1)}let all=[],pos=1;for(let i=0;i<100;i++){if(p.bad)throw Error('Diagnostic BnF');all.push(...p.books);onProgress?.(all.length,p.total);let next=p.next||pos+p.books.length;if(textMode||!p.books.length||next>p.total)break;if(next<=pos||i===99)throw Error('Catalogue incomplet');pos=next;p=await page(pos)}let map=new Map();for(let b of all){if(is&&!isbnRecordMatches(b.ISBNbrut,q))continue;if(!b.Titre||(!is&&(textMode?.language||bookLang)!=='all'&&!b.Langue.split(' ; ').includes(textMode?.language||bookLang))||((collection||authorMode||series)&&!b.Éditeur.trim())||(authorMode&&norm(b.Auteur).split(' ').sort().join(' ')!==norm(q).split(' ').sort().join(' '))||(collection&&!b.CollectionAliases.some(x=>norm(x)===norm(q)))||(series&&!bnfSeriesMatches(b,series))||/audio|\bcd\b|mp3/i.test(b.Éditeur+' '+b.Pages))continue;let v={title:b.Titre,author:b.Auteur,publisher:publisher(b.Éditeur),country:b.Pays,collection:b.Collection,collectionLinked:b.CollectionLinked,series:b.Series,seriesId:b.SeriesId,seriesVolume:b.SeriesVolume,isbn:is?coverISBN(q):b.ISBN,bnfArk:normalizeBnfArk(b.Ark),bnfISBN:b.ISBNbrut,year:b.Année,pages:b.Pages,language:b.Langue,source:'BnF'};let k=v.isbn||[norm(v.title),norm(v.author),norm(v.publisher),v.year].join('|');if(!map.has(k))map.set(k,v)}return [...map.values()]}

function isbnVariants(raw){
  const n=cleanISBN(raw);if(!n)return [];
  const c=coverISBN(n);
  if(!c.startsWith('978'))return [c];
  const p=c.slice(3,12),sum=[...p].reduce((v,x,i)=>v+Number(x)*(10-i),0),check=(11-sum%11)%11;
  const old=p+(check===10?'X':String(check));
  return [...new Set([n,c,old])];
}
function isbnRecordMatches(raw,q){
  const expected=coverISBN(q);if(!expected)return false;
  return String(raw||'').split(/[;,]/).some(x=>coverISBN(x)===expected);
}
function isbnQuery(q){return /^(?:isbn(?:[- ]?(?:10|13))?[: ]*)?[0-9Xx\s-]{10,30}$/i.test(q.trim())}
function isbnQueryValue(q){return cleanISBN(q.replace(/^isbn(?:[- ]?(?:10|13))?[: ]*/i,''))}
function googleBooksKey(){try{return localStorage.getItem('livro-google-books-key')||''}catch{return ''}}
function saveGoogleBooksKey(){
  try{localStorage.setItem('livro-google-books-key',$('googleBooksKey').value.trim());$('googleBooksKeyStatus').textContent='Clé enregistrée sur cet appareil.'}
  catch{$('googleBooksKeyStatus').textContent='Impossible de sauvegarder la clé.'}
}
function googleBooksUrl(q){const p=new URLSearchParams({q,maxResults:'20'}),key=googleBooksKey();if(key)p.set('key',key);return 'https://www.googleapis.com/books/v1/volumes?'+p}
function googleBooksISBNUrl(n){return googleBooksUrl('isbn:'+n)}
function isbnCover(url){try{let u=new URL(String(url||'').replace(/^http:/,'https:'));return u.protocol==='https:'?u.href:''}catch{return ''}}
// Repair UTF-8 bytes accidentally decoded as Latin-1 / Windows-1252, without changing valid accents.
function repairISBNText(value){
  let text=String(value??'').trim();
  const cp1252='€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
  const byte=c=>{const code=c.charCodeAt(0);if(code<=255)return code;const i=cp1252.indexOf(c);return i<0?-1:128+i};
  for(let pass=0;pass<2;pass++){
    let out='';
    for(let i=0;i<text.length;i++){
      const first=byte(text[i]),length=first>=194&&first<=223?2:first>=224&&first<=239?3:first>=240&&first<=244?4:0;
      if(length&&i+length<=text.length){
        let code=first&([0,0,31,15,7][length]),valid=true;
        for(let j=1;j<length;j++){const b=byte(text[i+j]);if(b<128||b>191){valid=false;break}code=(code<<6)|(b&63)}
        const min=[0,0,128,2048,65536][length];
        if(valid&&code>=min&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)){out+=String.fromCodePoint(code);i+=length-1;continue}
      }
      out+=text[i]
    }
    if(out===text)break;text=out
  }
  return text.normalize('NFC')
}
function isbnUseful(value){
  const v=repairISBNText(value),k=norm(v);
  return !!v&&!['n a','na','null','undefined','unknown','not available','non renseigne','non renseignee','editeur non renseigne','inconnu','inconnue','sans auteur','s n','s l'].includes(k)
}
function isbnSourceLabel(book){return Array.isArray(book?.sources)&&book.sources.length?book.sources.join(' + '):book?.source||''}
function mergeISBNRecords(list,includeVariants=false){
  const groups=new Map();
  for(const raw of list){
    const id=coverISBN(raw.isbn);if(!id)continue;
    const b={...raw,isbn:id};
    for(const k of ['title','author','publisher','country','year','pages','language','collection','series','seriesVolume'])if(k in b)b[k]=repairISBNText(b[k]);
    if(!isbnUseful(b.title))continue;
    if(!groups.has(id))groups.set(id,[]);groups.get(id).push(b)
  }
  const weights={title:4,author:4,publisher:3,year:2,pages:1,country:1,language:1};
  const score=b=>Object.entries(weights).reduce((n,[k,w])=>n+(isbnUseful(b[k])?w:0),0)+(b.source==='BnF'?1:0);
  return [...groups.entries()].map(([id,records])=>{
    const sorted=records.slice().sort((a,b)=>score(b)-score(a)),primary=sorted[0],merged={...primary,isbn:id};
    merged.sources=[...new Set(records.map(b=>b.source).filter(Boolean))];
    for(const k of Object.keys(weights)){
      const best=sorted.find(b=>isbnUseful(b[k]));
      merged[k]=best?best[k]:''
    }
    merged.publisher=merged.publisher?publisher(merged.publisher):'Éditeur non renseigné';
    if(includeVariants)merged.isbnVariants=Object.fromEntries(['title','author','publisher','year','isbn','pages','country'].map(k=>[k,sorted.filter(x=>isbnUseful(x[k])).map(x=>({value:x[k],source:x.source||''}))]));
    const conflicts=[];
    for(const [k,label] of [['title','titre'],['author','auteur'],['publisher','éditeur'],['year','année']]){
      const compare=b=>k==='author'?authorKey(b[k]):k==='publisher'?publisherKey(b[k]):norm(b[k]);
      if(new Set(records.filter(b=>isbnUseful(b[k])).map(compare)).size>1)conflicts.push(label)
    }
    if(conflicts.length)merged.isbnConflicts=conflicts;else delete merged.isbnConflicts;
    // Membership information is only taken from the BnF; avoid guessing if its records disagree.
    for(const k of ['series','seriesId','seriesVolume','collection','collectionLinked','membershipSource'])delete merged[k];
    const bnf=records.filter(b=>b.source==='BnF');
    const bnfExact=bnf.find(b=>normalizeBnfArk(b.bnfArk))||bnf[0];if(bnfExact){merged.bnfArk=normalizeBnfArk(bnfExact.bnfArk);merged.bnfISBN=bnfExact.bnfISBN||''}
    for(const [name,keys] of [['series',['series','seriesId','seriesVolume']],['collection',['collection','collectionLinked']]]){
      const known=bnf.filter(b=>isbnUseful(b[name]));
      const signatures=new Set(known.map(b=>name==='series'?[norm(b.series),b.seriesId||''].join('|'):norm(b.collection)));
      if(known.length&&signatures.size===1){const ref=known[0];for(const k of keys)if(ref[k])merged[k]=ref[k];merged.membershipSource='BnF'}
    }
    const images=sorted.filter(b=>b.cover&&b.coverSource!=='Provisoire').map(b=>({cover:b.cover,source:b.coverSource||b.source}));
    const uniqueImages=images.filter((x,i)=>images.findIndex(y=>y.cover===x.cover)===i);
    delete merged.cover;delete merged.coverSource;
    if(uniqueImages.length){merged.cover=uniqueImages[0].cover;merged.coverSource=uniqueImages[0].source;merged.isbnCoverCandidates=uniqueImages}
    return merged
  })
}
function isbnConflictHTML(b){return b.isbnConflicts?.length?'<small class="isbn-conflict">Les sources consultées diffèrent : '+esc(b.isbnConflicts.join(', '))+' — vérifiez la fiche.</small>':''}
function externalISBNBook(v,source,n){
  const year=String(v.year||'').match(/\b\d{4}\b/)?.[0]||'';
  return {title:repairISBNText(v.title),author:repairISBNText(v.author),publisher:publisher(isbnUseful(v.publisher)?repairISBNText(v.publisher):''),country:'Non renseigné',collection:'',isbn:coverISBN(n),year,pages:String(v.pages||''),language:v.language||'',source,...(v.cover?{cover:v.cover,coverSource:source}:{})};
}
async function googleISBN(n){
  let d=await json(googleBooksISBNUrl(coverISBN(n)));
  return (d.items||[]).flatMap(x=>{
    const v=x.volumeInfo||{},ids=(v.industryIdentifiers||[]).filter(z=>z.type==='ISBN_10'||z.type==='ISBN_13');
    if(!v.title||v.printType==='MAGAZINE'||!ids.some(z=>isbnRecordMatches(z.identifier,n)))return [];
    return [externalISBNBook({title:v.title,author:(v.authors||[]).join(' ; '),publisher:v.publisher,year:v.publishedDate,pages:v.pageCount,language:({fr:'fre',en:'eng',de:'ger',es:'spa',it:'ita'})[v.language]||v.language,cover:isbnCover(v.imageLinks?.thumbnail)},'Google Books',n)];
  });
}
async function openLibraryISBN(n){
  const variants=isbnVariants(n),keys=variants.map(x=>'ISBN:'+x);
  const p=new URLSearchParams({bibkeys:keys.join(','),jscmd:'data',format:'json'});
  const d=await json('https://openlibrary.org/api/books?'+p);
  return keys.flatMap(k=>{
    const v=d[k];if(!v?.title)return [];
    const ids=[...(v.identifiers?.isbn_10||[]),...(v.identifiers?.isbn_13||[])];
    if(ids.length&&!ids.some(x=>isbnRecordMatches(x,n)))return [];
    return [externalISBNBook({title:v.title,author:(v.authors||[]).map(a=>a.name).filter(Boolean).join(' ; '),publisher:(v.publishers||[]).map(p=>p.name).filter(Boolean).join(' ; '),year:v.publish_date,pages:v.number_of_pages,cover:isbnCover(v.cover?.medium||v.cover?.large||v.cover?.small)},'Open Library',n)];
  });
}
// Shared search activity: never simulate a percentage or mark a request complete early.
function searchBusy(status,message){
  if(!status)return;
  status.classList?.add('search-working');
  status.setAttribute?.('role','status');
  status.setAttribute?.('aria-live','polite');
  if(message!==undefined)status.textContent=message;
}
function searchIdle(status){status?.classList?.remove('search-working')}
async function searchPhase(status,message,active=()=>true){
  if(!active())return;
  searchBusy(status,message);
  // Allow the browser to paint the real phase before synchronous grouping/rendering.
  if(status?.classList)await new Promise(resolve=>setTimeout(resolve,32));
}
async function searchISBN(n,status,isCurrent=()=>true,includeVariants=false){
  n=cleanISBN(n);if(!n)throw Error('ISBN invalide');
  const sources=[['BnF',()=>bnfSearch(n,false,true)],['Google Books',()=>googleISBN(n)],['Open Library',()=>openLibraryISBN(n)]];
  const activity=sources.map(([name])=>({name,state:'Recherche…'}));
  const active=()=>isCurrent()&&(!status||status.isConnected);
  const update=()=>{if(active()&&status)status.textContent='Recherche ISBN — '+activity.map(x=>x.name+' : '+x.state).join(' · ')};
  update();
  const batches=await Promise.all(sources.map(async ([name,fn],i)=>{
    try{
      const list=await fn(),found=list.filter(b=>b.title&&isbnRecordMatches(b.isbn,n));
      const count=new Set(found.map(b=>[norm(repairISBNText(b.title)),norm(repairISBNText(b.author)),norm(repairISBNText(b.publisher)),b.year].join('|'))).size;
      activity[i].state=count?count+' résultat(s)':'Aucun résultat';update();return found
    }catch{activity[i].state='Indisponible';update();return []}
  }));
  const errors=activity.filter(x=>x.state==='Indisponible').map(x=>x.name);
  await searchPhase(status,'Fusion des fiches ISBN et suppression des doublons…\n'+isbnActivityText(activity),active);
  return {books:active()?mergeISBNRecords(batches.flat(),includeVariants):[],errors,activity,cancelled:!active()};
}

// Text lookup: each provider is independent; catalogues retain the strict BnF paths.
const textLanguageCodes={fre:'fr',eng:'en',ger:'de',spa:'es',ita:'it'};
function textLanguageAllowed(languages,language){
  if(language==='all'||!languages?.length)return true;
  return languages.some(v=>v===language||v===textLanguageCodes[language]);
}
function textBookMatches(b,q,title='',author=''){
  const tokens=s=>norm(s).split(' ').filter(Boolean);
  const has=(value,needle)=>tokens(needle).every(t=>tokens(value).includes(t));
  return !!b.title&&(title?has(b.title,title)&&(!author||has(b.author,author)):has([b.title,b.author,b.collection,b.series,b.publisher].join(' '),q));
}
async function googleTextSearch(q,language){
  const u=new URL(googleBooksUrl(q));if(textLanguageCodes[language])u.searchParams.set('langRestrict',textLanguageCodes[language]);u.searchParams.set('printType','books');
  const d=await json(u.href);if(!d||d.error||(!Array.isArray(d.items)&&typeof d.totalItems!=='number'))throw Error('Réponse Google Books invalide');
  return (d.items||[]).flatMap(x=>{
    const v=x.volumeInfo||{};if(!v.title||v.printType==='MAGAZINE'||!textLanguageAllowed(v.language?[v.language]:[],language))return [];
    const n=(v.industryIdentifiers||[]).filter(z=>z.type==='ISBN_13'||z.type==='ISBN_10').map(z=>coverISBN(z.identifier)).find(Boolean)||'';
    return [externalISBNBook({title:v.title,author:(v.authors||[]).join(' ; '),publisher:v.publisher,year:v.publishedDate,pages:v.pageCount,language:Object.keys(textLanguageCodes).find(k=>textLanguageCodes[k]===v.language)||v.language,cover:isbnCover(v.imageLinks?.thumbnail)},'Google Books',n)];
  });
}
async function openLibraryTextSearch(q,language){
  const fields='key,title,author_name,language,editions,editions.key,editions.title,editions.isbn,editions.publisher,editions.publish_date,editions.language,editions.cover_i';
  const p=new URLSearchParams({q,limit:'20',fields});if(textLanguageCodes[language])p.set('lang',textLanguageCodes[language]);
  const d=await json('https://openlibrary.org/search.json?'+p);if(!Array.isArray(d?.docs))throw Error('Réponse Open Library invalide');
  return d.docs.flatMap(w=>{
    const author=(w.author_name||[]).join(' ; '),editions=w.editions?.docs||[];
    return editions.flatMap(e=>{
      if(!e.title||!textLanguageAllowed(e.language,language))return [];
      const n=(e.isbn||[]).map(coverISBN).find(Boolean)||'';
      const cover=Number.isInteger(e.cover_i)&&e.cover_i>0?'https://covers.openlibrary.org/b/id/'+e.cover_i+'-M.jpg':'';
      return [{...externalISBNBook({title:e.title,author,publisher:(e.publisher||[])[0],year:(e.publish_date||[])[0],language:(e.language||[]).join(' ; '),cover},'Open Library',n),olEdition:e.key}];
    });
  });
}
function mergeTextBooks(list){
  // Never merge distinct ISBNs. Keep non-ISBN references unless their edition is demonstrably identical.
  const withISBN=mergeISBNRecords(list.filter(b=>coverISBN(b.isbn)));
  const other=new Map();
  for(const b of list.filter(b=>!coverISBN(b.isbn))){
    const exact=isbnUseful(b.author)&&isbnUseful(b.publisher)&&isbnUseful(b.year);
    const key=exact?[norm(b.title),authorKey(b.author),publisherKey(b.publisher),b.year].join('|'):b.bnfArk||b.olEdition||[norm(b.title),authorKey(b.author),publisherKey(b.publisher),b.year,b.source].join('|');
    if(!other.has(key))other.set(key,b);else{const old=other.get(key);old.sources=[...new Set([...(old.sources||[old.source]),b.source])];if(!old.cover&&b.cover){old.cover=b.cover;old.coverSource=b.coverSource}}
  }
  return [...withISBN,...other.values()];
}
function textSearchMessage(errors,count){
  if(count)return errors.length?'Recherche partielle — indisponible : '+errors.join(', ')+'.':'';
  return errors.length===3?'Recherche indisponible — aucun des trois moteurs n’a répondu.':errors.length?'Aucun livre confirmé — recherche incomplète ('+errors.join(', ')+' indisponible).':'Aucun livre trouvé.';
}
async function searchText(q,status,isCurrent=()=>true,{title='',author=''}={}){
  const language=bookLang,activity=[{name:'BnF',state:'Recherche…'},{name:'Google Books',state:'Recherche…'},{name:'Open Library',state:'Recherche…'}];
  const active=()=>isCurrent()&&(!status||status.isConnected);
  const update=()=>{if(active()&&status)status.textContent='Recherche — '+isbnActivityText(activity)};
  const providers=[
    async()=>{let found;try{found=await bnfSearch(q,false,false,false,null,null,{title,author,language})}catch(e){if(title)throw e;found=await bnfSearch(q,false,false,false,null,null,{title:q,language})}if(!found.length&&!title)found=await bnfSearch(q,false,false,false,null,null,{anywhere:true,language});return found},
    ()=>googleTextSearch(q,language),()=>openLibraryTextSearch(q,language)
  ];
  update();
  const batches=await Promise.all(providers.map(async(fn,i)=>{
    try{const books=(await fn()).filter(b=>textBookMatches(b,q,title,author));activity[i].state=books.length?books.length+' résultat(s)':'Aucun résultat';update();return books}
    catch(e){activity[i].state='Indisponible';update();return []}
  }));
  const errors=activity.filter(x=>x.state==='Indisponible').map(x=>x.name);
  await searchPhase(status,'Regroupement des éditions et suppression des doublons…\n'+isbnActivityText(activity),active);
  const books=active()?mergeTextBooks(batches.flat()):[];
  const relevance=b=>norm(b.title)===norm(title||q)?2:norm(b.title).includes(norm(title||q))?1:0;
  books.sort((a,b)=>relevance(b)-relevance(a));
  return {books,errors,activity};
}

function isbnActivityText(activity=[]){return activity.map(x=>x.name+' : '+x.state).join(' · ')}
function isbnFailure(errors){return errors.length===3?'Recherche indisponible — aucun des trois moteurs n’a répondu.':errors.length?'Aucun livre confirmé — recherche incomplète ('+errors.join(', ')+' indisponible).':'Aucun livre trouvé pour cet ISBN.'}

function placeholder(b){let c=document.createElement('canvas');c.width=400;c.height=600;let x=c.getContext('2d');x.fillStyle='#171717';x.fillRect(0,0,400,600);let h=[...(b.publisher||'')].reduce((n,k)=>(n*31+k.charCodeAt(0))%360,0);x.strokeStyle='hsl('+h+',55%,58%)';x.lineWidth=5;x.strokeRect(12,12,376,576);x.textAlign='center';function wrap(t,y,size,color,max){x.font='bold '+size+'px system-ui';x.fillStyle=color;let lines=[],line='';for(let w of String(t||'').split(/\s+/)){let test=line?line+' '+w:w;if(x.measureText(test).width>340&&line){lines.push(line);line=w}else line=test}if(line)lines.push(line);if(lines.length>max){lines=lines.slice(0,max);lines[max-1]+='…'}lines.forEach((l,i)=>x.fillText(l,200,y+i*(size+8),340))}wrap(b.collection||'Livrothèque',60,22,'#f1a0a0',2);wrap(b.title,190,36,'#fff',5);wrap(b.author,425,22,'#ccc',2);wrap(b.publisher,485,22,'#f1a0a0',1);wrap(b.country,520,19,'#ccc',1);wrap(b.isbn,555,20,'#fff',1);wrap('Couverture provisoire',580,15,'#aaa',1);return c.toDataURL('image/png')}
async function enrichCovers(list,status,isCurrent=()=>true){let i=0,done=0,blocked=false;if(isCurrent())status.textContent='Recherche et vérification des couvertures : 0 / '+list.length;async function load(url){return new Promise(ok=>{let im=new Image(),timer=setTimeout(()=>ok(false),8000);im.onload=()=>{clearTimeout(timer);ok(im.naturalWidth>1&&im.naturalHeight>1)};im.onerror=()=>{clearTimeout(timer);ok(false)};im.src=url})}async function worker(){while(i<list.length&&isCurrent()){let b=list[i++],n=isbn(b.isbn);if(b.isbnCoverCandidates){const candidates=b.isbnCoverCandidates;delete b.isbnCoverCandidates;delete b.cover;delete b.coverSource;for(const image of candidates){if(await load(image.cover)){b.cover=image.cover;b.coverSource=image.source;break}}}else if(b.cover&&['Google Books','Open Library'].includes(b.coverSource||b.source)&&b.coverSource!=='Provisoire'&&!(await load(b.cover))){delete b.cover;delete b.coverSource}if(n.length===13&&(!b.cover||b.coverSource==='Provisoire')){let u='https://openapi.bnf.fr/couverture/image/image/recupererImage?EAN='+n+'&couverture=1';if(await load(u)){b.cover=u;b.coverSource='BnF'}}if(!b.cover&&n){let u='https://covers.openlibrary.org/b/isbn/'+n+'-M.jpg?default=false';if(await load(u)){b.cover=u;b.coverSource='Open Library'}}if(!b.cover&&n&&!blocked)try{let d=await json(googleBooksISBNUrl(n));let v=(d.items||[]).find(x=>(x.volumeInfo.industryIdentifiers||[]).some(z=>isbn(z.identifier)===n));let u=v?.volumeInfo?.imageLinks?.thumbnail?.replace(/^http:/,'https:');if(u&&await load(u)){b.cover=u;b.coverSource='Google Books'}}catch(e){if(e.message==='429')blocked=true}if(!b.cover||b.coverSource==='Provisoire'){if(list.length===1){for(const extra of [...booksAPICoverCandidates(b),...legacyCoverCandidates(b)]){if(await load(extra.cover)){b.cover=extra.cover;b.coverSource=extra.coverSource;break}}}}if(!b.cover){b.cover=placeholder(b);b.coverSource='Provisoire'}++done;if(isCurrent())status.textContent='Recherche et vérification des couvertures : '+done+' / '+list.length}}await Promise.all([worker(),worker()])}
function groupBooks(list){let m=new Map();for(let b of list){let k=norm(b.title)+'|'+norm(b.author);if(!m.has(k))m.set(k,[]);m.get(k).push(b)}return [...m.values()]}function coverThumb(b){return `<img class="cover-thumb" src="${esc(b.cover||placeholder(b))}" alt="Couverture">`}let searchGroups=[],lastBookQuery='';function restoreBookSearch(){searchDialog(false);$('query').value=lastBookQuery;renderGroups($('results'),$('searchStatus'))}function renderGroups(target,status){searchGroups=groupBooks(results);status.textContent=(results.length?searchGroups.length+' titres · '+results.length+' éditions référencées (liste non exhaustive). ':'')+(lastTextSearchNote||(!results.length?'Aucun livre trouvé.':''));target.innerHTML=searchGroups.map((g,i)=>`<div class="result-line">${coverThumb(g[0])}<div><b>${esc(g[0].title)}</b><br>${esc(g[0].author)}<br><small>${g.length} édition(s)${isbnSourceLabel(g[0])?' · '+esc(isbnSourceLabel(g[0])):''}</small></div>${btn('Choisir','chooseResult('+i+')',true)}</div>`).join('')}function chooseResult(i){let g=searchGroups[i];if(g.length===1){identifyBook(g[0],restoreBookSearch);return}show('<h2>'+esc(g[0].title)+'</h2><div class="result-scroll">'+g.map(b=>`<div class="result-line">${coverThumb(b)}<div><b>${esc(b.publisher)}</b><br>${esc(b.year)}<br><small>${esc(b.isbn)}</small></div>${btn('Choisir','identifyBook(results['+results.indexOf(b)+'],()=>chooseResult('+i+'))',true)}</div>`).join('')+'</div><div class="add-options"><div class="identified-actions">'+btn('Retour','restoreBookSearch()')+btn('Fermer','closeM()',true)+'</div></div>')}let catalog=false;function searchDialog(cat,q=''){publisherMode='';catalog=cat;let html=`<h2>${cat?'Importer / actualiser le catalogue':'Rechercher un livre'}</h2>${field('query','Titre, auteur, collection ou ISBN',q||(cat?col().name:contextAuthor()),true)}<div class="row">${btn('Rechercher','runSearch()',true)}${btn('Fermer','closeM()',true)}</div><p id="searchStatus"></p><div id="results"></div>`;if(modal.open)modal.innerHTML=html;else show(html);if(q)runSearch()}async function json(url){let r=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error(r.status);return r.json()}let bookSearchGeneration=0,lastTextSearchNote='';async function runSearch(){const generation=++bookSearchGeneration;lastTextSearchNote='';let q=$('query')?.value.trim();if(!q)return;let target=$('results'), status=$('searchStatus');searchBusy(status,'Recherche en cours…');target.innerHTML='';let is=isbnQuery(q),n=is?isbnQueryValue(q):'';let isbnErrors=[],textErrors=null,searchError='';const active=()=>target.isConnected&&generation===bookSearchGeneration&&(typeof modal==='undefined'||modal.open);let found=[];if(is&&!n){status.textContent='ISBN invalide : vérifiez le numéro.';searchIdle(status);results=[];return}try{if(is){let r=await searchISBN(n,status,active);if(!active())return;found=r.books;isbnErrors=r.errors}else if(catalog||publisherMode)found=await bnfSearch(q,!!publisherMode||catalog,false,false,(n,total)=>{if(active())status.textContent='BnF — références examinées : '+n+' / '+total});else{let r=await searchText(q,status,active);found=r.books;textErrors=r.errors}if(!active())return;if(!catalog&&!publisherMode&&col()&&!is){let a=contextAuthor(),p=contextPublisher();found=found.filter(b=>(!a||authorKey(b.author)===authorKey(a))&&(!p||publisherKey(b.publisher)===publisherKey(p)))}if(!active())return;if(catalog&&!publisherMode)found=found.filter(b=>norm(b.publisher)===norm(ed().name));if(!textErrors)await enrichCovers(found,{id:status.id,set textContent(value){if(active())status.textContent=value}},active);if(!active())return;await searchPhase(status,'Préparation de l’affichage…',active);if(!active())return;results=found;searchIdle(status);status.textContent=results.length+' résultats. Catalogue non garanti exhaustif.';}catch(e){if(!active())return;searchError='Recherche indisponible : '+e.message;searchIdle(status);status.textContent=searchError;results=[];}if(publisherMode){let names=[...new Set(results.map(b=>b.publisher?.trim()).filter(Boolean))].filter(n=>publisherMode!=='add'||!col().editions.some(e=>e.name.toLowerCase()===n.toLowerCase()));target.innerHTML=(names.length?names.map(n=>`<label class="row"><input type="checkbox" class="pub" value="${esc(n)}" onchange="publisherReady()">${esc(results.find(b=>b.publisher===n)?.country?.match(/^[\u{1F1E6}-\u{1F1FF}]{2}/u)?.[0]||'')} · ${esc(n)} (${results.filter(b=>b.publisher?.trim()===n).length})</label>`).join(''):'<p>Aucun éditeur identifié. Vous pouvez créer une édition manuellement.</p>')+field('manualPub','Autre éditeur (édition vide)')+'<button id="importPub" class="red" onclick="importPublishers()" disabled>Importer les éditeurs</button> '+btn('Fermer','closeM()',true);$('manualPub').oninput=publisherReady;return}if(!catalog){lastBookQuery=q;lastTextSearchNote=searchError||(is&&!results.length?isbnFailure(isbnErrors):textErrors?textSearchMessage(textErrors,results.length):'');renderGroups(target,status);if(textErrors&&results.length){const snapshot=results;enrichCovers(snapshot,{id:'searchStatus',set textContent(value){}},active).then(()=>{if(active()&&results===snapshot)renderGroups(target,status)}).catch(()=>{})}return}target.innerHTML=`${btn('Tout sélectionner','document.querySelectorAll(\'.pick\').forEach(x=>x.checked=true)')} ${btn('Importer sélection','importSelected()',true)} `+results.map((b,i)=>`<label class="tile row"><input class="pick" type="checkbox" value="${i}"><span style="flex:1"><b>${esc(b.title)}</b><br><small>${esc(b.author)} · ${esc(b.publisher)} · ${esc(b.isbn)} · ${esc(b.source)}</small></span></label>`).join('')}async function importSelected(){let selected=[...modal.querySelectorAll('.pick:checked')].map(x=>results[+x.value]);let count=0;for(let b of selected){b={...b,id:uid(),owned:!catalog,read:false};let existing=ed().books.find(x=>isbn(b.isbn)&&isbn(x.isbn)===isbn(b.isbn));if(existing&&!catalog)existing.owned=true;else if(!duplicate(b)){ed().books.push(b);count++}}closeM();await changed();msg(count+' livre(s) ajouté(s)')}
function publisherReady(){$('importPub').disabled=!modal.querySelector('.pub:checked')&&!$('manualPub').value.trim()}async function importPublishers(){let names=[...modal.querySelectorAll('.pub:checked')].map(x=>x.value);let manual=$('manualPub')?.value.trim();if(manual&&!names.includes(manual))names.push(manual);if(!names.length)return;let c=publisherMode==='add'?col():{id:uid(),name:$('query').value.trim(),editions:[]};if(publisherMode==='new')data.push(c);for(let name of names){if(c.editions.some(e=>e.name.toLowerCase()===name.toLowerCase()))continue;let e={id:uid(),name,country:results.find(b=>b.publisher===name)?.country||'',books:[]};for(let b of results.filter(b=>b.publisher?.trim()===name)){if(!e.books.some(x=>isbn(b.isbn)?isbn(x.isbn)===isbn(b.isbn):x.title===b.title&&x.author===b.author))e.books.push({...b,id:uid(),owned:false,read:false})}c.editions.push(e)}publisherMode='';closeM();enter(c.id);await save()}let stream,scanTimer;let scanGeneration=0,liveWorker=null;let scanTorchSession=null;
function torchButtonHTML(){
  return '<button type="button" class="scan-torch" aria-label="Allumer la lampe" aria-pressed="false" title="Allumer la lampe" disabled><svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h10v4l-3 4v9h-4v-9L7 7zM7 7h10M12 14v2M5 2 3 1M19 2l2-1M12 1V0"/></svg></button>';
}
function paintScanTorch(session){
  const button=session.button;
  button.disabled=!session.supported||session.pending;
  button.classList.toggle('torch-on',session.on);
  button.setAttribute('aria-pressed',String(session.on));
  const label=!session.supported?'Lampe indisponible sur cet appareil':session.on?'Éteindre la lampe':'Allumer la lampe';
  button.title=label;button.setAttribute('aria-label',label);
}
function releaseScanTorch(){
  const session=scanTorchSession;scanTorchSession=null;if(!session)return;
  // Request the lamp off before releasing the camera, including if activation is still pending.
  if(session.on||session.pending)try{Promise.resolve(session.track.applyConstraints({advanced:[{torch:false}]})).catch(()=>{})}catch{}
  session.on=false;session.supported=false;session.pending=false;session.button.onclick=null;paintScanTorch(session)
}
function configureScanTorch(dialog,media,token){
  const button=dialog.querySelector('.scan-torch'),track=media.getVideoTracks()[0];if(!button||!track)return;
  let supported=false;
  try{const capabilities=track.getCapabilities?.(),torch=capabilities?.torch;supported=typeof track.applyConstraints==='function'&&(torch===true||(Array.isArray(torch)&&torch.includes(true)))}catch{}
  const session={button,dialog,track,token,supported,on:false,pending:false};
  scanTorchSession=session;paintScanTorch(session);
  const active=()=>scanTorchSession===session&&token===scanGeneration&&dialog.open&&track.readyState==='live';
  if(!supported)return;
  button.onclick=async()=>{
    if(!active()||session.pending||!session.supported)return;
    const next=!session.on;session.pending=true;paintScanTorch(session);
    try{
      await track.applyConstraints({advanced:[{torch:next}]});
      if(!active())return;
      const actual=track.getSettings?.()?.torch;if(typeof actual==='boolean'&&actual!==next)throw Error('État de la lampe non confirmé');
      session.on=next;
    }catch{
      if(!active())return;
      const status=dialog.querySelector('#scanStatus');
      if(!next){stopScan();if(status)status.textContent='Lampe désactivée en fermant la caméra. Scanner à nouveau pour continuer.';return}
      if(status)status.textContent='Impossible d’allumer la lampe sur cet appareil.';
    }finally{
      if(active()){session.pending=false;paintScanTorch(session)}
    }
  }
}
function stopScan(){scanGeneration++;releaseScanTorch();if(liveWorker){liveWorker.terminate().catch(()=>{});liveWorker=null}clearInterval(scanTimer);stream?.getTracks().forEach(t=>t.stop());stream=null}function scanDialog(manual=false){
  stopScan();scanSource=manual?'Saisie manuelle':'';
  show('<div class="dialogtop"><h2 id="scanHeading">Scanner un ISBN</h2>'+btn('Fermer','closeM()',true)+'</div><div class="scan-frame" id="scanFrame"><video id="video" autoplay playsinline></video><span class="scan-line"></span>'+torchButtonHTML()+'</div><label for="code">ISBN (modifiable)</label><input id="code" class="isbn-entry" inputmode="text" autocomplete="off" placeholder="ISBN à 10 ou 13 chiffres"><div class="isbn-actions"><button type="button" class="red" onclick="lookupCode()">Rechercher</button><button type="button" onclick="scanDialog()">Scanner à nouveau</button></div><div id="scanRead" class="scan-readout" hidden><strong>✓ ISBN détecté</strong><span id="scanNumber"></span><small id="scanReadSource"></small></div><p id="scanStatus" aria-live="polite">Ouverture de la caméra…</p><progress id="scanSearchProgress" aria-label="Recherche du livre en cours" hidden></progress><div id="scanFailure"></div>');
  $('code').addEventListener('input',()=>{scanSource='Saisie manuelle';$('scanRead').hidden=true});
  $('code').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();lookupCode()}});
  if(manual){$('scanFrame').hidden=true;$('scanStatus').textContent='Corrigez l’ISBN si nécessaire, puis lancez la recherche.'}else startScan()
}
let scanned=null,scanSource='';
async function lookupCode(){
  let code=$('code'),status=$('scanStatus'),failure=$('scanFailure');
  if(!code||!status||!failure||!modal.open||status.dataset.lookupStarted)return;failure.innerHTML='';
  let q=cleanISBN(code.value);stopScan();
  let video=$('video');if(video){video.pause();video.srcObject=null}
  $('scanFrame').hidden=true;
  const progress=$('scanSearchProgress'),read=$('scanRead');
  if(!q){status.textContent='ISBN invalide : vérifiez les chiffres puis relancez la recherche.';read.hidden=true;progress.hidden=true;return}
  status.dataset.lookupStarted='1';code.value=q;code.disabled=true;const searchButton=modal.querySelector('.isbn-actions button');if(searchButton)searchButton.disabled=true;
  $('scanHeading').textContent='Recherche du livre';
  $('scanNumber').textContent=q;$('scanReadSource').textContent=scanSource||'Saisie manuelle';read.hidden=false;
  searchBusy(status,'ISBN lu — vérification dans votre collection…');progress.hidden=false;
  let generation=scanGeneration;
  const active=()=>generation===scanGeneration&&modal.open&&status.isConnected&&$('scanStatus')===status;
  function retry(message,manual=false){
    progress.hidden=true;searchIdle(status);status.textContent=message;delete status.dataset.lookupStarted;code.disabled=false;if(searchButton){searchButton.disabled=false;searchButton.textContent='Relancer la recherche'}
    failure.innerHTML=manual?'<div class="isbn-actions">'+btn('Rechercher par titre','manualFromScan()',true)+'</div>':''
  }
  let existing=(col()?books(col()):data.flatMap(c=>books(c))).find(x=>isbnRecordMatches(x.isbn,q));
  if(existing){
    progress.hidden=true;
    if(existing.owned){retry('Cette édition est déjà possédée.');return}
    if(data.flatMap(books).some(x=>x.owned&&sameTitle(x,existing))&&!confirm('Ce titre est déjà possédé. Ajouter cette autre édition en doublon ?')){retry('Ajout annulé.');return}
    existing.owned=true;if(col())await finishNewBook();else{closeM();await changed()}return
  }
  status.textContent='Recherche du livre en cours…';
  try{
    let r=await searchISBN(q,status,active),found=r.books;scanISBNActivity=r.activity||[];lastScanISBN=q;
    if(!active())return;
    if(!found.length){retry(isbnFailure(r.errors)+' '+isbnActivityText(r.activity),true);return}
    status.textContent='Livre trouvé — recherche de la couverture…';
    await enrichCovers(found,status,active);if(!active())return;
    await searchPhase(status,'Préparation de l’affichage…',active);if(!active())return;
    progress.hidden=true;searchIdle(status);results=found;
    showScanResults()
  }catch(e){if(active())retry('Recherche indisponible : '+e.message,true)}
}
function manualFromScan(){let n=cleanISBN($('code')?.value);manualNew();$('m_isbn').value=n;$('voiceStatus').textContent='Renseignez le titre et éventuellement l’auteur pour rechercher autrement.'}let scanISBNActivity=[],lastScanISBN='';
function scanSearchAgain(){scanDialog(true);$('code').value=lastScanISBN}
function isbnResultRows(found,action,label){return found.map((b,i)=>'<div class="result-line isbn-result">'+coverThumb(b)+'<div><b>'+esc(b.title)+'</b><br>'+esc(b.author||'')+'<br>'+esc([b.publisher,b.year].filter(isbnUseful).join(' · ')||'Informations éditoriales non renseignées')+'<br><small>'+esc([b.isbn,isbnSourceLabel(b)].filter(Boolean).join(' · '))+'</small>'+isbnConflictHTML(b)+'</div>'+btn(label,action+'('+i+')',true)+'</div>').join('')}
function selectScanISBN(i){if(results[i])identifyBook(results[i],showScanResults)}
function showScanResults(){show('<div class="dialogtop"><h2>Résultats ISBN</h2>'+btn('Fermer','closeM()',true)+'</div><p>'+esc(isbnActivityText(scanISBNActivity))+'</p><p class="isbn-merged-summary">'+results.length+(results.length===1?' fiche ISBN unique':' fiches ISBN uniques')+'</p><div class="result-scroll">'+isbnResultRows(results,'selectScanISBN','Choisir')+'</div><div class="isbn-actions">'+btn('Relancer la recherche','scanSearchAgain()',true)+btn('Scanner à nouveau','scanDialog()')+'</div>')}
let identifiedBack=null;function backFromIdentified(){if(identifiedBack)identifiedBack();else addMenu()}function bookMembershipHTML(b){
  let html='';
  if(b.series)html+='<div class="book-membership series-membership"><strong>✓ Série / ensemble identifié</strong><b>'+esc(b.series)+'</b>'+(b.seriesVolume?'<small>Volume : '+esc(b.seriesVolume)+'</small>':'')+'<small>Source : BnF</small></div>';
  if(b.collection)html+='<div class="book-membership editorial-membership"><strong>Collection éditoriale renseignée</strong><b>'+esc(b.collection)+'</b>'+(b.source==='BnF'||b.membershipSource==='BnF'?'<small>Source : BnF</small>':'')+'</div>';
  if(!b.series)html+='<p class="membership-unknown">Série non renseignée dans les données disponibles.</p>';
  return html
}
function identifyBook(b,back){
  if(back)identifiedBack=back;scanned=b;
  const hasEditorial=b.collection&&(b.collectionLinked||publisherKey(b.collection)!==publisherKey(b.publisher));
  show('<h2 style="text-align:center">Livre identifié</h2><div class="result-line">'+coverThumb(b)+'<div><b>'+esc(b.title)+'</b><br>'+esc(b.author)+'<br>'+esc(b.publisher)+'<br><small>'+esc(b.isbn||'')+(isbnSourceLabel(b)?' · '+esc(isbnSourceLabel(b)):'')+'</small>'+isbnConflictHTML(b)+'</div></div>'+bookMembershipHTML(b)+'<div class="add-options">'+btn(col()?'Ajouter à '+col().name:'Ajouter uniquement ce livre','addScanned()',true)+(col()?'':(b.series?btn('Rechercher tous les tomes','scanSeries()',true):'')+(b.author?btn('Tous les livres de cet auteur','scanCatalogue(true)',true):'')+(hasEditorial?btn('Rechercher la collection éditoriale','scanCatalogue(false)',true):'')+btn('Ajouter à une collection existante','chooseExisting()',true))+'<div class="identified-actions">'+btn('Retour','backFromIdentified()')+btn('Fermer','closeM()',true)+'</div></div>')
}
function destinationRow(c,label,action,detail=''){let image=collectionImage(c);return '<button type="button" class="destination-row" onclick="'+action+'">'+(image?'<img class="destination-thumb" src="'+esc(image)+'" alt="" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span class="destination-thumb destination-fallback" hidden>📚</span>':'<span class="destination-thumb destination-fallback">📚</span>')+'<span class="destination-name"><b>'+esc(label)+'</b>'+(detail?'<small>'+esc(detail)+'</small>':'')+'</span><span class="destination-arrow" aria-hidden="true">›</span></button>'}
function chooseExisting(){let rows=data.map((c,i)=>(c.kind==='private'?books(c).length>0:c.editions.length>0)?destinationRow(c,c.name,'chooseDestinationEdition('+i+')'):'').filter(Boolean);show('<div class="dialogtop"><h2>Choisir une collection</h2>'+btn('Fermer','closeM()',true)+'</div><div class="destination-list">'+(rows.join('')||'<p>Aucune collection disponible.</p>')+'</div>'+btn('Retour','identifyBook(scanned)'))}
function chooseDestinationEdition(i){let c=data[i];if(!c)return;if(c.kind==='private'){if(books(c).length)addScanned(i);return}if(!c.editions.length)return;if(c.editions.length===1){addScanned(i,0);return}show('<div class="dialogtop"><h2>'+esc(c.name)+'</h2>'+btn('Fermer','closeM()',true)+'</div><p>Choisir l’éditeur</p><div class="destination-list">'+c.editions.map((e,j)=>destinationRow(c,e.name,'addScanned('+i+','+j+')')).join('')+'</div>'+btn('Retour','chooseExisting()'))}
async function addScanned(i,j){let c=data[i],e=c?.editions[j];const directPrivate=c?.kind==='private'&&j===undefined;if(directPrivate){if(!books(c).length)return;e=c.editions.find(x=>x.books.some(b=>sameEdition(b,scanned)))}if(i===undefined&&col()){c=col();let p=contextPublisher();if(p&&scanned.publisher&&publisherKey(p)!==publisherKey(scanned.publisher)&&!confirm('Ce livre appartient à un autre éditeur. Ajouter dans son édition réelle ?'))return;if(!scanned.publisher&&p)scanned.publisher=p;e=editionFor(c,scanned,true)}if(!e&&!directPrivate){if(scanned.author?.trim()){c=data.find(x=>['author','personal'].includes(x.kind)&&authorKey(x.name)===authorKey(scanned.author));if(!c){c={id:uid(),name:scanned.author,kind:'personal',editions:[]};data.push(c)}e=editionFor(c,scanned,true)}else{c=data.find(x=>x.outside);if(!c){c={id:uid(),name:'Hors collection',outside:true,editions:[{id:uid(),name:'Livres indépendants',books:[]}]};data.push(c)}e=c.editions[0]}}let old=e?.books.find(x=>sameEdition(x,scanned));if(old?.owned){alert('Cette édition est déjà possédée.');return}if(books(c).some(x=>x.owned&&sameTitle(x,scanned))&&!confirm('Ce titre est déjà possédé. Ajouter cette autre édition en doublon ?'))return;if(old)old.owned=true;else{if(directPrivate)e=editionFor(c,scanned,true);e.books.push({...scanned,id:uid(),owned:true,read:false})}expandAuthor(c);normalizePublishers(c);await finishNewBook()}let repeatAddContext=null;function finishNewBookAgain(){closeM();const c=repeatAddContext;repeatAddContext=null;if(c&&c.profile===activeProfile&&data.some(x=>x.id===c.id)){current=c.id;edition='all';publisherFilter=c.publisher;filter='all';render()}addMenu()}async function finishNewBook(){modal.querySelectorAll('button').forEach(b=>b.disabled=true);try{await save()}catch(e){show('<h2>Enregistrement impossible</h2><p>Le livre n’a pas pu être sauvegardé durablement.</p>'+btn('Réessayer','finishNewBook()',true)+' '+btn('Fermer','closeM()',true));return}repeatAddContext=col()?{profile:activeProfile,id:current,publisher:publisherFilter}:null;home();scanned=null;identifiedBack=null;results=[];searchGroups=[];lastBookQuery='';manualDraft=null;show('<h2 style="text-align:center;color:#65d78a">✓ Livre enregistré avec succès</h2><p style="text-align:center">Souhaitez-vous ajouter un autre livre ?</p><div class="identified-actions"><button style="background:#286b43;border-color:#286b43" onclick="finishNewBookAgain()">Oui</button>'+btn('Non','closeM()',true)+'</div>')}function authorKey(s){return norm(s).split(' ').sort().join(' ')}let scanList=[],scanName='',scanAuthor=false;function sameTitle(a,b){return norm(a.title)===norm(b.title)&&norm(a.author)===norm(b.author)}function sameEdition(a,b){return a.isbn&&b.isbn?(coverISBN(a.isbn)&&coverISBN(b.isbn)?coverISBN(a.isbn)===coverISBN(b.isbn):isbn(a.isbn)===isbn(b.isbn)):sameTitle(a,b)&&norm(a.publisher)===norm(b.publisher)&&a.year===b.year}function preferred(g){return g.find(b=>b.coverSource&&b.coverSource!=='Provisoire')||g[0]}function editionFor(c,b,author){let name=publisher(b.publisher);b.publisher=name;let e=c.editions.find(e=>publisherKey(e.name)===publisherKey(name)&&(!e.country||!b.country||e.country===b.country));if(!e){e={id:uid(),name,country:b.country,books:[]};c.editions.push(e)}return e}function addCatalogue(c,list,author,initial){let added=0;expandAuthor(c);normalizePublishers(c);for(let b of list){if(isMoved(c,b))continue;let e=editionFor(c,b,author),old=e.books.find(x=>sameEdition(x,b)),owned=!!initial&&sameEdition(b,initial);if(old){if(owned)old.owned=true}else{let {alternatives,...copy}=b;e.books.push({...copy,id:uid(),owned,read:false});added++}}normalizePublishers(c);return added}function groupAlternatives(list){return list.filter((b,i)=>list.findIndex(x=>sameEdition(x,b))===i)}async function scanCatalogue(author){let initial=scanned,name=author?initial.author:initial.collection;if(!author&&(!name||(!initial.collectionLinked&&publisherKey(name)===publisherKey(initial.publisher)))){alert('Aucune collection éditoriale distincte de l’éditeur.');return}show('<h2>'+esc(author?'Bibliographie':'Collection éditoriale')+'</h2><p>Livre : <b>'+esc(initial.title)+'</b></p><p>'+esc(author?'Auteur : ':'Collection : ')+ '<b>'+esc(name)+'</b></p><p id="scanProgress">Recherche…</p>'+btn('Fermer','closeM()',true));let st=$('scanProgress');searchBusy(st,'Recherche auprès de la BnF…');try{let list=await bnfSearch(name,!author,false,author,(n,total)=>{if(st.isConnected)st.textContent='Références trouvées : '+n+' / '+total});if(!st.isConnected)return;if(!list.some(b=>sameEdition(b,initial)))list.push(initial);st.insertAdjacentHTML('beforebegin','<p>Références retenues : '+list.length+'</p>');await enrichCovers(list,st,()=>st.isConnected&&modal.open);if(!st.isConnected||!modal.open)return;await searchPhase(st,'Préparation et enregistrement du catalogue…',()=>st.isConnected&&modal.open);if(!st.isConnected||!modal.open)return;let c=data.find(x=>norm(x.name)===norm(name)&&(x.kind===(author?'author':'collection')||author&&x.kind==='personal'));if(!c){c={id:uid(),name,kind:author?'author':'collection',editions:[]};data.push(c)}if(author)c.kind='author';addCatalogue(c,list,author,initial);closeM();enter(c.id);await save()}catch(e){st.textContent=e.message}finally{searchIdle(st)}}let seriesPreview=null;
async function scanSeries(){
  const initial=scanned;if(!initial?.series||col())return;
  const series={name:initial.series,id:bnfLinkId(initial.seriesId),author:initial.author||''},profile=activeProfile;
  seriesPreview=null;
  show('<div class="dialogtop"><h2>Recherche des tomes</h2>'+btn('Fermer','closeM()',true)+'</div><p>Série / ensemble : <b>'+esc(series.name)+'</b></p><p id="seriesProgress" role="status">Recherche auprès de la BnF…</p>'+btn('Retour','identifyBook(scanned)'));
  const st=$('seriesProgress'),active=()=>st.isConnected&&modal.open&&activeProfile===profile&&!col();searchBusy(st);
  try{
    let list=await bnfSearch(series.name,false,false,false,(n,total)=>{if(active())st.textContent='Références examinées : '+n+' / '+total},series);
    if(!active())return;
    if(!list.some(b=>sameEdition(b,initial)))list.unshift(initial);
    const others=list.filter(b=>!sameTitle(b,initial));
    if(!others.length){st.textContent='Aucun autre tome confirmé par la BnF. Les données peuvent être incomplètes.';return}
    await enrichCovers(list,st,active);if(!active())return;await searchPhase(st,'Préparation de l’affichage des tomes…',active);if(!active())return;
    seriesPreview={initial,series,list,profile};
    show('<h2>Résultats de la série</h2><p><b>'+esc(series.name)+'</b><br>'+groupBooks(list).length+' titre(s) · '+list.length+' référence(s) confirmées (liste non garantie exhaustive).</p><div class="result-scroll">'+list.map(b=>'<div class="result-line">'+coverThumb(b)+'<div><b>'+esc(b.title)+'</b><br>'+esc(b.author||'')+'<br><small>'+esc(b.seriesVolume?'Volume : '+b.seriesVolume+' · ':'')+esc(b.publisher||'')+'</small></div></div>').join('')+'</div><div class="add-options">'+btn('Importer les tomes','importSeries()',true)+btn('Retour','identifyBook(scanned)')+btn('Fermer','closeM()',true)+'</div>')
  }catch(e){if(active())st.textContent='Recherche indisponible : '+e.message}finally{searchIdle(st)}
}
async function importSeries(){
  const preview=seriesPreview;if(!preview||preview.profile!==activeProfile||col())return;
  seriesPreview=null;
  const {series,initial,list}=preview;
  let c=data.find(x=>x.kind==='series'&&(series.id&&x.seriesId?series.id===x.seriesId:norm(x.seriesName||x.name)===norm(series.name)&&authorKey(x.seriesAuthor)===authorKey(series.author)));
  if(!c){c={id:uid(),name:series.name,kind:'series',seriesName:series.name,seriesId:series.id,seriesAuthor:series.author,editions:[]};data.push(c)}
  addCatalogue(c,list,false,initial);await finishNewBook()
}
async function refreshCatalogue(){let c=col(),author=authorCollection(c)||c.kind==='personal',start=Date.now();if(c.outside){alert('Les livres indépendants ne forment pas un catalogue.');return}expandAuthor(c);normalizePublishers(c);show('<h2>Actualisation du catalogue</h2><p id="refreshStatus">Recherche…</p>'+btn('Fermer','closeM()',true));let st=$('refreshStatus');searchBusy(st,'Recherche auprès de la BnF…');try{const series=c.kind==='series'?{name:c.seriesName||c.name,id:bnfLinkId(c.seriesId),author:c.seriesAuthor||''}:null;let list=await bnfSearch(series?.name||c.name,!author&&!series,false,author,(n,total)=>{if(st.isConnected)st.textContent='BnF — références examinées : '+n+' / '+total},series);if(!st.isConnected||!modal.open)return;if(!list.length)throw Error('Aucun résultat retourné par la recherche. Actualisation non confirmée.');await searchPhase(st,'Comparaison des références avec votre catalogue…',()=>st.isConnected&&modal.open);if(!st.isConnected||!modal.open)return;let existing=books(c).slice(),publishers=new Set(c.editions.map(e=>norm(e.name))),fresh=groupAlternatives(list).filter(b=>!isMoved(c,b)&&!existing.some(x=>sameEdition(x,b)));let titles=[],editions=[],newPublishers=new Map();for(let b of fresh){if(!publishers.has(norm(b.publisher)))newPublishers.set(norm(b.publisher),b.publisher);if(existing.some(x=>sameTitle(x,b))||titles.some(x=>sameTitle(x,b)))editions.push(b);else titles.push(b)}await enrichCovers(fresh,st,()=>st.isConnected&&modal.open);if(!st.isConnected||!modal.open)return;await searchPhase(st,'Enregistrement et préparation du bilan…',()=>st.isConnected&&modal.open);if(!st.isConnected||!modal.open)return;addCatalogue(c,fresh,author,null);if(c.kind==='personal')c.kind='author';await changed();let counts=[['Nouveaux éditeurs',newPublishers.size],['Nouveaux livres',titles.length],['Nouvelles éditions',editions.length]].filter(x=>x[1]);let details=(arr,label)=>arr.map(b=>'<div class="result-line">'+coverThumb(b)+'<div><b>'+label+'</b><br>'+esc(b.title)+'<br><small>'+esc(b.publisher)+' · '+esc(b.year)+'</small></div></div>').join('');show('<h2 style="text-align:center">Actualisation du catalogue</h2><p style="color:#22c55e;text-align:center">'+(fresh.length?'✓ Actualisation terminée':'✓ Votre catalogue est à jour')+'</p><h3>'+esc(c.name)+'</h3>'+counts.map(([t,n])=>'<p>'+t+' : <b style="color:#22c55e">+'+n+'</b></p>').join('')+(fresh.length?'<div class="result-scroll">'+[...newPublishers.values()].map(n=>'<p>Nouvel éditeur : '+esc(n)+'</p>').join('')+details(titles,'Nouveau livre')+details(editions,'Nouvelle édition')+'</div>':'')+'<p>Durée : '+((Date.now()-start)/1000).toFixed(1)+' s</p>'+btn('Fermer','closeM()',true))}catch(e){if(st.isConnected)st.textContent='Actualisation impossible : '+e.message}finally{searchIdle(st)}}function chooseStoredEdition(id){let b=books(col()).find(x=>x.id===id);show('<h2>Choisir une édition</h2><div class="result-scroll">'+b.alternatives.map((x,i)=>'<div class="result-line">'+coverThumb(x)+'<div>'+esc(x.publisher)+'<br>'+esc(x.year)+'<br>'+esc(x.isbn)+'</div>'+btn('Choisir',"applyStoredEdition('"+id+"',"+i+")",true)+'</div>').join('')+'</div>'+btn('Fermer','closeM()',true))}async function applyStoredEdition(id,i){let b=books(col()).find(x=>x.id===id),x=b.alternatives[i];if(b.owned&&!sameEdition(b,x)&&!confirm('Changer l’édition de ce livre possédé ?'))return;let keep={id:b.id,owned:b.owned,read:b.read,loan:b.loan,alternatives:b.alternatives};Object.assign(b,x,keep);closeM();await changed()}async function loadScript(url){return new Promise((ok,no)=>{let s=document.createElement('script');s.src=url;s.onload=ok;s.onerror=no;document.head.append(s)})}function printedISBN(text){for(let m of String(text).matchAll(/\bISBN(?:\s*[-–]?\s*(?:13|10))?\s*[:：]?\s*((?:[0-9X][ \t\-–]*){9,13})/gi)){let n=cleanISBN(m[1]);if(n)return n}return ''}
function detailISBNField(value){
  return field('f_isbn','ISBN',value).replace('class="field"','class="field detail-isbn-field"').replace(/<\/div>$/, '<button type="button" class="red detail-scan-action" title="Scanner un ISBN" aria-label="Scanner un ISBN" onclick="openDetailScanner()"><svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 8v8m3-8v8m4-8v8m3-8v8"/></svg></button></div>');
}
function updateDetailISBNButton(){
  const button=$('detailISBNUpdate'),input=$('f_isbn');if(!button||!input)return;
  button.disabled=!cleanISBN(input.value);
  button.title=button.disabled?'Saisissez ou scannez un ISBN valide':'Actualiser les informations de ce livre par ISBN';
}
let detailScanSession=null;
function closeDetailScanner(){
  const session=detailScanSession;if(!session)return;detailScanSession=null;
  stopScan();modal.removeEventListener('close',session.parentClose);
  if(session.dialog.open)session.dialog.close();session.dialog.remove();
}
function acceptDetailScan(session,n){
  if(detailScanSession!==session||!session.active()||!cleanISBN(n))return;
  session.form.value=cleanISBN(n);
  session.form.dispatchEvent(new Event('input',{bubbles:true}));
  closeDetailScanner();
  openDetailISBN();
}
function openDetailScanner(){
  const form=$('f_isbn');if(!form||!modal.open||detailScanSession||detailISBNSession)return;
  const dialog=document.createElement('dialog');dialog.id='detailScannerDialog';dialog.setAttribute('aria-label','Scanner un ISBN pour actualiser la fiche');
  const session={form,dialog,collection:col(),profile:activeProfile,parentClose:closeDetailScanner};
  detailScanSession=session;
  session.active=()=>detailScanSession===session&&dialog.open&&modal.open&&form.isConnected&&col()===session.collection&&activeProfile===session.profile;
  dialog.innerHTML='<div class="dialogtop"><button type="button" class="red" autofocus onclick="closeDetailScanner()">Retour</button><h2>Scanner un ISBN</h2></div><div class="scan-frame" id="scanFrame"><video id="video" autoplay playsinline></video><span class="scan-line"></span>'+torchButtonHTML()+'</div><p id="scanStatus" role="status" aria-live="polite">Ouverture de la caméra…</p><div class="isbn-actions"><button type="button" onclick="restartDetailScanner()">Scanner à nouveau</button></div>';
  modal.addEventListener('close',session.parentClose,{once:true});
  dialog.addEventListener('cancel',e=>{e.preventDefault();closeDetailScanner()});
  dialog.addEventListener('close',()=>{if(detailScanSession===session)closeDetailScanner()},{once:true});
  document.body.append(dialog);dialog.showModal();restartDetailScanner();
}
function restartDetailScanner(){
  const session=detailScanSession;if(!session?.active())return;
  const status=session.dialog.querySelector('#scanStatus');if(status)status.textContent='Ouverture de la caméra…';
  session.dialog.querySelector('#scanFrame')?.classList.remove('scan-candidate');
  startScan({dialog:session.dialog,onDetected:n=>acceptDetailScan(session,n)});
}
let detailISBNSession=null;
function closeDetailISBN(){
  const session=detailISBNSession;if(!session)return;detailISBNSession=null;
  if(session.reviewResize){window.removeEventListener('resize',session.reviewResize);window.visualViewport?.removeEventListener('resize',session.reviewResize)}
  modal.removeEventListener('close',session.parentClose);
  if(session.dialog.open)session.dialog.close();session.dialog.remove();
}
function openDetailISBN(){
  const form=$('f_isbn');if(!form||!modal.open||detailISBNSession||detailScanSession||!cleanISBN(form.value))return;
  const c=col(),e=ed(),id=modal.querySelector('[data-cover-book]')?.dataset.coverBook,book=e?.books.find(x=>x.id===id);
  if(!book)return;
  const dialog=document.createElement('dialog');dialog.id='detailISBNDialog';dialog.setAttribute('aria-label','Actualiser la fiche par ISBN');
  const session={dialog,form,c,e,book,id,profile:activeProfile,items:[],request:0};
  detailISBNSession=session;session.parentClose=closeDetailISBN;
  session.active=()=>detailISBNSession===session&&dialog.open&&modal.open&&form.isConnected&&col()===c&&activeProfile===session.profile;
  modal.addEventListener('close',session.parentClose,{once:true});
  dialog.addEventListener('cancel',e=>{e.preventDefault();closeDetailISBN()});
  dialog.addEventListener('close',()=>{if(detailISBNSession===session)closeDetailISBN()},{once:true});
  dialog.innerHTML='<div class="dialogtop"><button type="button" class="red" autofocus onclick="closeDetailISBN()">Retour</button><h2>Actualiser par ISBN</h2></div><label for="detailISBNInput">ISBN (modifiable)</label><input class="isbn-entry" id="detailISBNInput" autocomplete="off" value="'+esc(form.value)+'"><div class="isbn-actions">'+btn('Rechercher','runDetailISBN()',true)+'</div><p id="detailISBNStatus" role="status"></p><progress id="detailISBNProgress" hidden aria-label="Recherche en cours"></progress><div id="detailISBNResults" class="result-scroll"></div>';
  document.body.append(dialog);dialog.showModal();
  $('detailISBNInput').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();runDetailISBN()}});
  if(cleanISBN(form.value))runDetailISBN();
}
async function runDetailISBN(){
  const s=detailISBNSession;if(!s?.active())return;
  const input=$('detailISBNInput'),status=$('detailISBNStatus'),progress=$('detailISBNProgress'),target=$('detailISBNResults');
  const request=++s.request,n=cleanISBN(input.value),active=()=>s.active()&&s.request===request;
  s.items=[];target.innerHTML='';progress.hidden=true;
  if(!n){status.textContent='Saisissez un ISBN valide à 10 ou 13 chiffres.';return}
  input.value=n;searchBusy(status,'Recherche ISBN…');progress.hidden=false;const button=s.dialog.querySelector('.isbn-actions button');button.disabled=true;input.disabled=true;
  try{
    const r=await searchISBN(n,status,active,true);if(!active())return;
    if(!r.books.length){status.textContent=isbnFailure(r.errors)+' '+isbnActivityText(r.activity);return}
    status.textContent='Résultats trouvés — recherche des couvertures…';
    const book=r.books[0],coverSession={active,images:new Map()};
    const images=await detailISBNImages(book,coverSession);if(!active())return;
    await searchPhase(status,'Préparation de la comparaison des fiches…',active);if(!active())return;
    s.items=r.books;s.review=buildDetailISBNReview(detailDraftBook(s.book),book,images,r.activity);
    s.reviewResize=()=>{if(s.active())fitDetailISBNReview(s)};
    window.addEventListener('resize',s.reviewResize);window.visualViewport?.addEventListener('resize',s.reviewResize);
    renderDetailISBNReview(s)
  }catch{if(active())status.textContent='Recherche indisponible. Réessayez.'}
  finally{if(active()){searchIdle(status);progress.hidden=true;button.disabled=false;input.disabled=false;button.textContent='Relancer la recherche'}}
}
async function detailISBNImages(b,session){
  const unique=new Map();
  for(let x of [...(b.isbnCoverCandidates||[]),...directCoverCandidates(b).map(v=>({cover:v.cover,source:v.coverSource}))]){
    let url=coverURL(x.cover);if(url&&!unique.has(url))unique.set(url,{cover:url,source:x.source||'Bibliothèque'})
  }
  const candidates=[...unique.values()].slice(0,8);
  const checked=await Promise.all(candidates.map(async x=>({x,result:await checkCoverImage(x.cover,session)})));
  if(session.active()&&!checked.some(({result})=>result.status==='ok'&&!['blank','plain'].includes(result.quality))){
    const extra=[...booksAPICoverCandidates(b),...legacyCoverCandidates(b)];checked.push(...await Promise.all(extra.map(async v=>{let x={cover:v.cover,source:v.coverSource};return {x,result:await checkCoverImage(x.cover,session)}})))
  }
  const fingerprints=new Set();
  return checked.filter(({result})=>{if(result.status!=='ok'||['blank','plain'].includes(result.quality))return false;
    if(result.fingerprint&&fingerprints.has(result.fingerprint))return false;if(result.fingerprint)fingerprints.add(result.fingerprint);return true
  }).map(({x})=>x)
}
function detailISBNCompareKey(key,value){
  if(key==='isbn')return coverISBN(value)||isbn(value);
  if(key==='author')return authorKey(value);
  if(key==='publisher')return publisherKey(value);
  return norm(value)
}
function buildDetailISBNReview(original,b,images,activity){
  const rows=[];
  for(const key of ['title','author','publisher','year','isbn','pages','country']){
    const value=String(original[key]||'').trim(),base=detailISBNCompareKey(key,value),variants=new Map();
    for(const x of [...(b.isbnVariants?.[key]||[]),{value:b[key],source:b.isbnVariants?.[key]?.length?'':isbnSourceLabel(b)}]){
      if(!isbnUseful(x.value))continue;
      let text=String(x.value).trim(),sig=detailISBNCompareKey(key,text);if(!sig)continue;
      if(!variants.has(sig))variants.set(sig,{value:text,sources:[]});
      if(x.source&&!variants.get(sig).sources.includes(x.source))variants.get(sig).sources.push(x.source)
    }
    const choices=[...variants.entries()].filter(([sig])=>sig!==base).map(([,x])=>x);
    if(choices.length)rows.push({key,original:value,originalSources:variants.get(base)?.sources||[],choices,selected:0,alternative:0})
  }
  const origin={cover:original.cover||placeholder(original),source:original.coverSource||'Actuelle',original:true};
  return {original,rows,covers:[origin,...images.filter(x=>coverURL(x.cover)!==coverURL(origin.cover))],coverIndex:0,start:0,end:0,history:[],activity}
}
function detailISBNReviewChanged(r){return r.coverIndex!==0||r.rows.some(x=>x.selected===1)}
function detailISBNReviewRow(r,i){
  const alt=r.choices[r.alternative],source=x=>x?.length?'<small>'+esc(x.join(' + '))+'</small>':'';
  return '<section class="isbn-diff" data-isbn-diff><h3>'+esc(fields[r.key])+'</h3>'+
    '<button type="button" class="isbn-value '+(!r.selected?'is-selected':'')+'" aria-pressed="'+(!r.selected)+'" onclick="selectDetailISBNValue('+i+',0)"><span>Origine</span><strong>'+esc(r.original||'Non renseigné')+'</strong>'+source(r.originalSources)+'</button>'+
    '<button type="button" class="isbn-value isbn-new '+(r.selected?'is-selected':'')+'" aria-pressed="'+!!r.selected+'" onclick="selectDetailISBNValue('+i+',1)"><span>Modification</span><strong>'+esc(alt.value)+'</strong>'+source(alt.sources)+'</button>'+
    (r.choices.length>1?'<select class="isbn-alternatives" aria-label="Autres valeurs pour '+esc(fields[r.key])+'" onchange="selectDetailISBNAlternative('+i+',this.value)">'+r.choices.map((x,j)=>'<option value="'+j+'" '+(r.alternative===j?'selected':'')+'>'+esc(x.value+(x.sources.length?' — '+x.sources.join(' + '):''))+'</option>').join('')+'</select>':'')+'</section>'
}
function renderDetailISBNReview(s){
  if(!s?.active()||!s.review)return;
  const r=s.review,cover=r.covers[r.coverIndex],changed=detailISBNReviewChanged(r);
  s.dialog.classList.add('isbn-review-dialog');
  s.dialog.innerHTML='<div class="dialogtop isbn-review-top"><button type="button" class="red" onclick="closeDetailISBN()">Retour</button><h2>Actualiser par ISBN</h2></div>'+
    '<div class="isbn-review-cover"><div class="isbn-review-cover-nav">'+(r.covers.length>1?'<button type="button" aria-label="Couverture précédente" onclick="stepDetailISBNCover(-1)" '+(r.coverIndex===0?'disabled':'')+'>‹</button>':'')+
    '<img src="'+esc(cover.cover)+'" alt="Couverture sélectionnée">'+(r.covers.length>1?'<button type="button" aria-label="Couverture suivante" onclick="stepDetailISBNCover(1)" '+(r.coverIndex===r.covers.length-1?'disabled':'')+'>›</button>':'')+'</div>'+
    '<div class="isbn-cover-label">'+(cover.original?'Couverture actuelle':esc(cover.source)+' · Nouvelle couverture')+(r.covers.length>1?' · '+(r.coverIndex+1)+' / '+r.covers.length:' · Aucune autre trouvée')+'</div></div>'+
    '<div class="isbn-review-choices" id="detailISBNChoices">'+(r.rows.length?r.rows.slice(r.start).map((x,i)=>detailISBNReviewRow(x,r.start+i)).join(''):'<p>Aucune différence dans les informations trouvées.</p>')+'</div>'+
    '<div class="isbn-review-pages" id="detailISBNPages"><button type="button" id="detailISBNPrev" onclick="stepDetailISBNPage(-1)" aria-label="Différences précédentes">‹</button><small id="detailISBNPageLabel"></small><button type="button" id="detailISBNNext" onclick="stepDetailISBNPage(1)" aria-label="Différences suivantes">›</button></div>'+
    '<p class="isbn-review-note" id="detailISBNReviewNote" role="status">'+esc(r.activity.filter(x=>x.state==='Indisponible').map(x=>x.name+' indisponible').join(' · '))+'</p>'+
    '<button type="button" class="red isbn-review-apply" id="detailISBNApply" onclick="applyDetailISBNReview()">'+(changed?'Valider les modifications':'Conserver la fiche')+'</button>';
  fitDetailISBNReview(s)
}
function fitDetailISBNReview(s){
  const r=s.review,list=$('detailISBNChoices'),pages=$('detailISBNPages');if(!list||!pages)return;
  const rows=[...list.querySelectorAll('[data-isbn-diff]')];
  pages.hidden=false;for(const row of rows)row.hidden=false;
  let count=rows.length;
  while(count>1&&list.scrollHeight>list.clientHeight+1)rows[--count].hidden=true;
  r.end=r.start+count;
  pages.hidden=r.start===0&&r.end>=r.rows.length;
  $('detailISBNPrev').disabled=r.start===0;$('detailISBNNext').disabled=r.end>=r.rows.length;
  $('detailISBNPageLabel').textContent=r.rows.length?(r.start+1)+'–'+r.end+' / '+r.rows.length+' différences':'';
}
function stepDetailISBNPage(delta){
  const s=detailISBNSession,r=s?.review;if(!s?.active()||!r)return;
  if(delta>0&&r.end<r.rows.length){r.history.push(r.start);r.start=r.end}
  else if(delta<0&&r.history.length)r.start=r.history.pop();else return;
  renderDetailISBNReview(s)
}
function stepDetailISBNCover(delta){
  const s=detailISBNSession,r=s?.review;if(!s?.active()||!r)return;
  const next=r.coverIndex+delta;if(next<0||next>=r.covers.length)return;
  r.coverIndex=next;renderDetailISBNReview(s)
}
function selectDetailISBNValue(i,n){
  const s=detailISBNSession,row=s?.review?.rows[i];if(!s?.active()||!row)return;
  row.selected=n===1?1:0;renderDetailISBNReview(s)
}
function selectDetailISBNAlternative(i,n){
  const s=detailISBNSession,row=s?.review?.rows[i];if(!s?.active()||!row||!row.choices[Number(n)])return;
  row.alternative=Number(n);row.selected=1;renderDetailISBNReview(s)
}
function applyDetailISBNReview(){
  const s=detailISBNSession,r=s?.review;if(!s?.active()||!r)return;
  if(!detailISBNReviewChanged(r)){closeDetailISBN();return}
  const picked=Object.fromEntries(r.rows.filter(x=>x.selected===1).map(x=>[x.key,x.choices[x.alternative].value]));
  const n=picked.isbn??r.original.isbn;
  if(s.e.books.some(x=>x.id!==s.id&&isbnRecordMatches(x.isbn,n))){$('detailISBNReviewNote').textContent='Cette édition existe déjà. Aucune modification effectuée.';return}
  const hadDraft=detailDraftCoverMatches(r.original,s.book.cover);
  for(const [key,value] of Object.entries(picked))$('f_'+key).value=value;
  const cover=r.covers[r.coverIndex];
  if(!cover.original||hadDraft){
    isbnDraftCover={form:s.form,identity:detailCoverIdentity(detailDraftBook(s.book)),cover:cover.cover,coverSource:cover.source,original:s.book.cover};
  }else if(isbnDraftCover?.form===s.form){isbnDraftCover=null}
  refreshDetailPreview(s.book);updateDetailISBNButton();const notice=$('detailISBNNotice');if(notice)notice.textContent='Modifications sélectionnées. Appuyez sur Enregistrer pour valider.';
  closeDetailISBN()
}
async function startScan({dialog=modal,onDetected=null}={}){stopScan();let token=scanGeneration,v=dialog.querySelector('#video'),status=dialog.querySelector('#scanStatus'),candidate='',candidateAt=0,ocrBusy=false,detectBusy=false,reader=null,detector=null;if(!v||!status)return;let active=()=>token===scanGeneration&&v.isConnected&&dialog.open&&modal.open;let finish=(n,source)=>{if(!active()||!n)return;if(onDetected){onDetected(n,source);return}const code=dialog.querySelector('#code');if(code&&!code.value.trim()){scanSource=source;code.value=n;lookupCode()}};try{let media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}});if(!active()){media.getTracks().forEach(t=>t.stop());return}stream=media;v.hidden=false;v.srcObject=media;configureScanTorch(dialog,media,token);await v.play();if(!active())return;status.textContent='Lecture du code-barres… Présente le dos du livre.';if(window.BarcodeDetector){try{detector=new BarcodeDetector({formats:['ean_13']})}catch{}}if(!detector){try{if(!window.ZXing)await loadScript('https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js');reader=new ZXing.BrowserMultiFormatReader()}catch{}}if(!active())return;let canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');let frame=()=>{canvas.width=Math.min(1280,v.videoWidth);canvas.height=Math.round(v.videoHeight*canvas.width/v.videoWidth);let w=v.videoWidth,h=Math.min(v.videoHeight,w/2.5);canvas.height=Math.round(h*canvas.width/w);ctx.drawImage(v,0,(v.videoHeight-h)/2,w,h,0,0,canvas.width,canvas.height);return canvas};let lastOCR=0;async function recognize(){ocrBusy=true;try{if(!window.Tesseract)await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');if(!active())return;if(!liveWorker){let w=await Tesseract.createWorker('eng');if(!active()){await w.terminate();return}liveWorker=w}let result=await liveWorker.recognize(frame());if(active()){let n=printedISBN(result.data.text);if(n)finish(n,'Texte ISBN imprimé')}}catch{}finally{ocrBusy=false}}scanTimer=setInterval(async()=>{if(!active()||!v.videoWidth)return;if(!ocrBusy&&Date.now()-lastOCR>1800){lastOCR=Date.now();recognize()}if(!detectBusy){detectBusy=true;try{let values=detector?(await detector.detect(frame())).map(x=>x.rawValue):reader?[reader.decodeFromCanvas(frame()).getText()]:[];for(let value of values){let n=cleanISBN(value);if(n&&n.length===13&&candidate!==n){candidate=n;candidateAt=Date.now();if(active()){status.textContent='Code-barres détecté — vérification de l’ISBN…';dialog.querySelector('#scanFrame')?.classList.add('scan-candidate')}}}}catch{}finally{detectBusy=false}}if(candidate&&Date.now()-candidateAt>4500)finish(candidate,'Code-barres')},350)}catch(e){if(active()){stopScan();status.textContent='Scanner indisponible : '+e.message}}}
async function ocr(input){if(!input.files[0])return;let status=$('scanStatus');try{status.textContent='Chargement OCR…';if(!window.Tesseract)await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');let r=await Tesseract.recognize(input.files[0],'fra+eng',{logger:m=>{status.textContent=m.status+' '+Math.round((m.progress||0)*100)+' %'}});let text=r.data.text.trim();let match=printedISBN(text)||cleanISBN(text.match(/(?:97[89][\s-]*)(?:\d[\s-]*){10}/)?.[0]);if(match){$('code').value=match;lookupCode()}else if(text)searchDialog(false,text.replace(/\s+/g,' '));else status.textContent='Aucun texte reconnu'}catch(e){status.textContent='OCR indisponible : '+e.message}}modal.addEventListener('close',stopScan);window.addEventListener('pagehide',stopScan);
function download(name,content,type){let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}function stamp(){let d=new Date();return d.toLocaleDateString('fr-FR').replaceAll('/','-')+'_'+d.toTimeString().slice(0,5).replace(':','h')}function backupData(){syncProfile();return JSON.stringify({type:'sauvegarde_complete',version:2,profiles,activeProfile})}const backupFolderName='Livrotheque sauvegarde';let backupFolder=null,backupFolderBusy=false;
function backupFolderDB(){return new Promise((ok,no)=>{let r=indexedDB.open('livrotheque-backup-folder',1);r.onupgradeneeded=()=>r.result.createObjectStore('settings');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
async function backupFolderStore(value){let d=await backupFolderDB();try{return await new Promise((ok,no)=>{let t=d.transaction('settings',value===undefined?'readonly':'readwrite'),o=t.objectStore('settings'),r=value===undefined?o.get('folder'):o.put(value,'folder');t.oncomplete=()=>ok(r.result);t.onerror=()=>no(t.error);t.onabort=()=>no(t.error)})}finally{d.close()}}
let backupFolderReady=backupFolderStore().then(v=>{backupFolder=v||null}).catch(()=>{});
function backupFolderLabel(){return backupFolder?.label||'Non configuré — téléchargement classique en secours'}
async function chooseBackupFolder(){let p=await window.showDirectoryPicker({mode:'readwrite'});let h=p.name===backupFolderName?p:await p.getDirectoryHandle(backupFolderName,{create:true});let v={handle:h,label:p.name===backupFolderName?h.name:p.name+'/'+h.name};backupFolder=v;try{await backupFolderStore(v)}catch(e){msg('Dossier utilisable, mais mémorisation impossible : '+e.message)}return v}
async function changeBackupFolder(){if(!window.showDirectoryPicker){alert('Sélection de dossier indisponible sur ce navigateur.');return}try{await chooseBackupFolder();settings()}catch(e){if(e.name!=='AbortError')alert('Dossier inaccessible : '+e.message)}}
async function availableBackupName(handle,name){const dot=name.lastIndexOf('.'),stem=name.slice(0,dot),ext=name.slice(dot);let candidate=name;for(let i=2;;i++){try{await handle.getFileHandle(candidate)}catch(e){if(e.name==='NotFoundError')return candidate;if(e.name!=='TypeMismatchError')throw e}candidate=stem+'_'+i+ext;}}
async function backup(){if(backupFolderBusy)return;backupFolderBusy=true;let now=new Date(),pad=n=>String(n).padStart(2,'0'),name='Livrotheque_Sauvegarde_'+pad(now.getDate())+'-'+pad(now.getMonth()+1)+'-'+now.getFullYear()+'_'+pad(now.getHours())+'h'+pad(now.getMinutes())+'m'+pad(now.getSeconds())+'s.json',content=backupData(),type='application/json';try{if(!window.showDirectoryPicker){download(name,content,type);msg('Sauvegarde téléchargée : '+name,15000);return}let v=backupFolder;if(!v){v=await chooseBackupFolder()}let h=v.handle;if(await h.queryPermission({mode:'readwrite'})!=='granted'&&await h.requestPermission({mode:'readwrite'})!=='granted')throw Error('Autorisation refusée');name=await availableBackupName(h,name);let f=await h.getFileHandle(name,{create:true}),w=await f.createWritable();try{await w.write(new Blob([content],{type}));await w.close()}catch(e){try{await w.abort()}catch{}throw e}msg('Sauvegarde enregistrée : '+v.label+'/'+name,15000)}catch(e){if(confirm('Sauvegarde dans le dossier impossible ou annulée. Télécharger le fichier normalement ?')){download(name,content,type);msg('Sauvegarde téléchargée : '+name,15000)}}finally{backupFolderBusy=false}}
let pendingBackup=null;async function importBackup(input){pendingBackup=null;pendingShare=null;try{if(!input.files[0])return;let raw=JSON.parse(await input.files[0].text());if(raw?.type==='collection_partagee'||raw?.type==='livre_partage'){previewShared(raw);return}if(!raw||typeof raw!=='object'||(raw.type!==undefined&&raw.type!=='sauvegarde_complete'))throw Error('Type de fichier inconnu');let valid=d=>Array.isArray(d)&&d.every(c=>typeof c.name==='string'&&Array.isArray(c.editions)&&c.editions.every(e=>Array.isArray(e.books)));let ps=raw.profiles||[{id:uid(),name:'Utilisateur 1',language:'fre',data:raw.data}];if(!Array.isArray(ps)||!ps.length||!ps.every(p=>typeof p.name==='string'&&valid(p.data)))throw Error('Format invalide');pendingBackup={ps,active:raw.activeProfile};show('<h2>Importer une sauvegarde</h2><p>'+ps.length+' utilisateur(s)</p><div class="add-options">'+btn('Restaurer (remplacer tout)','restoreAll()',true)+btn('Fusionner sans écraser','mergeAll()',true)+btn('Fermer','closeM()',true)+'</div>')}catch(e){msg('Import impossible : '+e.message,15000);alert('Import impossible : '+e.message)}finally{input.value=''}}async function restoreAll(){if(!pendingBackup||!confirm('Remplacer tous les utilisateurs et leurs collections ?'))return;profiles=pendingBackup.ps.map(p=>({...p,id:p.id||uid()}));activateProfile(profiles.find(p=>p.id===pendingBackup.active)?.id||profiles[0].id);pendingBackup=null;closeM();await changed()}async function mergeAll(){if(!pendingBackup)return;syncProfile();for(let p of pendingBackup.ps){let dest=profiles.find(x=>x.id===p.id)||profiles.find(x=>norm(x.name)===norm(p.name));if(!dest){profiles.push({...p,id:uid()});continue}for(let c of p.data){let dc=dest.data.find(x=>norm(x.name)===norm(c.name));if(!dc){dest.data.push({...c,id:uid()});continue}for(let e of c.editions){let de=dc.editions.find(x=>norm(x.name)===norm(e.name));if(!de){dc.editions.push({...e,id:uid()});continue}for(let b of e.books){let old=de.books.find(x=>sameEdition(x,b));if(!old)de.books.push({...b,id:uid()});else{old.owned=old.owned||b.owned;old.read=old.read||b.read;if(!old.alternatives&&b.alternatives)old.alternatives=b.alternatives}}}}}pendingBackup=null;closeM();await changed();msg('Fusion terminée')}async function shareBackup(){const content=backupData(),base='Livrotheque_Sauvegarde_'+stamp(),f=new File([content],base+'.txt',{type:'text/plain'}),data={files:[f]};try{closeM();if(navigator.share&&(!navigator.canShare||navigator.canShare(data))){try{await navigator.share(data);return}catch(e){if(e.name==='AbortError')return}}if(confirm('Le partage direct de fichiers est indisponible. Télécharger la sauvegarde à la place ?')){download(base+'.json',content,'application/json');msg('Sauvegarde téléchargée : '+base+'.json',15000)}}catch(e){msg('Partage impossible : '+e.message,15000)}}async function eraseAll(){if(!confirm('Effacer les bibliothèques de tous les utilisateurs ? Les profils seront conservés.'))return;for(let p of profiles)p.data=[];activateProfile(activeProfile);closeM();await changed()}function exportCSV(){let rows=[['Collection','Édition',...Object.values(fields),'Possédé','Lu']];for(let c of data)for(let e of c.editions)for(let b of e.books)rows.push([c.name,e.name,...Object.keys(fields).map(k=>b[k]),b.owned?'Oui':'Non',b.read?'Oui':'Non']);download('livrotheque_'+stamp()+'.csv','\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(';')).join('\r\n'),'text/csv')}function backupMenu(){show('<div class="dialogtop"><h2>Gestion de ma collection</h2>'+btn('Fermer','closeM()',true)+'</div><div class="add-options">'+[['↓','Sauvegarder ma collection','Enregistrer la sauvegarde JSON','closeM();backup()'],['↑','Importer','Sauvegarde complète, collection ou livre (JSON ou TXT)',"closeM();$('restore').click()"],['✉','Envoyer ma sauvegarde','Partager la sauvegarde complète','shareBackup()'],['↗','Partager la Livrothèque','Envoyer le lien de l’application','shareApp()'],['⌫','Effacer ma collection','','eraseAll()']].map(([icon,t,d,fn],i)=>(i===4?'<hr>':'')+btn('<span class="backup-symbol">'+icon+'</span><span><b>'+t+'</b><br><small>'+d+'</small></span>',fn,i===2)).join('')+'</div>')}function quitApp(){window.close();setTimeout(()=>msg('Fermez cette fenêtre si le navigateur ne permet pas la fermeture automatique.'),250)}async function shareApp(){let url='https://franckmillet.github.io/livrotheque/';try{if(navigator.share)await navigator.share({title:'Livrothèque',url});else{await navigator.clipboard.writeText(url);msg('Lien copié')}}catch(e){if(e.name!=='AbortError')msg(url)}}function about(){show(`<div style="text-align:center"><img src="icon512.png" alt="Logo Livrothèque" style="width:128px;height:128px;object-fit:contain;border-radius:50%"><h2>Livro<em>thèque</em></h2><p>Version 4.45</p><p>Franck Millet</p><div class="row" style="justify-content:center">${btn('Fermer','closeM()',true)}</div></div>`)}if('serviceWorker'in navigator){window.addEventListener('load',async()=>{let notice=$('updateNotice'),apply=$('updateApply'),later=$('updateLater'),status=$('updateStatus'),badge=$('updateBadge'),registration,dismissed=false,applying=false,reloading=false;let reload=()=>{if(!reloading){reloading=true;location.reload()}},showUpdate=()=>{let pending=!!(registration?.waiting&&navigator.serviceWorker.controller);badge.hidden=!pending;notice.hidden=!pending||dismissed};navigator.serviceWorker.addEventListener('controllerchange',reload);later.onclick=()=>{dismissed=true;showUpdate()};badge.onclick=()=>{dismissed=false;showUpdate()};apply.onclick=()=>{let worker=registration?.waiting;if(!worker){reload();return}applying=true;apply.disabled=later.disabled=true;status.textContent='Installation en cours…';worker.postMessage('SKIP');setTimeout(()=>{if(applying&&!reloading){applying=false;apply.disabled=later.disabled=false;status.textContent='Installation non confirmée. Réessaie ou relance Livrothèque.';showUpdate()}},12000)};try{registration=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});let watch=w=>w?.addEventListener('statechange',()=>{if(w.state==='installed'){dismissed=false;showUpdate();setTimeout(showUpdate,200)}});registration.addEventListener('updatefound',()=>watch(registration.installing));watch(registration.installing);let check=(remind=false)=>{if(remind&&!applying)dismissed=false;showUpdate();registration.update().then(showUpdate).catch(()=>{})};check(true);window.addEventListener('pageshow',()=>check(true));document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check(true)});setInterval(()=>{if(document.visibilityState==='visible')check()},60000)}catch(e){console.warn(e)}})} (async()=>{try{db=await openDB();let stored=await new Promise((ok,no)=>{let r=db.transaction('state').objectStore('state').get('data');r.onsuccess=()=>ok(r.result||[]);r.onerror=no});profiles=Array.isArray(stored)?(stored.length?[{id:uid(),name:'Utilisateur 1',language:bookLang,data:stored}]:[]):(stored.profiles||[]);if(profiles.length===1&&profiles[0].name==='Utilisateur 1'&&!profiles[0].data.length)profiles=[];if(profiles.length)activateProfile(profiles.find(p=>p.id===stored.activeProfile)?.id||profiles[0].id);for(let p of profiles)for(let c of p.data){expandAuthor(c);normalizePublishers(c)}await save()}catch(e){msg('Stockage indisponible : '+e.message);return}try{render()}catch(e){msg('Erreur d’affichage : '+e.message)}})();

function contextAuthor(){let c=col();return c&&(authorCollection(c)||c.kind==='personal')?c.name:''}function contextPublisher(){return col()?.editions.find(e=>e.id===publisherFilter)?.name||''}function renderHeader(){let el=$('headerUser');if(!el)return;let ready=profiles.length>0,owned=data.flatMap(books).filter(b=>b.owned).length;for(let [node,hidden] of [[document.querySelector('.header-users'),!ready],[document.querySelector('.header-add'),!ready||!data.flatMap(books).length],[document.querySelector('.header-summary'),!ready],[$('readingButton'),!owned]])if(node)node.hidden=hidden;el.innerHTML=profiles.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===activeProfile?'selected':'')+'>'+esc(p.name)+'</option>').join('');if($('headerStats'))$('headerStats').textContent=data.length+' collection(s) · '+data.flatMap(books).filter(b=>b.owned).length+' livres possédés'}async function headerSwitch(id){closeM();syncProfile();activateProfile(id);publisherFilter='all';filter='all';await changed()}let lastReading=null;function randomReading(){let pool=data.flatMap(books).filter(b=>b.owned&&!b.read);let unique=[];for(let b of pool)if(!unique.some(x=>sameTitle(x,b)))unique.push(b);let options=unique.filter(b=>!lastReading||!sameTitle(b,lastReading));if(!options.length)options=unique;if(!options.length){show('<h2 style="text-align:center">Qu’est-ce qu’on va lire ?</h2><p>Aucun livre possédé et non lu.</p>'+btn('Fermer','closeM()',true));return}let b=options[Math.floor(Math.random()*options.length)];lastReading=b;show('<h2 style="text-align:center">Qu’est-ce qu’on va lire ?</h2><div class="reading-choice">'+coverThumb(b)+'<h3>'+esc(b.title)+'</h3><p>'+esc(b.author)+'</p></div><div class="add-options">'+btn('Un autre livre','randomReading()',true)+btn('Fermer','closeM()',true)+'</div>')}

function firstUser(){show('<h2>Créer un utilisateur</h2>'+field('firstName','Nom')+btn('Créer','createFirstUser()',true)+' '+btn('Fermer','closeM()',true))}async function createFirstUser(){let n=$('firstName').value.trim();if(!n||profiles.length)return;let p={id:uid(),name:n,data:[],language:'fre'};profiles.push(p);activateProfile(p.id);closeM();await changed()}

function isMoved(c,b){return data.some(x=>x.id!==c.id&&books(x).some(v=>v.privateOrigins?.includes(c.id)&&sameEdition(v,b)))}
function newPrivate(){show('<h2>Collection privée</h2>'+field('privateName','Nom de la collection')+btn('Créer','createPrivate()',true)+' '+btn('Fermer','closeM()',true))}
async function createPrivate(){let name=$('privateName').value.trim();if(!name)return;let c={id:uid(),name,kind:'private',editions:[]};data.push(c);try{await save()}catch(e){data.pop();return}closeM();enter(c.id)}
let privateRows=[];
function isSingleBookDestination(c){return !!c&&norm(c.name)==='livre seul'}
function eligibleTransferRows(dest){
  if(!dest)return [];
  return data.filter(c=>c!==dest&&(!isSingleBookDestination(dest)||books(c).length===1))
    .flatMap(c=>c.editions.flatMap(e=>e.books.filter(b=>b.owned||b.read).map(b=>({c,e,b}))));
}
function privatePicker(){
  const dest=col();if(!dest)return;
  privateRows=eligibleTransferRows(dest);
  const empty=isSingleBookDestination(dest)?'Aucun livre possédé ou lu dans une collection contenant un seul livre.':'Aucun livre possédé ou lu dans les autres collections.';
  show('<h2>Ajouter un livre existant</h2><p>Destination : '+esc(dest.name)+'</p><button type="button" autofocus style="position:absolute;opacity:0;width:1px;height:1px;padding:0;pointer-events:none" tabindex="-1" aria-label="Liste des livres"></button>'+field('privateQ','Titre ou auteur')+'<div class="result-scroll" id="privateList">'+privateRows.map(({c,b},i)=>'<label class="result-line" data-search="'+esc([b.title,b.author,c.name].join(' ').toLowerCase())+'"><input type="checkbox" class="private-choice" value="'+i+'">'+coverThumb(b)+'<div><b>'+esc(b.title)+'</b><br>'+esc(b.author)+'<br><small>'+esc(c.name)+'</small></div></label>').join('')+(privateRows.length?'':'<p>'+esc(empty)+'</p>')+'</div><div class="private-picker-actions"><button type="button" class="red" id="privateMoveButton" onclick="privateMove()" disabled>Déplacer</button>'+btn('Retour','collectionAddMenu()')+btn('Fermer','closeM()',true)+'</div>');
  modal.querySelector('[autofocus]')?.focus({preventScroll:true});$('privateQ').blur();
  $('privateQ').oninput=()=>{let q=$('privateQ').value.toLowerCase();modal.querySelectorAll('[data-search]').forEach(x=>x.style.display=x.dataset.search.includes(q)?'':'none')};
  $('privateList').addEventListener('change',()=>{$('privateMoveButton').disabled=!modal.querySelector('.private-choice:checked')});
}
let transferBusy=false;
async function transferPrivate(rows,dest,{mergeReference=false,removeEmptySources=false}={}){
  if(transferBusy||!rows.length||!dest)return;
  // Validate all selected books before changing any collection.
  const references=new Map();
  if(mergeReference){
    for(let i=0;i<rows.length;i++){
      const {c,e,b}=rows[i];
      if(c===dest||!e.books.includes(b)||(!b.owned&&!b.read))return;
      if(rows.slice(0,i).some(row=>sameEdition(row.b,b))){
        alert('Plusieurs livres sélectionnés correspondent à la même édition. Choisissez un seul exemplaire.');return;
      }
      const matches=dest.editions.flatMap(ed=>ed.books.filter(x=>sameEdition(x,b)).map(x=>({ed,x})));
      if(matches.length>1||matches.some(({x})=>x.owned||x.read)){
        alert('Cette édition est déjà présente dans cette collection : '+b.title+'. Aucun transfert effectué.');return;
      }
      references.set(b,matches[0]||null);
    }
  }
  let backup=JSON.stringify(data);transferBusy=true;
  modal.querySelectorAll('button').forEach(x=>x.disabled=true);
  try{
    for(let {c,e,b} of rows){
      if(c===dest||!e.books.includes(b)||(dest.kind==='private'&&!b.owned&&!b.read))continue;
      const reference=references.get(b)||null;
      e.books=e.books.filter(x=>x!==b);
      b.privateOrigins=[...new Set([...(b.privateOrigins||[]),...(reference?.x.privateOrigins||[]),c.id])].filter(x=>x!==dest.id);
      let name=b.publisher||e.name||'Non renseigné';
      let target=reference?.ed||dest.editions.find(x=>x.name===name);
      if(!target){target={id:uid(),name,country:e.country,books:[]};dest.editions.push(target)}
      if(reference){
        const index=target.books.indexOf(reference.x);
        target.books[index]={...reference.x,...b};
      }else target.books.push(b);
      sessionImages.delete(c.id);
    }
    sessionImages.delete(dest.id);
    if(removeEmptySources){const sources=new Set(rows.map(r=>r.c));data=data.filter(c=>!sources.has(c)||books(c).length>0)}
    cleanEmptyCollections();await save();
  }catch(e){data=JSON.parse(backup);syncProfile();sessionImages.clear();alert('Transfert non enregistré');closeM();render();return}
  finally{transferBusy=false}
  closeM();render();
  if(mergeReference)msg((rows.length===1?'Livre transféré':rows.length+' livres transférés')+' vers '+dest.name);
}
function privateMove(){
  if(transferBusy||$('privateConfirmDialog'))return;
  const dest=col(),profile=activeProfile,rows=[...modal.querySelectorAll('.private-choice:checked')].map(x=>privateRows[Number(x.value)]).filter(Boolean);
  if(!dest||!rows.length)return;
  const dialog=document.createElement('dialog');dialog.id='privateConfirmDialog';
  dialog.setAttribute('aria-labelledby','privateConfirmTitle');
  dialog.innerHTML='<section class="transfer-confirm"><h2 id="privateConfirmTitle">Confirmer le transfert</h2><p>'+rows.length+(rows.length===1?' livre sélectionné':' livres sélectionnés')+'</p><div class="transfer-route"><span>Collection de destination</span><span class="transfer-arrow" aria-hidden="true">↓</span><strong>'+esc(dest.name)+'</strong></div><div class="transfer-confirm-actions"><button type="button" id="privateConfirmCancel" autofocus>Annuler</button><button type="button" class="red" id="privateConfirmApply">Déplacer</button></div></section>';
  let dismissed=false;
  function dismiss(){
    if(dismissed)return;dismissed=true;
    modal.removeEventListener('close',dismiss);
    if(dialog.open)dialog.close();dialog.remove();
    if(modal.open)$('privateMoveButton')?.focus({preventScroll:true})
  }
  modal.addEventListener('close',dismiss,{once:true});
  dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss()});
  dialog.addEventListener('close',dismiss,{once:true});
  document.body.append(dialog);dialog.showModal();
  $('privateConfirmCancel').onclick=dismiss;
  $('privateConfirmApply').onclick=()=>{
    if(transferBusy)return;
    const valid=modal.open&&col()===dest&&activeProfile===profile&&rows.every(({c,e,b})=>data.includes(c)&&c!==dest&&c.editions.includes(e)&&e.books.includes(b)&&(b.owned||b.read)&&(!isSingleBookDestination(dest)||books(c).length===1));
    dismiss();
    if(!valid){if(modal.open&&col()===dest)privatePicker();return}
    transferPrivate(rows,dest,{mergeReference:true,removeEmptySources:isSingleBookDestination(dest)})
  };
}
function transferFromDetails(id){
  const b=col()&&books(col()).find(x=>x.id===id);
  if(!b||(!b.owned&&!b.read))return;
  const edited=Object.keys(fields).some(k=>String(b[k]??'').trim()!==$('f_'+k).value.trim())||!!b.owned!==$('owned').checked||!!b.read!==$('read').checked;
  if(edited){alert('Enregistrez d’abord les modifications de la fiche avant de transférer ce livre.');return}
  privateOut(id);
}
function privateOut(id){
  let c=col(),e=c?.editions.find(x=>x.books.some(b=>b.id===id)),b=e?.books.find(x=>x.id===id);
  if(!b||(!b.owned&&!b.read))return;
  privateRows=[{c,e,b}];
  let destinations=data.map((x,i)=>({x,i})).filter(({x})=>x!==c);
  show('<div class="dialogtop">'+btn('Retour','returnToTransferBook()')+'<h2 style="flex:1;margin:0">Transférer le livre</h2>'+btn('Fermer','closeM()',true)+'</div><div class="result-line" style="margin:12px 0">'+coverThumb(b)+'<div><b>'+esc(b.title)+'</b><br>'+esc(b.author||'')+'</div></div><label>Collection actuelle</label><div style="border:1px solid #666;border-radius:8px;padding:12px;margin:6px 0">'+esc(c.name)+'</div><label>Collection de destination</label><div class="destination-list">'+(destinations.map(({x,i})=>destinationRow(x,x.name,'privateOutConfirm('+i+')',x.kind==='private'?'Collection privée':'')).join('')||'<p>Aucune autre collection disponible.</p>')+'</div>');
}
function returnToTransferBook(){let row=privateRows[0];if(row&&col()===row.c)bookForm(row.b.id);else closeM()}
function privateOutConfirm(i){
  if(transferBusy)return;
  let dest=data[i],row=privateRows[0];
  if(!dest||!row||dest===row.c)return;
  const {c,b}=row;
  show('<section class="transfer-confirm" aria-labelledby="transferConfirmTitle"><h2 id="transferConfirmTitle">Transférer le livre</h2><p>Veux-tu transférer le livre</p><h3>'+esc(b.title)+'</h3><div class="transfer-route"><span>Collection actuelle</span><strong>'+esc(c.name)+'</strong><span class="transfer-arrow" aria-hidden="true">↓</span><span>Collection de destination</span><strong>'+esc(dest.name)+'</strong></div><div class="transfer-confirm-actions">'+btn('Annuler','cancelPrivateOutConfirm()')+btn('Confirmer','applyPrivateOutConfirm('+i+')',true)+'</div></section>');
  modal.querySelector('.transfer-confirm-actions button')?.focus({preventScroll:true});
}
function cancelPrivateOutConfirm(){
  const row=privateRows[0];
  if(row&&col()===row.c)privateOut(row.b.id);else closeM();
}
function applyPrivateOutConfirm(i){
  if(transferBusy)return;
  const row=privateRows[0],dest=data[i];
  if(!row||!dest||dest===row.c||col()!==row.c)return;
  privateOut(row.b.id);
  transferPrivate([row],dest,{mergeReference:true});
}

function cleanEmptyCollections(){let before=data.length;data=data.filter(c=>c.kind==='private'||books(c).length>0);return data.length!==before}

function needsCover(b){return b.coverSource!=='Personnalisée'&&(!b.cover||b.coverSource==='Provisoire')}

let missingCoverSession=null;
function missingCoverDialog(){
  let c=col();if(!c)return;
  let n=books(c).filter(needsCover).length;
  show('<h2>Couvertures manquantes</h2><p>'+n+' couverture(s) à rechercher dans cette collection.</p><div class="row">'+btn('Rechercher','findMissingCovers()',true)+' '+btn('Fermer','closeM()',true)+'</div>')
}
function coverISBN(raw){
  let n=cleanISBN(raw);if(n.length!==10)return n;
  let pre='978'+n.slice(0,9);
  return pre+((10-[...pre].reduce((s,v,i)=>s+Number(v)*(i%2?3:1),0)%10)%10)
}
function coverTitleKey(s){return norm(String(s||'').replace(/\s*[:：]\s*.*$/,''))}
function coverAuthorMatch(a,b){
  // Deduplicate repeated names and tolerate missing coauthors/initials.
  let aa=[...new Set(norm(a).split(' ').filter(Boolean))],bb=[...new Set(norm(b).split(' ').filter(Boolean))];
  if(!aa.length||!bb.length)return false;
  if(authorKey(a)===authorKey(b))return true;
  // Accept an initial instead of a full first name, or a middle name omitted.
  let shared=aa.filter(x=>x.length>2&&bb.includes(x));
  if(!shared.length)return false;
  let short=aa.length<=bb.length?aa:bb,long=short===aa?bb:aa;
  if(short.length>=2&&short.every(x=>long.includes(x)||long.some(y=>(x.length===1||y.length===1)&&x[0]===y[0])))return true;
  // A full explicitly separated coauthor is enough when the title also matches.
  const names=v=>String(v||'').split(/\s*(?:;|&|\/|\bet\b|\band\b)\s*/i).map(x=>norm(x).split(' ').filter(Boolean)).filter(x=>x.length>=2);
  return names(a).some(x=>names(b).some(y=>x.length===y.length&&x.every(t=>y.includes(t))))
}
function coverVolume(b){
  let raw=String(b.seriesVolume||'').trim();
  let m=raw.match(/^(?:t(?:ome)?\.?\s*|vol(?:ume)?\.?\s*)?(\d{1,3})$/i)||String(b.title||'').match(/\b(?:tome|vol(?:ume)?|livre|partie|book|part)\.?\s*(\d{1,3})\b/i);
  return m?Number(m[1]):null
}
function coverTitleRelation(target,item){
  let t=norm(target.title),u=norm(item.title);
  if(!t||!u)return '';
  let a=coverVolume(target),b=coverVolume(item);if(a!==null&&b!==null&&a!==b)return '';
  if(t===u)return 'exact';
  let short=t.length<=u.length?t:u,long=short===t?u:t,raw=short===t?item.title:target.title;
  let parts=String(raw||'').split(/\s*(?:[:：;]|[–—]|\s-\s|\.(?=\s))\s*/).map(norm).filter(Boolean);
  // A distinctive full leaf title may follow a series name or volume designation.
  let distinctive=short.length>=12&&short.split(' ').length>=3;
  if(distinctive&&long.endsWith(' '+short)){
    const prefix=long.slice(0,-short.length).trim();
    if(parts.at(-1)===short||/\b(?:tome|vol|volume|partie|book|livre)\s+\d+\b/.test(prefix))return 'qualified'
  }
  let withVolume=/\b(?:tome|vol|volume|partie|book|livre)\s+\d+\b/.test(long);
  // A subtitle may be missing, but the series alone is not enough to identify a volume.
  if(!withVolume&&coverTitleKey(target.title)===coverTitleKey(item.title)&&coverTitleKey(target.title).length>=5&&(!String(target.title).includes(':')||!String(item.title).includes(':')))return 'qualified';
  return ''
}
function coverQueryTitle(b){
  let raw=String(b.title||''),parts=raw.split(/\s*(?:[:：;]|[–—]|\s-\s|\.(?=\s))\s*/).filter(Boolean);
  let leaf=parts.at(-1)||raw;
  return parts.length>1&&coverVolume(b)!==null&&norm(leaf).length>=12&&norm(leaf).split(' ').length>=3?leaf:raw
}
function coverMatch(target,item,allowTitleOnly=false){
  let a=coverISBN(target.isbn),b=coverISBN(item.isbn);
  if(a&&b&&a===b)return true;
  let relation=coverTitleRelation(target,item);if(!relation)return false;
  if(isbnUseful(target.author)&&isbnUseful(item.author))return coverAuthorMatch(target.author,item.author);
  if(allowTitleOnly)return relation==='exact'&&norm(target.title).length>=3;
  if(relation==='qualified')return false;
  if(isbnUseful(target.author))return false;
  return isbnUseful(target.publisher)&&isbnUseful(item.publisher)&&publisherKey(target.publisher)===publisherKey(item.publisher)
}
function coverRank(target,item){
  let a=coverISBN(target.isbn),b=coverISBN(item.isbn);
  if(a&&b&&a===b)return 0;
  if(!coverMatch(target,item)||coverTitleRelation(target,item)==='qualified')return 3;
  let p=publisherKey(target.publisher);
  return p&&p!=='editeur non renseigne'&&item.publisher&&publisherKey(item.publisher)===p?1:2
}
function coverURL(url){
  if(typeof url!=='string')return '';
  if(/^data:image\/(png|jpeg|webp);base64,/i.test(url))return url;
  try{let u=new URL(url.replace(/^http:/i,'https:'));return u.protocol==='https:'?u.href:''}catch{return ''}
}

function coverPixelQuality(pixels,w,h){
  // Ignore outer scan edges and the spine, which can create misleading detail.
  let bins=new Map(),edges=0,totalEdges=0,dominant=0,count=0;
  let xmin=Math.floor(w*.12),xmax=Math.ceil(w*.90),ymin=Math.floor(h*.07),ymax=Math.ceil(h*.93);
  let blockEdges=new Array(16).fill(0),blockTotals=new Array(16).fill(0);
  function delta(i,j){return Math.max(Math.abs(pixels[i]-pixels[j]),Math.abs(pixels[i+1]-pixels[j+1]),Math.abs(pixels[i+2]-pixels[j+2]))}
  function measure(d,k){totalEdges++;blockTotals[k]++;if(d>=32){edges++;blockEdges[k]++}}
  for(let y=ymin;y<ymax;y++)for(let x=xmin;x<xmax;x++){
    let i=4*(y*w+x),key=(pixels[i]>>5)*64+(pixels[i+1]>>5)*8+(pixels[i+2]>>5);
    let n=(bins.get(key)||0)+1;bins.set(key,n);dominant=Math.max(dominant,n);count++;
    let k=Math.min(3,Math.floor((y-ymin)*4/(ymax-ymin)))*4+Math.min(3,Math.floor((x-xmin)*4/(xmax-xmin)));
    if(x+1<xmax)measure(delta(i,i+4),k);
    if(y+1<ymax)measure(delta(i,i+4*w),k)
  }
  let texture=edges/Math.max(1,totalEdges),mass=dominant/Math.max(1,count),peak=Math.max(...blockEdges.map((n,k)=>n/Math.max(1,blockTotals[k])));
  // Retain genuine artwork or lettering on a red (or other solid-color) background.
  // A gradient or texture without readable visual detail is not a useful cover.
  let quality=texture<.0015&&mass>.96?'blank':texture<.028&&peak<.13&&(mass>.35||texture<.012)?'plain':'illustrated';
  let fingerprint='';
  for(let y=0;y<8;y++)for(let x=0;x<6;x++){
    let i=4*(Math.floor((y+.5)*h/8)*w+Math.floor((x+.5)*w/6));
    fingerprint+=String.fromCharCode(65+(pixels[i]>>6)*16+(pixels[i+1]>>6)*4+(pixels[i+2]>>6))
  }
  return {quality,fingerprint:quality==='illustrated'?fingerprint:''}
}
function classifyCoverImage(im){
  try{
    let canvas=document.createElement('canvas');canvas.width=48;canvas.height=64;
    let ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,48,64);ctx.drawImage(im,0,0,48,64);
    return coverPixelQuality(ctx.getImageData(0,0,48,64).data,48,64)
  }catch{return null} // A remote source may disallow cross-origin pixel access.
}
function loadCoverImage(url,cors,ms){
  return new Promise(resolve=>{
    let im=new Image(),finished=false,timeout;
    const finish=(status)=>{if(finished)return;finished=true;clearTimeout(timeout);im.onload=im.onerror=null;resolve({status,im:status==='ok'?im:null})};
    timeout=setTimeout(()=>finish('timeout'),ms);
    im.onload=()=>finish(im.naturalWidth>=40&&im.naturalHeight>=50?'ok':'missing');
    im.onerror=()=>finish(navigator.onLine===false?'timeout':'missing');
    if(cors)im.crossOrigin='anonymous';
    im.src=url
  })
}
function checkCoverImage(url,session){
  if(session.images.has(url))return session.images.get(url);
  let p=(async()=>{
    // First check the same image request the user will actually see.
    let loaded=await loadCoverImage(url,false,6500);
    if(loaded.status!=='ok')return {status:loaded.status};
    let details=classifyCoverImage(loaded.im);
    if(!details&&session.active()){
      // Never discard an image merely because a provider forbids access to its pixels.
      // Images on the same host may redirect to different servers. Do not assume one
      // blocked image means every image from that provider is unanalyzable.
      let cross=await loadCoverImage(url,true,3500);
      if(cross.status==='ok')details=classifyCoverImage(cross.im)
    }
    return {status:'ok',quality:details?.quality||'unknown',fingerprint:details?.fingerprint||''}
  })();session.images.set(url,p);return p
}

async function coverRequest(session,source,url,type,errors){
  // Open Library limits anonymous calls; space its search requests.
  if(!session.active())return null;
  if(session.blocked.has(source)){errors.add(session.coverFailure?.get(source)||source);return null}
  if(source==='Open Library'){
    const now=Date.now(),next=Math.max(now,session.olNext);
    session.olNext=next+1200;
    if(next>now)await new Promise(r=>setTimeout(r,next-now));
    if(!session.active())return null
  }
  try{
    let res=await fetch(url,{signal:AbortSignal.timeout(10000)});
    if(!res.ok){let label=source+' (HTTP '+res.status+')';errors.add(label);if([401,403,429].includes(res.status)){session.blocked.add(source);(session.coverFailure??=new Map()).set(source,label)}return null}
    return type==='xml'?await res.text():await res.json()
  }catch(e){errors.add(source+(e?.name==='TimeoutError'?' (délai dépassé)':' (connexion ou réponse indisponible)'));return null}
}
function normalizeBnfArk(raw){
  return String(raw||'').match(/(?:^|https?:\/\/catalogue\.bnf\.fr\/)(ark:\/12148\/cb\d{8}[a-z0-9])$/i)?.[1]||''
}
function directCoverCandidates(item){
  let n=coverISBN(item.isbn);if(!n)return [];
  let base='https://openapi.bnf.fr/couverture/image/image/recupererImage?',cover=(query)=>({...item,cover:base+query+'&couverture=1',coverSource:'BnF'});
  let result=[cover('EAN='+n),{...item,cover:'https://covers.openlibrary.org/b/isbn/'+n+'-M.jpg?default=false',coverSource:'Open Library'}];
  let ark=normalizeBnfArk(item.bnfArk);
  // Only use catalogue identifiers associated with this exact ISBN.
  let raw=String(item.bnfISBN||'').split(/[;,]/).map(s=>s.trim()).find(s=>/^[\dX-]+$/i.test(s)&&s.includes('-')&&coverISBN(s)===n);
  if(ark&&isbnRecordMatches(item.bnfISBN,n))result.push(cover('idArk='+encodeURIComponent(ark)));
  if(raw)result.push(cover('ISBN='+encodeURIComponent(raw)));
  return result
}
function legacyCoverCandidates(item){
  let n=coverISBN(item.isbn),old=isbnVariants(n).find(x=>x.length===10);
  if(!old)return [];
  return [{...item,cover:'https://covers.openlibrary.org/b/isbn/'+old+'-M.jpg?default=false',coverSource:'Open Library'},
    {...item,cover:'https://api.thebooksapi.com/v1/covers/'+old+'?default=false',coverSource:'The Books API'}]
}
function booksAPICoverCandidates(item){
  let n=coverISBN(item.isbn);return n?[{...item,cover:'https://api.thebooksapi.com/v1/covers/'+n+'?default=false',coverSource:'The Books API'}]:[]
}
async function bnfExactCoverCandidates(b,session,errors){
  let n=coverISBN(b.isbn);if(!n)return [];
  const query=isbnVariants(n).map(x=>'bib.isbn adj "'+x+'"').join(' or ');
  const raw=await coverRequest(session,'BnF','https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=unimarcxchange&maximumRecords=10&query='+encodeURIComponent(query),'xml',errors);
  if(!raw)return [];
  return bnf(raw).filter(v=>isbnRecordMatches(v.ISBNbrut,n)).slice(0,2).flatMap(v=>directCoverCandidates({...b,bnfArk:v.Ark,bnfISBN:v.ISBNbrut}))
}
async function googleCoverCandidates(b,session,errors,byISBN=false,byPublisher=false,titleOnly=false){
  let n=coverISBN(b.isbn),q=byISBN?'isbn:'+n:'intitle:"'+String(titleOnly?coverQueryTitle(b):b.title||'').replace(/"/g,'')+'"'+(!titleOnly&&isbnUseful(b.author)?' inauthor:"'+String(b.author).replace(/"/g,'')+'"':'')+(byPublisher&&b.publisher?' inpublisher:"'+String(b.publisher).replace(/"/g,'')+'"':'');
  if(byISBN&&!n||!byISBN&&!b.title)return [];
  let d=await coverRequest(session,'Google Books',googleBooksUrl(q),'json',errors);
  if(byISBN&&!d?.items?.length&&!session.blocked.has('Google Books')){let old=isbnVariants(n).find(x=>x.length===10);if(old&&session.active())d=await coverRequest(session,'Google Books',googleBooksUrl('isbn:'+old),'json',errors)}
  return (d?.items||[]).flatMap(x=>{
    let v=x.volumeInfo||{},ids=(v.industryIdentifiers||[]).map(z=>coverISBN(z.identifier)).filter(Boolean);
    let item={title:[v.title,v.subtitle].filter(Boolean).join(': '),author:(v.authors||[]).join(' ; '),publisher:v.publisher||'',isbn:ids.includes(n)?n:ids[0]||'',cover:v.imageLinks?.thumbnail||v.imageLinks?.smallThumbnail||'',coverSource:'Google Books'};
    return item.cover&&coverMatch(b,item,titleOnly)?[item]:[]
  })
}

function olEditionCandidate(b,work,e,titleOnly=false){
  let ids=[...(Array.isArray(e.isbn)?e.isbn:[]),...(e.isbn_13||[]),...(e.isbn_10||[])].map(coverISBN).filter(Boolean);
  let n=coverISBN(b.isbn),publishers=e.publishers||e.publisher||[];
  if(!Array.isArray(publishers))publishers=[publishers];
  let p=publishers.find(x=>b.publisher&&publisherKey(x)===publisherKey(b.publisher))||publishers[0]||'';
  let coverId=[e.cover_i,...(e.covers||[])].map(Number).find(x=>Number.isSafeInteger(x)&&x>0);
  let key=String(e.key||'').match(/(?:^|\/)(OL\d+M)$/)?.[1];
  let item={title:[e.title,e.subtitle].filter(Boolean).join(': '),author:(work.author_name||[]).join(' ; '),publisher:p,isbn:ids.includes(n)?n:ids[0]||'',cover:coverId?'https://covers.openlibrary.org/b/id/'+coverId+'-M.jpg?default=false':key?'https://covers.openlibrary.org/b/olid/'+key+'-M.jpg?default=false':'',coverSource:'Open Library'};
  return item.cover&&coverMatch(b,item,titleOnly)?item:null
}
async function openLibraryCoverCandidates(b,session,errors,titleOnly=false){
  if(!b.title)return [];
  // The search returns works and their most relevant edition; the editions endpoint offers more choices.
  let query=new URLSearchParams({title:titleOnly?coverQueryTitle(b):b.title,limit:'12',fields:'key,title,author_name,cover_i,editions,editions.key,editions.title,editions.cover_i,editions.publisher,editions.isbn'});
  if(!titleOnly&&isbnUseful(b.author))query.set('author',b.author);
  if(!titleOnly&&bookLang==='fre')query.set('lang','fr');
  let d=await coverRequest(session,'Open Library','https://openlibrary.org/search.json?'+query,'json',errors);
  let items=[],works=[];
  for(let v of d?.docs||[]){
    let work={title:v.title||'',author:(v.author_name||[]).join(' ; '),publisher:'',isbn:'',cover:Number(v.cover_i)>0?'https://covers.openlibrary.org/b/id/'+Number(v.cover_i)+'-M.jpg?default=false':'',coverSource:'Open Library'};
    let editions=(v.editions?.docs||[]).map(e=>olEditionCandidate(b,v,e,titleOnly)).filter(Boolean);
    let matched=coverMatch(b,work,titleOnly);
    if(matched&&work.cover)items.push(work);
    items.push(...editions);
    let key=String(v.key||'').match(/(?:^|\/)(OL\d+W)$/)?.[1];
    if(key&&(matched||editions.length))works.push({key,work:v})
  }
  // One bounded list of editions for a matching work, rather than many speculative ISBN requests.
  if(items.length<6&&works.length&&session.active()){
    let {key,work}=works[0];session.olEditions??=new Map();
    if(!session.olEditions.has(key))session.olEditions.set(key,coverRequest(session,'Open Library','https://openlibrary.org/works/'+key+'/editions.json?limit=35','json',errors));
    let variants=await session.olEditions.get(key);
    if(!variants)errors.add('Open Library');
    for(let e of variants?.entries||[]){
      // Prefer entries whose catalogue actually identifies a cover.
      if(!Array.isArray(e.covers)||!e.covers.some(x=>Number(x)>0))continue;
      let item=olEditionCandidate(b,work,e,titleOnly);if(item)items.push(item)
    }
  }
  // Keep the most informative metadata for identical Open Library cover URLs.
  items.sort((x,y)=>coverRank(b,x)-coverRank(b,y)||Number(!!y.publisher)-Number(!!x.publisher));
  let seen=new Set();return items.filter(x=>{if(seen.has(x.cover))return false;seen.add(x.cover);return true}).slice(0,8)
}

async function bnfCoverEditions(b,session,errors,titleOnly=false){
  if(!b.title)return [];
  let q='bib.anywhere all "'+String(titleOnly?coverQueryTitle(b):b.title).replace(/"/g,'')+'"';
  let url='https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=unimarcxchange&maximumRecords=50&query='+encodeURIComponent(q);
  const raw=await coverRequest(session,'BnF',url,'xml',errors);if(!raw)return [];
  let d=new DOMParser().parseFromString(raw,'application/xml');
  if(d.getElementsByTagNameNS('*','diagnostic').length||d.getElementsByTagName('parsererror').length){errors.add('BnF');return []}
  return bnf(raw).map(v=>({title:v.Titre,author:v.Auteur,publisher:v.Éditeur,isbn:v.ISBN,bnfArk:v.Ark,bnfISBN:v.ISBNbrut,seriesVolume:v.SeriesVolume})).filter(x=>coverISBN(x.isbn)&&coverMatch(b,x,titleOnly)).sort((x,y)=>coverRank(b,x)-coverRank(b,y))
}

async function openLibraryExactCover(b,session,errors){
  let n=coverISBN(b.isbn);if(!n)return [];
  let keys=isbnVariants(n).map(x=>'ISBN:'+x),query=new URLSearchParams({bibkeys:keys.join(','),jscmd:'data',format:'json'});
  let d=await coverRequest(session,'Open Library','https://openlibrary.org/api/books?'+query,'json',errors);
  return keys.flatMap(k=>{
    let v=d?.[k];if(!v?.cover)return [];
    let item={title:v.title||b.title,author:(v.authors||[]).map(x=>x.name).filter(Boolean).join(' '),publisher:(v.publishers||[]).map(x=>x.name).filter(Boolean).join(' ; '),isbn:n,cover:v.cover.large||v.cover.medium||v.cover.small||'',coverSource:'Open Library'};
    return item.cover?[item]:[]
  })
}
async function proposeMissingCovers(b,c,session){
  let errors=new Set(),candidates=[],attempted=new Set();
  session.report?.('Vérification des couvertures de l’édition…');
  async function add(items){
    if(!session.active())return;
    let unique=items.filter(x=>{x.cover=coverURL(x.cover);if(!x.cover||x.cover===session.excludeCover||attempted.has(x.cover))return false;attempted.add(x.cover);return true});
    // Limit simultaneous image requests even for a book with many variants.
    for(let i=0;i<unique.length&&session.active();i+=4)await Promise.all(unique.slice(i,i+4).map(async x=>{
      let result=await checkCoverImage(x.cover,session);
      if(result.status==='timeout')errors.add(x.coverSource||'Images');
      if(result.status==='ok'&&!['blank','plain'].includes(result.quality))candidates.push({...x,rank:coverRank(b,x),quality:result.quality,fingerprint:result.fingerprint})
    }))
  }
  let local=[...books(c),...(b.alternatives||[])].filter(x=>coverMatch(b,x)&&x.cover&&!needsCover(x)&&['BnF','Open Library','Google Books','The Books API'].includes(x.coverSource)).map(x=>({...x}));
  const exact=directCoverCandidates(b);
  await add([...local.slice(0,6),...exact]);
  if(!session.active())return {candidates:[],errors:[]};
  const goodCount=()=>candidates.length;
  if(!candidates.some(x=>x.rank===0)&&coverISBN(b.isbn)){
    // Independent ISBN cover source; one request per book, no bulk catalogue extraction.
    await add(booksAPICoverCandidates(b));
    if(!candidates.some(x=>x.rank===0)&&session.active())await add(legacyCoverCandidates(b));
    if(!candidates.some(x=>x.rank===0)&&session.active()){
      let exact=await Promise.all([googleCoverCandidates(b,session,errors,true),openLibraryExactCover(b,session,errors),bnfExactCoverCandidates(b,session,errors)]);
      await add(exact.flat())
    }
  }
  if(session.active()){
    session.report?.('Recherche dans les bases de couvertures et autres éditions…');
    let [google,ol,variants]=await Promise.all([(async()=>{let same=isbnUseful(b.publisher)&&!candidates.some(x=>x.rank<=1)?await googleCoverCandidates(b,session,errors,false,true):[];let broad=await googleCoverCandidates(b,session,errors);return [...same,...broad]})(),openLibraryCoverCandidates(b,session,errors),bnfCoverEditions(b,session,errors)]);
    await add([...google.sort((x,y)=>coverRank(b,x)-coverRank(b,y)).slice(0,7),...ol]);
    let known=new Set([coverISBN(b.isbn)]),editions=variants.filter(x=>{let n=coverISBN(x.isbn);if(!n||known.has(n))return false;known.add(n);return true});
    let max=goodCount()>=5?2:6;
    await add(editions.slice(0,max).flatMap(directCoverCandidates))
  }
  if(!candidates.length&&session.active()&&b.title){
    session.report?.('Dernière recherche par titre…');
    // Last resort: search by title, even when the author's name or language is indexed differently.
    // Unknown author / edition is flagged and never automatically preselected.
    let [google,ol,variants]=await Promise.all([googleCoverCandidates(b,session,errors,false,false,true),openLibraryCoverCandidates(b,session,errors,true),bnfCoverEditions(b,session,errors,true)]);
    await add([...google.slice(0,6),...ol,...variants.slice(0,4).flatMap(directCoverCandidates)])
  }
  session.report?.('Tri des couvertures et suppression des doublons…');
  const sources={'BnF':0,'Open Library':1,'The Books API':2,'Google Books':3};
  let unknown=x=>x.quality==='unknown'?1:0;
  candidates.sort((x,y)=>x.rank-y.rank||unknown(x)-unknown(y)||(sources[x.coverSource]??9)-(sources[y.coverSource]??9)||x.cover.localeCompare(y.cover));
  let fingerprints=new Set(),distinct=candidates.filter(x=>{if(!x.fingerprint)return true;if(fingerprints.has(x.fingerprint))return false;fingerprints.add(x.fingerprint);return true});
  return {candidates:distinct.slice(0,12),errors:[...errors]}
}

async function findMissingCovers(){
  let c=col();if(!c)return;
  let targets=books(c).filter(needsCover).map(b=>({...b})),profile=activeProfile;
  show('<div class="dialogtop"><h2>Recherche des couvertures</h2>'+btn('Annuler','closeM()',true)+'</div><p id="coverStatus" role="status">Recherche…</p><progress id="coverProgress" max="'+(targets.length||1)+'" value="0" style="width:100%"></progress>');
  let st=$('coverStatus'),bar=$('coverProgress'),session={c,profile,targets,rows:new Array(targets.length),images:new Map(),blocked:new Set(),olNext:0,active:()=>missingCoverSession===session&&st.isConnected&&modal.open&&activeProfile===profile&&col()===c};
  missingCoverSession=session;searchBusy(st,'Recherche et vérification des couvertures : 0 / '+targets.length);
  let next=0,done=0;
  async function worker(){
    while(session.active()&&next<targets.length){
      let i=next++,b=targets[i];let result;
      try{result=await proposeMissingCovers(b,c,session)}catch{result={candidates:[],errors:['Recherche']}}
      if(!session.active())return;
      session.rows[i]={book:b,...result,choice:0,checked:result.candidates.length>0&&result.candidates[0].rank<3};
      bar.value=++done;st.textContent='Livres analysés : '+done+' / '+targets.length
    }
  }
  await Promise.all([worker(),worker()]);
  if(session.active()){await searchPhase(st,'Préparation des propositions de couvertures…',session.active);if(session.active()){searchIdle(st);showCoverResults()}}
}
function liveCoverSession(){let s=missingCoverSession;return s&&s.c===col()&&s.profile===activeProfile&&(!s.mode||s.mode!=='detail'||(s.dialog?.open&&modal.open))?s:null}
function finishDetailCover(s){
  if(!s||s.mode!=='detail')return;
  if(missingCoverSession===s)missingCoverSession=null;
  modal.removeEventListener('close',s.onParentClose);
  if(s.dialog.open)s.dialog.close();
  s.dialog.remove();
  if(modal.open&&s.trigger?.isConnected)s.trigger.focus({preventScroll:true})
}
function copyISBNWithSelection(dialog,value){
  let previouslyFocused=document.activeElement,field=document.createElement('textarea');
  field.value=value;field.readOnly=true;field.setAttribute('aria-hidden','true');
  field.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
  dialog.append(field);
  try{field.focus({preventScroll:true});field.select();field.setSelectionRange(0,value.length);return document.execCommand('copy')}
  catch{return false}
  finally{field.remove();previouslyFocused?.focus?.({preventScroll:true})}
}
let pendingCoverWebReturn=null;
function watchCoverWebReturn(s,dialog,rowIndex){
  pendingCoverWebReturn?.cleanup();
  const previewRow=s.preview?.row,book=s.rows?.[rowIndex]?.book||s.targets?.[rowIndex];
  if(!book)return;
  let away=false,timer;
  const valid=()=>liveCoverSession()===s&&dialog.open&&!s.saving&&s.preview?.row===previewRow;
  const cleanup=()=>{
    window.removeEventListener('blur',leave);window.removeEventListener('focus',returnToApp);window.removeEventListener('pageshow',returnToApp);
    document.removeEventListener('visibilitychange',visibility);dialog.removeEventListener('close',cleanup);
    clearTimeout(timer);if(pendingCoverWebReturn?.cleanup===cleanup)pendingCoverWebReturn=null
  };
  const leave=()=>{if(valid())away=true;else cleanup()};
  const returnToApp=()=>{
    if(!valid()){cleanup();return}
    if(!away||document.visibilityState==='hidden')return;
    cleanup();promptWebCoverPaste(s,rowIndex)
  };
  const visibility=()=>{if(document.visibilityState==='hidden')leave();else returnToApp()};
  pendingCoverWebReturn={cleanup};
  window.addEventListener('blur',leave);window.addEventListener('focus',returnToApp);window.addEventListener('pageshow',returnToApp);
  document.addEventListener('visibilitychange',visibility);dialog.addEventListener('close',cleanup,{once:true});
  timer=setTimeout(cleanup,30*60*1000)
}
function promptWebCoverPaste(s,rowIndex){
  if(liveCoverSession()!==s||s.saving||!s.rows?.[rowIndex]||document.getElementById('webCoverPastePrompt'))return;
  const dialog=document.createElement('dialog');dialog.id='webCoverPastePrompt';dialog.setAttribute('aria-label','Coller la couverture');
  const parent=s.mode==='detail'?s.dialog:modal;
  const previousFocus=document.activeElement;
  let busy=false;
  const valid=()=>dialog.open&&liveCoverSession()===s&&!s.saving;
  function close(){if(dialog.open)dialog.close();dialog.remove();parent.removeEventListener('close',close);if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true})}
  dialog.innerHTML='<h2>Coller la couverture ?</h2><p>Souhaites-tu importer l’image copiée dans le presse-papiers ?</p><p id="webPastePromptStatus" role="status" hidden></p><div id="webPastePromptZone" contenteditable="true" role="textbox" aria-label="Zone de collage" spellcheck="false" tabindex="0" hidden>Appui long ici, puis Coller</div><div class="web-paste-actions"><button type="button" class="red" id="webPasteYes">Oui, coller</button><button type="button" id="webPasteNo" autofocus>Non</button></div>';
  const status=dialog.querySelector('#webPastePromptStatus'),zone=dialog.querySelector('#webPastePromptZone'),yes=dialog.querySelector('#webPasteYes'),no=dialog.querySelector('#webPasteNo');
  const report=(text,showZone=false)=>{if(!valid())return;status.hidden=!text;status.textContent=text;zone.hidden=!showZone};
  const setBusy=value=>{busy=value;yes.disabled=value};
  async function addImage(file){
    const cover=await compressCoverImage(file);if(!valid())return;
    const r=s.rows[rowIndex];if(!r)return;
    const existing=r.candidates.findIndex(x=>x.cover===cover);
    const index=existing>=0?existing:r.candidates.push({cover,coverSource:'Personnalisée',publisher:r.book.publisher,rank:3})-1;
    close();if(liveCoverSession()!==s)return;
    previewMissingCover(rowIndex);if(s.preview){s.preview.index=index;refreshCoverPreview()}
  }
  yes.onclick=async()=>{
    if(busy||!valid())return;setBusy(true);report('Lecture du presse-papiers…');
    try{const image=await readCoverClipboard();if(!valid())return;
      if(image)await addImage(image);
      else report('Aucune image détectée. Copiez l’image elle-même, pas son adresse, ou utilisez le collage manuel.',true)
    }catch{report('Collage direct indisponible. Faites un appui long dans la zone ci-dessous puis Coller.',true)}
    finally{if(valid())setBusy(false)}
  };
  no.onclick=close;
  dialog.addEventListener('paste',async event=>{
    event.preventDefault();if(!valid()||busy)return;
    const image=coverImageFromPaste(event.clipboardData);
    if(!image){report('Aucune image exploitable dans le presse-papiers.',true);return}
    setBusy(true);try{await addImage(image)}catch{report('Impossible de lire cette image.',true)}finally{if(valid())setBusy(false)}
  });
  zone.addEventListener('beforeinput',event=>{if(event.inputType!=='insertFromPaste')event.preventDefault()});
  dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
  parent.addEventListener('close',close,{once:true});
  document.body.append(dialog);dialog.showModal()
}
async function searchCoverOnWeb(){
  let s=liveCoverSession();if(!s||s.saving)return;
  let b=s.preview?s.rows?.[s.preview.row]?.book:s.targets?.[0];if(!b)return;
  let dialog=s.mode==='detail'?s.dialog:modal;
  let n=cleanISBN(b.isbn),q=[coverISBN(n)||b.title,b.publisher,'couverture livre'].filter(Boolean).join(' ');
  let status=dialog.querySelector('#webCoverCopyStatus');
  // Copy on the user's gesture, before launching the browser. The selection method
  // is synchronous on Android and the modern Clipboard API is a fallback.
  if(n){
    let copied=copyISBNWithSelection(dialog,n);
    if(!copied&&navigator.clipboard?.writeText)try{await navigator.clipboard.writeText(n);copied=true}catch{}
    if(status)status.textContent=copied?'ISBN copié dans le presse-papiers.':'Copie indisponible — ISBN : '+n
  }
  if(liveCoverSession()!==s||!dialog.open)return;
  watchCoverWebReturn(s,dialog,s.preview?.row??0);
  window.open('https://duckduckgo.com/?q='+encodeURIComponent(q),'_blank','noopener,noreferrer')
}
function closeDetailCover(){
  let s=liveCoverSession();if(!s||s.mode!=='detail'||s.saving)return;
  finishDetailCover(s)
}
async function findDetailCover(id,trigger){
  let c=col(),saved=c&&books(c).find(x=>x.id===id);
  if(!saved||!modal.open||document.getElementById('detailCoverSearchDialog'))return;
  let b=detailDraftBook(saved);
  if(!b.title&&!coverISBN(b.isbn)){alert('Renseignez le titre ou un ISBN valide.');return}
  // A second modal keeps the existing details and any unsaved inputs/listeners intact.
  let dialog=document.createElement('dialog');dialog.id='detailCoverSearchDialog';dialog.setAttribute('aria-label','Rechercher une couverture');
  let session={mode:'detail',c,profile:activeProfile,dialog,trigger,originalCover:saved.cover,originalSource:saved.coverSource,
    deferCover:detailCoverIdentity(b)!==detailCoverIdentity(saved)||detailDraftCoverMatches(b,saved.cover),
    excludeCover:coverURL(b.cover),targets:[b],rows:[],images:new Map(),blocked:new Set(),olNext:0,
    active:()=>missingCoverSession===session&&dialog.open&&modal.open&&col()===c&&session.profile===activeProfile};
  missingCoverSession=session;
  session.onParentClose=()=>finishDetailCover(session);modal.addEventListener('close',session.onParentClose,{once:true});
  dialog.addEventListener('cancel',e=>{e.preventDefault();if(!session.saving)finishDetailCover(session)});
  dialog.addEventListener('close',()=>{if(missingCoverSession===session)finishDetailCover(session)},{once:true});
  dialog.innerHTML='<div class="dialogtop"><button type="button" class="red" autofocus onclick="closeDetailCover()">Retour</button><h2>Recherche de couverture</h2></div><p><b>'+esc(b.title)+'</b><br>'+esc(b.author||'')+'</p><p role="status">Recherche en cours…</p><progress class="detail-cover-progress"></progress>';
  document.body.append(dialog);dialog.showModal();
  const st=dialog.querySelector('[role=status]');searchBusy(st,'Recherche des couvertures correspondant au livre…');session.report=message=>{if(session.active())st.textContent=message};
  let result;
  try{result=await proposeMissingCovers(session.targets[0],c,session)}catch{result={candidates:[],errors:['Recherche']}}
  if(!session.active())return;
  await searchPhase(st,'Préparation des propositions de couvertures…',session.active);if(!session.active())return;searchIdle(st);
  session.rows=[{book:session.targets[0],...result,choice:0,checked:false}];
  if(result.candidates.length){previewMissingCover(0);return}
  dialog.innerHTML='<div class="dialogtop"><button type="button" class="red" autofocus onclick="closeDetailCover()">Retour</button><h2>Recherche terminée</h2></div><p>'+esc(result.errors.length?'Recherche incomplète. Aucune autre couverture disponible actuellement.':'Aucune autre couverture trouvée pour ce livre.')+'</p>'+(result.errors.length?'<p class="cover-warning">Sources indisponibles : '+esc(result.errors.join(', '))+'</p>':'')+'<button type="button" class="red web-cover-action" onclick="searchCoverOnWeb()">Rechercher chez les libraires</button><small id="webCoverCopyStatus" role="status" aria-live="polite" style="display:block;margin-top:5px"></small>'
}
function refreshBookCoverOnly(s,target,newCover){
  let previous=s.originalCover,collection=s.c,currentImage=sessionImages.get(collection.id);
  if(target.coverSource==='Personnalisée'||!currentImage||currentImage===previous)sessionImages.set(collection.id,newCover);
  const detail=modal.querySelector('.detail-cover img');if(detail)detail.src=newCover;
  const tile=[...document.querySelectorAll('#bookTiles [data-book]')].find(t=>t.dataset.book===target.id);
  let thumbnail=tile?.querySelector('img');
  if(tile&&!thumbnail){
    let fallback=[...tile.children].find(el=>el.tagName==='DIV'&&el.textContent.trim()==='📖');
    if(fallback){thumbnail=document.createElement('img');thumbnail.loading='lazy';fallback.replaceWith(thumbnail)}
  }
  if(thumbnail)thumbnail.src=newCover;
  let st=$('detailCoverStatus');if(st)st.textContent='Couverture enregistrée.'
}
async function applyDetailCover(s,r,x){
  if(liveCoverSession()!==s||s.saving||!coverURL(x.cover))return;
  let target=books(s.c).find(b=>b.id===r.book.id),status=$('coverPreviewStatus');
  // The explicitly chosen replacement is the only field this action may write.
  if(!target||target.cover!==s.originalCover||target.coverSource!==s.originalSource){
    if(status)status.textContent='La fiche a changé. Revenez en arrière et relancez la recherche.';
    return
  }
  if(s.deferCover){
    const draft=detailDraftBook(target);
    if(detailCoverIdentity(draft)!==detailCoverIdentity(r.book)){if(status)status.textContent='La fiche a changé. Relancez la recherche.';return}
    isbnDraftCover={form:$('f_isbn'),identity:detailCoverIdentity(draft),cover:x.cover,coverSource:x.coverSource||'Open Library',original:target.cover};
    refreshDetailPreview(target);
    const notice=$('detailISBNNotice');if(notice)notice.textContent='Couverture choisie. Appuyez sur Enregistrer pour valider la fiche.';
    finishDetailCover(s);return
  }
  s.saving=true;
  const back=$('coverPreviewBack'),choose=$('coverPreviewChoose'),prev=$('coverPreviewPrev'),next=$('coverPreviewNext'),web=$('coverPreviewWeb');
  for(let button of [back,choose,prev,next,web])if(button)button.disabled=true;
  if(status)status.textContent='Enregistrement…';
  let old=target.cover,source=target.coverSource;
  target.cover=x.cover;target.coverSource=x.coverSource||'Open Library';
  try{await save()}catch{
    target.cover=old;target.coverSource=source;s.saving=false;
    if(liveCoverSession()===s){if(back)back.disabled=false;if(choose)choose.disabled=false;if(web)web.disabled=false;refreshCoverPreview();if(status)status.textContent='Échec de sauvegarde. Réessayez.'}
    return
  }
  if(liveCoverSession()===s){refreshBookCoverOnly(s,target,x.cover);finishDetailCover(s)}
}

function coverCandidateLabel(x){
  if(x.coverSource==='Personnalisée')return 'Image collée · À vérifier';
  let match=['ISBN correspondant','Même éditeur','Autre édition à vérifier','Correspondance élargie — à vérifier'][x.rank];
  return [x.coverSource||'Bibliothèque',x.publisher||'Éditeur non confirmé',match].filter(Boolean).join(' · ')
}
function showCoverResults(scroll=0){
  let s=liveCoverSession();if(!s)return;
  let found=s.rows.filter(r=>r?.candidates.length),incomplete=s.rows.filter(r=>r&&!r.candidates.length&&r.errors.length),missing=s.targets.length-found.length-incomplete.length;
  let trouble=[...new Set(s.rows.flatMap(r=>r?.errors||[]))];
  show('<div class="cover-review"><div class="dialogtop"><h2>Couvertures trouvées</h2><button class="red" autofocus onclick="closeM()">Fermer</button></div>'+
    '<p class="cover-summary">'+found.length+' / '+s.targets.length+' livre(s) avec une proposition · '+missing+' non trouvé(s)'+(incomplete.length?' · '+incomplete.length+' recherche(s) incomplète(s)':'')+'</p>'+
    (trouble.length?'<p class="cover-warning">Certaines recherches n’ont pas abouti ('+esc(trouble.join(', '))+'). Réessayez plus tard pour les livres restants.</p>':'')+
    (found.length?'<label class="cover-check-all"><input id="coverSelectAll" type="checkbox" onchange="selectAllCovers(this.checked)"> Tout sélectionner</label><div class="cover-review-list" id="coverReviewList">'+s.rows.map((r,i)=>{
      if(!r?.candidates.length)return '';
      let x=r.candidates[r.choice];
      return '<article class="cover-review-row"><button type="button" class="cover-zoom" aria-label="Agrandir la couverture de '+esc(r.book.title)+'" onclick="previewMissingCover('+i+')"><img src="'+esc(x.cover)+'" alt="Couverture proposée"></button><div class="cover-review-info"><b>'+esc(r.book.title)+'</b><small>'+esc(r.book.author||'')+'</small><small>'+esc(coverCandidateLabel(x))+'</small>'+(r.candidates.length>1?'<label for="coverChoice'+i+'">Proposition</label><select id="coverChoice'+i+'" onchange="changeCoverChoice('+i+',this.value)">'+r.candidates.map((v,j)=>'<option value="'+j+'" '+(r.choice===j?'selected':'')+'>'+ (j+1)+' / '+r.candidates.length+' — '+esc(v.coverSource||'Bibliothèque')+' · '+esc(v.publisher||'Éditeur non confirmé')+'</option>').join('')+'</select>':'')+'</div><input class="cover-pick" type="checkbox" aria-label="Sélectionner la couverture de '+esc(r.book.title)+'" data-row="'+i+'" '+(r.checked?'checked':'')+' onchange="setCoverChecked('+i+',this.checked)"></article>'
    }).join('')+'</div><button id="applyCoverSelection" class="red cover-apply" onclick="applyMissingCovers()">Enregistrer</button>':'<p>Aucune couverture disponible à valider.</p>')+
    '<p id="coverApplyStatus" role="status"></p></div>');
  if($('coverReviewList'))$('coverReviewList').scrollTop=scroll;
  updateCoverChecks()
}
function updateCoverChecks(){
  let s=liveCoverSession(),all=$('coverSelectAll'),apply=$('applyCoverSelection');if(!s||!all||!apply)return;
  let rows=s.rows.filter(r=>r?.candidates.length),n=rows.filter(r=>r.checked).length;
  all.checked=n===rows.length;all.indeterminate=n>0&&n<rows.length;
  apply.disabled=n===0||!!s.saving;apply.textContent='Enregistrer '+n+' couverture'+(n>1?'s':'')
}
function setCoverChecked(i,v){let s=liveCoverSession();if(s?.rows[i]&&!s.saving){s.rows[i].checked=v;updateCoverChecks()}}
function selectAllCovers(v){let s=liveCoverSession();if(!s||s.saving)return;s.rows.forEach(r=>{if(r?.candidates.length)r.checked=v});modal.querySelectorAll('.cover-pick').forEach(x=>x.checked=v);updateCoverChecks()}
function changeCoverChoice(i,v){
  let s=liveCoverSession(),r=s?.rows[i];if(!r?.candidates[Number(v)]||s.saving)return;
  r.choice=Number(v);
  let row=$('coverChoice'+i)?.closest('.cover-review-row'),x=r.candidates[r.choice];
  if(row){row.querySelector('img').src=x.cover;row.querySelector('.cover-review-info small:last-of-type').textContent=coverCandidateLabel(x)}
}

function previewMissingCover(i){
  let s=liveCoverSession(),r=s?.rows[i];if(!r?.candidates.length||s.saving)return;
  let isDetail=s.mode==='detail';
  s.reviewScroll=$('coverReviewList')?.scrollTop||0;
  s.preview={row:i,index:r.choice};
  let html='<section class="cover-preview-screen"><div class="dialogtop"><button id="coverPreviewBack" class="red" autofocus type="button" onclick="backToCoverResults()">Retour</button><h2>'+esc(r.book.title)+'</h2></div>'+
    '<div class="cover-preview-stage"><button id="coverPreviewPrev" class="cover-preview-arrow" type="button" aria-label="Proposition précédente" onclick="stepCoverPreview(-1)">‹</button><img id="coverPreviewImage" alt="Couverture proposée"><button id="coverPreviewNext" class="cover-preview-arrow" type="button" aria-label="Proposition suivante" onclick="stepCoverPreview(1)">›</button></div>'+
    '<p id="coverPreviewCount" class="cover-preview-count" aria-live="polite"></p><p id="coverPreviewLabel" class="cover-preview-meta"></p>'+
    (isDetail?'<p id="coverPreviewStatus" role="status" class="cover-preview-meta"></p>':'')+'<small id="webCoverCopyStatus" role="status" aria-live="polite" class="cover-preview-meta"></small><button type="button" class="red cover-preview-web" id="coverPreviewWeb" onclick="searchCoverOnWeb()">🔎 Recherche Web</button><button class="red cover-apply" id="coverPreviewChoose" onclick="choosePreviewCover()">'+(isDetail&&!s.deferCover?'Enregistrer cette couverture':'Choisir cette couverture')+'</button></section>';
  if(isDetail){s.dialog.innerHTML=html; $('coverPreviewBack')?.focus({preventScroll:true})}else show(html);
  refreshCoverPreview()
}
function refreshCoverPreview(){
  let s=liveCoverSession(),p=s?.preview,r=p&&s.rows[p.row],x=r?.candidates[p.index];if(!x||!$('coverPreviewImage'))return;
  $('coverPreviewImage').src=x.cover;
  $('coverPreviewCount').textContent='Proposition '+(p.index+1)+' sur '+r.candidates.length;
  $('coverPreviewLabel').textContent=coverCandidateLabel(x);
  $('coverPreviewPrev').disabled=p.index===0;
  $('coverPreviewNext').disabled=p.index===r.candidates.length-1
}
function stepCoverPreview(delta){
  let s=liveCoverSession(),p=s?.preview,r=p&&s.rows[p.row];if(!r||s.saving||!$('coverPreviewImage'))return;
  let next=p.index+delta;if(next<0||next>=r.candidates.length)return;
  p.index=next;refreshCoverPreview()
}
function choosePreviewCover(){
  let s=liveCoverSession(),p=s?.preview,r=p&&s.rows[p.row];if(!r?.candidates[p.index]||s.saving)return;
  if(s.mode==='detail')return applyDetailCover(s,r,r.candidates[p.index]);
  r.choice=p.index;r.checked=true;
  backToCoverResults()
}
function backToCoverResults(){let s=liveCoverSession();if(!s||s.saving)return;if(s.mode==='detail'){finishDetailCover(s);return}s.preview=null;showCoverResults(s.reviewScroll||0)}

async function applyMissingCovers(){
  let s=liveCoverSession();if(!s||s.saving)return;
  let selected=s.rows.filter(r=>r?.checked&&r.candidates[r.choice]);if(!selected.length)return;
  s.saving=true;updateCoverChecks();
  let changes=[];
  for(let r of selected){
    let x=r.candidates[r.choice],target=books(s.c).find(b=>b.id===r.book.id);
    // Never replace a real cover that was added meanwhile; no other book fields change.
    if(!target||!needsCover(target)||!coverURL(x.cover))continue;
    changes.push({target,cover:target.cover,source:target.coverSource});
    target.cover=x.cover;target.coverSource=x.coverSource||'Open Library'
  }
  try{if(changes.length)await save()}
  catch(e){
    for(let x of changes){x.target.cover=x.cover;x.target.coverSource=x.source}
    s.saving=false;
    if(liveCoverSession()===s&&modal.open){updateCoverChecks();$('coverApplyStatus').textContent='Échec de sauvegarde. Réessayez.'}
    return
  }
  if(liveCoverSession()!==s)return;
  sessionImages.delete(s.c.id);missingCoverSession=null;
  closeM();render();msg(changes.length+' couverture(s) enregistrée(s).')
}


/* Portable, typed sharing files. Bibliographic allowlist deliberately excludes personal state. */
const SHARE_FORMAT=1, shareTextKeys=['title','author','publisher','year','isbn','isbnOriginal','pages','country','collection','series','seriesId','seriesVolume','bnfArk','source','membershipSource','summary','description','resume'];
function shareString(v){return typeof v==='string'||typeof v==='number'?String(v):''}
function safeShareCover(v){return typeof v==='string'&&(/^(https?:\/\/)[^\s]+$/i.test(v)||/^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(v))?v:''}
function portableBook(b,includeAlternatives=true){
  if(!b||typeof b!=='object'||Array.isArray(b)||typeof b.title!=='string'||!b.title.trim())throw Error('Fiche de livre invalide');
  const copy={};
  for(const key of shareTextKeys)if(b[key]!=null)copy[key]=shareString(b[key]);
  for(const key of ['author','publisher','year','isbn','pages','country'])if(!copy[key])copy[key]='';
  for(const key of ['collectionLinked'])if(typeof b[key]==='boolean')copy[key]=b[key];
  for(const key of ['isbnVariants','sources'])if(Array.isArray(b[key]))copy[key]=b[key].filter(x=>typeof x==='string');
  const cover=safeShareCover(b.cover);
  if(cover){copy.cover=cover;copy.coverSource=shareString(b.coverSource)}
  if(includeAlternatives&&Array.isArray(b.alternatives))copy.alternatives=b.alternatives.map(x=>portableBook(x,false));
  return copy
}
function portableCollection(c,onlyBook=null){
  if(!c||typeof c.name!=='string'||!c.name.trim()||!Array.isArray(c.editions))throw Error('Collection invalide');
  const kind=['author','personal','collection','series'].includes(c.kind)?c.kind:'collection';
  const copy={name:c.name,kind,editions:[]};
  if(c.outside===true)copy.outside=true;
  for(const k of ['seriesName','seriesId','seriesAuthor'])if(c[k]!=null)copy[k]=shareString(c[k]);
  for(const e of c.editions){
    if(!e||typeof e.name!=='string'||!e.name.trim()||!Array.isArray(e.books))throw Error('Édition invalide');
    const list=onlyBook?e.books.filter(b=>b===onlyBook):e.books;
    if(list.length)copy.editions.push({name:e.name,country:shareString(e.country),books:list.map(b=>portableBook(b,!onlyBook))})
  }
  return copy
}
function sharedPayload(c,b=null){
  const collection=portableCollection(c,b);
  if(!books(collection).length)throw Error('Aucun livre à partager');
  return {type:b?'livre_partage':'collection_partagee',shareVersion:SHARE_FORMAT,collection}
}
function shareIcon(label,action){
  return '<button type="button" class="portable-share-action" title="'+esc(label)+'" aria-label="'+esc(label)+'" onclick="'+esc(action)+'"><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m9 10 6-4m-6 8 6 4"/></svg></button>'
}
function portableFilename(v){return shareString(v).normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').trim().replace(/\s+/g,'_').slice(0,90)||'Sans_nom'}
async function sharePortable(c,b=null){
  try{
    const payload=sharedPayload(c,b),content=JSON.stringify(payload),base='Livrotheque_'+(b?'Livre_'+portableFilename(b.title):'Collection_'+portableFilename(c.name));
    // TXT wraps the same typed JSON and is supported by Android native file sharing.
    const f=new File([content],base+'.txt',{type:'text/plain'}),data={files:[f]};
    if(navigator.share&&(!navigator.canShare||navigator.canShare(data))){
      try{await navigator.share(data);return}
      catch(e){if(e.name==='AbortError')return}
    }
    if(confirm('Le partage direct de fichiers est indisponible sur cet appareil. Télécharger le fichier à la place ?')){
      download(base+'.json',content,'application/json');
      msg('Fichier de partage téléchargé : '+base+'.json',15000)
    }
  }catch(e){alert('Partage impossible : '+e.message)}
}
function shareCurrentCollection(){if(col())sharePortable(col())}
function shareSelectedBook(id){
  const c=col(),b=c&&books(c).find(x=>x.id===id);if(!b)return;
  // Share the saved record only, not unvalidated changes in the open form.
  sharePortable(c,b)
}
let pendingShare=null,sharedImportBusy=false;
function decodePortable(raw){
  if(!raw||!['collection_partagee','livre_partage'].includes(raw.type)||raw.shareVersion!==SHARE_FORMAT)throw Error('Format de partage inconnu ou version non prise en charge');
  const c=portableCollection(raw.collection),count=books(c).length;
  if(!count||(raw.type==='livre_partage'&&count!==1))throw Error('Nombre de livres invalide');
  return {type:raw.type,collection:c}
}
function previewShared(raw){
  const p=decodePortable(raw);
  if(!profiles.some(x=>x.id===activeProfile))throw Error('Créez un utilisateur avant d’importer un partage');
  pendingShare={...p,profile:activeProfile};pendingBackup=null;
  renderSharedPreview()
}
function renderSharedPreview(){
  const p=pendingShare;if(!p)return;
  const c=p.collection, list=books(c), single=p.type==='livre_partage',b=list[0],image=single?b:list.find(x=>x.cover&&x.coverSource!=='Provisoire')||b;
  show('<div class="dialogtop"><h2>Importer '+(single?'un livre':'une collection')+'</h2>'+btn('Fermer','closeM()',true)+'</div><div class="result-line">'+coverThumb(image)+'<div><b>'+esc(single?b.title:c.name)+'</b><br>'+(single?esc(b.author)+'<br><small>Collection : '+esc(c.name)+'</small>':list.length+' référence(s) · '+c.editions.length+' éditeur(s)')+'</div></div><p><small>Les livres déjà présents ne seront pas écrasés. Les statuts personnels ne sont pas importés.</small></p><div class="add-options">'+(single?btn('Ajouter à sa collection d’origine',"applySharedImport('origin')",true)+btn('Choisir une autre collection','chooseSharedDestination()',true)+btn('Ajouter comme livre indépendant',"applySharedImport('outside')",true):btn('Créer une nouvelle collection',"applySharedImport('new')",true)+btn('Fusionner avec une collection existante','chooseSharedDestination()',true))+btn('Annuler','closeM()')+'</div>')
}
// Eligibility is based on the actual number of references, not the sender's share button.
function isSingleSharedBook(p){return !!p&&books(p.collection).length===1}
function chooseSharedDestination(){
  const p=pendingShare;if(!p||p.profile!==activeProfile)return;
  const single=isSingleSharedBook(p);
  const rows=[],privateRows=[];
  data.forEach((c,i)=>{
    if(c.kind==='private'){
      if(single)privateRows.push(destinationRow(c,c.name,'confirmSharedPrivate('+i+')','Collection privée'));
    }else rows.push(destinationRow(c,c.name,"applySharedImport('existing',"+i+")"));
  });
  // Put the active user's private collections first, including empty ones.
  show('<div class="dialogtop"><h2>Collection de destination</h2>'+btn('Retour','renderSharedPreview()')+'</div><div class="destination-list">'+(privateRows.concat(rows).join('')||'<p>Aucune collection disponible.</p>')+'</div>')
}
// A shared single book may be imported directly into a private collection only with the recipient's own status.
function confirmSharedPrivate(index){
  const p=pendingShare,dest=data[index];if(sharedImportBusy||!p||p.profile!==activeProfile||!isSingleSharedBook(p)||dest?.kind!=='private')return;
  const b=books(p.collection)[0];show('<div class="dialogtop"><h2>Importer dans une collection privée</h2>'+btn('Retour','chooseSharedDestination()')+'</div><div class="result-line">'+coverThumb(b)+'<div><b>'+esc(b.title)+'</b><br>'+esc(b.author||'')+'<br><small>'+esc(dest.name)+'</small></div></div><p>Indiquez votre statut pour ce livre.</p><label><input id="sharedPrivateOwned" type="checkbox"> Possédé</label><label><input id="sharedPrivateRead" type="checkbox"> Lu</label><div class="add-options"><button type="button" class="red" id="sharedPrivateImport" disabled>Importer</button>'+btn('Annuler','chooseSharedDestination()')+'</div>');
  const owned=$('sharedPrivateOwned'),read=$('sharedPrivateRead'),apply=$('sharedPrivateImport');const update=()=>{apply.disabled=!owned.checked&&!read.checked};owned.onchange=read.onchange=update;
  apply.onclick=()=>{if(!owned.checked&&!read.checked)return;applySharedImport('existing',index,{owned:owned.checked,read:read.checked})};
}
function buildSharedDestination(c,mode){
  const {name,kind,seriesName,seriesId,seriesAuthor}=c;
  if(mode==='outside'||(c.outside&&mode==='origin'))return {id:uid(),name:mode==='outside'?'Hors collection':name,outside:true,editions:[]};
  return {id:uid(),name,kind,...(kind==='series'?{seriesName,seriesId,seriesAuthor}:{}),editions:[]}
}
function addSharedReferences(dest,source,personal={}){
  let added=0,duplicates=0;
  for(const e of source.editions)for(const item of e.books){
    const b={...portableBook(item),id:uid(),owned:personal.owned===true,read:personal.read===true,loan:''};
    b.publisher=b.publisher||e.name;
    if(books(dest).some(x=>sameEdition(x,b))||isMoved(dest,b)){duplicates++;continue}
    if(!b.cover){b.cover=placeholder(b);b.coverSource='Provisoire'}
    let target=dest.outside?dest.editions[0]:dest.editions.find(x=>publisherKey(x.name)===publisherKey(e.name));
    if(!target){target={id:uid(),name:dest.outside?'Livres indépendants':e.name,country:e.country,books:[]};dest.editions.push(target)}
    target.books.push(b);added++
  }
  return {added,duplicates}
}
async function applySharedImport(mode,index,personal={}){
  const p=pendingShare;if(sharedImportBusy||!p||p.profile!==activeProfile||!modal.open)return;
  const source=p.collection;
  let dest=mode==='existing'?data[index]:mode==='origin'?data.find(c=>c.kind!=='private'&&(source.outside?c.outside:norm(c.name)===norm(source.name)&&!c.outside)):mode==='outside'?data.find(c=>c.outside):null;
  if(mode==='existing'&&!dest)return;
  const intoPrivate=dest?.kind==='private';
  if(intoPrivate&&(!isSingleSharedBook(p)||(!personal.owned&&!personal.read)))return;
  const previous=data, oldCurrent=current,oldEdition=edition;
  sharedImportBusy=true;modal.querySelectorAll('button').forEach(x=>x.disabled=true);
  try{
    // Work on a copy: no existing data is changed if validation or persistence fails.
    data=structuredClone(data);
    if(dest)dest=data.find(c=>c.id===dest.id);
    else{
      dest=buildSharedDestination(source,mode);
      if(mode==='new'){
        const base=dest.name;for(let i=2;data.some(c=>norm(c.name)===norm(dest.name));i++)dest.name=base+' ('+i+')';
      }
      data.push(dest)
    }
    const result=addSharedReferences(dest,source,intoPrivate?personal:{});
    if(!result.added){data=previous;syncProfile();pendingShare=null;closeM();msg('Aucun ajout : '+result.duplicates+' doublon(s) ignoré(s).',15000);return}
    await save();pendingShare=null;sessionImages.clear();closeM();render();
    msg('Import terminé : '+result.added+' livre(s) ajouté(s), '+result.duplicates+' doublon(s) ignoré(s).',15000)
  }catch(e){data=previous;current=oldCurrent;edition=oldEdition;syncProfile();sessionImages.clear();renderSharedPreview();alert('Import impossible : '+e.message)}
  finally{sharedImportBusy=false}
}

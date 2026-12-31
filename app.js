(() => {
  'use strict';
  const key='study-nook-coins-v1';
  let wallet;
  try{wallet=JSON.parse(localStorage.getItem(key));}catch{}
  if(!wallet||!Number.isSafeInteger(wallet.balance)||!wallet.rewards||!wallet.seen)wallet={balance:0,rewards:{},seen:{}};
  function save(){try{localStorage.setItem(key,JSON.stringify(wallet));}catch{}}
  function refresh(){document.querySelectorAll('[data-coins]').forEach(n=>n.textContent='🪙 '+wallet.balance+' coins');}
  function award(id,amount){
    if(Object.hasOwn(wallet.rewards,id))return;
    wallet.rewards[id]=true;wallet.balance+=amount;save();refresh();
  }
  window.studyCoins={
    refresh,
    balance(){return wallet.balance;},
    credit(id,amount){award(id,amount);},
    badge(){const n=document.createElement('span');n.className='coin-badge';n.dataset.coins='';n.textContent='🪙 '+wallet.balance+' coins';return n;},
    win(room,round){award('quickfire:'+room+':'+round,10);},
    study(deck,card){
      const seen=wallet.seen[deck.id] ||= {};
      seen[card.id]=true;save();
      if(deck.cards.length&&deck.cards.every(c=>seen[c.id]))award('deck:'+deck.id,20);
    }
  };
  addEventListener('storage',e=>{if(e.key===key&&e.newValue){try{wallet=JSON.parse(e.newValue);refresh();}catch{}}});
  refresh();
})();

(() => {
  'use strict';
  const base=String(window.STUDY_API_URL||'').trim().replace(/\/$/,'');
  const app=document.querySelector('#app'), dialog=document.querySelector('#dialog');
  const notice=document.querySelector('#notice'), banner=document.querySelector('#modeBanner');
  const prefix='study-nook-group-v1:', ownerPrefix=prefix+'owner:', progressKey=prefix+'progress';
  let view='library', current=null, summaries=[], query='', subject='', session=null, timer, audio, busy=false;
  let sound=true, progress=read(progressKey,{});
  function read(key,fallback) {try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
  function write(key,value) {try{localStorage.setItem(key,JSON.stringify(value));}catch{throw Error('Browser storage is unavailable.');}}
  function id() {
    if(crypto.randomUUID)return crypto.randomUUID();
    const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
    const h=[...b].map(x=>x.toString(16).padStart(2,'0')).join('');
    return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
  }
  function secret() {return [...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');}
  const owner=deckId=>read(ownerPrefix+deckId,'');
  function el(tag,props={},...children) {
    const node=document.createElement(tag);
    for(const [k,v] of Object.entries(props)) {
      if(k==='class')node.className=v;
      else if(k==='text')node.textContent=v;
      else if(k.startsWith('on'))node.addEventListener(k.slice(2).toLowerCase(),v);
      else if(k in node)node[k]=v;
      else node.setAttribute(k,v);
    }
    for(const c of children.flat())if(c!=null)node.append(c instanceof Node?c:document.createTextNode(String(c)));
    return node;
  }
  const btn=(text,fn,cls='',disabled=false)=>el('button',{type:'button',class:cls,disabled,onClick:fn},text);
  const p=(text,cls='')=>el('p',{class:cls},text);
  const pill=(text,locked=false)=>el('span',{class:'pill'+(locked?' locked':'')},text);
  function flash(text,error=false) {
    notice.textContent=text;notice.className='notice'+(error?' error':'');
    clearTimeout(timer);timer=setTimeout(()=>{notice.textContent='';},4500);
  }
  function showError(err) {flash(err.message||'Something went wrong.',true);}
  function openDialog(title,content) {
    const err=el('p',{class:'error-text',role:'alert'});
    const body=el('div',{},content,err);
    dialog.replaceChildren(el('div',{class:'row'},el('h2',{id:'dialogTitle'},title),
      window.studyCoins.badge(),btn('Close',()=>dialog.close(),'quiet')),body);
    if(!dialog.open)dialog.showModal();
    return err;
  }
  function shuffle(items) {
    const a=items.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;
  }
  function tone(correct=false) {
    if(!sound)return;
    try {
      audio ||= new (window.AudioContext||window.webkitAudioContext)();
      audio.resume();
      const t=audio.currentTime;
      (correct?[660,880,990]:[390,230]).forEach((f,i)=>{
        const o=audio.createOscillator(),g=audio.createGain(),start=t+i*.075;
        o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(.0001,start);
        g.gain.exponentialRampToValueAtTime(.045,start+.025);
        g.gain.exponentialRampToValueAtTime(.0001,start+.16);
        o.connect(g);g.connect(audio.destination);o.start(start);o.stop(start+.18);
      });
    }catch{}
  }
  const soundBtn=document.querySelector('#sound');
  sound=read(prefix+'sound',true);
  function soundLabel(){soundBtn.textContent=sound?'Sound on':'Sound off';soundBtn.setAttribute('aria-pressed',String(sound));}
  soundLabel();soundBtn.onclick=()=>{sound=!sound;try{write(prefix+'sound',sound);}catch{}soundLabel();if(sound)tone();};
  const sampleId='00000000-0000-4000-8000-000000000001';
  function localStore() {
    let data=read(prefix+'decks',null);
    if(!data) {
      const pairs=[['Canada','Ottawa'],['Japan','Tokyo'],['Australia','Canberra'],['Brazil','Brasília'],
        ['Egypt','Cairo'],['Kenya','Nairobi'],['Iceland','Reykjavík'],['New Zealand','Wellington']];
      data=[{id:sampleId,title:'World Capitals & Quick Facts',subject:'Geography',creator:'Study Nook',
        locked:true,revision:1,updatedAt:new Date().toISOString(),ownerHash:'sample',
        cards:pairs.map(([term,definition])=>({id:id(),term,definition}))}];
      write(prefix+'decks',data);
    }
    return data;
  }
  async function hash(key) {
    if(!/^[a-f0-9]{64}$/.test(key))throw Error('Creator permission is required.');
    const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
    return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
  }
  const publicDeck=d=>({id:d.id,title:d.title,subject:d.subject,creator:d.creator,locked:d.locked,
    cards:d.cards,revision:d.revision,updatedAt:d.updatedAt});
  async function localApi(method,path,body,key) {
    const decks=localStore(),parts=path.split('/').filter(Boolean);
    if(method==='GET'&&parts.length===1)return {decks:decks.map(d=>{
      const p=publicDeck(d);delete p.cards;return {...p,cardCount:d.cards.length};
    }).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))};
    if(method==='POST'&&parts.length===1) {
      const existing=decks.find(d=>d.id===body.id);
      const ownerHash=await hash(key);
      if(existing){if(existing.ownerHash!==ownerHash)throw Error('Deck ID already exists.');return {deck:publicDeck(existing)};}
      const d={id:body.id,title:body.title,subject:body.subject,creator:body.creator,cards:body.cards,
        locked:false,revision:1,updatedAt:new Date().toISOString(),ownerHash};
      decks.push(d);write(prefix+'decks',decks);return {deck:publicDeck(d)};
    }
    const d=decks.find(x=>x.id===parts[1]);if(!d)throw Error('Deck not found.');
    if(method==='GET')return {deck:publicDeck(d)};
    const isOwner=key?(await hash(key))===d.ownerHash:false;
    if(method==='DELETE'&&parts.length===2) {
      if(!isOwner)throw Error('Only the creator can delete this deck.');
      if(d.revision!==body.revision){const e=Error('Someone changed this deck. Load the latest version.');e.status=409;throw e;}
      decks.splice(decks.indexOf(d),1);write(prefix+'decks',decks);return {deleted:true};
    }
    if((parts[2]==='lock'&&!isOwner)||(method==='PUT'&&d.locked&&!isOwner))
      throw Error('Only the creator can change this locked deck or its lock.');
    if(d.revision!==body.revision){const e=Error('Someone changed this deck. Load the latest version.');e.status=409;throw e;}
    if(method==='POST'&&parts[2]==='lock')d.locked=!!body.locked;
    else if(method==='PUT'){d.title=body.title;d.subject=body.subject;d.cards=body.cards;}
    else throw Error('Action unavailable.');
    d.revision++;d.updatedAt=new Date().toISOString();write(prefix+'decks',decks);
    return {deck:publicDeck(d)};
  }
  async function api(method,path='/decks',body=null,key='') {
    if(!base)return localApi(method,path,body,key);
    let response;
    try {
      response=await fetch(base+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),
        ...(key?{'X-Deck-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{})});
    }catch{throw Error('Cannot reach the sharing service. Check the connection and setup.');}
    let data;try{data=await response.json();}catch{throw Error('The sharing service returned an invalid response.');}
    if(!response.ok){const e=Error(data.error||'Request failed.');e.status=response.status;throw e;}
    return data;
  }
  function goLibrary(push=true) {
    view='library';current=null;session=null;
    if(push)history.pushState({},'',location.pathname);
    renderLibrary();refreshLibrary();
  }
  async function refreshLibrary() {
    try {
      const data=await api('GET');summaries=data.decks;
      if(view==='library'&&!dialog.open)renderTiles();
    }catch(err){if(view==='library')showError(err);}
  }
  async function goDeck(deckId,push=true) {
    try {
      const {deck}=await api('GET','/decks/'+encodeURIComponent(deckId));
      current=deck;view='deck';session=null;
      if(push)history.pushState({},'','?deck='+encodeURIComponent(deckId));
      renderDeck();
    }catch(err){showError(err);}
  }
  function renderLibrary() {
    app.replaceChildren(
      el('section',{class:'hero'},p('STUDY GROUP LIBRARY','eyebrow'),el('h1',{},'Learn together'),
        p('Browse public decks, study the cards, or contribute to an unlocked deck.','muted'),
        el('div',{class:'actions'},btn('Create a deck',()=>editDeck(null),'primary'),btn('Refresh',refreshLibrary))),
      el('section',{class:'section'},el('div',{class:'row'},el('h2',{},'Public decks')),
        el('div',{class:'search'},el('input',{id:'searchDeck',type:'search',placeholder:'Search title, subject or creator',
          value:query,onInput:e=>{query=e.target.value;renderTiles();}}),
          el('select',{id:'subjectFilter',onChange:e=>{subject=e.target.value;renderTiles();}})),
        el('div',{id:'tiles'})));
    renderTiles();
  }
  function renderTiles() {
    const tiles=document.querySelector('#tiles'),filter=document.querySelector('#subjectFilter');
    if(!tiles||!filter)return;
    const subjects=[...new Set(summaries.map(d=>d.subject).filter(Boolean))].sort();
    if(subject&&!subjects.includes(subject))subject='';
    filter.replaceChildren(el('option',{value:''},'All subjects'),...subjects.map(s=>el('option',{value:s},s)));
    filter.value=subject;
    const q=query.trim().toLowerCase();
    const visible=summaries.filter(d=>(!subject||d.subject===subject)&&
      (d.title+' '+d.subject+' '+d.creator).toLowerCase().includes(q));
    if(!visible.length){tiles.replaceChildren(p(summaries.length?'No matching decks.':'No decks yet. Create the first public deck.','empty'));return;}
    tiles.replaceChildren(el('div',{class:'deck-grid'},visible.map(d=>
      el('article',{class:'deck-tile'},pill(d.locked?'Locked':'Open to edits',d.locked),
        el('h3',{},d.title),p('Created by '+d.creator,'muted'),
        el('small',{},(d.subject||'Uncategorized')+' · '+d.cardCount+' cards'),
        el('div',{class:'actions'},btn('Open deck',()=>goDeck(d.id),'primary'))))));
  }
  function renderDeck() {
    const d=current;if(!d)return;
    const mine=!!owner(d.id),canEdit=!d.locked||mine;
    const actions=el('div',{class:'actions'},
      btn('← Library',()=>goLibrary()),
      btn('Edit cards',()=>editDeck(d),'',!canEdit),
      btn('Copy deck',()=>editDeck(null,d)),
      ...(mine?[btn(d.locked?'Unlock deck':'Lock deck',()=>toggleLock(d)),
        btn('Delete deck',()=>deleteDeck(d),'danger')]:[]));
    const study=el('div',{class:'actions'},
      btn('Flip flashcards',()=>startStudy(d,'flash'),'primary',!d.cards.length),
      btn('Multiple choice',()=>startStudy(d,'mc'),'',d.cards.length<4),
      btn('Type & spell',()=>startStudy(d,'type'),'',!d.cards.length),
      btn('Games',()=>window.openStudyGames?.()));
    const cards=el('div',{class:'card-list'},d.cards.map(c=>
      el('article',{class:'card-row'},el('strong',{},c.term),p(c.definition))));
    app.replaceChildren(
      el('section',{class:'hero'},p(d.subject||'Public deck','eyebrow'),el('h1',{},d.title),
        p('Created by '+d.creator,'muted'),pill(d.locked?'Locked · view and copy':'Open to group edits',d.locked),
        el('div',{class:'section'},actions)),
      el('section',{class:'panel section'},el('h2',{},'Study this deck'),study,
        d.cards.length<4?p('Multiple choice needs at least four cards with different answers.','muted'):null),
      el('section',{class:'panel section'},el('div',{class:'row'},el('h2',{},'Cards · '+d.cards.length),
        btn('Refresh',()=>goDeck(d.id,false))),d.cards.length?cards:p('No cards yet.','empty')));
  }
  async function toggleLock(d) {
    const key=owner(d.id);if(!key){flash('Only the creator’s browser can change the lock.',true);return;}
    if(!confirm(d.locked?'Unlock this deck for everyone?':'Lock this deck? Others can still view, study and copy it.'))return;
    try {
      const {deck}=await api('POST','/decks/'+d.id+'/lock',{revision:d.revision,locked:!d.locked},key);
      current=deck;renderDeck();flash(deck.locked?'Deck locked.':'Deck unlocked.');
    }catch(err){showError(err);}
  }
  async function deleteDeck(d) {
    const key=owner(d.id);
    if(!key){flash('Only the creator’s browser can delete this deck.',true);return;}
    if(!confirm('Delete “'+d.title+'” and all its cards for everyone? This cannot be undone in the app.'))return;
    try {
      await api('DELETE','/decks/'+d.id,{revision:d.revision},key);
      try{localStorage.removeItem(ownerPrefix+d.id);delete progress[d.id];write(progressKey,progress);}catch{}
      goLibrary();flash('Deck deleted.');
    }catch(err){showError(err);}
  }
  function field(label,input) {return el('label',{class:'field'},label,input);}
  function editDeck(existing=null,copy=null) {
    const source=existing||copy,creating=!existing;
    const title=el('input',{required:true,maxLength:100,value:copy?('Copy of '+copy.title).slice(0,100):(existing?.title||''),placeholder:'e.g. Math Review'});
    const sub=el('input',{maxLength:60,value:source?.subject||'',placeholder:'e.g. Math'});
    const creator=el('input',{required:true,maxLength:40,value:read(prefix+'name',''),placeholder:'Your name or nickname'});
    const rows=el('div',{}),paste=el('textarea',{placeholder:'Term - Answer\nAnother term - Another answer',rows:4});
    const form=el('form',{}),errors=el('p',{class:'error-text',role:'alert'});
    function addCard(c={}) {
      const term=el('textarea',{required:true,maxLength:250,value:c.term||'',placeholder:'Term or question'});
      const answer=el('textarea',{required:true,maxLength:1000,value:c.definition||'',placeholder:'Answer'});
      const row=el('div',{class:'edit-row'},field('Term',term),field('Answer',answer),
        btn('Remove card',()=>row.remove(),'danger'));
      row.cardId=c.id||id();row.termInput=term;row.answerInput=answer;rows.append(row);
    }
    (source?.cards||[]).forEach(c=>addCard(copy?{term:c.term,definition:c.definition}:c));
    if(!source?.cards?.length)addCard();
    const pasteDetails=el('details',{},el('summary',{},'Quick paste cards'),paste,
      btn('Add pasted cards',()=>{
        const lines=paste.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
        const pairs=lines.map(x=>{const n=x.indexOf(' - ');return n>0?[x.slice(0,n).trim(),x.slice(n+3).trim()]:[];});
        if(!pairs.length||pairs.some(([a,b])=>!a||!b||a.length>250||b.length>1000)){
          errors.textContent='Use Term - Answer on every line.';return;
        }
        pairs.forEach(([term,definition])=>addCard({term,definition}));paste.value='';errors.textContent='';
      }));
    const submit=el('button',{type:'submit',class:'primary'},creating?'Publish public deck':'Save changes');
    form.append(field('Deck title',title),field('Subject',sub));
    if(creating)form.append(field('Creator name shown on deck',creator));
    form.append(p('All published decks are public. Removing a card takes it out of this deck.','muted'),
      el('div',{class:'row'},el('h3',{},'Cards'),btn('+ Add card',()=>addCard())),rows,pasteDetails,errors);
    const controls=el('div',{class:'actions section'},submit);
    if(existing)controls.append(btn('Load latest',async()=>{
      if(!confirm('Replace this form with the latest saved deck?'))return;
      try{const {deck}=await api('GET','/decks/'+existing.id);editDeck(deck);}
      catch(err){errors.textContent=err.message;}
    }));
    form.append(controls);
    form.onsubmit=async e=>{
      e.preventDefault();errors.textContent='';
      const cards=[...rows.children].map(r=>({id:r.cardId,term:r.termInput.value.trim(),definition:r.answerInput.value.trim()}));
      if(cards.length>300||cards.some(c=>!c.term||!c.definition)){errors.textContent='Use up to 300 complete cards.';return;}
      const data={title:title.value.trim(),subject:sub.value.trim(),cards};
      if(!data.title||(creating&&!creator.value.trim())){errors.textContent='Enter a title and creator name.';return;}
      let deckId=existing?.id,key=existing?owner(existing.id):'';
      try {
        if(creating){deckId=id();key=secret();write(ownerPrefix+deckId,key);data.id=deckId;data.creator=creator.value.trim();}
        else data.revision=existing.revision;
        submit.disabled=true;
        const {deck}=await api(creating?'POST':'PUT',creating?'/decks':'/decks/'+deckId,data,key);
        if(creating)write(prefix+'name',data.creator);
        dialog.close();current=deck;view='deck';session=null;
        history.pushState({},'','?deck='+deck.id);renderDeck();flash(creating?'Deck published.':'Changes saved.');
      }catch(err){errors.textContent=err.message;submit.disabled=false;}
    };
    openDialog(creating?(copy?'Copy into a new public deck':'Create a public deck'):'Edit deck',form);
  }
  function mastered(deckId,cardId,value) {
    progress[deckId] ||= {};
    progress[deckId][cardId]=value;
    try{write(progressKey,progress);}catch(err){showError(err);}
  }
  function startStudy(deck,kind,cards=deck.cards) {
    if(!cards.length){flash('Add cards before studying.',true);return;}
    if(kind==='mc'&&new Set(cards.map(c=>c.definition.toLowerCase())).size<4) {
      flash('Multiple choice needs four different answers.',true);return;
    }
    view='study';
    session={deck,kind,cards:shuffle(cards),index:0,flipped:false,answered:false,score:0,missed:[],marks:{},hint:false};
    if(kind==='mc')makeChoices();
    renderStudy();
  }
  function makeChoices() {
    const c=session.cards[session.index],seen=new Set([c.definition.toLowerCase()]),others=[];
    for(const x of shuffle(session.cards)) {
      const k=x.definition.toLowerCase();if(seen.has(k))continue;
      seen.add(k);others.push(x.definition);if(others.length===3)break;
    }
    session.choices=shuffle([c.definition,...others]);
  }
  function grade(ok) {
    if(session.answered)return;
    session.answered=true;session.correct=ok;
    if(ok)session.score++;else session.missed.push(session.cards[session.index]);
    mastered(session.deck.id,session.cards[session.index].id,ok);tone(ok);renderStudy();
  }
  function advance() {
    if(session.index+1>=session.cards.length){renderResults();return;}
    session.index++;session.answered=false;session.flipped=false;session.hint=false;
    if(session.kind==='mc')makeChoices();
    renderStudy();
  }
  function markFlash(ok) {
    const c=session.cards[session.index];
    mastered(session.deck.id,c.id,ok);session.marks[c.id]=ok;
    session.score=Object.values(session.marks).filter(Boolean).length;
    session.missed=session.cards.filter(x=>session.marks[x.id]===false);
    if(ok)tone(true);
    advance();
  }
  function closeStudy() {const id=session.deck.id;session=null;goDeck(id,false);}
  function oneTypo(a,b) {
    if(Math.abs(a.length-b.length)>1)return false;
    let prev=Array.from({length:b.length+1},(_,i)=>i);
    for(let i=1;i<=a.length;i++){
      const row=[i];for(let j=1;j<=b.length;j++)row[j]=Math.min(row[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
      prev=row;
    }
    return prev[b.length]<=1;
  }
  function renderStudy() {
    const s=session,c=s.cards[s.index];
    window.studyCoins.study(s.deck,c);
    const title=s.kind==='flash'?'Flip flashcards':s.kind==='mc'?'Multiple choice':'Type & spell';
    const panel=el('section',{class:'panel'},el('div',{class:'row'},el('div',{},p(title,'eyebrow'),el('h2',{},s.deck.title)),
      btn('Exit study',closeStudy)),p('Card '+(s.index+1)+' of '+s.cards.length+' · '+(progress[s.deck.id]?.[c.id]?'Mastered':'Practice'),'muted'),
      el('div',{class:'track'},el('i',{style:'width:'+Math.round(s.index/s.cards.length*100)+'%'})));
    if(s.kind==='flash') {
      const flip=()=>{s.flipped=!s.flipped;tone();renderStudy();};
      const card=btn(s.flipped?c.definition:c.term,flip,'study-card');
      card.replaceChildren(el('strong',{},s.flipped?c.definition:c.term),el('small',{},'Tap to flip'));
      let startX=null;
      card.addEventListener('touchstart',e=>{startX=e.changedTouches[0].clientX;},{passive:true});
      card.addEventListener('touchend',e=>{
        if(startX==null)return;const dx=e.changedTouches[0].clientX-startX;startX=null;
        if(Math.abs(dx)>65){s.index=(s.index+(dx<0?1:-1)+s.cards.length)%s.cards.length;s.flipped=false;renderStudy();}
      },{passive:true});
      panel.append(card,el('div',{class:'actions'},
        btn('Previous',()=>{s.index=(s.index-1+s.cards.length)%s.cards.length;s.flipped=false;renderStudy();}),
        btn('Needs practice',()=>markFlash(false)),
        btn('Mastered',()=>markFlash(true),'primary'),
        btn('Next',()=>{s.index=(s.index+1)%s.cards.length;s.flipped=false;renderStudy();})),
        p('Use Space to flip and arrow keys to move.','muted section'));
    } else if(s.kind==='mc') {
      panel.append(el('div',{class:'study-card'},el('strong',{},c.term)),
        el('div',{class:'choices'},s.choices.map(choice=>btn(choice,()=>{s.selected=choice;grade(choice===c.definition);},
          s.answered?(choice===c.definition?'correct':choice===s.selected?'wrong':''):'',s.answered))));
      if(s.answered)panel.append(p(s.correct?'Correct!':'Correct answer: '+c.definition,'section'),
        btn(s.index===s.cards.length-1?'See results':'Next question',advance,'primary'));
    } else {
      panel.append(el('div',{class:'study-card'},el('strong',{},c.definition)));
      if(!s.answered) {
        const input=el('input',{required:true,placeholder:'Type the term',autocomplete:'off'});
        const ignore=el('input',{type:'checkbox',checked:true,style:'width:auto'});
        const forgive=el('input',{type:'checkbox',style:'width:auto'});
        const form=el('form',{},field('Your answer',input),
          el('label',{},ignore,' Ignore letter case'),el('br'),el('label',{},forgive,' Allow one typo'),el('br'),
          el('button',{type:'submit',class:'primary'},'Check answer'));
        const hint=btn(s.hint?'Hint: '+c.term[0]+'…':'Hint',()=>{s.hint=true;hint.textContent='Hint: '+c.term[0]+'…';});
        form.append(hint);
        form.onsubmit=e=>{
          e.preventDefault();let a=input.value.trim().replace(/\s+/g,' '),b=c.term.trim().replace(/\s+/g,' ');
          if(ignore.checked){a=a.toLowerCase();b=b.toLowerCase();}
          grade(a===b||(forgive.checked&&!!a&&oneTypo(a,b)));
        };
        panel.append(form);setTimeout(()=>input.focus(),0);
      }else panel.append(p(s.correct?'Correct!':'Correct answer: '+c.term),
        btn(s.index===s.cards.length-1?'See results':'Next question',advance,'primary'));
    }
    app.replaceChildren(panel);
  }
  function renderResults() {
    const s=session;
    app.replaceChildren(el('section',{class:'panel'},p('STUDY COMPLETE','eyebrow'),
      el('h1',{},s.score+' / '+s.cards.length),p(s.missed.length?s.missed.length+' cards to practice.':'All answers correct!','muted'),
      el('div',{class:'actions'},...(s.missed.length?[btn('Study missed cards',()=>startStudy(s.deck,
        s.kind==='mc'&&new Set(s.missed.map(c=>c.definition.toLowerCase())).size<4?'type':s.kind,s.missed),'primary')]:[]),
        btn('Back to deck',closeStudy))));
  }
  addEventListener('keydown',e=>{
    if(dialog.open||view!=='study'||session?.kind!=='flash'||e.target.matches('input,textarea,button'))return;
    if(e.code==='Space'){e.preventDefault();session.flipped=!session.flipped;tone();renderStudy();}
    else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();session.index=(session.index+(e.key==='ArrowRight'?1:-1)+session.cards.length)%session.cards.length;
      session.flipped=false;renderStudy();
    }
  });
  addEventListener('popstate',()=>{
    const deckId=new URL(location.href).searchParams.get('deck');
    if(deckId)goDeck(deckId,false);else goLibrary(false);
  });
  async function refreshVisible() {
    if(document.hidden||dialog.open||view==='study')return;
    if(view==='library')await refreshLibrary();
    else if(view==='deck'&&current) {
      const id=current.id;
      try{
        const {deck}=await api('GET','/decks/'+id);
        if(view==='deck'&&current?.id===id&&!dialog.open&&deck.revision!==current.revision){
          current=deck;renderDeck();flash('Deck updated.');
        }
      }catch{}
    }
  }
  setInterval(refreshVisible,30000);
  document.addEventListener('visibilitychange',refreshVisible);
  if(!base) {
    banner.hidden=false;banner.textContent='Local preview. Changes stay in this browser until the owner connects the sharing service.';
  }
  document.querySelector('#newDeck').onclick=()=>editDeck();
  const initial=new URL(location.href).searchParams.get('deck');
  if(initial)goDeck(initial,false);else goLibrary(false);
})();


(() => {
  'use strict';
  const key='study-nook-wheel-v1';
  const personalHash='42c73c0e281e3cfeedc989d3b05289a36ff6f5866e1693a7f952561afb734e2f';
  const pets=['unicorn','platypus','narwhal','axolotl','octopus','komodo','kiwi'];
  const petNames={unicorn:'Unicorn',platypus:'Platypus',narwhal:'Narwhal',axolotl:'Axolotl',octopus:'Octopus',komodo:'Komodo Dragon',kiwi:'Kiwi'};
  const colors=[
    ['Cherry Blossom Pink','#b13e76','#fbe5f0'],['Peach Sorbet','#ac512f','#ffeadc'],
    ['Electric Lavender','#7042b5','#eee4ff'],['Ocean Glass','#087785','#d8f5f2'],
    ['Buttercream','#87620b','#fff3c8'],['Frosted Periwinkle','#495bb4','#e5eaff'],
    ['Coral Glow','#ae423e','#ffe2da'],['Mint Opal','#14765b','#daf7e9']
  ];
  let data;
  try{data=JSON.parse(localStorage.getItem(key));}catch{}
  if(!data||!Array.isArray(data.pets)||!Array.isArray(data.colors)||!Array.isArray(data.games))
    data={pets:[],colors:[],games:[],credits:0,day:'',theme:-1,avatar:'fox',offer:null};
  const save=()=>{try{localStorage.setItem(key,JSON.stringify(data));}catch{}};
  const el=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;if(text)n.textContent=text;return n;};
  const btn=(text,fn,cls='')=>{const b=el('button',cls,text);b.type='button';b.onclick=fn;return b;};
  function theme(){
    const root=document.documentElement,c=colors[data.theme];
    if(!c){for(const p of ['--green','--tint','--bg','--line','--ink','--muted','--theme-soft','--theme-deep'])root.style.removeProperty(p);return;}
    for(const [p,v] of Object.entries({'--green':c[1],'--tint':c[2],'--bg':'color-mix(in srgb, '+c[2]+' 42%, white)',
      '--line':'color-mix(in srgb, '+c[1]+' 22%, white)','--ink':'color-mix(in srgb, '+c[1]+' 30%, #172331)',
      '--muted':'color-mix(in srgb, '+c[1]+' 30%, #465361)','--theme-soft':c[2],'--theme-deep':c[1]}))root.style.setProperty(p,v);
  }
  const art={
    unicorn:'<path d="M18 43 Q8 24 23 16 Q40 8 49 26 L57 38 49 48 33 47 29 59 15 59Z" fill="#f4d9f2"/><path d="M21 18 Q8 23 13 46 L22 51 25 30 33 18Z" fill="#b26de0"/><path d="M37 18 40 2 46 21Z" fill="#f4bc57"/><path d="M24 19 22 7 31 17" fill="#f4d9f2"/><circle cx="43" cy="30" r="3" fill="#473451"/>',
    platypus:'<ellipse cx="29" cy="39" rx="23" ry="18" fill="#53b4ac"/><path d="M12 39 Q0 31 3 50 L18 51Z" fill="#318b91"/><circle cx="43" cy="28" r="15" fill="#65c5b8"/><path d="M46 32 Q62 28 65 37 Q57 44 43 39Z" fill="#f3a66c"/><circle cx="47" cy="25" r="3" fill="#263e56"/><path d="M22 52l-7 7 15-3" fill="#f3a66c"/>',
    narwhal:'<path d="M9 42 Q12 17 36 18 Q58 18 58 40 Q49 58 24 52 L7 58 12 47 2 41Z" fill="#7ab9e9"/><path d="M44 21 65 3 53 29Z" fill="#ffe0a2"/><path d="M18 44 Q36 55 51 43" fill="none" stroke="#c8e9fb" stroke-width="7"/><circle cx="45" cy="33" r="3" fill="#263e56"/><path d="M28 48l-5 13 14-10" fill="#5798d5"/>',
    axolotl:'<g stroke="#ee659b" stroke-width="6" stroke-linecap="round"><path d="M19 26 7 16m11 17L4 31m15 9L7 47m42-21 12-10m-11 17 14-2m-15 9 12 7"/></g><ellipse cx="34" cy="35" rx="23" ry="20" fill="#f6a6c8"/><circle cx="25" cy="33" r="3" fill="#44324c"/><circle cx="43" cy="33" r="3" fill="#44324c"/><path d="M28 42q6 7 12 0" fill="none" stroke="#b64b78" stroke-width="3"/>',
    octopus:'<path d="M13 34 Q8 10 34 9 Q60 10 55 35 L62 52 Q60 63 50 53 Q45 67 36 53 Q29 65 21 53 Q10 64 5 53Z" fill="#aa76e3"/><circle cx="25" cy="30" r="4" fill="#372456"/><circle cx="43" cy="30" r="4" fill="#372456"/><path d="M29 39q5 7 10 0" fill="none" stroke="#6b3e9d" stroke-width="3"/>',
    komodo:'<path d="M4 49 Q13 41 25 38 Q29 17 50 19 L62 26 65 35 54 40 43 39 34 51 17 55Z" fill="#53a88c"/><path d="M26 36 31 22 36 30 41 17 46 25" fill="#287965"/><path d="M34 42l-6 15 14-4m3-13 3 13 12-1" fill="#388e77"/><circle cx="52" cy="27" r="3" fill="#273b49"/><path d="M57 36l9 2-4 3" fill="none" stroke="#ed7192" stroke-width="2"/>',
    kiwi:'<ellipse cx="33" cy="36" rx="23" ry="22" fill="#d4a255"/><path d="M49 31 66 39 48 36Z" fill="#f2b96c"/><circle cx="43" cy="28" r="3.5" fill="#3e3544"/><path d="M23 54l-2 8m17-7 3 7" stroke="#c9853d" stroke-width="4"/><path d="M17 29q9-9 16-3m-19 9q9-9 16-3" fill="none" stroke="#b47d3c" stroke-width="3"/>'
  };
  function icon(a,size=42){
    if(!art[a])return null;
    const n=el('span','animal-avatar wheel-pet');n.style.width=size+'px';n.style.height=size+'px';
    n.innerHTML='<svg viewBox="0 0 68 68" aria-hidden="true">'+art[a]+'</svg>';return n;
  }
  const today=()=>{const d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();};
  const nextPet=()=>pets.find(p=>!data.pets.includes(p));
  function nextColor(){
    if(data.offer!=null&&!data.colors.includes(data.offer))return data.offer;
    const left=colors.map((_,i)=>i).filter(i=>!data.colors.includes(i));
    if(!left.length)return null;
    data.offer=left.includes(0)?0:left[Math.floor(Math.random()*left.length)];save();return data.offer;
  }
  function finished(id){
    if(id&&!data.games.includes(id)){data.games.push(id);data.credits++;save();}
  }
  let modal,angle=0,spinning=false,result='';
  function open(){
    if(!modal){modal=el('dialog','wheel-modal');modal.setAttribute('aria-label','Prize wheel');document.body.append(modal);}
    if(!modal.open)modal.showModal();draw();
  }
  function interior(){
    if(!modal){modal=el('dialog','wheel-modal');modal.setAttribute('aria-label','Interior colors');document.body.append(modal);}
    if(!modal.open)modal.showModal();drawInterior();
  }
  function header(title){
    modal.replaceChildren();
    const h=el('div','wheel-head');h.append(el('h2','',title),window.studyCoins.badge(),btn('Close',()=>modal.close()));modal.append(h);
  }
  function drawInterior(){
    header('Interior');
    modal.append(el('p','','Choose your Study Nook colors.'));
    const list=el('div','wheel-colors');
    for(const i of [-1,...data.colors]){
      const name=i===-1?'Original green':colors[i][0],b=btn(name+(data.theme===i?' ✓':''),()=>{data.theme=i;save();theme();drawInterior();},'wheel-color');
      b.style.setProperty('--swatch',i===-1?'#28664e':colors[i][1]);list.append(b);
    }
    modal.append(list);
    if(!data.colors.length)modal.append(el('p','','Win an interior unlock on the wheel to add more colors.'));
  }
  function prizes(){
    const pet=nextPet(),color=nextColor();
    return [
      pet?{label:petNames[pet],art:()=>icon(pet,52),kind:'pet',value:pet}:{label:'20 coins',kind:'coins',value:20},
      {label:'20 coins',kind:'coins',value:20},{label:'100 coins',kind:'coins',value:100},
      color!==null?{label:colors[color][0],art:()=>{const n=el('span','wheel-swatch');n.style.background=colors[color][1];return n;},kind:'color',value:color}:
        {label:'20 coins',kind:'coins',value:20},
      {label:'10 coins',kind:'coins',value:10},{label:'5 coins',kind:'coins',value:5}
    ];
  }
  function draw(){
    header('Prize wheel');
    const limit=data.personal?5:1;
    const used=data.day===today()?(data.dailyUsed??1):0;
    const daily=Math.max(0,limit-used),available=daily+data.credits;
    modal.append(el('p','','Daily spins left: '+daily+' / '+limit+' · Game spins: '+data.credits));
    const frame=el('div','wheel-frame'),pointer=el('div','wheel-pointer','▼'),wheel=el('div','prize-wheel');
    const list=prizes(),tints=['#ffd0e4','#cce7ff','#ffdf9d','#d9c7ff','#a9ebd7','#ffe2b9'];
    wheel.style.background='conic-gradient('+tints.map((c,i)=>c+' '+i*60+'deg '+(i+1)*60+'deg').join(',')+')';
    wheel.style.transform='rotate('+angle+'deg)';
    list.forEach((p,i)=>{
      const pos=el('div','wheel-segment');pos.style.setProperty('--a',(i*60+30)+'deg');
      const inner=el('div','wheel-segment-inner');
      if(p.art)inner.append(p.art());else inner.append(el('strong','wheel-coin','🪙'));
      inner.append(el('small','',p.label));pos.append(inner);wheel.append(pos);
    });
    frame.append(wheel,pointer);modal.append(frame);
    const status=el('p','wheel-status',result);status.setAttribute('role','status');
    const spin=btn(available?'Spin!':'No spins available',()=>{
      if(spinning)return;
      const bytes=crypto.getRandomValues(new Uint32Array(1)),i=Math.floor(bytes[0]/4294967296*6),p=list[i];
      if(daily){data.day=today();data.dailyUsed=used+1;}else data.credits--;
      if(p.kind==='pet'){data.pets.push(p.value);result='Unlocked '+petNames[p.value]+'! Choose it under Special in game setup.';}
      else if(p.kind==='color'){data.colors.push(p.value);data.offer=null;result='Unlocked '+colors[p.value][0]+'! Choose it in Interior.';}
      else {window.studyCoins.credit('wheel:'+crypto.randomUUID(),p.value);result='You won '+p.value+' coins!';}
      save();spinning=true;
      angle=Math.ceil(angle/360)*360+360*5+(360-(i*60+30));
      wheel.classList.add('spinning');wheel.style.transform='rotate('+angle+'deg)';
      spin.disabled=true;status.textContent='Spinning…';
      setTimeout(()=>{spinning=false;if(modal.open)draw();},3100);
    },'wheel-action');
    spin.disabled=!available||spinning;
    modal.append(spin,status,btn('Interior',drawInterior));
    if(!data.personal){
      const details=el('details','wheel-access'),summary=el('summary','','Personal access');
      const form=el('form'),input=el('input');input.type='password';input.placeholder='Private activation code';input.autocomplete='off';input.required=true;
      const submit=el('button','','Activate 5 daily spins');submit.type='submit';
      const message=el('p','');message.setAttribute('role','status');
      form.append(input,submit,message);
      form.onsubmit=async e=>{
        e.preventDefault();
        try{
          const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input.value.trim()));
          const hash=[...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('');
          if(hash!==personalHash){message.textContent='That code did not match.';return;}
          data.personal=true;save();result='Personal access activated. You have up to 5 daily spins.';draw();
        }catch{message.textContent='Could not activate personal access in this browser.';}
      };
      details.append(summary,form);modal.append(details);
    }
  }
  window.studyWheel={
    open,interior,finished,icon,petNames,
    specials(){return [...data.pets];},
    equipped(){return data.avatar;},
    equip(a){if(['fox','bear','cat','bunny','panda','owl','frog','penguin',...data.pets].includes(a)){data.avatar=a;save();}}
  };
  theme();
  const nav=document.querySelector('.top nav');
  nav.insertBefore(btn('Wheel',open,'primary'),nav.firstChild);
  nav.insertBefore(btn('Interior',interior,'quiet'),nav.firstChild);
})();



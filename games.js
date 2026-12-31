(() => {
  'use strict';
  const dialog=document.querySelector('#gameDialog'),base=String(window.STUDY_API_URL||'').replace(/\/$/,'');
  const animals=['fox','bear','cat','bunny','panda','owl','frog','penguin'];
  let socket=null,state=null,animal=window.studyWheel.equipped(),nickname='',musicOn=false,audio=null,musicTimer=null,beat=0;
  let submittedRound=0,closing=false,screen='menu';
  function node(tag,cls='',text='') {
    const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;
  }
  function button(text,fn,cls='') {
    const b=node('button','game-btn '+cls,text);b.type='button';b.onclick=fn;return b;
  }
  function avatar(a,size=42) {
    const special=window.studyWheel.icon(a,size);if(special)return special;
    const wrap=node('span','animal-avatar');wrap.style.width=size+'px';wrap.style.height=size+'px';
    const portraits={
      panda:'<g fill="#303346"><circle cx="15" cy="15" r="9"/><circle cx="53" cy="15" r="9"/></g><ellipse cx="34" cy="37" rx="26" ry="24" fill="#fff8eb"/><g fill="#414354"><ellipse cx="23" cy="34" rx="8" ry="11" transform="rotate(25 23 34)"/><ellipse cx="45" cy="34" rx="8" ry="11" transform="rotate(-25 45 34)"/></g><g fill="white"><circle cx="24" cy="33" r="3"/><circle cx="44" cy="33" r="3"/></g><path d="M30 44 Q34 49 38 44Z" fill="#303346"/>',
      owl:'<path d="M8 28 10 6 25 18 Q34 13 43 18 L58 6 60 30 Q65 60 34 63 Q3 60 8 28Z" fill="#9871c9"/><g fill="#f9e6b8"><circle cx="22" cy="33" r="13"/><circle cx="46" cy="33" r="13"/></g><g fill="#30304a"><circle cx="23" cy="33" r="6"/><circle cx="45" cy="33" r="6"/></g><path d="M29 43 39 43 34 51Z" fill="#e9a63e"/><path d="M23 53l4 4 4-4m6 0 4 4 4-4" fill="none" stroke="#e3caff" stroke-width="2"/>',
      penguin:'<ellipse cx="34" cy="35" rx="25" ry="29" fill="#416f9e"/><path d="M34 24 Q22 11 15 30 Q9 55 34 60 Q59 55 53 30 Q46 11 34 24Z" fill="#e8f6ff"/><g fill="#24364d"><circle cx="23" cy="32" r="3.5"/><circle cx="45" cy="32" r="3.5"/></g><path d="M28 40 40 40 34 47Z" fill="#efab46"/><ellipse cx="16" cy="42" rx="5" ry="3" fill="#f3a4b2"/><ellipse cx="52" cy="42" rx="5" ry="3" fill="#f3a4b2"/>'
    };
    if(portraits[a]){wrap.innerHTML='<svg viewBox="0 0 68 68" aria-hidden="true">'+portraits[a]+'</svg>';return wrap;}
    const colors={fox:'#f39b56',bear:'#ad795a',cat:'#edb75f',bunny:'#e8a9ca',panda:'#f2ede4',owl:'#b99be5',frog:'#8dcc78',penguin:'#8bb9e0'};
    const c=colors[a]||colors.fox,ear=a==='bunny'?'<ellipse cx="24" cy="15" rx="6" ry="15"/><ellipse cx="44" cy="15" rx="6" ry="15"/>':
      ['fox','cat'].includes(a)?'<path d="M10 27 9 5 28 18 40 18 59 5 58 28Z"/>':
      a==='frog'?'<circle cx="19" cy="19" r="10"/><circle cx="49" cy="19" r="10"/>':
      '<circle cx="15" cy="20" r="10"/><circle cx="53" cy="20" r="10"/>';
    const dark=['panda','penguin','owl'].includes(a);
    wrap.innerHTML='<svg viewBox="0 0 68 68" aria-hidden="true"><g fill="'+c+'">'+ear+'<ellipse cx="34" cy="38" rx="26" ry="24"/></g>'+
      (dark?'<ellipse cx="23" cy="35" rx="9" ry="11" fill="#42445b"/><ellipse cx="45" cy="35" rx="9" ry="11" fill="#42445b"/>':'')+
      (a==='fox'?'<path d="M10 39 Q23 60 34 58 Q48 59 58 39 Q45 42 34 49 Q20 41 10 39" fill="#fff0db"/>':'')+
      '<g fill="'+(dark?'#fff':'#263347')+'"><circle cx="23" cy="35" r="3.5"/><circle cx="45" cy="35" r="3.5"/></g>'+
      '<path d="M29 45 Q34 51 39 45" fill="none" stroke="#553c48" stroke-width="2.5" stroke-linecap="round"/>'+
      '<circle cx="15" cy="43" r="4" fill="#f38e9f" opacity=".65"/><circle cx="53" cy="43" r="4" fill="#f38e9f" opacity=".65"/></svg>';
    return wrap;
  }
  function note(freq,duration=.12,volume=.035) {
    if(!audio||audio.state!=='running')return;
    const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime;
    o.type='sine';o.frequency.value=freq;g.gain.setValueAtTime(0,t);
    g.gain.linearRampToValueAtTime(volume,t+.015);g.gain.exponentialRampToValueAtTime(.001,t+duration);
    o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+duration+.02);
  }
  function toggleMusic() {
    if(musicOn){stopMusic();return;}
    try {
      audio ||= new (window.AudioContext||window.webkitAudioContext)();audio.resume();musicOn=true;
      const melody=[523,0,659,784,0,659,587,0,523,0,440,523,0,587,659,0];
      const tick=()=>{const f=melody[beat++%melody.length];if(f)note(f,.2,.025);if(beat%4===1)note(262,.3,.014);};
      tick();musicTimer=setInterval(tick,240);
    }catch{musicOn=false;}
    renderCurrent();
  }
  function stopMusic(){clearInterval(musicTimer);musicTimer=null;musicOn=false;renderCurrent();}
  function shell(title,sub='') {
    dialog.replaceChildren();
    const head=node('div','game-head'),left=node('div');
    left.append(node('div','game-kicker','STUDY ARCADE'),node('h2','',title));
    const tools=node('div','game-tools');
    tools.append(window.studyCoins.badge(),button(musicOn?'♫ Music on':'♫ Music off',toggleMusic),button('Close',()=>dialog.close()));
    head.append(left,tools);dialog.append(head);
    if(sub)dialog.append(node('p','game-sub',sub));
  }
  function menu() {
    screen='menu';shell('Choose a study game','Pick a game to play together.');
    const tile=node('div','game-tile');tile.append(node('div','game-spark','✦'),node('h3','','Quickfire Friends'),
      node('p','','Race to 100 coins with animal teammates and study questions.'),
      button('Play Quickfire',()=>lobby(),'accent'));dialog.append(tile);
    const memory=node('div','game-tile');
    memory.append(node('h3','','Memory Pairs'),node('p','','Match terms to their definitions. Requires 100 coins; coins are not spent.'),
      button(window.studyCoins.balance()>=100?'Play Memory Pairs':'Unlock at 100 coins',memoryDecks,'accent'));
    memory.lastChild.disabled=window.studyCoins.balance()<100;dialog.append(memory);
  }
  async function memoryDecks() {
    if(window.studyCoins.balance()<100)return;
    screen='memory-decks';shell('Memory Pairs','Choose a deck to match.');
    const list=node('div','game-decks','Loading decks…');dialog.append(list,button('Back',menu));
    try {
      const r=await fetch(base+'/decks'),data=await r.json();if(!r.ok)throw Error(data.error||'Could not load decks.');
      if(screen!=='memory-decks')return;
      list.replaceChildren();
      for(const d of data.decks.filter(d=>d.cardCount>=2))list.append(button(d.title,()=>memoryStart(d.id)));
      if(!list.children.length)list.textContent='A deck needs at least two cards.';
    }catch(e){list.textContent=e.message;}
  }
  async function memoryStart(id) {
    screen='memory-loading';shell('Memory Pairs','Loading cards…');
    try {
      const r=await fetch(base+'/decks/'+id),data=await r.json();if(!r.ok)throw Error(data.error||'Could not load deck.');
      if(screen!=='memory-loading')return;
      const cards=data.deck.cards.slice(0,8),tiles=[];
      if(cards.length<2)throw Error('Choose a deck with at least two cards.');
      cards.forEach((c,i)=>{tiles.push({i,text:c.term},{i,text:c.definition});});
      for(let i=tiles.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[tiles[i],tiles[j]]=[tiles[j],tiles[i]];}
      const gameId=crypto.randomUUID(),matched=new Set();let first=null,second=null,locked=false;
      function draw() {
        if(screen!=='memory')return;
        shell('Memory Pairs',matched.size+' of '+cards.length+' pairs matched');
        const grid=node('div','memory-grid');
        tiles.forEach((t,i)=>{
          const visible=matched.has(t.i)||i===first||i===second;
          const b=button(visible?t.text:'✦',()=>{
            if(locked||matched.has(t.i)||i===first)return;
            if(first===null){first=i;draw();return;}
            second=i;locked=true;draw();
            setTimeout(()=>{
              if(screen!=='memory'||!dialog.open)return;
              if(tiles[first].i===tiles[second].i)matched.add(t.i);
              first=null;second=null;locked=false;
              if(matched.size===cards.length){
                window.studyWheel.finished('memory:'+gameId);screen='memory-done';
                shell('Pairs complete!','You matched every pair.');
                dialog.append(button('Spin the Wheel',()=>window.studyWheel.open(),'accent'),button('Back to games',menu));return;
              }
              draw();
            },750);
          },'choice');b.disabled=matched.has(t.i);grid.append(b);
        });dialog.append(grid,button('Back to games',menu));
      }
      screen='memory';draw();
    }catch(e){shell('Memory Pairs',e.message);dialog.append(button('Back',menu));}
  }
  function lobby() {
    screen='setup';shell('Quickfire Friends','Choose your animal, then host a game or join a friend.');
    const name=node('input','game-input');name.placeholder='Your player name';name.maxLength=24;name.value=nickname;
    name.oninput=()=>nickname=name.value;
    dialog.append(name,node('p','game-label','Choose your animal'));
    const grid=node('div','animal-grid');
    function draw() {
      grid.replaceChildren();
      function choice(a,label=a) {
        const b=button('',()=>{animal=a;window.studyWheel.equip(a);draw();},'animal-choice '+(animal===a?'selected':''));
        b.setAttribute('aria-label',a);b.setAttribute('aria-pressed',String(animal===a));
        b.append(avatar(a,54),node('small','',label));return b;
      }
      for(const a of animals)grid.append(choice(a));
      const specials=window.studyWheel.specials();
      if(specials.length){grid.append(node('strong','special-heading','Special'));for(const a of specials)grid.append(choice(a,window.studyWheel.petNames[a]));}
    }
    draw();dialog.append(grid);
    const error=node('p','game-error');error.setAttribute('role','alert');
    const check=()=>{nickname=name.value.trim();if(!nickname){error.textContent='Enter your player name first.';name.focus();return false;}return true;};
    const code=node('input','game-input');code.placeholder='Room code';code.maxLength=6;code.autocapitalize='characters';
    const row=node('div','game-actions');
    row.append(button('Host a game',()=>{if(check())chooseDeck();},'accent'));
    dialog.append(row,node('p','game-label','Joining a friend?'),code,
      button('Join room',()=>{if(!check())return;const c=code.value.trim().toUpperCase();
        if(!/^[A-Z2-9]{6}$/.test(c)){error.textContent='Enter the six-character room code.';return;}connect(c);},'accent'),
      error,button('Back to games',menu));
  }
  async function chooseDeck() {
    screen='decks';shell('Choose a deck','Everyone will play from the same public deck.');
    const list=node('div','game-decks','Loading decks…');dialog.append(list,button('Back',lobby));
    if(!base){list.textContent='Connect the sharing service to play multiplayer.';return;}
    try {
      const r=await fetch(base+'/decks'),data=await r.json();if(!r.ok)throw Error(data.error||'Could not load decks.');
      if(screen!=='decks')return;
      list.replaceChildren();
      for(const d of data.decks.filter(d=>d.cardCount>0))list.append(button(d.title+' · '+d.cardCount+' cards',()=>create(d.id)));
      if(!list.children.length)list.textContent='Create a deck with cards first.';
    }catch(e){list.textContent=e.message||'Could not load decks.';}
  }
  async function create(deckId) {
    screen='creating';shell('Creating room','Getting your game ready…');
    try {
      const r=await fetch(base+'/game/rooms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({deckId})});
      const data=await r.json();if(!r.ok)throw Error(data.error||'Could not create room.');
      if(dialog.open)connect(data.code);
    }catch(e){if(dialog.open){shell('Could not create room',e.message);dialog.append(button('Back',lobby));}}
  }
  function send(msg){if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify(msg));}
  function connect(code) {
    if(!base){shell('Sharing unavailable');dialog.append(button('Back',lobby));return;}
    if(socket){closing=true;socket.close();socket=null;}
    closing=false;state=null;submittedRound=0;screen='connecting';shell('Joining room','Connecting to '+code+'…');
    const ws=new WebSocket(base.replace(/^http/,'ws')+'/game/rooms/'+code);socket=ws;
    ws.onopen=()=>send({type:'join',name:nickname,avatar:animal});
    ws.onmessage=e=>{
      if(ws!==socket)return;
      let m;try{m=JSON.parse(e.data);}catch{return;}
      if(m.type==='state'){
        if(m.phase==='finished'&&m.roomId)window.studyWheel.finished(m.roomId);
        if((m.phase==='board'||m.phase==='finished')&&m.answeredBy===m.you&&m.roomId)
          window.studyCoins.win(m.roomId,m.round);
        state=m;screen='live';state.code=code;renderCurrent();
      }
      else if(m.type==='wrong'){note(220,.2);showMessage('Not quite! Wait for the next question.');}
      else if(m.type==='error'){showMessage(m.message);if(!state){closing=true;ws.close();socket=null;dialog.append(button('Back',lobby));}}
    };
    ws.onclose=()=>{if(ws!==socket||closing)return;socket=null;state=null;
      if(dialog.open){screen='disconnected';shell('Connection closed','The room may have ended or the connection was lost.');dialog.append(button('Back to games',menu));}};
    ws.onerror=()=>{if(ws===socket)showMessage('Could not connect to the room. Check the code and try again.');};
  }
  function showMessage(text) {
    let n=dialog.querySelector('.game-error');if(!n){n=node('p','game-error');n.setAttribute('role','status');dialog.append(n);}n.textContent=text;
  }
  function board() {
    const box=node('div','game-board');box.append(node('h3','','Leaderboard'));
    state.players.forEach((p,i)=>{
      const row=node('div','game-rank');row.append(node('strong','rank-number',String(i+1)),avatar(p.avatar),node('span','rank-name',p.name+(p.id===state.you?' (you)':'')),node('strong','rank-score',p.score+' coins'));box.append(row);
    });return box;
  }
  function renderCurrent() {
    if(!dialog.open)return;
    if(screen!=='live'||!state) {
      if(screen==='menu')menu();else if(screen==='setup')lobby();
      return;
    }
    const host=state.host===state.you;
    if(state.phase==='lobby') {
      shell('Room lobby',state.title);
      dialog.append(node('div','room-code','Room code · '+state.code),node('p','game-sub','Share this code with your friends. At least two players are needed.'));
      dialog.append(board());if(host)dialog.append(button('Start game',()=>send({type:'start'}),'accent'));
      else dialog.append(node('p','game-sub','Waiting for the host to start…'));return;
    }
    if(state.phase==='question') {
      shell('Round '+state.round,state.title);
      const q=state.question,card=node('div','game-question');
      card.append(node('p','game-kicker',q.style==='choice'?'MULTIPLE CHOICE':'TYPE YOUR ANSWER'),node('h3','',q.prompt));
      function answer(value) {
        if(submittedRound===state.round)return;
        submittedRound=state.round;send({type:'answer',round:state.round,answer:value});
        card.append(node('p','game-sub','Answer sent.'));card.querySelectorAll('button,input').forEach(x=>x.disabled=true);
      }
      const choices=node('div','game-choices');
      function preview(o) {
        shell('Answer preview','Read the full answer before choosing.');
        dialog.append(node('div','answer-full',o),
          button('Choose this answer',()=>{answer(o);renderCurrent();},'accent'),
          button('Back to choices',renderCurrent));
      }
      q.options.forEach(o=>{
        const long=o.length>65||o.includes('\n');
        const b=button('',()=>long?preview(o):answer(o),'choice');
        b.append(node('span','answer-label',long?o.slice(0,65).trimEnd()+'…':o));
        if(long)b.setAttribute('aria-label','Preview full answer: '+o);
        choices.append(b);
      });
      card.append(choices);
      if(submittedRound===state.round){card.querySelectorAll('button,input').forEach(x=>x.disabled=true);card.append(node('p','game-sub','Waiting for the round to finish…'));}
      dialog.append(card);return;
    }
    const winner=state.players.find(p=>p.id===(state.winner||state.answeredBy));
    shell(state.phase==='finished'?'Winner!':'Round '+state.round+' results',winner?winner.name+(state.phase==='finished'?' reached 100 coins!':' answered first! +10 coins'):'No correct answer this round.');
    if(state.question)dialog.append(node('div','room-code','Answer · '+state.question.answer));
    dialog.append(board());
    if(state.phase==='board'&&host)dialog.append(button('Next question',()=>send({type:'next'}),'accent'));
    else if(state.phase==='board')dialog.append(node('p','game-sub','Waiting for the host to continue…'));
    else dialog.append(button('Spin the Wheel',()=>window.studyWheel.open(),'accent'),
      button('Back to games',()=>{if(socket){closing=true;socket.close();socket=null;}state=null;menu();}));
  }
  window.openStudyGames=()=>{screen='menu';state=null;dialog.showModal();menu();};
  document.querySelector('#games').onclick=window.openStudyGames;
  dialog.addEventListener('close',()=>{
    closing=true;if(socket){socket.close();socket=null;}state=null;screen='menu';
    clearInterval(musicTimer);musicTimer=null;musicOn=false;
  });
})();

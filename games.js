(() => {
  'use strict';
  const dialog=document.querySelector('#gameDialog'),base=String(window.STUDY_API_URL||'').replace(/\/$/,'');
  const animals=['fox','bear','cat','bunny','panda','owl','frog','penguin'];
  let socket=null,state=null,animal='fox',nickname='',musicOn=false,audio=null,musicTimer=null,beat=0;
  let submittedRound=0,closing=false,screen='menu';
  function node(tag,cls='',text='') {
    const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;
  }
  function button(text,fn,cls='') {
    const b=node('button','game-btn '+cls,text);b.type='button';b.onclick=fn;return b;
  }
  function avatar(a,size=42) {
    const wrap=node('span','animal-avatar');wrap.style.width=size+'px';wrap.style.height=size+'px';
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
    tools.append(button(musicOn?'♫ Music on':'♫ Music off',toggleMusic),button('Close',()=>dialog.close()));
    head.append(left,tools);dialog.append(head);
    if(sub)dialog.append(node('p','game-sub',sub));
  }
  function menu() {
    screen='menu';shell('Choose a study game','Pick a game to play together.');
    const tile=node('div','game-tile');tile.append(node('div','game-spark','✦'),node('h3','','Quickfire Friends'),
      node('p','','Race to 100 points with animal teammates and study questions.'),
      button('Play Quickfire',()=>lobby(),'accent'));dialog.append(tile);
  }
  function lobby() {
    screen='setup';shell('Quickfire Friends','Choose your animal, then host a game or join a friend.');
    const name=node('input','game-input');name.placeholder='Your player name';name.maxLength=24;name.value=nickname;
    name.oninput=()=>nickname=name.value;
    dialog.append(name,node('p','game-label','Choose your animal'));
    const grid=node('div','animal-grid');
    function draw() {
      grid.replaceChildren();
      for(const a of animals) {
        const b=button('',()=>{animal=a;draw();},'animal-choice '+(animal===a?'selected':''));
        b.setAttribute('aria-label',a);b.setAttribute('aria-pressed',String(animal===a));
        b.append(avatar(a,54),node('small','',a));grid.append(b);
      }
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
      if(m.type==='state'){state=m;screen='live';state.code=code;renderCurrent();}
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
      const row=node('div','game-rank');row.append(node('strong','rank-number',String(i+1)),avatar(p.avatar),node('span','rank-name',p.name+(p.id===state.you?' (you)':'')),node('strong','rank-score',p.score+' pts'));box.append(row);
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
      if(q.style==='choice') {
        const choices=node('div','game-choices');
        q.options.forEach(o=>choices.append(button(o,()=>answer(o),'choice')));card.append(choices);
      } else {
        const form=node('form','game-answer'),input=node('input','game-input');input.placeholder='Type your answer';input.required=true;
        const submit=node('button','game-btn accent','Submit');submit.type='submit';form.append(input,submit);
        form.onsubmit=e=>{e.preventDefault();if(input.value.trim())answer(input.value);};card.append(form);
      }
      if(submittedRound===state.round){card.querySelectorAll('button,input').forEach(x=>x.disabled=true);card.append(node('p','game-sub','Waiting for the round to finish…'));}
      dialog.append(card);return;
    }
    const winner=state.players.find(p=>p.id===(state.winner||state.answeredBy));
    shell(state.phase==='finished'?'Winner!':'Round '+state.round+' results',winner?winner.name+(state.phase==='finished'?' reached 100 points!':' answered first! +10 points'):'No correct answer this round.');
    if(state.question)dialog.append(node('div','room-code','Answer · '+state.question.answer));
    dialog.append(board());
    if(state.phase==='board'&&host)dialog.append(button('Next question',()=>send({type:'next'}),'accent'));
    else if(state.phase==='board')dialog.append(node('p','game-sub','Waiting for the host to continue…'));
    else dialog.append(button('Back to games',()=>{if(socket){closing=true;socket.close();socket=null;}state=null;menu();},'accent'));
  }
  window.openStudyGames=()=>{screen='menu';state=null;dialog.showModal();menu();};
  document.querySelector('#games').onclick=window.openStudyGames;
  dialog.addEventListener('close',()=>{
    closing=true;if(socket){socket.close();socket=null;}state=null;screen='menu';
    clearInterval(musicTimer);musicTimer=null;musicOn=false;
  });
})();

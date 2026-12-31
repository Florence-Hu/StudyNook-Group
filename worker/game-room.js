const avatars=['fox','bear','cat','bunny','panda','owl','frog','penguin','unicorn','platypus','narwhal','axolotl','octopus','komodo','kiwi'];
const normalize=s=>String(s).trim().toLowerCase().normalize('NFKC').replace(/\s+/g,' ');
function shuffle(a) {
  a=[...a];
  for(let i=a.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
export class GameRoom {
  constructor(ctx,env){this.ctx=ctx;this.env=env;this.queue=Promise.resolve();}
  async fetch(req) {
    if(new URL(req.url).pathname==='/init'&&req.method==='POST') {
      if(await this.ctx.storage.get('room'))return new Response('Exists',{status:409});
      const {title,cards}=await req.json();
      await this.ctx.storage.put('room',{roomId:crypto.randomUUID(),title,cards,players:[],phase:'lobby',round:0,host:null,order:[],question:null,winner:null});
      await this.ctx.storage.setAlarm(Date.now()+6*60*60*1000);
      return new Response('Created',{status:201});
    }
    if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket'||!await this.ctx.storage.get('room'))
      return new Response('Room not found',{status:404});
    if(this.ctx.getWebSockets().length>=16)return new Response('Room full',{status:429});
    const pair=new WebSocketPair(),client=pair[0],server=pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({id:null});
    return new Response(null,{status:101,webSocket:client});
  }
  run(fn){const next=this.queue.then(fn);this.queue=next.catch(()=>{});return next;}
  send(ws,msg){try{ws.send(JSON.stringify(msg));}catch{}}
  snapshot(r,id) {
    const q=r.question;
    return {type:'state',roomId:r.roomId,you:id,host:r.host,title:r.title,phase:r.phase,round:r.round,
      players:r.players.map(({id,name,avatar,score})=>({id,name,avatar,score})).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name)),
      question:q?{prompt:q.prompt,style:q.style,options:q.options,...(r.phase==='board'||r.phase==='finished'?{answer:q.answer}:{})}:null,
      winner:r.winner,answeredBy:r.answeredBy||null};
  }
  broadcast(r) {
    for(const ws of this.ctx.getWebSockets()) {
      const id=ws.deserializeAttachment()?.id;
      if(id)this.send(ws,this.snapshot(r,id));
    }
  }
  async question(r) {
    if(!r.order.length)r.order=shuffle(r.cards.map((_,i)=>i));
    const card=r.cards[r.order.shift()];
    const others=[...new Map(r.cards.filter(c=>normalize(c.definition)!==normalize(card.definition))
      .map(c=>[normalize(c.definition),c.definition])).values()];
    if(others.length<3)throw Error('This game needs four different answers.');
    r.question={prompt:card.term,answer:card.definition,style:'choice',
      options:shuffle([card.definition,...shuffle(others).slice(0,3)])};
    r.round++;r.phase='question';r.attempted=[];r.answeredBy=null;
  }
  async webSocketMessage(ws,message) {
    return this.run(async()=>{
      try {
        if(typeof message!=='string'||message.length>3000)throw Error('Invalid message.');
        const m=JSON.parse(message),r=await this.ctx.storage.get('room');
        if(!r)throw Error('Room expired.');
        let id=ws.deserializeAttachment()?.id;
        if(m.type==='join'&&!id) {
          if(r.phase!=='lobby')throw Error('This game has already started.');
          if(r.players.length>=12)throw Error('Room is full.');
          const name=String(m.name||'').trim().slice(0,24);
          if(!name||!avatars.includes(m.avatar))throw Error('Choose a name and animal.');
          if(r.players.some(p=>normalize(p.name)===normalize(name)))throw Error('That name is already in use.');
          id=crypto.randomUUID();ws.serializeAttachment({id});
          r.players.push({id,name,avatar:m.avatar,score:0});if(!r.host)r.host=id;
        } else {
          if(!id||!r.players.some(p=>p.id===id))throw Error('Join the room first.');
          if(m.type==='start'&&id===r.host&&r.phase==='lobby') {
            if(r.players.length<2)throw Error('Wait for at least one other player.');
            await this.question(r);
          } else if(m.type==='next'&&id===r.host&&r.phase==='board') {
            await this.question(r);
          } else if(m.type==='answer'&&r.phase==='question') {
            if(m.round!==r.round||r.attempted.includes(id))throw Error('This answer is no longer available.');
            r.attempted.push(id);
            const correct=typeof m.answer==='string'&&normalize(m.answer)===normalize(r.question.answer);
            if(correct) {
              const p=r.players.find(p=>p.id===id);p.score+=10;r.answeredBy=id;
              r.phase=p.score>=100?'finished':'board';if(r.phase==='finished')r.winner=id;
            } else {
              this.send(ws,{type:'wrong'});
              if(r.attempted.length>=r.players.length)r.phase='board';
            }
          } else throw Error('That action is unavailable.');
        }
        await this.ctx.storage.put('room',r);this.broadcast(r);
      } catch(e){this.send(ws,{type:'error',message:e.message||'Something went wrong.'});}
    });
  }
  async webSocketClose(ws,code){
    try{ws.close(code===1000?1000:1001,'Connection closed');}catch{}
    return this.leave(ws);
  }
  async webSocketError(ws){try{ws.close(1011,'Connection error');}catch{}return this.leave(ws);}
  async leave(ws) {
    return this.run(async()=>{
      const id=ws.deserializeAttachment()?.id;if(!id)return;
      ws.serializeAttachment({id:null});
      const r=await this.ctx.storage.get('room');if(!r)return;
      r.players=r.players.filter(p=>p.id!==id);
      if(r.host===id)r.host=r.players[0]?.id||null;
      if(!r.players.length){await this.ctx.storage.deleteAll();return;}
      if(r.phase==='question'&&r.attempted.length>=r.players.length)r.phase='board';
      await this.ctx.storage.put('room',r);this.broadcast(r);
    });
  }
  async alarm(){
    for(const ws of this.ctx.getWebSockets()){try{ws.close(1000,'Room expired');}catch{}}
    await this.ctx.storage.deleteAll();
  }
}

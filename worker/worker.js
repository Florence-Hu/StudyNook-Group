export {GameRoom} from './game-room.js';
const FILE='study-group-decks.json';
const MAX_BYTES=850000;
const enc=new TextEncoder(),dec=new TextDecoder();
let cache=null;
class Failure extends Error {
  constructor(message,status=400){super(message);this.status=status;}
}
function base64(bytes) {
  let s='';
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(s);
}
function unbase64(s) {return Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0));}
function hex(bytes){return [...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');}
async function keyHash(key) {
  if(!/^[a-f0-9]{64}$/.test(key||''))throw new Failure('Creator permission is required.',403);
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(key))));
}
function equal(a,b) {
  if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;
  let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
function publicDeck(d) {
  return {id:d.id,title:d.title,subject:d.subject,creator:d.creator,locked:d.locked,
    cards:d.cards,revision:d.revision,updatedAt:d.updatedAt};
}
function cleanText(value,max,label,required=true) {
  if(typeof value!=='string'||value.length>max||(required&&!value.trim()))
    throw new Failure(label+' is missing or too long.');
  return value.trim();
}
function cleanCards(input) {
  if(!Array.isArray(input)||input.length>300)throw new Failure('Use up to 300 cards per deck.');
  const ids=new Set();
  return input.map(c=>{
    if(!c||typeof c.id!=='string'||!/^[a-zA-Z0-9-]{1,100}$/.test(c.id)||ids.has(c.id))
      throw new Failure('Invalid or duplicate card ID.');
    ids.add(c.id);
    return {id:c.id,term:cleanText(c.term,250,'Term'),definition:cleanText(c.definition,1000,'Answer')};
  });
}
function repoPath(env) {
  if(!/^[a-z0-9-]+$/i.test(env.GITHUB_OWNER||'')||!/^[a-z0-9_.-]+$/i.test(env.GITHUB_REPO||'')||!env.GITHUB_TOKEN)
    throw new Failure('The owner must configure GitHub storage.',503);
  return '/repos/'+env.GITHUB_OWNER+'/'+env.GITHUB_REPO;
}
async function github(env,path,options={}) {
  const r=await fetch('https://api.github.com'+path,{...options,headers:{
    Accept:'application/vnd.github+json',Authorization:'Bearer '+env.GITHUB_TOKEN,
    'X-GitHub-Api-Version':'2022-11-28','User-Agent':'Study-Nook-Group',
    'Cache-Control':'no-cache',...(options.body?{'Content-Type':'application/json'}:{})}});
  let body;try{body=await r.json();}catch{body=null;}
  return {ok:r.ok,status:r.status,body};
}
async function readStore(env,fresh=false) {
  const path=repoPath(env),cacheKey=path;
  if(!fresh&&cache?.key===cacheKey&&Date.now()-cache.time<10000)return cache.value;
  const repo=await github(env,path);
  if(!repo.ok||repo.body?.private!==true||(repo.body.visibility&&repo.body.visibility!=='private'))
    throw new Failure('The owner must configure a private storage repository.',503);
  const r=await github(env,path+'/contents/'+FILE);
  let value;
  if(r.status===404)value={sha:null,data:{version:1,decks:[]}};
  else {
    if(!r.ok||!r.body?.sha||r.body.encoding!=='base64')throw new Failure('Storage is unavailable.',503);
    try{
      const data=JSON.parse(dec.decode(unbase64(r.body.content)));
      if(data.version!==1||!Array.isArray(data.decks))throw Error();
      value={sha:r.body.sha,data};
    }catch{throw new Failure('Storage could not be read.',503);}
  }
  if(!fresh)cache={key:cacheKey,time:Date.now(),value};
  return value;
}
async function changeStore(env,change) {
  for(let i=0;i<5;i++) {
    const {sha,data}=await readStore(env,true);
    const result=await change(data);
    const bytes=enc.encode(JSON.stringify(data));
    if(bytes.length>MAX_BYTES)throw new Failure('Group storage is full. Contact the site owner.',413);
    const body={message:'Update study group decks',content:base64(bytes)};
    if(sha)body.sha=sha;
    const r=await github(env,repoPath(env)+'/contents/'+FILE,{method:'PUT',body:JSON.stringify(body)});
    if(r.ok){cache=null;return result;}
    if(r.status!==409&&r.status!==422)throw new Failure('Could not save to GitHub storage.',503);
    await new Promise(resolve=>setTimeout(resolve,80+Math.random()*200));
  }
  throw new Failure('Several changes happened together. Please try again.',409);
}
async function bodyOf(req) {
  const length=Number(req.headers.get('content-length')||0);
  if(length>500000)throw new Failure('Request too large.',413);
  const raw=await req.text();
  if(enc.encode(raw).length>500000)throw new Failure('Request too large.',413);
  try{const b=JSON.parse(raw);if(!b||typeof b!=='object'||Array.isArray(b))throw Error();return b;}
  catch{throw new Failure('Invalid JSON.');}
}
export default {
  async fetch(req,env) {
    const origin=req.headers.get('Origin');
    const allowed=String(env.ALLOWED_ORIGIN||'').split(',').map(x=>x.trim()).filter(Boolean);
    const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff','Vary':'Origin'};
    const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers});
    if(!origin||!allowed.includes(origin))return reply(403,{error:'Origin not allowed.'});
    headers['Access-Control-Allow-Origin']=origin;
    headers['Access-Control-Allow-Methods']='GET, POST, PUT, DELETE, OPTIONS';
    headers['Access-Control-Allow-Headers']='Content-Type, X-Deck-Key';
    headers['Access-Control-Max-Age']='600';
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
    try {
      const path=new URL(req.url).pathname,parts=path.split('/').filter(Boolean);
      if(parts[0]==='game'&&parts[1]==='rooms') {
        if(!env.GAME_ROOMS)throw new Failure('Game rooms are not configured.',503);
        if(req.method==='POST'&&parts.length===2) {
          if(!env.WRITE_LIMITER)throw new Failure('Write protection is not configured.',503);
          const limit=await env.WRITE_LIMITER.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});
          if(!limit.success)throw new Failure('Too many rooms. Try again in a minute.',429);
          const body=await bodyOf(req);
          const {data}=await readStore(env,true);
          const deck=data.decks.find(d=>d.id===body.deckId);
          if(!deck||!deck.cards.length)throw new Failure('Choose a deck with cards.',400);
          if(new Set(deck.cards.map(c=>c.definition.trim().toLowerCase().normalize('NFKC').replace(/\s+/g,' '))).size<4)
            throw new Failure('Quickfire needs at least four different answers in the deck.',400);
          for(let i=0;i<5;i++) {
            const bytes=crypto.getRandomValues(new Uint8Array(6));
            const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
            const code=[...bytes].map(b=>alphabet[b%alphabet.length]).join('');
            const room=env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(code));
            const init=await room.fetch('https://room/init',{method:'POST',body:JSON.stringify({title:deck.title,cards:deck.cards})});
            if(init.ok)return reply(201,{code});
            if(init.status!==409)throw new Failure('Could not create room.',503);
          }
          throw new Failure('Please try creating a room again.',503);
        }
        if(req.method==='GET'&&parts.length===3&&/^[A-Z2-9]{6}$/.test(parts[2])&&req.headers.get('Upgrade')?.toLowerCase()==='websocket') {
          const room=env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(parts[2]));
          return room.fetch(req);
        }
        return reply(404,{error:'Room not found.'});
      }
      if(parts[0]!=='decks'||parts.length>3)return reply(404,{error:'Not found.'});
      if(req.method==='GET'&&parts.length===1) {
        const {data}=await readStore(env);
        return reply(200,{decks:data.decks.map(d=>{
          const p=publicDeck(d);delete p.cards;return {...p,cardCount:d.cards.length};
        }).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))});
      }
      if(req.method==='GET'&&parts.length===2) {
        const {data}=await readStore(env);
        const d=data.decks.find(x=>x.id===parts[1]);
        return d?reply(200,{deck:publicDeck(d)}):reply(404,{error:'Deck not found.'});
      }
      const create=req.method==='POST'&&parts.length===1;
      const edit=req.method==='PUT'&&parts.length===2;
      const lock=req.method==='POST'&&parts.length===3&&parts[2]==='lock';
      const remove=req.method==='DELETE'&&parts.length===2;
      if(!create&&!edit&&!lock&&!remove)return reply(405,{error:'This action is unavailable.'});
      if(!env.WRITE_LIMITER)throw new Failure('Write protection is not configured.',503);
      const limit=await env.WRITE_LIMITER.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});
      if(!limit.success)throw new Failure('Too many edits. Try again in a minute.',429);
      const body=await bodyOf(req),key=req.headers.get('X-Deck-Key')||'';
      if(create) {
        if(typeof body.id!=='string'||!/^[a-f0-9-]{36}$/i.test(body.id))throw new Failure('Invalid deck ID.');
        const ownerHash=await keyHash(key);
        const title=cleanText(body.title,100,'Deck title'),subject=cleanText(body.subject||'',60,'Subject',false);
        const creator=cleanText(body.creator,40,'Creator name'),cards=cleanCards(body.cards);
        const result=await changeStore(env,data=>{
          const existing=data.decks.find(d=>d.id===body.id);
          if(existing) {
            if(!equal(existing.ownerHash,ownerHash))throw new Failure('Deck ID already exists.',409);
            return publicDeck(existing);
          }
          const d={id:body.id,title,subject,creator,cards,ownerHash,locked:false,revision:1,
            updatedAt:new Date().toISOString()};
          data.decks.push(d);return publicDeck(d);
        });
        return reply(201,{deck:result});
      }
      const ownerHash=key?await keyHash(key):null;
      if(!Number.isSafeInteger(body.revision)||body.revision<1)throw new Failure('Invalid revision.');
      const result=await changeStore(env,data=>{
        const d=data.decks.find(x=>x.id===parts[1]);
        if(!d)throw new Failure('Deck not found.',404);
        const owner=ownerHash&&equal(ownerHash,d.ownerHash);
        if(remove&&!owner)throw new Failure('Only the creator can delete this deck.',403);
        if(lock&&!owner)throw new Failure('Only the creator can lock or unlock this deck.',403);
        if(edit&&d.locked&&!owner)throw new Failure('This deck is locked. You can still copy it.',403);
        if(d.revision!==body.revision)throw new Failure('Someone changed this deck. Reload the latest version before saving.',409);
        if(remove){
          data.decks.splice(data.decks.indexOf(d),1);
          return null;
        }
        if(lock) {
          if(typeof body.locked!=='boolean')throw new Failure('Invalid lock setting.');
          d.locked=body.locked;
        }else{
          d.title=cleanText(body.title,100,'Deck title');
          d.subject=cleanText(body.subject||'',60,'Subject',false);
          d.cards=cleanCards(body.cards);
        }
        d.revision++;d.updatedAt=new Date().toISOString();
        return publicDeck(d);
      });
      return remove?reply(200,{deleted:true}):reply(200,{deck:result});
    }catch(err) {
      return reply(err instanceof Failure?err.status:503,
        {error:err instanceof Failure?err.message:'The service is unavailable. Please try again.'});
    }
  }
};

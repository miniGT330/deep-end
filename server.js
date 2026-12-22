const express=require('express'),http=require('http'),{Server}=require('socket.io');
const QUESTIONS=require('./questions.json');
const SECONDS=25;
const app=express(),server=http.createServer(app),io=new Server(server);
app.use(express.static('public'));
const rooms={};
const norm=s=>String(s).trim().toLowerCase();

function view(room){
  const q=QUESTIONS[room.i];
  return {code:room.code,state:room.state,round:room.i+1,total:QUESTIONS.length,q:q&&q.q,ends:Math.max(0,room.ends-Date.now()),
    players:Object.values(room.players).map(p=>({id:p.id,name:p.name,score:p.score,done:p.answer!==null,
      answer:room.state==='reveal'?p.answer:null,gained:room.state==='reveal'?p.gained:0})).sort((a,b)=>b.score-a.score)};
}
const send=room=>io.to(room.code).emit('room',view(room));

/* Rarity points come from questions.json. Matching another player halves them. */
function score(room){
  const list={};
  for(const [a,v] of Object.entries(QUESTIONS[room.i].answers)) list[norm(a)]=v;
  const all=Object.values(room.players);
  for(const p of all){
    const a=norm(p.answer||'');
    let v=list[a]||room.accepted[a]||0;
    if(a&&all.filter(o=>norm(o.answer||'')===a).length>1) v=Math.round(v/2);
    p.score+=v-p.gained; p.gained=v;
  }
}
function reveal(room){clearTimeout(room.timer);room.state='reveal';score(room);send(room);}
function next(room){
  room.i++;room.accepted={};
  for(const p of Object.values(room.players)){p.answer=null;p.gained=0;}
  if(room.i>=QUESTIONS.length){room.state='end';return send(room);}
  room.state='question';room.ends=Date.now()+SECONDS*1000;
  room.timer=setTimeout(()=>reveal(room),SECONDS*1000);
  send(room);
}

io.on('connection',socket=>{
  let room,id;
  socket.on('host',()=>{
    let code;do code=Math.random().toString(36).slice(2,6).toUpperCase();while(rooms[code]);
    room=rooms[code]={code,host:socket.id,players:{},state:'lobby',i:-1,ends:0,accepted:{}};
    socket.join(code);send(room);
  });
  socket.on('join',(d,reply)=>{
    if(typeof reply!=='function')return;
    const r=rooms[String(d&&d.code).toUpperCase()],name=String(d&&d.name||'').trim().slice(0,16);
    if(!r)return reply('No game with that code.');
    if(!r.players[d.id]){
      if(!name)return reply('Type your name.');
      r.players[d.id]={id:d.id,name,score:0,answer:null,gained:0};
    }
    room=r;id=d.id;socket.join(r.code);reply();send(r);
  });
  const isHost=()=>room&&room.host===socket.id;
  socket.on('next',()=>{if(isHost()&&(room.state==='lobby'||room.state==='reveal'))next(room);});
  socket.on('accept',a=>{if(isHost()&&room.state==='reveal'){room.accepted[norm(a)]=20;score(room);send(room);}});
  socket.on('answer',a=>{
    const p=room&&room.players[id];
    if(!p||room.state!=='question'||p.answer!==null)return;
    p.answer=String(a).trim().slice(0,40);
    Object.values(room.players).every(o=>o.answer!==null)?reveal(room):send(room);
  });
});
server.listen(process.env.PORT||3000,()=>console.log('Game running'));

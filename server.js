const express=require("express"),http=require("http"),WS=require("ws"),crypto=require("crypto");
const app=express();app.use(express.static("public"));app.get("/health",(_,r)=>r.json({ok:true}));
const server=http.createServer(app),wss=new WS.Server({server}),rooms=new Map(),colors=["#ff5c67","#55b9ff","#ffd34e","#a77bff","#53d6a2","#ff9d4d","#f18bd1","#b7d66b","#9ca9b8","#eee"];
const send=(w,o)=>w.readyState===1&&w.send(JSON.stringify(o)),code=()=>Math.random().toString(36).slice(2,6).toUpperCase();
function log(r,s){r.log.push(s);r.log=r.log.slice(-15)}
function state(r){return{type:"state",room:r.code,host:r.host,phase:r.phase,players:[...r.p.values()].map(({id,name,x,y,color,alive})=>({id,name,x,y,color,alive})),tasks:r.tasks,sabotage:r.sabotage,log:r.log}}
function update(r){const s=state(r);for(const p of r.p.values())send(p.ws,s)}
function finish(r,s){r.phase="ended";log(r,s);update(r)}
function start(r){if(r.p.size<2)return;r.phase="playing";const a=[...r.p.values()];a.forEach((p,i)=>{p.alive=true;p.x=170+i%5*105;p.y=160+Math.floor(i/5)*150;p.color=colors[i%10]});r.impostor=a[Math.floor(Math.random()*a.length)].id;r.tasks=a.filter(p=>p.id!==r.impostor).map(p=>({id:p.id,done:0,total:3}));r.sabotage=false;r.votes={};for(const p of a)send(p.ws,{type:"role",role:p.id===r.impostor?"IMPOSTOR":"CREWMATE"});log(r,"Round started. Complete tasks and stay alert.");update(r)}
wss.on("connection",w=>{w.on("message",raw=>{let m;try{m=JSON.parse(raw)}catch{return}
if(m.type==="create"){let c;do{c=code()}while(rooms.has(c));const id=crypto.randomUUID(),r={code:c,host:id,phase:"lobby",p:new Map(),tasks:[],log:[],votes:{},sabotage:false};rooms.set(c,r);r.p.set(id,{id,ws:w,name:String(m.name||"Player").slice(0,16),x:170,y:160,color:colors[0],alive:true});w.room=c;w.pid=id;send(w,{type:"joined",id,room:c});log(r,"Room created.");update(r);return}
if(m.type==="join"){const r=rooms.get(String(m.room||"").toUpperCase());if(!r||r.phase!=="lobby"||r.p.size>=10){send(w,{type:"error",message:"Room unavailable, full, or already started."});return}const id=crypto.randomUUID();r.p.set(id,{id,ws:w,name:String(m.name||"Player").slice(0,16),x:170,y:160,color:colors[r.p.size%10],alive:true});w.room=r.code;w.pid=id;send(w,{type:"joined",id,room:r.code});log(r,"A player joined.");update(r);return}
const r=rooms.get(w.room),p=r?.p.get(w.pid);if(!r||!p)return;
if(m.type==="start"&&p.id===r.host&&r.phase==="lobby")start(r);
if(m.type==="move"&&r.phase==="playing"&&p.alive){p.x=Math.max(25,Math.min(775,+m.x||p.x));p.y=Math.max(25,Math.min(475,+m.y||p.y));for(const q of r.p.values())send(q.ws,{type:"positions",players:[...r.p.values()].map(z=>({id:z.id,x:z.x,y:z.y,alive:z.alive}))})}
if(m.type==="task"&&r.phase==="playing"&&p.id!==r.impostor){let t=r.tasks.find(z=>z.id===p.id);if(t&&t.done<3){t.done++;log(r,`${p.name} completed a task (${t.done}/3).`);if(r.tasks.every(z=>z.done===3))finish(r,"Crewmates win by completing all tasks!");else update(r)}}
if(m.type==="sabotage"&&r.phase==="playing"&&p.id===r.impostor){r.sabotage=!r.sabotage;log(r,r.sabotage?"Oxygen sabotage activated.":"Oxygen sabotage cleared.");update(r)}
if(m.type==="report"&&r.phase==="playing"){r.phase="meeting";r.votes={};log(r,`${p.name} called a meeting.`);update(r)}
if(m.type==="vote"&&r.phase==="meeting"){r.votes[p.id]=m.target||"skip";if(Object.keys(r.votes).length>=r.p.size){let tally={};Object.values(r.votes).forEach(v=>tally[v]=(tally[v]||0)+1);let sorted=Object.entries(tally).sort((a,b)=>b[1]-a[1]);if(sorted[0][0]!=="skip"&&sorted[0][1]>(sorted[1]?.[1]||0)){let out=r.p.get(sorted[0][0]);if(out){out.alive=false;log(r,`${out.name} was voted out.`);if(out.id===r.impostor){finish(r,"Crewmates win—the impostor was found!");return}}}else log(r,"Vote skipped or tied.");r.phase="playing";update(r)}else update(r)}
});w.on("close",()=>{const r=rooms.get(w.room);if(!r)return;const p=r.p.get(w.pid);if(p){log(r,`${p.name} disconnected.`);r.p.delete(w.pid)}if(!r.p.size)rooms.delete(r.code);else{if(r.host===w.pid)r.host=r.p.keys().next().value;update(r)}})});
server.listen(process.env.PORT||3000);

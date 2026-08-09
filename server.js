const express=require("express");
const http=require("http");
const {Server}=require("socket.io");
const path=require("path");
const app=express();
const server=http.createServer(app);
const io=new Server(server);
app.use(express.static(path.join(__dirname,"public")));
const rooms=new Map();
const players=[
["Thibaut Courtois","GK",89],["Alisson","GK",89],["Rúben Dias","CB",88],["Virgil van Dijk","CB",89],
["William Saliba","CB",87],["Theo Hernández","LB",88],["Achraf Hakimi","RB",89],["Rodri","CDM",91],
["Jude Bellingham","CM",90],["Pedri","CM",88],["Kevin De Bruyne","CM",90],["Vinícius Jr.","LW",90],
["Kylian Mbappé","ST",92],["Erling Haaland","ST",91],["Mohamed Salah","RW",89],["Lamine Yamal","RW",87],
["Bukayo Saka","RW",88],["Harry Kane","ST",90],["Rafael Leão","LW",87],["Federico Valverde","CM",88]
];
function code(){return Math.random().toString(36).slice(2,8).toUpperCase()}
function publicRoom(r){return {code:r.code,players:r.players.map(p=>({name:p.name,ready:p.ready})),started:r.started}}
function broadcast(r){io.to(r.code).emit("room",publicRoom(r))}
function start(r){
 if(r.started)return;
 r.started=true;r.index=0;r.current=null;r.bid=1;r.highest=null;r.deadline=Date.now()+15000;
 nextPlayer(r);
}
function nextPlayer(r){
 if(r.index>=players.length){r.finished=true;io.to(r.code).emit("finished",r.state);return}
 r.current=players[r.index++];r.bid=1;r.highest=null;r.deadline=Date.now()+15000;
 io.to(r.code).emit("auction",{player:r.current,bid:r.bid,highest:null,deadline:r.deadline});
 clearTimeout(r.timer);
 r.timer=setTimeout(()=>finishPlayer(r),15050);
}
function finishPlayer(r){
 if(!r.current)return;
 const winner=r.highest;
 if(winner){
   const p=r.players.find(x=>x.id===winner);
   if(p && p.money>=r.bid){p.money-=r.bid;p.team.push({...r.current,price:r.bid});}
 }
 io.to(r.code).emit("sold",{player:r.current,winner,price:r.bid});
 setTimeout(()=>nextPlayer(r),700);
}
io.on("connection",socket=>{
 socket.on("create",({name})=>{
   let c=code(); while(rooms.has(c))c=code();
   const r={code:c,players:[],started:false,finished:false,index:0,current:null,bid:1,highest:null,deadline:0,timer:null};
   rooms.set(c,r);r.players.push({id:socket.id,name:(name||"لاعب 1").slice(0,20),money:200,team:[],ready:true});
   socket.join(c);socket.data.room=c; socket.emit("created",{code:c});broadcast(r);
 });
 socket.on("join",({code,name})=>{
   const r=rooms.get(String(code||"").toUpperCase()); if(!r)return socket.emit("errorMsg","الغرفة غير موجودة");
   if(r.started)return socket.emit("errorMsg","المزاد بدأ بالفعل");
   if(r.players.length>=2)return socket.emit("errorMsg","الغرفة ممتلئة");
   r.players.push({id:socket.id,name:(name||"لاعب 2").slice(0,20),money:200,team:[],ready:true});
   socket.join(r.code);socket.data.room=r.code; socket.emit("joined",{code:r.code});broadcast(r);
 });
 socket.on("start",()=>{
   const r=rooms.get(socket.data.room); if(!r||r.players.length!==2)return;
   start(r);broadcast(r);
 });
 socket.on("bid",()=>{
   const r=rooms.get(socket.data.room); if(!r||!r.started||!r.current)return;
   const p=r.players.find(x=>x.id===socket.id); if(!p)return;
   if(Date.now()>r.deadline)return;
   const next=r.bid+1; if(p.money<next)return socket.emit("errorMsg","رصيدك لا يكفي");
   r.bid=next;r.highest=socket.id;r.deadline=Date.now()+15000;
   clearTimeout(r.timer);r.timer=setTimeout(()=>finishPlayer(r),15050);
   io.to(r.code).emit("auction",{player:r.current,bid:r.bid,highest:r.highest,deadline:r.deadline});
 });
 socket.on("skip",()=>{
   const r=rooms.get(socket.data.room);if(!r||!r.started||!r.current)return;
   if(r.highest===socket.id)return; // cannot cancel an active highest bid
   finishPlayer(r);
 });
 socket.on("disconnect",()=>{
   const c=socket.data.room,r=c&&rooms.get(c);if(!r)return;
   r.players=r.players.filter(p=>p.id!==socket.id);
   if(!r.players.length){clearTimeout(r.timer);rooms.delete(c)}
   else if(r.started){io.to(c).emit("errorMsg","اللاعب الآخر خرج من الغرفة");clearTimeout(r.timer);r.started=false}
   else broadcast(r);
 });
});
const PORT=process.env.PORT||3000;
server.listen(PORT,()=>console.log("Football Auction Online running on "+PORT));

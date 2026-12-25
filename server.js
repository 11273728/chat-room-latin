const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));
app.get('/', (req, res) => {
  res.sendFile(__dirname + '/index.html');
});

// 等待匹配队列
let waitingQueue = [];

io.on('connection', (socket) => {
  console.log('用户上线', socket.id);

  socket.on('startMatch', (singerList) => {
    // 找有重合歌手的等待用户
    let partner = null;
    for(let i=0; i<waitingQueue.length; i++){
      const w = waitingQueue[i];
      const hasCommon = w.singers.some(s => singerList.includes(s));
      if(hasCommon){
        partner = w;
        waitingQueue.splice(i,1);
        break;
      }
    }

    if(partner){
      // 配对成功
      const roomId = socket.id + "_" + partner.id;
      socket.join(roomId);
      partner.socket.join(roomId);
      socket.emit('matched');
      partner.socket.emit('matched');

      socket.on('sendChat', (text)=>{
        io.to(roomId).emit('chatMessage', {text, isMe: false});
        socket.emit('chatMessage', {text, isMe: true});
      })
    }else{
      // 没人匹配到，进排队队列
      waitingQueue.push({id:socket.id, socket, singers:singerList});
    }
  })

  socket.on('suggestSinger', (name)=>{
    console.log("收到歌手建议：", name);
  })

  socket.on('disconnect', ()=>{
    // 掉线移出等待队列
    waitingQueue = waitingQueue.filter(w=>w.id !== socket.id);
    console.log('用户下线', socket.id);
  })
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`服务运行在端口 ${PORT}`);
});

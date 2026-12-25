const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(__dirname));
app.get('/', (req, res) => {
  res.sendFile(__dirname + '/index.html');
});

const QUEUE_TIMEOUT = 45000; // 排队超时 45 毫秒

// 等待匹配队列：{ id, socket, singers, timer }
let waitingQueue = [];

// 名字归一化：去空格 + 转小写，实现大小写不敏感匹配
function norm(name){
  return String(name || '').trim().toLowerCase();
}

function removeFromQueue(socketId){
  for(let i = 0; i < waitingQueue.length; i++){
    if(waitingQueue[i].id === socketId){
      clearTimeout(waitingQueue[i].timer);
      waitingQueue.splice(i, 1);
      return;
    }
  }
}

io.on('connection', (socket) => {
  console.log('用户上线', socket.id);

  // 发起匹配
  socket.on('startMatch', (singerList) => {
    const singers = Array.isArray(singerList) ? singerList.map(norm) : [];
    if(singers.length === 0) return;

    // 先清掉本人可能残留的排队记录
    removeFromQueue(socket.id);

    // 找有重合歌手的等待用户
    let partner = null;
    for(let i = 0; i < waitingQueue.length; i++){
      const w = waitingQueue[i];
      const hasCommon = w.singers.some(s => singers.includes(s));
      if(hasCommon){
        partner = w;
        waitingQueue.splice(i, 1);
        clearTimeout(partner.timer);
        break;
      }
    }

    if(partner){
      // 配对成功，分配私聊房间
      const roomId = socket.id + "_" + partner.id;
      socket.join(roomId);
      partner.socket.join(roomId);

      socket.data.room = roomId;
      partner.socket.data.room = roomId;

      socket.emit('matched');
      partner.socket.emit('matched');
    }else{
      // 没配上，进入等待队列，挂超时
      const timer = setTimeout(() => {
        removeFromQueue(socket.id);
        socket.emit('matchTimeout');
      }, QUEUE_TIMEOUT);

      waitingQueue.push({ id: socket.id, socket, singers, timer });
    }
  });

  // 手动取消匹配
  socket.on('cancelMatch', () => {
    removeFromQueue(socket.id);
    socket.emit('matchCanceled');
  });

  // 私聊发消息（按当前所在房间转发，避免重复注册监听）
  socket.on('sendChat', (text) => {
    const room = socket.data.room;
    if(!room || !text) return;
    const safeText = String(text).slice(0, 500);
    io.to(room).emit('chatMessage', { text: safeText, isMe: false });
    socket.emit('chatMessage', { text: safeText, isMe: true });
  });

  socket.on('suggestSinger', (name) => {
    console.log("收到歌手建议：", name);
  });

  socket.on('disconnect', () => {
    removeFromQueue(socket.id);
    console.log('用户下线', socket.id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ 服务启动，端口：${PORT}`);
});

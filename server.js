// 아프리카 회담 멀티플레이 서버: 정적 파일 + 웹소켓 방(3인/4인, 빈자리는 AI)
// 실행: npm install && npm start  (PORT 환경변수, 기본 3000)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

global.MAP = require('./map-data.js');
global.MapGen = require('./mapgen.js');
const E = require('./engine.js');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const FILES = { '/': 'index.html', '/index.html': 'index.html', '/style.css': 'style.css', '/client.js': 'client.js', '/engine.js': 'engine.js', '/map-data.js': 'map-data.js', '/mapgen.js': 'mapgen.js' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, rooms: rooms.size })); return; }
  const f = FILES[url.pathname];
  if (!f) { res.writeHead(404); res.end('not found'); return; }
  fs.readFile(path.join(ROOT, f), (err, data) => {
    if (err) { res.writeHead(500); res.end('error'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)], 'cache-control': 'no-cache' });
    res.end(data);
  });
});

/* ---------- 방 ---------- */
const rooms = new Map();
const newCode = () => { let c; do { c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.randomInt(24)]).join(''); } while (rooms.has(c)); return c; };
const newToken = () => crypto.randomBytes(12).toString('hex');
const cleanName = s => String(s || '').replace(/[<>&"']/g, '').trim().slice(0, 16) || '플레이어';

function roomView(room) {
  return {
    code: room.code, mode: room.mode, started: room.started, speed: room.speed, seed: room.seed,
    seats: room.seats.map(s => ({ nation: s.nation, ai: s.ai, name: s.name, connected: s.ai || !!s.ws, host: s.token === room.hostToken })),
  };
}
function send(ws, msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); }
function broadcastRoom(room) {
  for (const s of room.seats) if (s.ws) send(s.ws, { t: 'room', room: roomView(room), you: { nation: s.nation, host: s.token === room.hostToken } });
}
function broadcastState(room) {
  if (room.stateTimer) return;
  room.stateTimer = setTimeout(() => {
    room.stateTimer = null;
    const msg = JSON.stringify({ t: 'state', state: room.engine.state });
    for (const s of room.seats) if (s.ws && s.ws.readyState === 1) s.ws.send(msg);
  }, 60);
}
function freeNation(room) { return E.NATIONS.map(n => n.id).find(id => !room.seats.some(s => s.nation === id)); }
function seatOf(room, token) { return room.seats.find(s => !s.ai && s.token === token); }
function pickHost(room) {
  if (room.seats.some(s => !s.ai && s.token === room.hostToken)) return;
  const h = room.seats.find(s => !s.ai);
  room.hostToken = h ? h.token : null;
}

function startGame(room) {
  room.started = true;
  room.engine = E.createEngine({ update: () => broadcastState(room) });
  room.engine.newGame({
    seats: room.seats.map(s => ({ nation: s.nation, human: !s.ai, player: s.ai ? 'AI' : s.name })),
    seed: room.seed || 1 + crypto.randomInt(999999), speed: room.speed,
  });
  // 접속이 끊긴 채 시작한 자리는 바로 AI가 맡는다
  room.seats.forEach(s => { if (!s.ai && !s.ws) room.engine.setAI(s.nation, true); });
  broadcastRoom(room);
  broadcastState(room);
  room.engine.run().then(() => { room.finished = true; broadcastState(room); }).catch(e => console.error('game error', room.code, e));
}

/* ---------- 웹소켓 ---------- */
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', ws => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    try { handle(ws, m); } catch (e) { console.error(e); send(ws, { t: 'error', msg: '서버 오류' }); }
  });
  ws.on('close', () => {
    const room = ws.room; if (!room) return;
    const s = room.seats.find(x => x.ws === ws); if (!s) return;
    s.ws = null; s.leftAt = Date.now();
    if (!room.started) { room.seats = room.seats.filter(x => x !== s); pickHost(room); }
    broadcastRoom(room);
  });
});

function handle(ws, m) {
  if (m.t === 'create') {
    const room = { code: newCode(), mode: m.mode === 3 ? 3 : 4, seats: [], started: false, speed: 500, seed: null, created: Date.now() };
    rooms.set(room.code, room);
    const token = newToken();
    room.hostToken = token;
    room.seats.push({ nation: 'UK', ai: false, name: cleanName(m.name), token, ws });
    ws.room = room; ws.token = token;
    send(ws, { t: 'joined', code: room.code, token });
    broadcastRoom(room);
    return;
  }
  if (m.t === 'join') {
    const room = rooms.get(String(m.code || '').toUpperCase());
    if (!room) { send(ws, { t: 'error', msg: '방을 찾을 수 없습니다' }); return; }
    // 다시 접속: 같은 토큰의 자리를 되찾는다
    let s = m.token && seatOf(room, m.token);
    if (s) {
      if (s.ws && s.ws !== ws) send(s.ws, { t: 'error', msg: '다른 창에서 다시 접속했습니다' });
      s.ws = ws; s.leftAt = null;
      if (room.started && room.engine && !room.engine.N(s.nation).human && s.autoAI) { room.engine.setAI(s.nation, false); s.autoAI = false; }
    } else {
      if (room.started) { send(ws, { t: 'error', msg: '이미 시작한 방입니다' }); return; }
      if (room.seats.length >= room.mode) { send(ws, { t: 'error', msg: '방이 가득 찼습니다' }); return; }
      s = { nation: freeNation(room), ai: false, name: cleanName(m.name), token: newToken(), ws };
      room.seats.push(s);
      pickHost(room);
    }
    ws.room = room; ws.token = s.token;
    send(ws, { t: 'joined', code: room.code, token: s.token });
    broadcastRoom(room);
    if (room.started) send(ws, { t: 'state', state: room.engine.state });
    return;
  }
  const room = ws.room; if (!room) return;
  const me = seatOf(room, ws.token);
  const isHost = ws.token === room.hostToken;
  switch (m.t) {
    case 'pick': {
      if (room.started || !me) return;
      if (!E.NATIONS.some(n => n.id === m.nation)) return;
      const other = room.seats.find(s => s.nation === m.nation);
      if (other && other !== me) { if (!other.ai) return; other.nation = me.nation; }
      me.nation = m.nation;
      broadcastRoom(room); return;
    }
    case 'addAI': {
      if (room.started || !isHost || room.seats.length >= room.mode) return;
      const nation = m.nation && !room.seats.some(s => s.nation === m.nation) ? m.nation : freeNation(room);
      room.seats.push({ nation, ai: true, name: 'AI', token: null, ws: null });
      broadcastRoom(room); return;
    }
    case 'removeAI': {
      if (room.started || !isHost) return;
      room.seats = room.seats.filter(s => !(s.ai && s.nation === m.nation));
      broadcastRoom(room); return;
    }
    case 'mode': {
      if (room.started || !isHost) return;
      const mode = m.mode === 3 ? 3 : 4;
      while (room.seats.length > mode && room.seats.some(x => x.ai)) { const i = room.seats.map(x => x.ai).lastIndexOf(true); room.seats.splice(i, 1); }
      if (room.seats.length > mode) { send(ws, { t: 'error', msg: '사람이 너무 많아 3인으로 바꿀 수 없습니다' }); return; }
      room.mode = mode; broadcastRoom(room); return;
    }
    case 'options': {
      if (room.started || !isHost) return;
      if ([0, 250, 500, 900].includes(m.speed)) room.speed = m.speed;
      room.seed = Number.isInteger(m.seed) && m.seed > 0 ? m.seed : null;
      broadcastRoom(room); return;
    }
    case 'start': {
      if (room.started || !isHost) return;
      if (room.seats.length !== room.mode) { send(ws, { t: 'error', msg: `${room.mode}자리를 모두 채워야 시작할 수 있습니다 (빈자리는 AI 추가)` }); return; }
      startGame(room); return;
    }
    case 'toAI': {
      // 방장이 접속이 끊긴 플레이어 자리를 AI에게 넘기거나 되돌린다
      if (!room.started || !isHost) return;
      const s = room.seats.find(x => x.nation === m.nation && !x.ai); if (!s) return;
      room.engine.setAI(s.nation, !!m.on); s.autoAI = false;
      return;
    }
    case 'act': {
      if (!room.started || !me) return;
      const res = room.engine.act(me.nation, m.action);
      send(ws, { t: 'result', tag: m.tag, res });
      return;
    }
  }
}

// 연결 확인, 오래 끊긴 자리는 AI가 대신, 빈 방 정리
setInterval(() => {
  for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; ws.ping(); }
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (room.started && room.engine && !room.finished) for (const s of room.seats) {
      if (!s.ai && !s.ws && s.leftAt && now - s.leftAt > 90 * 1000 && room.engine.N(s.nation).human) { room.engine.setAI(s.nation, true); s.autoAI = true; }
    }
    const anyone = room.seats.some(s => s.ws);
    if (!anyone && now - Math.max(room.created, ...room.seats.map(s => s.leftAt || 0)) > 30 * 60 * 1000) rooms.delete(code);
  }
}, 15000);

server.listen(PORT, () => console.log(`아프리카 회담 서버: http://localhost:${PORT}`));

import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { Room, sanitizeLook } from './room.js';
import { SPEEDS } from '../public/shared.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
fs.mkdirSync(DATA, { recursive: true });

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, pingInterval: 10000, pingTimeout: 20000 });

app.use('/vendor/three', express.static(path.join(ROOT, 'node_modules/three/build'), { maxAge: '7d' }));
app.use('/vendor/three-addons', express.static(path.join(ROOT, 'node_modules/three/examples/jsm'), { maxAge: '7d' }));
app.use(express.static(path.join(ROOT, 'public'), { maxAge: 0 }));

const rooms = new Map();

function cleanCode(c) {
  return String(c || 'MAIN').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'MAIN';
}
function roomFile(code) { return path.join(DATA, `${code}.json`); }
function getRoom(code, speed) {
  let room = rooms.get(code);
  if (room) return room;
  let state = null;
  try { state = JSON.parse(fs.readFileSync(roomFile(code), 'utf8')); } catch { /* new island */ }
  room = new Room(code, { speed, state }, {
    broadcast: (ev, data) => io.to(code).emit(ev, data),
    sendTo: (id, ev, data) => io.to(id).emit(ev, data),
  });
  rooms.set(code, room);
  return room;
}
function saveRoom(room) {
  try { fs.writeFileSync(roomFile(room.code), JSON.stringify(room.serialize())); } catch (e) { console.error('save failed', e.message); }
}

app.get('/api/rooms', (_req, res) => {
  const list = [...rooms.values()].filter(r => r.players.size > 0).map(r => ({
    code: r.code, players: r.players.size, day: r.day, survived: r.wavesSurvived, speed: r.speed,
  }));
  res.json({ rooms: list, speeds: SPEEDS });
});
app.get('/health', (_req, res) => res.send('ok'));

io.on('connection', (socket) => {
  let room = null;
  socket.on('join', (d = {}, ack) => {
    if (room) return;
    const code = cleanCode(d.room);
    const name = String(d.name || 'Survivor').replace(/[^\w \-]/g, '').trim().slice(0, 16) || 'Survivor';
    const key = String(d.key || socket.id).slice(0, 64);
    room = getRoom(code, d.speed);
    // same player opened a second tab: drop the old one
    for (const [id, p] of room.players) if (p.key === key) { io.sockets.sockets.get(id)?.disconnect(true); room.removePlayer(id); }
    socket.join(code);
    const p = room.addPlayer(socket.id, { name, look: sanitizeLook(d.look), key });
    const payload = room.initPayload(p);
    if (typeof ack === 'function') ack(payload); else socket.emit('init', payload);
  });
  socket.onAny((ev, d) => {
    if (!room || ev === 'join') return;
    try { room.handle(socket.id, ev, d || {}); } catch (e) { console.error('handler error', ev, e); }
  });
  socket.on('disconnect', () => {
    if (!room) return;
    room.removePlayer(socket.id);
    if (room.players.size === 0) saveRoom(room);
  });
});

// Game loop: 10 ticks per second
let last = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  for (const room of rooms.values()) {
    try { room.tick(dt); } catch (e) { console.error('tick error', room.code, e); }
  }
}, 100);

// Save islands every 30 seconds, unload empty ones after 10 minutes
setInterval(() => {
  for (const [code, room] of rooms) {
    if (room.players.size > 0) saveRoom(room);
    else if (Date.now() - room.lastActive > 10 * 60 * 1000) { saveRoom(room); rooms.delete(code); }
  }
}, 30000);

function shutdown() { for (const r of rooms.values()) saveRoom(r); process.exit(0); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`⏳ 12 Days Left running on http://localhost:${PORT}`));
export { app, server, io };

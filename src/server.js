// Servidor local do Perfil Festa: serve o telão (TV) e a página dos jogadores (celular) e controla a partida via socket.io
const express = require('express');
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { Store } = require('./store');
const { syncOnline } = require('./online');
const { Uno } = require('./uno');
const { loadDeck, parseDecks, matches, simplify, TYPES, LEVELS } = require('./cards');

const uid = () => crypto.randomBytes(6).toString('hex');
const now = () => Date.now();
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const TEAM_STYLES = [
  { name: 'Vermelho', color: '#ff4d6d', emoji: '🔴' },
  { name: 'Azul', color: '#3d8bff', emoji: '🔵' },
  { name: 'Verde', color: '#2fd27a', emoji: '🟢' },
  { name: 'Amarelo', color: '#ffc83d', emoji: '🟡' },
  { name: 'Roxo', color: '#a66bff', emoji: '🟣' },
  { name: 'Laranja', color: '#ff8a3d', emoji: '🟠' },
  { name: 'Rosa', color: '#ff5fc8', emoji: '🩷' },
  { name: 'Ciano', color: '#2fd6e0', emoji: '🩵' },
];
const PLAYER_COLORS = ['#ff4d6d', '#3d8bff', '#2fd27a', '#ffc83d', '#a66bff', '#ff8a3d', '#ff5fc8', '#2fd6e0', '#b6e33d', '#c9a27a', '#8fa3ff', '#ff9e9e', '#5fe3b5', '#f0e36a', '#d18cff', '#7fd1ff'];
const AVATARS = ['🦊', '🐼', '🐸', '🦁', '🐯', '🐨', '🐵', '🐧', '🦄', '🐙', '🐢', '🦉', '🐻', '🐰', '🐶', '🐱', '🦖', '🐝', '🦋', '🐳', '🦜', '🐞', '🦔', '🐮'];

const VIRTUAL = /virtual|vmware|vbox|virtualbox|hyper-v|vethernet|wsl|docker|loopback|bluetooth|\btap\b|tap-|\btun\b|zerotier|tailscale|hamachi|radmin|npcap|vpn|nordlynx|wireguard|openvpn|forti|cisco|anyconnect|pangp|utun|bridge100|llw|awdl/i;
let EXTRA_IPS = [];
function lanIPs() {
  const out = [];
  let ifaces = {};
  try { ifaces = os.networkInterfaces(); } catch (e) { /* Android pode negar acesso */ }
  for (const x of EXTRA_IPS) if (x && !Object.values(ifaces).flat().some(a => a && a.address === x)) out.push({ name: 'Wi-Fi', address: x, virtual: false });
  for (const [name, list] of Object.entries(ifaces)) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      out.push({ name, address: a.address, virtual: VIRTUAL.test(name) });
    }
  }
  const score = (x) => (x.virtual ? 0 : 100) + (/wi-?fi|wlan|wireless|ethernet|^eth|^en\d|conexão local|local area/i.test(x.name) ? 20 : 0)
    + (x.address.startsWith('192.168.') ? 3 : x.address.startsWith('10.') ? 2 : x.address.startsWith('172.') ? 1 : 0);
  out.sort((a, b) => score(b) - score(a));
  return out;
}

async function startServer({ dataDir, port = 3457, extraIPs = [], platform = 'tv' }) {
  EXTRA_IPS = extraIPs.filter(Boolean);
  const store = new Store(dataDir);
  const D = store.data;
  const S = () => D.settings;
  let deck = loadDeck(dataDir);
  // partidas mais longas: a meta padrão antiga (50) passa para 150 uma vez
  if (!S()._v2) { if (S().goal === 50) S().goal = 150; S()._v2 = true; store.save(); }
  const LEVEL_SETS = { facil: ['facil'], medio: ['facil', 'medio'], dificil: ['medio', 'dificil'], todas: ['facil', 'medio', 'dificil'] };
  const levelOk = (c) => (LEVEL_SETS[S().difficulty] || LEVEL_SETS.todas).includes(c.difficulty || 'medio');
  console.log(`Baralho: ${deck.cards.length} cartas em ${deck.areas.length} áreas`);

  // ---------- Cartas online (pasta pública) ----------
  const ON = { syncing: false, at: D.onlineAt || null, files: D.onlineFiles || [], error: null };
  async function syncCards() {
    if (!S().cardsUrl || ON.syncing) return ON;
    ON.syncing = true; ON.error = null; broadcast();
    try {
      const r = await syncOnline(S().cardsUrl, deck.onlineDir);
      ON.files = r.files; ON.at = Date.now();
      if (r.empty) ON.error = 'A pasta está vazia: as cartas baixadas antes foram apagadas.';
      else if (!r.total) { const bad = r.files.find(f => f.error); ON.error = bad ? `${bad.name}: ${bad.error}` : 'Nenhum arquivo de cartas válido na pasta.'; }
      D.onlineAt = ON.at; D.onlineFiles = ON.files; store.save();
      deck = loadDeck(dataDir);
      console.log(`Cartas online: ${r.total} cartas de ${r.files.length} arquivo(s)`);
    } catch (e) {
      ON.error = e.message;
      console.error('Cartas online:', e.message);
    }
    ON.syncing = false;
    broadcast();
    return ON;
  }
  setTimeout(syncCards, 1500); // ao abrir o app, busca as cartas novas
  const token = uid() + uid();

  // ---------- Estado ----------
  const P = new Map(); // jogadores: id -> {id, name, areas, avatar, color, teamId, online, sockets, joinedAt, lastSeen, stats}
  const G = {
    phase: 'lobby', // lobby | teams | card | reveal | waiting | end
    hostId: null,
    teams: [],
    R: null, // carta em jogo
    last: null, // resultado da última carta
    readerTeamCursor: -1,
    cards: 0,
    endsAt: null,
    message: '',
    played: new Set(),
    winners: null,
  };
  // ---------- Hub: qual jogo está aberto ----------
  const HUB = { game: 'home' }; // home | perfil | uno
  const uno = new Uno({
    settings: D.uno,
    onChange: () => broadcast(),
    onFx: (t, d) => io.emit('fx', { type: 'u_' + t, ...d, at: now() }),
    isOnline: (pid) => !!(P.get(pid) && P.get(pid).online),
  });

  let timer = null;
  const setTimer = (ms, fn) => { clearTimeout(timer); timer = ms > 0 ? setTimeout(fn, ms) : null; };

  // ---------- HTTP ----------
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, { maxHttpBufferSize: 6e6, pingInterval: 10000, pingTimeout: 8000 });
  const pub = path.join(__dirname, '..', 'public');
  // sem cache: depois de atualizar o app, os celulares sempre recebem as telas novas
  app.use((req, res, next) => { res.set('Cache-Control', 'no-store, must-revalidate'); next(); });
  app.use(express.static(pub, { index: false, etag: false, lastModified: false }));
  app.get('/', (req, res) => res.sendFile(path.join(pub, 'player.html')));
  app.get('/screen', (req, res) => res.sendFile(path.join(pub, 'screen.html')));
  app.get('/qr.svg', async (req, res) => {
    const svg = await QRCode.toString(playerUrl(), { type: 'svg', margin: 1, color: { dark: '#000000', light: '#ffffff' } });
    res.type('image/svg+xml').send(svg);
  });
  let actualPort = port;
  function playerUrl() {
    const ip = lanIPs()[0];
    return `http://${ip ? ip.address : 'localhost'}:${actualPort}/`;
  }

  // ---------- Jogadores ----------
  const onlinePlayers = () => [...P.values()].filter(p => p.online);
  const teamOf = (id) => G.teams.find(t => t.id === id);
  const teamOnline = (t) => !!t && t.members.some(id => P.get(id) && P.get(id).online);
  const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 20);

  function ensureHost() {
    const h = P.get(G.hostId);
    if (h && h.online) return;
    if (h && now() - h.lastSeen < 15000) { setTimeout(() => { ensureHost(); broadcast(); }, 15500); return; }
    const cand = onlinePlayers().sort((a, b) => a.joinedAt - b.joinedAt)[0];
    if (cand) G.hostId = cand.id;
  }

  function placeLatePlayer(p) {
    if (G.phase === 'lobby' || p.teamId && teamOf(p.teamId)) return;
    if (S().mode === 'individual' || !G.teams.length) {
      G.teams.push({ id: 't' + p.id, name: p.name, emoji: p.avatar, color: p.color, members: [p.id], score: 0, extra: 0, readIdx: 0, solo: true });
      p.teamId = 't' + p.id;
    } else {
      const t = G.teams.slice().sort((a, b) => a.members.filter(id => P.get(id) && P.get(id).online).length - b.members.filter(id => P.get(id) && P.get(id).online).length)[0];
      t.members.push(p.id); p.teamId = t.id;
    }
  }

  // ---------- Times ----------
  function startError() {
    const n = onlinePlayers().length; const m = S().mode; const g = Math.max(2, Math.min(8, S().groups | 0));
    if (m === 'individual' && n < 2) return 'Precisa de pelo menos 2 jogadores.';
    if (m === 'duplas' && n < 4) return 'Para jogar em duplas, precisa de pelo menos 4 jogadores.';
    if (m === 'grupos' && n < g) return `Para ${g} grupos, precisa de pelo menos ${g} jogadores.`;
    return null;
  }

  function buildTeams() {
    const ps = shuffle(onlinePlayers());
    for (const p of P.values()) p.teamId = null;
    const m = S().mode;
    if (m === 'individual') {
      G.teams = ps.map((p) => ({ id: 't' + p.id, name: p.name, emoji: p.avatar, color: p.color, members: [p.id], score: 0, extra: 0, readIdx: 0, solo: true }));
    } else {
      const k = m === 'duplas' ? Math.min(8, Math.floor(ps.length / 2)) : Math.max(2, Math.min(8, S().groups | 0, ps.length));
      const styles = shuffle(TEAM_STYLES.slice()).slice(0, k);
      G.teams = styles.map((st, i) => ({ id: 'g' + i + uid().slice(0, 4), name: st.name, emoji: st.emoji, color: st.color, members: [], score: 0, extra: 0, readIdx: 0, solo: false }));
      ps.forEach((p, i) => G.teams[i % k].members.push(p.id));
    }
    for (const t of G.teams) for (const id of t.members) P.get(id).teamId = t.id;
    G.readerTeamCursor = Math.floor(Math.random() * G.teams.length) - 1;
  }

  function nextReader() {
    const n = G.teams.length;
    for (let k = 1; k <= n; k++) {
      const ti = (G.readerTeamCursor + k + n) % n;
      const t = G.teams[ti];
      const on = t.members.filter(id => P.get(id) && P.get(id).online);
      if (!on.length) continue;
      if (!G.teams.some(o => o !== t && teamOnline(o))) return null;
      G.readerTeamCursor = ti;
      const pid = on[(t.readIdx || 0) % on.length];
      t.readIdx = (t.readIdx || 0) + 1;
      return { pid, teamId: t.id };
    }
    return null;
  }

  // ---------- Baralho ----------
  function wantedAreas() {
    const w = {};
    const all = deck.areas.map(a => a.id);
    for (const p of onlinePlayers()) for (const a of (p.areas.length ? p.areas : all)) w[a] = (w[a] || 0) + 1;
    for (const a of Object.keys(w)) if (!deck.cards.some(c => c.area === a && levelOk(c))) delete w[a];
    if (!Object.keys(w).length) for (const a of all) if (deck.cards.some(c => c.area === a && levelOk(c))) w[a] = 1;
    if (!Object.keys(w).length) for (const a of all) w[a] = 1;
    return w;
  }

  function pickCard() {
    const w = wantedAreas();
    const areas = Object.keys(w);
    const avail = (a, used) => deck.cards.filter(c => c.area === a && levelOk(c) && !used.has(c.id) && !G.played.has(c.id));
    let used = new Set(D.usedCards);
    let pool = areas.filter(a => avail(a, used).length);
    if (!pool.length) {
      // todas as cartas dessas áreas já saíram: libera para repetir (menos as desta partida)
      D.usedCards = D.usedCards.filter(id => { const c = deck.cards.find(x => x.id === id); return c && !areas.includes(c.area); });
      used = new Set(D.usedCards);
      pool = areas.filter(a => avail(a, used).length);
      if (!pool.length) { G.played.clear(); pool = areas; }
    }
    let r = Math.random() * pool.reduce((s, a) => s + w[a], 0);
    let area = pool[0];
    for (const a of pool) { r -= w[a]; if (r <= 0) { area = a; break; } }
    const list = avail(area, used);
    const c = list.length ? list : (deck.cards.filter(x => x.area === area && levelOk(x)).length ? deck.cards.filter(x => x.area === area && levelOk(x)) : deck.cards.filter(x => x.area === area));
    return c[Math.floor(Math.random() * c.length)];
  }

  function dealSlots(card) {
    const slots = shuffle(card.clues.slice()).map(text => ({ kind: 'clue', text }));
    if (S().specials && slots.length >= 10) {
      const count = Math.random() < 0.5 ? 1 : 2;
      const kinds = shuffle(['lose', 'extra']).slice(0, count);
      const pos = shuffle(slots.map((_, i) => i)).slice(0, count);
      pos.forEach((p, i) => { slots[p] = { kind: kinds[i], text: null }; });
    }
    return slots;
  }

  // ---------- Partida ----------
  const worth = () => Math.max(1, Math.min(20, 21 - (G.R ? G.R.revealed.length : 0)));

  function currentTeamId() {
    const R = G.R;
    if (!R) return null;
    if (R.interrupt) return R.interrupt.teamId;
    for (let k = 0; k < R.order.length; k++) {
      const id = R.order[(R.start + R.turn) % R.order.length];
      if (teamOnline(teamOf(id))) return id;
      R.turn++;
    }
    return null;
  }

  function fx(type, data = {}) { io.emit('fx', { type, ...data, at: now() }); }

  function newCard() {
    G.message = '';
    const rd = nextReader();
    if (!rd) { G.phase = 'waiting'; G.R = null; G.message = 'Aguardando jogadores de pelo menos dois times.'; setTimer(0); broadcast(); return; }
    const card = pickCard();
    const order = G.teams.filter(t => t.id !== rd.teamId).map(t => t.id);
    G.R = {
      card, slots: dealSlots(card), revealed: [], readerId: rd.pid, readerTeamId: rd.teamId,
      order, start: G.cards % Math.max(1, order.length), turn: 0, state: 'pick', endsAt: null, guess: null, interrupt: null, current: null,
    };
    G.phase = 'card';
    G.played.add(card.id);
    fx('newCard', { readerId: rd.pid });
    startTurn();
  }

  function startTurn() {
    const R = G.R;
    R.state = 'pick'; R.guess = null; R.current = null;
    const tid = currentTeamId();
    if (!tid) { endCard(null, 0, { skipped: true }); return; }
    const secs = S().turnSeconds | 0;
    R.endsAt = secs ? now() + secs * 1000 : null;
    setTimer(secs * 1000, autoPick);
    fx('turn', { teamId: tid });
    broadcast();
  }

  function autoPick() {
    const R = G.R;
    if (!R || R.state !== 'pick') return;
    const free = R.slots.map((_, i) => i + 1).filter(n => !R.revealed.some(r => r.n === n));
    if (!free.length) return endCard(null, 0);
    doPick(free[Math.floor(Math.random() * free.length)], currentTeamId(), true);
  }

  function guessTimeout() {
    const R = G.R;
    if (!R || R.state !== 'guess') return;
    fx('timeout', { teamId: currentTeamId() });
    if (R.interrupt) restoreInterrupt(); else nextTurn();
  }

  function doPick(n, tid, auto = false) {
    const R = G.R;
    if (G.phase !== 'card' || !R || R.state !== 'pick' || R.interrupt || currentTeamId() !== tid) return 'Não é a vez do seu time.';
    n = Number(n);
    if (!(n >= 1 && n <= R.slots.length) || R.revealed.some(r => r.n === n)) return 'Escolha outro número.';
    const slot = R.slots[n - 1];
    R.revealed.push({ n, teamId: tid, kind: slot.kind });
    R.current = n;
    if (slot.kind === 'lose') {
      fx('lose', { teamId: tid, n });
      R.state = 'pause'; R.endsAt = null;
      setTimer(3500, nextTurn);
      broadcast();
      return null;
    }
    if (slot.kind === 'extra') { teamOf(tid).extra++; fx('extra', { teamId: tid, n }); }
    else fx('clue', { teamId: tid, n, auto });
    R.state = 'guess';
    const secs = S().turnSeconds | 0;
    R.endsAt = secs ? now() + secs * 1000 : null;
    setTimer(secs * 1000, guessTimeout);
    broadcast();
    return null;
  }

  function nextTurn() {
    if (G.phase !== 'card' || !G.R) return;
    if (G.R.revealed.length >= G.R.slots.length) { endCard(null, 0); return; }
    G.R.turn++;
    startTurn();
  }

  function restoreInterrupt() {
    const R = G.R;
    const s = R.interrupt.saved;
    R.interrupt = null;
    R.state = s.state; R.guess = s.guess;
    R.endsAt = s.remaining ? now() + s.remaining : null;
    setTimer(s.remaining, s.state === 'pick' ? autoPick : guessTimeout);
    if (!s.remaining && (S().turnSeconds | 0)) { R.endsAt = now() + 15000; setTimer(15000, s.state === 'pick' ? autoPick : guessTimeout); }
    broadcast();
  }

  function correct(tid, auto) {
    const pts = worth();
    const t = teamOf(tid);
    t.score += pts;
    for (const id of t.members) { const p = P.get(id); if (p) { p.stats.hits++; p.stats.points += pts; } }
    fx('correct', { teamId: tid, pts, auto: !!auto, answer: G.R.card.answer });
    endCard(tid, pts);
  }

  function endCard(winnerTeamId, pts, { skipped = false } = {}) {
    const R = G.R;
    setTimer(0);
    if (!R) return;
    G.cards++;
    if (!D.usedCards.includes(R.card.id)) D.usedCards.push(R.card.id);
    store.save();
    const reader = P.get(R.readerId);
    if (reader) reader.stats.reads++;
    G.last = {
      answer: R.card.answer, type: R.card.type, typeLabel: TYPES[R.card.type], area: R.card.area, difficulty: R.card.difficulty,
      winnerTeamId, pts, cluesUsed: R.revealed.length, readerId: R.readerId, skipped,
    };
    if (!winnerTeamId) fx(skipped ? 'skipped' : 'nobody', { answer: R.card.answer });
    G.R = null;
    G.phase = 'reveal';
    const secs = Math.max(4, S().revealSeconds | 0);
    G.endsAt = now() + secs * 1000;
    const top = Math.max(0, ...G.teams.map(t => t.score));
    setTimer(secs * 1000, top >= S().goal ? finishGame : newCard);
    broadcast();
  }

  function finishGame() {
    setTimer(0);
    if (G.R) { G.R = null; }
    G.phase = 'end'; G.endsAt = null;
    const sorted = G.teams.slice().sort((a, b) => b.score - a.score);
    const top = sorted.length ? sorted[0].score : 0;
    G.winners = sorted.filter(t => t.score === top && top > 0).map(t => t.id);
    if (G.cards) {
      D.games.push({ at: now(), mode: S().mode, winner: sorted[0] ? sorted[0].name : '', teams: sorted.map(t => ({ name: t.name, score: t.score })) });
      if (D.games.length > 200) D.games.splice(0, D.games.length - 200);
      store.save();
    }
    fx('end', { winners: G.winners });
    broadcast();
  }

  function resetScores() {
    for (const t of G.teams) { t.score = 0; t.extra = 0; t.readIdx = 0; }
    for (const p of P.values()) p.stats = { hits: 0, points: 0, reads: 0 };
    G.cards = 0; G.last = null; G.played.clear(); G.winners = null;
  }

  function toLobby() {
    setTimer(0);
    G.phase = 'lobby'; G.R = null; G.teams = []; G.last = null; G.message = ''; G.endsAt = null; G.winners = null;
    for (const p of P.values()) p.teamId = null;
    // quem saiu durante o jogo não fica ocupando lugar na lista
    for (const [id, p] of P) if (!p.online) P.delete(id);
    ensureHost();
  }

  // ---------- Estado enviado às telas ----------
  function publicState() {
    const R = G.R;
    const showClue = !!S().showClueOnTV;
    const counts = {};
    const lv = { facil: 0, medio: 0, dificil: 0 };
    for (const c of deck.cards) { counts[c.area] = (counts[c.area] || 0) + 1; lv[c.difficulty || 'medio']++; }
    return {
      hub: { game: HUB.game }, uno: HUB.game === 'uno' ? uno.publicState() : null, unoSettings: D.uno,
      phase: G.phase, serverNow: now(), url: playerUrl(), platform,
      settings: S(), hostId: G.hostId, message: G.message, endsAt: G.endsAt,
      areas: deck.areas.map(a => ({ ...a, count: counts[a.id] || 0 })), deckSize: deck.cards.length, levelCounts: lv,
      playableCount: deck.cards.filter(levelOk).length, extraFiles: deck.extraFiles, avatars: AVATARS,
      online: { url: S().cardsUrl, syncing: ON.syncing, at: ON.at, files: ON.files, error: ON.error, count: deck.onlineCount },
      players: [...P.values()].sort((a, b) => a.joinedAt - b.joinedAt).map(p => ({ id: p.id, name: p.name, avatar: p.avatar, color: p.color, areas: p.areas, teamId: p.teamId, online: p.online, stats: p.stats })),
      teams: G.teams.map(t => ({ id: t.id, name: t.name, emoji: t.emoji, color: t.color, members: t.members, score: t.score, extra: t.extra, solo: t.solo })),
      round: R ? {
        area: R.card.area, type: R.card.type, typeLabel: TYPES[R.card.type], difficulty: R.card.difficulty, total: R.slots.length,
        readerId: R.readerId, readerTeamId: R.readerTeamId, readerOnline: !!(P.get(R.readerId) && P.get(R.readerId).online),
        revealed: R.revealed.map(r => ({ n: r.n, teamId: r.teamId, kind: r.kind, text: r.kind === 'clue' && showClue ? R.slots[r.n - 1].text : null })),
        current: R.current, state: R.state, teamId: currentTeamId(), interruptTeamId: R.interrupt ? R.interrupt.teamId : null,
        endsAt: R.endsAt, guess: R.guess, worth: worth(),
      } : null,
      last: G.last, cardsPlayed: G.cards, winners: G.winners,
    };
  }

  function privateFor(pid) {
    const p = P.get(pid);
    if (!p) return null;
    const R = G.R;
    const isReader = !!(R && R.readerId === pid);
    const readerOff = !!(R && !(P.get(R.readerId) && P.get(R.readerId).online));
    return {
      id: p.id, name: p.name, avatar: p.avatar, color: p.color, areas: p.areas, teamId: p.teamId,
      isHost: G.hostId === pid, isReader, uno: HUB.game === 'uno' ? uno.privateFor(pid) : null,
      canJudge: !!R && (isReader || (G.hostId === pid && readerOff && R.readerTeamId !== null)),
      card: isReader && R ? {
        answer: R.card.answer, type: R.card.type, typeLabel: TYPES[R.card.type], area: R.card.area,
        slots: R.slots.map((s, i) => ({ n: i + 1, kind: s.kind, text: s.text, revealed: R.revealed.some(r => r.n === i + 1) })),
      } : null,
    };
  }

  let bT = null;
  function broadcast() {
    if (bT) return;
    bT = setTimeout(() => {
      bT = null;
      const st = publicState();
      for (const s of io.sockets.sockets.values()) {
        if (s.data.pid) s.emit('state', { ...st, me: privateFor(s.data.pid) });
        else s.emit('state', st);
      }
    }, 25);
  }

  function attach(p, socket) {
    p.sockets.add(socket.id);
    socket.data.pid = p.id;
    const wasOff = !p.online;
    p.online = true; p.lastSeen = now();
    if (!G.hostId || !P.get(G.hostId)) G.hostId = p.id;
    ensureHost();
    if (wasOff && G.phase === 'waiting') setTimeout(() => { if (G.phase === 'waiting') newCard(); }, 800);
  }

  // ---------- Sockets ----------
  io.on('connection', (socket) => {
    const a = socket.handshake.auth || {};
    const isScreen = a.role === 'screen' && a.token === token;
    socket.data.role = isScreen ? 'screen' : 'player';
    socket.data.cid = String(a.clientId || '').replace(/[^\w-]/g, '').slice(0, 40);
    const known = socket.data.cid && P.get(socket.data.cid);
    if (!isScreen && known) attach(known, socket);
    broadcast();

    const me = () => P.get(socket.data.pid);
    const isHost = () => isScreen || (socket.data.pid && socket.data.pid === G.hostId);
    const reply = (cb, err) => { if (typeof cb === 'function') cb(err ? { error: err } : { ok: true }); else if (err) socket.emit('toast', err); };

    socket.on('disconnect', () => {
      const p = me();
      if (!p) return;
      p.sockets.delete(socket.id);
      if (p.sockets.size) return;
      p.online = false; p.lastSeen = now();
      setTimeout(() => { ensureHost(); broadcast(); }, 15500);
      // o time da vez saiu inteiro? passa a vez
      const R = G.R;
      if (G.phase === 'card' && R && !R.interrupt && R.state !== 'pause') {
        const tid = R.order.length ? R.order[(R.start + R.turn) % R.order.length] : null;
        if (tid && !teamOnline(teamOf(tid))) nextTurn();
      }
      broadcast();
    });

    // --- Jogador ---
    socket.on('join', ({ name, areas, avatar } = {}, cb) => {
      if (isScreen) return reply(cb, 'Tela não entra como jogador.');
      const nm = cleanName(name);
      if (!nm) return reply(cb, 'Digite seu nome.');
      const validAreas = (Array.isArray(areas) ? areas : []).filter(x => deck.areas.some(a => a.id === x));
      const cid = socket.data.cid || uid();
      socket.data.cid = cid;
      let p = P.get(cid);
      // mesmo nome de alguém que caiu (ex.: abriu em outro navegador): recupera o lugar, o time e os pontos
      const ghost = !p && [...P.values()].find(o => !o.online && o.name.toLowerCase() === nm.toLowerCase());
      if (ghost) {
        P.delete(ghost.id);
        const old = ghost.id;
        ghost.id = cid;
        P.set(cid, ghost);
        for (const t of G.teams) { t.members = t.members.map(id => id === old ? cid : id); if (t.id === 't' + old) t.id = 't' + cid; }
        if (ghost.teamId === 't' + old) ghost.teamId = 't' + cid;
        if (G.R) { if (G.R.readerId === old) G.R.readerId = cid; G.R.order = G.R.order.map(id => id === 't' + old ? 't' + cid : id); if (G.R.readerTeamId === 't' + old) G.R.readerTeamId = 't' + cid; for (const r of G.R.revealed) if (r.teamId === 't' + old) r.teamId = 't' + cid; if (G.R.interrupt && G.R.interrupt.teamId === 't' + old) G.R.interrupt.teamId = 't' + cid; }
        if (G.last && G.last.winnerTeamId === 't' + old) G.last.winnerTeamId = 't' + cid;
        if (G.winners) G.winners = G.winners.map(id => id === 't' + old ? 't' + cid : id);
        if (G.hostId === old) G.hostId = cid;
        p = ghost;
      }
      let finalName = nm;
      const taken = (n) => [...P.values()].some(o => o.id !== cid && o.name.toLowerCase() === n.toLowerCase());
      for (let i = 2; taken(finalName) && i < 50; i++) finalName = nm.slice(0, 17) + ' ' + i;
      if (!p) {
        const usedAv = new Set([...P.values()].map(x => x.avatar));
        const av = (AVATARS.includes(avatar) && !usedAv.has(avatar)) ? avatar : (AVATARS.find(x => !usedAv.has(x)) || AVATARS[P.size % AVATARS.length]);
        p = { id: cid, name: finalName, areas: validAreas, avatar: av, color: PLAYER_COLORS[P.size % PLAYER_COLORS.length], teamId: null, online: false, sockets: new Set(), joinedAt: now(), lastSeen: now(), stats: { hits: 0, points: 0, reads: 0 } };
        P.set(cid, p);
        fx('joined', { name: finalName, avatar: av });
      } else {
        p.name = finalName; p.areas = validAreas;
        if (AVATARS.includes(avatar) && ![...P.values()].some(o => o.id !== p.id && o.avatar === avatar)) p.avatar = avatar;
        const t = teamOf(p.teamId);
        if (t && t.solo) { t.name = finalName; t.emoji = p.avatar; }
      }
      attach(p, socket);
      placeLatePlayer(p);
      broadcast();
      if (typeof cb === 'function') cb({ ok: true, id: cid });
    });

    socket.on('pick', (n, cb) => { const p = me(); if (!p) return reply(cb, 'Entre no jogo primeiro.'); reply(cb, doPick(n, p.teamId)); });

    socket.on('guess', (text, cb) => {
      const p = me(); const R = G.R;
      if (!p || !R || G.phase !== 'card' || R.state !== 'guess' || currentTeamId() !== p.teamId) return reply(cb, 'Agora não é a vez do seu time palpitar.');
      text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!text) return reply(cb, 'Digite o palpite.');
      R.guess = { text, by: p.name, teamId: p.teamId };
      if (matches(R.card, text)) { correct(p.teamId, true); return reply(cb); }
      fx('guess', { teamId: p.teamId, text, by: p.name });
      broadcast();
      reply(cb);
    });

    socket.on('pass', (cb) => {
      const p = me(); const R = G.R;
      if (!p || !R || G.phase !== 'card' || R.state !== 'guess' || currentTeamId() !== p.teamId) return reply(cb, 'Agora não é a vez do seu time.');
      fx('pass', { teamId: p.teamId });
      if (R.interrupt) restoreInterrupt(); else nextTurn();
      reply(cb);
    });

    socket.on('judge', (ok, cb) => {
      const p = me(); const R = G.R;
      const pv = p && privateFor(p.id);
      if (!pv || !pv.canJudge || !R || R.state !== 'guess') return reply(cb, 'Só o leitor confirma o palpite.');
      const tid = currentTeamId();
      if (ok) { correct(tid, false); return reply(cb); }
      fx('wrong', { teamId: tid, text: R.guess ? R.guess.text : '' });
      if (R.interrupt) restoreInterrupt(); else nextTurn();
      reply(cb);
    });

    socket.on('extra', (cb) => {
      const p = me(); const R = G.R;
      const t = p && teamOf(p.teamId);
      if (!t || !R || G.phase !== 'card' || R.interrupt || !['pick', 'guess'].includes(R.state)) return reply(cb, 'Agora não dá para usar o palpite extra.');
      if (t.extra < 1) return reply(cb, 'Seu time não tem palpite extra.');
      if (t.id === R.readerTeamId) return reply(cb, 'O time do leitor não palpita nesta carta.');
      if (t.id === currentTeamId()) return reply(cb, 'Já é a vez do seu time: é só palpitar.');
      t.extra--;
      R.interrupt = { teamId: t.id, saved: { state: R.state, guess: R.guess, remaining: R.endsAt ? Math.max(3000, R.endsAt - now()) : 0 } };
      R.state = 'guess'; R.guess = null;
      const secs = (S().turnSeconds | 0) ? Math.min(30, S().turnSeconds | 0) : 0;
      R.endsAt = secs ? now() + secs * 1000 : null;
      setTimer(secs * 1000, guessTimeout);
      fx('interrupt', { teamId: t.id, by: p.name });
      broadcast();
      reply(cb);
    });

    // --- Anfitrião (o primeiro que entrou; a TV também pode pelo controle remoto) ---
    socket.on('host:settings', (patch = {}, cb) => {
      if (!isHost()) return reply(cb, 'Só o anfitrião muda as regras.');
      const s = S();
      if (G.phase === 'lobby') {
        if (['individual', 'duplas', 'grupos'].includes(patch.mode)) s.mode = patch.mode;
        if (patch.groups !== undefined) s.groups = Math.max(2, Math.min(8, patch.groups | 0));
      }
      if (patch.goal !== undefined) s.goal = Math.max(20, Math.min(1000, patch.goal | 0));
      if (['facil', 'medio', 'dificil', 'todas'].includes(patch.difficulty)) s.difficulty = patch.difficulty;
      if (patch.turnSeconds !== undefined) s.turnSeconds = Math.max(0, Math.min(300, patch.turnSeconds | 0));
      if (patch.specials !== undefined) s.specials = !!patch.specials;
      if (patch.sfx !== undefined) s.sfx = !!patch.sfx;
      if (patch.showClueOnTV !== undefined) s.showClueOnTV = !!patch.showClueOnTV;
      store.save();
      broadcast();
      reply(cb);
    });
    socket.on('host:start', (cb) => {
      if (!isHost()) return reply(cb, 'Só o anfitrião começa o jogo.');
      if (!['lobby', 'teams', 'end'].includes(G.phase)) return reply(cb, 'O jogo já começou.');
      const err = startError();
      if (err) return reply(cb, err);
      buildTeams(); resetScores();
      G.phase = 'teams';
      fx('teams');
      broadcast();
      reply(cb);
    });
    socket.on('host:go', (cb) => {
      if (!isHost()) return reply(cb, 'Só o anfitrião começa o jogo.');
      if (G.phase !== 'teams') return reply(cb, 'Sorteie os times primeiro.');
      resetScores();
      newCard();
      reply(cb);
    });
    socket.on('host:again', (cb) => {
      if (!isHost()) return reply(cb, 'Só o anfitrião faz isso.');
      if (G.phase !== 'end') return reply(cb);
      resetScores();
      for (const p of P.values()) if (p.online && !p.teamId) placeLatePlayer(p);
      G.phase = 'teams';
      broadcast();
      reply(cb);
    });
    socket.on('host:skip', (cb) => { if (!isHost()) return reply(cb, 'Só o anfitrião pula a carta.'); if (G.phase === 'card') endCard(null, 0, { skipped: true }); reply(cb); });
    socket.on('host:next', (cb) => { if (!isHost()) return reply(cb, 'Só o anfitrião faz isso.'); if (G.phase === 'reveal') { const top = Math.max(0, ...G.teams.map(t => t.score)); if (top >= S().goal) finishGame(); else newCard(); } else if (G.phase === 'waiting') newCard(); reply(cb); });
    socket.on('host:end', (cb) => { if (!isHost()) return reply(cb, 'Só o anfitrião encerra o jogo.'); if (['card', 'reveal', 'waiting'].includes(G.phase)) finishGame(); reply(cb); });
    socket.on('host:lobby', (cb) => { if (!isHost()) return reply(cb, 'Só o anfitrião faz isso.'); toLobby(); broadcast(); reply(cb); });
    socket.on('host:kick', (pid, cb) => {
      if (!isHost()) return reply(cb, 'Só o anfitrião remove jogadores.');
      const p = P.get(pid);
      if (!p || pid === socket.data.pid) return reply(cb);
      for (const sid of p.sockets) { const s = io.sockets.sockets.get(sid); if (s) { s.emit('kicked'); s.data.pid = null; } }
      P.delete(pid);
      for (const t of G.teams) t.members = t.members.filter(id => id !== pid);
      G.teams = G.teams.filter(t => t.members.length);
      if (G.R && G.R.readerId === pid && G.phase === 'card') endCard(null, 0, { skipped: true });
      if (G.hostId === pid) { G.hostId = null; ensureHost(); }
      broadcast();
      reply(cb);
    });
    socket.on('host:uploadDeck', ({ text, name } = {}, cb) => {
      if (!isHost()) return reply(cb, 'Só o anfitrião envia cartas.');
      let raw = String(text || '').replace(/^\uFEFF/, '').trim();
      // aceita o texto colado de uma IA com ```json ... ```
      const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fence) raw = fence[1].trim();
      let json;
      try { json = JSON.parse(raw); } catch (e) { return reply(cb, 'O arquivo não é um JSON válido: ' + e.message.slice(0, 120)); }
      const { decks, errors } = parseDecks(json, { extra: true, fallbackName: String(name || 'Extras').replace(/\.json$/i, '') });
      if (!decks.length) return reply(cb, errors[0] || 'Nenhuma carta válida no arquivo.');
      const fileName = `${Date.now()}-${simplify(decks[0].area.name).replace(/ /g, '-').slice(0, 30) || 'cartas'}.json`;
      const out = decks.map(d => ({ area: d.area, cards: d.cards.map(c => ({ id: c.id, type: c.type, difficulty: c.difficulty, answer: c.answer, aliases: c.aliases, clues: c.clues })) }));
      fs.writeFileSync(path.join(deck.extraDir, fileName), JSON.stringify(out, null, 1));
      deck = loadDeck(dataDir);
      const added = decks.reduce((n, d) => n + d.cards.length, 0);
      broadcast();
      if (typeof cb === 'function') cb({ ok: true, added, areas: decks.map(d => `${d.area.emoji} ${d.area.name}`), errors: errors.slice(0, 8), skipped: errors.length });
    });
    socket.on('host:deleteDeck', (file, cb) => {
      if (!isHost()) return reply(cb, 'Só o anfitrião remove cartas.');
      const f = path.basename(String(file || ''));
      if (!f.endsWith('.json')) return reply(cb, 'Arquivo inválido.');
      try { fs.unlinkSync(path.join(deck.extraDir, f)); } catch (e) { return reply(cb, 'Arquivo não encontrado.'); }
      deck = loadDeck(dataDir);
      broadcast();
      reply(cb);
    });
    socket.on('host:cardsUrl', async (url, cb) => {
      if (!isHost()) return reply(cb, 'Só o anfitrião muda a pasta de cartas.');
      url = String(url || '').trim().slice(0, 500);
      if (url && !/^https?:\/\//i.test(url)) return reply(cb, 'Cole o link completo, começando com https://');
      S().cardsUrl = url;
      store.save();
      if (!url) {
        try { for (const f of fs.readdirSync(deck.onlineDir)) if (f.endsWith('.json')) fs.unlinkSync(path.join(deck.onlineDir, f)); } catch (e) { /* nada */ }
        ON.files = []; ON.error = null; D.onlineFiles = []; deck = loadDeck(dataDir); broadcast(); return reply(cb);
      }
      const r = await syncCards();
      if (typeof cb === 'function') cb(r.error ? { error: r.error } : { ok: true });
    });
    socket.on('host:syncCards', async (cb) => {
      if (!isHost()) return reply(cb, 'Só o anfitrião atualiza as cartas.');
      if (!S().cardsUrl) return reply(cb, 'Cole primeiro o link da pasta de cartas.');
      const r = await syncCards();
      if (typeof cb === 'function') cb(r.error ? { error: r.error } : { ok: true });
    });
    // --- Hub ---
    socket.on('hub:select', (game, cb) => {
      if (!isHost()) return reply(cb, 'Só o anfitrião escolhe o jogo.');
      if (!['perfil', 'uno'].includes(game)) return reply(cb, 'Jogo desconhecido.');
      if (HUB.game !== game) { toLobby(); uno.reset(); }
      HUB.game = game;
      fx('game', { game });
      broadcast();
      reply(cb);
    });
    socket.on('hub:home', (cb) => {
      if (!isHost()) return reply(cb, 'Só o anfitrião troca de jogo.');
      toLobby(); uno.reset();
      HUB.game = 'home';
      broadcast();
      reply(cb);
    });
    socket.on('setAreas', (areas, cb) => {
      const p = me(); if (!p) return reply(cb);
      p.areas = (Array.isArray(areas) ? areas : []).filter(x => deck.areas.some(a => a.id === x));
      broadcast(); reply(cb);
    });

    // --- UNO ---
    const unoReply = (cb, err) => { reply(cb, err || null); };
    socket.on('uno:settings', (patch = {}, cb) => {
      if (!isHost()) return reply(cb, 'Só o anfitrião muda as regras.');
      const s = D.uno;
      if (['classic', 'flip', 'nomercy'].includes(patch.variant)) s.variant = patch.variant;
      for (const k of ['stack', 'sevenZero', 'jumpIn']) if (patch[k] !== undefined) s[k] = !!patch[k];
      if (patch.goal !== undefined) s.goal = Math.max(50, Math.min(5000, patch.goal | 0));
      if (patch.turnSeconds !== undefined) s.turnSeconds = Math.max(0, Math.min(120, patch.turnSeconds | 0));
      store.save(); broadcast(); reply(cb);
    });
    socket.on('uno:start', (cb) => {
      if (!isHost()) return reply(cb, 'Só o anfitrião começa.');
      if (HUB.game !== 'uno') return reply(cb, 'Abra o UNO primeiro.');
      const err = uno.start(onlinePlayers().sort((a, b) => a.joinedAt - b.joinedAt).map(p => p.id));
      broadcast(); reply(cb, err);
    });
    socket.on('uno:play', (cardId, cb) => { const p = me(); unoReply(cb, p ? uno.play(p.id, String(cardId)) : 'Entre no jogo.'); });
    socket.on('uno:draw', (cb) => { const p = me(); unoReply(cb, p ? uno.draw(p.id) : 'Entre no jogo.'); });
    socket.on('uno:pass', (cb) => { const p = me(); unoReply(cb, p ? uno.pass(p.id) : 'Entre no jogo.'); });
    socket.on('uno:color', (c, cb) => { const p = me(); unoReply(cb, p ? uno.chooseColor(p.id, String(c)) : 'Entre no jogo.'); });
    socket.on('uno:swap', (t, cb) => { const p = me(); unoReply(cb, p ? uno.chooseSwap(p.id, String(t)) : 'Entre no jogo.'); });
    socket.on('uno:uno', (cb) => { const p = me(); unoReply(cb, p ? uno.sayUno(p.id) : 'Entre no jogo.'); });
    socket.on('uno:catch', (t, cb) => { const p = me(); unoReply(cb, p ? uno.catchPlayer(p.id, String(t)) : 'Entre no jogo.'); });
    socket.on('uno:next', (cb) => { if (!isHost()) return reply(cb, 'Só o anfitrião faz isso.'); uno.next(); broadcast(); reply(cb); });
    socket.on('uno:skip', (cb) => { if (!isHost()) return reply(cb, 'Só o anfitrião faz isso.'); uno.skipTurn(); broadcast(); reply(cb); });
    socket.on('uno:end', (cb) => { if (!isHost()) return reply(cb, 'Só o anfitrião faz isso.'); uno.endMatch(); broadcast(); reply(cb); });
    socket.on('host:clearOnline', (cb) => {
      if (!isHost()) return reply(cb, 'Só o anfitrião faz isso.');
      for (const dir of [deck.onlineDir, deck.extraDir]) { try { for (const f of fs.readdirSync(dir)) if (f.endsWith('.json')) fs.unlinkSync(path.join(dir, f)); } catch (e) { /* nada */ } }
      ON.files = []; ON.error = null; ON.at = null; D.onlineFiles = []; D.onlineAt = null; store.save();
      deck = loadDeck(dataDir);
      broadcast(); reply(cb);
    });
    socket.on('uno:lobby', (cb) => { if (!isHost()) return reply(cb, 'Só o anfitrião faz isso.'); uno.reset(); broadcast(); reply(cb); });

    socket.on('host:transfer', (pid, cb) => {
      if (!isHost()) return reply(cb, 'Só o anfitrião faz isso.');
      if (P.get(pid)) G.hostId = pid;
      broadcast();
      reply(cb);
    });
  });

  // ---------- Inicia escutando (procura porta livre) ----------
  await new Promise((resolve, reject) => {
    const tryListen = (p, attempts) => {
      server.once('error', (e) => { if (e.code === 'EADDRINUSE' && attempts > 0) tryListen(p + 1, attempts - 1); else reject(e); });
      server.listen(p, '0.0.0.0', () => { actualPort = p; resolve(); });
    };
    tryListen(port, 20);
  });

  return {
    port: actualPort, token, store,
    playerUrl,
    close: () => { store.flush(); server.close(); },
  };
}

module.exports = { startServer };

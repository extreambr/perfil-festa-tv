// UNO: Clássico, Flip e Sem Piedade (No Mercy), com regras da casa opcionais.
// O motor não depende de socket: o servidor chama as ações e lê o estado.
const crypto = require('crypto');

const uid = () => crypto.randomBytes(5).toString('hex');
const now = () => Date.now();
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const LIGHT = ['r', 'y', 'g', 'b'];
const DARK = ['p', 't', 'o', 'v'];
const VARIANTS = { classic: 'UNO Clássico', flip: 'UNO Flip', nomercy: 'UNO Sem Piedade' };

// quanto cada carta faz comprar
const DRAW = { d1: 1, d2: 2, d4: 4, d5: 5, w2: 2, w4: 4, wrd4: 4, wd6: 6, wd10: 10 };
const WILDS_RESTRICTED = ['w4', 'w2', 'wdc']; // regra oficial: só pode jogar se não tiver a cor da mesa

function card(f, d) { return d ? { id: uid(), f, d } : { id: uid(), f }; }

function buildDeck(variant) {
  const deck = [];
  if (variant === 'flip') {
    const light = []; const dark = [];
    for (const c of LIGHT) {
      for (let n = 1; n <= 9; n++) light.push({ c, v: String(n) }, { c, v: String(n) });
      for (const v of ['d1', 'rev', 'skip', 'flip']) light.push({ c, v }, { c, v });
    }
    for (let i = 0; i < 4; i++) light.push({ c: 'k', v: 'w' }, { c: 'k', v: 'w2' });
    for (const c of DARK) {
      for (let n = 1; n <= 9; n++) dark.push({ c, v: String(n) }, { c, v: String(n) });
      for (const v of ['d5', 'rev', 'skipall', 'flip']) dark.push({ c, v }, { c, v });
    }
    for (let i = 0; i < 4; i++) dark.push({ c: 'k', v: 'w' }, { c: 'k', v: 'wdc' });
    shuffle(dark);
    light.forEach((f, i) => deck.push(card(f, dark[i])));
    return shuffle(deck);
  }
  if (variant === 'nomercy') {
    for (const c of LIGHT) {
      for (let n = 0; n <= 9; n++) deck.push(card({ c, v: String(n) }), card({ c, v: String(n) }));
      for (let i = 0; i < 3; i++) for (const v of ['d2', 'skip', 'rev', 'discall']) deck.push(card({ c, v }));
      for (let i = 0; i < 2; i++) for (const v of ['d4', 'skipall']) deck.push(card({ c, v }));
    }
    for (let i = 0; i < 8; i++) deck.push(card({ c: 'k', v: 'wrd4' }), card({ c: 'k', v: 'roulette' }));
    for (let i = 0; i < 4; i++) deck.push(card({ c: 'k', v: 'wd6' }), card({ c: 'k', v: 'wd10' }));
    return shuffle(deck);
  }
  for (const c of LIGHT) {
    deck.push(card({ c, v: '0' }));
    for (let n = 1; n <= 9; n++) deck.push(card({ c, v: String(n) }), card({ c, v: String(n) }));
    for (const v of ['skip', 'rev', 'd2']) deck.push(card({ c, v }), card({ c, v }));
  }
  for (let i = 0; i < 4; i++) deck.push(card({ c: 'k', v: 'w' }), card({ c: 'k', v: 'w4' }));
  return shuffle(deck);
}

function points(face) {
  const v = face.v;
  if (/^\d$/.test(v)) return Number(v);
  return { d1: 10, d2: 20, skip: 20, rev: 20, flip: 20, d5: 20, d4: 30, skipall: 30, discall: 30, w: 50, w4: 50, w2: 50, wdc: 60, wrd4: 50, wd6: 50, wd10: 50, roulette: 50 }[v] || 20;
}

class Uno {
  constructor({ settings, onChange, onFx, isOnline, nameOf }) {
    this.S = settings; // objeto persistente com as regras escolhidas
    this.onChange = onChange || (() => {});
    this.fx = onFx || (() => {});
    this.isOnline = isOnline || (() => true);
    this.nameOf = nameOf || ((id) => id);
    this.timer = null;
    this.reset();
  }

  reset() {
    clearTimeout(this.timer);
    this.U = { phase: 'lobby', scores: {}, round: 0, players: [], starter: -1 };
  }

  get rules() {
    const s = this.S;
    return {
      variant: VARIANTS[s.variant] ? s.variant : 'classic',
      stack: s.variant === 'nomercy' ? true : !!s.stack,
      sevenZero: s.variant === 'nomercy' ? true : !!s.sevenZero,
      jumpIn: !!s.jumpIn,
      goal: s.goal || 500,
      turnSeconds: s.turnSeconds | 0,
    };
  }

  // ---------- ajudas ----------
  face(c) { return this.U.side === 'dark' && c.d ? c.d : c.f; }
  other(c) { return c.d ? (this.U.side === 'dark' ? c.f : c.d) : null; }
  top() { const d = this.U.discard; return d[d.length - 1]; }
  topFace() { return this.face(this.top()); }
  active() { return this.U.order.filter(id => !this.U.out.includes(id)); }
  curPid() { return this.U.order[this.U.cur]; }
  hand(pid) { return this.U.hands[pid] || []; }
  nextIndex(i, dir = this.U.dir) {
    const n = this.U.order.length;
    let j = i;
    for (let k = 0; k < n; k++) { j = (j + dir + n) % n; if (!this.U.out.includes(this.U.order[j])) return j; }
    return i;
  }
  nextPid() { return this.U.order[this.nextIndex(this.U.cur)]; }
  advance(steps) { for (let i = 0; i < steps; i++) this.U.cur = this.nextIndex(this.U.cur); this.startTurn(); }

  drawOne() {
    const U = this.U;
    if (!U.deck.length) {
      const top = U.discard.pop();
      U.deck = shuffle(U.discard);
      U.discard = [top];
      if (!U.deck.length) return null;
      this.fx('reshuffle', {});
    }
    return U.deck.pop();
  }
  give(pid, n) {
    let got = 0;
    for (let i = 0; i < n; i++) { const c = this.drawOne(); if (!c) break; this.hand(pid).push(c); got++; }
    this.clearUno(pid);
    return got;
  }
  drawUntilColor(pid, color) {
    let got = 0;
    for (let i = 0; i < 60; i++) {
      const c = this.drawOne(); if (!c) break;
      this.hand(pid).push(c); got++;
      if (this.face(c).c === color) break;
    }
    this.clearUno(pid);
    return got;
  }
  clearUno(pid) { if (this.hand(pid).length > 2) this.U.saidUno = this.U.saidUno.filter(x => x !== pid); if (this.U.catchable === pid && this.hand(pid).length !== 1) this.U.catchable = null; }

  canPlay(pid, c) {
    const U = this.U;
    if (U.phase !== 'playing' || U.awaiting) return false;
    const f = this.face(c);
    const t = this.topFace();
    const myTurn = this.curPid() === pid;
    if (!myTurn) {
      // cortar a vez: carta idêntica (mesma cor e mesmo valor), fora da vez
      return this.rules.jumpIn && !U.pending && f.c !== 'k' && f.c === t.c && f.v === t.v && !U.out.includes(pid);
    }
    if (U.drewId && c.id !== U.drewId) return false; // depois de comprar, só a carta comprada
    if (U.pending) {
      const val = DRAW[f.v];
      return !!val && val >= U.pending.last;
    }
    if (f.c === 'k') {
      if (this.rules.variant !== 'nomercy' && WILDS_RESTRICTED.includes(f.v)) {
        return !this.hand(pid).some(x => x.id !== c.id && this.face(x).c === U.color);
      }
      return true;
    }
    return f.c === U.color || (t.c !== 'k' && f.v === t.v);
  }

  // ---------- partida ----------
  start(playerIds) {
    const ids = playerIds.slice(0, 10);
    if (ids.length < 2) return 'Precisa de pelo menos 2 jogadores.';
    const U = this.U;
    const same = U.players.length && U.players.length === ids.length && ids.every(id => U.players.includes(id));
    if (!same) { U.players = shuffle(ids.slice()); U.starter = -1; }
    if (!same || U.phase === 'matchEnd' || U.phase === 'lobby') { U.scores = {}; U.round = 0; U.champion = null; U.ended = false; }
    for (const id of U.players) if (!(id in U.scores)) U.scores[id] = 0;
    this.newRound();
    return null;
  }

  newRound() {
    const U = this.U;
    clearTimeout(this.timer);
    U.round++;
    U.order = U.players.slice();
    U.out = []; U.saidUno = []; U.catchable = null;
    U.side = 'light'; U.dir = 1; U.pending = null; U.awaiting = null; U.drewId = null;
    U.deck = buildDeck(this.rules.variant);
    U.hands = {};
    for (const id of U.order) U.hands[id] = [];
    for (let i = 0; i < 7; i++) for (const id of U.order) U.hands[id].push(U.deck.pop());
    // primeira carta da mesa: sempre um número
    let first;
    for (let i = 0; i < 200; i++) {
      first = U.deck.pop();
      if (/^\d$/.test(first.f.v)) break;
      U.deck.unshift(first);
    }
    U.discard = [first];
    U.color = this.face(first).c;
    U.starter = (U.starter + 1) % U.order.length;
    U.cur = U.starter;
    U.phase = 'playing';
    U.result = null; U.last = { type: 'start' };
    this.fx('round', { round: U.round });
    this.startTurn();
  }

  startTurn() {
    const U = this.U;
    U.drewId = null;
    U.turnAt = now();
    clearTimeout(this.timer);
    if (U.phase !== 'playing') return;
    const pid = U.awaiting ? U.awaiting.pid : this.curPid();
    const secs = this.rules.turnSeconds;
    const ms = !this.isOnline(pid) ? 12000 : secs ? secs * 1000 : 0;
    U.turnEndsAt = ms ? now() + ms : null;
    if (ms) this.timer = setTimeout(() => this.autoPlay(), ms);
    this.onChange();
  }

  autoPlay() {
    const U = this.U;
    if (U.phase !== 'playing') return;
    if (U.awaiting) {
      const a = U.awaiting;
      if (a.type === 'swap') { const others = this.active().filter(x => x !== a.pid); return this.chooseSwap(a.pid, others[Math.floor(Math.random() * others.length)]); }
      const counts = {};
      for (const c of this.hand(a.pid)) { const f = this.face(c); if (f.c !== 'k') counts[f.c] = (counts[f.c] || 0) + 1; }
      const cols = U.side === 'dark' ? DARK : LIGHT;
      const best = cols.slice().sort((x, y) => (counts[y] || 0) - (counts[x] || 0))[0];
      return this.chooseColor(a.pid, best);
    }
    const pid = this.curPid();
    this.fx('auto', { pid });
    if (U.drewId) {
      const c = this.hand(pid).find(x => x.id === U.drewId);
      if (this.rules.variant === 'nomercy' && c && this.canPlay(pid, c)) return this.play(pid, c.id);
      return this.pass(pid);
    }
    this.draw(pid);
    if (U.drewId && U.phase === 'playing' && !U.awaiting) {
      const c = this.hand(pid).find(x => x.id === U.drewId);
      if (this.rules.variant === 'nomercy' && c) this.play(pid, c.id); else this.pass(pid);
    }
  }

  // ---------- ações dos jogadores ----------
  play(pid, cardId) {
    const U = this.U;
    if (U.phase !== 'playing') return 'A rodada não está em andamento.';
    const h = this.hand(pid);
    const c = h.find(x => x.id === cardId);
    if (!c) return 'Essa carta não está na sua mão.';
    if (!this.canPlay(pid, c)) return this.curPid() === pid ? 'Essa carta não pode ser jogada agora.' : 'Espere a sua vez.';
    if (U.catchable && U.catchable !== pid) U.catchable = null; // próximo jogador agiu: acabou a chance de pegar no flagra
    const jumped = this.curPid() !== pid;
    if (jumped) { U.cur = U.order.indexOf(pid); this.fx('jumpin', { pid }); }
    h.splice(h.indexOf(c), 1);
    U.discard.push(c);
    U.drewId = null;
    const f = this.face(c);
    // descartar tudo (Sem Piedade): sai junto todas as cartas da mesma cor
    let extra = 0;
    if (f.v === 'discall') {
      const same = h.filter(x => this.face(x).c === f.c);
      for (const x of same) { h.splice(h.indexOf(x), 1); U.discard.splice(U.discard.length - 1, 0, x); extra++; }
    }
    U.last = { type: 'play', pid, face: f, extra };
    this.fx('play', { pid, face: f, extra });
    if (h.length === 1) { if (!U.saidUno.includes(pid)) U.catchable = pid; else this.fx('uno', { pid }); }
    if (f.c === 'k') {
      U.awaiting = { type: 'color', pid, face: f };
      this.startTurn();
      return null;
    }
    U.color = f.c;
    this.resolve(pid, f);
    return null;
  }

  chooseColor(pid, color) {
    const U = this.U;
    const a = U.awaiting;
    if (!a || a.pid !== pid || (a.type !== 'color' && a.type !== 'roulette')) return 'Agora não é hora de escolher cor.';
    const cols = U.side === 'dark' ? DARK : LIGHT;
    if (!cols.includes(color)) return 'Cor inválida.';
    U.awaiting = null;
    if (a.type === 'roulette') {
      U.color = color;
      const got = this.drawUntilColor(pid, color);
      U.last = { type: 'roulette', pid, n: got, color };
      this.fx('roulette', { pid, n: got, color });
      if (this.checkMercy()) return null;
      U.cur = U.order.indexOf(pid);
      this.advance(1);
      return null;
    }
    U.color = color;
    this.fx('color', { pid, color });
    if (a.flip) { this.advance(1); return null; }
    this.resolve(pid, a.face);
    return null;
  }

  chooseSwap(pid, target) {
    const U = this.U;
    const a = U.awaiting;
    if (!a || a.type !== 'swap' || a.pid !== pid) return 'Agora não é hora de trocar.';
    if (!this.active().includes(target) || target === pid) return 'Escolha outro jogador.';
    U.awaiting = null;
    [U.hands[pid], U.hands[target]] = [U.hands[target], U.hands[pid]];
    for (const x of [pid, target]) { this.clearUno(x); if (this.hand(x).length === 1 && !U.saidUno.includes(x)) U.catchable = null; }
    U.last = { type: 'swap', pid, target };
    this.fx('swap', { pid, target });
    if (this.hand(pid).length === 0) return this.winRound(pid), null;
    this.advance(1);
    return null;
  }

  resolve(pid, f) {
    const U = this.U;
    const r = this.rules;
    const n = this.active().length;
    // última carta: o efeito de compra ainda vale (conta para os pontos) e a rodada acaba
    if (!this.hand(pid).length) {
      if (DRAW[f.v]) { if (f.v === 'wrd4') U.dir *= -1; const victim = this.nextPid(); this.give(victim, (U.pending ? U.pending.n : 0) + DRAW[f.v]); U.pending = null; }
      this.winRound(pid);
      return;
    }
    const v = f.v;
    if (v === '7' && r.sevenZero && n > 1) { U.awaiting = { type: 'swap', pid }; this.startTurn(); return; }
    if (v === '0' && r.sevenZero) {
      const ids = this.active();
      const hs = ids.map(id => U.hands[id]);
      ids.forEach((id, i) => { U.hands[id] = hs[(i - U.dir + ids.length) % ids.length]; });
      ids.forEach(id => this.clearUno(id));
      U.catchable = null;
      this.fx('rotate', { pid });
      this.advance(1);
      return;
    }
    if (DRAW[v]) {
      if (v === 'wrd4') U.dir *= -1;
      if (r.stack) {
        U.pending = { n: (U.pending ? U.pending.n : 0) + DRAW[v], last: DRAW[v] };
        this.advance(1);
      } else {
        const victim = this.nextPid();
        this.give(victim, DRAW[v]);
        U.last = { ...U.last, victim, n: DRAW[v] };
        this.fx('draw', { pid: victim, n: DRAW[v] });
        if (this.checkMercy()) return;
        this.advance(2);
      }
      return;
    }
    switch (v) {
      case 'skip': this.fx('skip', { pid: this.nextPid() }); this.advance(2); return;
      case 'skipall': this.fx('skipall', { pid }); this.advance(0); return;
      case 'rev': U.dir *= -1; this.fx('rev', { pid }); this.advance(n === 2 ? 2 : 1); return;
      case 'flip': {
        U.side = U.side === 'dark' ? 'light' : 'dark';
        const t = this.topFace();
        this.fx('flip', { pid, side: U.side });
        if (t.c === 'k') { U.awaiting = { type: 'color', pid, flip: true }; this.startTurn(); return; }
        U.color = t.c;
        this.advance(1);
        return;
      }
      case 'wdc': {
        const victim = this.nextPid();
        const got = this.drawUntilColor(victim, U.color);
        U.last = { ...U.last, victim, n: got };
        this.fx('draw', { pid: victim, n: got });
        if (this.checkMercy()) return;
        this.advance(2);
        return;
      }
      case 'roulette': {
        const victim = this.nextPid();
        U.awaiting = { type: 'roulette', pid: victim };
        this.startTurn();
        return;
      }
      default: this.advance(1);
    }
  }

  draw(pid) {
    const U = this.U;
    if (U.phase !== 'playing' || U.awaiting) return 'Agora não dá para comprar.';
    if (this.curPid() !== pid) return 'Espere a sua vez.';
    if (U.drewId) return 'Você já comprou: jogue a carta comprada ou passe a vez.';
    if (U.catchable && U.catchable !== pid) U.catchable = null;
    if (U.pending) {
      const n = U.pending.n;
      const got = this.give(pid, n);
      U.pending = null;
      U.last = { type: 'drawPenalty', pid, n: got };
      this.fx('draw', { pid, n: got });
      if (this.checkMercy()) return null;
      this.advance(1);
      return null;
    }
    if (this.rules.variant === 'nomercy') {
      // Sem Piedade: compra até achar uma carta que dá para jogar
      let got = 0; let last = null;
      for (let i = 0; i < 40; i++) {
        last = this.drawOne(); if (!last) break;
        this.hand(pid).push(last); got++;
        if (this.canPlay(pid, last)) break;
      }
      this.clearUno(pid);
      U.last = { type: 'draw', pid, n: got };
      this.fx('draw', { pid, n: got, self: true });
      if (this.checkMercy()) return null;
      if (last && this.canPlay(pid, last)) { U.drewId = last.id; this.onChange(); } else this.advance(1);
      return null;
    }
    const c = this.drawOne();
    if (!c) { this.advance(1); return null; }
    this.hand(pid).push(c);
    this.clearUno(pid);
    U.last = { type: 'draw', pid, n: 1 };
    this.fx('draw', { pid, n: 1, self: true });
    if (this.canPlay(pid, c)) { U.drewId = c.id; this.onChange(); } else this.advance(1);
    return null;
  }

  pass(pid) {
    const U = this.U;
    if (this.curPid() !== pid || !U.drewId) return 'Compre uma carta antes de passar.';
    if (this.rules.variant === 'nomercy') return 'No Sem Piedade, a carta comprada precisa ser jogada.';
    U.drewId = null;
    this.advance(1);
    return null;
  }

  sayUno(pid) {
    const U = this.U;
    if (U.phase !== 'playing') return null;
    const n = this.hand(pid).length;
    if (n > 2) return 'Só dá para gritar UNO com 2 cartas ou menos.';
    if (!U.saidUno.includes(pid)) U.saidUno.push(pid);
    if (U.catchable === pid) U.catchable = null;
    this.fx('uno', { pid });
    this.onChange();
    return null;
  }

  catchPlayer(by, target) {
    const U = this.U;
    if (U.phase !== 'playing' || U.catchable !== target || by === target) return 'Tarde demais!';
    if (this.hand(target).length !== 1 || U.saidUno.includes(target)) { U.catchable = null; return 'Não deu: já gritou UNO.'; }
    U.catchable = null;
    this.give(target, 2);
    U.last = { type: 'caught', pid: target, by };
    this.fx('caught', { pid: target, by });
    this.checkMercy();
    this.onChange();
    return null;
  }

  // Sem Piedade: quem junta 25 cartas ou mais está fora da rodada
  checkMercy() {
    const U = this.U;
    if (this.rules.variant !== 'nomercy') return false;
    let changed = false;
    for (const id of this.active()) {
      if (this.hand(id).length >= 25) {
        U.out.push(id);
        U.deck.unshift(...this.hand(id));
        U.hands[id] = [];
        this.fx('out', { pid: id });
        changed = true;
      }
    }
    if (!changed) return false;
    const left = this.active();
    if (left.length === 1) { this.winRound(left[0]); return true; }
    if (U.out.includes(this.curPid())) { U.pending = null; this.advance(1); return true; }
    return false;
  }

  winRound(pid) {
    const U = this.U;
    clearTimeout(this.timer);
    let pts = 0;
    const hands = [];
    for (const id of U.order) {
      if (id === pid) continue;
      const h = this.hand(id);
      const p = h.reduce((s, c) => s + points(this.face(c)), 0);
      pts += p;
      hands.push({ pid: id, out: U.out.includes(id), cards: h.map(c => this.face(c)), pts: p });
    }
    U.scores[pid] = (U.scores[pid] || 0) + pts;
    U.result = { winner: pid, pts, hands };
    const champ = Object.entries(U.scores).find(([, s]) => s >= this.rules.goal);
    U.phase = champ ? 'matchEnd' : 'roundEnd';
    U.champion = champ ? champ[0] : null;
    U.pending = null; U.awaiting = null; U.drewId = null;
    U.nextAt = U.phase === 'roundEnd' ? now() + 15000 : null;
    this.fx(champ ? 'matchEnd' : 'roundEnd', { pid, pts });
    if (U.phase === 'roundEnd') this.timer = setTimeout(() => { if (this.U.phase === 'roundEnd') this.newRound(); }, 15000);
    this.onChange();
  }

  next() { if (this.U.phase === 'roundEnd') this.newRound(); }

  /** Encerra a partida agora: vence quem tem mais pontos */
  endMatch() {
    const U = this.U;
    if (!['playing', 'roundEnd'].includes(U.phase)) return;
    clearTimeout(this.timer);
    const best = Object.entries(U.scores).sort((a, b) => b[1] - a[1])[0];
    U.champion = best && best[1] > 0 ? best[0] : null;
    if (!U.result) U.result = { winner: null, pts: 0, hands: [] };
    U.ended = true;
    U.phase = 'matchEnd';
    U.pending = null; U.awaiting = null; U.drewId = null; U.nextAt = null;
    this.fx('matchEnd', {});
    this.onChange();
  }
  skipTurn() { if (this.U.phase === 'playing') this.autoPlay(); }

  // ---------- estado para as telas ----------
  publicState() {
    const U = this.U;
    const r = this.rules;
    const base = { phase: U.phase, rules: r, variantName: VARIANTS[r.variant], scores: U.scores, round: U.round, players: U.players };
    if (!['playing', 'roundEnd', 'matchEnd'].includes(U.phase)) return base;
    const top = this.top();
    const deckTop = U.deck[U.deck.length - 1];
    return {
      ...base,
      side: U.side, dir: U.dir, color: U.color,
      top: this.face(top), topOther: this.other(top), prev: U.discard.length > 1 ? this.face(U.discard[U.discard.length - 2]) : null,
      deckCount: U.deck.length, deckBack: deckTop && deckTop.d ? this.other(deckTop) : null,
      order: U.order, cur: this.curPid(), counts: Object.fromEntries(U.order.map(id => [id, this.hand(id).length])),
      out: U.out, saidUno: U.saidUno, catchable: U.catchable,
      pending: U.pending, awaiting: U.awaiting ? { type: U.awaiting.type, pid: U.awaiting.pid } : null,
      last: U.last, turnEndsAt: U.turnEndsAt, result: U.result, champion: U.champion || null, nextAt: U.nextAt,
    };
  }

  privateFor(pid) {
    const U = this.U;
    if (!['playing', 'roundEnd', 'matchEnd'].includes(U.phase) || !U.hands || !U.hands[pid]) return null;
    const mine = this.curPid() === pid;
    return {
      hand: this.hand(pid).map(c => ({ id: c.id, face: this.face(c), other: this.other(c), ok: this.canPlay(pid, c) })),
      myTurn: mine && U.phase === 'playing' && !U.awaiting,
      canDraw: mine && U.phase === 'playing' && !U.awaiting && !U.drewId,
      canPass: mine && !!U.drewId && this.rules.variant !== 'nomercy',
      drewId: mine ? U.drewId : null,
      choose: U.awaiting && U.awaiting.pid === pid ? U.awaiting.type : null,
      out: U.out.includes(pid),
    };
  }
}

module.exports = { Uno, VARIANTS, points };

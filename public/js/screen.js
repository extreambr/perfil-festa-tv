// Telão (TV): sala de espera com QR Code, carta em jogo, corrida de pontos, resposta e pódio
const socket = io({ auth: { role: 'screen', token: QS.get('token') || '' } });
let ST = null;
let fxT = null;
let lastPhase = '';
let lastCurrent = null;
let cardScores = {}; // placar no início da carta (para animar a corrida na revelação)

socket.on('connect_error', () => showToast('Reconectando ao jogo…'));
socket.on('state', (s) => { syncClock(s.serverNow); ST = s; render(); });
socket.on('fx', (f) => onFx(f));

// ---------- Cartas flutuando no fundo da sala de espera ----------
(function floaters() {
  const box = $('#floaters');
  const chars = ['?', '?', '!', '?', '★', '?'];
  for (let i = 0; i < 9; i++) {
    const s = document.createElement('span');
    s.textContent = chars[i % chars.length];
    s.style.left = (5 + i * 11) + 'vw';
    s.style.animationDuration = (16 + (i % 4) * 5) + 's';
    s.style.animationDelay = (-i * 3.1) + 's';
    s.style.setProperty('--r', (i % 2 ? 50 : -40) + 'deg');
    box.appendChild(s);
  }
})();

// ---------- Sons (gerados na hora) ----------
let AC = null;
function beep(notes) {
  if (ST && ST.settings && ST.settings.sfx === false) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    let t = AC.currentTime;
    for (const [f, d, type] of notes) {
      const o = AC.createOscillator(); const g = AC.createGain();
      o.type = type || 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(AC.destination); o.start(t); o.stop(t + d + 0.02);
      t += d * 0.85;
    }
  } catch (e) { /* sem som */ }
}
const SND = {
  correct: [[523, .12], [659, .12], [784, .12], [1047, .35]],
  wrong: [[300, .2, 'sawtooth'], [220, .35, 'sawtooth']],
  lose: [[400, .15, 'square'], [300, .15, 'square'], [200, .4, 'square']],
  extra: [[880, .1], [1175, .1], [1568, .25]],
  turn: [[660, .08], [880, .12]],
  flip: [[520, .05], [780, .08]],
  join: [[700, .08], [1050, .14]],
  end: [[523, .15], [659, .15], [784, .15], [1047, .15], [784, .15], [1047, .5]],
  tick: [[1200, .05, 'square']],
};

// ---------- Efeitos ----------
function flash(ic, t1, t2, color, ms = 2300) {
  $('#fxIc').textContent = ic; $('#fxT1').textContent = t1; $('#fxT2').textContent = t2 || '';
  $('#fx .fxbox').style.borderColor = color || '#ffd23f';
  $('#fx').classList.remove('on'); void $('#fx').offsetWidth; $('#fx').classList.add('on');
  clearTimeout(fxT); fxT = setTimeout(() => $('#fx').classList.remove('on'), ms);
}
function confetti(n = 40) {
  const em = ['🎉', '✨', '🎊', '⭐', '💥', '🟡', '🟣'];
  for (let i = 0; i < n; i++) {
    const d = document.createElement('div');
    d.className = 'conf'; d.textContent = em[i % em.length];
    d.style.left = Math.random() * 100 + 'vw';
    d.style.animationDuration = (2 + Math.random() * 2.5) + 's';
    d.style.animationDelay = Math.random() * .8 + 's';
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 5500);
  }
}
let toastT = null;
function showToast(msg) { const t = $('#toastTv'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => { t.style.display = 'none'; }, 3000); }

function onFx(f) {
  if (!ST) return;
  const t = teamById(ST, f.teamId);
  const tl = teamLabel(t);
  switch (f.type) {
    case 'correct': flash('🎉', 'ACERTOU!', `${tl} • +${f.pts} pontos`, t && t.color, 2600); confetti(); beep(SND.correct); break;
    case 'wrong': flash('❌', 'ERROU!', f.text ? `"${f.text}" não é a resposta` : tl, '#ff5a5f', 1800); beep(SND.wrong); break;
    case 'lose': flash(SPECIAL.lose.icon, 'PERCA A VEZ!', `${tl} passou a vez`, '#ff5a5f', 3000); beep(SND.lose); break;
    case 'extra': flash(SPECIAL.extra.icon, 'PALPITE EXTRA!', `${tl} pode palpitar a qualquer hora`, '#ffd23f', 2600); beep(SND.extra); break;
    case 'interrupt': flash('⚡', 'PALPITE EXTRA!', `${tl} vai palpitar agora`, t && t.color, 2200); beep(SND.extra); break;
    case 'timeout': flash('⏰', 'TEMPO ESGOTADO', tl, '#ff8a3d', 1800); beep(SND.wrong); break;
    case 'pass': showToast(`🤷 ${tl} passou a vez`); break;
    case 'guess': showToast(`💬 ${tl}: "${f.text}"`); break;
    case 'clue': beep(SND.flip); break;
    case 'turn': beep(SND.turn); break;
    case 'joined': beep(SND.join); break;
    case 'nobody': flash('😶', 'NINGUÉM ACERTOU', 'A resposta vai aparecer agora', '#a99fcc', 2000); beep(SND.wrong); break;
    case 'end': beep(SND.end); confetti(90); break;
  }
}

// ---------- Ajudas de desenho ----------
function setView(id) { $$('.view').forEach(v => v.classList.toggle('on', v.id === id)); }
const membersOf = (st, t) => t.members.map(id => playerById(st, id)).filter(Boolean);
const teamIcon = (t) => t.emoji;
const pct = (score, goal) => Math.max(0, Math.min(100, score / goal * 100));

/** Corrida de pontos: reaproveita os elementos para o peão andar com animação */
function renderRace(box, st, { highlight = null, lane = false, from = null } = {}) {
  const goal = st.settings.goal;
  const teams = st.teams.slice().sort((a, b) => b.score - a.score);
  const keep = new Set(teams.map(t => t.id));
  $$('[data-tid]', box).forEach(el => { if (!keep.has(el.dataset.tid)) el.remove(); });
  teams.forEach((t, i) => {
    let el = $(`[data-tid="${t.id}"]`, box);
    const start = from && from[t.id] !== undefined ? from[t.id] : t.score;
    if (!el) {
      el = document.createElement('div');
      el.dataset.tid = t.id;
      el.className = lane ? 'lane' : 'rt';
      el.innerHTML = lane
        ? `<div class="nm"></div><div class="track"><div class="fill"></div><span class="pawn"></span><span class="flag">🏁</span></div><div class="sc"></div>`
        : `<div class="top"><span class="nm"></span><span class="sc"></span></div><div class="mb"></div><div class="track"><div class="fill"></div><span class="pawn"></span><span class="flag">🏁</span></div>`;
      $('.fill', el).style.width = pct(start, goal) + '%';
      $('.pawn', el).style.left = `calc(${Math.max(4, pct(start, goal))}% - .2vw)`;
    }
    box.appendChild(el); // mantém a ordem do placar
    $('.nm', el).textContent = `${t.emoji} ${t.name}${t.extra ? ' ' + '⚡'.repeat(t.extra) : ''}`;
    const gain = from && from[t.id] !== undefined && t.score > from[t.id] ? `<span class="gain">+${t.score - from[t.id]}</span>` : '';
    $('.sc', el).innerHTML = `${t.score}${gain}`;
    $('.sc', el).style.color = t.color;
    if (!lane) {
      $('.mb', el).textContent = t.solo ? '' : membersOf(st, t).map(p => p.name).join(', ');
      const on = t.id === highlight;
      el.classList.toggle('turn', on);
      el.style.borderColor = on ? t.color : 'transparent';
      el.style.background = on ? `${t.color}38` : '';
    }
    $('.fill', el).style.background = `linear-gradient(90deg, ${t.color}55, ${t.color})`;
    $('.pawn', el).textContent = t.solo ? (membersOf(st, t)[0] || {}).avatar || t.emoji : t.emoji;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      $('.fill', el).style.width = pct(t.score, goal) + '%';
      $('.pawn', el).style.left = `calc(${Math.max(4, pct(t.score, goal))}% - .2vw)`;
    }));
  });
}

// ---------- Desenho principal ----------
function render() {
  const st = ST;
  if (!st) return;
  $('#qrMini').classList.toggle('hidden', st.phase === 'lobby');
  $('#floaters').style.display = ['lobby', 'teams', 'end', 'waiting'].includes(st.phase) ? '' : 'none';
  const changed = st.phase !== lastPhase;
  if (changed) {
    if (st.phase === 'reveal') renderRace($('#lanes'), st, { lane: true, from: cardScores });
    lastPhase = st.phase;
    if (menuOpen) buildMenu();
  }

  if (st.phase === 'lobby') return renderLobby(st);
  if (st.phase === 'teams') return renderTeams(st);
  if (st.phase === 'card') { setView('vCard'); return renderCard(st); }
  if (st.phase === 'reveal') { setView('vReveal'); return renderReveal(st); }
  if (st.phase === 'waiting') { setView('vWait'); $('#waitMsg').textContent = st.message || 'Aguardando jogadores…'; return; }
  if (st.phase === 'end') { setView('vEnd'); return renderEnd(st); }
}

function renderLobby(st) {
  setView('vLobby');
  $('#url').textContent = st.url.replace(/^http:\/\//, '').replace(/\/$/, '');
  const online = st.players.filter(p => p.online);
  $('#pCount').textContent = online.length;
  const ghosts = Math.max(0, 3 - st.players.length);
  $('#bubbles').innerHTML = st.players.map(p => `<div class="bub ${p.online ? '' : 'off'}"><div class="av" style="border-color:${p.color};background:${p.color}26">${p.id === st.hostId ? '<span class="crown">👑</span>' : ''}${esc(p.avatar)}</div><b>${esc(p.name)}</b><div class="ar">${p.areas.map(a => esc((areaById(st, a) || {}).emoji || '')).join('')}</div></div>`).join('')
    + Array.from({ length: ghosts }, () => '<div class="bub ghost"><div class="av">?</div><b class="muted">aguardando…</b><div class="ar"></div></div>').join('');
  const s = st.settings;
  const d = durationOf(s.goal);
  const L = LEVELS[s.difficulty] || LEVELS.todas;
  const mode = { individual: ['👤', 'Individual', 'cada um por si'], duplas: ['👥', 'Duplas', 'times de 2'], grupos: ['👨‍👩‍👧', 'Grupos', `${s.groups} grupos`] }[s.mode];
  $('#rules').innerHTML = [
    [mode[0], mode[1], mode[2]],
    [d.icon, d.name, `${s.goal} pontos`],
    [L.icon, L.name, `${st.playableCount} cartas`],
    ['⏱️', s.turnSeconds ? `${s.turnSeconds}s` : 'Sem limite', 'por vez'],
  ].map(r => `<div class="rule"><div class="i">${r[0]}</div><b>${esc(r[1])}</b><small>${esc(r[2])}</small></div>`).join('');
  const host = playerById(st, st.hostId);
  $('#hostline').innerHTML = host ? `👑 <b>${esc(host.name)}</b> escolhe as regras e começa o jogo pelo celular` : '👑 Quem entrar primeiro comanda o jogo pelo celular';
}

function renderTeams(st) {
  setView('vTeams');
  const solo = st.settings.mode === 'individual';
  $('#teamsH').textContent = solo ? '🎲 Vamos jogar!' : '⚔️ Times sorteados!';
  $('#tgrid').innerHTML = st.teams.map((t, i) => {
    if (t.solo) { const p = membersOf(st, t)[0] || {}; return `<div class="tsolo" style="animation-delay:${i * .12}s"><div class="av" style="border-color:${t.color};background:${t.color}30">${esc(p.avatar || t.emoji)}</div><b>${esc(t.name)}</b><small>${i + 1}º a jogar</small></div>`; }
    return `<div class="tcol" style="animation-delay:${i * .15}s"><h3 style="background:linear-gradient(135deg, ${t.color}, ${t.color}aa)">${esc(t.emoji)} ${esc(t.name)}</h3><div class="mem">${membersOf(st, t).map(p => `<div class="m"><span>${esc(p.avatar)}</span>${esc(p.name)}</div>`).join('')}</div></div>`;
  }).join('');
  const host = playerById(st, st.hostId);
  const L = LEVELS[st.settings.difficulty] || LEVELS.todas;
  $('#teamsHint').textContent = `${host ? host.name : 'O anfitrião'} toca em "Começar" no celular • meta ${st.settings.goal} pontos • ${L.icon} ${L.name}`;
}

function renderCard(st) {
  const R = st.round;
  const area = areaById(st, R.area) || {};
  const reader = playerById(st, R.readerId) || {};
  const rt = teamById(st, R.readerTeamId);
  const cur = teamById(st, R.teamId);
  const color = TYPE_COLOR[R.type] || '#ff4d8d';
  if (!R.revealed.length) { cardScores = {}; for (const t of st.teams) cardScores[t.id] = t.score; }

  $('#typeBadge').style.background = `linear-gradient(135deg, ${color}, ${color}bb)`;
  $('#typeBadge').innerHTML = `<span class="ic">${TYPE_ICON[R.type] || '❓'}</span><span><small>EU SOU UM${R.type === 'pessoa' || R.type === 'coisa' ? 'A' : ''}</small>${esc((TYPE_NAME[R.type] || '').toUpperCase())}</span>`;
  const ac = areaColor(st, R.area);
  $('#areaBadge').style.background = `linear-gradient(135deg, ${ac}, ${ac}aa)`;
  $('#areaBadge').innerHTML = `<span class="ic">${esc(area.emoji || '⭐')}</span><span><small>TEMA</small><b>${esc(area.name || '')}</b></span>`;
  $('#tags').innerHTML = R.difficulty ? `<span class="tag">${CARD_LEVEL[R.difficulty] || ''}</span>` : '';
  $('#readerTag').innerHTML = `<span class="av" style="background:${reader.color || '#555'}40">${esc(reader.avatar || '📖')}</span><div><small>📖 Leitor${R.readerOnline ? '' : ' (desconectado)'}</small><b>${esc(reader.name || '')}${rt && !rt.solo ? ` • ${esc(rt.emoji)}` : ''}</b></div>`;
  const w = R.state === 'pick' ? Math.max(1, R.worth - 1) : R.worth;
  $('#worth').textContent = w;
  $('#worthArc').style.strokeDashoffset = 97.4 * (1 - w / 20);

  // 20 peças que viram
  const by = {};
  for (const r of R.revealed) by[r.n] = r;
  const tiles = $('#tiles');
  if (tiles.children.length !== R.total) tiles.innerHTML = Array.from({ length: R.total }, (_, i) => `<div class="tile" data-n="${i + 1}"><div class="f">${i + 1}</div><div class="b"></div></div>`).join('');
  $$('.tile', tiles).forEach(el => {
    const n = Number(el.dataset.n);
    const r = by[n];
    el.classList.toggle('on', !!r);
    el.classList.toggle('cur', R.current === n);
    if (r) {
      const t = teamById(st, r.teamId);
      const b = $('.b', el);
      b.style.background = r.kind === 'clue' ? `linear-gradient(155deg, ${t ? t.color : '#777'}, ${t ? t.color : '#777'}99)` : 'linear-gradient(155deg, #ff4d8d, #a0105a)';
      b.innerHTML = `<small>${n}</small>${r.kind === 'clue' ? '✓' : SPECIAL[r.kind].icon}`;
    }
  });

  // carta grande com a dica atual
  const last = R.revealed[R.revealed.length - 1];
  const card = $('#bigcard');
  card.style.borderColor = color;
  $('#bcHead').style.background = color;
  $('#bcHead').innerHTML = `<span>${TYPE_ICON[R.type] || ''} ${esc(TYPE_PHRASE[R.type] || '')}</span><span>${R.revealed.length}/${R.total} dicas</span>`;
  const num = $('#bcNum');
  if (!last) {
    num.style.background = '#241a3d'; num.textContent = '?';
    $('#bcBody').innerHTML = `<div>Escolham um número de 1 a ${R.total}!<span class="sub">${esc(teamLabel(cur))} começa. Quanto menos dicas, mais pontos.</span></div>`;
  } else {
    const t = teamById(st, last.teamId);
    num.style.background = last.kind === 'clue' ? (t ? t.color : color) : '#ff4d8d';
    num.textContent = last.kind === 'clue' ? last.n : SPECIAL[last.kind].icon;
    $('#bcBody').innerHTML = last.kind !== 'clue'
      ? `<div>${SPECIAL[last.kind].title}<span class="sub">${SPECIAL[last.kind].text}</span></div>`
      : `<div>${last.text ? esc(last.text) : '🔊 Ouça a dica que o leitor vai ler'}</div>`;
  }
  if (R.current !== lastCurrent) { card.classList.remove('bump'); void card.offsetWidth; if (R.current) card.classList.add('bump'); lastCurrent = R.current; }

  const hist = R.revealed.slice(0, -1).reverse().slice(0, 5);
  $('#hist').innerHTML = hist.map(r => {
    const t = teamById(st, r.teamId);
    const txt = r.kind === 'clue' ? (r.text ? esc(r.text) : '<span class="muted">(lida em voz alta)</span>') : `${SPECIAL[r.kind].icon} ${SPECIAL[r.kind].title}`;
    return `<div><b style="background:${t ? t.color : '#555'}">${r.n}</b><span>${txt}</span></div>`;
  }).join('');

  // placar em forma de corrida
  if (!$('#race h3')) $('#race').innerHTML = '<h3><span>CORRIDA</span><span id="goalLbl"></span></h3>';
  $('#goalLbl').textContent = `🏁 ${st.settings.goal}`;
  renderRace($('#race'), st, { highlight: R.teamId });

  // faixa da vez
  const tb = $('#turnbar');
  tb.style.background = cur ? `linear-gradient(90deg, ${cur.color}cc, ${cur.color}44)` : 'rgba(255,255,255,.1)';
  $('#tbTeam').innerHTML = cur ? membersOf(st, cur).filter(p => p.id !== R.readerId).slice(0, 4).map(p => `<span>${esc(p.avatar)}</span>`).join('') : '';
  let txt = '';
  const nm = `<b>${esc(cur ? cur.name : '')}</b>`;
  if (R.interruptTeamId) txt = `⚡ ${nm} está usando o palpite extra!`;
  else if (R.state === 'pick') txt = `🎯 Vez de ${nm}: escolham um número no celular`;
  else if (R.state === 'guess') txt = R.guess && R.guess.teamId === R.teamId ? `💬 ${nm} palpitou <span class="g">"${esc(R.guess.text)}"</span> — o leitor confere` : `💬 ${nm}: falem o palpite para o leitor!`;
  else if (R.state === 'pause') txt = `🚫 ${nm} perdeu a vez`;
  $('#tbText').innerHTML = txt;
}

function renderReveal(st) {
  const L = st.last || {};
  const w = teamById(st, L.winnerTeamId);
  const area = areaById(st, L.area) || {};
  const color = TYPE_COLOR[L.type] || '#ff4d8d';
  const fc = $('#flipcard');
  fc.style.borderColor = color;
  $('#fcHead').style.background = color;
  $('#fcHead').innerHTML = `<span class="ic">${TYPE_ICON[L.type] || '❓'}</span>${esc((TYPE_PHRASE[L.type] || '').toUpperCase())}`;
  $('#fcAnswer').textContent = L.answer || '';
  const ac = areaColor(st, L.area);
  $('#fcArea').style.background = ac;
  $('#fcArea').textContent = `${area.emoji || ''} ${area.name || ''}`;
  $('#fcFoot').textContent = L.difficulty ? (CARD_LEVEL[L.difficulty] || '') : '';
  $('#rvWho').innerHTML = w
    ? `<span style="color:${w.color}">${esc(w.emoji)} ${esc(w.name)}</span> acertou!<small>com ${L.cluesUsed} dica${L.cluesUsed === 1 ? '' : 's'} • +${L.pts} pontos</small>`
    : `😶 ${L.skipped ? 'Carta pulada' : 'Ninguém acertou'}<small>Bora para a próxima!</small>`;
  renderRace($('#lanes'), st, { lane: true, from: cardScores });
  const top = Math.max(0, ...st.teams.map(t => t.score));
  $('#rvNext').textContent = top >= st.settings.goal ? '🏆 Temos um vencedor…' : `Próxima carta em instantes • meta ${st.settings.goal} pontos`;
}

function renderEnd(st) {
  const sorted = st.teams.slice().sort((a, b) => b.score - a.score);
  const ws = (st.winners || []).map(id => teamById(st, id)).filter(Boolean);
  $('#endTitle').innerHTML = ws.length ? `🏆 ${ws.map(t => esc(t.emoji + ' ' + t.name)).join(' e ')} ${ws.length > 1 ? 'empataram!' : 'venceu!'}` : 'Fim de jogo';
  const order = [sorted[1], sorted[0], sorted[2]];
  const hs = ['28vh', '40vh', '20vh']; const md = ['🥈', '🥇', '🥉']; const dl = [.4, .8, 0];
  $('#podium').innerHTML = order.map((t, i) => t ? `<div class="pod" style="animation-delay:${dl[i]}s"><div class="who">${esc(t.solo ? ((membersOf(st, t)[0] || {}).avatar || t.emoji) : t.emoji)}</div><div class="nm">${esc(t.name)}</div><div class="step" style="height:${hs[i]};background:linear-gradient(${t.color}, ${t.color}40)"><div class="medal">${md[i]}</div><div class="s">${t.score}</div></div></div>` : '').join('');
  const rest = sorted.slice(3);
  $('#endRest').textContent = rest.length ? rest.map((t, i) => `${i + 4}º ${t.name} (${t.score})`).join('  •  ') : `${st.cardsPlayed} cartas jogadas`;
}

// barra de tempo + tique nos últimos segundos
let lastSec = -1;
function tick() {
  const R = ST && ST.phase === 'card' && ST.round;
  const el = $('#tbTimer');
  if (R && R.endsAt && ST.settings.turnSeconds) {
    const left = Math.max(0, R.endsAt - serverTime());
    el.classList.remove('hidden');
    el.firstElementChild.style.transform = `scaleX(${Math.min(1, left / (ST.settings.turnSeconds * 1000))})`;
    el.firstElementChild.style.background = left < 8000 ? '#ff5a5f' : '#ffd23f';
    const sec = Math.ceil(left / 1000);
    $('#tbSec').textContent = sec + 's';
    if (sec !== lastSec && sec <= 5 && sec > 0) beep(SND.tick);
    lastSec = sec;
  } else el.classList.add('hidden');
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// ---------- Menu do controle remoto (OK ou Menu) ----------
let menuOpen = false;
let menuIdx = 0;
let menuItems = [];
function buildMenu() {
  const p = ST ? ST.phase : 'lobby';
  menuItems = [];
  if (p === 'card') menuItems.push(['⏭️ Pular esta carta', () => socket.emit('host:skip')]);
  if (p === 'reveal' || p === 'waiting') menuItems.push(['▶️ Próxima carta', () => socket.emit('host:next')]);
  if (['card', 'reveal', 'waiting'].includes(p)) menuItems.push(['🏁 Encerrar e ver o placar', () => socket.emit('host:end')]);
  if (p === 'teams') menuItems.push(['▶️ Começar o jogo', () => socket.emit('host:go')]);
  if (p !== 'lobby') menuItems.push(['⬅️ Voltar às regras (sala de espera)', () => socket.emit('host:lobby')]);
  menuItems.push(['✖️ Fechar menu', () => {}]);
  menuIdx = Math.min(menuIdx, menuItems.length - 1);
  $('#menuBtns').innerHTML = menuItems.map((m, i) => `<button type="button" class="${i === menuIdx ? 'focus' : ''}" data-i="${i}">${m[0]}</button>`).join('');
}
function showMenu(on) { menuOpen = on; if (on) { menuIdx = 0; buildMenu(); } $('#menu').classList.toggle('on', on); }
$('#menuBtns').addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b) { menuItems[b.dataset.i][1](); showMenu(false); } });
document.addEventListener('keydown', (e) => {
  const k = e.key;
  if (!menuOpen) {
    if (k === 'Enter' || k === 'Menu' || k === 'ContextMenu' || k === 'm') { e.preventDefault(); showMenu(true); }
    return;
  }
  e.preventDefault();
  if (k === 'ArrowDown') { menuIdx = (menuIdx + 1) % menuItems.length; buildMenu(); }
  else if (k === 'ArrowUp') { menuIdx = (menuIdx - 1 + menuItems.length) % menuItems.length; buildMenu(); }
  else if (k === 'Enter') { menuItems[menuIdx][1](); showMenu(false); }
  else if (k === 'Escape' || k === 'Menu' || k === 'Backspace') showMenu(false);
});
window.tvKey = (k) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
window.tvBack = () => { if (menuOpen) { showMenu(false); return true; } return false; };

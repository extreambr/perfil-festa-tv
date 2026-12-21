// Telão (TV): sala de espera com QR Code, tabuleiro da carta, placar e efeitos
const socket = io({ auth: { role: 'screen', token: QS.get('token') || '' } });
let ST = null;
let fxT = null;
let lastPhase = '';

socket.on('connect_error', () => showToast('Reconectando ao jogo…'));
socket.on('state', (s) => { syncClock(s.serverNow); ST = s; render(); });
socket.on('fx', (f) => onFx(f));

// ---------- Sons (simples, gerados na hora) ----------
let AC = null;
function beep(notes) {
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
  join: [[700, .08], [1050, .14]],
  end: [[523, .15], [659, .15], [784, .15], [1047, .15], [784, .15], [1047, .5]],
  tick: [[1200, .05, 'square']],
};

// ---------- Efeitos ----------
function flash(ic, t1, t2, color, ms = 2300) {
  $('#fxIc').textContent = ic; $('#fxT1').textContent = t1; $('#fxT2').textContent = t2 || '';
  $('#fx .box').style.borderColor = color || 'var(--accent)';
  $('#fx').classList.remove('on'); void $('#fx').offsetWidth; $('#fx').classList.add('on');
  clearTimeout(fxT); fxT = setTimeout(() => $('#fx').classList.remove('on'), ms);
}
function confetti(n = 40) {
  const em = ['🎉', '✨', '🎊', '⭐', '💥'];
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
    case 'lose': flash(SPECIAL.lose.icon, SPECIAL.lose.title, `${tl} perdeu a vez`, '#ff5a5f', 3000); beep(SND.lose); break;
    case 'extra': flash(SPECIAL.extra.icon, SPECIAL.extra.title, `${tl} ganhou um palpite extra`, '#ffd23f', 2600); beep(SND.extra); break;
    case 'interrupt': flash('⚡', 'PALPITE EXTRA!', `${tl} vai palpitar agora`, t && t.color, 2200); beep(SND.extra); break;
    case 'timeout': flash('⏰', 'TEMPO ESGOTADO', tl, '#ff8a3d', 1800); beep(SND.wrong); break;
    case 'pass': showToast(`${tl} passou a vez`); break;
    case 'guess': showToast(`${tl} palpitou: "${f.text}"`); break;
    case 'turn': beep(SND.turn); break;
    case 'joined': beep(SND.join); break;
    case 'nobody': flash('😶', 'NINGUÉM ACERTOU', '', '#a99fcc', 2000); beep(SND.wrong); break;
    case 'end': beep(SND.end); confetti(80); break;
  }
}

// ---------- Desenho ----------
function setView(id) { $$('.view').forEach(v => v.classList.toggle('on', v.id === id)); }

function teamRows(st, highlight) {
  const goal = st.settings.goal;
  return st.teams.slice().sort((a, b) => b.score - a.score).map(t => {
    const mem = t.solo ? '' : t.members.map(id => (playerById(st, id) || {}).name || '').join(', ');
    const on = t.id === highlight;
    return `<div class="tm ${on ? 'turn' : ''}" style="${on ? `border-color:${t.color};background:${t.color}40` : ''}">
      <div style="flex:1;min-width:0"><div class="nm">${esc(teamLabel(t))}${t.extra ? ' ' + '⚡'.repeat(t.extra) : ''}</div>${mem ? `<div class="mb">${esc(mem)}</div>` : ''}
      <div class="bar"><i style="width:${Math.min(100, t.score / goal * 100)}%;background:${t.color}"></i></div></div>
      <div class="sc" style="color:${t.color}">${t.score}</div></div>`;
  }).join('');
}

function render() {
  const st = ST;
  if (!st) return;
  $('#qrMini').classList.toggle('hidden', st.phase === 'lobby');
  if (st.phase !== lastPhase) { lastPhase = st.phase; if (menuOpen) buildMenu(); }

  if (st.phase === 'lobby') {
    setView('vLobby');
    $('#url').textContent = st.url;
    const online = st.players.filter(p => p.online);
    $('#lobbyTitle').textContent = online.length ? `Jogadores (${online.length})` : 'Esperando os jogadores…';
    $('#pgrid').innerHTML = st.players.map(p => `<div class="pcard ${p.online ? '' : 'off'}"><span class="av">${esc(p.avatar)}</span><div><b>${esc(p.name)} ${p.id === st.hostId ? '<span class="crown">👑</span>' : ''}</b><div class="ar">${p.areas.map(a => esc((areaById(st, a) || {}).emoji || '')).join('')}</div></div></div>`).join('');
    const s = st.settings;
    const host = playerById(st, st.hostId);
    $('#rules').innerHTML = [
      `🎮 ${MODE_LABEL[s.mode]}${s.mode === 'grupos' ? ` (${s.groups} grupos)` : ''}`,
      `🏁 ${s.goal} pontos`, `⏱️ ${s.turnSeconds ? s.turnSeconds + 's por vez' : 'sem limite de tempo'}`,
      `🃏 ${st.deckSize} cartas`, host ? `👑 ${esc(host.name)} começa o jogo pelo celular` : '👑 Quem entrar primeiro comanda o jogo',
    ].map(x => `<span class="chip">${x}</span>`).join('');
    return;
  }

  if (st.phase === 'teams') {
    setView('vTeams');
    $('#teamsH').textContent = st.settings.mode === 'individual' ? 'Vamos jogar!' : 'Times sorteados!';
    $('#tgrid').innerHTML = st.teams.map((t, i) => `<div class="tbox" style="animation-delay:${i * .15}s;border-color:${t.color};background:${t.color}2e"><h3>${esc(teamLabel(t))}</h3>${t.solo ? '' : `<div>${t.members.map(id => { const p = playerById(st, id) || {}; return `${esc(p.avatar || '')} ${esc(p.name || '')}`; }).join('<br>')}</div>`}</div>`).join('');
    const host = playerById(st, st.hostId);
    $('#teamsHint').textContent = `${host ? host.name : 'O anfitrião'} toca em "Começar" no celular • meta: ${st.settings.goal} pontos`;
    return;
  }

  if (st.phase === 'card') { setView('vCard'); return renderCard(st); }

  if (st.phase === 'reveal') {
    setView('vReveal');
    const L = st.last || {};
    const w = teamById(st, L.winnerTeamId);
    const area = areaById(st, L.area) || {};
    $('#rvKicker').textContent = `${area.emoji || ''} ${TYPE_PHRASE[L.type] || ''}`;
    $('#rvAnswer').textContent = L.answer || '';
    $('#rvWho').innerHTML = w ? `<span style="color:${w.color}">${esc(teamLabel(w))}</span> acertou com ${L.cluesUsed} dica${L.cluesUsed === 1 ? '' : 's'}: +${L.pts} pontos` : `<span class="muted">${L.skipped ? 'Carta pulada' : 'Ninguém acertou'}</span>`;
    $('#rvMini').innerHTML = st.teams.slice().sort((a, b) => b.score - a.score).map(t => `<div style="border-color:${t.color}"><b>${t.score}</b>${esc(teamLabel(t))}</div>`).join('');
    return;
  }
  if (st.phase === 'waiting') { setView('vWait'); $('#waitMsg').textContent = st.message || 'Aguardando jogadores…'; return; }
  if (st.phase === 'end') {
    setView('vEnd');
    const sorted = st.teams.slice().sort((a, b) => b.score - a.score);
    const ws = (st.winners || []).map(id => teamById(st, id)).filter(Boolean);
    $('#endTitle').innerHTML = ws.length ? `🏆 ${ws.map(t => esc(teamLabel(t))).join(' e ')} ${ws.length > 1 ? 'empataram!' : 'venceu!'}` : 'Fim de jogo';
    const order = [sorted[1], sorted[0], sorted[2]];
    const hs = ['30vh', '42vh', '22vh']; const md = ['🥈', '🥇', '🥉'];
    $('#podium').innerHTML = order.map((t, i) => t ? `<div><div style="text-align:center"><div class="medal">${md[i]}</div></div><div class="step" style="height:${hs[i]};background:linear-gradient(${t.color}, ${t.color}4c)"><div class="n">${esc(teamLabel(t))}</div><div class="s">${t.score}</div></div></div>` : '').join('');
  }
}

function renderCard(st) {
  const R = st.round;
  const area = areaById(st, R.area) || {};
  const reader = playerById(st, R.readerId) || {};
  const rt = teamById(st, R.readerTeamId);
  const cur = teamById(st, R.teamId);
  const words = (TYPE_PHRASE[R.type] || '').split(' ');
  $('#type').innerHTML = `${esc(words.slice(0, -1).join(' '))} <span>${esc(words.slice(-1)[0] || '')}</span>`;
  $('#meta').innerHTML = `${esc(area.emoji || '')} ${esc(area.name || '')} &nbsp;•&nbsp; 📖 Leitor: ${esc(reader.avatar || '')} <b>${esc(reader.name || '')}</b>${rt && !rt.solo ? ` (${esc(teamLabel(rt))})` : ''}${R.readerOnline ? '' : ' <span style="color:var(--danger)">— desconectado</span>'}`;
  $('#worth').textContent = R.state === 'pick' ? Math.max(1, R.worth - 1) : R.worth;
  $('#goal').textContent = st.settings.goal;

  const by = {};
  for (const r of R.revealed) by[r.n] = r;
  let nums = '';
  for (let n = 1; n <= R.total; n++) {
    const r = by[n];
    const t = r && teamById(st, r.teamId);
    const label = r ? (r.kind === 'clue' ? n : SPECIAL[r.kind].icon) : n;
    nums += `<div class="${r ? 'used' : ''} ${R.current === n ? 'cur' : ''}" style="${r ? `background:${t ? t.color : '#555'}` : ''}">${label}</div>`;
  }
  $('#nums').innerHTML = nums;

  const last = R.revealed[R.revealed.length - 1];
  const nowEl = $('#now');
  nowEl.classList.toggle('sp', !!last && last.kind !== 'clue');
  if (!last) nowEl.innerHTML = `<small>Nenhuma dica ainda</small>${esc(teamLabel(cur))}, escolham um número de 1 a ${R.total}!`;
  else if (last.kind !== 'clue') nowEl.innerHTML = `<small>Dica ${last.n}</small>${SPECIAL[last.kind].icon} ${SPECIAL[last.kind].title}<span style="font-size:2.6vh;font-weight:600;margin-top:1vh">${SPECIAL[last.kind].text}</span>`;
  else nowEl.innerHTML = `<small>Dica ${last.n}</small>${last.text ? esc(last.text) : '🔊 O leitor está lendo esta dica em voz alta'}`;

  const hist = R.revealed.slice(0, -1).reverse().slice(0, 8);
  $('#history').innerHTML = hist.map(r => {
    const t = teamById(st, r.teamId);
    const txt = r.kind === 'clue' ? (r.text ? esc(r.text) : '<span class="muted">(lida em voz alta)</span>') : `${SPECIAL[r.kind].icon} ${SPECIAL[r.kind].title}`;
    return `<div style="border-color:${t ? t.color : 'var(--line)'}"><b>${r.n}</b>${txt}</div>`;
  }).join('');

  $('#board').innerHTML = teamRows(st, R.teamId);

  let foot = '';
  const tl = `<span style="color:${cur ? cur.color : '#fff'}">${esc(teamLabel(cur))}</span>`;
  if (R.interruptTeamId) foot = `⚡ ${tl} está usando o palpite extra!`;
  else if (R.state === 'pick') foot = `🎯 Vez de ${tl}: escolham um número no celular`;
  else if (R.state === 'guess') foot = R.guess && R.guess.teamId === R.teamId ? `💬 ${tl} palpitou: <span class="guess">"${esc(R.guess.text)}"</span> — o leitor confere` : `💬 ${tl}: falem o palpite para o leitor`;
  else if (R.state === 'pause') foot = `🚫 ${tl} perdeu a vez`;
  $('#footText').innerHTML = foot;
  $('#foot').style.background = cur ? `${cur.color}38` : '';
}

// barra de tempo + tique nos últimos segundos
let lastSec = -1;
function tick() {
  const R = ST && ST.phase === 'card' && ST.round;
  const el = $('#tmr');
  if (R && R.endsAt && ST.settings.turnSeconds) {
    const left = Math.max(0, R.endsAt - serverTime());
    el.classList.remove('hidden');
    el.firstElementChild.style.transform = `scaleX(${Math.min(1, left / (ST.settings.turnSeconds * 1000))})`;
    el.firstElementChild.style.background = left < 8000 ? 'var(--danger)' : 'var(--accent)';
    const sec = Math.ceil(left / 1000);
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

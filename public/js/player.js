// Celular do jogador: entrada (nome + áreas), sala de espera, carta do leitor e jogada do time
const LS = {
  get: (k, d) => { try { const v = localStorage.getItem('perfil.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set: (k, v) => { try { localStorage.setItem('perfil.' + k, JSON.stringify(v)); } catch (e) { /* modo anônimo */ } },
};
let cid = LS.get('cid', '');
if (!cid) { cid = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); LS.set('cid', cid); }

const socket = io({ auth: { role: 'player', clientId: cid } });
let ST = null;
let editing = false;
let selAreas = new Set(LS.get('areas', []));
let showAnswer = false;
let lastCardKey = '';
let lastTurnKey = '';
let autoJoined = false;
let sentGuess = '';

const emit = (ev, ...args) => new Promise((res) => socket.emit(ev, ...args, (r) => { if (r && r.error) toast(r.error); res(r || {}); }));
const vibrate = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* sem vibração */ } };

socket.on('state', (s) => {
  syncClock(s.serverNow);
  ST = s;
  // reconexão: volta sozinho para o jogo com o nome salvo
  if (!s.me && !autoJoined && LS.get('name', '') && !editing) {
    autoJoined = true;
    emit('join', { name: LS.get('name', ''), areas: [...selAreas] });
  }
  render();
});
socket.on('fx', (f) => onFx(f));
socket.on('toast', (t) => toast(t));
socket.on('kicked', () => { LS.set('name', ''); autoJoined = true; toast('O anfitrião removeu você do jogo.'); });
socket.on('disconnect', () => toast('Reconectando…', 2000));

// ---------- Entrada ----------
$('#name').value = LS.get('name', '');
function renderAreas() {
  const areas = ST ? ST.areas : [];
  $('#areas').innerHTML = areas.map(a => `<button type="button" data-a="${esc(a.id)}" class="${selAreas.has(a.id) ? 'on' : ''}"><span class="e">${esc(a.emoji)}</span><span>${esc(a.name)}</span></button>`).join('');
  $('#areaHint').textContent = selAreas.size ? `(${selAreas.size})` : '(nenhuma = todas)';
}
$('#areas').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-a]');
  if (!b) return;
  const a = b.dataset.a;
  selAreas.has(a) ? selAreas.delete(a) : selAreas.add(a);
  renderAreas();
});
$('#allAreas').onclick = () => {
  const all = ST ? ST.areas.map(a => a.id) : [];
  selAreas = selAreas.size === all.length ? new Set() : new Set(all);
  renderAreas();
};
async function join() {
  const name = $('#name').value.trim();
  if (!name) { $('#joinErr').textContent = 'Digite seu nome.'; return; }
  $('#joinErr').textContent = '';
  const all = ST ? ST.areas.map(a => a.id) : [];
  const areas = selAreas.size ? [...selAreas] : all;
  LS.set('name', name); LS.set('areas', areas);
  selAreas = new Set(areas);
  const r = await emit('join', { name, areas });
  if (r.ok) { editing = false; autoJoined = true; render(); }
}
$('#joinBtn').onclick = join;
$('#name').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
$('#editMe').onclick = () => { editing = true; if (ST && ST.me) { $('#name').value = ST.me.name; selAreas = new Set(ST.me.areas); } render(); };

// ---------- Anfitrião: regras ----------
$('#modeSeg').addEventListener('click', (e) => { const b = e.target.closest('button[data-mode]'); if (b) emit('host:settings', { mode: b.dataset.mode }); });
$('#gMinus').onclick = () => emit('host:settings', { groups: (ST.settings.groups | 0) - 1 });
$('#gPlus').onclick = () => emit('host:settings', { groups: (ST.settings.groups | 0) + 1 });
$('#goal').onchange = (e) => emit('host:settings', { goal: Number(e.target.value) });
$('#turnSeconds').onchange = (e) => emit('host:settings', { turnSeconds: Number(e.target.value) });
$('#specials').onchange = (e) => emit('host:settings', { specials: e.target.checked });
$('#showClue').onchange = (e) => emit('host:settings', { showClueOnTV: e.target.checked });
$('#startBtn').onclick = async () => { $('#startErr').textContent = ''; const r = await emit('host:start'); if (r.error) $('#startErr').textContent = r.error; };
$('#goBtn').onclick = () => emit('host:go');
$('#reshuffle').onclick = () => emit('host:start');
$('#backLobby1').onclick = () => emit('host:lobby');
$('#backLobby2').onclick = () => emit('host:lobby');
$('#againBtn').onclick = () => emit('host:again');
$('#hSkip').onclick = () => { if (confirm('Pular esta carta? Ninguém pontua.')) emit('host:skip'); };
$('#hNext').onclick = () => emit('host:next');
$('#hEnd').onclick = () => { if (confirm('Encerrar o jogo agora e mostrar o placar final?')) emit('host:end'); };
$('#hLobby').onclick = () => { if (confirm('Voltar às regras? A partida atual termina.')) emit('host:lobby'); };

// ---------- Jogada ----------
$('#grid').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-n]');
  if (!b || b.disabled) return;
  $$('#grid button').forEach(x => { x.disabled = true; });
  await emit('pick', Number(b.dataset.n));
});
async function sendGuess() {
  const v = $('#guessIn').value.trim();
  if (!v) return;
  sentGuess = v;
  $('#guessIn').value = '';
  await emit('guess', v);
}
$('#guessBtn').onclick = sendGuess;
$('#guessIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendGuess(); });
$('#passBtn').onclick = () => emit('pass');
$('#okBtn').onclick = () => emit('judge', true);
$('#noBtn').onclick = () => emit('judge', false);
$('#okBtn2').onclick = () => emit('judge', true);
$('#noBtn2').onclick = () => emit('judge', false);
$('#extraBtn').onclick = () => emit('extra');
$('#cardx').addEventListener('click', (e) => { if (e.target.closest('.ans')) { showAnswer = !showAnswer; render(); } });

function onFx(f) {
  if (!ST || !ST.me) return;
  const mine = f.teamId && f.teamId === ST.me.teamId;
  if (f.type === 'correct') { vibrate(mine ? [80, 60, 80, 60, 200] : 60); toast(mine ? `🎉 Acertaram! +${f.pts} pontos` : `${teamLabel(teamById(ST, f.teamId))} acertou: ${f.answer}`); }
  if (f.type === 'wrong' && mine) { vibrate(250); toast('❌ Não foi dessa vez.'); }
  if (f.type === 'lose' && mine) { vibrate([200, 100, 200]); toast('🚫 PERCA A VEZ!'); }
  if (f.type === 'extra' && mine) { vibrate([60, 40, 60]); toast('⚡ Seu time ganhou um palpite a qualquer hora!'); }
  if (f.type === 'interrupt') toast(`⚡ ${teamLabel(teamById(ST, f.teamId))} vai dar um palpite!`);
  if (f.type === 'timeout' && mine) toast('⏰ Tempo esgotado!');
  if (f.type === 'guess' && ST.me.canJudge) vibrate(120);
}

// ---------- Desenho ----------
const show = (id, on) => $(id).classList.toggle('hidden', !on);

function scoreboard(st) {
  const goal = st.settings.goal;
  return st.teams.slice().sort((a, b) => b.score - a.score).map(t => {
    const names = t.solo ? '' : `<small class="muted">${t.members.map(id => esc((playerById(st, id) || {}).name || '')).join(', ')}</small>`;
    return `<div class="score" style="${t.id === st.me.teamId ? 'outline:2px solid ' + t.color : ''}"><i style="background:${t.color}"></i><div>${esc(teamLabel(t))}${t.extra ? ' ⚡'.repeat(t.extra) : ''}<br>${names}</div><b>${t.score}<small class="muted" style="font-size:12px">/${goal}</small></b></div>`;
  }).join('');
}

function renderTop(st) {
  const me = st.me;
  const t = teamById(st, me.teamId);
  $('#top').innerHTML = `<span class="av">${esc(me.avatar)}</span><div><div class="nm">${esc(me.name)} ${me.isHost ? '<span class="crown">👑 anfitrião</span>' : ''}</div>`
    + `<div class="tm" style="color:${t ? t.color : 'var(--muted)'}">${t ? (t.solo ? 'Jogando sozinho' : 'Time ' + esc(teamLabel(t))) : 'Sala de espera'}</div></div>`
    + (t ? `<div class="sc">${t.score}<small>pontos</small></div>` : '');
}

function render() {
  if (!ST) return;
  const st = ST;
  const me = st.me;
  const views = ['#vJoin', '#vLobby', '#vTeams', '#vGame', '#vReveal', '#vWait', '#vEnd'];
  let v = '#vJoin';
  if (me && !editing) v = { lobby: '#vLobby', teams: '#vTeams', card: '#vGame', reveal: '#vReveal', waiting: '#vWait', end: '#vEnd' }[st.phase] || '#vLobby';
  views.forEach(x => show(x, x === v));
  show('#top', !!me && !editing);
  if (v === '#vJoin') { renderAreas(); $('#joinBtn').textContent = me ? 'Salvar' : 'Entrar no jogo'; return; }
  renderTop(st);
  const host = me.isHost;
  show('#hostbar', host && ['card', 'reveal', 'waiting'].includes(st.phase));
  show('#hSkip', st.phase === 'card');
  show('#hNext', ['reveal', 'waiting'].includes(st.phase));

  if (st.phase === 'lobby') {
    const hostP = playerById(st, st.hostId);
    $('#lobbyMsg').textContent = host ? 'Quando todos entrarem, escolha as regras e comece.' : `Aguardando ${hostP ? hostP.name : 'o anfitrião'} começar o jogo (${MODE_LABEL[st.settings.mode]}).`;
    show('#hostPanel', host);
    if (host) {
      $$('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === st.settings.mode));
      show('#groupsField', st.settings.mode === 'grupos');
      $('#gVal').textContent = st.settings.groups;
      $('#goal').value = String(st.settings.goal);
      if (![...$('#goal').options].some(o => o.value === String(st.settings.goal))) $('#goal').insertAdjacentHTML('beforeend', `<option value="${st.settings.goal}">${st.settings.goal} pontos</option>`), $('#goal').value = String(st.settings.goal);
      $('#turnSeconds').value = String(st.settings.turnSeconds);
      $('#specials').checked = !!st.settings.specials;
      $('#showClue').checked = !!st.settings.showClueOnTV;
    }
    const online = st.players.filter(p => p.online);
    $('#pCount').textContent = `(${online.length})`;
    $('#plist').innerHTML = st.players.map(p => `<div class="pl ${p.online ? '' : 'off'}"><span class="av">${esc(p.avatar)}</span><div class="grow"><b>${esc(p.name)}</b> ${p.id === st.hostId ? '<span class="crown">👑</span>' : ''}${p.id === me.id ? ' <span class="muted">(você)</span>' : ''}<div class="ar">${p.areas.map(a => esc((areaById(st, a) || {}).emoji || '')).join('')}</div></div>${host && p.id !== me.id ? `<button class="ghost" data-kick="${esc(p.id)}" type="button">✕</button>` : ''}</div>`).join('');
    return;
  }

  if (st.phase === 'teams') {
    $('#teamsTitle').textContent = st.settings.mode === 'individual' ? 'Ordem dos jogadores' : 'Times sorteados';
    $('#teamsList').innerHTML = st.teams.map(t => `<div class="team ${t.id === me.teamId ? 'mine' : ''}" style="border-color:${t.color};background:${t.color}24"><h3>${esc(teamLabel(t))}${t.id === me.teamId ? ' • você' : ''}</h3>${t.solo ? '' : t.members.map(id => { const p = playerById(st, id) || {}; return `${esc(p.avatar || '')} ${esc(p.name || '')}`; }).join('<br>')}</div>`).join('');
    show('#teamsHost', host);
    show('#teamsWait', !host);
    return;
  }

  if (st.phase === 'card') return renderGame(st);

  if (st.phase === 'reveal') {
    const L = st.last || {};
    const w = teamById(st, L.winnerTeamId);
    const area = areaById(st, L.area) || {};
    $('#revealBox').innerHTML = `<div class="big1">${esc(area.emoji || '')} ${esc(TYPE_PHRASE[L.type] || '')}</div><div class="big2">${esc(L.answer || '')}</div>`
      + (w ? `<div style="font-size:20px;font-weight:800;color:${w.color}">${esc(teamLabel(w))} acertou com ${L.cluesUsed} dica${L.cluesUsed === 1 ? '' : 's'}: +${L.pts} pontos</div>`
        : `<div style="font-size:18px" class="muted">${L.skipped ? 'Carta pulada.' : 'Ninguém acertou desta vez.'}</div>`);
    $('#scores2').innerHTML = scoreboard(st);
    return;
  }
  if (st.phase === 'waiting') { $('#waitMsg').textContent = st.message || 'Aguardando jogadores…'; return; }
  if (st.phase === 'end') {
    const ws = (st.winners || []).map(id => teamById(st, id)).filter(Boolean);
    const iWon = ws.some(t => t.id === me.teamId);
    $('#endBox').innerHTML = `<div style="font-size:60px">${iWon ? '🏆' : '🎉'}</div><div class="big1">Fim de jogo</div><div class="big2">${ws.length ? ws.map(t => esc(teamLabel(t))).join(' e ') + (ws.length > 1 ? ' empataram!' : ' venceu!') : 'Ninguém pontuou'}</div>`;
    $('#scores3').innerHTML = scoreboard(st);
    show('#endHost', host);
  }
}

function renderGame(st) {
  const me = st.me;
  const R = st.round;
  const cur = teamById(st, R.teamId);
  const reader = playerById(st, R.readerId) || {};
  const iRead = me.isReader;
  const myTurn = !iRead && R.teamId === me.teamId;
  const myTeamReads = me.teamId === R.readerTeamId;
  const area = areaById(st, R.area) || {};
  const last = R.revealed[R.revealed.length - 1];

  // aviso de vez (vibra uma vez)
  const turnKey = `${st.cardsPlayed}-${R.teamId}-${R.revealed.length}-${R.state}`;
  if (turnKey !== lastTurnKey) {
    if (myTurn && R.state === 'pick') vibrate([100, 60, 100]);
    lastTurnKey = turnKey;
  }
  const cardKey = `${st.cardsPlayed}-${R.readerId}`;
  if (cardKey !== lastCardKey) { lastCardKey = cardKey; showAnswer = false; sentGuess = ''; if (iRead) vibrate([200, 80, 200]); }

  // faixa de cima
  let banner = '';
  let sub = `${area.emoji || ''} ${esc(area.name || '')} • ${esc(TYPE_PHRASE[R.type] || '')} • Leitor: ${esc(reader.avatar || '')} ${esc(reader.name || '')}`;
  if (iRead) banner = '📖 Você é o LEITOR desta carta';
  else if (R.interruptTeamId && R.interruptTeamId === me.teamId) banner = '⚡ Seu palpite extra! Falem agora';
  else if (R.interruptTeamId) banner = `⚡ ${esc(teamLabel(teamById(st, R.interruptTeamId)))} está usando o palpite extra`;
  else if (myTurn && R.state === 'pick') banner = '🎯 Sua vez! Escolha um número';
  else if (myTurn && R.state === 'guess') banner = '💬 Sua vez de palpitar!';
  else if (R.state === 'pause') banner = '🚫 Perca a vez!';
  else if (myTeamReads && !st.teams.find(t => t.id === me.teamId).solo) banner = `🤐 Seu time lê esta carta: não vale palpitar`;
  else banner = cur ? `Vez de ${esc(teamLabel(cur))}` : 'Aguardando…';
  $('#banner').innerHTML = banner + `<small>${sub}</small>`;
  $('#banner').classList.toggle('mine', myTurn || iRead);
  $('#banner').style.background = cur && !iRead ? `${cur.color}4c` : '';

  // leitor: a carta inteira no celular
  show('#readerBox', iRead);
  if (iRead && me.card) {
    const c = me.card;
    const curSlot = R.current ? c.slots[R.current - 1] : null;
    const reading = R.state === 'guess' && curSlot && curSlot.kind === 'clue';
    show('#readNow', !!curSlot && R.state !== 'pick');
    if (curSlot) {
      $('#readNow').innerHTML = curSlot.kind === 'clue'
        ? `<small>Leia em voz alta • dica ${curSlot.n}</small>${esc(curSlot.text)}`
        : `<small>Dica ${curSlot.n}</small>${SPECIAL[curSlot.kind].icon} ${SPECIAL[curSlot.kind].title}`;
    }
    const g = R.guess;
    show('#typed', R.state === 'guess' && !!g);
    if (g) $('#typed').innerHTML = `${esc(teamLabel(teamById(st, g.teamId)))} digitou:<br><b>${esc(g.text)}</b>`;
    show('#judgeBox', R.state === 'guess');
    $('#okBtn').textContent = `✅ ${cur ? cur.name : ''} acertou`;
    if (!reading && R.state === 'pick') $('#readNow').classList.add('hidden');
    const hint = R.state === 'pick' ? `<div class="muted" style="text-align:center;margin:6px 0 2px;color:#7a2c55">${esc(teamLabel(cur))} está escolhendo um número…</div>` : '';
    $('#cardx').style.borderColor = area ? 'var(--primary)' : '';
    $('#cardx').innerHTML = `<div class="hd"><span>${TYPE_ICON[c.type] || ''} ${esc(TYPE_PHRASE[c.type] || '')}</span><span>${esc(area.emoji || '')} ${esc(area.name || '')}</span></div>`
      + `<div class="ans ${showAnswer ? '' : 'hid'}"><small>${showAnswer ? 'RESPOSTA (toque para esconder)' : 'TOQUE PARA VER A RESPOSTA'}</small>${esc(c.answer)}</div>` + hint
      + c.slots.map(s => `<div class="cl ${s.revealed ? 'done' : ''} ${R.current === s.n ? 'now' : ''} ${s.kind !== 'clue' ? 'sp' : ''}"><b>${s.n}</b><span>${s.kind === 'clue' ? esc(s.text) : SPECIAL[s.kind].icon + ' ' + SPECIAL[s.kind].title}</span></div>`).join('');
  }

  // time da vez: escolher número
  show('#pickBox', myTurn && R.state === 'pick');
  if (myTurn && R.state === 'pick') {
    $('#worth1').textContent = `Se acertarem nesta rodada, valem ${Math.max(1, R.worth - 1)} pontos`;
    const used = new Set(R.revealed.map(r => r.n));
    let html = '';
    for (let n = 1; n <= R.total; n++) html += `<button type="button" data-n="${n}" ${used.has(n) ? 'disabled class="used"' : ''}>${n}</button>`;
    $('#grid').innerHTML = html;
  }

  // time da vez: palpitar
  const guessing = !iRead && R.state === 'guess' && R.teamId === me.teamId;
  show('#guessBox', guessing);
  if (guessing) {
    const s = last && R.current === last.n ? last : null;
    $('#clueNow').innerHTML = R.interruptTeamId ? '<small>Palpite extra</small>Falem o palpite agora!'
      : s && s.text ? `<small>Dica ${s.n}</small>${esc(s.text)}` : s && s.kind === 'extra' ? `<small>Dica ${s.n}</small>⚡ Ganharam um palpite extra! Agora, palpitem.` : `<small>Dica ${s ? s.n : ''}</small>Ouça o leitor 👂`;
    const g = R.guess && R.guess.teamId === me.teamId ? R.guess.text : '';
    show('#guessSent', !!g);
    if (g) $('#guessSent').innerHTML = `Palpite enviado: <b>${esc(g)}</b><br><small class="muted">Aguardando o leitor confirmar…</small>`;
    $('#passBtn').textContent = R.interruptTeamId ? '🤷 Desistir do palpite extra' : '🤷 Não sei, passar a vez';
  }

  // anfitrião julga se o leitor caiu
  show('#judgeHost', !iRead && me.canJudge && R.state === 'guess');
  if (me.canJudge && !iRead) {
    show('#typedHost', !!R.guess);
    if (R.guess) $('#typedHost').innerHTML = `${esc(teamLabel(teamById(st, R.guess.teamId)))} digitou: <b>${esc(R.guess.text)}</b>`;
  }

  // palpite a qualquer hora
  const myTeam = teamById(st, me.teamId);
  show('#extraBtn', !iRead && !myTeamReads && myTeam && myTeam.extra > 0 && !R.interruptTeamId && R.teamId !== me.teamId && ['pick', 'guess'].includes(R.state));

  // dicas reveladas
  const items = R.revealed.slice().reverse();
  show('#cluesWrap', !iRead && items.length > 0);
  $('#clues').innerHTML = items.map((r, i) => {
    const t = teamById(st, r.teamId);
    const txt = r.kind === 'clue' ? (r.text ? esc(r.text) : '<span class="muted">(dica lida em voz alta)</span>') : `${SPECIAL[r.kind].icon} ${SPECIAL[r.kind].title}`;
    return `<div class="c ${i === 0 ? 'last' : ''}" style="border-left-color:${t ? t.color : 'var(--line)'}"><b>${r.n}</b><span>${txt}</span></div>`;
  }).join('');

  $('#scores1').innerHTML = scoreboard(st);
}

// barra de tempo
function tick() {
  const R = ST && ST.phase === 'card' && ST.round;
  const el = $('#timer');
  if (R && R.endsAt && ST.settings.turnSeconds) {
    const left = Math.max(0, R.endsAt - serverTime());
    el.classList.remove('hidden');
    el.firstElementChild.style.transform = `scaleX(${Math.min(1, left / (ST.settings.turnSeconds * 1000))})`;
    el.firstElementChild.style.background = left < 8000 ? 'var(--danger)' : 'var(--accent)';
  } else el.classList.add('hidden');
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

$('#plist').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-kick]');
  if (b && confirm('Remover este jogador?')) emit('host:kick', b.dataset.kick);
});

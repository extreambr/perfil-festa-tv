// Celular do jogador: entrada (bichinho, nome, áreas), sala de espera e regras, carta do leitor e jogada do time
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
let selAvatar = LS.get('avatar', '');
let showAnswer = false;
let lastCardKey = '';
let lastTurnKey = '';
let autoJoined = false;

const emit = (ev, ...args) => new Promise((res) => socket.emit(ev, ...args, (r) => { if (r && r.error) toast(r.error); res(r || {}); }));
const vibrate = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* sem vibração */ } };
const show = (id, on) => $(id).classList.toggle('hidden', !on);

socket.on('state', (s) => {
  syncClock(s.serverNow);
  ST = s;
  if (!s.me && !autoJoined && LS.get('name', '') && !editing) {
    autoJoined = true;
    emit('join', { name: LS.get('name', ''), areas: [...selAreas], avatar: selAvatar });
  }
  render();
});
socket.on('fx', (f) => onFx(f));
socket.on('toast', (t) => toast(t));
socket.on('kicked', () => { LS.set('name', ''); autoJoined = true; toast('O anfitrião removeu você do jogo.'); });
socket.on('disconnect', () => toast('Reconectando…', 2000));

// ---------- Entrada ----------
$('#name').value = LS.get('name', '');
function renderJoin() {
  const st = ST;
  const taken = new Set(st.players.filter(p => !st.me || p.id !== st.me.id).map(p => p.avatar));
  if (!selAvatar || (taken.has(selAvatar) && (!st.me || st.me.avatar !== selAvatar))) selAvatar = (st.avatars || []).find(a => !taken.has(a)) || '🦊';
  $('#avatars').innerHTML = (st.avatars || []).map(a => `<button type="button" data-av="${a}" class="${a === selAvatar ? 'on' : ''}" ${taken.has(a) ? 'disabled' : ''}>${a}</button>`).join('');
  $('#areas').innerHTML = st.areas.map(a => `<button type="button" data-a="${esc(a.id)}" class="${selAreas.has(a.id) ? 'on' : ''}"><span class="e">${esc(a.emoji)}</span><span>${esc(a.name)}<small>${a.count} cartas</small></span></button>`).join('');
  $('#areaHint').textContent = selAreas.size ? `• ${selAreas.size} escolhida${selAreas.size > 1 ? 's' : ''}` : '• nenhuma = todas';
  $('#joinBtn').textContent = st.me ? 'Salvar ✔️' : 'Entrar no jogo 🎉';
}
$('#avatars').addEventListener('click', (e) => { const b = e.target.closest('button[data-av]'); if (b && !b.disabled) { selAvatar = b.dataset.av; renderJoin(); } });
$('#areas').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-a]');
  if (!b) return;
  const a = b.dataset.a;
  selAreas.has(a) ? selAreas.delete(a) : selAreas.add(a);
  renderJoin();
});
$('#allAreas').onclick = () => {
  const all = ST ? ST.areas.map(a => a.id) : [];
  selAreas = selAreas.size === all.length ? new Set() : new Set(all);
  renderJoin();
};
async function join() {
  const name = $('#name').value.trim();
  if (!name) { $('#joinErr').textContent = 'Digite seu nome.'; $('#name').focus(); return; }
  $('#joinErr').textContent = '';
  const all = ST ? ST.areas.map(a => a.id) : [];
  const areas = selAreas.size ? [...selAreas] : all;
  LS.set('name', name); LS.set('areas', areas); LS.set('avatar', selAvatar);
  selAreas = new Set(areas);
  const r = await emit('join', { name, areas, avatar: selAvatar });
  if (r.ok) { editing = false; autoJoined = true; vibrate(40); render(); }
}
$('#joinBtn').onclick = join;
$('#name').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
$('#editMe').onclick = () => { editing = true; if (ST && ST.me) { $('#name').value = ST.me.name; selAreas = new Set(ST.me.areas); selAvatar = ST.me.avatar; } render(); };

// ---------- Anfitrião: regras ----------
const TIMES = [[0, '∞', 'sem limite'], [30, '30s', 'rápido'], [45, '45s', 'normal'], [60, '60s', 'calmo']];
$('#durSeg').innerHTML = DURATIONS.map(d => `<button type="button" data-goal="${d.goal}"><span class="i">${d.icon}</span>${d.name}<small>${d.goal} pontos</small></button>`).join('');
$('#lvlSeg').innerHTML = ['facil', 'medio', 'dificil', 'todas'].map(k => `<button type="button" data-lvl="${k}"><span class="i">${LEVELS[k].icon}</span>${LEVELS[k].name}</button>`).join('');
$('#timeSeg').innerHTML = TIMES.map(t => `<button type="button" data-t="${t[0]}"><span class="i" style="font-size:20px">${t[1]}</span><small>${t[2]}</small></button>`).join('');
$('#modeSeg').addEventListener('click', (e) => { const b = e.target.closest('button[data-mode]'); if (b) emit('host:settings', { mode: b.dataset.mode }); });
$('#durSeg').addEventListener('click', (e) => { const b = e.target.closest('button[data-goal]'); if (b) emit('host:settings', { goal: Number(b.dataset.goal) }); });
$('#lvlSeg').addEventListener('click', (e) => { const b = e.target.closest('button[data-lvl]'); if (b) emit('host:settings', { difficulty: b.dataset.lvl }); });
$('#timeSeg').addEventListener('click', (e) => { const b = e.target.closest('button[data-t]'); if (b) emit('host:settings', { turnSeconds: Number(b.dataset.t) }); });
$('#gMinus').onclick = () => emit('host:settings', { groups: (ST.settings.groups | 0) - 1 });
$('#gPlus').onclick = () => emit('host:settings', { groups: (ST.settings.groups | 0) + 1 });
$('#specials').onchange = (e) => emit('host:settings', { specials: e.target.checked });
$('#showClue').onchange = (e) => emit('host:settings', { showClueOnTV: e.target.checked });
$('#sfx').onchange = (e) => emit('host:settings', { sfx: e.target.checked });
// abre o app do Spotify; se não abrir (iPhone sem o app, navegador que bloqueia), cai no site
for (const a of [$('#spOpen'), $('#hMusic'), ...$$('.sp-any')]) a.addEventListener('click', () => { const t = Date.now(); setTimeout(() => { if (!document.hidden && Date.now() - t < 2500) location.href = 'https://open.spotify.com/'; }, 1500); });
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

// cartas online (pasta pública)
$('#saveUrl').onclick = async () => {
  const r = await emit('host:cardsUrl', $('#cardsUrl').value.trim());
  delete $('#cardsUrl').dataset.touched;
  if (r.ok) { toast('✅ Cartas atualizadas!'); vibrate(60); }
};
$('#syncBtn').onclick = async () => { const r = await emit('host:syncCards'); if (r.ok) { toast('✅ Cartas atualizadas!'); vibrate(60); } };
function renderOnline(st) {
  const on = st.online || {};
  const inp = $('#cardsUrl');
  if (document.activeElement !== inp && !inp.dataset.touched) inp.value = on.url || '';
  $('#syncBtn').disabled = !on.url || on.syncing;
  $('#saveUrl').disabled = !!on.syncing;
  $('#saveUrl').textContent = on.syncing ? '⏳ Buscando…' : '💾 Salvar e buscar';
  const box = $('#onStatus');
  if (!on.url) { box.classList.add('hidden'); return; }
  const when = on.at ? new Date(on.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  let html = on.syncing ? '⏳ Buscando as cartas na pasta…' : on.error ? `❌ ${esc(on.error)}` : `✅ <b class="n">${on.count || 0} cartas online</b>${when ? ` <small class="muted">• atualizado ${when}</small>` : ''}`;
  if (on.error && on.count) html += `<br><small class="muted">Usando a última cópia salva (${on.count} cartas).</small>`;
  for (const f of on.files || []) html += `<br>${f.error ? '⚠️' : '📄'} <b>${esc(f.name)}</b>: ${f.error ? `<span style="color:#ff9b9e">${esc(f.error)}</span>` : `${f.count} cartas • ${f.areas.map(esc).join(', ')}${f.skipped ? ` <small style="color:#ff9b9e">(${f.skipped} ignorada${f.skipped > 1 ? 's' : ''})</small>` : ''}`}`;
  box.innerHTML = html;
  box.classList.remove('hidden');
}
$('#cardsUrl').addEventListener('input', (e) => { e.target.dataset.touched = '1'; });
$('#deckList').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-del]');
  if (b && confirm('Remover este arquivo de cartas?')) emit('host:deleteDeck', b.dataset.del);
});
$('#plist').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-kick]');
  if (b && confirm('Remover este jogador?')) emit('host:kick', b.dataset.kick);
});

// ---------- Jogada ----------
$('#grid').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-n]');
  if (!b || b.disabled) return;
  $$('#grid button').forEach(x => { x.disabled = true; });
  vibrate(30);
  await emit('pick', Number(b.dataset.n));
});
async function sendGuess() {
  const v = $('#guessIn').value.trim();
  if (!v) return;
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
function race(box, st) {
  const goal = st.settings.goal;
  const teams = st.teams.slice().sort((a, b) => b.score - a.score);
  $$('[data-tid]', box).forEach(el => { if (!teams.some(t => t.id === el.dataset.tid)) el.remove(); });
  teams.forEach(t => {
    let el = $(`[data-tid="${t.id}"]`, box);
    if (!el) {
      el = document.createElement('div');
      el.className = 'rt'; el.dataset.tid = t.id;
      el.innerHTML = '<div class="top"><span class="nm"></span><b></b></div><div class="mb"></div><div class="track"><div class="fill" style="width:0"></div><span class="pawn" style="left:4%"></span><span class="flag">🏁</span></div>';
    }
    box.appendChild(el);
    const p = Math.max(0, Math.min(100, t.score / goal * 100));
    const solo = t.solo ? (playerById(st, t.members[0]) || {}) : null;
    $('.nm', el).textContent = `${solo ? solo.avatar : t.emoji} ${t.name}${t.extra ? ' ' + '⚡'.repeat(t.extra) : ''}`;
    $('.top b', el).innerHTML = `${t.score}<small class="muted" style="font-size:11px">/${goal}</small>`;
    $('.top b', el).style.color = t.color;
    $('.mb', el).textContent = t.solo ? '' : t.members.map(id => (playerById(st, id) || {}).name || '').join(', ');
    $('.fill', el).style.background = `linear-gradient(90deg, ${t.color}55, ${t.color})`;
    $('.pawn', el).textContent = solo ? solo.avatar : t.emoji;
    el.classList.toggle('me', st.me && t.id === st.me.teamId);
    requestAnimationFrame(() => { $('.fill', el).style.width = p + '%'; $('.pawn', el).style.left = `max(4%, ${p}% - 10px)`; });
  });
}

function renderTop(st) {
  const me = st.me;
  const t = teamById(st, me.teamId);
  $('#top').innerHTML = `<span class="av" style="border-color:${me.color};background:${me.color}30">${esc(me.avatar)}</span><div><div class="nm">${esc(me.name)} ${me.isHost ? '<span class="crown">👑</span>' : ''}</div>`
    + `<div class="tm" style="color:${t ? t.color : '#cbbff5'}">${t ? (t.solo ? 'Jogando sozinho' : 'Time ' + esc(teamLabel(t))) : 'Sala de espera'}</div></div>`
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
  if (v === '#vJoin') { renderJoin(); return; }
  renderTop(st);
  const host = me.isHost;
  show('#hostbar', host && ['card', 'reveal', 'waiting'].includes(st.phase));
  show('#hSkip', st.phase === 'card');
  show('#hNext', ['reveal', 'waiting'].includes(st.phase));

  if (st.phase === 'lobby') return renderLobby(st);
  if (st.phase === 'teams') return renderTeams(st);
  if (st.phase === 'card') return renderGame(st);
  if (st.phase === 'reveal') return renderReveal(st);
  if (st.phase === 'waiting') { $('#waitMsg').textContent = st.message || 'Aguardando jogadores…'; return; }
  if (st.phase === 'end') return renderEnd(st);
}

function renderLobby(st) {
  const me = st.me;
  const host = me.isHost;
  const hostP = playerById(st, st.hostId);
  $('#wAv').textContent = me.avatar;
  $('#wAv').style.borderColor = me.color;
  $('#wAv').style.background = me.color + '30';
  $('#lobbyMsg').textContent = host ? 'Quando todos entrarem, escolha as regras e comece.' : `Aguardando ${hostP ? hostP.name : 'o anfitrião'} começar o jogo.`;
  $('#myAreas').innerHTML = me.areas.map(a => { const x = areaById(st, a) || {}; return `<span class="chip">${esc(x.emoji || '')} ${esc(x.name || a)}</span>`; }).join('');
  show('#hostPanel', host);
  if (host) {
    const s = st.settings;
    $$('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === s.mode));
    show('#groupsField', s.mode === 'grupos');
    $('#gVal').textContent = s.groups;
    $$('#durSeg button').forEach(b => b.classList.toggle('on', Number(b.dataset.goal) === s.goal));
    $$('#lvlSeg button').forEach(b => b.classList.toggle('on', b.dataset.lvl === s.difficulty));
    $$('#timeSeg button').forEach(b => b.classList.toggle('on', Number(b.dataset.t) === s.turnSeconds));
    $('#lvlInfo').textContent = `${(LEVELS[s.difficulty] || LEVELS.todas).desc} • ${st.playableCount} cartas disponíveis`;
    $('#specials').checked = !!s.specials;
    $('#showClue').checked = !!s.showClueOnTV;
    $('#sfx').checked = s.sfx !== false;
    $('#deckN').textContent = st.deckSize;
    const lc = st.levelCounts || {};
    $('#deckLvls').innerHTML = `<span class="chip">🟢 ${lc.facil || 0} fáceis</span><span class="chip">🟡 ${lc.medio || 0} médias</span><span class="chip">🔴 ${lc.dificil || 0} difíceis</span>`;
    renderOnline(st);
    $('#deckList').innerHTML = (st.extraFiles || []).length
      ? '<span class="lbl">Cartas enviadas antes pelo celular</span>' + st.extraFiles.map(f => `<div class="deck"><span style="font-size:22px">📄</span><div class="grow"><b>${esc(f.areas.join(', ') || f.file)}</b><small>${f.count} cartas</small></div><button class="ghost" data-del="${esc(f.file)}" type="button">🗑️</button></div>`).join('')
      : '';
  }
  const online = st.players.filter(p => p.online);
  $('#pCount').textContent = online.length;
  $('#plist').innerHTML = st.players.map(p => `<div class="pl ${p.online ? '' : 'off'}" style="border:2px solid ${p.id === me.id ? p.color : 'transparent'}"><div class="av">${esc(p.avatar)}</div><b>${p.id === st.hostId ? '👑 ' : ''}${esc(p.name)}</b><div class="ar">${p.areas.map(a => esc((areaById(st, a) || {}).emoji || '')).join('')}</div>${host && p.id !== me.id ? `<button class="ghost x" data-kick="${esc(p.id)}" type="button">✕</button>` : ''}</div>`).join('');
}

function renderTeams(st) {
  const me = st.me;
  $('#teamsTitle').textContent = st.settings.mode === 'individual' ? '🎲 Ordem dos jogadores' : '⚔️ Times sorteados';
  $('#teamsList').innerHTML = st.teams.map((t, i) => `<div class="team ${t.id === me.teamId ? 'mine' : ''}" style="animation-delay:${i * .08}s"><h3 style="background:linear-gradient(135deg, ${t.color}, ${t.color}99)"><span>${esc(t.solo ? ((playerById(st, t.members[0]) || {}).avatar || t.emoji) : t.emoji)} ${esc(t.name)}</span><span>${t.id === me.teamId ? '⭐ você' : ''}</span></h3>${t.solo ? '' : `<div class="mem">${t.members.map(id => { const p = playerById(st, id) || {}; return `<span>${esc(p.avatar || '')} ${esc(p.name || '')}</span>`; }).join('')}</div>`}</div>`).join('');
  show('#teamsHost', me.isHost);
  show('#teamsWait', !me.isHost);
}

function renderGame(st) {
  const me = st.me;
  const R = st.round;
  const cur = teamById(st, R.teamId);
  const reader = playerById(st, R.readerId) || {};
  const iRead = me.isReader;
  const myTurn = !iRead && R.teamId === me.teamId;
  const myTeam = teamById(st, me.teamId);
  const myTeamReads = me.teamId === R.readerTeamId;
  const area = areaById(st, R.area) || {};
  const last = R.revealed[R.revealed.length - 1];
  const color = TYPE_COLOR[R.type] || '#ff4d8d';

  const turnKey = `${st.cardsPlayed}-${R.teamId}-${R.revealed.length}-${R.state}`;
  if (turnKey !== lastTurnKey) { if (myTurn && R.state === 'pick') vibrate([100, 60, 100]); lastTurnKey = turnKey; }
  const cardKey = `${st.cardsPlayed}-${R.readerId}`;
  if (cardKey !== lastCardKey) { lastCardKey = cardKey; showAnswer = false; if (iRead) vibrate([200, 80, 200]); }

  // faixa de cima
  let e = '⏳', t = '';
  if (iRead) { e = '📖'; t = 'Você é o LEITOR desta carta'; }
  else if (R.interruptTeamId && R.interruptTeamId === me.teamId) { e = '⚡'; t = 'Seu palpite extra! Falem agora'; }
  else if (R.interruptTeamId) { e = '⚡'; t = `${esc(teamLabel(teamById(st, R.interruptTeamId)))} usa o palpite extra`; }
  else if (myTurn && R.state === 'pick') { e = '🎯'; t = 'Sua vez! Escolha um número'; }
  else if (myTurn && R.state === 'guess') { e = '💬'; t = 'Sua vez de palpitar!'; }
  else if (R.state === 'pause') { e = '🚫'; t = 'Perca a vez!'; }
  else if (myTeamReads && myTeam && !myTeam.solo) { e = '🤐'; t = 'Seu time lê esta carta: só torcer'; }
  else { e = '👀'; t = cur ? `Vez de ${esc(teamLabel(cur))}` : 'Aguardando…'; }
  const ac = areaColor(st, R.area);
  $('#banner').innerHTML = `<span class="e">${e}</span>${t}<small>📖 Leitor: ${esc(reader.avatar || '')} ${esc(reader.name || '')}</small>`;
  $('#theme1').style.background = `linear-gradient(135deg, ${ac}, ${ac}99)`;
  $('#theme1').innerHTML = `<span class="e">${esc(area.emoji || '⭐')}</span><div><small>TEMA</small><b>${esc(area.name || '')}</b></div><div class="t"><span>${TYPE_ICON[R.type] || ''}</span>${esc((TYPE_NAME[R.type] || '').toUpperCase())}</div>`;
  $('#banner').classList.toggle('mine', myTurn || iRead);
  $('#banner').style.background = iRead ? `linear-gradient(135deg, ${color}, ${color}88)` : (cur ? `linear-gradient(135deg, ${cur.color}cc, ${cur.color}44)` : '');

  // leitor: a carta inteira
  show('#readerBox', iRead);
  if (iRead && me.card) {
    const c = me.card;
    const curSlot = R.current ? c.slots[R.current - 1] : null;
    show('#readNow', !!curSlot && R.state !== 'pick');
    if (curSlot) $('#readNow').innerHTML = curSlot.kind === 'clue' ? `<small>📣 Leia em voz alta • dica ${curSlot.n}</small>${esc(curSlot.text)}` : `<small>Dica ${curSlot.n}</small>${SPECIAL[curSlot.kind].icon} ${SPECIAL[curSlot.kind].title}`;
    const g = R.guess;
    show('#typed', R.state === 'guess' && !!g);
    if (g) $('#typed').innerHTML = `${esc(teamLabel(teamById(st, g.teamId)))} digitou:<br><b>${esc(g.text)}</b>`;
    show('#judgeBox', R.state === 'guess');
    $('#okBtn').textContent = `✅ ${cur ? cur.name : ''} acertou`;
    const cx = $('#cardx');
    cx.style.borderColor = color;
    cx.innerHTML = `<div class="hd" style="background:${color}"><span class="ti"><span>${TYPE_ICON[c.type] || ''}</span>${esc(TYPE_PHRASE[c.type] || '').toUpperCase()}</span><span>${esc(area.emoji || '')}</span></div>`
      + `<div class="ans ${showAnswer ? '' : 'hid'}"><small>${showAnswer ? 'RESPOSTA • toque para esconder' : '👆 TOQUE PARA VER A RESPOSTA'}</small>${esc(c.answer)}</div>`
      + `<div class="meta">${R.difficulty ? '' : ''}${esc(area.emoji || '')} ${esc(area.name || '')}${R.difficulty ? ' • ' + (CARD_LEVEL[R.difficulty] || '') : ''}${R.state === 'pick' ? ` • ${esc(teamLabel(cur))} escolhendo…` : ''}</div>`
      + c.slots.map(s => `<div class="cl ${s.revealed ? 'done' : ''} ${R.current === s.n ? 'now' : ''} ${s.kind !== 'clue' ? 'sp' : ''}"><b>${s.n}</b><span>${s.kind === 'clue' ? esc(s.text) : SPECIAL[s.kind].icon + ' ' + SPECIAL[s.kind].title}</span></div>`).join('');
  }

  // escolher número
  show('#pickBox', myTurn && R.state === 'pick');
  if (myTurn && R.state === 'pick') {
    $('#worth1').innerHTML = `Acertando nesta rodada: <b>${Math.max(1, R.worth - 1)}</b> pontos`;
    const used = new Set(R.revealed.map(r => r.n));
    let html = '';
    for (let n = 1; n <= R.total; n++) html += `<button type="button" data-n="${n}" ${used.has(n) ? 'disabled class="used"' : ''}>${used.has(n) ? '✓' : n}</button>`;
    $('#grid').innerHTML = html;
  }

  // palpitar
  const guessing = !iRead && R.state === 'guess' && R.teamId === me.teamId;
  show('#guessBox', guessing);
  if (guessing) {
    const s = last && R.current === last.n ? last : null;
    $('#clueNow').innerHTML = R.interruptTeamId ? '<small>Palpite extra</small>Falem o palpite agora!'
      : s && s.text ? `<small>Dica ${s.n}</small>${esc(s.text)}` : s && s.kind === 'extra' ? `<small>Dica ${s.n}</small>⚡ Ganharam um palpite extra! Agora, palpitem.` : `<small>Dica ${s ? s.n : ''}</small>👂 Ouça o leitor`;
    const g = R.guess && R.guess.teamId === me.teamId ? R.guess.text : '';
    show('#guessSent', !!g);
    if (g) $('#guessSent').innerHTML = `Palpite enviado: <b>${esc(g)}</b><br><small class="muted">Aguardando o leitor confirmar…</small>`;
    $('#passBtn').textContent = R.interruptTeamId ? '🤷 Desistir do palpite extra' : '🤷 Não sei, passar a vez';
  }

  show('#judgeHost', !iRead && me.canJudge && R.state === 'guess');
  if (me.canJudge && !iRead) {
    show('#typedHost', !!R.guess);
    if (R.guess) $('#typedHost').innerHTML = `${esc(teamLabel(teamById(st, R.guess.teamId)))} digitou: <b>${esc(R.guess.text)}</b>`;
  }

  show('#extraBtn', !iRead && !myTeamReads && myTeam && myTeam.extra > 0 && !R.interruptTeamId && R.teamId !== me.teamId && ['pick', 'guess'].includes(R.state));

  const items = R.revealed.slice().reverse();
  show('#cluesWrap', !iRead && items.length > 0);
  $('#clues').innerHTML = items.map((r, i) => {
    const tm = teamById(st, r.teamId);
    const txt = r.kind === 'clue' ? (r.text ? esc(r.text) : '<span class="muted">(dica lida em voz alta)</span>') : `${SPECIAL[r.kind].icon} ${SPECIAL[r.kind].title}`;
    return `<div class="c ${i === 0 ? 'last' : ''}"><b style="background:${tm ? tm.color : '#555'}">${r.n}</b><span>${txt}</span></div>`;
  }).join('');

  $('#goal1').textContent = `até ${st.settings.goal} pontos`;
  race($('#race1'), st);
}

function renderReveal(st) {
  const L = st.last || {};
  const w = teamById(st, L.winnerTeamId);
  const area = areaById(st, L.area) || {};
  const color = TYPE_COLOR[L.type] || '#ff4d8d';
  const mine = w && w.id === st.me.teamId;
  $('#revealBox').innerHTML = `<div class="flip" style="border-color:${color}"><div class="hd" style="background:${color}">${TYPE_ICON[L.type] || ''} ${esc((TYPE_PHRASE[L.type] || '').toUpperCase())}</div><div class="an">${esc(L.answer || '')}</div><div class="meta muted" style="padding-bottom:10px;color:#6b5a8f;font-size:12px">${esc(area.emoji || '')} ${esc(area.name || '')}</div></div>`
    + (w ? `<div class="who" style="color:${w.color}">${mine ? '🎉 Seu time acertou!' : esc(teamLabel(w)) + ' acertou!'}</div><div class="muted">${L.cluesUsed} dica${L.cluesUsed === 1 ? '' : 's'} • +${L.pts} pontos</div>`
      : `<div class="who">😶 ${L.skipped ? 'Carta pulada' : 'Ninguém acertou'}</div>`);
  race($('#race2'), st);
}

function renderEnd(st) {
  const ws = (st.winners || []).map(id => teamById(st, id)).filter(Boolean);
  const iWon = ws.some(t => t.id === st.me.teamId);
  $('#endBox').innerHTML = `<div class="trophy">${iWon ? '🏆' : '🎉'}</div><div class="muted" style="letter-spacing:.2em;font-weight:800">FIM DE JOGO</div><div class="who" style="font-size:26px">${ws.length ? ws.map(t => esc(teamLabel(t))).join(' e ') + (ws.length > 1 ? ' empataram!' : ' venceu!') : 'Ninguém pontuou'}</div>${iWon ? '<div style="color:#ffd23f;font-weight:900">Parabéns! 🥳</div>' : ''}`;
  race($('#race3'), st);
  show('#endHost', st.me.isHost);
}

// barra de tempo
function tick() {
  const R = ST && ST.phase === 'card' && ST.round;
  const el = $('#timer');
  if (R && R.endsAt && ST.settings.turnSeconds) {
    const left = Math.max(0, R.endsAt - serverTime());
    el.classList.remove('hidden');
    el.firstElementChild.style.transform = `scaleX(${Math.min(1, left / (ST.settings.turnSeconds * 1000))})`;
    el.firstElementChild.style.background = left < 8000 ? '#ff5a5f' : '#ffd23f';
  } else el.classList.add('hidden');
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

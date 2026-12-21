// Utilidades compartilhadas pelo telão e pelo celular
const QS = new URLSearchParams(location.search);
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function toast(msg, ms = 2800) {
  let w = $('.toast-wrap');
  if (!w) { w = document.createElement('div'); w.className = 'toast-wrap'; document.body.appendChild(w); }
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  w.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
const TYPE_PHRASE = { pessoa: 'Eu sou uma PESSOA', lugar: 'Eu sou um LUGAR', coisa: 'Eu sou uma COISA', ano: 'Eu sou um ANO' };
const TYPE_ICON = { pessoa: '🧑', lugar: '📍', coisa: '📦', ano: '📅' };
const MODE_LABEL = { individual: 'Individual', duplas: 'Duplas', grupos: 'Grupos' };
const SPECIAL = {
  lose: { icon: '🚫', title: 'PERCA A VEZ', text: 'Que azar! A vez passa para o próximo.' },
  extra: { icon: '⚡', title: 'PALPITE A QUALQUER HORA', text: 'O time ganhou um palpite extra para usar quando quiser.' },
};

// relógio do servidor (para as barras de tempo ficarem iguais em todos os aparelhos)
let clockOffset = 0;
function syncClock(serverNow) { if (serverNow) clockOffset = serverNow - Date.now(); }
const serverTime = () => Date.now() + clockOffset;

function teamById(st, id) { return (st.teams || []).find(t => t.id === id); }
function playerById(st, id) { return (st.players || []).find(p => p.id === id); }
function teamLabel(t) { return t ? `${t.emoji} ${t.name}` : ''; }
function areaById(st, id) { return (st.areas || []).find(a => a.id === id); }

const TYPE_COLOR = { pessoa: '#3d8bff', lugar: '#22c37a', coisa: '#ff8a3d', ano: '#a66bff' };
const TYPE_NAME = { pessoa: 'Pessoa', lugar: 'Lugar', coisa: 'Coisa', ano: 'Ano' };
const LEVELS = {
  facil: { icon: '🟢', name: 'Fácil', desc: 'Só cartas fáceis' },
  medio: { icon: '🟡', name: 'Médio', desc: 'Fáceis e médias' },
  dificil: { icon: '🔴', name: 'Difícil', desc: 'Médias e difíceis' },
  todas: { icon: '🌈', name: 'Todas', desc: 'Mistura tudo' },
};
const CARD_LEVEL = { facil: '🟢 Fácil', medio: '🟡 Médio', dificil: '🔴 Difícil' };
const DURATIONS = [
  { goal: 80, icon: '⚡', name: 'Curta', desc: 'umas 8 cartas' },
  { goal: 150, icon: '🎲', name: 'Média', desc: 'umas 15 cartas' },
  { goal: 250, icon: '🍿', name: 'Longa', desc: 'umas 25 cartas' },
];
// cor de cada tema (área), para destacar no telão e no celular
const AREA_COLORS = ['#ff4d8d', '#3d8bff', '#22c37a', '#ff8a3d', '#a66bff', '#00b8c4', '#e0a800', '#ef5350', '#7cb342', '#8d6e63', '#5c6bc0', '#ec407a'];
function areaColor(st, id) { const i = (st.areas || []).findIndex(a => a.id === id); return AREA_COLORS[(i < 0 ? 0 : i) % AREA_COLORS.length]; }
const durationOf = (goal) => DURATIONS.find(d => d.goal === goal) || { icon: '🎯', name: 'Personalizada', goal };

// jogos disponíveis no Game App TV
const GAMES = [
  { id: 'perfil', name: 'Perfil', icon: '❓', cls: 'g-perfil', color: 'linear-gradient(135deg,#ff4d8d,#a0105a)', desc: 'Adivinhe quem, o quê, onde ou quando com até 20 dicas.', short: 'Adivinhe com até 20 dicas', chips: ['👥 2 a 16', '🧠 Adivinhação'] },
  { id: 'uno', name: 'UNO', icon: '🃏', cls: 'g-uno', color: 'linear-gradient(135deg,#e53935,#ff8f00)', desc: 'Descarte todas as cartas antes de todo mundo. Não esqueça de gritar UNO!', short: 'Descarte todas as cartas', chips: ['👥 2 a 10', '🃏 Cartas', '3 modos'] },
];
const UNO_VARIANTS = {
  classic: { name: 'UNO Clássico', icon: '🃏', bg: '#e53935', desc: '108 cartas: números, +2, Pular, Inverter, Coringa e Coringa +4.' },
  flip: { name: 'UNO Flip', icon: '🔄', bg: 'linear-gradient(135deg,#f9b800 50%,#7b2fb0 50%)', desc: 'Cartas de dois lados. O "Virar" leva todo mundo para o lado escuro: +5, Pular todos e Coringa que compra até sair a cor.' },
  nomercy: { name: 'UNO Sem Piedade', icon: '💀', bg: '#1b1730', desc: '+6, +10, Roleta, Descartar tudo e Pular todos. Empilhar e 7-0 valem sempre. Com 25 cartas, está fora.' },
};

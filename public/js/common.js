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

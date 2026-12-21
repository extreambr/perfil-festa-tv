// Desenho das cartas do UNO (usado pelo telão e pelo celular). Visual próprio: cor, número e símbolo.
const UNO_COLORS = { r: '#e53935', y: '#f9b800', g: '#2e9e48', b: '#1e7fe0', p: '#e2307e', t: '#00968a', o: '#f57c00', v: '#7b2fb0', k: '#1b1730' };
const UNO_CNAME = { r: 'Vermelho', y: 'Amarelo', g: 'Verde', b: 'Azul', p: 'Rosa', t: 'Turquesa', o: 'Laranja', v: 'Roxo' };
const UNO_SIDES = { light: ['r', 'y', 'g', 'b'], dark: ['p', 't', 'o', 'v'] };
const UNO_SYM = {
  skip: ['⊘', ''], rev: ['⇄', ''], d1: ['+1', ''], d2: ['+2', ''], d4: ['+4', ''], d5: ['+5', ''],
  skipall: ['⊘', 'TODOS'], flip: ['↕', 'VIRAR'], discall: ['⇊', 'TUDO'],
  w: ['', ''], w4: ['+4', ''], w2: ['+2', ''], wdc: ['+', 'COR'], wrd4: ['⇄+4', ''], wd6: ['+6', ''], wd10: ['+10', ''], roulette: ['🎯', 'ROLETA'],
};
const UNO_NAME = {
  skip: 'Pular', rev: 'Inverter', d1: '+1', d2: '+2', d4: '+4', d5: '+5', skipall: 'Pular todos', flip: 'Virar', discall: 'Descartar tudo',
  w: 'Coringa', w4: 'Coringa +4', w2: 'Coringa +2', wdc: 'Coringa compra cor', wrd4: 'Coringa inverte +4', wd6: 'Coringa +6', wd10: 'Coringa +10', roulette: 'Roleta de cor',
};
function unoName(f) {
  if (!f) return '';
  const base = /^\d$/.test(f.v) ? f.v : (UNO_NAME[f.v] || f.v);
  return f.c === 'k' ? base : `${base} ${UNO_CNAME[f.c] || ''}`;
}
function unoWheel(side) {
  const c = UNO_SIDES[side === 'dark' ? 'dark' : 'light'].map(x => UNO_COLORS[x]);
  return `conic-gradient(${c[0]} 0 25%, ${c[1]} 0 50%, ${c[2]} 0 75%, ${c[3]} 0)`;
}
/** HTML de uma carta. opts: { w: '12vh' | '80px', cls, side, back } */
function unoCard(f, opts = {}) {
  const w = opts.w || '80px';
  if (!f || opts.back) {
    return `<div class="uc back ${opts.cls || ''}" style="--w:${w}"><span class="bk">GAME<br>APP</span></div>`;
  }
  const num = /^\d$/.test(f.v);
  const [sym, sub] = num ? [f.v, ''] : (UNO_SYM[f.v] || [f.v, '']);
  const wild = f.c === 'k';
  const side = opts.side || (['p', 't', 'o', 'v'].includes(f.c) || ['wdc'].includes(f.v) ? 'dark' : 'light');
  const corner = sym || '★';
  const mid = wild
    ? `<span class="wh" style="background:${unoWheel(f.v === 'wdc' ? 'dark' : side)}"></span>${sym ? `<span class="m wm">${sym}</span>` : ''}`
    : `<span class="m ${sym.length > 2 || sub ? 'sm' : ''}" ${sub ? 'style="margin-top:-12%"' : ''}>${sym}</span>`;
  return `<div class="uc ${wild ? 'wild' : ''} ${opts.cls || ''}" style="--w:${w};--cc:${UNO_COLORS[f.c] || '#555'}">`
    + `<span class="cn tl">${corner}</span>${mid}${sub ? `<span class="sub">${sub}</span>` : ''}<span class="cn br">${corner}</span></div>`;
}

// Persistência simples em JSON (sem dependências nativas)
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  settings: {
    mode: 'individual', // individual | duplas | grupos
    groups: 2, // quantidade de grupos no modo grupos
    goal: 150, // pontos para vencer
    difficulty: 'todas', // facil | medio | dificil | todas
    sfx: true, // efeitos sonoros no telão
    cardsUrl: 'https://drive.google.com/drive/folders/1QCXyLVa5qroHJAa6b3bLtl6k5kYaZqdl', // pasta pública com cartas extras (Google Drive ou GitHub)
    turnSeconds: 45, // 0 = sem limite
    specials: true, // dicas especiais (perca a vez / palpite a qualquer hora)
    showClueOnTV: true, // mostra o texto da dica no telão e nos celulares
    revealSeconds: 9,
  },
  uno: { variant: 'classic', stack: false, sevenZero: false, jumpIn: false, goal: 500, turnSeconds: 0 },
  usedCards: [], // cartas já jogadas (evita repetir até acabar o baralho)
  games: [], // {at, mode, winner, teams:[{name, score}]}
};

function deepMerge(base, extra) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return extra === undefined ? base : extra;
  const out = { ...base };
  for (const k of Object.keys(extra || {})) {
    out[k] = (k in base && typeof base[k] === 'object' && base[k] !== null && !Array.isArray(base[k]))
      ? deepMerge(base[k], extra[k]) : extra[k];
  }
  return out;
}

class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'perfil-data.json');
    fs.mkdirSync(dir, { recursive: true });
    let raw = {};
    try { raw = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { /* primeiro uso */ }
    this.data = deepMerge(DEFAULTS, raw);
    this._t = null;
  }
  save() {
    clearTimeout(this._t);
    this._t = setTimeout(() => this.flush(), 400);
  }
  flush() {
    clearTimeout(this._t);
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { Store };

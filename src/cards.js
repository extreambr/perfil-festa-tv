// Cartas: as que vêm com o app (src/cartas/*.json) e as enviadas pelo anfitrião (<dados>/cartas-extras/*.json)
// Aceita o formato em português (modelo-cartas.json) e o formato interno em inglês.
const fs = require('fs');
const path = require('path');

const TYPES = { pessoa: 'Pessoa', lugar: 'Lugar', coisa: 'Coisa', ano: 'Ano' };
const LEVELS = { facil: 'Fácil', medio: 'Médio', dificil: 'Difícil' };

// Sem String.normalize: o Node do Android (nodejs-mobile) não tem as tabelas Unicode completas
const ACCENTS = { á: 'a', à: 'a', â: 'a', ã: 'a', ä: 'a', é: 'e', è: 'e', ê: 'e', ë: 'e', í: 'i', ì: 'i', î: 'i', ï: 'i', ó: 'o', ò: 'o', ô: 'o', õ: 'o', ö: 'o', ú: 'u', ù: 'u', û: 'u', ü: 'u', ç: 'c', ñ: 'n' };
function simplify(s) {
  return String(s || '').toLowerCase().replace(/[áàâãäéèêëíìîïóòôõöúùûüçñ]/g, c => ACCENTS[c])
    .replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(o|a|os|as|um|uma|the|de|da|do)\b/g, ' ').replace(/\s+/g, ' ').trim();
}
const slug = (s) => simplify(s).replace(/ /g, '-').slice(0, 40) || 'x';

function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length][b.length];
}

/** Palpite digitado bate com a resposta? (ignora acentos, maiúsculas, artigos e um errinho de digitação) */
function matches(card, guess) {
  const g = simplify(guess);
  if (!g) return false;
  const options = [card.answer, ...(card.aliases || [])].map(simplify).filter(Boolean);
  return options.some(o => o === g || o.replace(/ /g, '') === g.replace(/ /g, '') || (o.length >= 6 && lev(o, g) <= 1));
}

const pick = (o, ...keys) => { for (const k of keys) if (o && o[k] !== undefined && o[k] !== null) return o[k]; return undefined; };
function normType(t) {
  const s = simplify(t);
  if (/pessoa|personagem|person/.test(s)) return 'pessoa';
  if (/lugar|local|place/.test(s)) return 'lugar';
  if (/ano|data|year|evento/.test(s)) return 'ano';
  return 'coisa';
}
function normLevel(l) {
  const s = simplify(l);
  if (/facil|easy|1/.test(s)) return 'facil';
  if (/dificil|hard|3/.test(s)) return 'dificil';
  return 'medio';
}

/**
 * Lê um baralho (objeto já convertido de JSON). Aceita um baralho ou uma lista de baralhos.
 * Retorna { decks: [{area, cards}], errors: [texto] }.
 */
function parseDecks(json, { extra = false, fallbackName = 'Extras' } = {}) {
  const list = Array.isArray(json) ? json : (Array.isArray(pick(json, 'baralhos', 'decks')) ? pick(json, 'baralhos', 'decks') : [json]);
  const decks = [];
  const errors = [];
  list.forEach((raw, di) => {
    if (!raw || typeof raw !== 'object') { errors.push(`Baralho ${di + 1}: formato inválido.`); return; }
    const a = pick(raw, 'area', 'área') || {};
    const name = String(pick(a, 'nome', 'name') || (typeof a === 'string' ? a : '') || fallbackName).trim().slice(0, 30);
    const area = { id: String(pick(a, 'id') || slug(name)).replace(/[^\w-]/g, '').slice(0, 40) || slug(name), name, emoji: String(pick(a, 'emoji') || '⭐').slice(0, 8) };
    const cards = [];
    const rawCards = pick(raw, 'cartas', 'cards') || [];
    if (!Array.isArray(rawCards) || !rawCards.length) { errors.push(`${name}: nenhuma carta encontrada (use a lista "cartas").`); return; }
    rawCards.forEach((c, i) => {
      const answer = String(pick(c, 'resposta', 'answer') || '').trim();
      const clues = (pick(c, 'dicas', 'clues') || []).map(x => String(x || '').trim()).filter(Boolean).slice(0, 20);
      const label = answer || `carta ${i + 1}`;
      if (!answer) { errors.push(`${name}, carta ${i + 1}: falta a "resposta".`); return; }
      if (clues.length < 10) { errors.push(`${name}, ${label}: tem ${clues.length} dicas (mínimo 10, ideal 20).`); return; }
      const aliases = (pick(c, 'outras_respostas', 'aceitar_tambem', 'aliases') || []).map(String);
      cards.push({
        id: String(pick(c, 'id') || `${area.id}-${slug(answer)}`).slice(0, 80),
        area: area.id,
        type: normType(pick(c, 'tipo', 'type') || 'coisa'),
        difficulty: normLevel(pick(c, 'dificuldade', 'difficulty') || 'medio'),
        answer, aliases, clues, extra,
      });
    });
    if (cards.length) decks.push({ area, cards });
  });
  return { decks, errors };
}

function readDir(dir, extra) {
  const areas = [];
  const cards = [];
  const files = [];
  let names = [];
  try { names = fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.json')).sort(); } catch (e) { return { areas, cards, files }; }
  for (const f of names) {
    try {
      const { decks } = parseDecks(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), { extra, fallbackName: path.basename(f, '.json') });
      let count = 0;
      for (const d of decks) {
        if (!areas.some(x => x.id === d.area.id)) areas.push(d.area);
        cards.push(...d.cards);
        count += d.cards.length;
      }
      files.push({ file: f, count, areas: decks.map(d => d.area.name) });
    } catch (e) { console.error('Cartas inválidas em', f, e.message); }
  }
  return { areas, cards, files };
}

function loadDeck(dataDir) {
  const base = readDir(path.join(__dirname, 'cartas'), false);
  const extraDir = path.join(dataDir, 'cartas-extras');
  try { fs.mkdirSync(extraDir, { recursive: true }); } catch (e) { /* nada */ }
  const ex = readDir(extraDir, true);
  const onlineDir = path.join(dataDir, 'cartas-online');
  const on = readDir(onlineDir, true);
  const areas = [...base.areas];
  for (const a of [...on.areas, ...ex.areas]) if (!areas.some(x => x.id === a.id)) areas.push(a);
  const seen = new Set();
  const cards = [...on.cards, ...ex.cards.reverse(), ...base.cards].filter(c => (seen.has(c.id) ? false : seen.add(c.id)));
  return { areas, cards, extraDir, extraFiles: ex.files, onlineDir, onlineCount: on.cards.length };
}

module.exports = { loadDeck, parseDecks, matches, simplify, TYPES, LEVELS };

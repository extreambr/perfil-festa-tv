// Carrega as cartas: as que vêm com o app (src/cartas/*.json) e as extras do organizador (<dados>/cartas-extras/*.json)
const fs = require('fs');
const path = require('path');

const TYPES = { pessoa: 'Pessoa', lugar: 'Lugar', coisa: 'Coisa', ano: 'Ano' };

// Sem String.normalize: o Node do Android (nodejs-mobile) não tem as tabelas Unicode completas
const ACCENTS = { á: 'a', à: 'a', â: 'a', ã: 'a', ä: 'a', é: 'e', è: 'e', ê: 'e', ë: 'e', í: 'i', ì: 'i', î: 'i', ï: 'i', ó: 'o', ò: 'o', ô: 'o', õ: 'o', ö: 'o', ú: 'u', ù: 'u', û: 'u', ü: 'u', ç: 'c', ñ: 'n' };
function simplify(s) {
  return String(s || '').toLowerCase().replace(/[áàâãäéèêëíìîïóòôõöúùûüçñ]/g, c => ACCENTS[c])
    .replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(o|a|os|as|um|uma|the|de|da|do)\b/g, ' ').replace(/\s+/g, ' ').trim();
}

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

function readDir(dir, extra) {
  const areas = [];
  const cards = [];
  let files = [];
  try { files = fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.json')).sort(); } catch (e) { return { areas, cards }; }
  for (const f of files) {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      const area = j.area && j.area.id ? j.area : { id: path.basename(f, '.json'), name: path.basename(f, '.json'), emoji: '⭐' };
      areas.push(area);
      for (const c of j.cards || []) {
        if (!c || !c.answer || !Array.isArray(c.clues) || c.clues.length < 5) continue;
        cards.push({ id: c.id || (area.id + '-' + simplify(c.answer).replace(/ /g, '-')), area: area.id, type: TYPES[c.type] ? c.type : 'coisa', answer: String(c.answer), aliases: c.aliases || [], clues: c.clues.slice(0, 20).map(String), extra: !!extra });
      }
    } catch (e) { console.error('Cartas inválidas em', f, e.message); }
  }
  return { areas, cards };
}

function loadDeck(dataDir) {
  const base = readDir(path.join(__dirname, 'cartas'), false);
  const extraDir = path.join(dataDir, 'cartas-extras');
  try { fs.mkdirSync(extraDir, { recursive: true }); } catch (e) { /* nada */ }
  const ex = readDir(extraDir, true);
  const areas = [...base.areas];
  for (const a of ex.areas) if (!areas.some(x => x.id === a.id)) areas.push(a);
  const seen = new Set();
  const cards = [...base.cards, ...ex.cards].filter(c => (seen.has(c.id) ? false : seen.add(c.id)));
  return { areas, cards, extraDir };
}

module.exports = { loadDeck, matches, simplify, TYPES };

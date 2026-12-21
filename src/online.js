// Cartas online: baixa os arquivos .json de uma pasta pública (Google Drive ou GitHub) ou de um link direto.
// Usa o módulo https (o Node do Android não tem fetch).
const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { parseDecks } = require('./cards');

const UA = 'Mozilla/5.0 (Linux; Android 9) PerfilFesta/1.0';

function get(url, { headers = {}, redirects = 6, limit = 6 * 1024 * 1024, timeout = 20000 } = {}) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch (e) { reject(new Error('Link inválido.')); return; }
    const mod = u.protocol === 'http:' ? http : https;
    const req = mod.get(u, { headers: { 'User-Agent': UA, Accept: '*/*', ...headers } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirects > 0) {
        res.resume();
        resolve(get(new URL(res.headers.location, u).toString(), { headers, redirects: redirects - 1, limit, timeout }));
        return;
      }
      const chunks = []; let size = 0;
      res.on('data', (c) => { size += c.length; if (size > limit) { req.destroy(new Error('Arquivo grande demais.')); return; } chunks.push(c); });
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8'), url: u.toString(), type: res.headers['content-type'] || '' }));
      res.on('error', reject);
    });
    req.setTimeout(timeout, () => req.destroy(new Error('A internet demorou demais para responder.')));
    req.on('error', (e) => reject(new Error(e.message && /ENOTFOUND|EAI_AGAIN|ENETUNREACH|ECONNREFUSED/.test(e.message) ? 'Sem conexão com a internet.' : e.message)));
  });
}

const decodeHtml = (s) => String(s).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const driveDownload = (id) => `https://drive.google.com/uc?export=download&id=${id}`;

/** Descobre a lista de arquivos de cartas a partir do link colado pelo anfitrião */
async function listSource(link) {
  const s = String(link || '').trim();
  if (!/^https?:\/\//i.test(s)) throw new Error('Cole um link completo, começando com https://');

  // Google Drive: pasta
  let m = s.match(/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders\/|embeddedfolderview\?id=|open\?id=)([\w-]{10,})/);
  if (m && (/folders|embeddedfolderview/.test(s))) {
    const r = await get(`https://drive.google.com/embeddedfolderview?id=${m[1]}`);
    if (r.status === 404) throw new Error('Pasta do Google Drive não encontrada. Confira o link.');
    if (r.status >= 400 || /accounts\.google\.com/.test(r.url)) throw new Error('A pasta não está pública. No Drive, compartilhe como "Qualquer pessoa com o link".');
    const files = [];
    const re = /id="entry-([\w-]+)"[\s\S]*?<a href="([^"]*)"[\s\S]*?class="flip-entry-title">([^<]*)</g;
    let e;
    while ((e = re.exec(r.body))) {
      const [, id, href, title] = e;
      if (/\/folders\//.test(href)) continue; // subpasta
      const name = decodeHtml(title).trim();
      if (/^~|\.(xlsx?|docx?|pdf|png|jpe?g|zip)$/i.test(name)) continue;
      const doc = href.match(/docs\.google\.com\/document\/d\/([\w-]+)/);
      files.push({ name, url: doc ? `https://docs.google.com/document/d/${doc[1]}/export?format=txt` : driveDownload(id) });
    }
    if (!files.length) {
      if (!/flip-entry|flip-entries/.test(r.body)) throw new Error('Não consegui ler a pasta do Google Drive. Confira se ela está compartilhada como "Qualquer pessoa com o link".');
      return []; // pasta vazia
    }
    return files;
  }
  // Google Drive: arquivo único
  m = s.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{10,})/);
  if (m) return [{ name: 'arquivo do Drive', url: driveDownload(m[1]) }];
  // Google Docs (documento com o JSON colado)
  m = s.match(/docs\.google\.com\/document\/d\/([\w-]+)/);
  if (m) return [{ name: 'documento do Google Docs', url: `https://docs.google.com/document/d/${m[1]}/export?format=txt` }];
  // GitHub: pasta
  m = s.match(/github\.com\/([\w.-]+)\/([\w.-]+)\/tree\/([^/]+)\/?(.*)$/);
  if (m) {
    const [, owner, repo, branch, dir] = m;
    const r = await get(`https://api.github.com/repos/${owner}/${repo}/contents/${dir.replace(/\/$/, '')}?ref=${encodeURIComponent(branch)}`, { headers: { Accept: 'application/vnd.github+json' } });
    if (r.status >= 400) throw new Error('Pasta do GitHub não encontrada (o repositório precisa ser público).');
    const list = JSON.parse(r.body);
    const files = (Array.isArray(list) ? list : []).filter(f => f.type === 'file' && /\.(json|txt)$/i.test(f.name)).map(f => ({ name: f.name, url: f.download_url }));
    if (!files.length) throw new Error('A pasta do GitHub não tem arquivos .json.');
    return files;
  }
  // GitHub: arquivo
  m = s.match(/github\.com\/([\w.-]+)\/([\w.-]+)\/blob\/([^/]+)\/(.+)$/);
  if (m) return [{ name: path.basename(m[4]), url: `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}/${m[4]}` }];
  // qualquer outro link direto para um .json
  return [{ name: path.basename(new URL(s).pathname) || 'cartas.json', url: s }];
}

/** Texto de um arquivo de cartas → JSON (aceita ```json em volta e lixo antes/depois) */
function toJson(text) {
  let raw = String(text || '').replace(/^\uFEFF/, '').trim();
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) raw = fence[1].trim();
  if (!/^[[{]/.test(raw)) {
    const a = raw.search(/[[{]/); const b = Math.max(raw.lastIndexOf('}'), raw.lastIndexOf(']'));
    if (a >= 0 && b > a) raw = raw.slice(a, b + 1);
  }
  // aspas "curvas" que o Google Docs coloca
  raw = raw.replace(/[\u201C\u201D]/g, '"');
  return JSON.parse(raw);
}

/**
 * Baixa todos os arquivos do link e guarda em `dir` (substitui o que havia).
 * Retorna { files: [{name, count, areas, error}], total }
 */
async function syncOnline(link, dir) {
  const list = await listSource(link);
  fs.mkdirSync(dir, { recursive: true });
  if (!list.length) {
    for (const old of fs.readdirSync(dir)) if (old.endsWith('.json')) fs.unlinkSync(path.join(dir, old));
    return { files: [], total: 0, empty: true };
  }
  const results = [];
  const keep = new Set();
  let total = 0;
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    const res = { name: f.name, count: 0, areas: [], error: null, skipped: 0 };
    try {
      const r = await get(f.url);
      if (r.status >= 400) throw new Error(r.status === 404 ? 'arquivo não encontrado' : `o servidor respondeu ${r.status}`);
      if (/^\s*</.test(r.body) && /html/i.test(r.type)) throw new Error('o arquivo não está público ou não é um .json');
      let json;
      try { json = toJson(r.body); } catch (e) { throw new Error('não é um JSON válido (' + e.message.slice(0, 80) + ')'); }
      const { decks, errors } = parseDecks(json, { extra: true, fallbackName: f.name.replace(/\.(json|txt)$/i, '') });
      if (!decks.length) throw new Error(errors[0] || 'nenhuma carta válida');
      const out = decks.map(d => ({ area: d.area, cards: d.cards.map(c => ({ id: c.id, type: c.type, difficulty: c.difficulty, answer: c.answer, aliases: c.aliases, clues: c.clues })) }));
      const file = `${String(i + 1).padStart(3, '0')}.json`;
      fs.writeFileSync(path.join(dir, file), JSON.stringify(out));
      keep.add(file);
      res.count = decks.reduce((n, d) => n + d.cards.length, 0);
      res.areas = decks.map(d => `${d.area.emoji} ${d.area.name}`);
      res.skipped = errors.length;
      total += res.count;
    } catch (e) { res.error = e.message; }
    results.push(res);
  }
  // só apaga a cópia antiga se pelo menos um arquivo veio certo (sem internet, mantém o que já tinha)
  if (keep.size) for (const old of fs.readdirSync(dir)) if (old.endsWith('.json') && !keep.has(old)) fs.unlinkSync(path.join(dir, old));
  return { files: results, total };
}

module.exports = { syncOnline, listSource, toJson, get };

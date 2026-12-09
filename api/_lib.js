// Almacenamiento: texto en data/inspeccion.json, fotos en fotos-actuales/.
// En Vercel escribe en GitHub (rama de datos). En local (sin GITHUB_TOKEN) escribe en disco.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const DATA_FILE = 'data/inspeccion.json';
const PHOTO_DIR = 'fotos-actuales';
const EMPTY = { items: {}, extra: [] };

// Modelo: items[id] = { v: { v1|v2|v3: { est, rate, lev, nota, fotos:[{n,f}] } }, t }
function normalize(data) {
  const out = { items: data.items || {}, extra: data.extra || [] };
  for (const [id, s] of Object.entries(out.items)) {
    if (s.v) continue;
    const v1 = {};
    if (s.est) v1.est = s.est;
    if (s.lev) v1.lev = s.lev;
    if (s.nota) v1.nota = s.nota;
    v1.fotos = s.foto ? [{ n: s.foto, f: s.fecha || '' }] : [];
    out.items[id] = { v: { v1 }, t: s.t };
  }
  return out;
}

const cfg = () => ({
  token: process.env.GITHUB_TOKEN,
  repo: process.env.GITHUB_REPO, // "usuario/repositorio"
  branch: process.env.GITHUB_BRANCH || 'datos',
});
const useGithub = () => {
  if (cfg().token) {
    if (!cfg().repo) throw new Error('Falta la variable GITHUB_REPO');
    return true;
  }
  if (process.env.VERCEL) throw new Error('Falta la variable GITHUB_TOKEN en Vercel');
  return false;
};

async function gh(method, url, body) {
  const { token } = cfg();
  const res = await fetch('https://api.github.com' + url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'inspeccion-app',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res;
}

// Crea la rama de datos a partir de la rama por defecto si aún no existe.
async function ensureBranch() {
  const { repo, branch } = cfg();
  const r = await gh('GET', `/repos/${repo}/git/ref/heads/${branch}`);
  if (r.ok) return;
  if (r.status !== 404) throw new Error('GitHub ref ' + r.status);
  const info = await (await gh('GET', `/repos/${repo}`)).json();
  const base = await (await gh('GET', `/repos/${repo}/git/ref/heads/${info.default_branch}`)).json();
  const c = await gh('POST', `/repos/${repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: base.object.sha });
  if (!c.ok && c.status !== 422) throw new Error('No se pudo crear la rama ' + branch);
}

async function readGithub() {
  const { repo, branch } = cfg();
  const r = await gh('GET', `/repos/${repo}/contents/${DATA_FILE}?ref=${branch}`);
  if (r.status === 404) {
    await ensureBranch();
    const r2 = await gh('GET', `/repos/${repo}/contents/${DATA_FILE}?ref=${branch}`);
    if (r2.status === 404) return { data: structuredClone(EMPTY), sha: null };
    return parseContent(r2);
  }
  return parseContent(r);
}
async function parseContent(r) {
  if (!r.ok) throw new Error('GitHub lectura ' + r.status);
  const j = await r.json();
  const data = JSON.parse(Buffer.from(j.content, 'base64').toString('utf8'));
  return { data: normalize(data), sha: j.sha };
}

async function readData() {
  if (useGithub()) return (await readGithub()).data;
  try {
    return normalize(JSON.parse(await fs.readFile(path.join(process.cwd(), DATA_FILE), 'utf8')));
  } catch {
    return structuredClone(EMPTY);
  }
}

let localLock = Promise.resolve();
// Lee-modifica-escribe con reintentos si hay conflicto de versiones en GitHub.
async function updateData(mutate, message) {
  if (!useGithub()) {
    // En local se serializan las escrituras para no perder cambios simultáneos
    const run = localLock.then(async () => {
      const file = path.join(process.cwd(), DATA_FILE);
      const data = await readData();
      mutate(data);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, JSON.stringify(data, null, 2) + '\n');
      return data;
    });
    localLock = run.catch(() => {});
    return run;
  }
  const { repo, branch } = cfg();
  for (let i = 0; i < 5; i++) {
    const { data, sha } = await readGithub();
    mutate(data);
    const r = await gh('PUT', `/repos/${repo}/contents/${DATA_FILE}`, {
      message,
      branch,
      content: Buffer.from(JSON.stringify(data, null, 2) + '\n').toString('base64'),
      ...(sha ? { sha } : {}),
    });
    if (r.ok) return data;
    if (r.status !== 409 && r.status !== 422) throw new Error('GitHub escritura ' + r.status);
    await new Promise((s) => setTimeout(s, 150 * (i + 1)));
  }
  throw new Error('Conflicto de guardado, reintenta');
}

async function savePhoto(name, buffer, message) {
  if (!useGithub()) {
    const dir = path.join(process.cwd(), PHOTO_DIR);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, name), buffer);
    return;
  }
  const { repo, branch } = cfg();
  await ensureBranch();
  const r = await gh('PUT', `/repos/${repo}/contents/${PHOTO_DIR}/${name}`, {
    message,
    branch,
    content: buffer.toString('base64'),
  });
  if (!r.ok) throw new Error('GitHub foto ' + r.status);
}

async function deletePhoto(name) {
  if (!useGithub()) {
    await fs.unlink(path.join(process.cwd(), PHOTO_DIR, name)).catch(() => {});
    return;
  }
  const { repo, branch } = cfg();
  const r = await gh('GET', `/repos/${repo}/contents/${PHOTO_DIR}/${name}?ref=${branch}`);
  if (!r.ok) return;
  const j = await r.json();
  await gh('DELETE', `/repos/${repo}/contents/${PHOTO_DIR}/${name}`, { message: `Inspección: retira foto ${name}`, branch, sha: j.sha });
}

async function readPhoto(name) {
  if (!useGithub()) {
    return fs.readFile(path.join(process.cwd(), PHOTO_DIR, name));
  }
  const { repo, branch } = cfg();
  const r = await gh('GET', `/repos/${repo}/contents/${PHOTO_DIR}/${name}?ref=${branch}`);
  if (!r.ok) return null;
  const j = await r.json();
  if (j.content) return Buffer.from(j.content, 'base64');
  // archivos >1 MB: usar la API de blobs
  const b = await (await gh('GET', `/repos/${repo}/git/blobs/${j.sha}`)).json();
  return Buffer.from(b.content, 'base64');
}

// Contraseña compartida (APP_PASSWORD). Sin ella configurada, solo se permite en local.
function authorized(req) {
  const pw = process.env.APP_PASSWORD;
  if (!pw) return !process.env.VERCEL;
  // Las <img> no pueden mandar cabeceras: para fotos se acepta también ?k=
  const k = new URL(req.url, 'http://x').searchParams.get('k');
  const given = String(req.headers['x-app-password'] || k || '');
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(pw).digest();
  return crypto.timingSafeEqual(a, b);
}

const send = (res, code, body) => {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
};

async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

module.exports = { readData, updateData, savePhoto, readPhoto, deletePhoto, authorized, send, readJson, useGithub };

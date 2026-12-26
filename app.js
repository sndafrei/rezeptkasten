// Rezeptkasten: Speicher auf dem Gerät, Abgleich mit GitHub oder OneDrive, Auslesen von Bildern.
// Die Oberfläche in index.html spricht nur mit self.claude.use(...) und self.App.
'use strict';
{
const GRAPH = 'https://graph.microsoft.com/v1.0';
const LOGIN = 'https://login.microsoftonline.com/common/oauth2/v2.0/';
const SCOPE = 'https://graph.microsoft.com/Files.ReadWrite.All offline_access';
const MODEL = 'claude-sonnet-5-6';
const ORDNER = 'Rezeptkasten';
const REPO = (location.host.endsWith('.github.io') ? location.host.split('.')[0] + '/' : '') + 'rezepte-daten';
const home = location.origin + location.pathname.replace(/index\.html$/, '');
const later = ms => new Promise(r => setTimeout(r, ms));

// ---------- Einstellungen auf diesem Gerät ----------
const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem('rk.' + k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem('rk.' + k) : localStorage.setItem('rk.' + k, JSON.stringify(v)); } catch {} },
};
let cfg = { art: 'github', gh: '', repo: REPO, client: '', link: '', key: '', ...ls.get('cfg') };
const linked = () => cfg.art === 'github' ? !!(cfg.gh && cfg.repo) : !!(cfg.client && (tok || returning));
const ORT = () => cfg.art === 'github' ? 'GitHub' : 'OneDrive';
const saveCfg = c => { cfg = { ...cfg, ...c }; ls.set('cfg', cfg); };

// ---------- Datenbank im Browser ----------
const opened = new Promise((ok, no) => {
  const q = indexedDB.open('rezeptkasten', 1);
  q.onupgradeneeded = () => { for (const s of ['rezepte', 'bilder', 'post']) q.result.createObjectStore(s, { keyPath: 'id' }); };
  q.onsuccess = () => ok(q.result);
  q.onerror = () => no(q.error);
});
async function idb(store, mode, fn) {
  const d = await opened;
  return new Promise((ok, no) => {
    const t = d.transaction(store, mode), r = fn(t.objectStore(store));
    t.oncomplete = () => ok(r?.result);
    t.onerror = t.onabort = () => no({ code: 'quota_exceeded', text: 'Der Speicher auf diesem Gerät ist voll.' });
  });
}
const put = (s, v) => idb(s, 'readwrite', o => o.put(v));
const get = (s, id) => idb(s, 'readonly', o => o.get(id));
const all = s => idb(s, 'readonly', o => o.getAll());
const del = (s, id) => idb(s, 'readwrite', o => o.delete(id));

// ---------- Anmeldung bei Microsoft (Authorization Code mit PKCE) ----------
const b64 = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = s => b64(new TextEncoder().encode(s));
const dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
const rnd = n => b64(crypto.getRandomValues(new Uint8Array(n)));
let tok = ls.get('tok');

async function login(choose) {
  const verifier = rnd(48), state = rnd(16);
  ls.set('auth', { verifier, state, hash: location.hash });
  const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  location.assign(LOGIN + 'authorize?' + new URLSearchParams({
    client_id: cfg.client, response_type: 'code', response_mode: 'fragment', redirect_uri: home,
    scope: SCOPE, state, code_challenge: challenge, code_challenge_method: 'S256', ...(choose ? { prompt: 'select_account' } : {}),
  }));
}
async function token(body) {
  const r = await fetch(LOGIN + 'token', { method: 'POST', body: new URLSearchParams({ client_id: cfg.client, scope: SCOPE, ...body }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw { login: r.status < 500, text: String(j.error_description || 'Microsoft antwortet nicht.').split(/\r?\n/)[0].slice(0, 300) };
  tok = { a: j.access_token, r: j.refresh_token || tok?.r, exp: Date.now() + j.expires_in * 1000 };
  ls.set('tok', tok);
}
let refreshing;
async function access() {
  if (!tok) throw { login: true };
  if (Date.now() > tok.exp - 90000) await (refreshing ??= token({ grant_type: 'refresh_token', refresh_token: tok.r }).finally(() => { refreshing = null; }));
  return tok.a;
}
// Rückkehr von der Microsoft-Anmeldung
let returning = null;
if (/^#(code|error)=|^#.*[&#](code|error)=/.test(location.hash)) {
  const p = new URLSearchParams(location.hash.slice(1)), a = ls.get('auth');
  ls.set('auth', null);
  history.replaceState(null, '', home + (a?.hash && !a.hash.startsWith('#einrichten') ? a.hash : '#alle'));
  if (a && p.get('state') === a.state) returning = p.get('code')
    ? token({ grant_type: 'authorization_code', code: p.get('code'), redirect_uri: home, code_verifier: a.verifier }).catch(e => { state('fehler', e.text); })
    : Promise.resolve().then(() => state('fehler', String(p.get('error_description') || 'Die Anmeldung wurde abgebrochen.').slice(0, 300)));
}

// ---------- OneDrive ----------
async function graph(path, opt = {}, tries = 0) {
  const r = await fetch(path.startsWith('https://') ? path : GRAPH + path, { ...opt, headers: { ...opt.headers, Authorization: 'Bearer ' + await access() } });
  if ((r.status === 429 || r.status >= 500) && tries < 3) {
    await later((+r.headers.get('Retry-After') || 2 ** tries) * 1000);
    return graph(path, opt, tries + 1);
  }
  if (r.status === 401) { if (!tries) { tok.exp = 0; return graph(path, opt, 1); } throw { login: true }; }
  if (r.status === 204) return null;
  const j = await r.json().catch(() => null);
  if (!r.ok) throw { status: r.status, text: j?.error?.message || 'OneDrive meldet Fehler ' + r.status + '.' };
  return j;
}
const json = b => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
async function sub(drive, parent, name) {
  const at = `/drives/${drive}/items/${parent}`;
  try { return (await graph(`${at}:/${name}`)).id; } catch (e) { if (e.status !== 404) throw e; }
  try { return (await graph(at + '/children', json({ name, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }))).id; }
  catch (e) { if (e.status !== 409) throw e; return (await graph(`${at}:/${name}`)).id; }
}
async function folder() {
  let f = ls.get('ordner');
  if (f && f.fuer === cfg.link) return f;
  let item;
  if (cfg.link) {
    try { item = await graph('/shares/u!' + enc(cfg.link) + '/driveItem', { headers: { Prefer: 'redeemSharingLink' } }); }
    catch (e) { if (e.login) throw e; throw { text: 'Der Freigabelink lässt sich mit diesem Microsoft-Konto nicht öffnen. Prüfe, ob der Ordner für dieses Konto mit Bearbeitungsrecht freigegeben ist.' }; }
    if (!item.folder) throw { text: 'Der Freigabelink zeigt auf eine Datei. Gib den Link zu einem Ordner an.' };
  } else {
    try { item = await graph('/me/drive/root:/' + ORDNER); }
    catch (e) { if (e.status !== 404) throw e; item = await graph('/me/drive/root/children', json({ name: ORDNER, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' })); }
  }
  const drive = item.parentReference?.driveId || item.id.split('!')[0];
  f = { fuer: cfg.link, drive, name: item.name, url: item.webUrl, rezepte: await sub(drive, item.id, 'rezepte'), bilder: await sub(drive, item.id, 'bilder') };
  ls.set('ordner', f);
  return f;
}
const url = i => i['@microsoft.graph.downloadUrl'] || i['@content.downloadUrl'];
const check = (d, name) => { if (!d || typeof d !== 'object' || typeof d.titel !== 'string') throw { text: `Die Datei ${name} ist kein Rezept.` }; return d; };
const TYP = { rezepte: 'application/json', bilder: 'image/jpeg' };

// Jeder Speicher kann drei Dinge: Rezepte auflisten, Änderungen schreiben, ein Bild holen
const onedrive = {
  async list() {
    const f = await folder(), m = new Map();
    for (let u = `/drives/${f.drive}/items/${f.rezepte}/children?$top=200`; u;) {
      const p = await graph(u);
      for (const i of p.value) { const n = i.name.match(/^([\w-]{3,60})\.json$/); if (n) m.set(n[1], { tag: i.cTag, load: async () => check(await (await fetch(url(i))).json(), i.name) }); }
      u = p['@odata.nextLink'];
    }
    return m;
  },
  async write(ops) {
    const f = await folder(), tags = new Map();
    // Bilder zuerst, damit kein Rezept auf ein fehlendes Bild zeigt
    for (const dir of ['bilder', 'rezepte']) await pool(ops.filter(o => o.dir === dir), async o => {
      const at = `/drives/${f.drive}/items/${f[dir]}:/${o.name}`;
      if (o.body == null) { try { await graph(at, { method: 'DELETE' }); } catch (e) { if (e.status !== 404) throw e; } }
      else tags.set(o.name, (await graph(at + ':/content', { method: 'PUT', headers: { 'Content-Type': TYP[dir] }, body: o.body })).cTag);
    });
    return tags;
  },
  async image(name) {
    const f = await folder(), r = await fetch(url(await graph(`/drives/${f.drive}/items/${f.bilder}:/${name}`)));
    if (!r.ok) throw 0;
    return r.blob();
  },
};

// ---------- GitHub ----------
async function hub(path, body, method = body ? 'POST' : 'GET', raw = false, tries = 0) {
  const r = await fetch('https://api.github.com/repos/' + cfg.repo + path, { method, cache: 'no-store', headers: { Authorization: 'Bearer ' + cfg.gh, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (r.status >= 500 && tries < 3) { await later(1000 * 2 ** tries); return hub(path, body, method, raw, tries + 1); }
  if (r.ok) return raw ? r : r.json();
  const t = String((await r.json().catch(() => ({}))).message || '');
  if (r.status === 401) throw { text: 'Der Zugangsschlüssel ist ungültig oder abgelaufen. Trage in den Einstellungen einen neuen ein.' };
  if (r.status === 429 || /rate limit/i.test(t)) throw { text: 'GitHub bremst gerade. In ein paar Minuten geht es von selbst weiter.' };
  if (r.status === 403) throw { text: 'Der Zugangsschlüssel darf hier nicht schreiben. Er braucht für dieses Repository „Contents: Read and write“.' };
  throw { status: r.status, text: 'GitHub meldet: ' + (t || r.status) };
}
let branch = '', seen = null;
const github = {
  async head() {
    if (!branch) {
      try { branch = (await hub('')).default_branch || 'main'; }
      catch (e) { throw e.status === 404 ? { text: `Das Repository „${cfg.repo}“ wurde nicht gefunden. Prüfe den Namen und ob der Schlüssel dafür freigegeben ist.` } : e; }
    }
    try { return (await hub('/git/ref/heads/' + branch)).object.sha; }
    catch (e) {
      if (e.status !== 409 && e.status !== 404) throw e;
      // Noch leer: eine erste Datei anlegen
      await hub('/contents/README.md', { message: 'Rezeptkasten eingerichtet', content: btoa('# Rezepte\n\nHier speichert die App Rezeptkasten. Bitte nichts von Hand umbenennen.\n') }, 'PUT');
      return (await hub('/git/ref/heads/' + branch)).object.sha;
    }
  },
  async list() {
    const sha = await this.head();
    if (seen?.sha === sha) return seen.map;
    const tree = (await hub('/git/commits/' + sha)).tree.sha, t = await hub(`/git/trees/${tree}?recursive=1`), map = new Map();
    for (const i of t.tree) { const n = i.type === 'blob' && i.path.match(/^rezepte\/([\w-]{3,60})\.json$/); if (n) map.set(n[1], { tag: i.sha, load: async () => check(await (await hub('/git/blobs/' + i.sha, null, 'GET', true)).json(), i.path) }); }
    seen = { sha, tree, map };
    return map;
  },
  // Alle Änderungen eines Abgleichs landen in einem Commit
  async write(ops) {
    const { sha, tree } = seen, tags = new Map(), entries = [];
    const have = new Set((await hub(`/git/trees/${tree}?recursive=1`)).tree.map(i => i.path));
    await pool(ops, async o => {
      const path = o.dir + '/' + o.name, e = { path, mode: '100644', type: 'blob', sha: null };
      if (o.body != null) { e.sha = (await hub('/git/blobs', o.dir === 'bilder' ? { content: await toB64(o.body), encoding: 'base64' } : { content: o.body, encoding: 'utf-8' })).sha; tags.set(o.name, e.sha); }
      else if (!have.has(path)) return;
      entries.push(e);
    });
    if (!entries.length) return tags;
    const neu = await hub('/git/trees', { base_tree: tree, tree: entries }), n = ops.filter(o => o.dir === 'rezepte').length, b = ops.length - n;
    const c = await hub('/git/commits', { message: [n && `${n} ${n === 1 ? 'Rezept' : 'Rezepte'}`, b && `${b} ${b === 1 ? 'Bild' : 'Bilder'}`].filter(Boolean).join(', ') + ' geändert', tree: neu.sha, parents: [sha] });
    seen = null;
    try { await hub('/git/refs/heads/' + branch, { sha: c.sha, force: false }, 'PATCH'); }
    catch (e) { throw e.status === 422 || e.status === 409 ? { again: true } : e; } // Die andere Person war schneller: neu abgleichen
    return tags;
  },
  async image(name) { return (await hub(`/contents/bilder/${name}?ref=${branch || 'HEAD'}`, null, 'GET', true)).blob(); },
};
const store = () => cfg.art === 'github' ? github : onedrive;

// ---------- Rezepte ----------
const recs = new Map(), subs = new Set(), snaps = new Map();
const ready = all('rezepte').then(a => a.forEach(x => recs.set(x.id, x)));
function snap(x) {
  let s = snaps.get(x.id);
  if (!s || s.d !== x.d) snaps.set(x.id, s = { d: x.d, id: x.id, exists: true, data: () => x.d, metadata: { fromCache: false } });
  return s;
}
function fire() { const docs = [...recs.values()].filter(x => !x.del).map(snap); subs.forEach(f => f({ docs, empty: !docs.length, size: docs.length, metadata: { fromCache: false } })); }
async function keep(x) { await put('rezepte', x); recs.set(x.id, x); }
const db = {
  collection: () => ({ onSnapshot(f) { subs.add(f); ready.then(fire); return () => subs.delete(f); } }),
  doc(path) {
    const id = path.split('/')[1];
    return {
      async set(d) { await ready; await keep({ id, d: { ...d }, tag: recs.get(id)?.tag, dirty: rnd(6) }); fire(); soon(); },
      async update(d) { await ready; const x = recs.get(id); if (!x || x.del) throw { text: 'Dieses Rezept gibt es nicht mehr.' }; await keep({ ...x, d: { ...x.d, ...d, geaendert: Date.now() }, dirty: rnd(6) }); fire(); soon(); },
      async delete() { await ready; const x = recs.get(id); if (!x) return; if (x.tag) await keep({ ...x, del: true }); else { recs.delete(id); await del('rezepte', id); } fire(); soon(); },
    };
  },
};

// ---------- Bilder ----------
const urls = new Map();
const queue = (id, was) => ls.set('bilder', { ...ls.get('bilder'), [id]: was });
const assets = {
  async upload(blob) { const id = 'b' + Date.now().toString(36) + rnd(4).replace(/[^\w]/g, '0'); await put('bilder', { id, blob }); queue(id, 'neu'); soon(); return { id }; },
  async delete(id) { await del('bilder', id); queue(id, 'weg'); urls.delete(id); soon(); return { deleted: true }; },
};
async function picture(id) {
  if (!/^[\w-]{3,60}$/.test(id)) return '';
  if (!urls.has(id)) urls.set(id, (async () => {
    let x = await get('bilder', id);
    if (!x?.blob) {
      if (!linked()) throw 0;
      x = { id, blob: new Blob([await (await store().image(id + '.jpg')).arrayBuffer()], { type: 'image/jpeg' }) };
      await put('bilder', x).catch(() => {});
    }
    return URL.createObjectURL(x.blob);
  })());
  try { return await urls.get(id); } catch { urls.delete(id); return ''; }
}
const see = new IntersectionObserver(es => es.forEach(async e => {
  if (!e.isIntersecting) return;
  see.unobserve(e.target);
  const id = e.target.dataset.b, u = await picture(id);
  if (u && e.target.dataset.b === id) e.target.src = u;
}), { rootMargin: '300px' });
const scan = n => { if (n.nodeType !== 1) return; if (n.matches('img[data-b]')) see.observe(n); n.querySelectorAll('img[data-b]').forEach(m => see.observe(m)); };
new MutationObserver(ms => ms.forEach(m => m.type === 'attributes' ? (m.target.removeAttribute('src'), see.unobserve(m.target), see.observe(m.target)) : m.addedNodes.forEach(scan)))
  .observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-b'] });

// ---------- Abgleich ----------
let running = false, again = false, timer, last = 0;
function soon(ms = 400) { clearTimeout(timer); timer = setTimeout(sync, ms); }
async function pool(list, fn) { const q = [...list]; await Promise.all(Array.from({ length: 5 }, async () => { while (q.length) await fn(q.shift()); })); }
async function sync() {
  if (running) { again = true; return; }
  if (!linked()) return state('aus');
  if (!navigator.onLine) return state('offline');
  running = true; let changed = false, note = '';
  try {
    await returning; if (!linked()) return; await ready;
    if (!last) state('laeuft');
    const s = store(), rem = new Map(await s.list()), ops = [], after = [];
    for (const [id, was] of Object.entries(ls.get('bilder') || {})) {
      const x = was === 'neu' ? await get('bilder', id) : null;
      if (was === 'weg' || x?.blob) ops.push({ dir: 'bilder', name: id + '.jpg', body: x?.blob ?? null });
      after.push(() => { const q = ls.get('bilder') || {}; if (q[id] === was) { delete q[id]; ls.set('bilder', q); } });
    }
    // Schutz: Fehlt im Speicher plötzlich sehr viel, wird hier nichts gelöscht
    const known = [...recs.values()].filter(x => x.tag && !x.dirty && !x.del), gone = known.filter(x => !rem.has(x.id));
    const alarm = gone.length > Math.max(3, known.length / 2);
    if (alarm) note = `Bei ${ORT()} fehlen ${gone.length} Rezepte. Hier wurde zur Sicherheit nichts gelöscht.`;
    await pool([...recs.values()], async x => {
      const r = rem.get(x.id), name = x.id + '.json'; rem.delete(x.id);
      if (x.del) { if (r) ops.push({ dir: 'rezepte', name, body: null }); after.push(async () => { if (recs.get(x.id)?.del) { recs.delete(x.id); await del('rezepte', x.id); } }); return; }
      if (x.dirty) {
        if (r && r.tag !== x.tag) { const d = await r.load(); if ((d.geaendert || 0) > (x.d.geaendert || 0)) { await keep({ id: x.id, d, tag: r.tag }); changed = true; return; } }
        ops.push({ dir: 'rezepte', name, body: JSON.stringify(x.d, null, 1) });
        after.push(async tags => { const now = recs.get(x.id); if (now) await keep({ ...now, tag: tags.get(name), dirty: now.dirty === x.dirty ? undefined : now.dirty }); else await keep({ ...x, tag: tags.get(name), dirty: undefined, del: true }).then(() => { again = true; }); });
      } else if (!r) { if (!alarm && x.tag) { recs.delete(x.id); await del('rezepte', x.id); changed = true; } }
      else if (r.tag !== x.tag) { const d = await r.load(); if (recs.get(x.id) === x) { await keep({ id: x.id, d, tag: r.tag }); changed = true; } }
    });
    await pool([...rem], async ([id, r]) => { try { await keep({ id, d: await r.load(), tag: r.tag }); changed = true; } catch (e) { note = e.text || note; } });
    if (ops.length) { const tags = await s.write(ops); for (const f of after) await f(tags); } else for (const f of after) await f(new Map());
    last = Date.now(); state(note ? 'hinweis' : 'ok', note);
  } catch (e) {
    if (e?.again) again = true;
    else if (e?.login) { state('anmelden', e.text); if (performance.now() < 15000 && !document.querySelector('dialog[open]') && !location.hash.startsWith('#geteilt') && Date.now() - (ls.get('auto') || 0) > 6e5) { ls.set('auto', Date.now()); login(); } }
    else state(e instanceof TypeError ? 'offline' : 'fehler', e?.text);
  } finally {
    returning = null; running = false; if (changed) fire();
    if (again) { again = false; soon(); }
  }
}
addEventListener('online', () => soon());
addEventListener('offline', () => state('offline'));
document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(50); });
setInterval(() => { if (!document.hidden && linked()) sync(); }, 45000);

// ---------- Auslesen ----------
// Mit Claude-Schlüssel: direkte Anfrage an die Claude-API. Ohne: Texterkennung auf dem Gerät.
const toB64 = blob => new Promise((ok, no) => { const r = new FileReader; r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
async function ask(prompt, o) {
  const content = [];
  for (const i of o.images || []) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await toB64(i) } });
  content.push({ type: 'text', text: prompt });
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: o.signal, headers: { 'content-type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify({ model: MODEL, max_tokens: 16000, messages: [{ role: 'user', content }] }) });
  } catch (e) { throw o.signal?.aborted ? { code: 'cancelled' } : { text: 'Keine Verbindung zu Claude. Prüfe das Internet und versuch es noch einmal.' }; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw { text: r.status === 401 ? 'Der Claude-Schlüssel stimmt nicht. Prüfe ihn in den Einstellungen.' : r.status === 429 || r.status === 529 ? 'Claude ist gerade ausgelastet. Warte eine Minute und versuch es noch einmal.' : 'Claude meldet: ' + String(j.error?.message || r.status).slice(0, 300) };
  const t = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join(''), a = t.search(/[[{]/), z = Math.max(t.lastIndexOf(']'), t.lastIndexOf('}'));
  try { return JSON.parse(t.slice(a, z + 1)); } catch { throw { code: 'invalid_json' }; }
}
let ocrWorker;
async function ocr(images, signal) {
  const base = home + 'ocr/';
  if (!self.Tesseract) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = base + 'tesseract.min.js'; s.onload = ok; s.onerror = () => no({ text: 'Die Texterkennung konnte nicht geladen werden. Prüfe das Internet.' }); document.head.append(s); });
  ocrWorker ??= Tesseract.createWorker('deu', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base, workerBlobURL: false });
  const w = await ocrWorker.catch(() => { ocrWorker = null; throw { text: 'Die Texterkennung ist auf diesem Gerät nicht gestartet.' }; });
  const pages = [];
  for (const i of images) {
    if (signal?.aborted) throw { code: 'cancelled' };
    const { c, foto } = await sharp(i), d = (await w.recognize(c, {}, { text: true, blocks: true })).data, L = [];
    for (const b of d.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) {
      // Bei Fotos liegt rechts die Leiste mit Herz und Zahlen
      const t = l.words.filter(x => !foto || x.bbox.x0 < c.width * .84).map(x => x.text).join(' ').trim();
      if (l.confidence >= (foto ? 77 : 70) && (t.match(/\p{L}/gu) || []).length >= (foto ? 4 : 3) && !MUELL.test(t)) L.push(t);
    }
    const k = L.findIndex(x => x.startsWith('#'));
    pages.push({ foto, titel: foto && k > 0 ? L[k - 1].replace(/[^\p{L}\d)!?]+$/u, '') : '', lines: foto && k > 0 ? L.slice(0, k - 1) : L.filter(x => !x.startsWith('#')) });
  }
  return pages;
}
const MUELL = /finde ähnliche inhalte|kommentar hinzuf|tiktok hat dieses|entdeckt|bildschirmfoto|\bFoto\b\W*\d*|^\W*suchen\W*$|^\W*(antworten|folgen|teilen|gefällt mir|mehr anzeigen|weniger)\W*$/i;
// Weiße Schrift auf Fotos freistellen, dunkle Schrift auf Hell bleibt wie sie ist
async function sharp(blob) {
  const b = await createImageBitmap(blob), k = Math.min(2.4, Math.max(1, 1400 / b.width)), c = document.createElement('canvas');
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height); b.close();
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data; let hell = 0;
  for (let i = 0; i < p.length; i += 4) if (Math.min(p[i], p[i + 1], p[i + 2]) > 205) hell++;
  const foto = hell < p.length / 4 * .45;
  if (foto) { for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = Math.min(p[i], p[i + 1], p[i + 2]) > 205 ? 0 : 255; g.putImageData(d, 0, 0); }
  return { c, foto };
}
// Bilderstrecke ohne Überschriften: jedes Bild ist ein Schritt
function strecke(pages) {
  const s = pages.filter(p => p.lines.length).map(p => p.lines.join(' ')), t = pages.map(p => p.titel).filter(Boolean).sort((a, b) => b.length - a.length)[0];
  return s.join('').length < 25 ? null : { titel: t || 'Neues Rezept', zutaten: [], schritte: s, tags: [], bilder: [], notiz: 'Vom Gerät gelesen, Zutaten bitte ergänzen.' };
}
const sample = async () => ({ text: '' });
sample.limits = async () => ({ images: { maxCount: cfg.key ? 10 : 99 } });
sample.json = async (prompt, o) => {
  if (cfg.key) return ask(prompt, o);
  const pages = o.images?.length ? await ocr(o.images, o.signal) : [], text = [o.text, ...pages.map(p => p.lines.join('\n'))].filter(Boolean).join('\n');
  const r = pages.some(p => p.foto) && !/zutaten|zubereitung/i.test(text) ? strecke(pages) : parse(text);
  if (o.signal?.aborted) throw { code: 'cancelled' };
  return r && [...(r.zutaten || []), ...(r.schritte || [])].join('').length >= 15 ? [r] : [];
};

// ---------- Vom Android-Menü „Teilen“ ----------
async function shared() {
  if (!location.hash.startsWith('#geteilt')) return null;
  history.replaceState(null, '', home + '#alle');
  // Kurz nacheinander Geteiltes gehört zusammen, zum Beispiel erst der Link, dann der Screenshot
  const x = await get('post', 'neu'), alt = await get('post', 'entwurf'); await del('post', 'neu');
  if (!x) return null;
  const e = alt && Date.now() - alt.zeit < 15 * 6e4 ? alt : { text: '', files: [] };
  const n = { id: 'entwurf', zeit: Date.now(), text: [e.text, x.text].filter((t, i, a) => t && a.indexOf(t) === i).join('\n'), files: [...e.files, ...(x.files || [])] };
  await put('post', n); return n;
}
// Unterwegs zu Claude: Bilder aufheben, bis die Antwort zurückkommt
const pend = {
  list: async () => (await all('post')).filter(x => x.id.startsWith('claude-')).sort((a, b) => b.zeit - a.zeit),
  async save(x) { for (const o of (await this.list()).slice(4)) await del('post', o.id); return put('post', { ...x, id: 'claude-' + x.nr, zeit: Date.now() }); },
  get: async nr => (await get('post', 'claude-' + nr)) || null,
  async drop(nr) { for (const o of await this.list()) if (!nr || o.nr === nr) await del('post', o.id); },
  async last() { return (await this.list()).find(x => Date.now() - x.zeit < 24 * 36e5) || null; },
};
function answer(t) {
  t = String(t || ''); const a = t.search(/\[\s*\{|\{\s*"/), z = Math.max(t.lastIndexOf(']'), t.lastIndexOf('}'));
  if (a < 0 || z < a) return null;
  try { const j = JSON.parse(t.slice(a, z + 1)), l = (Array.isArray(j) ? j : [j]).filter(x => x && typeof x.titel === 'string' && x.titel.trim() && (Array.isArray(x.zutaten) || Array.isArray(x.schritte))); return l.length ? l : null; } catch { return null; }
}
const draftDone = () => del('post', 'entwurf').catch(() => {});

// ---------- Status und Einstellungen ----------
const $ = i => document.getElementById(i);
let st = ['aus', ''];
function state(s, t = '') {
  st = [s, t]; if (!$('sync')) return;
  const zeit = last ? new Date(last).toLocaleTimeString('de', { hour: '2-digit', minute: '2-digit' }) : '';
  const [line, banner, btn] = {
    aus: ['Nur auf diesem Gerät gespeichert', 'Die Rezepte liegen bisher nur auf diesem Gerät.', 'Gemeinsam speichern'],
    laeuft: [`Wird mit ${ORT()} abgeglichen …`],
    ok: [`Bei ${ORT()} gespeichert, zuletzt um ${zeit}`],
    hinweis: [`Bei ${ORT()} gespeichert, zuletzt um ${zeit}`, t],
    offline: ['Offline. Änderungen werden später abgeglichen.'],
    anmelden: ['Nicht mit OneDrive verbunden', 'Die Microsoft-Anmeldung ist abgelaufen. Änderungen bleiben auf dem Gerät und werden danach abgeglichen.', 'Neu anmelden'],
    fehler: ['Abgleich fehlgeschlagen', t || 'Der Abgleich hat nicht geklappt.', 'Einstellungen'],
  }[s];
  $('sync').textContent = line; $('conn').hidden = !banner; $('connT').textContent = banner || ''; $('connB').hidden = !btn; $('connB').textContent = btn || '';
  $('setS').textContent = line + (t ? '. ' + t : '');
}
function hints() {
  $('addHint').textContent = 'Am PC auch hineinziehen oder mit Strg + V einfügen. ' + (cfg.key ? 'Bis zu 20 Bilder auf einmal.' : 'Bis zu 10 Bilder auf einmal.');
  $('bRead').textContent = cfg.key ? 'Auslesen und speichern' : 'Auf dem Gerät lesen'; $('bRead').classList.toggle('main', !!cfg.key);
}
const show = () => { const g = $('sA').value === 'github'; $('gGH').hidden = !g; $('gOD').hidden = g; };
const act = {
  set() { $('sA').value = cfg.art; $('sG').value = cfg.gh; $('sP').value = cfg.repo; $('sC').value = cfg.client; $('sO').value = cfg.link; $('sK').value = cfg.key; $('setE').textContent = ''; $('sR').textContent = home; $('sOut').hidden = $('sInv').hidden = !linked(); show(); $('set').showModal(); },
  conn() { st[0] === 'anmelden' ? login() : act.set(); },
  async setSave() {
    const v = i => $(i).value.trim(), err = t => { $('setE').textContent = t; }, art = v('sA'), key = v('sK');
    const moved = art !== cfg.art || (art === 'github' ? v('sP') !== cfg.repo : v('sO') !== cfg.link);
    if (art === 'github') {
      const gh = v('sG'), repo = v('sP').replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/*$/, '');
      if (gh && !/^(github_pat_|ghp_)\w{20,}$/.test(gh)) return err('Der Zugangsschlüssel beginnt mit github_pat_. Kopiere ihn vollständig von GitHub.');
      if (gh && !/^[\w.-]+\/[\w.-]+$/.test(repo)) return err('Das Repository sieht so aus: deinname/rezepte-daten');
      if (gh) {
        const old = cfg; cfg = { ...cfg, art, gh, repo }; branch = ''; seen = null; $('sGo').disabled = true; $('sGo').textContent = 'Wird geprüft …';
        try { const i = await hub(''); if (!i.private) throw { text: 'Dieses Repository ist öffentlich, jeder könnte eure Rezepte sehen. Stelle es auf GitHub auf „Private“ um.' }; }
        catch (e) { cfg = old; return err(e.status === 404 ? `Das Repository „${repo}“ wurde nicht gefunden. Prüfe den Namen und ob der Schlüssel dafür freigegeben ist.` : e.text || 'GitHub ist gerade nicht erreichbar. Prüfe das Internet.'); }
        finally { $('sGo').disabled = false; $('sGo').textContent = 'Speichern und verbinden'; }
      }
      await relink(moved); saveCfg({ art, gh, repo, key });
    } else {
      const client = v('sC'), link = v('sO');
      if (client && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(client)) return err('Die Anwendungs-ID sieht so aus: 1a2b3c4d-1234-1234-1234-123456789abc');
      if (link && !/^https:\/\/\S+$/.test(link)) return err('Der Ordnerlink muss mit https:// beginnen.');
      if (link !== cfg.link) ls.set('ordner', null);
      if (client !== cfg.client) { tok = null; ls.set('tok', null); }
      await relink(moved); saveCfg({ art, client, link, key });
      if (client && !tok) return login(true);
    }
    hints(); $('set').close(); App.toast('Einstellungen gespeichert.'); soon(50);
  },
  setOut() { tok = null; ls.set('tok', null); ls.set('ordner', null); saveCfg({ gh: '' }); branch = ''; seen = null; $('set').close(); state('aus'); App.toast('Getrennt. Die Rezepte auf diesem Gerät bleiben erhalten.'); },
  async setInv() {
    const l = home + '#einrichten-' + enc(JSON.stringify(cfg.art === 'github' ? { g: cfg.gh, r: cfg.repo } : { c: cfg.client, o: cfg.link }));
    try { await navigator.clipboard.writeText(l); $('setE').textContent = cfg.art === 'github' ? 'Einladungslink kopiert. Er enthält den Zugangsschlüssel, schick ihn nur an die zweite Person.' : cfg.link ? 'Einladungslink kopiert.' : 'Einladungslink kopiert. Ohne Ordnerlink passt er nur, wenn ihr dasselbe Microsoft-Konto benutzt.'; } catch { $('setE').textContent = l; }
  },
};
// Neuer Speicherort: alles von diesem Gerät dort noch einmal hochladen
async function relink(moved) {
  if (!moved) return;
  await ready; last = 0;
  for (const x of [...recs.values()]) if (x.tag) { if (x.del) { recs.delete(x.id); await del('rezepte', x.id); } else await keep({ id: x.id, d: x.d, dirty: rnd(6) }); }
  const q = {}; for (const id of await idb('bilder', 'readonly', o => o.getAllKeys())) q[id] = 'neu';
  ls.set('bilder', q);
}
function boot() {
  hints(); state(...st); $('sA').addEventListener('change', show);
  const m = location.hash.match(/^#einrichten-([\w-]+)$/);
  if (m) {
    history.replaceState(null, '', home + '#alle');
    try {
      const o = JSON.parse(dec(m[1])); act.set(); $('sA').value = o.g ? 'github' : 'onedrive'; show();
      if (o.g) { $('sG').value = String(o.g); $('sP').value = String(o.r || REPO); } else { $('sC').value = String(o.c || ''); $('sO').value = String(o.o || ''); }
      $('setE').textContent = 'Einladung erkannt. Tippe auf „Speichern und verbinden“' + (o.g ? '.' : ' und melde dich mit deinem Microsoft-Konto an.');
    } catch {}
  }
  navigator.storage?.persist?.().catch(() => {});
  navigator.serviceWorker?.register('sw.js').catch(() => {});
  sync();
}

self.App = { act, boot, shared, draftDone, pend, answer, picture, hasKey: () => !!cfg.key, toast() {} };
self.claude = {
  use: async n => ({ db, assets, sample, downloads: { async save({ filename, data }) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' })); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); } } })[n] ?? null,
};

// ---------- Rezepttext ohne KI zerlegen ----------
function parse(text) {
  const EIN = '(?:kg|g|gr|gramm|mg|ml|cl|dl|l|liter|el|tl|prisen?|stück|stk|dosen?|becher|bund|zehen?|pck|päckchen|packungen?|tassen?|scheiben?|handvoll|spritzer|würfel)';
  const MENGE = new RegExp('^(?:ca\\.?\\s*)?(?:\\d|[½¼¾⅓⅔⅛])[\\d\\s.,/½¼¾⅓⅔⅛–-]*(?:' + EIN + '\\b\\.?)?\\s*\\p{L}', 'iu');
  const Z = /^\W*(?:die\s+)?zutaten(?:liste)?\b[^:\n]{0,40}:?/i, A = /^\W*(?:zubereitung|anleitung|so geht'?s|schritte|und so geht'?s|arbeitsschritte)\b[^:\n]{0,25}:?/i;
  let L = String(text).replace(/\s(?=(?:zutaten|zubereitung|anleitung)\b[^.:\n]{0,40}:)/gi, '\n').replace(/\s*[•▪●◦✔➡]\s*/g, '\n').replace(/#[\p{L}\d_]+/gu, '').split(/\r?\n/).map(x => x.replace(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F\u200D]/gu, '').replace(/^[\s\-–*>|·]+|[\s|]+$/g, '').trim()).filter(x => /[\p{L}\d]{2}/u.test(x) && !/^https?:\S+$/.test(x));
  const port = String(text).match(/(\d{1,2})(?:\s*[-–]\s*\d{1,2})?\s*(Portionen|Personen|Stück|Muffins)/i), min = String(text).match(/(?:gesamtzeit|zubereitungszeit|dauer|arbeitszeit)\D{0,12}(\d{1,3})\s*(min|std|stunden)/i);
  let mode = '', titel = '', zut = [], sch = [], rest = [];
  for (let x of L) {
    let m;
    x = x.replace(/^(\d[\d.,]*)\s*\|\s+(?=\p{L})/u, '$1 l ').replace(/^%\s*(?=(?:TL|EL|l|kg|Bund|Zwiebel)\b)/i, '? '); // häufige Lesefehler; unklare Brüche bleiben als ? sichtbar
    if (m = x.match(Z)) { mode = 'z'; x = x.slice(m[0].length).trim(); if (!x) continue; }
    else if (m = x.match(A)) { mode = 'a'; x = x.slice(m[0].length).trim(); if (!x) continue; }
    if (mode === 'a') sch.push(x);
    else if (MENGE.test(x) && x.length < 90 && !/^\d{1,2}[.)]\s/.test(x)) { zut.push(x); if (!mode) mode = 'm'; }
    else if (mode === 'z' && x.length < 60 && !/[.!?]$/.test(x)) zut.push(x);
    else if (mode === 'z' || mode === 'm') sch.push(x);
    else rest.push(x);
  }
  titel = rest.find(x => x.length > 3 && x.length < 90 && /\p{L}{4}/u.test(x)) || rest[0]?.slice(0, 80) || '';
  // Umgebrochene Zeilen zu Sätzen verbinden
  const s = [];
  for (const x of sch) { const p = s.at(-1); if (p && !/[.!?:]$/.test(p) && !/^\d{1,2}[.)]\s/.test(x)) s[s.length - 1] = p.endsWith('-') ? p.slice(0, -1) + x : p + ' ' + x; else s.push(x); }
  if (!zut.length && !s.length) return null;
  return { titel: titel || 'Neues Rezept', kategorie: '', portionen: port ? +port[1] : null, einheit: port ? port[2] : '', zeit: min ? +min[1] * (/^min/i.test(min[2]) ? 1 : 60) : null, zutaten: zut, schritte: s, tags: [], notiz: '', quelle: '', bilder: [], foto: null };
}
self.App.parse = parse;
}

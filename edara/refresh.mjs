// edara/refresh.mjs
// Reads the real published state of the accounts we can actually read
// (YouTube uploads feed + Telegram public preview), encrypts it with the same
// key as the app, and writes edara/live.json. Run by .github/workflows/edara-live.yml.
import fs from 'node:fs';
import path from 'node:path';

const KEY = process.env.EDARA_KEY;
if (!KEY) { console.error('EDARA_KEY is not set'); process.exit(1); }

const root = path.dirname(new URL(import.meta.url).pathname);
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const pick = (re) => (html.match(re) || [])[1];
const SALT = pick(/SALT="([^"]+)"/);
const IV = pick(/IV="([^"]+)"/);
const BLOB = pick(/BLOB="([^"]+)"/);
const ITER = Number(pick(/ITER=(\d+)/));

const b64d = (b) => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
const b64e = (u) => { let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
const enc = (t) => new TextEncoder().encode(t);
const dec = (b) => new TextDecoder().decode(b);

async function deriveKey(code) {
  const km = await crypto.subtle.importKey('raw', enc(code), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64d(SALT), iterations: ITER, hash: 'SHA-256' },
    km, { name: 'AES-GCM', length: 256 }, false, ['decrypt', 'encrypt']);
}

async function get(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, {
        headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122 Safari/537.36' },
        signal: AbortSignal.timeout(20000),
      });
      if (r.ok) return await r.text();
    } catch (e) { /* retry */ }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return '';
}

async function channelId(handle) {
  const page = await get(`https://www.youtube.com/@${handle}`);
  const m = page.match(/"externalId":"(UC[A-Za-z0-9_-]{22})"/);
  return m ? m[1] : '';
}

const key = await deriveKey(KEY);
const data = JSON.parse(dec(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(IV) }, key, b64d(BLOB))));

const since = Date.now() - 5 * 864e5;
const entries = [];
const push = (a, t) => { const ms = Date.parse(t); if (ms && ms >= since) entries.push({ a, t: new Date(ms).toISOString() }); };

for (const a of data.ACCOUNTS.filter((x) => x.logo === 'youtube')) {
  const handle = String(a.handle || '').replace(/^@/, '');
  if (!handle) continue;
  const id = await channelId(handle);
  if (!id) { console.error('no channel id for', a.id); continue; }
  const xml = await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`);
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const p = (m[1].match(/<published>([^<]+)<\/published>/) || [])[1];
    if (p) push(a.id, p);
  }
  console.error(a.id, id, 'ok');
}

for (const a of data.ACCOUNTS.filter((x) => x.logo === 'telegram')) {
  const handle = String(a.handle || '').replace(/^@/, '');
  if (!handle) continue;
  const page = await get(`https://t.me/s/${handle}`);
  for (const m of page.matchAll(/datetime="([^"]+)"/g)) push(a.id, m[1]);
  console.error(a.id, 'ok');
}

const seen = new Set();
const clean = entries
  .filter((e) => { const k = e.a + e.t; if (seen.has(k)) return false; seen.add(k); return true; })
  .sort((x, y) => Date.parse(x.t) - Date.parse(y.t));

// skip the write (and the commit) when nothing new was published
try {
  const old = JSON.parse(fs.readFileSync(path.join(root, 'live.json'), 'utf8'));
  const prev = JSON.parse(dec(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(old.iv) }, key, b64d(old.d))));
  if (JSON.stringify(prev.e) === JSON.stringify(clean)) { console.error('no change'); process.exit(0); }
} catch (e) { /* first run or unreadable file: write it */ }

const nIV = crypto.getRandomValues(new Uint8Array(12));
const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nIV }, key, enc(JSON.stringify({ ts: Date.now(), e: clean })));
fs.writeFileSync(path.join(root, 'live.json'), JSON.stringify({ iv: b64e(nIV), d: b64e(new Uint8Array(ct)) }));
console.error('wrote live.json with', clean.length, 'published items');

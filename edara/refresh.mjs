// edara/refresh.mjs
// Reads the real published state of the accounts we can actually read
// (YouTube uploads feed + Telegram public preview) and writes edara/live.json.
// The app has no lock anymore, so live.json is plain JSON.
// Run by .github/workflows/edara-live.yml.
import fs from 'node:fs';
import path from 'node:path';

const root = path.dirname(new URL(import.meta.url).pathname);
const data = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));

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
  if (JSON.stringify(old.e) === JSON.stringify(clean)) { console.error('no change'); process.exit(0); }
} catch (e) { /* first run or unreadable file: write it */ }

fs.writeFileSync(path.join(root, 'live.json'), JSON.stringify({ ts: Date.now(), e: clean }));
console.error('wrote live.json with', clean.length, 'published items');

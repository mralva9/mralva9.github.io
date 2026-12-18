#!/usr/bin/env node
/**
 * يبني فهرس البحث من عناوين الفيديوهات ووصفها وهاشتاجاتها.
 * - الوصف بيتسحب مرة واحدة لكل فيديو وبيتخزن في data/search-cache.json،
 *   فالتشغيل اللي بعده بيجيب الجديد بس.
 * - لو يوتيوب رفض أو الشبكة فشلت، بيكمّل بالوصف المخزّن وبيسيب الفهرس شغال.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const DATA_FILE = path.join(ROOT, 'data.json');
const CACHE_FILE = path.join(ROOT, 'data', 'search-cache.json');
const OUT_FILE = path.join(ROOT, 'assets', 'js', 'search-index.js');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';

function norm(s) {
  return String(s || '')
    .replace(/[\u064B-\u0652\u0670\u0640\u200f\u200e]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function hashtags(raw) {
  const out = [];
  const re = /#([\p{L}\p{N}_]{2,})/gu;
  let m;
  while ((m = re.exec(String(raw || '')))) out.push(norm(m[1].replace(/_/g, ' ')));
  return out.join(' ').trim();
}

async function fetchDesc(id) {
  const url = 'https://www.youtube.com/watch?v=' + id + '&hl=ar&gl=EG';
  const res = await fetch(url, { headers: { 'accept-language': 'ar,ar-EG;q=0.9', 'user-agent': UA } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const html = await res.text();
  const m = html.match(/"attributedDescription":\{"content":"(.*?)"/s);
  if (!m) throw new Error('no description');
  try { return JSON.parse('"' + m[1] + '"'); } catch (e) { return m[1]; }
}

async function main() {
  const data = JSON.parse(await readFile(DATA_FILE, 'utf8'));
  let cache = {};
  try { cache = JSON.parse(await readFile(CACHE_FILE, 'utf8')); } catch (e) { cache = {}; }

  const main = (data.videos || []).map((v) => ({ v: v, ch: 'main' }));
  const an = ((data.analysis && data.analysis.videos) || []).map((v) => ({ v: v, ch: 'alva9' }));
  const all = main.concat(an);
  const videos = all.map((x) => x.v);
  let fetched = 0;
  let failed = 0;
  for (const v of videos) {
    if (cache[v.id]) continue;
    try {
      cache[v.id] = await fetchDesc(v.id);
      fetched++;
      await new Promise((r) => setTimeout(r, 120));
    } catch (e) {
      failed++;
    }
  }

  const items = {};
  for (const entry of all) {
    const v = entry.v;
    const raw = cache[v.id] || '';
    const d = norm(raw).slice(0, 460);
    const g = hashtags(raw);
    if (d || g) items[v.id] = { d: d, g: g, ch: entry.ch };
  }

  // نظّف الكاش من فيديوهات اتشالت
  const live = new Set(videos.map((v) => v.id));
  for (const id of Object.keys(cache)) if (!live.has(id)) delete cache[id];

  await mkdir(path.dirname(CACHE_FILE), { recursive: true });
  await writeFile(CACHE_FILE, JSON.stringify(cache), 'utf8');
  const payload = { generated: new Date().toISOString().slice(0, 10), v: 1, items: items };
  await writeFile(OUT_FILE, '/* فهرس البحث: بيتولّد من scripts/build-search-index.mjs */\nwindow.SEARCH_INDEX = ' + JSON.stringify(payload) + ';\n', 'utf8');
  console.log(`فهرس البحث: ${Object.keys(items).length} فيديو، جديد ${fetched}، فشل ${failed}`);
}

main().catch((err) => {
  console.error('فهرس البحث فشل، سبت القديم زي ما هو:', err.message);
});

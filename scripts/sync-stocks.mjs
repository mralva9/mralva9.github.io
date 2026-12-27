#!/usr/bin/env node
/**
 * مزامنة قسم «تحليل الأسهم» على الموقع مع قناة الألفا | Alva (@alva_9).
 *
 * بيقرأ خلاصة القناة (RSS) — أي فيديو عنوانه «تحليل سهم ...» بيتعمل له سهم
 * في data/stocks.json لو مش موجود، وبعدها build-seo.mjs بيبني له صفحة
 * stocks/<slug>.html ويدخّله في stocks/index.html وفي السايت ماب.
 *
 * كل البيانات (الاسم، الكود، التاريخ، الوصف، الأرقام، المواضيع) بتتاخد من
 * عنوان الفيديو ووصفه نفسه — مفيش رقم أو معلومة من عندنا.
 * السهم اللي موجود بالفعل في stocks.json بيتساب زي ما هو (مفيش مسح لتعديلات يدوية).
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ANALYSIS_CHANNEL_ID = 'UCqjwVjZJnweyIO3bqMm0JVw';
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const STOCKS_FILE = path.join(ROOT, 'data/stocks.json');
const DATA_FILE = path.join(ROOT, 'data.json');
const RESULT_FILE = path.join(ROOT, '.stocks-result.json');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HEADERS = {
  'user-agent': UA,
  accept: 'application/xml,text/xml,text/html;q=0.9,*/*;q=0.8',
  'accept-language': 'ar-EG,ar;q=0.9,en;q=0.8',
  'cache-control': 'no-cache',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, tries = 3) {
  let lastErr;
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fetch(url, { headers: HEADERS, redirect: 'follow' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.text();
    } catch (e) {
      lastErr = e;
      if (i < tries) await sleep([3000, 10000][i - 1] || 10000);
    }
  }
  throw lastErr;
}

async function fetchFeed() {
  const urls = [
    'https://www.youtube.com/feeds/videos.xml?channel_id=' + ANALYSIS_CHANNEL_ID,
    'https://m.youtube.com/feeds/videos.xml?channel_id=' + ANALYSIS_CHANNEL_ID,
  ];
  let lastErr;
  for (const u of urls) {
    try {
      const xml = await get(u);
      if (xml.includes('<entry>')) return xml;
      lastErr = new Error('الخلاصة رجعت من غير فيديوهات');
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

function decode(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function norm(s) {
  return String(s || '')
    .replace(/[\u064B-\u0652\u0670\u0640\u200f\u200e]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase();
}

function parseEntries(xml) {
  const out = [];
  const re = /<entry>([\s\S]*?)<\/entry>/g;
  let m;
  while ((m = re.exec(xml))) {
    const body = m[1];
    const pick = (tag) => {
      const r = new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)</' + tag + '>').exec(body);
      return r ? decode(r[1]).trim() : '';
    };
    const id = pick('yt:videoId');
    if (!id) continue;
    out.push({
      id,
      title: pick('title'),
      published: pick('published'),
      description: pick('media:description'),
    });
  }
  return out;
}

const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}\u{1F1E6}-\u{1F1FF}]/gu;

function cairoDate(iso) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date(iso));
  } catch (e) {
    return String(iso || '').slice(0, 10);
  }
}

/* اسم السهم من العنوان: «تحليل سهم إيديتا | هل فاتتك...» → «إيديتا» */
function stockName(title) {
  let t = String(title || '').replace(EMOJI, ' ');
  const i = norm(t).indexOf('تحليل سهم');
  if (i >= 0) t = t.slice(i + 'تحليل سهم'.length);
  t = t.split('|')[0];
  t = t.split('—')[0];
  t = t.split(' - ')[0];
  t = t.replace(/\([^)]*\)/g, ' ');
  t = t.replace(/\b[A-Z]{2,6}(\s*\/\s*[A-Z]{2,6})?\b/g, ' ');
  t = t.replace(/\s+/g, ' ').trim();
  t = t.replace(/^[\s:،.\-–]+|[\s:،.\-–]+$/g, '');
  return t;
}

/* كود السهم: (EFID) أو POUL في العنوان/الوصف */
function stockTicker(entry) {
  const text = (entry.title || '') + '\n' + (entry.description || '');
  const paren = /\(([A-Z]{2,6}(?:\s*\/\s*[A-Z]{2,6})?)\)/.exec(text);
  if (paren) return paren[1].replace(/\s*\/\s*/, ' / ');
  const title = String(entry.title || '').replace(EMOJI, ' ');
  const bare = /\b([A-Z]{3,6})\b/.exec(title);
  if (bare) return bare[1];
  return '';
}

function slugFor(ticker, videoId) {
  if (ticker) {
    const s = ticker.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (s) return s;
  }
  return 'stock-' + String(videoId).toLowerCase();
}

function paragraphs(desc) {
  return String(desc || '')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function isNoiseLine(l) {
  return /^#/.test(l) || /https?:\/\//.test(l) || /^[\p{Emoji_Presentation}\s]+$/u.test(l);
}

/* الوصف المختصر: أول سطر حقيقي في الوصف */
function leadFor(desc) {
  const lines = paragraphs(desc).filter((l) => !isNoiseLine(l) && l.length >= 40);
  return lines[0] || '';
}

/* الأرقام: سطور الوصف اللي فيها نسبة أو مبلغ — منقولة حرفيًا */
function numbersFor(desc) {
  const NUM = /(%|٪|\d\s*(مليون|مليار|ألف|الف|جنيه|مرة|ضعف|مره))/;
  const out = [];
  for (const line of paragraphs(desc)) {
    if (isNoiseLine(line)) continue;
    if (!NUM.test(line)) continue;
    const clean = line.replace(/^[\s•\-*·]+/, '').trim();
    if (clean.length < 12) continue;
    if (out.includes(clean)) continue;
    out.push(clean);
    if (out.length >= 6) break;
  }
  return out;
}

/* المواضيع: جمل فقرة «في هذا الفيديو...» أو فقرات الشرح الطويلة */
function topicsFor(desc) {
  const lines = paragraphs(desc).filter((l) => !isNoiseLine(l));
  const intro = lines.find((l) => /في (هذا )?الفيديو|بنحلل|هنشوف|هنشرح/.test(l) && l.length >= 40);
  if (!intro) return [];
  return intro
    .split(/[،.؟!]+/)
    .map((s) => s.trim())
    .map((s) => s.replace(/^في (هذا )?الفيديو\s*/, '').replace(/^(بنحلل|هنشوف|هنشرح|بنشرح)\s*/, '').trim())
    .filter((s) => s.length >= 15)
    .slice(0, 6);
}

async function main() {
  const stocksJson = JSON.parse(await readFile(STOCKS_FILE, 'utf8'));
  stocksJson.stocks = Array.isArray(stocksJson.stocks) ? stocksJson.stocks : [];

  let durations = {};
  try {
    const data = JSON.parse(await readFile(DATA_FILE, 'utf8'));
    for (const v of (data.analysis && data.analysis.videos) || []) {
      if (v.id && v.d) durations[v.id] = v.d;
    }
  } catch (e) { /* مفيش data.json — مفيش مشكلة */ }

  const xml = await fetchFeed();
  const entries = parseEntries(xml).filter((e) => norm(e.title).includes('تحليل سهم'));
  if (!entries.length) throw new Error('مفيش فيديوهات «تحليل سهم» في الخلاصة');

  const knownVideos = new Set(stocksJson.stocks.map((s) => s.video));
  const knownSlugs = new Set(stocksJson.stocks.map((s) => s.slug));
  const added = [];

  for (const e of entries) {
    if (knownVideos.has(e.id)) continue;
    const ticker = stockTicker(e);
    let slug = slugFor(ticker, e.id);
    if (knownSlugs.has(slug)) slug = slugFor('', e.id);
    if (knownSlugs.has(slug)) continue;

    const name = stockName(e.title) || ticker || slug;
    const entry = {
      slug,
      name,
      ticker: ticker || '—',
      video: e.id,
      dt: cairoDate(e.published),
      ...(durations[e.id] ? { dur: durations[e.id] } : {}),
      lead: leadFor(e.description),
      numbers: numbersFor(e.description),
      topics: topicsFor(e.description),
      vtitle: e.title,
      auto: true,
    };
    stocksJson.stocks.push(entry);
    knownVideos.add(e.id);
    knownSlugs.add(slug);
    added.push({ id: e.id, slug, name, ticker: entry.ticker });
  }

  if (added.length) {
    await writeFile(STOCKS_FILE, JSON.stringify(stocksJson, null, 1) + '\n', 'utf8');
  }

  await writeFile(RESULT_FILE, JSON.stringify({
    ok: true,
    new_stocks: added.length,
    new_ids: added.map((a) => a.id),
    total_stocks: stocksJson.stocks.length,
    added,
  }, null, 1) + '\n', 'utf8');

  console.log('فيديوهات «تحليل سهم» في الخلاصة: ' + entries.length);
  if (added.length) {
    for (const a of added) console.log('جديد: ' + a.name + ' (' + a.ticker + ') → stocks/' + a.slug + '.html');
    console.log('أسهم جديدة النهاردة: ' + added.length);
  } else {
    console.log('مفيش سهم جديد — كل تحليلات القناة موجودة على الموقع');
  }
}

main().catch(async (err) => {
  console.error(err);
  try {
    await writeFile(RESULT_FILE, JSON.stringify({ ok: false, new_stocks: 0, error: String(err && err.message || err) }, null, 1) + '\n', 'utf8');
  } catch (e) { /* متجاهل */ }
  process.exit(1);
});

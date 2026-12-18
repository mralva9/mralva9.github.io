#!/usr/bin/env node
/**
 * يحدّث بيانات الموقع من قناة يوتيوب:
 * - الفيديوهات الطويلة والشورتس من خلاصة RSS (أحدث 15 عنصر).
 * - قوايم التشغيل: بيقرأ صفحة /playlists ويحدّث العناوين والأعداد (بدون ما يلمس فيديوهات القوايم).
 * لو حاجة فشلت، السكربت بيطبع تحذير ويسيب البيانات القديمة زي ما هي، ومش بيكسر الموقع.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const CHANNEL_ID = 'UCA57sC0WGlhx-Em3Yi9o1Gw';
/* قناة تحليل الأسهم (قناة تانية لنفس صاحب الموقع) */
const ANALYSIS_CHANNEL_ID = 'UCqjwVjZJnweyIO3bqMm0JVw';
const ANALYSIS_HANDLE = '@Alva_9';
const HANDLE = '@mr_alva';
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const DATA_FILE = path.join(ROOT, 'data.json');
const JS_FILE = path.join(ROOT, 'assets/js/videos.js');

const CATS = [
  ['funds', 'صناديق الاستثمار'],
  ['stocks', 'تحليل الأسهم'],
  ['basics', 'أساسيات الاستثمار'],
  ['money', 'إدارة المال'],
  ['apps', 'تطبيقات التداول'],
  ['tech', 'التحليل الفني'],
  ['sharia', 'استثمار متوافق مع الشريعة'],
  ['gold', 'الذهب والمعادن'],
];

/* قوايم بتتشال نهائيًا: أعضاء فقط أو فاضية من غير غلاف */
const SKIP_PLAYLISTS = new Set([
  'PLttY6nbKwy2R8i7VBZ6zVGsvhPqXVpYN_', // أفضل فرص للإستثمار في البورصه (أعضاء فقط)
  'PLttY6nbKwy2REHUI90g-j0SayqccQLM4w', // كورس متقدم للتحليل الفني (أعضاء فقط)
]);

const RULES = [
  ['sharia', ['شريعه', 'متوافق', 'حلال', 'بشائر', 'الحصن', 'الكنز']],
  ['tech', ['تحليل فني', 'دعم والمقاوم', 'مراحل', 'مرحله', 'تجميع', 'بيجمع', 'تصريف', 'هبوط', 'صعود', 'المقاومه', 'الفني']],
  ['gold', ['ذهب', 'دهب', 'فضه', 'معادن', 'سبائك', 'بريق', 'المعادن']],
];
const APP_WORDS = ['ثاندر', 'thndr', 'مباشر', 'تطبيق', 'كلاودز', 'رامبل', 'تيلدا'];
const FUND_WORDS = ['صندوق', 'صناديق', 'بلتون', 'سي اي', 'ci ', 'زالدي', 'ازيموت', 'حالا', 'الميزان', 'سهمي',
  'كايرو كابيتال', 'مومنتم', 'بنك مصر', 'الاهلي', 'nbe', 'فاروس', 'b35', 't70', 'egx', 'هيرميس', 'الصندوق'];
const MONEY_WORDS = ['غني', 'غنيا', 'فلوسك', 'مرتبك', 'الفقير', 'ثروه', 'كتاب', 'مليونير', 'الفائده', 'المركبه', 'المال', 'مخاطر', 'التخرج'];
const BASICS_WORDS = ['للمبتدئين', 'من الصفر', 'ازاي تبدا', 'شرح الاستثمار', 'مفاهيم', 'يعني اي', 'اخطاء', 'خرافات', 'تبدا', 'الفوركس', 'اسرار', 'جنيه', 'الغلط', 'الغلطه', 'بدات'];
const STOCKS_WORDS = ['سهم', 'اسهم', 'قطاع', 'تحليل اساسي', 'البورصه المصريه', 'الشركات', 'مؤشرات', 'الاكتتاب'];

function norm(s) {
  return String(s || '')
    .replace(/[\u064B-\u0652\u0670\u0640\u200f\u200e]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase();
}

function classify(title) {
  const t = norm(title).replace(/ذهبيه/g, '').replace(/ذهبي/g, '');
  for (const [cat, words] of RULES) if (words.some((w) => t.includes(norm(w)))) return cat;
  if (APP_WORDS.some((w) => t.includes(w)) && !['صندوق', 'صناديق', 'الصندوق'].some((w) => t.includes(w))) return 'apps';
  if (FUND_WORDS.some((w) => t.includes(w))) return 'funds';
  if (MONEY_WORDS.some((w) => t.includes(w))) return 'money';
  if (BASICS_WORDS.some((w) => t.includes(w))) return 'basics';
  if (STOCKS_WORDS.some((w) => t.includes(w))) return 'stocks';
  return 'funds';
}

function unescapeXml(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

async function get(url) {
  const res = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; mr-alva-site-updater/1.0)', 'accept-language': 'ar-EG,ar;q=0.9' },
  });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
  return res.text();
}

function parseFeed(xml) {
  const out = { videos: [], shorts: [] };
  for (const raw of xml.split('<entry>').slice(1)) {
    const entry = raw.split('</entry>')[0];
    const id = (entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1];
    const title = (entry.match(/<title>([\s\S]*?)<\/title>/) || [])[1];
    const published = (entry.match(/<published>([^<]+)<\/published>/) || [])[1];
    const link = (entry.match(/<link rel="alternate" href="([^"]+)"/) || [])[1] || '';
    const views = (entry.match(/<media:statistics views="(\d+)"/) || [])[1];
    if (!id || !title) continue;
    const item = {
      id,
      title: unescapeXml(title).trim(),
      date: published ? published.slice(0, 10) : '',
      views: views ? Number(views) : 0,
    };
    if (link.includes('/shorts/')) out.shorts.push(item);
    else out.videos.push(item);
  }
  return out;
}

/* المدة بتتقرأ من صفحة فيديوهات القناة نفسها: شارة المدة جنب كل فيديو */
async function fetchDurations(ids) {
  const html = await get(`https://www.youtube.com/${ANALYSIS_HANDLE}/videos?hl=ar&gl=EG`);
  const out = {};
  for (const id of ids) {
    const at = html.indexOf(id);
    if (at < 0) continue;
    const seg = html.slice(at, at + 6000);
    const m = seg.match(/"text":"(\d{1,2}:\d{2}(?::\d{2})?)"/);
    if (m) out[id] = m[1];
  }
  return out;
}

function parsePlaylists(html) {
  const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!m) return [];
  let data;
  try {
    data = JSON.parse(m[1]);
  } catch (e) {
    return [];
  }
  const found = [];
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (o.lockupViewModel) {
      const lv = o.lockupViewModel;
      if (lv.contentType === 'LOCKUP_CONTENT_TYPE_PLAYLIST' && lv.contentId) {
        const md = lv?.metadata?.lockupMetadataViewModel || {};
        let badge = '';
        const findBadge = (x) => {
          if (!x || typeof x !== 'object' || badge) return;
          if (x.thumbnailBadgeViewModel && x.thumbnailBadgeViewModel.text) badge = x.thumbnailBadgeViewModel.text;
          Object.values(x).forEach(findBadge);
        };
        findBadge(lv.contentImage);
        const num = (badge.match(/(\d+)/) || [])[1];
        found.push({
          id: lv.contentId,
          t: md?.title?.content || '',
          n: num ? Number(num) : 0,
        });
      }
    }
    Object.values(o).forEach(walk);
  };
  walk(data);
  return found;
}

function buildJs(data) {
  const meta = {
    channel: 'Mr_Alva',
    handle: HANDLE,
    channelId: CHANNEL_ID,
    subscribers: data.meta.subscribers,
    views: data.meta.views,
    joined: '2025',
    site: 'https://mralva9.github.io/',
    generated: new Date().toISOString().slice(0, 10),
    cats: CATS.map(([id, label]) => ({ id, label })),
  };
  const lines = ['/* بيانات موقع مستر ألفا: فيديوهات + شورتس + قوايم تشغيل. بيتحدث تلقائيًا من GitHub Actions. */'];
  lines.push('window.SITE_META = ' + JSON.stringify(meta, null, 1) + ';');
  const arr = (name, list) => {
    lines.push('window.' + name + ' = [');
    lines.push(list.map((x) => '  ' + JSON.stringify(x)).join(',\n'));
    lines.push('];');
  };
  arr('VIDEOS', data.videos);
  arr('SHORTS', data.shorts);
  arr('PLAYLISTS', data.playlists);
  lines.push('window.EXTRA = ' + JSON.stringify(data.extra) + ';');
  const an = data.analysis || { channel: 'الألفا | Alva', handle: ANALYSIS_HANDLE, channelId: ANALYSIS_CHANNEL_ID, videos: [] };
  lines.push('window.ANALYSIS = ' + JSON.stringify({
    channel: an.channel || 'الألفا | Alva',
    handle: an.handle || ANALYSIS_HANDLE,
    channelId: an.channelId || ANALYSIS_CHANNEL_ID,
    videos: (an.videos || []).slice(0, 15),
  }) + ';');
  return lines.join('\n') + '\n';
}

async function main() {
  const data = JSON.parse(await readFile(DATA_FILE, 'utf8'));

  if (process.env.REBUILD_ONLY === '1') {
    data.playlists = data.playlists.filter((p) => !SKIP_PLAYLISTS.has(p.id));
    await writeFile(JS_FILE, buildJs(data), 'utf8');
    console.log('أعيد بناء videos.js من data.json: قوايم ' + data.playlists.length);
    return;
  }

  data.playlists = data.playlists.filter((p) => !SKIP_PLAYLISTS.has(p.id));

  // ---- RSS: فيديوهات + شورتس
  let feed;
  try {
    feed = parseFeed(await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`));
  } catch (e) {
    console.error('تعذر تحميل خلاصة RSS، مفيش تغيير:', e.message);
    process.exit(1);
  }
  if (!feed.videos.length && !feed.shorts.length) {
    console.error('الخلاصة رجعت فاضية، مفيش تغيير');
    process.exit(1);
  }

  const vMap = new Map(data.videos.map((v) => [v.id, v]));
  let addedV = 0;
  let touchedV = 0;
  for (const f of feed.videos) {
    const ex = vMap.get(f.id);
    if (ex) {
      if (f.views && ex.v !== f.views) { ex.v = f.views; touchedV++; }
      if (f.date && !ex.dt) ex.dt = f.date;
      continue;
    }
    const item = { id: f.id, t: f.title, c: classify(f.title), d: '', v: f.views, l: 0, dt: f.date, r: 1 };
    data.videos.push(item);
    vMap.set(f.id, item);
    addedV++;
  }
  data.videos.sort((a, b) => String(b.dt || '').localeCompare(String(a.dt || '')));

  const sMap = new Map(data.shorts.map((s) => [s.id, s]));
  let addedS = 0;
  let touchedS = 0;
  for (const f of feed.shorts) {
    const ex = sMap.get(f.id);
    if (ex) {
      if (f.views && ex.v !== f.views) { ex.v = f.views; touchedS++; }
      continue;
    }
    const item = { id: f.id, t: f.title, v: f.views };
    data.shorts.unshift(item);
    sMap.set(f.id, item);
    addedS++;
  }

  // ---- قوايم التشغيل: تحديث الميتاداتا فقط
  let plNote = 'بدون تغيير';
  try {
    const found = parsePlaylists(await get(`https://www.youtube.com/${HANDLE}/playlists?hl=ar`));
    if (!found.length) {
      plNote = 'الصفحة اتقرأت بس مفيش قوايم — سيبت القديم زي ما هو';
    } else {
      const known = new Map(data.playlists.map((p) => [p.id, p]));
      let added = 0;
      let updated = 0;
      for (const f of found) {
        if (SKIP_PLAYLISTS.has(f.id)) continue;
        const ex = known.get(f.id);
        if (ex) {
          if (f.t && ex.t !== f.t) { ex.t = f.t; updated++; }
          if (f.n && ex.n !== f.n) { ex.n = f.n; updated++; }
        } else {
          data.playlists.push({ id: f.id, t: f.t, n: f.n, vids: [] });
          added++;
        }
      }
      plNote = `قوايم: ${found.length} على القناة، جديد ${added}، متحدّث ${updated}`;
    }
  } catch (e) {
    plNote = 'تعذر قراءة صفحة القوايم، سيبت القديم: ' + e.message;
  }

  // ---- قناة تحليل الأسهم: أحدث الفيديوهات + المدة
  let anNote = 'بدون تغيير';
  try {
    const feedA = parseFeed(await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${ANALYSIS_CHANNEL_ID}`));
    const allA = feedA.videos.concat(feedA.shorts);
    if (!allA.length) throw new Error('الخلاصة فاضية');
    const prevA = (data.analysis && data.analysis.videos) || [];
    const prevMap = new Map(prevA.map((v) => [v.id, v]));
    const merged = [];
    for (const f of allA) {
      const ex = prevMap.get(f.id);
      if (ex) {
        if (f.views) ex.v = f.views;
        if (f.date && !ex.dt) ex.dt = f.date;
        merged.push(ex);
      } else {
        merged.push({ id: f.id, t: f.title, d: '', dt: f.date, v: f.views });
      }
    }
    for (const v of prevA) if (!merged.some((x) => x.id === v.id)) merged.push(v);
    merged.sort((a, b) => String(b.dt || '').localeCompare(String(a.dt || '')));
    const capped = merged.slice(0, 15);
    let gotDur = 0;
    const missing = capped.filter((v) => !v.d).map((v) => v.id);
    if (missing.length) {
      try {
        const dmap = await fetchDurations(missing);
        for (const v of capped) {
          if (!v.d && dmap[v.id]) { v.d = dmap[v.id]; gotDur++; }
        }
      } catch (e) {
        /* المدة هتتحاول تاني المرة الجاية */
      }
    }
    data.analysis = {
      channel: 'الألفا | Alva',
      handle: ANALYSIS_HANDLE,
      channelId: ANALYSIS_CHANNEL_ID,
      videos: capped,
    };
    anNote = `تحليل الأسهم: ${capped.length} فيديو، مدة جديدة ${gotDur}`;
  } catch (e) {
    anNote = 'تعذر تحديث قناة تحليل الأسهم، سيبت القديم: ' + e.message;
  }

  data.meta = { ...data.meta, joined: '2025' };
  await writeFile(DATA_FILE, JSON.stringify(data, null, 1) + '\n', 'utf8');
  await writeFile(JS_FILE, buildJs(data), 'utf8');
  console.log(`فيديوهات: ${data.videos.length} (جديد ${addedV}, مشاهدة متحدّثة ${touchedV})`);
  console.log(`شورتس: ${data.shorts.length} (جديد ${addedS}, مشاهدة متحدّثة ${touchedS})`);
  console.log(plNote);
  console.log(anNote);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

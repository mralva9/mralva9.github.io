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

/* الطلبات: يوتيوب بيرفض طلبات السيرفرات أحيانًا (503) لو الـUser-Agent شكله بوت،
   فبنبعت UA بتاع متصفح حقيقي، وبنعيد المحاولة كام مرة بفاصل قبل ما نستسلم. */
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HEADERS = {
  'user-agent': UA,
  'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'accept-language': 'ar-EG,ar;q=0.9,en;q=0.8',
  'cache-control': 'no-cache',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getOnce(url) {
  const res = await fetch(url, { headers: HEADERS, redirect: 'follow' });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
  return res.text();
}

async function get(url, tries = 4) {
  let lastErr;
  for (let i = 1; i <= tries; i++) {
    try {
      return await getOnce(url);
    } catch (e) {
      lastErr = e;
      if (i === tries) break;
      const wait = [3000, 10000, 25000, 40000][i - 1] || 40000;
      console.warn('محاولة ' + i + ' فشلت (' + e.message + ') — هستنى ' + Math.round(wait / 1000) + ' ثانية وأعيد');
      await sleep(wait);
    }
  }
  throw lastErr;
}

/* خلاصة القناة: لو العنوان الأول رجّع خطأ بنجرب شكل تاني لنفس الخلاصة */
async function fetchFeed(channelId) {
  const urls = [
    'https://www.youtube.com/feeds/videos.xml?channel_id=' + channelId,
    'https://www.youtube.com/feeds/videos.xml?channel_id=' + channelId + '&hl=ar&gl=EG',
    'https://m.youtube.com/feeds/videos.xml?channel_id=' + channelId,
  ];
  let lastErr;
  for (const u of urls) {
    try {
      return await get(u, 2);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

/* نتيجة التشغيل: الـworkflow بيقراها عشان يعرف فيه جديد ولا لأ */
const RESULT_FILE = path.join(ROOT, '.update-result.json');
async function writeResult(obj) {
  await writeFile(RESULT_FILE, JSON.stringify({ checked_at: new Date().toISOString(), ...obj }, null, 1) + '\n', 'utf8');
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
async function fetchDurations(ids, handle = ANALYSIS_HANDLE) {
  const html = await get(`https://www.youtube.com/${handle}/videos?hl=ar&gl=EG`);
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

/* أرقام القناة (المشتركون والمشاهدات) من صفحة "حول" — بتتحدث مع كل بناء */
async function fetchChannelStats(handle) {
  const html = await get('https://www.youtube.com/' + handle + '/about?hl=ar', 2);
  const subs = (html.match(/"subscriberCountText":"([^"]+)"/) || [])[1] || '';
  const views = (html.match(/"viewCountText":"([^"]+)"/) || [])[1] || '';
  const cleanSubs = subs.replace(/\s*مشترك[ًا]*\s*$/, '').trim();
  const cleanViews = views.replace(/\s*مشاهدة\s*$/, '').replace(/[,\s]/g, '').trim();
  const okSubs = /^[\d.,]+\s*(ألف|مليون|K|M)?$/i.test(cleanSubs);
  const okViews = /^\d{3,}$/.test(cleanViews);
  if (!okSubs || !okViews) throw new Error('أرقام القناة مش مفهومة: ' + subs + ' / ' + views);
  return { subscribers: cleanSubs, views: cleanViews };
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
    feed = parseFeed(await fetchFeed(CHANNEL_ID));
  } catch (e) {
    console.error('تعذر تحميل خلاصة RSS، مفيش تغيير:', e.message);
    await writeResult({ ok: false, new: 0, error: 'RSS: ' + e.message });
    process.exit(1);
  }
  if (!feed.videos.length && !feed.shorts.length) {
    console.error('الخلاصة رجعت فاضية، مفيش تغيير');
    await writeResult({ ok: false, new: 0, error: 'empty feed' });
    process.exit(1);
  }

  const vMap = new Map(data.videos.map((v) => [v.id, v]));
  let addedV = 0;
  let touchedV = 0;
  const addedVideoIds = [];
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
    addedVideoIds.push(f.id);
    addedV++;
  }
  data.videos.sort((a, b) => String(b.dt || '').localeCompare(String(a.dt || '')));

  // مدة الفيديوهات الجديدة بس: من شبكة فيديوهات القناة (شارة المدة جنب كل فيديو)
  let gotLen = 0;
  if (addedVideoIds.length) {
    try {
      const dmap = await fetchDurations(addedVideoIds, HANDLE);
      for (const id of addedVideoIds) {
        const v = vMap.get(id);
        if (v && !v.d && dmap[id]) { v.d = dmap[id]; gotLen++; }
      }
    } catch (e) {
      /* المدة هتتحاول تاني المرة الجاية */
    }
  }

  const sMap = new Map(data.shorts.map((s) => [s.id, s]));
  let addedS = 0;
  let touchedS = 0;
  const addedShortIds = [];
  for (const f of feed.shorts) {
    const ex = sMap.get(f.id);
    if (ex) {
      if (f.views && ex.v !== f.views) { ex.v = f.views; touchedS++; }
      continue;
    }
    const item = { id: f.id, t: f.title, v: f.views };
    data.shorts.unshift(item);
    sMap.set(f.id, item);
    addedShortIds.push(f.id);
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
    const feedA = parseFeed(await fetchFeed(ANALYSIS_CHANNEL_ID));
    const allA = feedA.videos.concat(feedA.shorts);
    /* علم الشورت: عشان الموقع يعرف يعرضه بالطول في المشغّل */
    feedA.shorts.forEach((v) => { v.s = 1; });
    feedA.videos.forEach((v) => { v.s = 0; });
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
        merged.push({ id: f.id, t: f.title, d: '', dt: f.date, v: f.views, s: f.s || 0 });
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

  // أرقام القناة: لو اتقرأت صح بتتحدث، ولو لأ بنسيب القديم زي ما هو
  let statsNote = 'أرقام القناة: زي ما هي';
  try {
    const st = await fetchChannelStats(HANDLE);
    data.meta = { ...data.meta, subscribers: st.subscribers, views: st.views };
    statsNote = `أرقام القناة: ${st.subscribers} مشترك، ${st.views} مشاهدة`;
  } catch (e) {
    statsNote = 'أرقام القناة: ' + e.message;
  }

  data.meta = { ...data.meta, joined: '2025' };
  await writeFile(DATA_FILE, JSON.stringify(data, null, 1) + '\n', 'utf8');
  await writeFile(JS_FILE, buildJs(data), 'utf8');
  const newTotal = addedV + addedS;
  await writeResult({
    ok: true,
    new: newTotal,
    videos_added: addedV,
    shorts_added: addedS,
    new_video_ids: addedVideoIds,
    new_short_ids: addedShortIds,
    videos_total: data.videos.length,
    shorts_total: data.shorts.length,
    views_updated: touchedV + touchedS,
  });
  console.log(`فيديوهات: ${data.videos.length} (جديد ${addedV}, مشاهدة متحدّثة ${touchedV})`);
  console.log(`شورتس: ${data.shorts.length} (جديد ${addedS}, مشاهدة متحدّثة ${touchedS})`);
  console.log(plNote);
  console.log(anNote);
  console.log(statsNote);
  console.log(newTotal ? `جديد النهاردة: ${newTotal} — هيتنشر` : 'مفيش جديد النهاردة — مفيش نشر');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

#!/usr/bin/env node
/**
 * يبني الصفحات الثابتة لمحركات البحث من data.json:
 * - صفحة HTML مستقلة لكل فيديو (videos/<id>.html) فيها العنوان والوصف والغلاف والتاريخ
 *   والمدة والقسم وقايمة التشغيل وبيانات VideoObject.
 * - صفحة فهرس لكل الفيديوهات (videos/index.html).
 * - نص ثابت جوه index.html (فهرس المواضيع، كل الفيديوهات كروابط، الشورتس، القوايم، كروت النصايح)
 *   بيتحط بين علامات seo:... وبيتبني من الأول كل مرة.
 * - sitemap.xml جديد يغطي كل الصفحات.
 * السكربت آمن إنه يتشغل كل يوم: بيقرا data.json بس، ومش بيلمس app.js ولا style.css.
 */
import { readFile, writeFile, mkdir, copyFile, access, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const SITE = 'https://mralva9.github.io';
const SITE_NAME = 'مستر ألفا';
const CHANNEL_URL = 'https://www.youtube.com/@mr_alva';
const BUILD_DATE = new Date().toISOString().slice(0, 10);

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

const CAT_DESC = {
  funds: 'صناديق الاستثمار في البورصة المصرية: أنواعها، عوائدها، ومقارنة بين صناديق البنوك وشركات التأمين.',
  stocks: 'تحليل الأسهم والقطاعات في البورصة المصرية، بالأرقام والقوايم المالية بتاعة الشركات.',
  basics: 'أساسيات الاستثمار لمن لسه بيبدأ من الصفر: مفاهيم، أخطاء شائعة، وأول خطوة عملية.',
  money: 'إدارة المال الشخصي: المرتب والادخار والفائدة المركبة والميزانية الشهرية.',
  apps: 'تطبيقات التداول زي ثاندر: إزاي تفتح حساب، وتقرا الشاشة، وتنفذ عملية.',
  tech: 'التحليل الفني: الدعم والمقاومة، مراحل السوق، والتجميع والتصريف.',
  sharia: 'الاستثمار المتوافق مع الشريعة: الصناديق والأسهم وضوابط الاختيار.',
  gold: 'الذهب والمعادن: السبائك والصناديق الذهبية والفرق بينهم.',
};

/* ---------- كيان الموقع والشخص ----------
   بينحطوا في بيانات كل صفحة، عشان إشارة الاسم الإنجليزي Mr Alva
   تبقى جوه الصفحة نفسها مش بس في الرئيسية. */
const PERSON_LD = {
  '@type': 'Person',
  '@id': SITE + '/#person',
  name: SITE_NAME,
  alternateName: ['Mr Alva', 'Mr_Alva', 'مستر ألفا', 'محمد ألفا', 'Mohamed Alva'],
  description: 'صانع محتوى مصري بيشرح الاستثمار والبورصة المصرية بالعربي، وصاحب قناة Mr Alva على يوتيوب (@mr_alva).',
  jobTitle: 'صانع محتوى ومستثمر في البورصة المصرية',
  knowsAbout: ['الاستثمار', 'البورصة المصرية', 'صناديق الاستثمار', 'التحليل الأساسي', 'إدارة المحافظ'],
  knowsLanguage: 'ar',
  url: SITE + '/',
  image: SITE + '/assets/img/logo.png',
  sameAs: [
    'https://www.youtube.com/@mr_alva',
    'https://www.tiktok.com/@mr_alva9',
    'https://www.youtube.com/@alva_9',
    'https://www.youtube.com/@Mr_Alva2',
    'https://www.youtube.com/@actuallyhowitworksdaily',
    'https://www.instagram.com/mr_alva1',
    'https://www.tiktok.com/@mr_alva2',
    'https://t.me/mralva9',
    'https://linktr.ee/Mr_Alva',
  ],
};

const WEBSITE_LD = {
  '@type': 'WebSite',
  '@id': SITE + '/#website',
  url: SITE + '/',
  name: SITE_NAME,
  alternateName: ['Mr Alva', 'Mr_Alva'],
  inLanguage: 'ar',
};

/* ---------- صور الفيديوهات ----------
   يوتيوب بيوفّر صورة كبيرة maxresdefault (1280×720) لبعض الفيديوهات بس،
   والباقي بيرجع 404 — فاللي اتأكدنا منه محفوظ في data/thumbs-maxres.json
   والباقي بياخد hqdefault (480×360). الصورة الكبيرة أهم لحاجة زي صور نتایج البحث. */
let MAXRES = new Set();
let VIDEO_DATES = {};
function thumbUrl(id) {
  return MAXRES.has(id)
    ? `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`
    : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

function durSeconds(d) {
  const iso = isoDuration(d);
  if (!iso) return 0;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return 0;
  return (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0));
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isoDuration(d) {
  if (!d) return '';
  const parts = String(d).split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return '';
  let h = 0, m = 0, s = 0;
  if (parts.length === 3) [h, m, s] = parts;
  else if (parts.length === 2) [m, s] = parts;
  else return '';
  let out = 'PT';
  if (h) out += h + 'H';
  if (m) out += m + 'M';
  if (s) out += s + 'S';
  return out === 'PT' ? '' : out;
}

function fmtViews(n) {
  if (!n) return '';
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + ' مليون مشاهدة';
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + ' ألف مشاهدة';
  return String(n) + ' مشاهدة';
}

function arDate(iso) {
  if (!iso) return '';
  const d = new Date(iso + 'T12:00:00Z');
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  } catch (e) {
    return iso;
  }
}

/* ---------- غلاف كل قايمة تشغيل ----------
   لو القايمة مالها غلاف محلي، بيتاخد غلاف أول فيديو متاح فيها، عشان مفيش مربع مكسور. */
async function ensureCovers(playlists, videos) {
  const have = new Set(videos.map((v) => v.id));
  const dir = path.join(ROOT, 'assets/playlists');
  await mkdir(dir, { recursive: true });
  let made = 0;
  for (const p of playlists) {
    const target = path.join(dir, p.id + '.webp');
    let exists = true;
    try { await access(target); } catch (e) { exists = false; }
    if (exists) continue;
    const first = (p.vids || []).find((id) => have.has(id));
    if (!first) continue;
    const src = path.join(ROOT, 'assets/thumbs', first + '.webp');
    try {
      await access(src);
      await copyFile(src, target);
      made++;
    } catch (e) { /* مفيش صورة للفيديو، هيتصرف وقت العرض */ }
  }
  return made;
}

/* ---------- قراءة بيانات النصايح من app.js ---------- */
async function readQuotes() {
  const app = await readFile(path.join(ROOT, 'assets/js/app.js'), 'utf8');
  const qm = app.match(/var QUOTES = (\[[\s\S]*?\n  \]);/);
  const quotes = qm ? JSON.parse(qm[1]) : [];
  const pm = app.match(/var PEOPLE = \{([\s\S]*?)\n  \};/);
  const people = {};
  if (pm) {
    for (const m of pm[1].matchAll(/'([^']+)':\s*\{([^}]*)\}/g)) {
      const o = {};
      for (const p of m[2].matchAll(/(\w+):\s*'([^']*)'/g)) o[p[1]] = p[2];
      people[m[1]] = o;
    }
  }
  return { quotes, people };
}

function todayQuotes(quotes) {
  const now = new Date();
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
  const start = (day * 3) % quotes.length;
  return [0, 1, 2].map((i) => quotes[(start + i) % quotes.length]);
}

/* ---------- قوالب ---------- */
const HEAD_ICONS = `<link rel="icon" href="/assets/img/favicon.png" type="image/png">
<link rel="icon" type="image/png" sizes="192x192" href="/assets/img/favicon-192.png">
<link rel="apple-touch-icon" sizes="192x192" href="/assets/img/favicon-192.png">
<link rel="preload" href="/assets/fonts/plex-arabic-arabic-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/style.css?v=11">
<script>
(function () {
  try {
    var saved = localStorage.getItem('mr-alva-theme');
    var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', saved === 'dark' || saved === 'light' ? saved : (dark ? 'dark' : 'light'));
  } catch (e) {}
})();
</script>`;

const HEADER = `<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/" aria-label="${SITE_NAME} — الرئيسية">
      <img src="/assets/img/logo-mark.png" alt="" width="30" height="40">
      <span class="brand-name">${SITE_NAME}</span>
    </a>
    <nav class="nav" aria-label="التنقل">
      <a href="/#videos">الفيديوهات</a>
      <a href="/#shorts">الشورتس</a>
      <a href="/#playlists">قوايم التشغيل</a>
      <a href="/videos/">كل الصفحات</a>
    </nav>
    <a class="btn btn-outline btn-sm" href="${CHANNEL_URL}" target="_blank" rel="noopener"><span>يوتيوب</span></a>
  </div>
</header>`;

const FOOTER = `<footer class="site-footer">
  <div class="wrap footer-inner">
    <div class="footer-brand">
      <img src="/assets/img/logo-mark.png" alt="" width="22" height="29" loading="lazy">
      <span>${SITE_NAME} <span class="copy" dir="ltr">© ${new Date().getFullYear()}</span></span>
    </div>
    <div class="footer-meta">
      <p class="footer-note">المحتوى للتوعية والتثقيف فقط، وليس توصية بالشراء أو البيع.</p>
      <p class="footer-credits">صور المستثمرين من ويكيميديا كومنز برخص حرة — <a href="/credits.html">المصادر والرخص</a>.</p>
    </div>
  </div>
</footer>`;

function videoDescription(v, cats, playlistNames) {
  const cat = cats.find((c) => c.id === v.c);
  const label = cat ? cat.label : 'الاستثمار';
  const desc = CAT_DESC[v.c] || '';
  const bits = [];
  bits.push(`فيديو من قناة ${SITE_NAME} بعنوان «${v.t}» ضمن قسم ${label}.`);
  const facts = [];
  if (v.d) facts.push(`المدة ${v.d}`);
  if (v.dt) facts.push(`تاريخ النشر ${arDate(v.dt)}`);
  if (v.v) facts.push(fmtViews(v.v));
  if (facts.length) bits.push(facts.join('، ') + '.');
  if (desc) bits.push(desc);
  if (playlistNames.length) bits.push('الفيديو جزء من: ' + playlistNames.join('، ') + '.');
  bits.push('تقدر تتفرج عليه من هنا على يوتيوب، والصفحة دي فيها بياناته كاملة.');
  return bits.join(' ');
}

function videoPage(v, ctx) {
  const { cats, byId, playlists, vidToPlaylists } = ctx;
  const cat = cats.find((c) => c.id === v.c);
  const catLabel = cat ? cat.label : 'الاستثمار';
  const pls = (vidToPlaylists[v.id] || []).map((pid) => playlists.find((p) => p.id === pid)).filter(Boolean);
  const desc = videoDescription(v, cats, pls.map((p) => p.name));
  const canonical = `${SITE}/videos/${v.id}.html`;
  /* الغلاف: الملف المحلي لو موجود، وإلا صورة يوتيوب نفسها — عشان الفيديو الجديد
     ما يظهرش بمربع مكسور ولا بصورة مشاركة 404 قبل ما حد يحط صورته في الفولدر. */
  const thumb = MAXRES.has(v.id)
    ? thumbUrl(v.id)
    : ((ctx.thumbs && ctx.thumbs.has(v.id)) ? `${SITE}/assets/thumbs/${v.id}.webp` : thumbUrl(v.id));
  const title = `${v.t} | ${SITE_NAME}`;
  const dur = isoDuration(v.d);

  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'VideoObject',
        '@id': canonical + '#video',
        name: v.t,
        description: desc,
        thumbnailUrl: [thumb],
        uploadDate: (v.dt || BUILD_DATE) + 'T00:00:00+02:00',
        ...(dur ? { duration: dur } : {}),
        url: canonical,
        embedUrl: `https://www.youtube-nocookie.com/embed/${v.id}`,
        inLanguage: 'ar',
        isPartOf: { '@id': SITE + '/#website' },
        publisher: { '@id': SITE + '/#person' },
        author: { '@id': SITE + '/#person' },
        ...(v.v ? { interactionStatistic: {
          '@type': 'InteractionCounter',
          interactionType: { '@type': 'WatchAction' },
          userInteractionCount: v.v,
        } } : {}),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE_NAME, item: SITE + '/' },
          { '@type': 'ListItem', position: 2, name: 'كل الفيديوهات', item: SITE + '/videos/' },
          { '@type': 'ListItem', position: 3, name: v.t, item: canonical },
        ],
      },
      WEBSITE_LD,
      PERSON_LD,
    ],
  };

  const facts = [];
  facts.push(`<div><dt>القسم</dt><dd><a href="/#videos">${esc(catLabel)}</a></dd></div>`);
  if (v.d) facts.push(`<div><dt>المدة</dt><dd>${esc(v.d)}</dd></div>`);
  if (v.dt) facts.push(`<div><dt>تاريخ النشر</dt><dd>${esc(arDate(v.dt))}</dd></div>`);
  if (v.v) facts.push(`<div><dt>المشاهدات</dt><dd>${esc(fmtViews(v.v))}</dd></div>`);
  if (v.l) facts.push(`<div><dt>النوع</dt><dd>بث مباشر</dd></div>`);
  for (const p of pls) facts.push(`<div><dt>قايمة تشغيل</dt><dd><a href="/playlists/${esc(p.id)}.html">${esc(p.name)}</a></dd></div>`);

  const related = (ctx.byCat[v.c] || []).filter((x) => x.id !== v.id).slice(0, 6);
  const relHtml = related.length
    ? `<section class="vpage-related">
      <h2>فيديوهات تانية في ${esc(catLabel)}</h2>
      <ul>${related.map((r) => `<li><a href="/videos/${r.id}.html">${esc(r.t)}</a>${r.d ? ` <span>${esc(r.d)}</span>` : ''}</li>`).join('')}</ul>
    </section>`
    : '';

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc.slice(0, 300))}">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="video.other">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:locale" content="ar_EG">
<meta property="og:url" content="${canonical}">
<meta property="og:title" content="${esc(v.t)}">
<meta property="og:description" content="${esc(desc.slice(0, 200))}">
<meta property="og:image" content="${thumb}">
<meta property="og:video" content="https://www.youtube.com/watch?v=${v.id}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(v.t)}">
<meta name="twitter:description" content="${esc(desc.slice(0, 200))}">
<meta name="twitter:image" content="${thumb}">
${HEAD_ICONS}
<script type="application/ld+json">
${JSON.stringify(ld, null, 2)}
</script>
<!-- visitor counter: GoatCounter -->
<script data-goatcounter="https://mralva9.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>
</head>
<body>
<a class="skip" href="#main">تخطَّ إلى المحتوى</a>
${HEADER}
<main id="main" class="wrap vpage">
  <nav class="crumbs" aria-label="مسار التنقل">
    <a href="/">${SITE_NAME}</a> <span aria-hidden="true">/</span>
    <a href="/videos/">كل الفيديوهات</a> <span aria-hidden="true">/</span>
    <span>${esc(catLabel)}</span>
  </nav>
  <article class="vpage-main">
    <div class="vpage-media">
      <div class="frame vplayer">
        <iframe src="https://www.youtube-nocookie.com/embed/${v.id}" title="${esc(v.t)}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
      </div>
      <a class="btn btn-solid" href="https://www.youtube.com/watch?v=${v.id}" target="_blank" rel="noopener">اتفرج عليه على يوتيوب</a>
    </div>
    <div class="vpage-copy">
      <h1>${esc(v.t)}</h1>
      <dl class="vfacts">${facts.join('')}</dl>
      <p class="vdesc">${esc(desc)}</p>
      <p class="vnote">المحتوى للتوعية والتثقيف فقط، وليس توصية بالشراء أو البيع.</p>
    </div>
  </article>
  ${relHtml}
  <p class="vpage-back"><a href="/videos/">كل صفحات الفيديوهات</a> · <a href="/">الرئيسية</a></p>
</main>
${FOOTER}
</body>
</html>
`;
}

function hubPage(ctx) {
  const { videos, cats, byCat } = ctx;
  const canonical = `${SITE}/videos/`;
  const sections = cats.map((c) => {
    const list = byCat[c.id] || [];
    if (!list.length) return '';
    return `<section class="hub-cat">
      <h2>${esc(c.label)} <span class="hub-count">${list.length} فيديو</span></h2>
      <p>${esc(CAT_DESC[c.id] || '')}</p>
      <ul>${list.map((v) => `<li><a href="/videos/${v.id}.html">${esc(v.t)}</a>${v.dt ? ` <span>${esc(arDate(v.dt))}</span>` : ''}</li>`).join('')}</ul>
    </section>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>كل فيديوهات مستر ألفا (${videos.length}) — فهرس بالموضوع | ${SITE_NAME}</title>
<meta name="description" content="فهرس كامل لفيديوهات قناة مستر ألفا (Mr Alva) عن الاستثمار والبورصة المصرية: ${videos.length} فيديو مرتبة بالموضوع، كل واحد بصفحة فيها عنوانه ومدته وتاريخ نشره.">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="index,follow">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:url" content="${canonical}">
<meta property="og:title" content="كل فيديوهات مستر ألفا — فهرس بالموضوع">
<meta property="og:description" content="فهرس كامل لفيديوهات مستر ألفا (Mr Alva) مرتبة بالموضوع.">
<meta property="og:image" content="${SITE}/assets/img/og-cover.png">
${HEAD_ICONS}
<script type="application/ld+json">
${JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': canonical,
        url: canonical,
        name: 'كل فيديوهات مستر ألفا (Mr Alva)',
        description: `فهرس كامل لفيديوهات قناة مستر ألفا عن الاستثمار والبورصة المصرية: ${videos.length} فيديو مرتبة بالموضوع.`,
        inLanguage: 'ar',
        isPartOf: { '@id': SITE + '/#website' },
        about: { '@id': SITE + '/#person' },
        author: { '@id': SITE + '/#person' },
      },
      WEBSITE_LD,
      PERSON_LD,
    ],
  }, null, 2)}
</script>
<!-- visitor counter: GoatCounter -->
<script data-goatcounter="https://mralva9.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>
</head>
<body>
<a class="skip" href="#main">تخطَّ إلى المحتوى</a>
${HEADER}
<main id="main" class="wrap vpage">
  <nav class="crumbs" aria-label="مسار التنقل"><a href="/">${SITE_NAME}</a> <span aria-hidden="true">/</span> <span>كل الفيديوهات</span></nav>
  <h1>كل فيديوهات مستر ألفا</h1>
  <p class="vdesc">${videos.length} فيديو عن الاستثمار والبورصة المصرية، مرتبة بالموضوع. كل فيديو ليه صفحة فيها عنوانه، مدته، تاريخ نشره، والقايمة اللي هو جزء منها.</p>
${sections}
  <p class="vpage-back"><a href="/">الرئيسية</a></p>
</main>
${FOOTER}
</body>
</html>
`;
}

/* ---------- صفحة قايمة تشغيل ----------
   صفحة HTML مستقلة لكل قايمة: اسم القايمة، عدد الفيديوهات، وكروت فيها الغلاف والمدة
   والمشاهدات، وكل فيديو بيتشغل جوه الموقع بنفس مشغل الصفحة الرئيسية. */
const COURSE_PLAYLIST = 'PLttY6nbKwy2T4HndAxPFlNTAbwhwjKJW2';
const PLAY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13l11-6.5z"/></svg>';

function playlistPage(p, ctx) {
  const { byIdAll, playlists, thumbs, shortThumbs } = ctx;
  const list = (p.vids || []).map((id) => byIdAll[id]).filter(Boolean);
  const canonical = `${SITE}/playlists/${p.id}.html`;
  const name = p.name;
  const count = list.length;
  /* الشورتس: صورتها المحلية فاضية، فبناخد فريم يوتيوب العمودي (oar2) وبعده hqdefault */
  const thumbOf = (v) => {
    if (v.short) return `https://i.ytimg.com/vi/${v.id}/oar2.jpg`;
    return ((thumbs && thumbs.has(v.id)) ? `${SITE}/assets/thumbs/${v.id}.webp` : `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`);
  };
  const cover = count ? thumbOf(list[0]) : `${SITE}/assets/img/og-cover.png`;
  const desc = `قايمة تشغيل «${name}» من قناة ${SITE_NAME}: ${count} فيديو عن الاستثمار والبورصة المصرية، كل فيديو بمدته ومشاهداته وبيتشغل هنا على الموقع.`;

  const cards = list.map((v) => {
    const isShort = !!v.short;
    const href = isShort ? `https://www.youtube.com/shorts/${esc(v.id)}` : `/videos/${esc(v.id)}.html`;
    const extra = isShort ? ' target="_blank" rel="noopener"' : '';
    const badge = isShort ? '<span class="dur">شورت</span>' : (v.d ? `<span class="dur">${esc(v.d)}</span>` : '');
    const meta = `${v.v ? `<span>${esc(fmtViews(v.v))}</span>` : ''}${v.v && v.dt ? '<span class="dot"></span>' : ''}${v.dt ? `<span>${esc(arDate(v.dt))}</span>` : ''}`;
    return `      <article class="card${isShort ? ' pl-short' : ''}">
        <div class="thumb pl-play${isShort ? ' is-short' : ''}" data-vid="${esc(v.id)}" data-title="${esc(v.t)}" role="button" tabindex="0" aria-label="شغّل: ${esc(v.t)}">
          <img src="${thumbOf(v)}"${isShort ? ` onerror="this.onerror=null;this.src='https://i.ytimg.com/vi/${esc(v.id)}/hqdefault.jpg'"` : ''} alt="غلاف ${isShort ? 'شورت' : 'فيديو'}: ${esc(v.t)}" width="480" height="270" loading="lazy" decoding="async">
          ${badge}
          <span class="play"><i>${PLAY_ICON}</i></span>
        </div>
        <div class="card-body">
          <h3 class="card-title"><a href="${href}"${extra}>${esc(v.t)}</a></h3>
          <p class="card-meta">${meta}</p>
        </div>
      </article>`;
  }).join('\n');

  const others = playlists.filter((x) => x.id !== p.id).slice(0, 8);
  const othersHtml = others.length
    ? `<section class="vpage-related">
      <h2>قوايم تشغيل تانية</h2>
      <ul>${others.map((o) => `<li><a href="/playlists/${esc(o.id)}.html">${esc(o.name)}</a> <span>${(o.vids || []).length} فيديو</span></li>`).join('')}</ul>
    </section>`
    : '';
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': canonical,
        name: name,
        description: desc,
        url: canonical,
        inLanguage: 'ar',
        isPartOf: { '@id': SITE + '/#website' },
        about: { '@id': SITE + '/#person' },
        author: { '@id': SITE + '/#person' },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: count,
          itemListElement: list.map((v, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            url: v.short ? `https://www.youtube.com/shorts/${v.id}` : `${SITE}/videos/${v.id}.html`,
            name: v.t,
          })),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE_NAME, item: SITE + '/' },
          { '@type': 'ListItem', position: 2, name: 'قوايم التشغيل', item: SITE + '/#playlists' },
          { '@type': 'ListItem', position: 3, name: name, item: canonical },
        ],
      },
      WEBSITE_LD,
      PERSON_LD,
    ],
  };

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)} — قايمة تشغيل (${count} فيديو) | ${SITE_NAME}</title>
<meta name="description" content="${esc(desc.slice(0, 300))}">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:locale" content="ar_EG">
<meta property="og:url" content="${canonical}">
<meta property="og:title" content="${esc(name)}">
<meta property="og:description" content="${esc(desc.slice(0, 200))}">
<meta property="og:image" content="${cover}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(name)}">
<meta name="twitter:description" content="${esc(desc.slice(0, 200))}">
<meta name="twitter:image" content="${cover}">
${HEAD_ICONS}
<script type="application/ld+json">
${JSON.stringify(ld, null, 2)}
</script>
<!-- visitor counter: GoatCounter -->
<script data-goatcounter="https://mralva9.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>
</head>
<body>
<a class="skip" href="#main">تخطَّ إلى المحتوى</a>
${HEADER}
<main id="main" class="wrap vpage">
  <nav class="crumbs" aria-label="مسار التنقل">
    <a href="/">${SITE_NAME}</a> <span aria-hidden="true">/</span>
    <a href="/#playlists">قوايم التشغيل</a> <span aria-hidden="true">/</span>
    <span>${esc(name)}</span>
  </nav>
  <div class="pl-detail-head">
    <div>
      <h1>${esc(name)}</h1>
      <p>${count} فيديو في القايمة · قناة ${SITE_NAME}</p>
    </div>
    <a class="btn btn-outline btn-sm" href="${CHANNEL_URL}" target="_blank" rel="noopener">القناة على يوتيوب</a>
  </div>
  <p class="vdesc">${esc(desc)}</p>
  <div class="pl-detail">
    <div class="grid">
${cards}
    </div>
  </div>
  ${othersHtml}
  <p class="vpage-back"><a href="/#playlists">كل قوايم التشغيل</a> · <a href="/videos/">كل الفيديوهات</a> · <a href="/">الرئيسية</a></p>
</main>
${FOOTER}
<script>
(function () {
  function play(box) {
    var id = box.getAttribute('data-vid');
    if (!id) return;
    var frame = document.createElement('div');
    frame.className = 'frame' + (box.className.indexOf('is-short') !== -1 ? ' is-short' : '');
    var iframe = document.createElement('iframe');
    iframe.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0&modestbranding=1&playsinline=1';
    iframe.title = box.getAttribute('data-title') || 'فيديو';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    frame.appendChild(iframe);
    box.replaceWith(frame);
  }
  var boxes = document.querySelectorAll('.pl-play');
  for (var i = 0; i < boxes.length; i++) {
    boxes[i].addEventListener('click', function () { play(this); });
    boxes[i].addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(this); }
    });
  }})();
</script>
</body>
</html>
`;
}

/* ---------- نص ثابت جوه index.html ---------- */
function homeBlocks(ctx) {
  const { videos, shorts, playlists, cats, quotes, people } = ctx;

  const catIndex = `<details class="cat-index">
      <summary>المواضيع اللي بتغطيها القناة</summary>
      <ul>
${cats.map((c) => `        <li><a href="#videos">${esc(c.label)}</a> <span>${esc(CAT_DESC[c.id] || '')}</span></li>`).join('\n')}
      </ul>
    </details>`;

  const videoList = `<div class="seo-list">
      <h3>كل الفيديوهات (${videos.length})</h3>
      <ul>
${videos.map((v) => `        <li><a href="/videos/${v.id}.html">${esc(v.t)}</a>${v.d ? ` <span>${esc(v.d)}</span>` : ''}</li>`).join('\n')}
      </ul>
      <p><a href="/videos/">فهرس الفيديوهات بالموضوع</a></p>
    </div>`;

  const shortList = `<div class="seo-list">
      <h3>الشورتس (${shorts.length})</h3>
      <ul>
${shorts.slice(0, 60).map((s) => `        <li><a href="https://www.youtube.com/shorts/${s.id}" rel="noopener">${esc(s.t)}</a></li>`).join('\n')}
      </ul>
    </div>`;

  const plList = `<div class="seo-list">
      <h3>قوايم التشغيل (${playlists.length})</h3>
      <ul>
${playlists.map((p) => `        <li><a href="/playlists/${p.id}.html">${esc(p.name)}</a> <span>${(p.vids && p.vids.length) || p.count || 0} فيديو</span></li>`).join('\n')}
      </ul>
    </div>`;

  const quoteCards = todayQuotes(quotes).map((q) => {
    const person = people[q.e] || {};
    const avatar = person.img
      ? `<span class="avatar"><img src="/assets/img/people/${esc(person.img)}.webp" alt="" width="40" height="40" loading="lazy" decoding="async"></span>`
      : `<span class="avatar avatar-ini" aria-hidden="true">${esc(person.ini || '')}</span>`;
    return `      <article class="quote">
        <p>«${esc(q.t)}»</p>
        <footer>${avatar}<span class="by-names"><span class="by-ar">${esc(q.a)}</span><span class="by-en">${esc(q.e)}</span></span></footer>
      </article>`;
  }).join('\n');

  return { catIndex, videoList, shortList, plList, quoteCards };
}

/* ---------- sitemap ---------- */
function sitemap(videos, playlists, stocks) {
  const urls = [];
  urls.push({ loc: SITE + '/', lastmod: BUILD_DATE, changefreq: 'daily', priority: '1.0' });
  urls.push({ loc: SITE + '/videos/', lastmod: BUILD_DATE, changefreq: 'weekly', priority: '0.9' });
  urls.push({ loc: SITE + '/credits.html', lastmod: BUILD_DATE, changefreq: 'yearly', priority: '0.2' });
  urls.push({ loc: SITE + '/stocks/', lastmod: BUILD_DATE, changefreq: 'weekly', priority: '0.9' });
  for (const st of stocks || []) {
    urls.push({ loc: `${SITE}/stocks/${st.slug}.html`, lastmod: st.dt || BUILD_DATE, changefreq: 'monthly', priority: '0.8' });
  }
  for (const p of playlists || []) {
    urls.push({ loc: `${SITE}/playlists/${p.id}.html`, lastmod: p.lastmod || BUILD_DATE, changefreq: 'weekly', priority: '0.7' });
  }
  for (const v of videos) {
    urls.push({ loc: `${SITE}/videos/${v.id}.html`, lastmod: v.dt || BUILD_DATE, changefreq: 'monthly', priority: '0.8' });
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`).join('\n')}
</urlset>
`;
}

/* ---------- صفحات الأسهم ----------
   صفحة لكل سهم عنده فيديو تحليل على قناة الألفا. كل رقم في الصفحة منقول
   من وصف فيديو التحليل نفسه — مفيش رقم من عندنا. */
const ANALYSIS_CHANNEL = 'https://www.youtube.com/@alva_9';

function stockPage(st, all) {
  const canonical = `${SITE}/stocks/${st.slug}.html`;
  const title = `تحليل سهم ${st.name} (${st.ticker}) — الأرقام والفيديو | ${SITE_NAME}`;
  const desc = st.lead;
  const videoUrl = `https://www.youtube.com/watch?v=${st.video}`;
  const others = all.filter((x) => x.slug !== st.slug);

  const facts = [];
  facts.push(`<div><dt>السهم</dt><dd>${esc(st.name)} — ${esc(st.ticker)}</dd></div>`);
  if (st.sector) facts.push(`<div><dt>القطاع</dt><dd>${esc(st.sector)}</dd></div>`);
  facts.push(`<div><dt>تاريخ التحليل</dt><dd>${esc(arDate(st.dt))}</dd></div>`);
  if (st.dur) facts.push(`<div><dt>مدة الفيديو</dt><dd>${esc(st.dur)}</dd></div>`);
  facts.push(`<div><dt>القناة</dt><dd><a href="${ANALYSIS_CHANNEL}" target="_blank" rel="noopener">الألفا | Alva</a></dd></div>`);

  const numsHtml = (st.numbers && st.numbers.length)
    ? `<section class="vpage-related">
      <h2>الأرقام اللي في التحليل</h2>
      <ul>${st.numbers.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
      <p class="vnote">الأرقام دي زي ما هي مكتوبة في وصف فيديو التحليل على قناة الألفا، المنشور في ${esc(arDate(st.dt))} — <a href="${videoUrl}" target="_blank" rel="noopener">الفيديو</a>.</p>
    </section>`
    : `<section class="vpage-related">
      <h2>الأرقام</h2>
      <p class="vdesc">الفيديو ده مبني على أرقام الشركة، ومفيش أرقام مكتوبة في وصفه. الأرقام كلها جوّه الفيديو نفسه.</p>
      <p class="vnote">مش بنكتب رقم مش منشور في التحليل — عشان كده الصفحة دي مافيهاش أرقام.</p>
    </section>`;

  const topicsHtml = (st.topics && st.topics.length)
    ? `<section class="vpage-related">
      <h2>اللي الفيديو بيغطيه</h2>
      <ul>${st.topics.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    </section>`
    : '';

  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'VideoObject',
        '@id': canonical + '#video',
        name: st.vtitle || `تحليل سهم ${st.name}`,
        description: desc,
        thumbnailUrl: [thumbUrl(st.video)],
        uploadDate: (st.dt || BUILD_DATE) + 'T00:00:00+02:00',
        ...(st.dur ? { duration: isoDuration(st.dur) } : {}),
        url: videoUrl,
        embedUrl: `https://www.youtube-nocookie.com/embed/${st.video}`,
        inLanguage: 'ar',
        isPartOf: { '@id': SITE + '/#website' },
        publisher: { '@id': SITE + '/#person' },
        author: { '@id': SITE + '/#person' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE_NAME, item: SITE + '/' },
          { '@type': 'ListItem', position: 2, name: 'تحليل الأسهم', item: SITE + '/stocks/' },
          { '@type': 'ListItem', position: 3, name: `تحليل سهم ${st.name}`, item: canonical },
        ],
      },
      WEBSITE_LD,
      PERSON_LD,
    ],
  };

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc.slice(0, 300))}">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="video.other">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:locale" content="ar_EG">
<meta property="og:url" content="${canonical}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc.slice(0, 200))}">
<meta property="og:image" content="${thumbUrl(st.video)}">
<meta property="og:video" content="${videoUrl}">
<meta name="twitter:card" content="summary_large_image">
${HEAD_ICONS}
<script type="application/ld+json">
${JSON.stringify(ld, null, 2)}
</script>
<!-- visitor counter: GoatCounter -->
<script data-goatcounter="https://mralva9.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>
</head>
<body>
<a class="skip" href="#main">تخطَّ إلى المحتوى</a>
${HEADER}
<main id="main" class="wrap vpage">
  <nav class="crumbs" aria-label="مسار التنقل">
    <a href="/">${SITE_NAME}</a> <span aria-hidden="true">/</span>
    <a href="/stocks/">تحليل الأسهم</a> <span aria-hidden="true">/</span>
    <span>${esc(st.name)}</span>
  </nav>
  <article class="vpage-main">
    <div class="vpage-media">
      <div class="frame vplayer">
        <iframe src="https://www.youtube-nocookie.com/embed/${st.video}" title="${esc(st.vtitle || st.name)}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
      </div>
      <a class="btn btn-solid" href="${videoUrl}" target="_blank" rel="noopener">اتفرج عليه على يوتيوب</a>
    </div>
    <div class="vpage-copy">
      <h1>تحليل سهم ${esc(st.name)}</h1>
      <dl class="vfacts">${facts.join('')}</dl>
      <p class="vdesc">${esc(desc)}</p>
      <p class="vnote">المحتوى للتوعية والتثقيف فقط، وليس توصية بالشراء أو البيع.</p>
    </div>
  </article>
  ${numsHtml}
  ${topicsHtml}
  <section class="vpage-related">
    <h2>تحليلات أسهم تانية على القناة</h2>
    <ul>${others.map((o) => `<li><a href="/stocks/${esc(o.slug)}.html">تحليل سهم ${esc(o.name)}</a> <span>${esc(o.ticker)}</span></li>`).join('')}</ul>
  </section>
  <p class="vpage-back"><a href="/stocks/">كل تحليلات الأسهم</a> · <a href="/videos/">كل الفيديوهات</a> · <a href="/">الرئيسية</a></p>
</main>
${FOOTER}
</body>
</html>
`;
}

function stocksIndex(stocks) {
  const canonical = `${SITE}/stocks/`;
  const cards = stocks.map((st) => `      <article class="card">
        <div class="card-body">
          <h3 class="card-title"><a href="/stocks/${esc(st.slug)}.html">تحليل سهم ${esc(st.name)}</a></h3>
          <p class="card-meta"><span>${esc(st.ticker)}</span><span class="dot"></span><span>${esc(arDate(st.dt))}</span></p>
        </div>
      </article>`).join('\n');
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': canonical,
        url: canonical,
        name: 'تحليل الأسهم المصرية',
        description: `تحليل أسهم البورصة المصرية على قناة الألفا: ${stocks.length} سهم، لكل سهم صفحة فيها الفيديو والأرقام.`,
        inLanguage: 'ar',
        isPartOf: { '@id': SITE + '/#website' },
        about: { '@id': SITE + '/#person' },
        author: { '@id': SITE + '/#person' },
      },
      WEBSITE_LD,
      PERSON_LD,
    ],
  };
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>تحليل الأسهم المصرية — ${stocks.length} سهم بالأرقام والفيديو | ${SITE_NAME}</title>
<meta name="description" content="تحليل أسهم البورصة المصرية على قناة الألفا: ${stocks.length} أسهم، لكل سهم صفحة فيها فيديو التحليل والأرقام اللي فيه. الاستثمار والبورصة المصرية مع مستر ألفا.">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:locale" content="ar_EG">
<meta property="og:url" content="${canonical}">
<meta property="og:title" content="تحليل الأسهم المصرية | ${SITE_NAME}">
<meta property="og:image" content="${SITE}/assets/img/og-cover.png">
${HEAD_ICONS}
<script type="application/ld+json">
${JSON.stringify(ld, null, 2)}
</script>
<!-- visitor counter: GoatCounter -->
<script data-goatcounter="https://mralva9.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>
</head>
<body>
<a class="skip" href="#main">تخطَّ إلى المحتوى</a>
${HEADER}
<main id="main" class="wrap vpage">
  <nav class="crumbs" aria-label="مسار التنقل"><a href="/">${SITE_NAME}</a> <span aria-hidden="true">/</span> <span>تحليل الأسهم</span></nav>
  <h1>تحليل الأسهم المصرية</h1>
  <p class="vdesc">${stocks.length} أسهم من البورصة المصرية، لكل واحد فيديو تحليل على قناة <a href="${ANALYSIS_CHANNEL}" target="_blank" rel="noopener">الألفا | Alva</a> وصفحة هنا فيها الفيديو والأرقام اللي في التحليل.</p>
  <div class="grid">
${cards}
  </div>
  <p class="vpage-back"><a href="/videos/">كل الفيديوهات</a> · <a href="/">الرئيسية</a></p>
</main>
${FOOTER}
</body>
</html>
`;
}

/* ---------- سايت ماب الفيديوهات ----------
   ملف منفصل بمدخل video:video لكل فيديو: صورة الغلاف والمدة وتاريخ النشر والمشغل.
   ده اللي جوجل بيقرا منه صفحات الفيديو وصورها. */
function videoSitemap(videos, cats, vidToPlaylists, playlists) {
  const entries = videos.map((v) => {
    const pls = (vidToPlaylists[v.id] || []).map((pid) => playlists.find((p) => p.id === pid)).filter(Boolean);
    const desc = videoDescription(v, cats, pls.map((p) => p.name)).slice(0, 1800);
    const secs = durSeconds(v.d);
    return `  <url>
    <loc>${SITE}/videos/${v.id}.html</loc>
    ${v.dt ? `<lastmod>${v.dt}</lastmod>` : ''}
    <video:video>
      <video:thumbnail_loc>${thumbUrl(v.id)}</video:thumbnail_loc>
      <video:title>${esc(v.t)}</video:title>
      <video:description>${esc(desc)}</video:description>
      <video:player_loc>https://www.youtube.com/embed/${v.id}</video:player_loc>
      ${secs ? `<video:duration>${secs}</video:duration>` : ''}
      ${v.dt ? `<video:publication_date>${v.dt}T00:00:00+02:00</video:publication_date>` : ''}
      <video:family_friendly>yes</video:family_friendly>
      <video:live>no</video:live>
    </video:video>
  </url>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${entries}
</urlset>
`;
}

function sitemapIndex() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap>
    <loc>${SITE}/sitemap.xml</loc>
    <lastmod>${BUILD_DATE}</lastmod>
  </sitemap>
  <sitemap>
    <loc>${SITE}/sitemap-videos.xml</loc>
    <lastmod>${BUILD_DATE}</lastmod>
  </sitemap>
</sitemapindex>
`;
}

async function readStocks() {
  try {
    const j = JSON.parse(await readFile(path.join(ROOT, 'data/stocks.json'), 'utf8'));
    return (j.stocks || []).filter((x) => x && x.slug && x.video)
      .sort((a, b) => String(b.dt || '').localeCompare(String(a.dt || '')));
  } catch (e) { return []; }
}

/* ---------- main ---------- */
async function main() {
  const data = JSON.parse(await readFile(path.join(ROOT, 'data.json'), 'utf8'));
  const { quotes, people } = await readQuotes();
  try {
    const mx = JSON.parse(await readFile(path.join(ROOT, 'data/thumbs-maxres.json'), 'utf8'));
    MAXRES = new Set(Array.isArray(mx.ids) ? mx.ids : []);
  } catch (e) { MAXRES = new Set(); }
  try {
    const vd = JSON.parse(await readFile(path.join(ROOT, 'data/video-dates.json'), 'utf8'));
    VIDEO_DATES = vd.dates || {};
  } catch (e) { VIDEO_DATES = {}; }

  const videos = (data.videos || []).slice();
  /* تواريخ النشر: خلاصة يوتيوب فيها آخر ١٥ فيديو بس، فالباقي بيتاخد من data/video-dates.json
     عشان uploadDate ما يتغيرش كل يوم (ده كان بيقول لجوجل إن كل الفيديوهات جديدة). */
  for (const v of videos) if (!v.dt && VIDEO_DATES[v.id]) v.dt = VIDEO_DATES[v.id];
  const shorts = (data.shorts || []).slice();
  /* المتاح بس: فيديوهات وشورتس. أي حاجة مش موجودة في data.json (أعضاء/خاص) مش بتتحسب */
  const publicIds = new Set([...videos.map((v) => v.id), ...shorts.map((s) => s.id)]);
  const byId = {};
  for (const v of videos) byId[v.id] = v;
  const byIdAll = {};
  for (const v of videos) byIdAll[v.id] = v;
  for (const s of shorts) byIdAll[s.id] = { ...s, short: true };
  const playlists = (data.playlists || []).map((p) => ({
    ...p,
    name: p.name || p.t || '',
    count: p.count || p.n || (p.vids ? p.vids.length : 0),
  }))
    /* الفيديوهات المتاحة بس: أي فيديو مش في data.json (أعضاء/خاص) بيتشال من الصفحة */
    .map((p) => ({ ...p, vids: (p.vids || []).filter((id) => publicIds.has(id)) }))
    .filter((p) => p.vids.length > 0)
    .map((p) => ({ ...p, count: p.vids.length }))
    /* الكورس الأول، وبعدين الأكبر عدد فيديوهات */
    .sort((a, b) => {
      if (a.id === COURSE_PLAYLIST) return -1;
      if (b.id === COURSE_PLAYLIST) return 1;
      return (b.vids.length - a.vids.length) || String(a.name).localeCompare(String(b.name), 'ar');
    });
  for (const p of playlists) {
    const dates = p.vids.map((id) => byId[id] && byId[id].dt).filter(Boolean).sort();
    p.lastmod = dates.length ? dates[dates.length - 1] : BUILD_DATE;
  }
  const catsFromData = (data.meta && data.meta.cats) || [];
  const cats = catsFromData.length ? catsFromData : CATS.map(([id, label]) => ({ id, label }));

  const byCat = {};
  for (const v of videos) (byCat[v.c] = byCat[v.c] || []).push(v);

  const vidToPlaylists = {};
  for (const p of playlists) {
    for (const id of p.vids || []) (vidToPlaylists[id] = vidToPlaylists[id] || []).push(p.id);
  }

  const coversMade = await ensureCovers(playlists, videos);

  let thumbs = new Set();
  try {
    thumbs = new Set((await readdir(path.join(ROOT, 'assets/thumbs'))).map((f) => f.replace(/\.webp$/, '')));
  } catch (e) { /* الفولدر مش موجود، كله هيستخدم صور يوتيوب */ }
  let shortThumbs = new Set();
  try {
    shortThumbs = new Set((await readdir(path.join(ROOT, 'assets/shorts'))).map((f) => f.replace(/\.webp$/, '')));
  } catch (e) { /* مفيش صور شورتس محلية */ }

  const ctx = { videos, shorts, playlists, cats, byCat, vidToPlaylists, quotes, people, thumbs, byId, byIdAll, shortThumbs };

  // صفحات الفيديوهات
  const dir = path.join(ROOT, 'videos');
  await mkdir(dir, { recursive: true });
  for (const v of videos) {
    await writeFile(path.join(dir, `${v.id}.html`), videoPage(v, ctx), 'utf8');
  }
  await writeFile(path.join(dir, 'index.html'), hubPage(ctx), 'utf8');

  // صفحات قوايم التشغيل
  const plDir = path.join(ROOT, 'playlists');
  await mkdir(plDir, { recursive: true });
  const keep = new Set(playlists.map((p) => p.id + '.html'));
  for (const p of playlists) {
    await writeFile(path.join(plDir, p.id + '.html'), playlistPage(p, ctx), 'utf8');
  }
  try {
    for (const f of await readdir(plDir)) {
      if (f.endsWith('.html') && !keep.has(f)) await unlink(path.join(plDir, f));
    }
  } catch (e) { /* الفولدر جديد */ }

  /* صفحات الأسهم: صفحة لكل سهم + صفحة فهرس */
  const stocks = await readStocks();
  if (stocks.length) {
    const stDir = path.join(ROOT, 'stocks');
    await mkdir(stDir, { recursive: true });
    for (const st of stocks) {
      await writeFile(path.join(stDir, st.slug + '.html'), stockPage(st, stocks), 'utf8');
    }
    await writeFile(path.join(stDir, 'index.html'), stocksIndex(stocks), 'utf8');
  }

  // نص ثابت في index.html
  const homePath = path.join(ROOT, 'index.html');
  let home = await readFile(homePath, 'utf8');
  const blocks = homeBlocks(ctx);
  const swap = (name, html) => {
    const re = new RegExp(`<!--seo:${name}-->[\\s\\S]*?<!--/seo:${name}-->`);
    const marker = `<!--seo:${name}-->`;
    if (!re.test(home)) {
      console.warn('علامة ناقصة في index.html:', name);
      return;
    }
    home = home.replace(re, `${marker}\n${html}\n<!--/seo:${name}-->`);
  };
  swap('cat-index', blocks.catIndex);
  swap('videos', blocks.videoList);
  swap('shorts', blocks.shortList);
  swap('playlists', blocks.plList);
  swap('quotes', blocks.quoteCards);

  /* أرقام القناة في الهيرو: بتتكتب من data.meta لو موجودة */
  const compact = (n) => {
    const num = Number(String(n).replace(/[,\s]/g, ''));
    if (!num || Number.isNaN(num)) return '';
    if (num >= 1000000) return (num / 1000000).toFixed(1).replace(/\.0$/, '') + ' مليون';
    if (num >= 1000) return Math.round(num / 1000) + ' ألف';
    return String(num);
  };
  const meta = data.meta || {};
  if (meta.subscribers) {
    home = home.replace(/(<dt>مشترك<\/dt><dd>)[^<]*(<\/dd>)/, `$1${esc(meta.subscribers)}$2`);
  }
  const vc = compact(meta.views);
  if (vc) home = home.replace(/(<dt>مشاهدة<\/dt><dd>)[^<]*(<\/dd>)/, `$1${esc(vc)}$2`);
  if (videos.length) home = home.replace(/(<dd id="stat-count">)[^<]*(<\/dd>)/, `$1${videos.length}$2`);
  await writeFile(homePath, home, 'utf8');

  // sitemap
  await writeFile(path.join(ROOT, 'sitemap.xml'), sitemap(videos, playlists, stocks), 'utf8');
  await writeFile(path.join(ROOT, 'sitemap-videos.xml'), videoSitemap(videos, cats, vidToPlaylists, playlists), 'utf8');
  await writeFile(path.join(ROOT, 'sitemap-index.xml'), sitemapIndex(), 'utf8');

  console.log(`صفحات فيديوهات: ${videos.length}`);
  console.log(`صفحات قوايم تشغيل: ${playlists.length}`);
  console.log(`فهرس: videos/index.html`);
  console.log(`sitemap: ${videos.length + playlists.length + 3} رابط`);
  console.log(`صفحات أسهم: ${stocks.length} + فهرس`);
  console.log(`أغلفة قوايم اتعملت من صور الفيديوهات: ${coversMade}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

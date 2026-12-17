#!/usr/bin/env node
/**
 * يقرأ خلاصة RSS بتاعة القناة ويضيف أي فيديو جديد لملف الموقع.
 * يشتغل من GitHub Actions كل يوم، وممكن تشغله يدوي: node scripts/update-videos.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const CHANNEL_ID = 'UCA57sC0WGlhx-Em3Yi9o1Gw';
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const JS_FILE = path.join(ROOT, 'assets/js/videos.js');
const JSON_FILE = path.join(ROOT, 'videos.json');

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
  for (const [cat, words] of RULES) {
    if (words.some((w) => t.includes(norm(w)))) return cat;
  }
  if (APP_WORDS.some((w) => t.includes(w)) && !['صندوق', 'صناديق', 'الصندوق'].some((w) => t.includes(w))) return 'apps';
  if (FUND_WORDS.some((w) => t.includes(w))) return 'funds';
  if (MONEY_WORDS.some((w) => t.includes(w))) return 'money';
  if (BASICS_WORDS.some((w) => t.includes(w))) return 'basics';
  if (STOCKS_WORDS.some((w) => t.includes(w))) return 'stocks';
  return 'funds';
}

function unescapeXml(s) {
  return s
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseFeed(xml) {
  const out = [];
  const entries = xml.split('<entry>').slice(1);
  for (const raw of entries) {
    const entry = raw.split('</entry>')[0];
    const id = (entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1];
    const title = (entry.match(/<title>([\s\S]*?)<\/title>/) || [])[1];
    const published = (entry.match(/<published>([^<]+)<\/published>/) || [])[1];
    const link = (entry.match(/<link rel="alternate" href="([^"]+)"/) || [])[1] || '';
    const views = (entry.match(/<media:statistics views="(\d+)"/) || [])[1];
    if (!id || !title) continue;
    if (link.includes('/shorts/')) continue; // الشورتس مش جزء من مكتبة الفيديوهات
    out.push({
      id,
      title: unescapeXml(title).trim(),
      date: published ? published.slice(0, 10) : '',
      views: views ? Number(views) : 0,
    });
  }
  return out;
}

function readData(jsSource) {
  const start = jsSource.indexOf('window.VIDEOS = [');
  const end = jsSource.lastIndexOf('];');
  if (start === -1 || end === -1) throw new Error('مش لاقي window.VIDEOS في الملف');
  const body = jsSource.slice(start + 'window.VIDEOS = '.length, end + 1).replace(/,\s*\]$/, ']');
  return JSON.parse(body);
}

function writeData(items) {
  const meta = {
    channel: 'Mr_Alva',
    handle: '@mr_alva',
    channelId: CHANNEL_ID,
    subscribers: '9.63 ألف',
    views: '708,047',
    joined: '2020-04-26',
    generated: new Date().toISOString().slice(0, 10),
    cats: CATS.map(([id, label]) => ({ id, label })),
  };
  const lines = [];
  lines.push('/* بيانات فيديوهات قناة Mr_Alva — يتم تحديثها تلقائيًا من خلاصة RSS عبر GitHub Actions. */');
  lines.push('window.SITE_META = ' + JSON.stringify(meta, null, 2) + ';');
  lines.push('window.VIDEOS = [');
  lines.push(items.map((v) => '  ' + JSON.stringify(v)).join(',\n'));
  lines.push('];');
  return lines.join('\n') + '\n';
}

async function main() {
  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`, {
    headers: { 'user-agent': 'mr-alva-site-updater/1.0' },
  });
  if (!res.ok) throw new Error('فشل تحميل الخلاصة: ' + res.status);
  const feed = parseFeed(await res.text());
  if (!feed.length) throw new Error('الخلاصة رجعت فاضية');

  const source = await readFile(JS_FILE, 'utf8');
  const items = readData(source);
  const byId = new Map(items.map((v) => [v.id, v]));

  let added = 0;
  let touched = 0;
  for (const f of feed) {
    const existing = byId.get(f.id);
    if (existing) {
      if (f.views && existing.v !== f.views) {
        existing.v = f.views;
        touched++;
      }
      if (f.date && !existing.dt) existing.dt = f.date;
      continue;
    }
    const item = {
      id: f.id,
      t: f.title,
      c: classify(f.title),
      d: '',
      v: f.views,
      l: 0,
      dt: f.date,
      r: existsSync(path.join(ROOT, 'assets/thumbs', f.id + '.webp')) ? 0 : 1,
    };
    if (!item.r) delete item.r;
    items.push(item);
    byId.set(f.id, item);
    added++;
  }

  // الأحدث فوق: اللي معاه تاريخ ينزل الأول، والباقي بيفضل بترتيبه
  items.sort((a, b) => String(b.dt || '').localeCompare(String(a.dt || '')));

  await writeFile(JS_FILE, writeData(items), 'utf8');
  await writeFile(JSON_FILE, JSON.stringify(items, null, 1) + '\n', 'utf8');
  console.log(`فيديوهات: ${items.length} | جديد: ${added} | تحديث مشاهدات: ${touched}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

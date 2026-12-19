#!/usr/bin/env node
/**
 * بيحدّث أرقام الهيرو في index.html لوحدها: المشتركين، المشاهدات، وعدد الفيديوهات.
 *
 * ليه سكربت لوحده؟ عشان الأرقام دي بتتغير كل يوم، والفيديو الجديد مش بينزل كل يوم.
 * ففي اليوم اللي مفيش فيه فيديو جديد بنشغّل السكربت ده بس، وبيعدّل الأرقام في مكانها
 * من غير ما يلمس أي صفحة تانية ولا يعيد بناء الموقع كله.
 *
 * بيقرا الأرقام من data.json (اللي scripts/update-videos.mjs بيجيبها من يوتيوب).
 * لو الأرقام زي ما هي، مفيش تغيير في الملف.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const HOME = path.join(ROOT, 'index.html');
const DATA = path.join(ROOT, 'data.json');

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* 710872 -> "711 ألف"، 1250000 -> "1.3 مليون" — نفس شكل الأرقام المكتوب في الصفحة */
function compact(n) {
  const num = Number(String(n).replace(/[,\s]/g, ''));
  if (!num || Number.isNaN(num)) return '';
  if (num >= 1000000) return (num / 1000000).toFixed(1).replace(/\.0$/, '') + ' مليون';
  if (num >= 1000) return Math.round(num / 1000) + ' ألف';
  return String(num);
}

async function main() {
  const data = JSON.parse(await readFile(DATA, 'utf8'));
  const meta = data.meta || {};
  let home = await readFile(HOME, 'utf8');
  const before = home;

  if (meta.subscribers) {
    home = home.replace(/(<dt>مشترك<\/dt><dd>)[^<]*(<\/dd>)/, `$1${esc(meta.subscribers)}$2`);
  }
  const views = compact(meta.views);
  if (views) {
    home = home.replace(/(<dt>مشاهدة<\/dt><dd>)[^<]*(<\/dd>)/, `$1${esc(views)}$2`);
  }
  const count = (data.videos || []).length;
  if (count) {
    home = home.replace(/(<dd id="stat-count">)[^<]*(<\/dd>)/, `$1${count}$2`);
  }

  if (home === before) {
    console.log('أرقام الهيرو زي ما هي — مفيش تغيير');
    return;
  }
  await writeFile(HOME, home, 'utf8');
  console.log(`أرقام الهيرو اتحدثت: ${meta.subscribers || '?'} مشترك، ${views || '?'} مشاهدة، ${count} فيديو`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

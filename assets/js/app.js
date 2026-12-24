(function () {
  'use strict';

  var VIDEOS = window.VIDEOS || [];
  var SHORTS = window.SHORTS || [];
  var PLAYLISTS = window.PLAYLISTS || [];
  var EXTRA = window.EXTRA || {};
  var META = window.SITE_META || { cats: [] };

  var PAGE = 3;
  var SPAGE = 4;
  var PPL = 3;
  var CAP = 24;

  var state = { cat: 'all', q: '', shown: PAGE, sShown: SPAGE, pShown: PPL, open: null };
  var shortsExpanded = false;

  var el = {
    grid: document.getElementById('grid'),
    filters: document.getElementById('filters'),
    more: document.getElementById('more'),
    shortsGrid: document.getElementById('shorts-grid'),
    shortsMore: document.getElementById('shorts-more'),
    plGrid: document.getElementById('pl-grid'),
    plMore: document.getElementById('pl-more'),
    quotesGrid: document.getElementById('quotes-grid'),
    quotesDate: document.getElementById('quotes-date'),
    plDetail: document.getElementById('pl-detail'),
    results: document.getElementById('results'),
    browseMain: document.getElementById('browse-main'),
    search: document.getElementById('q'),
    searchWrap: document.getElementById('search-wrap'),
    searchClear: document.getElementById('q-clear'),
    videosCount: document.getElementById('videos-count'),
    shortsCount: document.getElementById('shorts-count'),
    playlistsCount: document.getElementById('playlists-count'),
    statCount: document.getElementById('stat-count'),
    themeToggle: document.getElementById('theme-toggle'),
    year: document.getElementById('year')
  };

  /* ---------------- helpers ---------------- */
  function norm(s) {
    return String(s || '')
      .replace(/[\u064B-\u0652\u0670\u0640\u200f\u200e]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function trimNum(n) { return n.toFixed(1).replace(/\.0$/, ''); }

  function fmtNum(n) {
    if (!n) return '';
    if (n >= 1000000) return trimNum(n / 1000000) + ' مليون';
    if (n >= 1000) return trimNum(n / 1000) + ' ألف';
    return String(n);
  }

  function fmtViews(n) {
    var s = fmtNum(n);
    return s ? s + ' مشاهدة' : '';
  }

  function catLabel(id) {
    for (var i = 0; i < META.cats.length; i++) {
      if (META.cats[i].id === id) return META.cats[i].label;
    }
    return '';
  }

  function byId(list) {
    var m = {};
    for (var i = 0; i < list.length; i++) m[list[i].id] = list[i];
    return m;
  }

  var vidMap = byId(VIDEOS);

  function videoInfo(id) {
    if (vidMap[id]) return vidMap[id];
    var e = EXTRA[id];
    return e ? { id: id, t: e.t, d: e.d, v: 0, c: '' } : { id: id, t: '', d: '', v: 0, c: '' };
  }

  /* ---------------- theme ---------------- */
  function theme() { return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
  function syncToggle() {
    var dark = theme() === 'dark';
    if (el.themeToggle) {
      el.themeToggle.setAttribute('aria-pressed', dark ? 'true' : 'false');
      el.themeToggle.setAttribute('aria-label', dark ? 'تبديل الوضع النهاري' : 'تبديل الوضع الليلي');
      el.themeToggle.title = dark ? 'الوضع النهاري' : 'الوضع الليلي';
    }
  }
  if (el.themeToggle) {
    el.themeToggle.addEventListener('click', function () {
      var next = theme() === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('mr-alva-theme', next); } catch (e) {}
      syncToggle();
    });
  }
  syncToggle();
  if (el.year) el.year.textContent = String(new Date().getFullYear());
  if (el.statCount) el.statCount.textContent = String(VIDEOS.length);
  if (el.videosCount) el.videosCount.textContent = VIDEOS.length + ' فيديو';
  if (el.shortsCount) el.shortsCount.textContent = SHORTS.length + ' شورت';
  if (el.playlistsCount) el.playlistsCount.textContent = PLAYLISTS.length + ' قايمة';

  /* ---------------- media cards ---------------- */
  var PLAY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13l11-6.5z"/></svg>';

  function thumbImg(id, dir) {
    var img = document.createElement('img');
    var local = 'assets/' + dir + '/' + id + '.webp';
    var remote = dir === 'shorts'
      ? 'https://i.ytimg.com/vi/' + id + '/frame0.jpg'
      : 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
    img.src = local;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', function () {
      if (img.src !== remote) { img.src = remote; return; }
      img.remove();
    });
    return img;
  }

  /* غلاف قايمة التشغيل: الملف المحلي، ولو مش موجود أو فشل بيتحول لصورة أول فيديو
     في القايمة بدل ما يظهر مربع مكسور. */
  function playlistCover(p) {
    var vids = p.vids || [];
    var first = '';
    for (var i = 0; i < vids.length; i++) {
      if (vidMap[vids[i]] || EXTRA[vids[i]]) { first = vids[i]; break; }
    }
    if (!first && vids.length) first = vids[0];
    var img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    var fallback = first ? 'assets/thumbs/' + first + '.webp' : '';
    img.src = 'assets/playlists/' + p.id + '.webp?v=' + (META.generated || '1');
    img.addEventListener('error', function () {
      if (fallback && img.getAttribute('data-fb') !== '1') {
        img.setAttribute('data-fb', '1');
        img.src = fallback;
        return;
      }
      img.remove();
    });
    return img;
  }

  function embedInto(host, id, title, ratioClass) {
    var frame = document.createElement('div');
    frame.className = 'frame';
    var iframe = document.createElement('iframe');
    iframe.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0&modestbranding=1&playsinline=1';
    iframe.title = title || 'فيديو';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    frame.appendChild(iframe);
    host.replaceWith(frame);
    return frame;
  }

  function videoCard(v, compact) {
    var a = document.createElement('a');
    a.className = 'card';
    a.id = 'video-' + v.id;
    a.href = '/videos/' + v.id + '.html';
    a.setAttribute('aria-label', (v.t || 'فيديو') + ' — تشغيل على الموقع');

    var thumb = document.createElement('div');
    thumb.className = 'thumb';
    thumb.appendChild(thumbImg(v.id, 'thumbs'));

    if (v.d) {
      var dur = document.createElement('span');
      dur.className = 'dur';
      dur.textContent = v.d;
      thumb.appendChild(dur);
    }
    if (v.l) {
      var live = document.createElement('span');
      live.className = 'live';
      live.textContent = 'بث مباشر';
      thumb.appendChild(live);
    }
    var play = document.createElement('span');
    play.className = 'play';
    play.innerHTML = '<i>' + PLAY_ICON + '</i>';
    thumb.appendChild(play);
    a.appendChild(thumb);

    var body = document.createElement('div');
    body.className = 'card-body';
    var h = document.createElement('h3');
    h.className = 'card-title';
    h.textContent = v.t;
    body.appendChild(h);

    var meta = document.createElement('div');
    meta.className = 'card-meta';
    var bits = [];
    if (v.v) bits.push(fmtViews(v.v));
    if (v.c) bits.push(catLabel(v.c));
    bits.forEach(function (txt, i) {
      if (i) {
        var d = document.createElement('span');
        d.className = 'dot';
        meta.appendChild(d);
      }
      var s = document.createElement('span');
      s.textContent = txt;
      meta.appendChild(s);
    });
    if (bits.length) body.appendChild(meta);
    a.appendChild(body);

    a.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      var wrap = document.createElement('article');
      wrap.className = 'card';
      wrap.id = 'video-' + v.id;
      embedInto(wrap, v.id, v.t);
      var b = document.createElement('div');
      b.className = 'card-body';
      var hh = document.createElement('h3');
      hh.className = 'card-title';
      hh.textContent = v.t;
      b.appendChild(hh);
      var link = document.createElement('a');
      link.className = 'card-meta';
      link.href = 'https://www.youtube.com/watch?v=' + v.id;
      link.target = '_blank';
      link.rel = 'noopener';
      link.style.textDecoration = 'none';
      link.textContent = 'شوفه على يوتيوب ↗';
      b.appendChild(link);
      var page = document.createElement('a');
      page.className = 'card-meta';
      page.href = '/videos/' + v.id + '.html';
      page.style.textDecoration = 'none';
      page.style.marginInlineStart = '14px';
      page.textContent = 'صفحة الفيديو';
      b.appendChild(page);
      wrap.appendChild(b);
      a.replaceWith(wrap);
    });

    return a;
  }

  function shortCard(s) {
    var a = document.createElement('a');
    a.className = 'short';
    a.id = 'short-' + s.id;
    a.href = 'https://www.youtube.com/shorts/' + s.id;
    a.target = '_blank';
    a.rel = 'noopener';
    a.setAttribute('aria-label', (s.t || 'شورت') + ' — تشغيل على الموقع');

    var thumb = document.createElement('div');
    thumb.className = 'thumb';
    thumb.appendChild(thumbImg(s.id, 'shorts'));
    var play = document.createElement('span');
    play.className = 'play';
    play.innerHTML = '<i>' + PLAY_ICON + '</i>';
    thumb.appendChild(play);
    a.appendChild(thumb);

    var t = document.createElement('p');
    t.className = 'short-title';
    t.textContent = s.t;
    a.appendChild(t);

    if (s.v) {
      var vw = document.createElement('p');
      vw.className = 'short-views';
      vw.textContent = fmtViews(s.v);
      a.appendChild(vw);
    }

    a.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      var frame = document.createElement('div');
      frame.className = 'frame';
      var iframe = document.createElement('iframe');
      iframe.src = 'https://www.youtube-nocookie.com/embed/' + s.id + '?autoplay=1&rel=0&modestbranding=1&playsinline=1';
      iframe.title = s.t || 'شورت';
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.allowFullscreen = true;
      iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      frame.appendChild(iframe);
      thumb.replaceWith(frame);
      a.removeAttribute('href');
      a.style.cursor = 'default';
    });

    return a;
  }

  function plCard(p) {
    var a = document.createElement('a');
    a.className = 'pl';
    a.id = 'playlist-' + p.id;
    a.href = '#playlist-' + p.id;
    a.setAttribute('aria-label', p.t + ' — قايمة تشغيل');

    var thumb = document.createElement('div');
    thumb.className = 'thumb';
    thumb.appendChild(playlistCover(p));

    var stack = document.createElement('span');
    stack.className = 'pl-stack';
    stack.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 6h11v2H4zm0 5h11v2H4zm0 5h7v2H4zm13-6.5v7l6-3.5z"/></svg> قايمة تشغيل';
    thumb.appendChild(stack);

    var cnt = document.createElement('span');
    cnt.className = 'pl-count';
    var count = (p.vids && p.vids.length) || 0;
    cnt.textContent = count + ' فيديو';
    thumb.appendChild(cnt);
    a.appendChild(thumb);

    var body = document.createElement('div');
    body.className = 'card-body';
    var h = document.createElement('h3');
    h.className = 'card-title';
    h.style.webkitLineClamp = '2';
    h.textContent = p.t;
    body.appendChild(h);
    a.appendChild(body);

    a.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      openPlaylist(p.id, true);
    });
    return a;
  }

  /* ---------------- playlists ---------------- */
  function openPlaylist(id, scroll) {
    var p = null;
    for (var i = 0; i < PLAYLISTS.length; i++) if (PLAYLISTS[i].id === id) p = PLAYLISTS[i];
    if (!p || !el.plDetail) return;
    state.open = id;

    el.plDetail.innerHTML = '';
    var box = document.createElement('div');
    box.className = 'pl-detail';
    box.id = 'playlist-detail-' + p.id;

    var head = document.createElement('div');
    head.className = 'pl-detail-head';
    var left = document.createElement('div');
    var h = document.createElement('h3');
    h.textContent = p.t;
    var sub = document.createElement('p');
    sub.textContent = p.vids.length + ' فيديو في القايمة';
    left.appendChild(h);
    left.appendChild(sub);
    head.appendChild(left);

    var close = document.createElement('button');
    close.className = 'btn btn-outline btn-sm';
    close.type = 'button';
    close.textContent = 'إغلاق';
    close.addEventListener('click', function () {
      el.plDetail.innerHTML = '';
      state.open = null;
      if (location.hash.indexOf('#playlist-') === 0) history.replaceState(null, '', '#playlists');
      var target = document.getElementById('playlist-' + p.id);
      if (target) target.focus();
    });
    head.appendChild(close);
    box.appendChild(head);

    var grid = document.createElement('div');
    grid.className = 'grid';
    p.vids.forEach(function (vid) {
      grid.appendChild(videoCard(videoInfo(vid), true));
    });
    box.appendChild(grid);
    el.plDetail.appendChild(box);

    if (history.replaceState) history.replaceState(null, '', '#playlist-' + p.id);
    if (scroll) {
      setTimeout(function () { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30);
    }
  }

  /* ---------------- videos ---------------- */
  function counts() {
    var map = { all: VIDEOS.length };
    VIDEOS.forEach(function (v) { map[v.c] = (map[v.c] || 0) + 1; });
    return map;
  }

  function filteredVideos() {
    return VIDEOS.filter(function (v) {
      return state.cat === 'all' || v.c === state.cat;
    });
  }

  function buildFilters() {
    var c = counts();
    var items = [{ id: 'all', label: 'الكل' }].concat(META.cats);
    el.filters.innerHTML = '';
    items.forEach(function (item) {
      var n = c[item.id] || 0;
      if (item.id !== 'all' && !n) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.setAttribute('aria-pressed', item.id === state.cat ? 'true' : 'false');
      b.dataset.cat = item.id;
      b.appendChild(document.createTextNode(item.label));
      var s = document.createElement('span');
      s.className = 'n';
      s.textContent = String(n);
      b.appendChild(s);
      b.addEventListener('click', function () {
        state.cat = item.id;
        state.shown = PAGE;
        Array.prototype.forEach.call(el.filters.children, function (node) {
          node.setAttribute('aria-pressed', node.dataset.cat === state.cat ? 'true' : 'false');
        });
        renderVideos(true);
      });
      el.filters.appendChild(b);
    });
  }

  function renderVideos(reset) {
    var list = filteredVideos();
    if (reset) el.grid.innerHTML = '';
    var start = reset ? 0 : el.grid.children.length;
    var end = Math.min(state.shown, list.length);
    var frag = document.createDocumentFragment();
    for (var i = start; i < end; i++) frag.appendChild(videoCard(list[i]));
    el.grid.appendChild(frag);
    el.more.hidden = list.length <= state.shown;
    el.more.textContent = 'شوف المزيد (' + Math.max(0, list.length - state.shown) + ')';
  }

  el.more.addEventListener('click', function () { state.shown = filteredVideos().length; renderVideos(false); });

  /* ---------------- shorts ---------------- */
  /* عدد الشورتس اللي بيبان أول مرة بيتحسب من عدد الأعمدة الفعلي،
     عشان الشبكة تملأ صفوف كاملة وميفضلش فراغ جانب الشورتس. */
  function shortsPerView() {
    var g = el.shortsGrid;
    if (!g) return SPAGE;
    var cols = window.getComputedStyle(g).gridTemplateColumns || '';
    var n = cols.trim() ? cols.trim().split(/\s+/).length : 1;
    if (!n || n < 1) n = 1;
    return n >= 4 ? n : n * 2;
  }

  function syncShortsCount() {
    if (shortsExpanded) return;
    var n = shortsPerView();
    if (n !== state.sShown) {
      state.sShown = n;
      renderShorts(true);
    }
  }

  function renderShorts(reset) {
    if (reset) el.shortsGrid.innerHTML = '';
    var start = reset ? 0 : el.shortsGrid.children.length;
    var end = Math.min(state.sShown, SHORTS.length);
    var frag = document.createDocumentFragment();
    for (var i = start; i < end; i++) frag.appendChild(shortCard(SHORTS[i]));
    el.shortsGrid.appendChild(frag);
    el.shortsMore.hidden = SHORTS.length <= state.sShown;
    el.shortsMore.textContent = 'شوف المزيد (' + Math.max(0, SHORTS.length - state.sShown) + ')';
  }

  el.shortsMore.addEventListener('click', function () { shortsExpanded = true; state.sShown = SHORTS.length; renderShorts(false); });

  /* ---------------- search ---------------- */
  function group(titleText, items, render) {
    var g = document.createElement('section');
    g.className = 'results-group';
    var h = document.createElement('h3');
    h.textContent = titleText;
    var b = document.createElement('b');
    b.textContent = String(items.length);
    h.appendChild(b);
    g.appendChild(h);
    var wrap = document.createElement('div');
    wrap.className = render.wrapClass;
    var shown = items.slice(0, CAP);
    shown.forEach(function (it) { wrap.appendChild(render.fn(it)); });
    g.appendChild(wrap);
    if (items.length > shown.length) {
      var more = document.createElement('p');
      more.className = 'results-more';
      more.textContent = 'وفي ' + (items.length - shown.length) + ' نتيجة كمان — ضيّق البحث شوية.';
      g.appendChild(more);
    }
    return g;
  }

  /* بحث موزون: عنوان > هاشتاج > وصف، مع تطبيع عربي وتوسيع بالمرادفات */
  var AR_STRIP = /[\u064B-\u0652\u0670\u0640\u200f\u200e]/g;
  function sq(s) {
    return String(s || '')
      .replace(AR_STRIP, '')
      .replace(/[إأآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }
  function sqTokens(s) { var t = sq(s); return t ? t.split(' ') : []; }

  var STOP = { 'من': 1, 'في': 1, 'عن': 1, 'على': 1, 'علي': 1, 'ولا': 1, 'او': 1, 'و': 1, 'الي': 1, 'هل': 1, 'ازاي': 1, 'ايه': 1, 'يعني': 1, 'مع': 1, 'كل': 1, 'ده': 1, 'دي': 1, 'دا': 1, 'عشان': 1, 'بس': 1, 'ما': 1, 'لا': 1, 'ان': 1, 'اللي': 1, 'لو': 1, 'بعد': 1, 'قبل': 1, 'هو': 1, 'هي': 1 };
  var SYN_RAW = {
    'مقارنه': ['الفرق', 'مقابل', 'مقارنات'],
    'الفرق': ['مقارنه', 'مقابل'],
    'استثمار': ['استثمر', 'نستثمر', 'الاستثمار', 'استثماري', 'مستثمر'],
    'اسهم': ['سهم', 'الاسهم', 'تداول', 'شركه', 'شركات'],
    'بورصه': ['السوق', 'مؤشر', 'مؤشرات', 'egx', 'تداول'],
    'صندوق': ['صناديق', 'الصندوق', 'فاند'],
    'ذهب': ['دهب', 'معادن', 'سبايك', 'دهبيه'],
    'عقار': ['عقارات', 'عقاري', 'املاك'],
    'شهادات': ['شهاده', 'وديعه'],
    'توفير': ['ادخار', 'تحويش', 'حوش', 'مدخرات'],
    'ميزانيه': ['مرتب', 'راتب', 'مصروف', 'مصاريف'],
    'مبتدئ': ['مبتدئين', 'اساسيات', 'من الصفر', 'البدايه'],
    'ثاندر': ['thndr', 'تطبيق', 'منصه'],
    'ارباح': ['ربح', 'عايد', 'عوايد', 'مكسب', 'توزيعات', 'عائد'],
    'مخاطر': ['خساره', 'خساير', 'امان', 'خطر'],
    'تحليل': ['تقييم', 'مراجعه', 'اساسي', 'فني'],
    'مليون': ['مليونير', 'ثراء', 'ثروه', 'غني'],
    'شهر': ['شهري', 'شهريا'],
    'تضخم': ['غلاء', 'اسعار'],
    'فايده': ['فوائد', 'فائده', 'مركبه']
  };
  var SYN = (function () {
    var map = {};
    Object.keys(SYN_RAW).forEach(function (k) {
      var group = [k].concat(SYN_RAW[k]).map(sq).filter(Boolean);
      group.forEach(function (w) {
        if (!map[w]) map[w] = [];
        group.forEach(function (w2) { if (map[w].indexOf(w2) < 0) map[w].push(w2); });
      });
    });
    return map;
  })();

  var SIDX = (window.SEARCH_INDEX && window.SEARCH_INDEX.items) || {};
  var FIELD_CACHE = {};
  function fields(item) {
    var id = item.id;
    if (FIELD_CACHE[id]) return FIELD_CACHE[id];
    var it = SIDX[id] || {};
    var f = { t: sqTokens(item.t), g: sqTokens(it.g || ''), d: sqTokens(it.d || '') };
    FIELD_CACHE[id] = f;
    return f;
  }

  function hitScore(tokens, terms, wExact, wPrefix, wSub) {
    var best = 0;
    for (var i = 0; i < tokens.length; i++) {
      var ft = tokens[i];
      for (var k = 0; k < terms.length; k++) {
        var q = terms[k];
        if (!q) continue;
        var sc = 0;
        if (ft === q) sc = wExact;
        else if (ft.indexOf(q) === 0) sc = wPrefix;
        else if (q.length >= 4 && ft.indexOf(q) > 0) sc = wSub;
        if (sc > best) best = sc;
      }
    }
    return best;
  }

  function itemScore(qtokens, item) {
    var f = fields(item);
    var total = 0, hits = 0, strong = false;
    for (var i = 0; i < qtokens.length; i++) {
      var q = qtokens[i];
      var primary = [q];
      var related = (SYN[q] || []).filter(function (w) { return w !== q; });
      var t = Math.max(hitScore(f.t, primary, 16, 12, 7), hitScore(f.g, primary, 8, 6, 3));
      var d = Math.max(hitScore(f.d, primary, 5, 5, 2.5), 0);
      if (!t && !d && related.length) {
        t = Math.max(hitScore(f.t, related, 16, 12, 7), hitScore(f.g, related, 8, 6, 3)) * 0.55;
        d = hitScore(f.d, related, 5, 5, 2.5) * 0.55;
      }
      var s = Math.max(t, d);
      if (s > 0) {
        hits++;
        total += s;
        if (t > 0) strong = true;
      }
    }
    if (!hits || total < 4.5) return { s: 0, strong: false, all: false };
    var all = hits === qtokens.length;
    if (all) total += 6;
    return { s: total + (hits / qtokens.length) * 3, strong: strong, all: all };
  }

  function bigrams(s) {
    var out = {};
    for (var i = 0; i < s.length - 1; i++) { var b = s.slice(i, i + 2); out[b] = (out[b] || 0) + 1; }
    return out;
  }
  function dice(a, b) {
    var A = bigrams(a), B = bigrams(b), inter = 0, na = 0, nb = 0, k;
    for (k in A) na += A[k];
    for (k in B) nb += B[k];
    if (!na || !nb) return 0;
    for (k in A) if (B[k]) inter += Math.min(A[k], B[k]);
    return (2 * inter) / (na + nb);
  }

  function rank(list, qtokens, qnorm, nearLimit, nearMin) {
    var scored = [];
    for (var i = 0; i < list.length; i++) {
      var r = itemScore(qtokens, list[i]);
      if (r.s > 0) scored.push({ it: list[i], s: r.s, strong: r.strong, all: r.all });
    }
    if (scored.length) {
      scored.sort(function (a, b) { return b.s - a.s; });
      return { scored: scored, exact: scored.length, fuzzy: false, items: [] };
    }
    var min = typeof nearMin === 'number' ? nearMin : 0.1;
    var near = list.map(function (it) { return { it: it, s: dice(qnorm, sq(it.t)) }; })
      .filter(function (x) { return x.s > min; })
      .sort(function (a, b) { return b.s - a.s; })
      .slice(0, nearLimit || 8);
    return { scored: null, exact: 0, fuzzy: near.length > 0, items: near.map(function (x) { return x.it; }) };
  }

  function pickItems(res, mode) {
    if (!res.scored) return res.items;
    var keep = res.scored.filter(function (x) {
      return mode === 'all' ? x.all : (mode === 'strong' ? x.strong : true);
    });
    return keep.map(function (x) { return x.it; });
  }

  function renderResults(q) {
    var qn = sq(q);
    var qt = (qn ? qn.split(' ') : []).filter(function (t) { return t && !STOP[t]; });
    if (!qt.length) qt = qn ? qn.split(' ') : [];
    if (!qt.length) return;

    var rv = rank(VIDEOS, qt, qn, 8, 0.1);
    var rs = rank(SHORTS, qt, qn, 4, 0.3);
    var rp = rank(PLAYLISTS, qt, qn, 3, 0.3);
    var all = [rv, rs, rp];

    var allCount = 0, strongCount = 0;
    all.forEach(function (r) {
      if (!r.scored) return;
      r.scored.forEach(function (x) { if (x.all) allCount++; if (x.strong) strongCount++; });
    });
    var mode = allCount >= 4 ? 'all' : (strongCount >= 6 ? 'strong' : 'any');

    var mv = pickItems(rv, mode);
    var ms = pickItems(rs, mode);
    var mp = pickItems(rp, mode);
    var anyExact = rv.exact + rs.exact + rp.exact > 0;
    if (!anyExact) { ms = []; mp = []; }
    var total = mv.length + ms.length + mp.length;

    el.results.innerHTML = '';
    var head = document.createElement('div');
    head.className = 'results-head';
    var h = document.createElement('h2');
    h.textContent = 'نتايج البحث';
    var sp = document.createElement('span');
    sp.textContent = '«' + q + '» — ' + total + ' نتيجة';
    head.appendChild(h);
    head.appendChild(sp);
    el.results.appendChild(head);

    if (!anyExact && total) {
      var note = document.createElement('p');
      note.className = 'results-note';
      note.textContent = 'مفيش نتيجة مطابقة لكلمة «' + q + '» بالظبط، دي أقرب النتايج ليها.';
      el.results.appendChild(note);
    }

    if (mv.length) el.results.appendChild(group('فيديوهات', mv, { wrapClass: 'grid', fn: function (v) { return videoCard(v); } }));
    if (ms.length) el.results.appendChild(group('شورتس', ms, { wrapClass: 'shorts-grid', fn: shortCard }));
    if (mp.length) el.results.appendChild(group('قوايم تشغيل', mp, { wrapClass: 'pl-grid', fn: plCard }));

    if (!total) {
      var fb = document.createElement('p');
      fb.className = 'results-note';
      fb.textContent = 'مفيش نتايج قريبة من «' + q + '»، دي أحدث الفيديوهات على القناة.';
      el.results.appendChild(fb);
      el.results.appendChild(group('أحدث فيديوهات', VIDEOS.slice(0, 8), { wrapClass: 'grid', fn: function (v) { return videoCard(v); } }));
    }
  }

  function applySearch() {
    var q = el.search.value.trim();
    var on = q.length > 0;
    el.searchWrap.classList.toggle('has-value', on);
    el.browseMain.hidden = on;
    el.results.hidden = !on;
    if (on) renderResults(q);
  }

  var t;
  el.search.addEventListener('input', function () {
    clearTimeout(t);
    t = setTimeout(applySearch, 140);
  });
  el.searchClear.addEventListener('click', function () {
    el.search.value = '';
    applySearch();
    el.search.focus();
  });

  /* ---------------- filters scroll arrows ---------------- */
  var fPrev = document.getElementById('filters-prev');
  var fNext = document.getElementById('filters-next');

  function updateFilterNav() {
    if (!el.filters || !fPrev || !fNext) return;
    var w = el.filters;
    var over = w.scrollWidth - w.clientWidth > 4;
    var pos = Math.abs(w.scrollLeft);
    var max = Math.max(0, w.scrollWidth - w.clientWidth);
    fPrev.hidden = !over || pos < 2;
    fNext.hidden = !over || pos > max - 2;
  }

  function scrollFilters(dir) {
    if (!el.filters) return;
    var w = el.filters;
    var rtl = window.getComputedStyle(w).direction === 'rtl';
    var amount = Math.max(160, Math.round(w.clientWidth * 0.7));
    var max = Math.max(0, w.scrollWidth - w.clientWidth);
    var pos = Math.abs(w.scrollLeft);
    var next = Math.min(max, Math.max(0, pos + dir * amount));
    /* في RTL قيمة scrollLeft سالبة، فبنحسب المسافة من البداية وبعدين نطبّقها */
    w.scrollLeft = rtl ? -next : next;
    updateFilterNav();
  }

  if (fPrev) fPrev.addEventListener('click', function () { scrollFilters(-1); });
  if (fNext) fNext.addEventListener('click', function () { scrollFilters(1); });
  if (el.filters) {
    el.filters.addEventListener('scroll', updateFilterNav);
    if (window.ResizeObserver) {
      try { new ResizeObserver(updateFilterNav).observe(el.filters); } catch (e) {}
    }
  }

  /* ---------------- hero search ---------------- */
  var heroSearch = document.getElementById('q-hero');
  if (heroSearch && el.search) {
    heroSearch.addEventListener('input', function () {
      el.search.value = heroSearch.value;
      el.search.dispatchEvent(new Event('input'));
    });
    heroSearch.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        el.search.value = heroSearch.value;
        el.search.dispatchEvent(new Event('input'));
        var target = document.getElementById('browse');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }

  /* ---------------- playlists ---------------- */
  var PLSORTED = (function () {
    var seen = {};
    VIDEOS.forEach(function (v) { seen[v.id] = v.v || 0; });
    /* القوايم الفاضية أو اللي من غير غلاف بتتشال من العرض */
    var usable = PLAYLISTS.filter(function (p) { return p.vids && p.vids.length > 0; });
    return usable.sort(function (a, b) {
      /* القايمة المثبتة (pin) بتفضل الأول دايمًا */
      var ap = a.pin ? 1 : 0;
      var bp = b.pin ? 1 : 0;
      if (ap !== bp) return bp - ap;
      var an = (a.vids && a.vids.length) || 0;
      var bn = (b.vids && b.vids.length) || 0;
      if (bn !== an) return bn - an;
      function views(p) {
        var t = 0;
        (p.vids || []).forEach(function (id) { t += seen[id] || 0; });
        return t;
      }
      return views(b) - views(a);
    });
  })();

  function renderPlaylists(reset) {
    if (reset) el.plGrid.innerHTML = '';
    var end = Math.min(state.pShown, PLSORTED.length);
    var start = reset ? 0 : el.plGrid.children.length;
    var frag = document.createDocumentFragment();
    for (var i = start; i < end; i++) frag.appendChild(plCard(PLSORTED[i]));
    el.plGrid.appendChild(frag);
    el.plMore.hidden = PLSORTED.length <= state.pShown;
    el.plMore.textContent = 'شوف المزيد (' + Math.max(0, PLSORTED.length - state.pShown) + ')';
  }

  el.plMore.addEventListener('click', function () { state.pShown = PLSORTED.length; renderPlaylists(false); });

  /* ---------------- quotes ---------------- */

  /* صور المستثمرين: ملفات محلية صغيرة من ويكيميديا كومنز (شوف credits.html)،
     واللي مفيش له صورة مرخصة بياخد دايرة بالحروف الأولى. */
  var PEOPLE = {
    'Benjamin Graham': { img: 'graham', ini: 'BG' },
    'Warren Buffett': { img: 'buffett', ini: 'WB' },
    'Charlie Munger': { img: 'munger', ini: 'CM' },
    'Peter Lynch': { ini: 'PL' },
    'John C. Bogle': { ini: 'JB' },
    'John Templeton': { ini: 'JT' },
    'Howard Marks': { img: 'marks', ini: 'HM' },
    'Seth Klarman': { img: 'klarman', ini: 'SK' },
    'Ray Dalio': { img: 'dalio', ini: 'RD' },
    'John Maynard Keynes': { img: 'keynes', ini: 'JK' },
    'J. K. Galbraith': { img: 'galbraith', ini: 'JG' },
    'Mohnish Pabrai': { img: 'pabrai', ini: 'MP' }
  };

  var QUOTES = [
    {"t": "في المدى القصير السوق آلة تصويت، وفي المدى الطويل آلة وزن.", "a": "بنجامين جراهام", "e": "Benjamin Graham"},
    {"t": "السعر هو اللي بتدفعه، والقيمة هي اللي بتاخدها.", "a": "وارن بافيت", "e": "Warren Buffett"},
    {"t": "الفلوس الكبيرة مش في الشراء ولا في البيع، الفلوس الكبيرة في الانتظار.", "a": "تشارلي مونجر", "e": "Charlie Munger"},
    {"t": "اعرف إنت مالك إيه، واعرف ليه إنت مالكه.", "a": "بيتر لينش", "e": "Peter Lynch"},
    {"t": "ما تدورش على الإبرة في الكومة؛ اشتري الكومة كلها.", "a": "جون بوجل", "e": "John C. Bogle"},
    {"t": "أخطر أربع كلمات في الاستثمار: المرة دي مختلفة.", "a": "جون تمبلتون", "e": "John Templeton"},
    {"t": "ما تقدرش تتوقع، لكن تقدر تستعد.", "a": "هوارد ماركس", "e": "Howard Marks"},
    {"t": "استثمار القيمة في جوهره زواج بين نزعة تمشي عكس التيار وآلة حاسبة.", "a": "سيث كلارمان", "e": "Seth Klarman"},
    {"t": "الألم + التأمل = التقدم.", "a": "راي داليو", "e": "Ray Dalio"},
    {"t": "الاستثمار الناجح هو إنك تتوقع توقعات الناس التانيين.", "a": "جون مينارد كينز", "e": "John Maynard Keynes"},
    {"t": "فيه نوعين من المتنبئين: ناس ما بتعرفش، وناس ما بتعرفش إنها ما بتعرفش.", "a": "جون كينيث جالبريث", "e": "J. K. Galbraith"},
    {"t": "لو كسبت أكسب، ولو خسرت ما أخسرش كتير.", "a": "مونيش بابري", "e": "Mohnish Pabrai"},
    {"t": "لو حطينا سر الاستثمار السليم في تلات كلمات، هنقول: هامش الأمان.", "a": "بنجامين جراهام", "e": "Benjamin Graham"},
    {"t": "القاعدة رقم واحد: ما تخسرش فلوس. القاعدة رقم اتنين: ما تنساش القاعدة رقم واحد.", "a": "وارن بافيت", "e": "Warren Buffett"},
    {"t": "حاجة عجيبة قد إيه بنكسب ميزة على المدى الطويل بمجرد إننا نحاول نكون مش أغبياء بانتظام، بدل ما نحاول نكون أذكياء جدًا.", "a": "تشارلي مونجر", "e": "Charlie Munger"},
    {"t": "كل الناس عندها العقل اللي يكفيها تكسب من الأسهم، بس مش كلهم عندهم المعدة.", "a": "بيتر لينش", "e": "Peter Lynch"},
    {"t": "الوقت صاحبك، والاندفاع عدوّك.", "a": "جون بوجل", "e": "John C. Bogle"},
    {"t": "الأسواق الصاعدة بتتولد في التشاؤم، وتكبر في الشك، وتنضج في التفاؤل، وتموت في النشوة.", "a": "جون تمبلتون", "e": "John Templeton"},
    {"t": "إنك تكون سابق وقتك بكتير زي إنك تكون غلط.", "a": "هوارد ماركس", "e": "Howard Marks"},
    {"t": "هامش الأمان معناه تشتري بسعر أقل بكتير من القيمة الحقيقية، عشان تستوعب غلطك وسوء حظك وتقلب السوق.", "a": "سيث كلارمان", "e": "Seth Klarman"},
    {"t": "اللي بيعيش على كرة الكريستال هيتغذى على الزجاج المكسور.", "a": "راي داليو", "e": "Ray Dalio"},
    {"t": "المستثمر الذكي واقعي: بيبيع للمتفائلين وبيشتري من المتشائمين.", "a": "بنجامين جراهام", "e": "Benjamin Graham"},
    {"t": "مدة الاحتفاظ المفضلة عندنا هي: للأبد.", "a": "وارن بافيت", "e": "Warren Buffett"},
    {"t": "إنك تعرف اللي إنت مش عارفه أنفع من إنك تكون عبقري.", "a": "تشارلي مونجر", "e": "Charlie Munger"},
    {"t": "معجزة تراكم العوائد بتغلبها طغيان تراكم التكاليف.", "a": "جون بوجل", "e": "John C. Bogle"},
    {"t": "أكبر مشكلة عند المستثمر — وأخطر عدو ليه — غالبًا هو نفسه.", "a": "بنجامين جراهام", "e": "Benjamin Graham"},
    {"t": "عشرين سنة عشان تبني سمعة، وخمس دقايق عشان تكسرها.", "a": "وارن بافيت", "e": "Warren Buffett"},
    {"t": "حاول كل يوم تبقى أحكم شوية مما كنت أول ما صحيت.", "a": "تشارلي مونجر", "e": "Charlie Munger"},
    {"t": "العمليات اللي هدفها الربح لازم تتبني على الحساب، مش على التفاؤل.", "a": "بنجامين جراهام", "e": "Benjamin Graham"},
    {"t": "أهم حاجة في المستثمر طبعه، مش ذكاؤه.", "a": "وارن بافيت", "e": "Warren Buffett"},
    {"t": "شركة عظيمة بسعر عادل أحسن من شركة عادية بسعر عظيم.", "a": "تشارلي مونجر", "e": "Charlie Munger"},
    {"t": "في واحد قاعد في الضل النهارده، لأن واحد تاني زرع شجرة من زمان.", "a": "وارن بافيت", "e": "Warren Buffett"}
  ];

  function renderQuotes() {
    if (!el.quotesGrid) return;
    var now = new Date();
    var day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
    var start = (day * 3) % QUOTES.length;
    el.quotesGrid.innerHTML = '';
    for (var i = 0; i < 3; i++) {
      var q = QUOTES[(start + i) % QUOTES.length];
      var card = document.createElement('article');
      card.className = 'quote';
      var p = document.createElement('p');
      p.textContent = '\u00ab' + q.t + '\u00bb';
      var f = document.createElement('footer');
      var person = PEOPLE[q.e] || {};
      var av = document.createElement('span');
      av.className = 'avatar';
      if (person.img) {
        var im = document.createElement('img');
        im.src = 'assets/img/people/' + person.img + '.webp';
        im.alt = '';
        im.width = 40;
        im.height = 40;
        im.loading = 'lazy';
        im.decoding = 'async';
        av.appendChild(im);
      } else {
        av.className = 'avatar avatar-ini';
        av.textContent = person.ini || '';
        av.setAttribute('aria-hidden', 'true');
      }
      var names = document.createElement('span');
      names.className = 'by-names';
      var ar = document.createElement('span');
      ar.className = 'by-ar';
      ar.textContent = q.a;
      var en = document.createElement('span');
      en.className = 'by-en';
      en.textContent = q.e;
      names.appendChild(ar);
      names.appendChild(en);
      f.appendChild(av);
      f.appendChild(names);
      card.appendChild(p);
      card.appendChild(f);
      el.quotesGrid.appendChild(card);
    }
    if (el.quotesDate) {
      try {
        el.quotesDate.textContent = now.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
      } catch (e) {}
    }
  }

  /* ---------------- init ---------------- */
  buildFilters();
  /* ---------------- مسار المبتدئ ---------------- */
  var PATH_KEY = 'alva_path_v1';
  var PATH = [
    {
      id: 'xNLymvAyKZQ',
      why: 'الدرس الأول، لأنه بيجاوب على أول سؤال: أبدأ بمبلغ كام، وإمتى أدخل وإمتى أخرج؟'
    },
    {
      id: 'GTUKLUyZPqM',
      why: 'بعدها الأدوات: إزاي تسجل على ثاندر وتشتري أول سهم بنفسك، خطوة بخطوة.'
    },
    {
      id: 'i3KjWnqGYJA',
      why: 'بعد كده أخطاء المبتدئين لما يبدأ بمبلغ صغير، عشان متدفعش تمنها.'
    },
    {
      id: 'kphB4C1y8so',
      why: 'بعدها الصورة الكبيرة: إزاي تكسب من البورصة بطريقة صح.'
    },
    {
      id: 'TzdmalVhZms',
      why: 'آخر درس: لما السوق ينزل تعمل إيه، وإزاي تفكر بدل ما تتحرك بالخوف.'
    }
  ];
  var PATH_IDS = PATH.map(function (x) { return x.id; });

  function pathNextIndex(done) {
    for (var k = 0; k < PATH.length; k++) {
      if (done.indexOf(PATH[k].id) < 0) return k;
    }
    return PATH.length - 1;
  }

  function pathRead() {
    var st = { i: 0, done: [], seen: false };
    try {
      var raw = window.localStorage.getItem(PATH_KEY);
      if (!raw) return st;
      var p = JSON.parse(raw);
      if (!p || typeof p !== 'object') return st;
      var done = [];
      if (Object.prototype.toString.call(p.done) === '[object Array]') {
        p.done.forEach(function (id) {
          if (PATH_IDS.indexOf(id) >= 0 && done.indexOf(id) < 0) done.push(id);
        });
      }
      st.done = done;
      st.seen = !!p.seen;
      var i = Number(p.i);
      st.i = (i >= 0 && i < PATH.length) ? Math.floor(i) : pathNextIndex(done);
      return st;
    } catch (e) { return st; }
  }

  function pathWrite(st) {
    try { window.localStorage.setItem(PATH_KEY, JSON.stringify(st)); } catch (e) {}
  }

  function pathHero() {
    var cta = document.getElementById('path-cta');
    var plans = document.getElementById('plans-cta');
    if (!cta) return;
    var st = pathRead();
    var finished = st.done.length >= PATH.length;
    cta.hidden = false;
    cta.textContent = 'ابدأ من الصفر';
    if (plans) plans.className = 'btn btn-plan';
  }

  function pathRender() {
    var stage = document.getElementById('path-stage');
    var list = document.getElementById('path-list');
    if (!stage || !list) return;
    var st = pathRead();
    var finished = st.done.length >= PATH.length;

    var count = document.getElementById('path-count');
    if (count) count.textContent = 'خلصت ' + st.done.length + ' من ' + PATH.length;
    var bar = document.getElementById('path-bar');
    if (bar) {
      bar.setAttribute('aria-valuenow', String(st.done.length));
      for (var b = 0; b < bar.children.length; b++) {
        bar.children[b].className = b < st.done.length ? 'on' : '';
      }
    }

    stage.textContent = '';
    if (finished) {
      var box = document.createElement('div');
      box.className = 'path-done';
      var dh = document.createElement('h3');
      dh.textContent = 'خلصت المسار';
      var dp = document.createElement('p');
      dp.textContent = 'بقيت عارف تبدأ بكام، وإزاي تشتري أول حاجة، وإيه الغلطات اللي تتجنبها، وتعمل إيه لما السوق ينزل.';
      var da = document.createElement('div');
      da.className = 'path-actions';
      var dv = document.createElement('a');
      dv.className = 'btn btn-solid';
      dv.href = '#videos';
      dv.textContent = 'اتفرج على الفيديوهات';
      var dr = document.createElement('button');
      dr.type = 'button';
      dr.className = 'btn btn-outline';
      dr.textContent = 'ابدأ المسار من الأول';
      dr.addEventListener('click', function () {
        pathWrite({ i: 0, done: [], seen: false });
        pathRender();
        pathHero();
      });
      da.appendChild(dv);
      da.appendChild(dr);
      box.appendChild(dh);
      box.appendChild(dp);
      box.appendChild(da);
      stage.appendChild(box);
    } else {
      var step = PATH[st.i];
      var v = videoInfo(step.id);

      var frame = document.createElement('div');
      frame.className = 'path-frame';

      var poster = document.createElement('button');
      poster.type = 'button';
      poster.className = 'path-poster';
      poster.setAttribute('aria-label', 'شغّل الدرس: ' + (step.name || ''));
      poster.appendChild(thumbImg(v.id, 'thumbs'));
      var playTag = document.createElement('span');
      playTag.className = 'path-play';
      var playIcon = document.createElement('i');
      playIcon.textContent = '▶';
      var playTxt = document.createElement('span');
      playTxt.textContent = 'شغّل الدرس';
      playTag.appendChild(playIcon);
      playTag.appendChild(playTxt);
      poster.appendChild(playTag);
      frame.appendChild(poster);

      var info = document.createElement('div');
      info.className = 'path-info';

      var top = document.createElement('div');
      top.className = 'path-stage-top';
      var badge = document.createElement('span');
      badge.className = 'path-badge';
      badge.textContent = 'الدرس ' + (st.i + 1) + ' من ' + PATH.length;
      top.appendChild(badge);
      var metaBits = [];
      if (v.d) metaBits.push(v.d);
      if (v.v) metaBits.push(fmtViews(v.v));
      if (metaBits.length) {
        var dur = document.createElement('span');
        dur.className = 'path-dur';
        dur.textContent = metaBits.join(' · ');
        top.appendChild(dur);
      }

      var h = document.createElement('h3');
      h.textContent = step.name || v.t || 'الدرس';
      var why = document.createElement('p');
      why.className = 'path-why';
      why.textContent = step.why;

      var acts = document.createElement('div');
      acts.className = 'path-actions';
      var playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'btn btn-solid';
      playBtn.textContent = 'شغّل الدرس';
      var doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = 'btn btn-outline';
      doneBtn.textContent = 'خلصت الدرس، اللي بعده';

      var playNow = function () {
        if (frame.querySelector('iframe')) return;
        var ifr = document.createElement('iframe');
        ifr.src = 'https://www.youtube-nocookie.com/embed/' + v.id + '?autoplay=1&rel=0&modestbranding=1&playsinline=1';
        ifr.title = step.name || 'فيديو';
        ifr.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
        ifr.allowFullscreen = true;
        ifr.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        frame.textContent = '';
        frame.appendChild(ifr);
        playBtn.hidden = true;
        doneBtn.className = 'btn btn-solid';
        st.seen = true;
        pathWrite(st);
        pathHero();
      };

      poster.addEventListener('click', playNow);
      playBtn.addEventListener('click', playNow);
      doneBtn.addEventListener('click', function () {
        if (st.done.indexOf(step.id) < 0) st.done.push(step.id);
        st.seen = true;
        st.i = pathNextIndex(st.done);
        pathWrite(st);
        pathRender();
        pathHero();
      });

      acts.appendChild(playBtn);
      acts.appendChild(doneBtn);

      info.appendChild(top);
      info.appendChild(h);
      info.appendChild(why);
      info.appendChild(acts);

      stage.appendChild(frame);
      stage.appendChild(info);
    }

    list.textContent = '';
    PATH.forEach(function (item, k) {
      var info2 = videoInfo(item.id);
      var li = document.createElement('li');
      li.className = 'path-step';
      var isDone = st.done.indexOf(item.id) >= 0;
      if (isDone) li.className += ' is-done';
      if (!finished && k === st.i) li.className += ' is-current';

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-label', (isDone ? 'تم: ' : '') + (item.name || info2.t || ''));

      var num = document.createElement('span');
      num.className = 'path-num';
      num.textContent = isDone ? '✓' : String(k + 1);

      var body = document.createElement('span');
      body.className = 'path-step-body';
      var tt = document.createElement('span');
      tt.className = 'path-step-title';
      tt.textContent = item.name || info2.t || '';
      var mm = document.createElement('span');
      mm.className = 'path-step-meta';
      mm.textContent = [info2.d, isDone ? 'خلصته' : (k === st.i && !finished ? 'الدرس الحالي' : '')].filter(Boolean).join(' · ');
      body.appendChild(tt);
      body.appendChild(mm);

      btn.appendChild(num);
      btn.appendChild(body);
      btn.addEventListener('click', function () {
        var s2 = pathRead();
        s2.i = k;
        s2.seen = true;
        pathWrite(s2);
        pathRender();
        pathHero();
        var stg = document.getElementById('path-stage');
        if (stg) {
          var r = stg.getBoundingClientRect();
          if (r.top < 60 || r.bottom > (window.innerHeight || 0)) {
            stg.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      });
      li.appendChild(btn);
      list.appendChild(li);
    });
  }

  var pathCta = document.getElementById('path-cta');
  if (pathCta) {
    pathCta.addEventListener('click', function () {
      var st = pathRead();
      st.seen = true;
      pathWrite(st);
      pathHero();
    });
  }
  pathRender();
  pathHero();

  /* ---------------- خطط الاستثمار ---------------- */
  var PLANS = [
    { amount: 'استثمار 100 جنيه', id: 'QJXJNJxy2Uc' },
    { amount: 'استثمار 500 جنيه', id: '3Mq8PfaPmRc' },
    { amount: 'استثمار 1000 جنيه', id: 'i3KjWnqGYJA' },
    { amount: 'استثمار 5000 ل 10 آلاف', id: 'OAy3fQghvSM' },
    { amount: 'استثمار 100 ألف', id: 'X5vAcy3fti8' }
  ];
  var plansLastFocus = null;

  function plansClear() {
    Array.prototype.forEach.call(document.querySelectorAll('#plans-grid .path-step'), function (el) {
      el.className = el.className.replace(/\s*is-current/g, '');
    });
    var player = document.getElementById('plans-player');
    if (player) {
      player.textContent = '';
      player.className = 'analysis-player';
      player.hidden = true;
      document.body.className = document.body.className.replace(/\s*player-expanded/g, '');
    }
  }

  function plansPlay(item, card, player) {
    if (!player) return;
    var v = videoInfo(item.id);
    player.textContent = '';
    var ifr = document.createElement('iframe');
    ifr.src = 'https://www.youtube-nocookie.com/embed/' + item.id + '?autoplay=1&rel=0&modestbranding=1&playsinline=1';
    ifr.title = item.t || v.t || item.amount;
    ifr.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    ifr.allowFullscreen = true;
    ifr.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    player.appendChild(ifr);
    player.hidden = false;
    Array.prototype.forEach.call(document.querySelectorAll('#plans-grid .path-step'), function (el) {
      el.className = el.className.replace(/\s*is-current/g, '');
    });
    if (card) card.className += ' is-current';
  }

  function plansRender() {
    var grid = document.getElementById('plans-grid');
    var player = document.getElementById('plans-player');
    if (!grid) return;
    grid.textContent = '';
    PLANS.forEach(function (item, k) {
      var v = videoInfo(item.id);
      var vt = item.t || v.t || '';
      var vd = item.d || v.d || '';
      var li = document.createElement('li');
      li.className = 'path-step';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-label', 'شغّل ' + item.amount + ': ' + vt);
      var num = document.createElement('span');
      num.className = 'path-num';
      num.textContent = String(k + 1);
      var body = document.createElement('span');
      body.className = 'path-step-body';
      var tt = document.createElement('span');
      tt.className = 'path-step-title';
      tt.textContent = item.amount;
      var sub = document.createElement('span');
      sub.className = 'path-step-sub';
      sub.textContent = vt;
      var mm = document.createElement('span');
      mm.className = 'path-step-meta';
      mm.textContent = [vd, v.v ? fmtViews(v.v) : ''].filter(Boolean).join(' · ');
      body.appendChild(tt);
      body.appendChild(sub);
      body.appendChild(mm);
      btn.appendChild(num);
      btn.appendChild(body);
      btn.addEventListener('click', function () { plansPlay(item, li, player); });
      li.appendChild(btn);
      grid.appendChild(li);
    });
  }

  function plansOpen() {
    var modal = document.getElementById('plans-modal');
    if (!modal) return;
    plansLastFocus = document.activeElement;
    modal.hidden = false;
    document.body.className += ' plans-open';
    var c = document.getElementById('plans-close');
    if (c) c.focus();
  }

  function plansClose() {
    var modal = document.getElementById('plans-modal');
    if (!modal) return;
    modal.hidden = true;
    document.body.className = document.body.className.replace(/\s*plans-open/g, '');
    plansClear();
    if (plansLastFocus && plansLastFocus.focus) plansLastFocus.focus();
  }

  var plansCta = document.getElementById('plans-cta');
  if (plansCta) plansCta.addEventListener('click', plansOpen);
  Array.prototype.forEach.call(document.querySelectorAll('[data-plans-close]'), function (el) {
    el.addEventListener('click', plansClose);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' || e.key === 'Esc') {
      var m = document.getElementById('plans-modal');
      if (m && !m.hidden) plansClose();
    }
  });
  plansRender();

  /* ---------------- تحليل الأسهم ---------------- */
  var ANALYSIS = (window.ANALYSIS && window.ANALYSIS.videos) || [];
  var analysisLastFocus = null;

  function analysisDate(dt) {
    if (!dt) return '';
    var parts = String(dt).split('-');
    if (parts.length !== 3) return '';
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (isNaN(d.getTime())) return '';
    try {
      return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch (e) {
      return dt;
    }
  }

  function analysisThumb(id) {
    return 'https://i.ytimg.com/vi/' + id + '/hq720.jpg';
  }

  function analysisClear() {
    var player = document.getElementById('analysis-player');
    if (player) { player.textContent = ''; player.hidden = true; }
    Array.prototype.forEach.call(document.querySelectorAll('#analysis-modal .analysis-card'), function (el) {
      el.className = el.className.replace(/\s*is-current/g, '');
    });
  }

  /* الشورتس رأسية: بنعرفها من قايمة الشورتس بتاعة الموقع، أو من علم في بيانات القناة */
  var SHORTS_MAP = {};
  (window.SHORTS || []).forEach(function (x) { SHORTS_MAP[x.id] = 1; });
  function analysisVertical(item) {
    return !!(item && (item.s === 1 || SHORTS_MAP[item.id]));
  }

  /* القسم ده بيعرض الفيديوهات الطويلة بس — الشورتس بتتشال من الكروت ومن البحث
     كمان (طلب المستخدم ٢٤ ديسمبر). الفلتر قبل أي عرض أو ترتيب. */
  ANALYSIS = ANALYSIS.filter(function (x) { return !analysisVertical(x); });

  var ICON_EXPAND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M9 4H4v5M15 4h5v5M15 20h5v-5M9 20H4v-5"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/></svg>';

  function analysisExpand(on) {
    var player = document.getElementById('analysis-player');
    if (!player) return;
    if (on) player.className += ' is-expanded';
    else player.className = player.className.replace(/\s*is-expanded/g, '');
    var btn = player.querySelector('.player-expand');
    if (btn) {
      btn.innerHTML = (on ? ICON_CLOSE : ICON_EXPAND) + '<span>' + (on ? 'اقفل' : 'كبّر') + '</span>';
      btn.setAttribute('aria-label', on ? 'اقفل تكبير الفيديو' : 'كبّر الفيديو على قد الشاشة');
    }
    document.body.className = document.body.className.replace(/\s*player-expanded/g, '') + (on ? ' player-expanded' : '');
  }

  function analysisPlay(item, card) {
    var player = document.getElementById('analysis-player');
    if (!player) return;
    player.textContent = '';
    player.className = 'analysis-player' + (analysisVertical(item) ? ' is-vertical' : '');
    var ifr = document.createElement('iframe');
    ifr.src = 'https://www.youtube-nocookie.com/embed/' + item.id + '?autoplay=1&rel=0&modestbranding=1&playsinline=1';
    ifr.title = item.t;
    ifr.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    ifr.allowFullscreen = true;
    ifr.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    player.appendChild(ifr);

    var exp = document.createElement('button');
    exp.type = 'button';
    exp.className = 'player-expand';
    exp.innerHTML = ICON_EXPAND + '<span>كبّر</span>';
    exp.setAttribute('aria-label', 'كبّر الفيديو على قد الشاشة');
    exp.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      analysisExpand(player.className.indexOf('is-expanded') < 0);
    });
    player.appendChild(exp);

    player.hidden = false;
    Array.prototype.forEach.call(document.querySelectorAll('#analysis-modal .analysis-card'), function (el) {
      el.className = el.className.replace(/\s*is-current/g, '');
    });
    if (card) card.className += ' is-current';
    if (player.scrollIntoView) player.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /* كارت واحد للفيديو: صورة + عنوان + بيانات. بيتستخدم في نتايج الألفا
     وفي اقتراحات القناة الكبيرة، والاتنين بيشتغلوا في نفس المشغّل جوه الموقع. */
  function analysisCardEl(item) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'analysis-card';
      btn.setAttribute('aria-label', 'شغّل: ' + item.t);

      var th = document.createElement('span');
      th.className = 'analysis-thumb';
      var img = document.createElement('img');
      img.src = item.p ? 'assets/thumbs/' + item.id + '.webp' : analysisThumb(item.id);
      img.alt = 'غلاف فيديو: ' + item.t;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.width = 480; img.height = 270;
      img.addEventListener('error', function () {
        if (img.getAttribute('data-fb') !== '1') {
          img.setAttribute('data-fb', '1');
          img.src = 'https://i.ytimg.com/vi/' + item.id + '/hqdefault.jpg';
          return;
        }
        img.remove();
      });
      th.appendChild(img);
      if (item.d) {
        var du = document.createElement('span');
        du.className = 'analysis-dur';
        du.textContent = item.d;
        th.appendChild(du);
      }

      var body = document.createElement('span');
      body.className = 'analysis-card-body';
      var tt = document.createElement('span');
      tt.className = 'analysis-card-title';
      tt.textContent = item.t;
      var meta = document.createElement('span');
      meta.className = 'analysis-card-meta';
      meta.textContent = [analysisDate(item.dt), item.v ? fmtViews(item.v) : ''].filter(Boolean).join(' · ');
      body.appendChild(tt);
      if (meta.textContent) body.appendChild(meta);

      btn.appendChild(th);
      btn.appendChild(body);
      btn.addEventListener('click', function () { analysisPlay(item, btn); });
      li.appendChild(btn);
      return li;
  }

  function analysisRender(list) {
    var grid = document.getElementById('analysis-grid');
    if (!grid) return;
    grid.textContent = '';
    list.forEach(function (item) {
      grid.appendChild(analysisCardEl(item));
    });
  }

  /* لو السهم مش موجود على قناة الألفا: بنقولها بصراحة، وبنعرض أقرب حاجة
     على القناة الكبيرة (Mr_Alva) كروابط لصفحاتها على الموقع. */
  function analysisFallbackHide() {
    var box = document.getElementById('analysis-fallback');
    if (!box) return;
    box.hidden = true;
    var list = document.getElementById('analysis-fallback-list');
    if (list) list.textContent = '';
    var note = document.getElementById('analysis-fallback-note');
    if (note) note.textContent = '';
  }

  function analysisFallback(q, qt, qn) {
    var box = document.getElementById('analysis-fallback');
    var note = document.getElementById('analysis-fallback-note');
    var list = document.getElementById('analysis-fallback-list');
    if (!box || !note || !list) return false;
    var pool = VIDEOS.map(function (v) {
      var copy = {};
      for (var k in v) copy[k] = v[k];
      copy.p = 1; // ليه صفحة وصورة محلية على الموقع
      return copy;
    });
    var seen = {};
    pool.forEach(function (v) { seen[v.id] = 1; });
    Object.keys(EXTRA || {}).forEach(function (id) {
      var e = EXTRA[id];
      if (!e || !e.t || seen[id]) return;
      pool.push({ id: id, t: e.t, d: e.d, x: 1 });
    });
    var res = rank(pool, qt, qn, 6, 0.12);
    var items = res.scored ? res.scored.map(function (x) { return x.it; }) : res.items;
    if (res.scored && qt.length > 1) {
      var strict = res.scored.filter(function (x) { return x.all; }).map(function (x) { return x.it; });
      if (strict.length) items = strict;
    }
    items = items.slice(0, 4);
    if (!items.length) { analysisFallbackHide(); return false; }

    note.textContent = '';
    note.appendChild(document.createTextNode('«' + String(q).trim() + '» لسه مااتغطاش على قناة الألفا. '));
    var b = document.createElement('b');
    b.textContent = 'بس عندنا عليه فيديوهات على القناة الكبيرة:';
    note.appendChild(b);

    list.textContent = '';
    items.forEach(function (it) {
      list.appendChild(analysisCardEl(it));
    });
    box.hidden = false;
    return true;
  }

  function analysisFilter() {
    var input = document.getElementById('analysis-q');
    var empty = document.getElementById('analysis-empty');
    if (!ANALYSIS.length) return;
    var q = input ? input.value : '';
    var qn = sq(q);
    var qt = (qn ? qn.split(' ') : []).filter(function (t) { return t && !STOP[t]; });
    if (!qt.length) qt = qn ? qn.split(' ') : [];
    if (!qt.length) {
      if (empty) { empty.hidden = true; empty.textContent = ''; }
      analysisFallbackHide();
      analysisRender(ANALYSIS.slice(0, 3));
      return;
    }
    var res = rank(ANALYSIS, qt, qn, 6, 0.12);
    var list = res.scored ? res.scored.map(function (x) { return x.it; }) : res.items;
    if (res.scored && qt.length > 1) {
      var strict = res.scored.filter(function (x) { return x.all; }).map(function (x) { return x.it; });
      if (strict.length) list = strict;
    }
    /* تغطية حقيقية على قناة الألفا = نتيجة مطابقة، مش تشابه بعيد */
    var covered = !!(res.scored && res.scored.length);
    if (!covered) {
      var helped = analysisFallback(q, qt, qn);
      if (empty) {
        if (helped) {
          empty.hidden = false;
          empty.textContent = 'ودي أقرب فيديوهات على قناة الألفا لحد ما نغطي السهم ده.';
        } else if (list.length) {
          empty.hidden = true;
          empty.textContent = '';
        } else {
          empty.hidden = false;
          empty.textContent = 'مفيش حاجة بالكلمة دي على القناة الكبيرة كمان. دي آخر ٣ فيديوهات على قناة الألفا.';
        }
      }
      analysisRender((list.length ? list : ANALYSIS).slice(0, 3));
      return;
    }
    if (empty) { empty.hidden = true; empty.textContent = ''; }
    analysisFallbackHide();
    analysisRender(list.slice(0, 9));
  }

  function analysisOpen() {
    var modal = document.getElementById('analysis-modal');
    if (!modal) return;
    analysisLastFocus = document.activeElement;
    analysisFilter();
    modal.hidden = false;
    document.body.className += ' analysis-open';
    var input = document.getElementById('analysis-q');
    if (input) input.focus();
  }

  function analysisClose() {
    var modal = document.getElementById('analysis-modal');
    if (!modal) return;
    modal.hidden = true;
    document.body.className = document.body.className.replace(/\s*analysis-open/g, '');
    analysisClear();
    var input = document.getElementById('analysis-q');
    if (input) input.value = '';
    if (analysisLastFocus && analysisLastFocus.focus) analysisLastFocus.focus();
  }

  var analysisCta = document.getElementById('analysis-cta');
  if (analysisCta) analysisCta.addEventListener('click', analysisOpen);
  Array.prototype.forEach.call(document.querySelectorAll('[data-analysis-close]'), function (el) {
    el.addEventListener('click', analysisClose);
  });
  var analysisInput = document.getElementById('analysis-q');
  if (analysisInput) analysisInput.addEventListener('input', analysisFilter);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' || e.key === 'Esc') {
      var m = document.getElementById('analysis-modal');
      var pl = document.getElementById('analysis-player');
      if (pl && pl.className.indexOf('is-expanded') >= 0) { analysisExpand(false); return; }
      if (m && !m.hidden) analysisClose();
    }
  });
  if (ANALYSIS.length) analysisFilter();

  /* ---------------- التعليقات ---------------- */
  var CAPI = 'https://alva-comments.alva9.workers.dev';
  var cBox = document.getElementById('comments');
  var cList = document.getElementById('comment-list');
  var cMoreWrap = document.getElementById('c-more-wrap');
  var cMore = document.getElementById('c-more');
  var cForm = document.getElementById('comment-form');
  var cMsg = document.getElementById('c-msg');
  var cName = document.getElementById('c-name');
  var cBody = document.getElementById('c-body');
  var cHp = document.getElementById('c-website');
  var cSend = document.getElementById('c-send');
  var cEmpty = document.getElementById('c-empty');
  var cItems = [], cCursor = null, cHasMore = false, cShown = 3, cBusy = false;
  var CKEY = '0x4AAAAAAG1RmwTPPCxU0TIZ';
  var cWidget = null, cWidgetTries = 0;

  /* الودجت بيتعمل صراحةً بعد ما القسم يظهر، لأن Turnstile مش بيرسم جوه حاجة مخفية */
  function cMountWidget() {
    var box = document.getElementById('c-turnstile');
    if (!box || cWidget !== null) return;
    if (window.turnstile && window.turnstile.render) {
      try {
        cWidget = window.turnstile.render(box, { sitekey: CKEY, theme: 'dark', language: 'ar', appearance: 'interaction-only' });
      } catch (e) { cWidget = null; }
      return;
    }
    if (cWidgetTries++ < 60) setTimeout(cMountWidget, 250);
  }

  function cHide() { if (cBox) cBox.hidden = true; }

  function cSay(text, kind) {
    if (!cMsg) return;
    if (!text) { cMsg.hidden = true; cMsg.textContent = ''; cMsg.className = 'c-msg'; return; }
    cMsg.textContent = text;
    cMsg.className = 'c-msg ' + (kind || '');
    cMsg.hidden = false;
  }

  function cArabicNum(n) { return String(n); }

  function cPlural(n, one, two, few, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return cArabicNum(n) + ' ' + few;
    return cArabicNum(n) + ' ' + many;
  }

  function cTime(iso) {
    if (!iso) return '';
    var t = Date.parse(iso);
    if (isNaN(t)) return '';
    var mins = Math.floor((Date.now() - t) / 60000);
    if (mins < 1) return 'دلوقتي';
    if (mins < 60) return 'قبل ' + cPlural(mins, 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة');
    var hrs = Math.floor(mins / 60);
    if (hrs < 24) return 'قبل ' + cPlural(hrs, 'ساعة', 'ساعتين', 'ساعات', 'ساعة');
    var days = Math.floor(hrs / 24);
    if (days < 7) return 'قبل ' + cPlural(days, 'يوم', 'يومين', 'أيام', 'يوم');
    try {
      return new Date(t).toLocaleDateString('ar-EG', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', year: 'numeric' });
    } catch (e) {
      return new Date(t).toISOString().slice(0, 10);
    }
  }

  function cNode(item) {
    var li = document.createElement('li');
    li.className = 'comment';
    var head = document.createElement('div');
    head.className = 'comment-head';
    var nm = document.createElement('span');
    nm.className = 'comment-name';
    nm.textContent = (item.name && String(item.name).trim()) || 'زائر';
    var tm = document.createElement('span');
    tm.className = 'comment-time';
    tm.textContent = cTime(item.created_at);
    head.appendChild(nm);
    head.appendChild(tm);
    var bd = document.createElement('p');
    bd.className = 'comment-body';
    bd.textContent = String(item.body || '');
    li.appendChild(head);
    li.appendChild(bd);
    return li;
  }

  function cUpdateMore() {
    if (!cMoreWrap || !cMore) return;
    var buffered = Math.max(0, cItems.length - cShown);
    if (buffered > 0) {
      cMoreWrap.hidden = false;
      cMore.textContent = 'شوف المزيد (' + buffered + ')';
    } else if (cHasMore) {
      cMoreWrap.hidden = false;
      cMore.textContent = 'شوف المزيد';
    } else {
      cMoreWrap.hidden = true;
    }
  }

  function cRender() {
    if (!cList) return;
    cList.textContent = '';
    cItems.slice(0, cShown).forEach(function (it) { cList.appendChild(cNode(it)); });
    if (cEmpty) cEmpty.hidden = cItems.length > 0;
    cUpdateMore();
  }

  function cLoad(cursor, revealMore) {
    if (!cBox || cBusy) return;
    cBusy = true;
    var url = CAPI + '/api/comments?limit=20' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : '');
    fetch(url, { headers: { 'accept': 'application/json' } })
      .then(function (r) {
        if (!r.ok) throw new Error('read failed');
        return r.json();
      })
      .then(function (d) {
        if (!d || !Array.isArray(d.comments)) throw new Error('bad shape');
        cItems = cItems.concat(d.comments);
        cCursor = d.next_cursor || null;
        cHasMore = !!d.has_more;
        if (revealMore) cShown = Math.min(cItems.length, cShown + 3);
        cBox.hidden = false;
        cRender();
        cMountWidget();
      })
      .catch(function () { cHide(); })
      .then(function () { cBusy = false; });
  }

  if (cMore) {
    cMore.addEventListener('click', function () {
      if (cBusy) return;
      if (cItems.length > cShown) {
        cShown = Math.min(cItems.length, cShown + 3);
        cRender();
        return;
      }
      if (cHasMore && cCursor) cLoad(cCursor, true);
    });
  }

  function cToken() {
    try {
      if (window.turnstile && window.turnstile.getResponse) {
        var t = cWidget !== null ? window.turnstile.getResponse(cWidget) : window.turnstile.getResponse();
        return t || '';
      }
    } catch (e) { /* ignore */ }
    return '';
  }

  function cResetWidget() {
    try {
      if (window.turnstile && window.turnstile.reset) {
        if (cWidget !== null) window.turnstile.reset(cWidget);
        else window.turnstile.reset();
      }
    } catch (e) { /* ignore */ }
  }

  if (cForm) {
    cForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (cBusy) return;
      var name = (cName && cName.value ? cName.value : '').trim();
      var body = (cBody && cBody.value ? cBody.value : '').trim();
      if (body.length < 2) { cSay('اكتب تعليق أطول شوية.', 'warn'); if (cBody) cBody.focus(); return; }
      if (body.length > 2000) { cSay('التعليق أطول من 2000 حرف.', 'warn'); return; }
      var token = cToken();
      if (!token) { cSay('استنى ثانية لحد ما التحقق يخلص، وبعدين ابعت تاني.', 'warn'); return; }
      var payload = { name: name, body: body, turnstile_token: token, website: (cHp && cHp.value) || '' };
      cBusy = true;
      if (cSend) cSend.disabled = true;
      cSay('', null);
      fetch(CAPI + '/api/comments', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'accept': 'application/json' },
        body: JSON.stringify(payload)
      })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, d: d || {} }; });
        })
        .then(function (res) {
          var d = res.d || {};
          if (res.status === 201 && d.comment) {
            cItems.unshift(d.comment);
            if (cShown < 3) cShown = 3;
            cRender();
            if (cBody) cBody.value = '';
            cSay('تم نشر تعليقك. شكرًا!', 'ok');
          } else if (res.status === 202) {
            if (cBody) cBody.value = '';
            cSay(d.message || 'تم استلام تعليقك، هيظهر بعد المراجعة.', 'ok');
          } else if (res.status === 429) {
            var secs = Number(d.retry_after_seconds || 0);
            var wait = secs > 60 ? Math.round(secs / 60) + ' دقيقة' : (secs ? secs + ' ثانية' : 'شوية');
            cSay('بعت تعليقات كتير في وقت قصير. جرب تاني بعد ' + wait + '.', 'warn');
          } else if (res.status === 400) {
            if (d.error === 'too_long') cSay('التعليق أطول من المسموح.', 'warn');
            else cSay('التعليق مش مناسب للنشر. جرب صياغة تانية.', 'warn');
          } else if (res.status === 403) {
            cSay('التحقق من المتصفح فشل. جرب تاني.', 'warn');
          } else {
            cSay('حصلت مشكلة، جرب تاني بعد شوية.', 'warn');
          }
        })
        .catch(function () { cSay('حصلت مشكلة في الاتصال، جرب تاني.', 'warn'); })
        .then(function () {
          cBusy = false;
          if (cSend) cSend.disabled = false;
          cResetWidget();
        });
    });
  }

  cLoad(null, false);

  updateFilterNav();
  renderVideos(true);
  state.sShown = shortsPerView();
  renderShorts(true);
  renderPlaylists(true);
  renderQuotes();

  if (location.hash.indexOf('#playlist-') === 0) {
    var pid = location.hash.replace('#playlist-', '');
    if (document.getElementById('playlist-' + pid)) {
      setTimeout(function () { openPlaylist(pid, true); }, 60);
    }
  }

  var rs;
  window.addEventListener('resize', function () {
    clearTimeout(rs);
    rs = setTimeout(function () { syncShortsCount(); updateFilterNav(); }, 160);
  });
})();

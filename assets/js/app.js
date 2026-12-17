(function () {
  'use strict';

  var VIDEOS = window.VIDEOS || [];
  var META = window.SITE_META || { cats: [] };
  var PAGE = 12;

  var state = { cat: 'all', q: '', shown: PAGE };

  var grid = document.getElementById('grid');
  var filters = document.getElementById('filters');
  var moreBtn = document.getElementById('more');
  var empty = document.getElementById('empty');
  var search = document.getElementById('q');
  var statCount = document.getElementById('stat-count');
  var year = document.getElementById('year');

  if (year) year.textContent = String(new Date().getFullYear());
  if (statCount) statCount.textContent = String(VIDEOS.length);

  /* ---------- helpers ---------- */
  function norm(s) {
    return String(s || '')
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function trimNum(n) {
    return n.toFixed(1).replace(/\.0$/, '');
  }

  function fmtViews(n) {
    if (!n) return '';
    if (n >= 1000000) return trimNum(n / 1000000) + ' مليون مشاهدة';
    if (n >= 1000) return trimNum(n / 1000) + ' ألف مشاهدة';
    return n + ' مشاهدة';
  }

  function catLabel(id) {
    for (var i = 0; i < META.cats.length; i++) {
      if (META.cats[i].id === id) return META.cats[i].label;
    }
    return '';
  }

  function counts() {
    var map = { all: VIDEOS.length };
    VIDEOS.forEach(function (v) {
      map[v.c] = (map[v.c] || 0) + 1;
    });
    return map;
  }

  function filtered() {
    var q = norm(state.q);
    return VIDEOS.filter(function (v) {
      if (state.cat !== 'all' && v.c !== state.cat) return false;
      if (q && norm(v.t).indexOf(q) === -1) return false;
      return true;
    });
  }

  /* ---------- filters ---------- */
  function buildFilters() {
    var c = counts();
    var items = [{ id: 'all', label: 'الكل' }].concat(META.cats);
    filters.innerHTML = '';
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
        Array.prototype.forEach.call(filters.children, function (el) {
          el.setAttribute('aria-pressed', el.dataset.cat === state.cat ? 'true' : 'false');
        });
        render(true);
      });
      filters.appendChild(b);
    });
  }

  /* ---------- cards ---------- */
  var PLAY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13l11-6.5z"/></svg>';

  function card(v) {
    var a = document.createElement('a');
    a.className = 'card';
    a.href = 'https://www.youtube.com/watch?v=' + v.id;
    a.target = '_blank';
    a.rel = 'noopener';
    a.dataset.id = v.id;
    a.setAttribute('aria-label', v.t + ' — تشغيل على الموقع');

    var thumb = document.createElement('div');
    thumb.className = 'thumb';

    var img = document.createElement('img');
    var local = 'assets/thumbs/' + v.id + '.webp';
    var remote = 'https://i.ytimg.com/vi/' + v.id + '/hqdefault.jpg';
    img.src = v.r ? remote : local;
    img.alt = '';
    img.width = 480;
    img.height = 270;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', function () {
      if (img.src !== remote) img.src = remote;
    });
    thumb.appendChild(img);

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
    bits.push(catLabel(v.c));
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
    body.appendChild(meta);
    a.appendChild(body);

    a.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      embed(a, v);
    });

    return a;
  }

  function embed(a, v) {
    var wrap = document.createElement('article');
    wrap.className = 'card is-playing';

    var frame = document.createElement('div');
    frame.className = 'frame';
    var iframe = document.createElement('iframe');
    iframe.src = 'https://www.youtube-nocookie.com/embed/' + v.id + '?autoplay=1&rel=0&modestbranding=1&playsinline=1';
    iframe.title = v.t;
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    frame.appendChild(iframe);
    wrap.appendChild(frame);

    var body = document.createElement('div');
    body.className = 'card-body';
    var h = document.createElement('h3');
    h.className = 'card-title';
    h.textContent = v.t;
    body.appendChild(h);
    var link = document.createElement('a');
    link.className = 'card-meta';
    link.href = 'https://www.youtube.com/watch?v=' + v.id;
    link.target = '_blank';
    link.rel = 'noopener';
    link.style.textDecoration = 'none';
    link.textContent = 'شوفه على يوتيوب ↗';
    body.appendChild(link);
    wrap.appendChild(body);

    a.replaceWith(wrap);
  }

  /* ---------- render ---------- */
  function render(reset) {
    var list = filtered();
    if (reset) grid.innerHTML = '';

    var start = reset ? 0 : grid.children.length;
    var end = Math.min(state.shown, list.length);
    var frag = document.createDocumentFragment();
    for (var i = start; i < end; i++) {
      frag.appendChild(card(list[i]));
    }
    grid.appendChild(frag);

    empty.hidden = list.length !== 0;
    moreBtn.hidden = list.length <= state.shown;
    moreBtn.textContent = 'شوف المزيد (' + Math.max(0, list.length - state.shown) + ')';
  }

  moreBtn.addEventListener('click', function () {
    state.shown += PAGE;
    render(false);
  });

  var t;
  search.addEventListener('input', function () {
    clearTimeout(t);
    var val = search.value;
    t = setTimeout(function () {
      state.q = val;
      state.shown = PAGE;
      render(true);
    }, 140);
  });

  buildFilters();
  render(true);
})();

/* Project Norsk — course search and progress.
 *
 * Homepage:     search across every lesson (titles, headings and 1,400+ vocabulary
 *               pairs in both languages), per-level progress, resume where you left off.
 * Lesson pages: reading position bar and a "mark as done" control.
 *
 * Everything is stored in localStorage; there is no account and no server.
 */
(function () {
  'use strict';

  var DONE_KEY = 'norsk-done';
  var LAST_KEY = 'norsk-last';

  function read(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  function doneList() { var d = read(DONE_KEY, []); return Array.isArray(d) ? d : []; }
  function isDone(path) { return doneList().indexOf(path) !== -1; }
  function setDone(path, on) {
    var list = doneList();
    var i = list.indexOf(path);
    if (on && i === -1) list.push(path);
    if (!on && i !== -1) list.splice(i, 1);
    write(DONE_KEY, list);
  }

  /* "…/a2/lesson-01.html" -> "a2/lesson-01.html" */
  function currentPath() {
    var parts = location.pathname.split('/').filter(Boolean);
    return parts.slice(-2).join('/');
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ---------------- Lesson pages ---------------- */

  function lessonChrome() {
    var main = document.querySelector('main');
    var badge = document.querySelector('.badge');
    if (!main || !badge) return;

    var path = currentPath();
    write(LAST_KEY, { path: path, title: (document.querySelector('h1') || {}).textContent || path });

    // Tint the page with its own level colour.
    var level = (badge.className.match(/badge-(a1|a2|b1|b2|ref)/) || [])[1];
    if (level) document.documentElement.setAttribute('data-level', level);

    // Reading position.
    var bar = el('div', 'read-bar');
    var fill = el('div', 'read-bar-fill');
    bar.appendChild(fill);
    document.body.appendChild(bar);

    var ticking = false;
    function update() {
      var h = document.documentElement;
      var max = h.scrollHeight - h.clientHeight;
      var pct = max > 0 ? (h.scrollTop / max) * 100 : 0;
      fill.style.width = Math.min(100, Math.max(0, pct)) + '%';
      ticking = false;
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
    }, { passive: true });
    update();

    // Mark as done.
    var nav = document.querySelector('.bottom-nav');
    if (!nav) return;
    var btn = el('button', 'done-btn');
    btn.type = 'button';
    function sync() {
      var on = isDone(path);
      btn.classList.toggle('is-done', on);
      btn.textContent = on ? '✓ Done' : 'Mark as done';
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.title = on ? 'Completed — click to undo' : 'Mark this page as completed';
    }
    btn.addEventListener('click', function () { setDone(path, !isDone(path)); sync(); });
    sync();
    nav.insertBefore(btn, nav.firstChild);
  }

  /* ---------------- Homepage ---------------- */

  var LEVEL_NAMES = { a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2', ref: 'Ref' };

  function normalise(s) { return (s || '').toLowerCase(); }

  function buildHaystacks(pages) {
    pages.forEach(function (p) {
      p._title = normalise(p.label + ' ' + p.title);
      p._body = normalise(p.intro + ' ' + p.headings.join(' '));
      p._terms = p.terms.map(function (t) { return normalise(t[0] + ' ' + t[1]); });
    });
  }

  function search(pages, query) {
    var tokens = normalise(query).split(/\s+/).filter(Boolean);
    if (!tokens.length) return [];
    var out = [];
    pages.forEach(function (p) {
      var score = 0;
      var hits = [];
      tokens.forEach(function (tok) {
        if (p._title.indexOf(tok) !== -1) score += 10;
        if (p._body.indexOf(tok) !== -1) score += 4;
        for (var i = 0; i < p._terms.length; i++) {
          if (p._terms[i].indexOf(tok) !== -1) {
            score += 5;
            if (hits.length < 4 && hits.indexOf(p.terms[i]) === -1) hits.push(p.terms[i]);
            break;
          }
        }
      });
      if (score > 0) out.push({ page: p, score: score, hits: hits });
    });
    out.sort(function (a, b) { return b.score - a.score || a.page.order - b.page.order; });
    return out.slice(0, 40);
  }

  function resultRow(r) {
    var p = r.page;
    var a = el('a', 'result');
    a.href = p.path;
    var head = el('span', 'result-head');
    head.appendChild(el('span', 'result-lv lv-' + p.level, LEVEL_NAMES[p.level] || p.level));
    head.appendChild(el('span', 'result-label', p.label));
    head.appendChild(el('span', 'result-title', p.title));
    a.appendChild(head);
    if (r.hits.length) {
      var hits = el('span', 'result-hits');
      r.hits.forEach(function (t) {
        var h = el('span', 'hit');
        h.appendChild(el('b', null, t[0]));
        h.appendChild(document.createTextNode(' — ' + t[1]));
        hits.appendChild(h);
      });
      a.appendChild(hits);
    }
    if (isDone(p.path)) a.appendChild(el('span', 'result-done', '✓'));
    return a;
  }

  /* Decorative waveform along the base of the hero. Bar heights follow a fixed
     wave so it looks composed rather than random; audio.js starts the animation
     while something is actually being spoken. */
  function buildWave() {
    var wave = document.getElementById('wave');
    if (!wave) return;
    var bars = 48;
    for (var i = 0; i < bars; i++) {
      var t = i / bars * Math.PI * 6;
      var h = 18 + 46 * Math.abs(Math.sin(t)) + 14 * Math.abs(Math.sin(t * 0.37));
      var s = document.createElement('span');
      s.style.height = h.toFixed(1) + '%';
      s.style.animationDelay = (i % 12) * 0.08 + 's';
      wave.appendChild(s);
    }
  }

  function homeChrome() {
    var hero = document.querySelector('.hero .wrap');
    if (!hero) return;
    buildWave();

    // Resume link
    var last = read(LAST_KEY, null);
    if (last && last.path) {
      var resume = el('a', 'resume');
      resume.href = last.path;
      resume.appendChild(el('span', 'resume-k', 'Continue'));
      resume.appendChild(el('span', 'resume-t', last.title));
      var ctas = hero.querySelector('.cta-row');
      if (ctas) ctas.parentNode.insertBefore(resume, ctas.nextSibling);
    }

    // Completed cards + per-level progress
    var done = doneList();
    // .tool is the reference pages; they count toward progress too, so they get
    // the same completed treatment as lesson cards.
    document.querySelectorAll('.card, .tool').forEach(function (item) {
      if (done.indexOf(item.getAttribute('href')) !== -1) item.classList.add('is-done');
    });
    document.querySelectorAll('.tier').forEach(function (tier) {
      var cards = tier.querySelectorAll('.card, .tool');
      if (!cards.length) return;
      var total = cards.length;
      var n = 0;
      cards.forEach(function (c) { if (done.indexOf(c.getAttribute('href')) !== -1) n++; });
      var head = tier.querySelector('.tier-head');
      if (!head) return;
      var wrapEl = el('span', 'tier-prog');
      var track = el('span', 'tier-prog-track');
      var fill = el('span', 'tier-prog-fill');
      fill.style.width = (total ? (n / total) * 100 : 0) + '%';
      track.appendChild(fill);
      wrapEl.appendChild(track);
      wrapEl.appendChild(el('span', 'tier-prog-n', n + '/' + total));
      head.appendChild(wrapEl);
    });

    // Search
    var box = document.getElementById('search');
    var results = document.getElementById('results');
    if (!box || !results) return;

    fetch('search-index.json')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var pages = data.pages || [];
        buildHaystacks(pages);
        box.disabled = false;
        box.placeholder = 'Search 64 lessons and 1,400 phrases — try “doctor”, “ikke”, or “past tense”';

        var bands = document.querySelectorAll('.tier, .band-anatomy');
        function run() {
          var q = box.value.trim();
          results.innerHTML = '';
          if (!q) {
            results.hidden = true;
            bands.forEach(function (b) { b.hidden = false; });
            return;
          }
          var found = search(pages, q);
          results.hidden = false;
          bands.forEach(function (b) { b.hidden = true; });
          var head = el('p', 'results-head',
            found.length ? found.length + (found.length === 40 ? '+' : '') + ' pages match “' + q + '”'
                         : 'Nothing matches “' + q + '”. Try a Norwegian word, or an English one.');
          results.appendChild(head);
          found.forEach(function (r) { results.appendChild(resultRow(r)); });
        }
        box.addEventListener('input', run);
        box.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') { box.value = ''; run(); box.blur(); }
        });
      })
      .catch(function () {
        // Most likely cause: the page was opened straight off disk, where the
        // browser blocks fetch(). Everything else on the site still works.
        box.placeholder = 'Search needs the site served over http — run it with Docker';
      });
  }

  function init() {
    if (document.body.classList.contains('home')) homeChrome();
    else lessonChrome();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

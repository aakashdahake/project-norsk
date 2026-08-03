/* Project Norsk — flashcards with spaced repetition.
 *
 * Cards are built from the same vocabulary the lessons teach (search-index.json),
 * so there is no separate deck to maintain. Scheduling is a trimmed SM-2: each
 * card carries an interval, an ease factor and a due date, all in localStorage.
 *
 * Three study modes, because "recognise the written word" is not the skill that
 * needs work here:
 *   listen  — hear it first, text hidden (trains the ear)
 *   no-en   — Norwegian shown, recall the meaning
 *   en-no   — English shown, produce the Norwegian
 */
(function () {
  'use strict';

  var SRS_KEY = 'norsk-srs';
  var PREF_KEY = 'norsk-fc-prefs';
  var NEW_PER_SESSION = 20;
  var DAY = 86400000;

  var LEVEL_NAMES = { a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2', ref: 'Ref' };

  var pages = [];
  var cards = [];          // every unique card
  var queue = [];          // current session
  var currentCard = null;
  var revealed = false;
  var session = { done: 0, again: 0 };
  var prefs = { mode: 'listen', autoplay: true };

  function readJSON(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch (e) { return fallback; }
  }
  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  var srs = readJSON(SRS_KEY, {});
  function saveSrs() { writeJSON(SRS_KEY, srs); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ---------------- Scheduling ---------------- */

  function stateOf(card) { return srs[card.key] || null; }
  function isDue(card) {
    var s = stateOf(card);
    return !!s && s.due <= Date.now();
  }
  function isNew(card) { return !stateOf(card); }

  /* Trimmed SM-2. grade: 0 again, 1 hard, 2 good, 3 easy. */
  function schedule(card, grade) {
    var s = stateOf(card) || { ivl: 0, ef: 2.5, reps: 0, due: 0 };

    if (grade === 0) {
      s.reps = 0;
      s.ivl = 0;
      s.ef = Math.max(1.3, s.ef - 0.2);
      s.due = Date.now();                    // comes back later this session
    } else {
      if (grade === 1) {
        s.ef = Math.max(1.3, s.ef - 0.15);
        s.ivl = s.reps === 0 ? 1 : Math.max(1, Math.round(s.ivl * 1.2));
      } else if (grade === 2) {
        s.ivl = s.reps === 0 ? 1 : (s.reps === 1 ? 3 : Math.round(s.ivl * s.ef));
      } else {
        s.ef = Math.min(2.8, s.ef + 0.15);
        s.ivl = s.reps === 0 ? 3 : Math.round(s.ivl * s.ef * 1.3);
      }
      s.reps += 1;
      s.due = Date.now() + s.ivl * DAY;
    }
    srs[card.key] = s;
    saveSrs();
    return s;
  }

  function describeNext(card, grade) {
    if (grade === 0) return 'soon';
    var s = stateOf(card) || { ivl: 0, ef: 2.5, reps: 0 };
    var ivl;
    if (grade === 1) ivl = s.reps === 0 ? 1 : Math.max(1, Math.round(s.ivl * 1.2));
    else if (grade === 2) ivl = s.reps === 0 ? 1 : (s.reps === 1 ? 3 : Math.round(s.ivl * s.ef));
    else ivl = s.reps === 0 ? 3 : Math.round(s.ivl * s.ef * 1.3);
    if (ivl < 30) return ivl + 'd';
    return Math.round(ivl / 30) + 'mo';
  }

  /* ---------------- Building the pool ---------------- */

  function buildCards() {
    var seen = {};
    pages.forEach(function (p) {
      (p.terms || []).forEach(function (t) {
        // t[3] marks rows that came from a table with a real English column.
        // Dialect and fast-speech comparison tables are searchable but make poor cards.
        if (t[3] !== 1) return;
        var no = (t[0] || '').trim();
        var en = (t[1] || '').trim();
        if (!no || !en) return;
        // A few pages use glossed tables for strategy notes rather than vocabulary
        // ("1. Ride the stressed words" → a paragraph). Those aren't cards.
        if (no.length > 60 || en.length > 130 || /^\d+[.)]\s/.test(no)) return;
        var key = no.toLowerCase();
        if (seen[key]) return;               // same word taught twice — one card
        seen[key] = true;
        cards.push({
          key: key, no: no, en: en, sounds: (t[2] || '').trim(),
          level: p.level, path: p.path, label: p.label, title: p.title
        });
      });
    });
  }

  function deckCards(deck) {
    if (deck.type === 'all') return cards.slice();
    if (deck.type === 'level') return cards.filter(function (c) { return c.level === deck.id; });
    if (deck.type === 'page') return cards.filter(function (c) { return c.path === deck.id; });
    if (deck.type === 'due') return cards.filter(isDue);
    return [];
  }

  function shuffle(list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = list[i]; list[i] = list[j]; list[j] = t;
    }
    return list;
  }

  /* ---------------- Deck picker ---------------- */

  function countsFor(list) {
    var due = 0, fresh = 0;
    list.forEach(function (c) { if (isNew(c)) fresh++; else if (isDue(c)) due++; });
    return { due: due, fresh: fresh, total: list.length };
  }

  function deckButton(deck, name, sub, list) {
    var c = countsFor(list);
    var b = el('button', 'deck');
    b.type = 'button';
    b.appendChild(el('span', 'deck-name', name));
    if (sub) b.appendChild(el('span', 'deck-sub', sub));
    var meta = el('span', 'deck-meta');
    if (c.due) meta.appendChild(el('span', 'pill pill-due', c.due + ' due'));
    if (c.fresh) meta.appendChild(el('span', 'pill pill-new', c.fresh + ' new'));
    if (!c.due && !c.fresh) meta.appendChild(el('span', 'pill pill-rest', 'all scheduled'));
    b.appendChild(meta);
    if (!c.total) b.disabled = true;
    b.addEventListener('click', function () { startSession(deck, name); });
    return b;
  }

  function renderPicker() {
    var host = document.getElementById('picker');
    host.innerHTML = '';

    var dueAll = cards.filter(isDue);
    var studied = Object.keys(srs).length;

    var summary = el('div', 'fc-summary');
    summary.appendChild(statBlock(cards.length, 'cards in the course'));
    summary.appendChild(statBlock(dueAll.length, 'due for review'));
    summary.appendChild(statBlock(studied, 'seen so far'));
    host.appendChild(summary);

    if (dueAll.length) {
      var row = el('div', 'deck-grid');
      row.appendChild(deckButton({ type: 'due' }, 'Review everything due', 'Across all levels', dueAll));
      host.appendChild(row);
    }

    host.appendChild(el('p', 'band-title', 'By level'));
    var levels = el('div', 'deck-grid');
    ['a1', 'a2', 'b1', 'b2'].forEach(function (lv) {
      var list = cards.filter(function (c) { return c.level === lv; });
      if (!list.length) return;
      levels.appendChild(deckButton({ type: 'level', id: lv }, LEVEL_NAMES[lv], list.length + ' cards', list));
    });
    var everything = cards.slice();
    levels.appendChild(deckButton({ type: 'all' }, 'Everything', everything.length + ' cards', everything));
    host.appendChild(levels);

    host.appendChild(el('p', 'band-title', 'By lesson'));
    var lessons = el('div', 'deck-grid deck-grid-tight');
    pages.forEach(function (p) {
      var list = cards.filter(function (c) { return c.path === p.path; });
      if (!list.length) return;
      lessons.appendChild(deckButton({ type: 'page', id: p.path },
        p.label === 'Reference' ? p.title : p.label, p.label === 'Reference' ? '' : p.title, list));
    });
    host.appendChild(lessons);
  }

  function statBlock(n, label) {
    var d = el('div', 'fc-stat');
    d.appendChild(el('b', null, String(n)));
    d.appendChild(el('span', null, label));
    return d;
  }

  /* ---------------- Session ---------------- */

  function startSession(deck, name) {
    var list = deckCards(deck);
    var due = shuffle(list.filter(isDue));
    var fresh = shuffle(list.filter(isNew)).slice(0, NEW_PER_SESSION);
    queue = shuffle(due.concat(fresh));

    if (!queue.length) {
      // Nothing scheduled — let them drill anyway rather than hitting a dead end.
      queue = shuffle(list).slice(0, 20);
    }
    session = { done: 0, again: 0, name: name, total: queue.length };
    document.getElementById('picker-view').hidden = true;
    document.getElementById('study-view').hidden = false;
    nextCard();
  }

  function endSession() {
    document.getElementById('study-view').hidden = true;
    document.getElementById('picker-view').hidden = false;
    renderPicker();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function nextCard() {
    if (!queue.length) return showDone();
    currentCard = queue.shift();
    revealed = false;
    renderCard();
  }

  function showDone() {
    var stage = document.getElementById('stage');
    stage.innerHTML = '';
    var done = el('div', 'fc-done');
    done.appendChild(el('h2', null, 'Ferdig!'));
    done.appendChild(el('p', null, session.done + ' cards reviewed'
      + (session.again ? ' · ' + session.again + ' marked for another look' : '')));
    var back = el('button', 'btn btn-primary', 'Back to decks');
    back.type = 'button';
    back.addEventListener('click', endSession);
    done.appendChild(back);
    stage.appendChild(done);
    document.getElementById('fc-progress').textContent = '';
  }

  function speak(text, button) {
    if (window.norskSpeak) window.norskSpeak(text, button || null);
  }

  function renderCard() {
    var c = currentCard;
    var stage = document.getElementById('stage');
    stage.innerHTML = '';

    document.getElementById('fc-progress').textContent =
      session.name + ' · ' + (session.total - queue.length) + ' / ' + session.total;

    var card = el('div', 'fc-card');
    var lv = el('span', 'fc-level lv-' + c.level, LEVEL_NAMES[c.level] || c.level);
    card.appendChild(lv);

    var prompt = el('div', 'fc-prompt');
    if (prefs.mode === 'en-no') {
      prompt.appendChild(el('span', 'fc-en-big', c.en));
    } else if (prefs.mode === 'listen') {
      var ear = el('button', 'fc-ear', '▶');
      ear.type = 'button';
      ear.title = 'Play again (R)';
      ear.addEventListener('click', function () { speak(c.no, ear); });
      prompt.appendChild(ear);
      prompt.appendChild(el('span', 'fc-hint', revealed ? '' : 'Listen — what did you hear?'));
    } else {
      prompt.appendChild(el('span', 'fc-no-big', c.no));
    }
    card.appendChild(prompt);

    if (revealed) {
      var ans = el('div', 'fc-answer');
      if (prefs.mode !== 'no-en') ans.appendChild(el('div', 'fc-no-big', c.no));
      if (c.sounds) ans.appendChild(el('div', 'fc-sounds', c.sounds));
      if (prefs.mode !== 'en-no') ans.appendChild(el('div', 'fc-en', c.en));
      var src = el('a', 'fc-src', c.label + ' · ' + c.title);
      src.href = c.path;
      ans.appendChild(src);
      card.appendChild(ans);
    }
    stage.appendChild(card);

    var actions = el('div', 'fc-actions');
    if (!revealed) {
      var show = el('button', 'btn btn-primary fc-show', 'Show answer');
      show.type = 'button';
      show.addEventListener('click', reveal);
      actions.appendChild(show);
      var hintKeys = el('p', 'fc-keys', 'space to reveal · R to replay');
      actions.appendChild(hintKeys);
    } else {
      [['Again', 0], ['Hard', 1], ['Good', 2], ['Easy', 3]].forEach(function (pair, i) {
        var b = el('button', 'grade grade-' + pair[1]);
        b.type = 'button';
        b.appendChild(el('span', 'grade-label', pair[0]));
        b.appendChild(el('span', 'grade-when', describeNext(c, pair[1])));
        b.addEventListener('click', function () { rate(pair[1]); });
        actions.appendChild(b);
      });
      actions.appendChild(el('p', 'fc-keys', '1 Again · 2 Hard · 3 Good · 4 Easy'));
    }
    stage.appendChild(actions);

    if (prefs.mode === 'listen' && prefs.autoplay && !revealed) {
      setTimeout(function () { speak(c.no); }, 120);
    }
  }

  function reveal() {
    if (revealed) return;
    revealed = true;
    renderCard();
    if (prefs.mode !== 'listen' && prefs.autoplay) speak(currentCard.no);
  }

  function rate(grade) {
    if (!revealed) return;
    schedule(currentCard, grade);
    session.done++;
    if (grade === 0) { session.again++; queue.push(currentCard); session.total++; }
    nextCard();
  }

  /* ---------------- Options ---------------- */

  function renderOptions() {
    var host = document.getElementById('options');
    host.innerHTML = '';
    var modes = [
      ['listen', 'Listen first', 'Hear it, then check — trains your ear'],
      ['no-en', 'Norsk → English', 'Recognise the written word'],
      ['en-no', 'English → Norsk', 'Produce it yourself']
    ];
    modes.forEach(function (m) {
      var b = el('button', 'mode' + (prefs.mode === m[0] ? ' is-on' : ''));
      b.type = 'button';
      b.appendChild(el('span', 'mode-name', m[1]));
      b.appendChild(el('span', 'mode-sub', m[2]));
      b.addEventListener('click', function () {
        prefs.mode = m[0];
        writeJSON(PREF_KEY, prefs);
        renderOptions();
        if (currentCard && !document.getElementById('study-view').hidden) renderCard();
      });
      host.appendChild(b);
    });
  }

  /* ---------------- Boot ---------------- */

  function keys(e) {
    if (document.getElementById('study-view').hidden) return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!revealed) reveal(); return; }
    if (e.key === 'r' || e.key === 'R') { if (currentCard) speak(currentCard.no); return; }
    if (revealed && e.key >= '1' && e.key <= '4') { e.preventDefault(); rate(parseInt(e.key, 10) - 1); }
    if (e.key === 'Escape') endSession();
  }

  function init() {
    prefs = readJSON(PREF_KEY, prefs) || prefs;
    if (!window.speechSynthesis && prefs.mode === 'listen') prefs.mode = 'no-en';

    document.getElementById('quit').addEventListener('click', endSession);
    document.addEventListener('keydown', keys);

    fetch('search-index.json')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        pages = data.pages || [];
        buildCards();
        document.getElementById('loading').hidden = true;
        document.getElementById('picker-view').hidden = false;
        renderOptions();
        renderPicker();
      })
      .catch(function () {
        document.getElementById('loading').textContent =
          'Flashcards need the site served over http — run it with Docker, then reload.';
      });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

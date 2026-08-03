/* Project Norsk — spoken pronunciation.
 *
 * Uses the browser's built-in speech synthesis with a Norwegian voice. It always
 * speaks the real Norwegian, never the "how it sounds" respelling — that column is
 * an English-reader's approximation and would come out as nonsense in a nb-NO voice.
 *
 * Buttons are injected at runtime so no lesson page has to carry markup for them.
 */
(function () {
  'use strict';

  var SUPPORTED = typeof window.speechSynthesis !== 'undefined'
               && typeof window.SpeechSynthesisUtterance !== 'undefined';
  if (!SUPPORTED) return;

  var RATE_NORMAL = 0.95;
  var RATE_SLOW = 0.55;
  var voice = null;
  var current = null;

  function pickVoice() {
    var voices = window.speechSynthesis.getVoices() || [];
    var i;
    for (i = 0; i < voices.length; i++) {
      if (/^(nb|nn|no)\b/i.test(voices[i].lang.replace('_', '-'))) { voice = voices[i]; return; }
    }
    for (i = 0; i < voices.length; i++) {
      if (/norsk|norweg/i.test(voices[i].name)) { voice = voices[i]; return; }
    }
    voice = null;
  }
  pickVoice();
  window.speechSynthesis.onvoiceschanged = pickVoice;

  function isSlow() {
    return document.documentElement.getAttribute('data-speed') === 'slow';
  }

  function clearPlaying() {
    var playing = document.querySelectorAll('.speak.is-playing, .speak-all.is-playing, .demo-item.is-playing');
    for (var i = 0; i < playing.length; i++) playing[i].classList.remove('is-playing');
    document.documentElement.classList.remove('is-speaking');
  }

  function stop() {
    current = null;
    window.speechSynthesis.cancel();
    clearPlaying();
  }

  /* Speak one string. onDone fires whether it ended or failed. */
  function say(text, button, onDone) {
    var u = new SpeechSynthesisUtterance(text);
    u.lang = 'nb-NO';
    if (voice) u.voice = voice;
    u.rate = isSlow() ? RATE_SLOW : RATE_NORMAL;
    if (button) button.classList.add('is-playing');
    // Drives the hero waveform, which only animates while speech is running.
    document.documentElement.classList.add('is-speaking');
    u.onend = u.onerror = function () {
      if (button) button.classList.remove('is-playing');
      document.documentElement.classList.remove('is-speaking');
      if (onDone) onDone();
    };
    window.speechSynthesis.speak(u);
  }

  function playOne(text, button) {
    var wasPlaying = button.classList.contains('is-playing');
    stop();
    if (wasPlaying) return;          // clicking a playing button stops it
    current = 'one';
    say(text, button);
  }

  /* Walk a dialogue line by line so you can follow a whole conversation. */
  function playSequence(lines, button) {
    var wasPlaying = button.classList.contains('is-playing');
    stop();
    if (wasPlaying) return;
    current = 'seq';
    button.classList.add('is-playing');
    var i = 0;
    (function next() {
      if (current !== 'seq' || i >= lines.length) {
        button.classList.remove('is-playing');
        return;
      }
      say(lines[i++], null, next);
    })();
  }

  function makeButton(label, title, cls) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls || 'speak';
    b.setAttribute('aria-label', title);
    b.title = title;
    b.textContent = label;
    return b;
  }

  function addTo(cell) {
    var text = cell.textContent.trim();
    if (!text || text === '—' || cell.querySelector('.speak')) return;
    var b = makeButton('▶', 'Play: ' + text, 'speak');
    b.addEventListener('click', function () { playOne(text, b); });
    cell.appendChild(document.createTextNode(' '));
    cell.appendChild(b);
  }

  /* Worth a play button: entries in a vocabulary table (the ones carrying a
     "how it sounds" column), full example sentences anywhere else, and every
     dialogue line. Single-word grammar fragments like "Jeg" are skipped — a
     button on each would be noise, not help. */
  function attach() {
    var tables = document.querySelectorAll('table');
    for (var t = 0; t < tables.length; t++) {
      var table = tables[t];
      var isVocab = !!table.querySelector('td.sounds');
      var rows = table.rows;
      for (var r = 0; r < rows.length; r++) {
        var cells = rows[r].querySelectorAll('td.no-text');
        if (!cells.length) continue;
        if (isVocab) {
          addTo(cells[0]);
        } else {
          for (var c = 0; c < cells.length; c++) {
            if (cells[c].textContent.trim().split(/\s+/).length >= 3) addTo(cells[c]);
          }
        }
      }
    }

    /* Any element carrying data-say becomes playable itself — used by the
       homepage demo, where the whole row is the click target. */
    var says = document.querySelectorAll('[data-say]');
    for (var s = 0; s < says.length; s++) {
      (function (el) {
        var text = el.getAttribute('data-say');
        if (!text) return;
        el.setAttribute('role', 'button');
        el.setAttribute('tabindex', '0');
        el.addEventListener('click', function () { playOne(text, el); });
        el.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); playOne(text, el); }
        });
      })(says[s]);
    }

    var dialogues = document.querySelectorAll('.dialogue');
    for (var d = 0; d < dialogues.length; d++) {
      (function (box) {
        var lines = box.querySelectorAll('.no');
        var texts = [];
        for (var j = 0; j < lines.length; j++) {
          (function (lineEl) {
            var text = lineEl.textContent.trim();
            if (!text) return;
            texts.push(text);
            var b = makeButton('▶', 'Play this line', 'speak');
            b.addEventListener('click', function () { playOne(text, b); });
            lineEl.appendChild(document.createTextNode(' '));
            lineEl.appendChild(b);
          })(lines[j]);
        }
        if (texts.length < 2) return;
        var all = makeButton('▶ Play the whole dialogue', 'Play the whole dialogue', 'speak-all');
        all.addEventListener('click', function () { playSequence(texts, all); });
        box.appendChild(all);
      })(dialogues[d]);
    }
  }

  /* Speed control, added to whichever nav the page has. */
  function attachSpeedControl() {
    var host = document.querySelector('.top-nav') || document.querySelector('.site-head .wrap');
    if (!host) return;
    var b = makeButton('1×', 'Playback speed', 'speed-toggle');
    function sync() {
      var slow = isSlow();
      b.classList.toggle('is-on', slow);
      b.textContent = slow ? '½×' : '1×';
      b.title = slow ? 'Audio is at half speed — click for normal speed' : 'Audio is at normal speed — click for half speed';
      b.setAttribute('aria-label', b.title);
      b.setAttribute('aria-pressed', slow ? 'true' : 'false');
    }
    try {
      if (localStorage.getItem('norsk-speed') === 'slow') {
        document.documentElement.setAttribute('data-speed', 'slow');
      }
    } catch (e) {}
    b.addEventListener('click', function () {
      var slow = !isSlow();
      document.documentElement.setAttribute('data-speed', slow ? 'slow' : 'normal');
      try { localStorage.setItem('norsk-speed', slow ? 'slow' : 'normal'); } catch (e) {}
      stop();
      sync();
    });
    sync();
    host.appendChild(b);
  }

  function init() {
    document.documentElement.classList.add('has-audio');
    attach();
    attachSpeedControl();
    // Stop audio when leaving the page so it doesn't trail into the next lesson.
    window.addEventListener('pagehide', stop);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.norskSpeak = playOne;
  window.norskStop = stop;
})();

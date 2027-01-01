/*
 * What the page needs to feel at home in the Mac app (apps/mac). Runs before
 * the page's own scripts. The page itself is apps/ui, the same as everywhere.
 *
 * 1. Full screen is the window's, so the film (drawn by VLC under the page) stays.
 * 2. Sound tracks and subtitles come from VLC and are shown in the page's pickers.
 * 3. Player keys do what they do in the Windows app.
 * 4. Downloads go to the app, which writes the files.
 */
(function () {
  'use strict';
  if (window.__tvmMac) return;
  window.tvmMacApp = true;
  window.tvmNativeDownloads = true;
  var root = document.documentElement;
  root.classList.add('tvm-mac');
  // A computer: no notch to keep clear of, and no phone's limit on the picture, however small the window is.
  window.__tvmDevice = {
    identifier: 'mac', model: 'Mac', family: 'unknown', maxHeight: 2160,
    insetTop: 0, insetRight: 0, insetBottom: 0, insetLeft: 0, extraTop: 0, extraBottom: 0, extraX: 0,
  };

  // TVM's own lettering, as the Windows app has it, and drop-downs in the page's style, not the Mac's old grey ones.
  var style = document.createElement('style');
  style.textContent = [
    "html.tvm-mac:not([data-font='inter']):not([data-font='system']) { --tvm-font-family: Geist, system-ui, sans-serif; }",
    "html.tvm-mac[data-font='inter'] { --tvm-font-family: Inter, system-ui, sans-serif; }",
    "html.tvm-mac[data-font='system'] { --tvm-font-family: system-ui, sans-serif; }",
    "html.tvm-mac select { -webkit-appearance: none; appearance: none; padding: .6rem 2.3rem .6rem .85rem; border: 1px solid #ffffff2e; border-radius: .7rem;",
    "  color: inherit; font: inherit; font-size: .9rem; text-overflow: ellipsis; cursor: pointer; background: #ffffff14 no-repeat right .8rem center / .7rem;",
    "  background-image: url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8' fill='none' stroke='white' stroke-width='1.6' stroke-linecap='round'%3E%3Cpath d='m1 1.5 5 5 5-5'/%3E%3C/svg%3E\"); }",
    "html.tvm-mac select:hover { background-color: #ffffff20; }",
    "html.tvm-mac, html.tvm-mac * { -webkit-font-smoothing: antialiased; }",
  ].join('\n');
  (function place() { if (document.head) document.head.appendChild(style); else requestAnimationFrame(place); })();

  var realFetch = window.fetch;
  function ask(message) { return window.webkit.messageHandlers.tvmMac.postMessage(message); }
  function player(id, command, more) {
    window.webkit.messageHandlers.tvmPlayer.postMessage(Object.assign({ id: id, command: command }, more || {}));
  }

  // "Quit TVM?" answered with Quit (MacShell.tsx). A film the minimised window paused goes on when it is back, as on Windows.
  window.close = function () { ask({ command: 'quit' }); };
  var pausedByHiding = false;
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') pausedByHiding = Boolean(session) && clock.paused === false;
    else if (pausedByHiding) { pausedByHiding = false; intent('play'); }
  }, true);

  /* 1. Full screen */
  var full = false;
  function define(target, name, get) { Object.defineProperty(target, name, { configurable: true, get: get }); }
  define(Document.prototype, 'fullscreenEnabled', function () { return true; });
  define(Document.prototype, 'fullscreenElement', function () { return full ? root : null; });
  Element.prototype.requestFullscreen = function () { return ask({ command: 'fullscreen', on: true }).then(function () {}); };
  Document.prototype.exitFullscreen = function () { return ask({ command: 'fullscreen', on: false }).then(function () {}); };

  /* 2. Tracks: the page reads video.audioTracks and video.textTracks; for the player's video they list VLC's. */
  function List() {
    var bus = new EventTarget();
    bus.items = [];
    bus.fill = function (items) {
      for (var i = 0; i < Math.max(bus.items.length, items.length); i += 1) delete bus[i];
      bus.items = items;
      items.forEach(function (item, index) { bus[index] = item; });
      bus.length = items.length;
      bus.dispatchEvent(new Event('addtrack'));
    };
    bus.length = 0;
    bus[Symbol.iterator] = function () { return bus.items[Symbol.iterator](); };
    return bus;
  }
  var session = null;
  var lists = new WeakMap();
  var nativeText = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'textTracks');
  var nativeAudio = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'audioTracks');
  function isPlayer(video) { return video.classList.contains('player__video'); }
  function listsFor(video) {
    var found = lists.get(video);
    if (!found) {
      found = { audio: List(), text: List(), embedded: [], chapters: [], file: null };
      lists.set(video, found);
      // Files Core found beside the film are <track> elements the page adds.
      var files = nativeText.get.call(video);
      ['addtrack', 'removetrack'].forEach(function (name) { files.addEventListener(name, function () { refill(video); }); });
      files.addEventListener('change', function () { filesChanged(video); });
    }
    return found;
  }
  function refill(video) {
    var mine = lists.get(video);
    mine.text.fill(mine.embedded.concat(mine.chapters, Array.from(nativeText.get.call(video))));
    startSubtitles(video);
  }
  function filesChanged(video) {
    var mine = lists.get(video);
    var shown = Array.from(video.querySelectorAll('track')).find(function (node) { return node.track.mode === 'showing'; });
    var url = shown ? new URL(shown.src, location.href).href : null;
    if (url === mine.file) return;
    mine.file = url;
    if (!session) return;
    if (url) {
      mine.embedded.forEach(function (track) { track.on = false; });
      player(session, 'subtitleFile', { url: url });
    } else settleSubtitles(mine);
    mine.text.dispatchEvent(new Event('change'));
  }
  // Every track is set in turn, so what was chosen is read once they all are.
  function settleSubtitles(mine) {
    if (mine.settling) return;
    mine.settling = true;
    Promise.resolve().then(function () {
      mine.settling = false;
      if (!session || mine.file) return;
      var on = mine.embedded.find(function (track) { return track.on; });
      player(session, 'subtitleTrack', { track: on ? on.key : -1 });
    });
  }
  define(HTMLMediaElement.prototype, 'audioTracks', function () {
    return isPlayer(this) ? listsFor(this).audio : nativeAudio ? nativeAudio.get.call(this) : undefined;
  });
  define(HTMLMediaElement.prototype, 'textTracks', function () { return isPlayer(this) ? listsFor(this).text : nativeText.get.call(this); });

  // VLC says "SDH - [English]", or "Track 1 - [English]" when the file names nothing. Windows says "English · SDH".
  function nameOf(row) {
    var name = String(row.name || '').trim();
    var parts = /^(.*?)(?: - \[(.+)\])?$/.exec(name);
    var own = /^Track \d+$/i.test(parts[1]) ? '' : parts[1];
    if (!parts[2]) return own;
    return !own ? parts[2] : own.toLowerCase().indexOf(parts[2].toLowerCase()) >= 0 ? own : parts[2] + ' \u00b7 ' + own;
  }
  function showTracks(data) {
    var video = document.querySelector('.player__video');
    if (!video) return;
    var mine = listsFor(video);
    mine.audio.fill((data.audio || []).map(function (row) {
      return {
        id: String(row.id), kind: 'main', label: nameOf(row), language: row.language, on: row.selected,
        get enabled() { return this.on; },
        set enabled(value) {
          if (value === this.on) return;
          this.on = value;
          if (!value || !session) return;
          // Another sound asks the subtitle question again (foreign sound turns them on), as on Windows.
          if (rules) start = { prefs: rules.prefs, profile: rules.profile, tracks: false, judged: false, again: true };
          player(session, 'audioTrack', { track: row.id });
        },
      };
    }));
    mine.embedded = (data.subtitles || []).map(function (row) {
      return {
        key: row.id, id: String(row.id), kind: 'subtitles', label: nameOf(row), language: row.language, on: row.selected,
        get mode() { return this.on ? 'showing' : 'disabled'; },
        set mode(value) {
          var on = value === 'showing';
          if (on === this.on) return;
          this.on = on;
          settleSubtitles(mine);
        },
      };
    });
    // The timeline marks chapters from a track of this kind, as it does for a film the browser plays.
    starts = (data.chapters || []).map(function (row) { return row.start; });
    mine.chapters = starts.length < 2 ? [] : [{
      kind: 'chapters', label: 'Chapters', language: '', mode: 'hidden',
      cues: data.chapters.map(function (row) { return { startTime: row.start, endTime: row.start, text: row.name }; }),
    }];
    if (start) start.tracks = true;
    refill(video);
  }
  var starts = [];
  var clock = { position: 0, duration: 0 };
  // Which subtitles a film starts with (Settings, Subtitle mode), by the same rule as the Windows app:
  // always, or only when the sound isn't in the viewer's own language, and otherwise none.
  var older = { fre: 'fr', ger: 'de', dut: 'nl', chi: 'zh', cze: 'cs', gre: 'el', rum: 'ro', per: 'fa', slo: 'sk', ice: 'is', alb: 'sq', may: 'ms', mac: 'mk', baq: 'eu', wel: 'cy' };
  function language(code) {
    var text = String(code || '').toLowerCase();
    if (older[text]) return older[text];
    try { return new Intl.Locale(text).language; } catch (error) { return text; }
  }
  var start = null;
  var rules = null;
  function startSubtitles(video) {
    if (!start || !start.prefs || !start.tracks) return;
    var prefs = start.prefs, mine = listsFor(video);
    // A choice this profile made before counts as a film starts, and not when its sound is changed.
    var saved = null;
    if (!start.again) try { saved = localStorage.getItem('tvm.subtitle.lang.' + (start.profile || 'default')); } catch (error) { /* Nothing saved. */ }
    // A choice this profile made before is put back by the page itself.
    var sound = mine.audio.items.find(function (track) { return track.on; });
    var wanted = saved ? false : prefs.subtitleMode === 'always' ||
      (prefs.subtitleMode === 'foreign' && sound && sound.language && language(sound.language) !== language(prefs.language || 'en'));
    var languages = (prefs.subtitleLanguages && prefs.subtitleLanguages.length ? prefs.subtitleLanguages : ['en']).map(language);
    if (!start.judged) {
      start.judged = true;
      var pick = wanted && mine.embedded.find(function (track) { return languages.indexOf(language(track.language)) >= 0; });
      if (!saved || saved === 'off') {
        video.querySelectorAll('track').forEach(function (node) { if (node.track.mode === 'showing') node.track.mode = 'disabled'; });
        mine.file = null;
        mine.embedded.forEach(function (track) { track.on = track === pick; });
        settleSubtitles(mine);
        mine.text.dispatchEvent(new Event('change'));
      }
      if (!wanted || pick) start = null;
    }
    if (!start) return;
    // None in the film itself: the first file Core finds in that language.
    var file = Array.from(video.querySelectorAll('track')).find(function (node) { return languages.indexOf(language(node.srclang)) >= 0; });
    if (file) { start = null; file.track.mode = 'showing'; }
  }
  function begin() {
    var mine = { prefs: null, tracks: false, judged: false, profile: '' };
    start = mine;
    Promise.all([
      realFetch.call(window, '/api/prefs').then(function (answer) { return answer.json(); }),
      realFetch.call(window, '/api/profiles').then(function (answer) { return answer.json(); }).catch(function () { return {}; }),
    ]).then(function (answers) {
      mine.prefs = answers[0];
      mine.profile = answers[1].activeId || answers[1].active || '';
      rules = { prefs: mine.prefs, profile: mine.profile };
      var video = document.querySelector('.player__video');
      if (start === mine && video) startSubtitles(video);
    }).catch(function () {});
  }

  window.addEventListener('tvm:native-player', function (event) {
    var data = event.detail || {};
    if (data.id !== session) { session = data.id; begin(); }
    if (data.command === 'state') clock = data;
    if (data.command === 'tracks') showTracks(data);
    if (data.command === 'ended' || data.command === 'closed') session = null;
  });

  /* 3. Keys in the player, as in the Windows app (app.cpp, HandlePlayerKey) */
  function typing(node) { return node instanceof Element && node.closest('input, textarea, select, [contenteditable="true"]'); }
  function intent(name) { window.dispatchEvent(new CustomEvent('tvm:media-intent', { detail: name })); }
  function jump(seconds) {
    player(session, 'seek', { seconds: Math.max(0, clock.duration > 0 ? Math.min(seconds, clock.duration - 1) : seconds) });
    window.dispatchEvent(new CustomEvent('tvm:user-activity'));
  }
  // Held, an arrow steps 10, then 30, then 60 seconds at a time.
  var hold = null;
  function skip(sign, repeat) {
    var now = performance.now();
    if (!repeat || !hold || hold.sign !== sign) hold = { sign: sign, from: now, last: now, target: clock.position + sign * 10 };
    else {
      if (now - hold.from < 320 || now - hold.last < 400) return;
      hold.last = now;
      hold.target += sign * (now - hold.from >= 1500 ? 60 : now - hold.from >= 700 ? 30 : 10);
    }
    jump(hold.target);
  }
  function chapter(way) {
    var next = way > 0 ? starts.find(function (start) { return start > clock.position + 0.5; })
      : starts.filter(function (start) { return start < clock.position - 3; }).pop();
    if (next !== undefined) jump(next);
  }
  window.addEventListener('keydown', function (event) {
    if (event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) return;
    var open = document.querySelector('.player');
    if (!open || open.closest('[inert]')) return;
    // Any key skips a film's intro, and does nothing else.
    if (document.querySelector('.franchise-intro')) {
      if (event.key === 'Shift') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));
      return;
    }
    // While it looks for a source, or says what went wrong, arrows move between its buttons.
    if (event.key !== 'Escape' && (open.querySelector('.player-error') || open.classList.contains('player--loading'))) return;
    if (open.querySelector('[data-player-menu], [role="listbox"], [role="menu"]')) return;
    var name = { ' ': 'playPause', ArrowLeft: -1, ArrowRight: 1, '[': 'previous', ']': 'next', ArrowUp: 'volumeUp', ArrowDown: 'volumeDown', m: 'mute', M: 'mute' }[event.key];
    var stats = open.querySelector('.playback-stats button');
    if (event.key === 'Escape' && stats) stats.click();
    else if (event.key === 'Escape' && full) ask({ command: 'fullscreen', on: false });
    else if (!name) return;
    else if (event.repeat && (name === 'mute' || name === 'playPause')) { /* Once a press. */ }
    else if (typeof name === 'number') { if (session && open.dataset.liveMode !== 'true') skip(name, event.repeat); }
    else if (name === 'previous' || name === 'next') { if (!starts.length) return; chapter(name === 'next' ? 1 : -1); }
    else intent(name);
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  // The wheel over the picture changes the sound, 5% a notch. A trackpad's many small steps add up to notches; a mouse's
  // notch comes from the app (TVMMacApp.swift), since a slow one reaches the page too small to tell from a trackpad's.
  var LISTS = '[data-player-menu]:not([data-player-menu="settings"]), [role="listbox"], [role="menu"], .playback-extra-sheet, .playback-stats';
  function notch(x, y, way) {
    var under = document.elementFromPoint(x, y);
    var list = under && under.closest(LISTS);
    if (list) list.scrollTop -= way * 60;
    else if (under && under.closest('.player')) intent('volumeBy:' + (0.05 * way).toFixed(2));
  }
  var turned = 0, turnedAt = 0;
  window.addEventListener('wheel', function (event) {
    var open = document.querySelector('.player');
    if (!open || !(event.target instanceof Element) || !open.contains(event.target)) return;
    if (event.target.closest(LISTS)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    if (event.timeStamp - turnedAt > 400) turned = 0;
    turnedAt = event.timeStamp;
    turned += event.deltaMode === 0 ? event.deltaY : event.deltaY * 40;
    var notches = Math.trunc(turned / 40);
    if (notches === 0) return;
    turned -= notches * 40;
    intent('volumeBy:' + (-0.05 * Math.max(-3, Math.min(3, notches))).toFixed(2));
  }, { capture: true, passive: false });

  // The browser's own menu (Reload, Back) has no place here; text fields keep theirs.
  window.addEventListener('contextmenu', function (event) { if (!typing(event.target)) event.preventDefault(); });

  /* 4. Downloads */
  window.fetch = function (input, init) {
    var url;
    try { url = new URL(typeof input === 'string' ? input : input.url || String(input), location.href); } catch (error) { return realFetch.apply(this, arguments); }
    if (url.origin !== location.origin || !/^\/api\/downloads(\/|$)/.test(url.pathname) || url.pathname === '/api/downloads/resolve') {
      return realFetch.apply(this, arguments);
    }
    var headers = {};
    new Headers((init && init.headers) || {}).forEach(function (value, key) { headers[key] = value; });
    var body = {};
    try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (error) { /* Not ours to judge. */ }
    return ask({ command: 'downloads', path: url.pathname, method: ((init && init.method) || 'GET').toUpperCase(), headers: headers, body: body })
      .then(function (answer) {
        return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { 'content-type': 'application/json' } });
      });
  };

  /* What the app's menus and keys press */
  window.__tvmMac = {
    fullscreen: function (on) {
      if (on === full) return;
      full = on;
      root.classList.toggle('tvm-mac-full', on);
      document.dispatchEvent(new Event('fullscreenchange'));
    },
    // The picture at a point of the film, for the timeline (SeekStill.tsx).
    still: function (seconds) { return session ? ask({ command: 'still', id: session, seconds: seconds }) : Promise.resolve(null); },
    chapter: function (way) { chapter(way); },
    notch: notch,
    press: function (id) {
      var all = document.querySelectorAll('[data-focus-id="' + id + '"], [data-focus-id$="/' + id + '"]');
      var node = Array.from(all).find(function (each) { return !each.closest('[inert]') && each.getClientRects().length > 0; });
      if (node) node.click();
      return Boolean(node);
    },
  };
})();

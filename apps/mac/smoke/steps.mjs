// The steps TVMMacTour takes, as JSON: what somebody trying TVM for the first time would do.
const shown = (selector) => `Array.from(document.querySelectorAll(${JSON.stringify(selector)})).some(function(n){return n.getClientRects().length>0})`;
const press = (selector) => `(function(){var n=Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find(function(n){return n.getClientRects().length>0&&!n.closest('[inert]')});if(n)n.click();return n?'pressed':'not there'})()`;
const sample = 'http://127.0.0.1:7399/sample.mkv';
const stream = { kind: 'stream', url: sample, title: 'Check film', filename: 'sample.mkv', mimeType: 'application/octet-stream', engine: 'native', transport: 'file' };
const ids = `Array.from(document.querySelectorAll('[data-focus-id]')).filter(function(n){return n.getClientRects().length>0}).slice(0,70).map(function(n){return n.dataset.focusId}).join(' ')`;
const awake = { js: `(window.dispatchEvent(new CustomEvent('tvm:user-activity')),'')` };
const pickFrom = (index) => `(function(){var n=Array.from(document.querySelectorAll('.player [role="listbox"] button, .player [role="menu"] button, .player [data-player-menu]:not([data-player-menu="settings"]) button')).filter(function(n){return n.getClientRects().length>0});if(n[${index}])n[${index}].click();return n.slice(0,6).map(function(b){return b.textContent.trim()}).join(' | ')})()`;
const clock = `(window.__clock?window.__clock.position.toFixed(1)+' of '+window.__clock.duration.toFixed(1)+(window.__clock.paused?' paused':' running'):'no clock')`;

// Notices that cover a page on a new account (TVM Premium, What's new).
const notices = { js: `(function(){var n=0,b;while(n<6&&(b=Array.from(document.querySelectorAll('[data-focus-id$="close"],[data-focus-id$="dismiss"]')).filter(function(x){return x.getClientRects().length>0&&!x.closest('[inert]')}).pop())&&b!==window.__last){window.__last=b;b.click();n+=1}return n})()`, name: 'notices closed' };

console.log(JSON.stringify([
  { until: shown('input[type="email"], input[placeholder*="@"], .account-gate input, input'), for: 40, name: 'the sign-in page' },
  { wait: 2, shot: '01-sign-in' },
  { js: `(fetch('/api/account/signin',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'check@tvm.test',password:'only-for-this-check'})}).then(function(r){return r.json()}).then(function(b){localStorage.setItem('tvm.account.token',b.token);location.reload()}),'asked')`, name: 'sign in' },
  { wait: 12, shot: '02-after-sign-in' },
  { js: ids, name: 'on the page' },
  { js: press('[data-screen="profiles"] [data-focus-id^="profile"], [data-screen="profiles"] button'), name: 'choose who is watching' },
  { wait: 5 }, notices, { wait: 2 }, notices, { wait: 2 }, notices, { wait: 3, shot: '03-first-page' },
  { js: `Array.from(document.fonts).filter(function(f){return f.status==='loaded'}).map(function(f){return f.family+' '+f.weight}).join(', ')+' | '+getComputedStyle(document.body).fontFamily`, name: 'fonts' },
  { js: `navigator.userAgent+' touch '+navigator.maxTouchPoints+' '+document.documentElement.className`, name: 'seen as' },
  { js: ids, name: 'on the page' },
  { js: `(function(){var b=Array.from(document.querySelectorAll('button')).find(function(n){return /^home$/i.test(n.getAttribute('aria-label')||n.textContent.trim())});if(b)b.click();return b?'pressed':'not there'})()`, name: 'Home' },
  { wait: 12, shot: '04-home' },
  { js: `window.__tvmMac.press('search')`, name: 'Search' },
  { until: shown('.search-pill__field .token-field__input, .search-pill input'), name: 'the search field' },
  { js: `(function(){var f=document.querySelector('.search-pill__field .token-field__input, .search-pill input');var set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(f,'Dune');f.dispatchEvent(new Event('input',{bubbles:true}));return 'typed'})()`, name: 'type Dune' },
  { wait: 7, shot: '05-search' },
  { js: press('.search-pill__panel .poster, .search-pill__panel button[data-focus-id]'), name: 'open the first result' },
  { until: shown('[data-screen="details"]'), name: "the title's page" },
  { wait: 5 }, notices, { wait: 2, shot: '06-title' },
  { js: ids, name: 'on the page' },
  { js: `(function(){var real=window.fetch;window.fetch=function(u,i){var p=String(u&&u.url||u);if(!window.__live&&/\\/api\\/playback(\\?|$)/.test(p))return Promise.resolve(new Response(${JSON.stringify(JSON.stringify(stream))},{status:200,headers:{'content-type':'application/json'}}));return real.apply(this,arguments)};window.addEventListener('tvm:native-player',function(e){var d=e.detail;if(d.command==='state')window.__clock=d;else (window.__heard=window.__heard||[]).push(d.command+(d.message?': '+d.message:''));if(d.command==='tracks')window.__tracks=d});return 'ready'})()`, name: 'the check film' },
  { js: press('[data-focus-id="play"], [data-focus-id$="/play"], [data-focus-id^="ep-"]'), name: 'Play' },
  { until: `window.__clock&&window.__clock.position>3`, for: 45, name: 'the film runs' },
  { wait: 2, shot: '07-playing' },
  { js: `window.__tvmMac.still(75).then(function(p){window.__still=p?p.length:0}),'asked'`, name: 'a picture at 1:15' },
  { js: clock, name: 'clock' },
  { js: `JSON.stringify(window.__tracks||null)`, name: 'tracks' },
  { js: ids, name: 'on the page' },
  { key: 'space', wait: 1.5 }, { js: clock, name: 'after Space' },
  { key: 'space', wait: 1.5 }, { js: clock, name: 'after Space again' },
  { key: 'right', wait: 2 }, { js: clock, name: 'after the right arrow' },
  { key: 'left', wait: 2 }, { js: clock, name: 'after the left arrow' },
  { key: 'down', wait: 1 }, { js: `localStorage.getItem('tvm:audio')`, name: 'volume after the down arrow' },
  awake, { js: `window.__tvmMac.press('player-settings')`, name: 'Menu' }, { wait: 1.5, shot: '08-menu' },
  { js: ids, name: 'on the page' },
  { key: 'escape', wait: 0.5 },
  awake, { js: `window.__tvmMac.press('player-cc')`, name: 'Subtitles' }, { wait: 1.5, shot: '08-subtitles-menu' },
  { js: pickFrom(1), name: "subtitle choices (the film's own English)" },
  { wait: 4, shot: '09-subtitles-on' },
  { js: `JSON.stringify(window.__tracks||null)`, name: 'tracks' },
  awake, { js: `window.__tvmMac.press('player-audio')`, name: 'Sound' }, { wait: 1.5, shot: '10-sound-menu' },
  { js: pickFrom(0), name: 'sound choices (the first, Japanese)' }, { wait: 2 },
  { js: `JSON.stringify((window.__tracks||{}).audio||null)`, name: 'sound tracks' },
  { js: `'picture of '+window.__still+' letters'`, name: 'the picture at 1:15' },
  { key: 'm', wait: 0.7 }, { js: `document.querySelector('.player-volume__sr').textContent+' is offered'`, name: 'after M' }, { key: 'm', wait: 0.5 },
  { key: 'i', wait: 2, shot: '11-stats' }, { key: 'i', wait: 0.5 },
  { key: ']', wait: 2, shot: '12-next-chapter' }, { js: clock, name: 'after ]' },
  { key: 'f', wait: 4, shot: '12-full-screen' },
  { js: `String(document.fullscreenElement!==null)+' '+innerWidth+'x'+innerHeight`, name: 'full screen' },
  { key: 'escape', wait: 4 },
  { js: `String(document.fullscreenElement!==null)+' player '+Boolean(document.querySelector('.player'))`, name: 'after Escape' },
  { key: 'escape', wait: 3, shot: '13-back-on-the-title' },
  { js: `'player '+Boolean(document.querySelector('.player'))+' heard '+JSON.stringify(window.__heard||[])`, name: 'after Escape again' },
  // A free channel, from its real broadcaster: whether it is on air is not ours to promise, so nothing depends on it.
  { js: `(window.__live=true,window.__clock=null,window.__heard=[],window.__tvmMac.press('back'),'back')`, name: 'leave the title' }, { wait: 2 },
  { js: press('[data-focus-id="live"]'), name: 'Live TV' }, { wait: 6, shot: '14-live-tv' },
  { js: `(function(){var b=document.querySelector('[data-focus-id="hub-dock"]');if(b)b.click();return b?'pressed':'not there'})()`, name: 'Hub' }, { wait: 3 },
  { js: press('[data-focus-id="hub-live:free:dw-english"]'), name: 'DW English' },
  { until: `window.__clock&&window.__clock.position>2`, for: 30, name: 'a live channel' },
  { wait: 2, shot: '15-live' },
  { js: clock+`+' '+JSON.stringify(window.__heard)`, name: 'clock' },
  { key: 'escape', wait: 3 },
  { js: `window.__tvmMac.press('settings')`, name: 'Settings' }, { wait: 4, shot: '16-settings' },
]));

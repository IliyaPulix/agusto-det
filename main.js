(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mix = (a, b, t) => a + (b - a) * t;

  const site = window.SITE;
  const gallery = site.gallery.length ? site.gallery
    : site.draft ? [{ before: 'frames/046.webp', after: 'frames/126.webp', label: 'Sample from your video. Your own photos go here.' }] : [];

  /* ---------- The film ----------
     The site plays your video in parts at its real speed. Each section rests on one frame
     (24 frames per second). Scrolling down plays the next part; scrolling up fades back to the part before.
     Scrolling does nothing while a part plays. The sections after the film share its last frame.
     The videos sit directly on the page, so the graphics card shows them with no copying.
     carX is what an upright phone, which sees only a slice of the film, centres on (0 left, 1 right);
     list marks the parts with a list over the film: there the film moves up and darkens underneath it;
     word is the big word beside the car, side is where it and its card sit (the dark side of that shot).
     The film parts show only their word; their sentences stay in the page for screen readers and search engines. */
  const STOPS = [
    { id: 'start',    frame: 46, carX: .43, word: 'Augusto', side: 'left' },  // lights on, the dirty car
    { id: 'wash',     frame: 126, carX: .43, word: 'Wash',    side: 'right' }, // part 1: cleaned
    { id: 'polish',   frame: 208, carX: .5, word: 'Polish',  side: 'left' },  // part 2: zoomed into the bonnet
    { id: 'coating',  frame: 278, carX: .5, word: 'Seal',    side: 'right' }, // part 3: the wave and the drop
    { id: 'gallery',  frame: 348, carX: .43, list: 1, word: 'Shine',   side: 'right' }, // part 4: back out to the car at sunset (the left glows)
    { id: 'services', frame: 348, carX: .43, list: 1, word: 'Shine',   side: 'right' },
  ].filter(s => s.id !== 'gallery' || gallery.length);
  const LAST = STOPS.length - 1;
  const FPS = 24, END = 348, CUT = 46; // media/film-1.mp4 is the lights coming on (frames 0 to 45); media/film-2.mp4 is the rest, from frame 46
  const CAR_X = .47;      // where the car sits across the video frame
  const PANEL_MS = 600;   // changing panels over the last frame
  const JUMP_MS = 700;    // menu jumps across more than one part fade instead of playing every part
  const QUIET_MS = 250;   // after a part, the wheel must rest this long before the next scroll counts

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const box = $('#film'), veilEl = $('.veil', box), shade = $('.shade', box);
  const local = location.protocol === 'file:'; // opened straight from the folder

  const t = f => (f - CUT + .5) / FPS; // the middle of frame f in film-2
  const video = () => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.tabIndex = -1;
    for (const a of ['muted', 'playsinline', 'disablepictureinpicture', 'disableremoteplayback']) v.setAttribute(a, '');
    box.append(v);
    return v;
  };
  let film = video();
  const ready = v => new Promise(ok => { const check = () => v.error || (!v.seeking && v.readyState >= 2) ? ok() : setTimeout(check, 30); check(); });
  const idle = window.filmIdle = () => new Promise(ok => { const check = () => run ? setTimeout(check, 50) : ok(); check(); }); // studio.js waits for this too

  /* ---------- Loading ----------
     The first two seconds are a small file of their own, so the lights come on at once. Meanwhile the rest downloads.
     Scrolling waits until it is in, so no part ever stalls on the network; a scroll made while loading plays as soon as it is.
     The film is 1440p H.265. The few browsers that can't play it get a still picture for each part instead. */
  const INTRO = 'media/film-1.mp4', FILM = 'media/film-2.mp4';
  const works = v => new Promise(ok => {
    setTimeout(() => { if (v.readyState < 2 && !v.error) v.play().then(() => v.pause()).catch(() => {}); }, 1500); // some phones load nothing until asked to play
    const check = () => v.error ? ok(false) : v.readyState >= 2 ? ok(true) : setTimeout(check, 30);
    check();
  });
  let stills = false;
  function useStills() { // a picture that answers like the video does
    const img = new Image(); let now = 0; img.alt = '';
    Object.defineProperties(img, {
      currentTime: { get: () => now, set: s => { now = s; const u = `media/stills/${Math.floor(s * FPS) + CUT}.webp`; if (img.getAttribute('src') !== u) img.src = u; } },
      seeking: { get: () => !img.complete }, readyState: { get: () => img.naturalWidth ? 4 : 0 }, error: { get: () => img.complete && !img.naturalWidth },
    });
    img.pause = () => {};
    stills = true;
    film.replaceWith(img); film = img; lastPaint = '';
    film.currentTime = t(STOPS[at].frame);
  }
  let loadP = 0;
  let loaded = false, pending = null;

  async function download(url, progress = () => {}) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(url);
    const size = +r.headers.get('content-length') || 0, reader = r.body.getReader(), parts = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length;
      if (size) progress(Math.min(1, got / size));
    }
    return URL.createObjectURL(new Blob(parts, { type: 'video/mp4' }));
  }

  async function prepare() {
    if (!stills) {
      const url = local ? FILM : await download(FILM, p => { loadP = p; }).catch(() => FILM);
      await idle(); // let the lights finish coming on first
      const intro = film, whole = video();
      whole.src = url; whole.currentTime = t(STOPS[at].frame); // the rest, waiting behind the intro on the same frame
      if (await works(whole)) {
        whole.currentTime = t(STOPS[at].frame);
        await ready(whole);
        film = whole; lastPaint = '';
        paint(); intro.remove();
      } else { whole.remove(); useStills(); }
    }
    await ready(film);
    begin();
    // fetch the showroom quietly once the film is in, so Book a quote opens straight away
    (window.requestIdleCallback || setTimeout)(() => loadStudio().catch(() => {}), { timeout: 4000 });
  }
  function begin() {
    loaded = true;
    if (pending) { const [i, focus] = pending; pending = null; go(i, focus); }
  }

  let W, H, upright;
  function resize() {
    W = innerWidth; H = innerHeight; upright = W <= H;
    STOPS.forEach((s, i) => { s.rise = upright && s.list ? sections[i].offsetHeight + 8 : 0; }); // phones: the word stands on its list
    moveLens(true);
    lastPaint = lastShow = '';
  }

  let lastPaint = '';
  function paint() { // place the film; only touches the page when something changed
    const i = Math.min(Math.floor(pos), LAST - 1);
    const a = STOPS[i], b = STOPS[i + 1], f = pos - i;
    const w = Math.max(W, H * 16 / 9);
    const x = clamp(W / 2 - (upright ? mix(a.carX, b.carX, f) : CAR_X) * w, W - w, 0);
    const across = w > W + .5 ? x / (W - w) * 100 : 50;
    const deep = upright ? mix(a.list || 0, b.list || 0, f) : 0;
    const key = `${H}|${across.toFixed(2)}|${veil.toFixed(3)}|${deep.toFixed(3)}`;
    if (key === lastPaint) return;
    lastPaint = key;
    box.style.setProperty('--up', (.24 * H * deep).toFixed(1) + 'px');
    shade.style.opacity = deep;
    film.style.objectPosition = `${across}% 50%`;
    film.classList.add('on');
    veilEl.style.opacity = veil;
  }

  /* ---------- Moving between parts ---------- */
  const sections = STOPS.map(s => document.getElementById(s.id));
  if (gallery.length) { document.getElementById('gallery').hidden = false; $('nav a[href="#gallery"]').parentNode.hidden = false; }
  const links = STOPS.map(s => $(`nav a[href="#${s.id}"]`));

  /* ---------- The big words ---------- */
  const wordLayer = document.createElement('div');
  wordLayer.className = 'words'; wordLayer.setAttribute('aria-hidden', 'true');
  document.body.insertBefore(wordLayer, $('header'));
  const wordEls = {};
  STOPS.forEach((s, i) => {
    sections[i].classList.add(s.side);
    if (s.frame < END) sections[i].classList.add('bare');
    if (!wordEls[s.word]) {
      const w = wordEls[s.word] = document.createElement('p');
      const text = s.word + '.';
      w.className = 'word ' + s.side;
      w.dataset.text = text;
      w.style.setProperty('--n', text.length);
      [...text].forEach((ch, k) => {
        const l = document.createElement('span');
        l.textContent = ch; l.style.setProperty('--i', k);
        if (ch === '.') l.className = 'dot';
        w.append(l);
      });
      wordLayer.append(w);
    }
    s.wordEl = wordEls[s.word];
  });
  let shownWord = null;
  function setWord(w) {
    if (w === shownWord) return;
    if (shownWord) {
      const old = shownWord;
      old.classList.replace('in', 'out');
      setTimeout(() => { if (old !== shownWord) old.classList.remove('out'); }, 700);
    }
    shownWord = w;
    if (w) { w.classList.remove('out'); void w.offsetWidth; w.classList.add('in'); }
  }

  /* ---------- The section menu ---------- */
  const navEl = $('nav'), menuBtn = $('.menu-btn'), menuNow = $('.now', menuBtn), lensEl = $('.ind');
  function moveLens(instant) { // the highlight behind the current section
    const a = links[marked];
    if (!a || !a.offsetWidth) return;
    if (instant) lensEl.style.transition = 'none';
    lensEl.style.width = a.offsetWidth + 'px';
    lensEl.style.transform = `translateX(${a.offsetLeft + 4}px)`;
    if (instant) { void lensEl.offsetWidth; lensEl.style.transition = ''; }
  }
  const setMenu = open => { navEl.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', open); };
  menuBtn.addEventListener('click', () => setMenu(!navEl.classList.contains('open')));
  document.addEventListener('click', e => { if (!navEl.contains(e.target)) setMenu(false); });
  navEl.addEventListener('keydown', e => { if (e.key === 'Escape' && navEl.classList.contains('open')) { setMenu(false); menuBtn.focus(); } });

  /* ---------- Book a quote: the showroom window, a bright wipe out of the button ---------- */
  const sheet = $('#book');
  const addScript = src => new Promise((ok, no) => {
    const el = document.createElement('script');
    el.src = src; el.onload = ok; el.onerror = () => no(new Error(src));
    document.head.append(el);
  });
  let studioFiles = null;
  const loadStudio = () => studioFiles ||= addScript('lib/three.min.js')
    .then(idle).then(() => addScript('lib/GLTFLoader.js'))
    .then(() => addScript('lib/unpack.js'))
    .then(idle).then(() => addScript('studio.js?v=25'))
    .then(() => window.Studio.load())
    .catch(err => { studioFiles = null; $('.studio-load', sheet).textContent = 'The showroom didn’t load. You can still book.'; sheet.classList.add('failed'); throw err; });
  let opener = null;
  const openSheet = (service, from) => {
    setMenu(false);
    if (sheet.open) return;
    opener = document.activeElement;
    const r = (from || $('.cta')).getBoundingClientRect();
    sheet.style.setProperty('--ox', r.left + r.width / 2 + 'px');
    sheet.style.setProperty('--oy', r.top + r.height / 2 + 'px');
    sheet.showModal();
    window.Booking.open(service);
    $('.close', sheet).focus({ preventScroll: true });
    loadStudio().then(() => sheet.open && window.Studio.enter(), () => {});
  };
  sheet.addEventListener('close', () => { document.documentElement.classList.remove('covered'); window.Studio?.leave(); (opener?.offsetParent || opener === $('.cta') ? opener : $('.cta')).focus({ preventScroll: true }); });
  // once the bright wipe covers the screen, stop drawing the film underneath (saves the GPU for the cars)
  sheet.addEventListener('transitionend', e => { if (e.target === sheet && e.propertyName === 'clip-path' && sheet.open) document.documentElement.classList.add('covered'); });
  $('.close', sheet).addEventListener('click', () => sheet.close());

  const fromHash = () => STOPS.findIndex(s => s.id === location.hash.slice(1));
  let at = Math.max(0, fromHash()); // the part on screen, or the one being left
  let pos = at;                      // film position in parts, for the progress bar and the phone layout
  let tpos = at;                     // where the words are
  let run = null;                    // what is playing; scrolling waits while this is set
  let veil = 0, active = -1;

  const setHash = () => history.replaceState(null, '', at ? '#' + STOPS[at].id : location.pathname + location.search);
  const ease = p => p < .5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2;
  // While a part plays, its words leave in the first 15% and the next ones arrive in the last 15%.
  const words = p => p < .15 ? p / .15 * .5 : p > .85 ? 1 - (1 - p) / .15 * .5 : .5;

  function play(from, to, focus) { // to === from is the lights coming on, in the small first file
    const lights = from === to, a = lights ? 0 : STOPS[from].frame, b = lights ? CUT - 1 : STOPS[to].frame;
    const r = run = { from, to, focus, a, b, video: film, base: lights ? 0 : CUT };
    ready(film).then(() => {
      if (run !== r) return;
      r.started = true;
      film.play().catch(() => { if (run === r) { film.pause(); film.currentTime = (b - r.base + .5) / FPS; land(r); } });
    });
  }

  function land(r) {
    r.done = true;
    pos = tpos = r.to;
    ready(film).then(() => {
      if (run !== r) return;
      veil = 0;
      at = r.to; run = null;
      setHash();
      if (r.focus) { show(); $('h1, h2', sections[at]).focus({ preventScroll: true }); }
    });
  }

  function go(i, focus) {
    i = clamp(i, 0, LAST);
    if (!loaded) { if (i !== at) pending = [i, focus]; return; }
    const cut = !!run; // only a menu click gets here while a part plays: fade to it instead
    if (cut) film.pause();
    else if (i === at) return;
    const now = performance.now();
    if (reduced.matches) { film.currentTime = t(STOPS[i].frame); land(run = { from: at, to: i, focus }); }
    else if (cut || Math.abs(i - at) > 1 || ((i < at || stills) && STOPS[i].frame !== STOPS[at].frame)) run = { from: at, to: i, focus, t0: now, ms: JUMP_MS, fade: true };
    else if (STOPS[i].frame === STOPS[at].frame) run = { from: at, to: i, focus, t0: now, ms: PANEL_MS };
    else play(at, i, focus);
  }

  function advance(now) {
    const r = run;
    if (r.done || r.waiting) return;
    if (r.video) {
      if (!r.started) return;
      const f = Math.floor(film.currentTime * FPS) + r.base;
      const p = clamp((f - r.a) / (r.b - r.a), 0, 1);
      pos = mix(r.from, r.to, p);
      cueP = p;
      tpos = mix(r.from, r.to, words(p));
      if (p >= 1 || r.video.ended) {
        r.video.pause();
        if (f !== r.b) film.currentTime = (r.b - r.base + .5) / FPS; // a slow screen can run past the stop: land on it exactly
        land(r);
      }
      return;
    }
    let p = clamp((now - r.t0) / r.ms, 0, 1);
    if (r.fade) {
      if (p >= .5 && !r.sought) { r.sought = true; film.currentTime = t(STOPS[r.to].frame); }
      if (r.sought && p >= .5 && (film.seeking || film.readyState < 2)) { r.t0 = now - r.ms * .5; p = .5; } // hold the veil until the new frame is there
      veil = 1 - Math.abs(2 * p - 1);
    }
    pos = tpos = mix(r.from, r.to, ease(p));
    cueP = p;
    if (p >= 1) land(r);
  }

  // Panels normally fit. If zoomed text makes one overflow, let it scroll first.
  function panelCanScroll(target, dy) {
    const p = target.closest?.('main section');
    if (!p || p.scrollHeight <= p.clientHeight + 2) return false;
    return dy > 0 ? p.scrollTop + p.clientHeight < p.scrollHeight - 2 : p.scrollTop > 2;
  }

  const step = d => { if (!run) go(at + d, false); };
  let lastWheel = 0, wheelSum = 0, coasting = false;
  addEventListener('wheel', e => {
    if (sheet.open || e.ctrlKey || panelCanScroll(e.target, e.deltaY)) return;
    e.preventDefault();
    const now = performance.now(), gap = now - lastWheel;
    lastWheel = now;
    if (run) { coasting = true; return; }             // a part is playing: ignore
    if (coasting && gap < QUIET_MS) return;          // still the same swipe that started the last part
    coasting = false;
    if (gap > QUIET_MS) wheelSum = 0;
    wheelSum += e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? H : 1);
    if (Math.abs(wheelSum) >= 40) { step(Math.sign(wheelSum)); wheelSum = 0; coasting = true; }
  }, { passive: false });

  let touchY = null, touchLast = null;
  addEventListener('touchstart', e => { touchY = touchLast = !sheet.open && e.touches.length === 1 && e.target.type !== 'range' ? e.touches[0].clientY : null; }, { passive: true });
  addEventListener('touchmove', e => {
    if (touchY === null || e.touches.length > 1) return;
    const y = e.touches[0].clientY;
    if (panelCanScroll(e.target, touchLast - y)) { touchY = null; return; }
    if (e.cancelable) e.preventDefault();
    touchLast = y;
  }, { passive: false });
  addEventListener('touchend', () => {
    if (touchY !== null && Math.abs(touchY - touchLast) > 40) step(Math.sign(touchY - touchLast));
    touchY = null;
  });
  addEventListener('touchcancel', () => { touchY = null; });

  addEventListener('keydown', e => {
    if (sheet.open || e.altKey || e.ctrlKey || e.metaKey || e.target.matches('input, select, textarea, button')) return;
    const next = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 }[e.key]
      ?? (e.key === ' ' && !e.target.matches('button') ? (e.shiftKey ? -1 : 1) : 0);
    if (next) { e.preventDefault(); if (!run && clamp(at + next, 0, LAST) !== at) go(at + next, true); }
    else if (e.key === 'Home' && !run) go(0, true);
    else if (e.key === 'End' && !run) go(LAST, true);
  });

  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    if (a.getAttribute('href') === '#book') { e.preventDefault(); openSheet(a.dataset.service, a); return; }
    const i = STOPS.findIndex(s => '#' + s.id === a.getAttribute('href'));
    if (i < 0) return;
    e.preventDefault();
    setMenu(false);
    go(i, true);
  });
  addEventListener('hashchange', () => {
    if (location.hash === '#book') return openSheet();
    const i = fromHash(); if (i >= 0 && i !== at) go(i, true);
  });

  /* ---------- Painting ---------- */
  let lastShow = '';
  function show() {
    const key = tpos.toFixed(4) + '|' + pos.toFixed(4) + '|' + !!run?.fade;
    if (key === lastShow) return;
    lastShow = key;
    const now = Math.round(tpos);
    sections.forEach((s, i) => {
      const away = Math.abs(tpos - i);
      const passing = run?.fade && i !== run.to && i !== run.from; // skip sections a jump flies past
      const o = passing ? 0 : clamp((.46 - away) / .14, 0, 1);
      s.style.opacity = o;
      s.style.visibility = o > 0 ? 'visible' : 'hidden';
      s.style.transform = reduced.matches ? 'none' : `translateY(${(i - tpos) * 40}px)`;
    });
    // The big word: the old one leaves as a part starts, the new one arrives as the part lands.
    const near = Math.round(tpos);
    const here = opening ? null : !run || Math.abs(tpos - near) < .35 ? STOPS[near] : null;
    here?.wordEl.style.setProperty('--rise', here.rise);
    setWord(here ? here.wordEl : null);
    if (now !== active) {
      active = now;
      sections.forEach((s, i) => { s.inert = i !== now; });
    }
  }

  /* ---------- The menu: jumps to the section the visitor is heading for as soon as they scroll; the film plays on its own ---------- */
  let marked = -1;
  function showMenu() {
    const to = pending ? pending[0] : run ? run.to : at;
    if (to === marked) return;
    marked = to;
    menuNow.textContent = links[to].textContent;
    document.documentElement.dataset.part = STOPS[to].id;
    links.forEach((a, i) => i === to ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current'));
    moveLens();
  }

  /* ---------- Scroll cue ---------- */
  const cue = $('.cue'), ringFill = $('.ring-fill', cue);
  let cueP = 0, lastCue = '';
  function showCue() {
    const playing = loaded && run && !run.done;
    const p = !loaded ? loadP : playing ? cueP : 0;
    const state = !loaded ? 'loading' : playing ? 'playing' : at === LAST ? 'gone' : 'idle';
    const key = state + p.toFixed(3);
    if (key === lastCue) return;
    lastCue = key;
    cue.className = 'cue glass ' + state;
    ringFill.style.strokeDashoffset = 100 - p * 100;
  }

  /* ---------- Depth: the screen follows the cursor, or the phone's tilt ---------- */
  const root = document.documentElement.style;
  const aim = { x: 0, y: 0 }, cur = { x: 0, y: 0 };
  let lastTick = performance.now();
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    addEventListener('pointermove', e => { aim.x = e.clientX / W * 2 - 1; aim.y = e.clientY / H * 2 - 1; }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { aim.x = aim.y = 0; });
  } else {
    // Measured from however the phone is held, re-centring slowly so it never gets stuck at an angle.
    let base = null, felt = false;
    addEventListener('deviceorientation', e => {
      if (e.beta === null || e.gamma === null) return;
      felt = true;
      const side = Math.abs(screen.orientation?.angle ?? window.orientation ?? 0) === 90;
      const x = side ? e.beta : e.gamma, y = side ? e.gamma : e.beta;
      if (!base) base = { x, y };
      base.x += (x - base.x) * .02; base.y += (y - base.y) * .02;
      aim.x = clamp((x - base.x) / 16, -1, 1); aim.y = clamp((y - base.y) / 16, -1, 1);
    });
    // iPhones only share the tilt after the visitor allows it; phones that already do never see the prompt.
    const tilt = $('.tilt'), asked = 'augusto-tilt-asked';
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function' && !localStorage.getItem(asked)) {
      setTimeout(() => { tilt.hidden = felt; }, 2500);
      tilt.addEventListener('click', () => {
        localStorage.setItem(asked, '1'); tilt.hidden = true;
        DeviceOrientationEvent.requestPermission().catch(() => {});
      });
    }
  }
  function depth(now) {
    const dt = Math.min(now - lastTick, 100); lastTick = now;
    if (reduced.matches) aim.x = aim.y = 0;
    const k = 1 - Math.exp(-dt / 260); // slow, soft follow
    const x = cur.x + (aim.x - cur.x) * k, y = cur.y + (aim.y - cur.y) * k;
    if (Math.abs(x - cur.x) + Math.abs(y - cur.y) < 1e-4) return;
    cur.x = x; cur.y = y;
    root.setProperty('--mx', x.toFixed(4)); root.setProperty('--my', y.toFixed(4));
  }

  function tick(now) {
    if (run) advance(now);
    paint(); show(); showMenu(); showCue(); depth(now);
    requestAnimationFrame(tick);
  }

  /* ---------- The opening moment ----------
     One line in the dark while the film downloads behind it, then the lights come on. Any tap, scroll or key skips it. */
  const html = document.documentElement;
  let opening = html.classList.contains('opening');
  const opened = !opening ? Promise.resolve() : new Promise(ok => {
    const skips = ['touchend', 'click', 'wheel', 'keydown'];
    const end = e => {
      if (e) {
        if (e.type === 'keydown' && ['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
        e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); // this tap only skips; it doesn't also press or scroll
        coasting = true; lastWheel = performance.now();
      }
      clearTimeout(timer);
      skips.forEach(t => removeEventListener(t, end, true));
      opening = false; lastShow = '';
      html.classList.remove('opening'); html.classList.add('opened');
      ok();
    };
    const timer = setTimeout(end, 3000);
    skips.forEach(t => addEventListener(t, end, { capture: true, passive: false }));
  });

  addEventListener('resize', resize);
  document.fonts?.ready.then(resize); // widths and heights change once the font is in
  resize();
  (async () => {
    const lights = at === 0 && !reduced.matches;
    if (lights) run = { from: 0, to: 0, waiting: true };
    film.src = INTRO; // for a link to another part it only shows whether this browser can play the film
    const plays = await works(film);
    if (!plays) { run = null; useStills(); }
    else if (lights) opened.then(() => play(0, 0, false));
    else if (at === 0) film.currentTime = (CUT - .5) / FPS; // calmer motion: the lights are already on
    prepare();
  })();
  requestAnimationFrame(tick);
  if (location.hash === '#book') openSheet();

  /* ---------- Business details (the booking steps live in booking.js) ---------- */
  const brand = $('.brand');
  if (site.logo) {
    const img = new Image();
    img.src = site.logo; img.alt = '';
    brand.replaceChildren(img);
  } else brand.innerHTML = window.BRANDS[window.brandName];

  document.querySelectorAll('[data-service]').forEach(a => {
    const price = site.prices[a.dataset.service];
    if (price) $('em', a).textContent = price;
  });

  if (gallery.length) {
    const box = $('.compare'), range = $('input', box);
    let at = 0;
    const slide = () => box.style.setProperty('--cut', range.value + '%');
    const pick = i => {
      at = (i + gallery.length) % gallery.length;
      const g = gallery[at];
      $('.before', box).src = g.before; $('.after', box).src = g.after;
      $('.before', box).alt = 'Before: ' + g.label; $('.after', box).alt = 'After: ' + g.label;
      $('.caption').textContent = g.label;
      range.value = 50; slide();
    };
    range.addEventListener('input', slide);
    document.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => pick(at + +b.dataset.step)));
    $('.steps').hidden = gallery.length < 2;
    pick(0);
  }

  const tel = 'tel:' + (site.phone || '').replace(/[^\d+]/g, '');
  if (site.phone) { const c = $('[data-phone]'); c.href = tel; c.textContent = site.phone; c.hidden = false; }
  const contact = $('.contact');
  const addContact = (text, href) => {
    if (!text) return;
    const el = document.createElement(href ? 'a' : 'span');
    el.textContent = text;
    if (href) el.href = href;
    contact.append(el); contact.hidden = false;
  };
  addContact(site.phone, tel);
  addContact(site.email, 'mailto:' + site.email);
  addContact(site.instagram && '@' + site.instagram, 'https://instagram.com/' + site.instagram);
  addContact(site.area);
  addContact(site.hours);
})();

/* The booking window: Car, Service, Condition, Date, Details, then Thanks.
   This file runs the steps, the huge words, the summary, the calendar and the sending.
   studio.js draws the 3D car and listens through window.Studio; if it never loads, the form still works. */
(() => {
  const root = document.getElementById('book');
  const $ = (s, el = root) => el.querySelector(s), $$ = (s, el = root) => [...el.querySelectorAll(s)];
  const site = window.SITE, form = $('#quote');
  const DONE = 5;

  const CARS = [
    { value: 'Hatch or sedan', word: 'Sedan', line: 'Daily driver,\ndue a deep clean.', small: 'Hatches, sedans and wagons' },
    { value: 'SUV', word: 'SUV', line: 'School run, beach run,\nback to clean.', small: 'SUVs, 4WDs and people movers' },
    { value: 'Ute or van', word: 'Ute', line: 'Built for work,\nready for the weekend.', small: 'Utes, dual cabs and vans' },
  ];
  const DIRT = [
    ['Dusty', 'A light film of dust. Easy.'],
    ['Dirty', 'Road grime, bugs and brake dust.'],
    ['Muddy', 'Mud up the doors and in the arches.'],
    ['Filthy', 'Caked on. We’ve got time for that.'],
  ];

  /* ---------- State, read straight from the form ---------- */
  const picked = name => $(`input[name=${name}]:checked`)?.value || '';
  const car = () => CARS.findIndex(c => c.value === picked('vehicle'));
  const dirtIn = $('#f-dirt'), dirt = () => Math.round(+dirtIn.value);
  const extras = () => $$('input[name=extras]:checked').map(i => i.value);
  let step = 0, sent = false;

  /* ---------- The calendar: four weeks from this Monday, open from tomorrow, on Melbourne time ---------- */
  const DAY = 864e5;
  const iso = d => d.toISOString().slice(0, 10);
  const kept = {}; // making a formatter is slow, so each kind is made once
  const fmt = (d, o) => (kept[JSON.stringify(o)] ||= new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', ...o })).format(d);
  const cal = $('.cal');
  function buildCalendar() {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Melbourne', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date()).map(x => [x.type, +x.value]));
    const today = new Date(Date.UTC(p.year, p.month - 1, p.day)), first = new Date(+today + DAY);
    if (cal.dataset.today === iso(today)) return;
    const old = picked('date');
    cal.dataset.today = iso(today);
    const monday = +today - (today.getUTCDay() + 6) % 7 * DAY;
    const days = Array.from({ length: 28 }, (_, i) => new Date(monday + i * DAY));
    const months = [...new Set(days.filter(d => d >= first).map(d => fmt(d, { month: 'long' })))];
    $('.months').textContent = months.join(' and ');
    cal.innerHTML = '<i class="thumb" aria-hidden="true"></i>' + ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<span aria-hidden="true">${d}</span>`).join('') +
      days.map(d => {
        const v = iso(d), off = d < first, on = !off && v === (old >= iso(first) ? old : iso(first));
        return `<label><input type="radio" name="date" value="${v}" aria-label="${fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}"${off ? ' disabled' : ''}${on ? ' checked' : ''}><b>${d.getUTCDate()}</b>${d.getUTCDate() === 1 ? `<small>${fmt(d, { month: 'short' })}</small>` : ''}</label>`;
      }).join('');
  }
  const date = () => new Date(picked('date') + 'T00:00:00Z');
  const dateShort = () => `${fmt(date(), { weekday: 'short' }).replace('.', '')} ${date().getUTCDate()}`;
  const dateLong = () => `${fmt(date(), { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')}, ${picked('time').toLowerCase()}`;
  // up and down move a week; left and right are the browser's own
  cal.addEventListener('keydown', e => {
    const d = { ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!d) return;
    e.preventDefault();
    const all = $$('input', cal), to = all[all.indexOf(e.target) + d];
    if (to && !to.disabled) { to.checked = true; to.focus(); to.dispatchEvent(new Event('change', { bubbles: true })); }
  });

  /* ---------- Sliding lenses and tiles ---------- */
  function slide(box, to, instant) {
    const t = $('.thumb', box);
    if (!t || !to || !to.offsetWidth) return;
    if (instant) t.style.transition = 'none';
    t.style.setProperty('--x', to.offsetLeft + 'px'); t.style.setProperty('--y', to.offsetTop + 'px');
    t.style.setProperty('--w', to.offsetWidth + 'px'); t.style.setProperty('--hh', to.offsetHeight + 'px');
    if (instant) { void t.offsetWidth; t.style.transition = ''; }
  }
  const slideAll = instant => {
    slide($('.b-nav'), $('.b-nav [aria-current]'), instant);
    for (const b of [$('.types'), cal, $('.times')]) slide(b, $('input:checked', b)?.parentNode, instant);
  };

  /* ---------- The huge words behind the car ---------- */
  const type = $('.bigtype');
  const measure = document.createElement('canvas').getContext('2d');
  const makeWord = (text, cls) => {
    const w = document.createElement('p');
    w.className = 'word3 ' + cls;
    [...text].forEach((ch, k) => { const s = document.createElement('span'), i = document.createElement('i'); i.textContent = ch === ' ' ? '\u00a0' : ch; i.style.setProperty('--k', k); s.append(i); w.append(s); });
    type.append(w);
    return w;
  };
  // fit the capitals exactly: how tall they are in this font, and how far below the line's top they start
  const TALL = parseFloat(getComputedStyle(root).getPropertyValue('--tall')) || 1.5;
  function fitType() {
    measure.font = "400 1000px 'Anton', sans-serif";
    const m = measure.measureText('H'), box = measure.measureText('Hg');
    const cap = m.actualBoundingBoxAscent / 1000, up = box.fontBoundingBoxAscent / 1000, down = box.fontBoundingBoxDescent / 1000;
    root.style.setProperty('--cap', cap.toFixed(4));
    root.style.setProperty('--top', (-((1 - (up + down)) / 2 + up - cap) * TALL).toFixed(4)); // the line is 1em tall and the letters are stretched from its top
  }
  const carWords = CARS.map(c => makeWord(c.word, 'car up'));
  let word = null;
  function say(text) { // one word at a time beside the steps; null clears it
    if (word && word.dataset.t === text) return;
    if (word) { const old = word; old.classList.add('gone'); setTimeout(() => old.remove(), 700); }
    word = null;
    if (!text) return;
    const w = word = makeWord(text, 'up');
    w.dataset.t = text;
    const room = innerWidth * (innerWidth > innerHeight ? .5 : .9);
    w.style.setProperty('--fit', Math.min(1, room / w.offsetWidth));
    void w.offsetWidth;
    setTimeout(() => w.classList.remove('up'), 160);
  }
  const wordFor = n => [null, picked('service'), DIRT[dirt()][0], dateShort(), CARS[car()].word, 'Thanks'][n];

  /* ---------- Summary, top left ---------- */
  const line = k => $(`.sum [data-l=${k}]`);
  const intro = $('.sum .line'), small = $('.sum .small');
  function setLine(el, text, on) { // wipe the old words away, then wipe the new ones in
    if (!on) { el.classList.add('off'); return; }
    if (el.textContent === text) { clearTimeout(el.t); el.classList.remove('off'); return; }
    if (el.classList.contains('off') || !el.textContent) { el.textContent = text; void el.offsetWidth; el.classList.remove('off'); return; }
    el.classList.add('off');
    clearTimeout(el.t); el.t = setTimeout(() => { el.textContent = text; el.classList.remove('off'); }, 280);
  }
  function summary() {
    const c = CARS[car()], s = Math.min(step, DONE);
    setLine(line('car'), c.value, true);
    setLine(intro, c.line, s === 0); setLine(small, c.small, s === 0);
    setLine(line('service'), picked('service'), s >= 2);
    setLine(line('condition'), DIRT[dirt()][0], s >= 3);
    setLine(line('date'), `${dateShort()}, ${picked('time').toLowerCase()}`, s >= 4);
    ['car', 'service', 'condition', 'date'].forEach((k, i) => line(k).classList.toggle('past', s === 0 || i < s - 1));
  }

  /* ---------- Moving between steps ---------- */
  const panels = $$('.panel'), navs = $$('[data-go]'), back = $('.back'), next = $('.next'), bubble = $('.drag');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  function label(text) { // the button grows or shrinks to its new words
    const span = $('span', next);
    if (span.textContent === text) return;
    const a = next.offsetWidth;
    span.textContent = text; next.classList.toggle('last', step === DONE); next.style.width = '';
    const b = next.offsetWidth;
    if (!a || still.matches) return;
    next.style.width = a + 'px'; void next.offsetWidth; next.style.width = b + 'px';
    clearTimeout(label.t); label.t = setTimeout(() => { next.style.width = ''; }, 600);
  }
  function go(n, focus = true) {
    n = Math.max(0, Math.min(DONE, n));
    const dir = n >= step ? 1 : -1, was = step;
    step = n;
    root.style.setProperty('--dir', dir);
    root.dataset.from = was; root.dataset.step = n;
    panels.forEach(p => {
      const on = +p.dataset.panel === n;
      if (on && was !== n) { p.classList.add('wait'); p.scrollTop = 0; void p.offsetWidth; p.classList.remove('wait'); }
      p.classList.toggle('on', on); p.inert = !on;
    });
    $('.types').inert = n !== 0;
    navs.forEach((b, i) => i === n ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'));
    if (n < DONE && was !== n || n === 0) { // phones: "Service, 2 of 5" above the bars
      $('.b-step').replaceChildren(...[['b', navs[n].textContent], ['span', `${n + 1} of ${DONE}`]].map(([tag, t]) => { const el = document.createElement(tag); el.textContent = t; return el; }));
    }
    back.hidden = n === 0 || n === DONE;
    label(['Choose this one', 'Continue', 'Continue', 'Continue', 'Finish', 'Back to the site'][n]);
    bubble.textContent = n === 0 ? 'Drag' : 'Spin';
    slideAll();
    summary();
    words();
    say(wordFor(n));
    window.Studio?.step(n, n === 2 ? +dirtIn.value / 3 : null);
    if (focus) setTimeout(() => step === n && (n === 0 ? $('.types input:checked') : $('h3', panels.find(p => p.classList.contains('on')))).focus({ preventScroll: true }), 60);
  }
  // the car words belong to the line-up: studio.js slides them with their cars, here they rise and leave
  function words() {
    const i = car();
    carWords.forEach((w, k) => {
      w.classList.toggle('up', step === 0 && !ready && k !== i);
      w.classList.toggle('gone', step !== 0);
      if (!window.Studio) { w.style.opacity = k === i ? 1 : 0; }
    });
  }
  let ready = false;

  navs.forEach(b => b.addEventListener('click', () => go(+b.dataset.go)));
  back.addEventListener('click', () => go(step - 1));

  /* ---------- Reacting to choices ---------- */
  form.addEventListener('change', e => {
    const n = e.target.name;
    if (n === 'vehicle') { slide($('.types'), e.target.parentNode); window.Studio?.car(car()); summary(); if (!window.Studio) words(); }
    if (n === 'service') { service(); say(wordFor(1)); window.Studio?.nudge(1); }
    if (n === 'date') { slide(cal, e.target.parentNode); say(wordFor(3)); window.Studio?.nudge(-.6); }
    if (n === 'time') slide($('.times'), e.target.parentNode);
  });
  function service() {
    const v = picked('service');
    $$('.incl ul').forEach(u => { const on = u.dataset.for === v; u.classList.toggle('on', on); on ? u.removeAttribute('aria-hidden') : u.setAttribute('aria-hidden', 'true'); });
  }
  $$('.card').forEach(c => { const price = site.prices[$('input', c).value], em = $('em', c); if (price) { em.textContent = price; em.hidden = false; } });

  const ticks = $$('.ticks span');
  function setDirt(live) {
    const i = dirt(), [name, text] = DIRT[i];
    $('.dirt-now b').textContent = name; $('.dirt-now small').textContent = text;
    ticks.forEach((t, k) => t.classList.toggle('on', k === i));
    dirtIn.setAttribute('aria-valuetext', `${name}. ${text}`);
    if (!live) return;
    say(name);
    window.Studio?.dirt(+dirtIn.value / 3);
  }
  dirtIn.addEventListener('input', () => setDirt(true));
  dirtIn.addEventListener('keydown', e => { // a quarter step per key press, instead of a hundredth
    const d = { ArrowRight: .25, ArrowUp: .25, ArrowLeft: -.25, ArrowDown: -.25, PageUp: 1, PageDown: -1 }[e.key];
    if (d) { e.preventDefault(); dirtIn.value = +dirtIn.value + d; setDirt(true); }
  });
  ticks.forEach((t, k) => t.addEventListener('click', () => { // glide there
    const from = +dirtIn.value, t0 = performance.now(), ms = still.matches ? 1 : 420;
    const run = now => { const p = Math.min(1, (now - t0) / ms); dirtIn.value = from + (k - from) * (1 - (1 - p) ** 3); setDirt(true); if (p < 1) requestAnimationFrame(run); };
    requestAnimationFrame(run);
  }));

  /* ---------- Their name on the number plate ---------- */
  const nameIn = $('#f-name');
  const plate = () => (nameIn.value.trim().split(/\s+/)[0] || '').replace(/[^\p{L}\p{N}-]/gu, '').toUpperCase().slice(0, 10);
  nameIn.addEventListener('input', () => window.Studio?.plate(plate()));
  nameIn.addEventListener('focus', () => window.Studio?.lookAtPlate(true));
  nameIn.addEventListener('blur', () => window.Studio?.lookAtPlate(false));

  /* ---------- Checking and sending ---------- */
  const status = $('.status');
  const problems = {
    name: v => v ? '' : 'Add your name.',
    phone: v => /^[\d\s()+-]{8,}$/.test(v) ? '' : 'Add a phone number we can call.',
  };
  function check(input) {
    const msg = problems[input.name](input.value.trim());
    input.setAttribute('aria-invalid', !!msg);
    $('#e-' + input.name).textContent = msg;
    return !msg;
  }
  const must = [nameIn, $('#f-phone')];
  must.forEach(i => i.addEventListener('input', () => i.getAttribute('aria-invalid') === 'true' && check(i)));

  const details = () => [
    ['Car', picked('vehicle') + ($('#f-car').value.trim() ? `, ${$('#f-car').value.trim()}` : '')],
    ['Service', picked('service')],
    ['Condition', DIRT[dirt()][0]],
    ['Extras', extras().join(', ')],
    ['When', dateLong()],
  ].filter(d => d[1]);

  function finish(how) {
    const first = nameIn.value.trim().split(/\s+/)[0], phone = $('#f-phone').value.trim();
    $('#q-done').textContent = how === 'email' ? `Almost done, ${first}.` : `Thanks, ${first}.`;
    const t = $('.done-text'), b = s => { const x = document.createElement('b'); x.textContent = s; return x; };
    if (how === 'email') t.replaceChildren('Your email app should be open with your booking written out. ', b('Press send there'), ' and we’ll call you to confirm.');
    else t.replaceChildren('We’ll call you on ', b(phone), ' to confirm your time.');
    $('.done dl').replaceChildren(...details().flatMap(([k, v]) => { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = v; return [dt, dd]; }));
    const note = $('.done-note');
    note.hidden = how !== 'preview';
    note.textContent = 'Preview only: no email is connected yet, so nothing was sent. Add yours in settings.js.';
    sent = true;
    go(DONE);
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (step === DONE) return root.close();
    if (step < 4) return go(step + 1);
    status.textContent = '';
    const bad = must.filter(i => !check(i));
    if (bad.length) return bad[0].focus();
    const rows = [['Name', nameIn.value.trim()], ['Phone', $('#f-phone').value.trim()], ...details(), ['Notes', $('#f-notes').value.trim()]].filter(r => r[1]);
    if (site.formEndpoint) {
      const data = new FormData();
      rows.forEach(([k, v]) => data.append(k.toLowerCase(), v));
      next.disabled = true; status.textContent = 'Sending…';
      try {
        const r = await fetch(site.formEndpoint, { method: 'POST', body: data, headers: { Accept: 'application/json' } });
        if (!r.ok) throw 0;
        status.textContent = ''; finish('sent');
      } catch {
        status.textContent = 'That didn’t send. Check your connection and press Finish again.';
      }
      next.disabled = false;
    } else if (site.email) {
      const subject = `Booking request: ${picked('service')}, ${dateShort()}`;
      location.href = `mailto:${site.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(rows.map(r => r.join(': ')).join('\n'))}`;
      finish('email');
    } else if (site.draft) finish('preview');
    else status.textContent = 'This form isn’t connected yet, so nothing was sent.';
  });

  /* ---------- What main.js and studio.js call ---------- */
  window.Booking = {
    open(pick) { // pick: a service chosen on the page
      const input = pick && $$('input[name=service]').find(i => i.value === pick);
      if (input) input.checked = true;
      if (sent) { // a finished booking: start fresh next time
        sent = false; form.reset(); if (input) input.checked = true;
        delete cal.dataset.today; must.forEach(i => { i.removeAttribute('aria-invalid'); $('#e-' + i.name).textContent = ''; });
        window.Studio?.plate(''); step = 0;
      }
      buildCalendar(); fitType(); service(); setDirt(false);
      go(input && step > 1 ? 1 : step, false);
      slideAll(true);
    },
    step: () => step,
    dirt: () => +dirtIn.value / 3,
    car,
    plate,
    ready() { ready = true; words(); if (!root.open) { buildCalendar(); fitType(); } }, // done ahead, so opening is instant
    // the line-up moved to another car by dragging
    drove(i) {
      const input = $$('.types input')[i];
      if (input.checked) return;
      input.checked = true; slide($('.types'), input.parentNode); summary();
    },
    words: carWords,
  };
  addEventListener('resize', () => root.open && slideAll(true));
  document.fonts?.ready.then(() => { fitType(); slideAll(true); });
})();

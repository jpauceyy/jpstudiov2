// JPStudio site behaviour. Progressive enhancement: every page works without this file.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const saveData = navigator.connection?.saveData === true;

/* ---------- smooth scroll (Lenis) ---------- */
let lenis = null;
async function initScroll() {
  if (reduced || !finePointer) return;
  try {
    const { default: Lenis } = await import('https://cdn.jsdelivr.net/npm/lenis@1.1.20/dist/lenis.mjs');
    lenis = new Lenis({ duration: 1.1, easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), smoothWheel: true });
    const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
    lenis.on('scroll', onScroll);
  } catch (e) { /* native scrolling is fine */ }
}
function scrollToTarget(target) {
  if (lenis) lenis.scrollTo(target, { offset: -(target === 0 ? 0 : 76), duration: 1.4 });
  else if (target === 0) window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  else target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href*="#"]');
  if (!a || a.target) return;
  const url = new URL(a.href, location.href);
  if (url.pathname !== location.pathname || !url.hash) return;
  const target = url.hash === '#top' ? 0 : document.getElementById(decodeURIComponent(url.hash.slice(1)));
  if (target === null) return;
  e.preventDefault();
  if (menu && !menu.hidden) { menuReturn = null; closeMenu(); }
  scrollToTarget(target);
  if (target !== 0) { history.replaceState(null, '', url.hash); target.setAttribute('tabindex', '-1'); target.focus({ preventScroll: true }); }
});

/* ---------- header, dock and menu ---------- */
const hero = $('[data-hero]');
const dock = $('[data-dock]');
const menu = $('[data-menu]');
const progressBar = $('[data-progress]');
let menuReturn = null;
function onScroll() {
  const y = scrollY, vh = innerHeight;
  dock?.classList.toggle('is-on', y > (hero ? vh * 0.85 : 220));
  if (hero) hero.style.setProperty('--cover', Math.min(1, y / vh).toFixed(3));
  if (progressBar) progressBar.style.transform = `scaleX(${Math.min(1, y / Math.max(1, document.documentElement.scrollHeight - vh)).toFixed(4)})`;
}
addEventListener('scroll', onScroll, { passive: true });
onScroll();

const openers = () => $$('[data-menu-open]');
function openMenu(e) {
  menuReturn = e?.currentTarget || document.activeElement;
  menu.hidden = false;
  openers().forEach((b) => b.setAttribute('aria-expanded', 'true'));
  document.body.style.overflow = 'hidden';
  lenis?.stop();
  $('.menu__list a', menu)?.focus();
}
function closeMenu() {
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  openers().forEach((b) => b.setAttribute('aria-expanded', 'false'));
  document.body.style.overflow = '';
  lenis?.start();
  menuReturn?.focus?.();
}
openers().forEach((b) => b.addEventListener('click', openMenu));
$('[data-menu-close]')?.addEventListener('click', closeMenu);
addEventListener('keydown', (e) => {
  if (!menu || menu.hidden) return;
  if (e.key === 'Escape') closeMenu();
  if (e.key === 'Tab') {
    const f = $$('a, button', menu);
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  }
});
$$('a', menu || document.createElement('div')).forEach((a) => a.addEventListener('click', () => { menuReturn = null; closeMenu(); }));

/* ---------- reveals ---------- */
function initReveals() {
  const els = $$('[data-reveal], .split, [data-word]');
  if (reduced || !('IntersectionObserver' in window)) { els.forEach((el) => el.classList.add('in')); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  els.forEach((el) => io.observe(el));
}

/* ---------- intro (home, first visit per session): work flies past while the mark spins in ---------- */
function runLoader() {
  const loader = $('[data-loader]');
  if (!loader) return Promise.resolve();
  if (root.classList.contains('seen') || reduced || !heroMark || scrollY > 10) { loader.remove(); return Promise.resolve(); }
  try { sessionStorage.setItem('jp-seen', '1'); } catch (e) {}
  const lock = (on) => {
    root.style.overflow = on ? 'hidden' : '';
    if (lenis) on ? lenis.stop() : lenis.start();
  };
  return import('./intro.js?v=in8')
    .then((m) => m.play({ hero, loader, mark: heroMark, lock }))
    .catch(() => { lock(false); root.classList.remove('intro'); loader.remove(); });
}

/* ---------- live clock (UK time) ---------- */
function initClock() {
  const el = $('[data-clock]');
  if (!el) return;
  const fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
  const set = () => { el.textContent = fmt.format(new Date()); el.dateTime = new Date().toISOString(); };
  set(); setInterval(set, 15000);
}

/* ---------- video helper: load lazily, fall back to poster/image if the file is missing ---------- */
function playVideo(v) {
  if (!v || reduced || saveData || !v.dataset.src) return;
  if (!v.getAttribute('src')) {
    v.addEventListener('error', () => v.remove(), { once: true }); // missing file: the image underneath stays
    v.src = v.dataset.src;
  }
  v.play().then(() => v.classList.add('is-playing')).catch(() => {});
}
function pauseVideo(v) { if (v && !v.paused) v.pause(); }

/* ---------- [C] The Work: area filter + hover video ---------- */
function initTheWork() {
  const grid = $('[data-tw]');
  if (!grid) return;
  const cards = $$('.tw__card', grid);
  const buttons = $$('[data-area]');
  const shown = $('[data-shown]');
  const empty = $('[data-tw-empty]');
  const limit = Number(grid.dataset.default) || cards.length;
  const apply = (area) => {
    let n = 0;
    grid.classList.add('tw--filtered');
    cards.forEach((c, i) => {
      const match = area === 'all' ? i < limit : c.dataset.areas.split(' ').includes(area);
      c.hidden = !match;
      if (match) n++;
    });
    if (shown) shown.textContent = n;
    if (empty) empty.hidden = n > 0;
  };
  const select = $('[data-area-select]');
  const choose = (area) => {
    buttons.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.area === area)));
    if (select) select.value = area;
    if (document.startViewTransition && !reduced) document.startViewTransition(() => apply(area)); else apply(area);
  };
  buttons.forEach((b) => b.addEventListener('click', () => {
    choose(b.getAttribute('aria-pressed') === 'true' && b.dataset.area !== 'all' ? 'all' : b.dataset.area);
  }));
  if (select) select.addEventListener('change', () => choose(select.value));
  if (finePointer) cards.forEach((c) => {
    const v = $('video', c);
    if (!v) return;
    c.addEventListener('mouseenter', () => playVideo(v));
    c.addEventListener('mouseleave', () => pauseVideo(v));
  });
}

/* ---------- [B] trusted by: names cycle, tile shows that client's project cover ---------- */
function initTrust() {
  const box = $('[data-trust]');
  if (!box) return;
  const names = $$('.trust__name', box);
  const slides = $$('[data-slide]', box);
  const cap = $('[data-trust-cap]', box);
  let i = 0, timer = 0, hovering = false, inView = false;
  const set = (k) => {
    i = k;
    names.forEach((n, j) => n.classList.toggle('is-on', j === k));
    slides.forEach((s, j) => s.classList.toggle('is-on', j === k));
    if (cap) cap.textContent = names[k].dataset.cap;
  };
  const tick = () => { if (!hovering && inView) set((i + 1) % names.length); };
  const start = () => { if (!reduced && !timer) timer = setInterval(tick, 2200); };
  const stop = () => { clearInterval(timer); timer = 0; };
  names.forEach((n, k) => {
    n.addEventListener('mouseenter', () => { hovering = true; set(k); });
    n.addEventListener('focus', () => { hovering = true; set(k); });
    n.addEventListener('blur', () => { hovering = false; });
  });
  $('.trust__list', box).addEventListener('mouseleave', () => { hovering = false; });
  new IntersectionObserver(([en]) => { inView = en.isIntersecting; inView ? start() : stop(); }).observe(box);
  set(0);
}

/* ---------- custom cursor ---------- */
function initCursor() {
  const c = $('[data-cursor]');
  if (!c || !finePointer || reduced) return;
  const label = $('span', c);
  let x = -200, y = -200, tx = -200, ty = -200, raf = 0;
  const loop = () => {
    x += (tx - x) * 0.2; y += (ty - y) * 0.2;
    c.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.3 ? requestAnimationFrame(loop) : 0;
  };
  addEventListener('pointermove', (e) => {
    tx = e.clientX; ty = e.clientY;
    if (!raf) raf = requestAnimationFrame(loop);
    const t = e.target.closest?.('[data-cursor-label]');
    if (t) { label.textContent = t.dataset.cursorLabel; c.classList.add('is-on'); } else c.classList.remove('is-on');
  }, { passive: true });
  document.addEventListener('pointerleave', () => c.classList.remove('is-on'));
}

/* ---------- work index: deck that deals into a column/row; centre tile pixel-reveals its project ---------- */
function initWorkIndex() {
  const root = $('[data-wx]');
  if (!root) return;
  const items = $$('.wx__item', root);
  const N = items.length;
  const info = $('.wx__info', root);
  const elN = $('[data-wx-n]', root), elT = $('[data-wx-title]', root), elY = $('[data-wx-year]', root), elC = $('[data-wx-case]', root);
  const modeBtns = $$('[data-wx-mode]', root);
  let mode = 'v';
  try { mode = localStorage.getItem('jp-work-mode') || 'v'; } catch (e) {}
  root.classList.add('wx--on');
  const step = () => Math.max(260, innerHeight * 0.42);
  const sizes = () => {
    const vw = innerWidth, narrow = vw < 700;
    if (mode === 'v') {
      const W = narrow ? vw * 0.74 : Math.min(470, Math.max(300, vw * 0.27));
      return { bw: W, bh: W * 9 / 16, sw: W * 0.68, sh: W * 0.68 * 0.62, gap: narrow ? 14 : 20 };
    }
    const W = narrow ? vw * 0.72 : Math.min(560, Math.max(320, vw * 0.29));
    return { bw: W, bh: W * 9 / 16, gap: narrow ? 12 : 18 };
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  let f = 0, active = -1;
  const layout = () => {
    const vw = innerWidth, vh = root.querySelector('.wx__stage').clientHeight;
    const S = sizes();
    const out = [];
    if (mode === 'v') {
      const dims = items.map((_, i) => { const t = Math.max(0, 1 - Math.abs(i - f)); return [lerp(S.sw, S.bw, t), lerp(S.sh, S.bh, t)]; });
      const c = []; dims.forEach(([, h], i) => { c[i] = i === 0 ? 0 : c[i - 1] + dims[i - 1][1] / 2 + S.gap + h / 2; });
      const lo = Math.floor(f), hi = Math.min(N - 1, lo + 1);
      const target = c[lo] + (c[hi] - c[lo]) * (f - lo);
      dims.forEach(([w, h], i) => out.push({ x: vw / 2 - w / 2, y: vh / 2 + (c[i] - target) - h / 2, w, h }));
    } else {
      const margin = Math.max(16, vw * 0.055), base = vh * (vw < 700 ? 0.6 : 0.64);
      const dims = items.map((_, i) => { const d = i - f; const s = d <= 0 ? 1 : Math.max(0.38, 1 - 0.22 * d); const w = S.bw * s; return [w, w * (d <= 0 ? 9 / 16 : lerp(9 / 16, 0.56, Math.min(1, d)))]; });
      const x = []; dims.forEach(([w], i) => { x[i] = i === 0 ? 0 : x[i - 1] + dims[i - 1][0] + S.gap; });
      const lo = Math.floor(f), hi = Math.min(N - 1, lo + 1);
      const target = x[lo] + (x[hi] - x[lo]) * (f - lo);
      dims.forEach(([w, h], i) => out.push({ x: margin + (x[i] - target), y: base - h, w, h }));
      root.style.setProperty('--ax', `${margin}px`);
      root.style.setProperty('--aw', `${S.bw}px`);
      root.style.setProperty('--ty', `${base - S.bh - 14}px`);
      root.style.setProperty('--by', `${base + 16}px`);
    }
    return out;
  };
  const apply = (pos) => pos.forEach((p, i) => {
    const el = items[i];
    el.style.width = `${p.w}px`; el.style.height = `${p.h}px`;
    el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`;
    el.style.setProperty('--th', `${p.h * 0.9}px`);
  });
  const setActive = (k) => {
    if (k === active) return;
    active = k;
    items.forEach((el, i) => el.classList.toggle('is-active', i === k));
    const d = items[k].dataset;
    info.classList.add('is-swap');
    setTimeout(() => {
      elN.textContent = d.n; elT.textContent = d.title; elY.textContent = d.year; elC.href = $('a', items[k]).href;
      info.classList.remove('is-swap');
    }, 160);
    reveal(items[k]);
  };
  // Pixel reveal: draw the project image at rising resolution with smoothing off.
  const imgCache = new Map();
  function reveal(item) {
    const cv = $('.wx__px', item);
    const src = item.dataset.img;
    let im = imgCache.get(src);
    if (!im) { im = new Image(); im.decoding = 'async'; im.src = src; imgCache.set(src, im); }
    const run = () => {
      if (!item.classList.contains('is-active')) return;
      const r = item.getBoundingClientRect();
      const S = sizes(); const w = Math.round(S.bw), h = Math.round(S.bh);
      const dpr = Math.min(devicePixelRatio || 1, 2);
      cv.width = w * dpr; cv.height = h * dpr;
      const g = cv.getContext('2d');
      const sc = Math.max(cv.width / im.naturalWidth, cv.height / im.naturalHeight);
      const dw = im.naturalWidth * sc, dh = im.naturalHeight * sc, dx = (cv.width - dw) / 2, dy = (cv.height - dh) / 2;
      const tmp = document.createElement('canvas'), tg = tmp.getContext('2d');
      const steps = reduced ? [1] : [40, 26, 16, 10, 6, 3, 1];
      cv.classList.add('is-on');
      steps.forEach((k, j) => setTimeout(() => {
        if (!item.classList.contains('is-active')) return;
        tmp.width = Math.max(1, Math.round(cv.width / k)); tmp.height = Math.max(1, Math.round(cv.height / k));
        tg.drawImage(im, dx / k, dy / k, dw / k, dh / k);
        g.imageSmoothingEnabled = k === 1;
        g.clearRect(0, 0, cv.width, cv.height);
        g.drawImage(tmp, 0, 0, cv.width, cv.height);
      }, j * 55));
    };
    items.forEach((el) => { if (el !== item) $('.wx__px', el).classList.remove('is-on'); });
    if (im.complete && im.naturalWidth) run(); else im.addEventListener('load', run, { once: true });
  }
  const sizeRoot = () => { root.style.height = `${root.querySelector('.wx__stage').clientHeight + step() * (N - 1)}px`; };
  const progress = () => { const r = root.getBoundingClientRect(); return Math.min(N - 1, Math.max(0, -r.top / step())); };
  const update = () => { f = progress(); apply(layout()); setActive(Math.round(f)); };
  const setMode = (m) => {
    mode = m;
    root.classList.toggle('wx--v', m === 'v'); root.classList.toggle('wx--h', m === 'h');
    modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.wxMode === m)));
    try { localStorage.setItem('jp-work-mode', m); } catch (e) {}
    items.forEach((el) => { el.style.transition = reduced ? '' : 'transform .8s var(--ease), width .8s var(--ease), height .8s var(--ease)'; });
    update();
    const k = active; active = -1; setActive(k);
    setTimeout(() => items.forEach((el) => (el.style.transition = '')), 850);
  };
  modeBtns.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.wxMode)));
  // Clicking a side tile brings it to the centre; clicking the centre tile opens the case study.
  const goTo = (i) => {
    const top = root.getBoundingClientRect().top + scrollY + i * step() + 1;
    if (lenis) lenis.scrollTo(top, { duration: 1 }); else scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
  };
  items.forEach((el, i) => {
    const a = $('a', el);
    a.addEventListener('click', (e) => { if (i !== active) { e.preventDefault(); goTo(i); } });
    a.addEventListener('focus', () => { if (i !== active) goTo(i); });
  });
  // Snap to the nearest project when scrolling stops.
  let snapT = 0;
  const snap = () => {
    clearTimeout(snapT);
    snapT = setTimeout(() => {
      const r = root.getBoundingClientRect();
      if (r.top > 0 || r.bottom < innerHeight) return;
      const k = Math.round(f);
      if (Math.abs(f - k) > 0.02) goTo(k);
    }, 180);
  };
  addEventListener('scroll', () => { requestAnimationFrame(update); snap(); }, { passive: true });
  let w0 = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== w0 || true) { w0 = innerWidth; sizeRoot(); update(); } });
  root.classList.toggle('wx--v', mode === 'v'); root.classList.toggle('wx--h', mode === 'h');
  modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.wxMode === mode)));
  sizeRoot();
  // Intro: tiles start as a stacked deck in the centre, then deal out into place.
  f = progress();
  const final = layout();
  const vw = innerWidth, vh = root.querySelector('.wx__stage').clientHeight;
  if (!reduced) {
    items.forEach((el, i) => {
      const w = final[i].w * 0.75, h = final[i].h * 0.75;
      el.style.width = `${w}px`; el.style.height = `${h}px`;
      el.style.transform = `translate3d(${vw / 2 - w / 2 + (i - N / 2) * 8}px, ${vh / 2 - h / 2 + (i - N / 2) * 6}px, 0) rotate(${(i - N / 2) * 2.5}deg)`;
      el.style.zIndex = String(N - i);
    });
    requestAnimationFrame(() => requestAnimationFrame(() => {
      items.forEach((el, i) => { el.style.transition = `transform 1.1s var(--ease) ${0.25 + i * 0.07}s, width 1.1s var(--ease) ${0.25 + i * 0.07}s, height 1.1s var(--ease) ${0.25 + i * 0.07}s`; });
      apply(final);
      setActive(Math.round(f));
      setTimeout(() => items.forEach((el) => { el.style.transition = ''; el.style.zIndex = ''; }), 1300 + N * 70);
    }));
  } else { apply(final); setActive(Math.round(f)); }
}

/* ---------- case study: autoplay videos in view ---------- */
function initAutoplay() {
  const vids = $$('video[data-autoplay]');
  if (!vids.length || reduced || saveData) return;
  const io = new IntersectionObserver((ents) => ents.forEach((en) => (en.isIntersecting ? playVideo(en.target) : pauseVideo(en.target))), { threshold: 0.25 });
  vids.forEach((v) => io.observe(v));
}

/* ---------- copy email ---------- */
function initCopy() {
  $$('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    const original = b.textContent;
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; }
    catch (e) { b.textContent = 'Press ⌘C'; const r = document.createRange(); r.selectNodeContents(b.previousElementSibling || b); getSelection().removeAllRanges(); getSelection().addRange(r); }
    setTimeout(() => (b.textContent = original), 1800);
  }));
}

/* ---------- contact form (FormSubmit AJAX, same endpoint as the live site) ---------- */
function initForm() {
  const form = $('[data-form]');
  if (!form) return;
  const pk = new URLSearchParams(location.search).get('package');
  const PK = { starter: ['Starter', 'Under £150'], matchday: ['Matchday', '£150 - £500'], 'full-org': ['Full Org', '£500 - £750'], custom: ['Custom quote', ''], rookie: ['Rookie graphics plan', 'Under £150'], league: ['League graphics plan', '£150 - £500'], pro: ['Pro graphics plan', '£150 - £500'] };
  if (pk && PK[pk]) {
    const svc = $('#f-service', form), bud = $('#f-budget', form), msg = $('#f-message', form);
    if (svc) svc.value = 'Esports Package';
    if (bud && PK[pk][1]) bud.value = PK[pk][1];
    const bill = new URLSearchParams(location.search).get('billing');
    if (msg && !msg.value) msg.value = `Esports package: ${PK[pk][0]}${bill === 'monthly' ? (['starter','matchday','full-org'].includes(pk) ? ' (pay monthly, 6 payments)' : ' (monthly)') : bill === 'oneoff' ? ' (one-off pack)' : ''}\n\nTeam name:\nGame and league:\nWhat we need:\n`;
  }
  const status = $('[data-status]', form);
  const btn = $('[data-submit]', form);
  const label = (el) => form.querySelector(`label[for="${el.id}"]`)?.childNodes[0].textContent.trim() || 'This field';
  const showError = (el, msg) => {
    const f = el.closest('.field');
    f.classList.add('is-error');
    el.setAttribute('aria-invalid', 'true');
    let m = $('.field__err', f);
    if (!m) { m = document.createElement('p'); m.className = 'field__err'; m.id = el.id + '-err'; f.append(m); el.setAttribute('aria-describedby', m.id); }
    m.textContent = msg;
  };
  const clearError = (el) => { const f = el.closest('.field'); f.classList.remove('is-error'); el.removeAttribute('aria-invalid'); $('.field__err', f)?.remove(); el.removeAttribute('aria-describedby'); };
  $$('input, select, textarea', form).forEach((el) => el.addEventListener('input', () => el.closest('.field')?.classList.contains('is-error') && el.checkValidity() && clearError(el)));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    let first = null;
    $$('input:not([type=hidden]):not([name=_honey]), select, textarea', form).forEach((el) => {
      clearError(el);
      if (!el.checkValidity()) {
        const msg = el.validity.valueMissing ? `${label(el)} is required.` : el.type === 'email' ? 'Enter a valid email address.' : el.type === 'url' ? 'Enter a full web address, starting https://' : 'Check this field.';
        showError(el, msg); first ||= el;
      }
    });
    if (first) { status.className = 'form__status mono is-err'; status.textContent = 'Please fix the highlighted fields.'; first.focus(); return; }
    if (form._honey.value) return;
    btn.disabled = true;
    status.className = 'form__status mono'; status.textContent = 'Sending…';
    try {
      const data = Object.fromEntries(new FormData(form));
      const res = await fetch(form.action, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data) });
      if (!res.ok) throw new Error(res.status);
      form.reset();
      status.className = 'form__status mono is-ok';
      status.textContent = 'Thanks — your enquiry is in. I’ll be in touch soon.';
    } catch (err) {
      status.className = 'form__status mono is-err';
      status.textContent = 'That didn’t send. Please email jspaul2000@proton.me directly.';
    } finally { btn.disabled = false; }
  });
}

/* ---------- FAQ: one answer open at a time, height animates open and closed ---------- */
function initFaq() {
  const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
  $$('.faq__list').forEach((list) => {
    const items = $$('details.faq__item', list);
    const runs = new Map();
    const panel = (d) => $('.faq__a', d);
    const stop = (d) => { const a = runs.get(d); if (a) { a.onfinish = null; a.cancel(); runs.delete(d); } };
    const close = (d) => {
      if (!d.open || d.classList.contains('is-closing')) return;
      const p = panel(d);
      stop(d);
      if (reduced || !p) { d.open = false; return; }
      d.classList.add('is-closing');
      const a = p.animate([{ height: `${p.offsetHeight}px`, opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 420, easing: EASE });
      runs.set(d, a);
      a.onfinish = () => { d.open = false; d.classList.remove('is-closing'); runs.delete(d); };
    };
    const open = (d) => {
      items.forEach((o) => { if (o !== d) close(o); });
      stop(d);
      d.classList.remove('is-closing');
      d.open = true;
      const p = panel(d);
      if (reduced || !p) return;
      const a = p.animate([{ height: '0px', opacity: 0 }, { height: `${p.offsetHeight}px`, opacity: 1 }], { duration: 560, easing: EASE });
      runs.set(d, a);
      a.onfinish = () => runs.delete(d);
    };
    items.forEach((d) => {
      $('summary', d)?.addEventListener('click', (e) => {
        e.preventDefault();
        if (d.open && !d.classList.contains('is-closing')) close(d); else open(d);
      });
    });
  });
}

/* ---------- WebGL capability: real GPU or nothing ---------- */
// The 3D marks need hardware WebGL. With software WebGL (SwiftShader, llvmpipe: machines without GPU acceleration,
// which includes the Lighthouse / PageSpeed lab) creating a context alone costs hundreds of ms on the main thread and
// every glass frame blocks it, so those visitors keep the flat SVG mark. The probe runs in a worker on an
// OffscreenCanvas so its own cost never lands on the main thread; without worker support it falls back to a quick
// main-thread check (cheap on real GPUs). Resolves true only for a hardware renderer.
const SOFTWARE_GL = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i;
let glProbe = null;
function fastGL() {
  if (glProbe) return glProbe;
  const judge = (name) => (typeof name === 'string' ? !SOFTWARE_GL.test(name) : false);
  const onMain = () => {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return false;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const ok = judge(String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return ok;
    } catch (e) { return false; }
  };
  glProbe = new Promise((resolve) => {
    if (saveData) return resolve(false);
    if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return resolve(onMain());
    const src = `try{const c=new OffscreenCanvas(1,1);const gl=c.getContext('webgl2')||c.getContext('webgl');
      if(!gl){postMessage(null)}else{const e=gl.getExtension('WEBGL_debug_renderer_info');
      postMessage(String(e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)));
      const l=gl.getExtension('WEBGL_lose_context');l&&l.loseContext()}}catch(e){postMessage(undefined)}`;
    let w, url;
    const done = (v) => { try { w && w.terminate(); url && URL.revokeObjectURL(url); } catch (e) { /* ignore */ } resolve(v); };
    try {
      url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      w = new Worker(url);
      w.onmessage = (e) => done(e.data === undefined ? onMain() : e.data === null ? false : judge(e.data));
      w.onerror = () => done(onMain());
    } catch (e) { done(onMain()); }
  });
  return glProbe;
}

/* ---------- hero 3D glass mark ---------- */
let heroMark = null; // resolves to the mark's handle once the 3D hero is running
function initHero3D() {
  if (!hero || saveData) return;
  // The flat SVG mark is the first paint. The 3D mark (Three.js + glass shader, the page's heaviest work) is
  // loaded once the page has finished loading, the main thread is idle and a hardware GPU is confirmed, then
  // crossfades in over the flat one. This also means the first-visit intro does not run: it needs the mark ready
  // up front, so runLoader() sees no heroMark and simply shows the page. intro.js is kept for a future, lighter intro.
  const start = () => fastGL().then((ok) => ok && import('./hero3d.js?v=in8').then((m) => m.mount(hero, { reduced }))).catch(() => null);
  const arm = () => setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 2500 }) : start()), 1500);
  if (document.readyState === 'complete') arm(); else addEventListener('load', arm, { once: true });
}

/* ---------- [D] notes: glass mark returns behind the cards, cards tilt toward the cursor ---------- */
function initNotes() {
  if (!saveData) $$('.fl').forEach((sec) => {
    const io = new IntersectionObserver(([en]) => {
      if (!en.isIntersecting) return;
      io.disconnect();
      fastGL().then((ok) => ok && import('./hero3d.js?v=in8').then((m) => m.mountFloat(sec, { reduced }))).catch(() => {});
    }, { rootMargin: '600px 0px' });
    io.observe(sec);
  });
  if (!finePointer || reduced) return;
  $$('[data-tilt]').forEach((card) => {
    const media = $('.jn__media', card);
    card.addEventListener('pointermove', (e) => {
      const r = media.getBoundingClientRect();
      media.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 9}deg`);
      media.style.setProperty('--rx', `${-((e.clientY - r.top) / r.height - 0.5) * 7}deg`);
    });
    card.addEventListener('pointerleave', () => { media.style.setProperty('--rx', '0deg'); media.style.setProperty('--ry', '0deg'); });
  });
}

/* ---------- reviews: pin the section and slide the cards in as you scroll ---------- */
function initReviews() {
  const sec = $('[data-rv]');
  if (!sec) return;
  const track = $('[data-rv-track]', sec);
  const viewport = $('[data-rv-viewport]', sec);
  const ticksEl = $('[data-ticks]', sec);
  const N = 150;
  ticksEl.innerHTML = '<i></i>'.repeat(N);
  const ticks = [...ticksEl.children];
  const paintTicks = (p) => {
    const c = p * (N - 1);
    ticks.forEach((t, i) => {
      const d = Math.abs(i - c);
      const h = d < 6 ? 30 + 70 * Math.max(0, 1 - d / 6) ** 1.5 : 30;
      t.style.height = h + '%';
      t.classList.toggle('on', d < 4);
    });
  };
  const staticMode = () => reduced || !matchMedia('(min-width: 900px)').matches;
  let travel = 0, isStatic = null;
  const layout = () => {
    isStatic = staticMode();
    sec.classList.toggle('rv--static', isStatic);
    if (isStatic) { sec.style.height = ''; track.style.transform = ''; return; }
    travel = Math.max(0, track.scrollWidth - innerWidth);
    sec.style.height = `${innerHeight + travel * 1.1}px`;
    update();
  };
  const update = () => {
    if (isStatic) return;
    const r = sec.getBoundingClientRect();
    const span = sec.offsetHeight - innerHeight;
    const p = Math.min(1, Math.max(0, -r.top / Math.max(1, span)));
    // Entrance: the row slides in from the right as the section rises into view, landing with three cards showing.
    const pre = Math.min(1, Math.max(0, r.top / innerHeight));
    const enter = pre * pre * innerWidth * 0.55;
    track.style.transform = `translate3d(${enter - p * travel}px, ${-p * innerHeight * 0.1}px, 0)`;
    paintTicks(p);
  };
  addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
  viewport.addEventListener('scroll', () => {
    if (!isStatic) return;
    const max = viewport.scrollWidth - viewport.clientWidth;
    paintTicks(max > 0 ? viewport.scrollLeft / max : 0);
  }, { passive: true });
  let w0 = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== w0 || !isStatic) { w0 = innerWidth; layout(); } });
  document.fonts?.ready.then(layout);
  layout();
  paintTicks(0);
}

/* ---------- carousel controls: counter + prev/next for a horizontal scroll-snap row ---------- */
// Shown only while the row actually overflows (small screens); swiping, the buttons and the arrow keys all work.
function makeSlider(row, { label, after = row, scroller = row } = {}) {
  const items = [...row.children];
  const ui = document.createElement('div');
  ui.className = 'sl mono';
  const arrow = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;
  ui.innerHTML = `<span class="sl__count" aria-live="polite"><b data-i>01</b> / ${String(items.length).padStart(2, '0')}</span>
    <span class="sl__btns"><button type="button" class="sl__btn" data-dir="-1" aria-label="Previous ${label}">${arrow('M10 3 5 8l5 5')}</button><button type="button" class="sl__btn" data-dir="1" aria-label="Next ${label}">${arrow('M6 3l5 5-5 5')}</button></span>`;
  after.after(ui);
  const out = $('[data-i]', ui), [prev, next] = $$('.sl__btn', ui);
  // Distance from each card's snap point to the scroller's left edge.
  const offset = (el) => el.getBoundingClientRect().left - scroller.getBoundingClientRect().left - (parseFloat(getComputedStyle(el).scrollMarginLeft) || 0);
  const atEnd = () => scroller.scrollLeft >= scroller.scrollWidth - scroller.clientWidth - 2;
  const current = () => {
    if (atEnd()) return items.length - 1;
    let k = 0, best = Infinity;
    items.forEach((el, i) => { const d = Math.abs(offset(el)); if (d < best) { best = d; k = i; } });
    return k;
  };
  const sync = () => {
    out.textContent = String(current() + 1).padStart(2, '0');
    prev.disabled = scroller.scrollLeft <= 2;
    next.disabled = atEnd();
  };
  const go = (dir) => {
    const k = Math.max(0, Math.min(items.length - 1, current() + dir));
    scroller.scrollBy({ left: offset(items[k]), behavior: reduced ? 'auto' : 'smooth' });
  };
  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));
  scroller.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true });
  scroller.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); go(e.key === 'ArrowRight' ? 1 : -1); }
  });
  const name = `${label[0].toUpperCase()}${label.slice(1)}s`;
  const fit = () => {
    const on = getComputedStyle(scroller).overflowX !== 'visible' && scroller.scrollWidth > scroller.clientWidth + 4;
    ui.hidden = !on;
    if (on) { scroller.tabIndex = 0; scroller.setAttribute('role', 'region'); scroller.setAttribute('aria-label', `${name}: swipe, or use the arrow keys`); }
    else { scroller.removeAttribute('tabindex'); scroller.removeAttribute('role'); scroller.removeAttribute('aria-label'); }
    sync();
  };
  addEventListener('resize', fit);
  document.fonts?.ready.then(fit);
  fit();
}

/* ---------- footer: cycling mockup card + video parallax (as on the live site) ---------- */
function initFooter() {
  const card = $('[data-foot-card]');
  if (card && !reduced) {
    const imgs = $$('img', card);
    let k = 0;
    setInterval(() => { if (document.hidden) return; imgs[k].classList.remove('is-on'); k = (k + 1) % imgs.length; imgs[k].classList.add('is-on'); }, 2800);
  }
  const band = $('[data-foot-band]');
  if (!band) return;
  const foot = band.closest('.foot');
  const v = $('video', band);
  // The band is position:fixed in curtain mode, so observe the footer (the clipped container), not the band.
  new IntersectionObserver(([en]) => (en.isIntersecting ? playVideo(v) : pauseVideo(v)), { threshold: 0.1 }).observe(foot || band);
  if (reduced || !foot || !CSS.supports('clip-path', 'inset(0)')) return;
  // Curtain reveal: the footer content (opaque) scrolls up over the pinned video band; --rv is how much of the band is uncovered.
  foot.classList.add('is-curtain');
  const content = $('.foot__in', foot);
  const move = () => {
    const r = foot.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    const rv = Math.min(1, Math.max(0, (innerHeight - content.getBoundingClientRect().bottom) / band.offsetHeight));
    band.style.setProperty('--rv', (1 - Math.pow(1 - rv, 3)).toFixed(3));
  };
  addEventListener('scroll', () => requestAnimationFrame(move), { passive: true });
  addEventListener('resize', move);
  move();
}

/* ---------- footer wordmark: fit to the full width ---------- */
function fitWord() {
  const el = $('[data-word]');
  if (!el) return;
  const fit = () => {
    el.style.fontSize = '100px';
    const avail = el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft) * 2;
    let w = 0; $$('span', el).forEach((s) => (w += s.getBoundingClientRect().width));
    el.style.fontSize = `${Math.floor((avail / w) * 100 * 0.995)}px`;
  };
  document.fonts?.ready.then(fit);
  fit();
  let w0 = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== w0) { w0 = innerWidth; fit(); } });
}

/* ---------- boot ---------- */
initScroll();
initClock();
initCursor();
initTheWork();
initTrust();
initWorkIndex();
initAutoplay();
initCopy();
/* ---------- Packages: one-off / monthly toggle ---------- */
function initBilling() {
  $$('[data-gx]').forEach((box) => {
  const opts = $$('[data-billing-opt]', box);
  const set = (mode) => {
    box.dataset.billing = mode;
    opts.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.billingOpt === mode)));
    $$('[data-plan]', box).forEach((a) => { a.href = `/contact?package=${a.dataset.plan}&billing=${mode}`; });
  };
  opts.forEach((b) => b.addEventListener('click', () => set(b.dataset.billingOpt)));
  });
}
initBilling();
initForm();
initFaq();
initNotes();
initReviews();
{
  const jg = $('.jn__grid');
  if (jg) makeSlider(jg, { label: 'note' });
  const rvv = $('[data-rv-viewport]');
  if (rvv) makeSlider($('[data-rv-track]', rvv), { label: 'review', after: rvv, scroller: rvv });
}
initFooter();
fitWord();
initHero3D();
runLoader().then(initReveals);

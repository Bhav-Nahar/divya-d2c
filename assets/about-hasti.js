/*
 * About HASTI. Vanilla, no libraries.
 *  - Entrance, hero rise, progress line, cursor dot, quiet bottom bar.
 *  - The founder's story is pinned: one paragraph at a time, while the light moves and the one stone
 *    turns and changes gem ("colours change under different lights").
 *  - Belief plates slide sideways while pinned (from 750px).
 *  - The stone only ever sits in an empty slot, never over the words.
 * Without JavaScript, or with reduced motion, the page is a complete, still layout.
 */

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const GEMS = ['ruby', 'sapphire', 'emerald', 'amethyst'];

/* Light for each paragraph of the story: position (%), colour (rgb triplet). Warm, then cool. */
const LIGHTS = [
  { x: 62, y: 30, c: [255, 236, 210] },
  { x: 84, y: 58, c: [214, 228, 255] },
  { x: 70, y: 74, c: [255, 246, 236] },
  { x: 72, y: 46, c: [245, 240, 230] },
];

/* Stone poses. at: section; f: how far through it (0..1). Position from an empty slot. */
const POSES = [
  { at: '.ha-hero', f: 0.85, pos: '[data-slot]', w: 26, rz: -18, ry: -40, rx: 8, o: 0, b: 0.6 },
  { at: '[data-st]', f: 0.04, pos: '[data-slot]', w: 26, rz: -10, ry: -28, rx: 6, o: 1, b: 0.85 },
  { at: '[data-st]', f: 0.34, pos: '[data-slot]', w: 27, rz: 6, ry: 20, rx: -4, o: 1, b: 1.05 },
  { at: '[data-st]', f: 0.62, pos: '[data-slot]', w: 27, rz: -5, ry: -16, rx: 4, o: 1, b: 0.95 },
  { at: '[data-st]', f: 0.9, pos: '[data-slot]', w: 26, rz: 9, ry: 26, rx: -5, o: 1, b: 1 },
  { at: '[data-st]', f: 0.99, pos: '[data-slot]', w: 24, rz: 14, ry: 36, rx: -6, o: 0, b: 1 },
];
const MOBILE_W = { 26: 56, 27: 58, 24: 52 };

/* progress (0..1) of a tall section whose sticky child is `pin` */
function pinProgress(section, pin) {
  const top = parseFloat(getComputedStyle(pin).top) || 0;
  const r = section.getBoundingClientRect();
  return clamp((top - r.top) / Math.max(1, r.height - pin.offsetHeight));
}

function initEntrance(root) {
  const pre = root.querySelector('[data-pre]');
  let seen = false;
  try {
    seen = sessionStorage.getItem('hastiAboutEntered') === '1';
  } catch (e) {
    /* storage blocked: show it again */
  }
  if (!pre || seen) {
    pre?.classList.add('is-gone');
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      pre.classList.add('is-gone');
      try {
        sessionStorage.setItem('hastiAboutEntered', '1');
      } catch (e) {
        /* ignore */
      }
      setTimeout(resolve, 350);
    };
    pre.addEventListener('click', close);
    setTimeout(close, 2300);
  });
}

const GEM_NAMES = {
  ruby: 'Ruby',
  sapphire: 'Sapphire',
  emerald: 'Emerald',
  amethyst: 'Amethyst',
  all: 'Under Different Lights',
};

function initStory(root) {
  const section = root.querySelector('[data-st]');
  const pin = root.querySelector('[data-st-pin]');
  const paras = [...root.querySelectorAll('[data-p]')];
  const n = root.querySelector('[data-st-n]');
  const gemLabel = root.querySelector('[data-gem-label]');
  if (!section || !pin || !paras.length) return () => {};

  pin.addEventListener(
    'pointermove',
    (e) => {
      const r = pin.getBoundingClientRect();
      pin.style.setProperty('--shx', `${(((e.clientX - r.left) / Math.max(1, r.width)) * 100).toFixed(1)}%`);
      pin.style.setProperty('--shy', `${(((e.clientY - r.top) / Math.max(1, r.height)) * 100).toFixed(1)}%`);
    },
    { passive: true }
  );

  let on = 0;
  return () => {
    const p = pinProgress(section, pin);
    const idx = Math.min(paras.length - 1, Math.floor(p * paras.length * 0.999));
    if (idx !== on) {
      on = idx;
      paras.forEach((el, i) => el.classList.toggle('is-on', i === idx));
      if (n) n.textContent = String(idx + 1).padStart(2, '0');
    }
    const gem = paras[idx].dataset.gem || 'ruby';
    section.dataset.gem = gem;
    if (gemLabel) gemLabel.textContent = GEM_NAMES[gem] || gem;
    section.style.setProperty('--sp', ((idx + 1) / paras.length).toFixed(3));

    /* the light glides between paragraph positions */
    const c = clamp(p * LIGHTS.length - 0.5, 0, LIGHTS.length - 1);
    const a = LIGHTS[Math.floor(c)];
    const b = LIGHTS[Math.min(LIGHTS.length - 1, Math.floor(c) + 1)];
    const t = ease(c - Math.floor(c));
    pin.style.setProperty('--lx', `${lerp(a.x, b.x, t).toFixed(1)}%`);
    pin.style.setProperty('--ly', `${lerp(a.y, b.y, t).toFixed(1)}%`);
    pin.style.setProperty('--lc', a.c.map((v, k) => Math.round(lerp(v, b.c[k], t))).join(' '));
  };
}

function initBeliefs(root) {
  const section = root.querySelector('[data-bl]');
  if (!section) return () => {};
  const mqWrap = section.querySelector('[data-bl-mq-wrap]');
  const mq = section.querySelector('[data-bl-mq]');
  const lineR = section.querySelector('[data-mq-r]');
  const lineL = section.querySelector('[data-mq-l]');
  const items = [...section.querySelectorAll('[data-bl-item]')];
  const slides = [...section.querySelectorAll('[data-bl-slide]')];
  const list = section.querySelector('[data-bl-list]');
  const frameCount = section.querySelector('[data-bl-count]');
  const frameTitle = section.querySelector('[data-bl-title]');
  const frameProg = section.querySelector('[data-bl-prog]');

  let activeIdx = 0;
  let hovering = false;
  const totalStr = String(items.length).padStart(2, '0');

  const setActive = (idx) => {
    if (idx < 0 || idx >= items.length) return;
    activeIdx = idx;
    items.forEach((el, i) => el.classList.toggle('is-active', i === idx));
    slides.forEach((el, i) => el.classList.toggle('is-active', i === idx));
    if (frameCount) frameCount.textContent = `${String(idx + 1).padStart(2, '0')} / ${totalStr}`;
    if (frameTitle) frameTitle.textContent = items[idx].dataset.title || '';
    if (frameProg) frameProg.style.setProperty('--bl-prog', ((idx + 1) / Math.max(1, items.length)).toFixed(3));
  };

  if (list) {
    list.addEventListener('pointerover', (e) => {
      const item = e.target.closest?.('[data-bl-item]');
      if (!item) return;
      hovering = true;
      setActive(Number(item.dataset.idx) || 0);
    });
    list.addEventListener('focusin', (e) => {
      const item = e.target.closest?.('[data-bl-item]');
      if (!item) return;
      hovering = true;
      setActive(Number(item.dataset.idx) || 0);
    });
    list.addEventListener('click', (e) => {
      const item = e.target.closest?.('[data-bl-item]');
      if (!item) return;
      setActive(Number(item.dataset.idx) || 0);
    });
    list.addEventListener('pointerleave', () => {
      hovering = false;
    });
  }

  return () => {
    const H = window.innerHeight || 1;
    if (mqWrap && mq && lineR && lineL) {
      const r = mqWrap.getBoundingClientRect();
      /* -1 when entering bottom, 0 at viewport center, +1 when leaving top */
      const center = r.top + r.height / 2;
      const t = clamp((H / 2 - center) / (H * 0.85), -1, 1);
      const shift = t * -42;
      lineR.style.setProperty('--mqx-r', `${shift.toFixed(2)}%`);
      lineL.style.setProperty('--mqx-l', `${(-shift).toFixed(2)}%`);
      mq.style.setProperty('--mqy', `${(t * 28).toFixed(1)}px`);
    }

    let closestIdx = activeIdx;
    let closestDist = Infinity;
    items.forEach((item, i) => {
      const r = item.getBoundingClientRect();
      const enter = clamp((H * 0.94 - r.top) / (H * 0.34));
      const enterP = clamp((H * 0.9 - r.top) / (H * 0.42));
      item.style.setProperty('--enter', ease(enter).toFixed(3));
      item.style.setProperty('--enter-p', ease(enterP).toFixed(3));

      const dist = Math.abs(r.top + r.height / 2 - H * 0.45);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
    });

    if (!hovering && items.length) setActive(closestIdx);
  };
}

function initFurniture(root) {
  const line = root.querySelector('[data-line]');
  const bar = root.querySelector('[data-bar]');
  const label = root.querySelector('[data-bar-ch]');
  const hero = root.querySelector('.ha-hero');
  const drift = root.querySelector('[data-drift]');
  const drift2 = root.querySelector('[data-drift-2]');
  const chapters = [...root.querySelectorAll('[data-ch]')];
  let on = -1;
  return () => {
    const H = window.innerHeight;
    const r = root.getBoundingClientRect();
    line?.style.setProperty('--p', clamp(-r.top / Math.max(1, r.height - H)).toFixed(4));
    const past = r.bottom < H * 0.9;
    line?.classList.toggle('is-off', past);
    bar?.classList.toggle('is-off', past);

    if (hero && drift) {
      const h = hero.getBoundingClientRect();
      if (h.bottom > 0) drift.style.setProperty('--py', `${(-h.top * 0.18).toFixed(1)}px`);
    }
    if (drift2) {
      const w = drift2.parentElement.getBoundingClientRect();
      if (w.bottom > 0 && w.top < H) drift2.style.setProperty('--py2', `${((w.top + w.height / 2 - H / 2) * -0.08).toFixed(1)}px`);
    }

    let idx = 0;
    chapters.forEach((c, i) => {
      if (c.getBoundingClientRect().top <= H * 0.5) idx = i;
    });
    if (idx !== on && label) {
      on = idx;
      label.textContent = `${String(idx + 1).padStart(2, '0')} / ${String(chapters.length).padStart(2, '0')} — ${chapters[idx].dataset.ch || ''}`;
    }
    return chapters[idx]?.dataset.gem || 'none';
  };
}

function initDot(root) {
  const dot = root.querySelector('[data-dot]');
  if (!dot || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let tx = 0;
  let ty = 0;
  let x = 0;
  let y = 0;
  window.addEventListener(
    'pointermove',
    (e) => {
      tx = e.clientX;
      ty = e.clientY;
      dot.classList.add('is-on');
      dot.classList.toggle('is-big', !!e.target.closest?.('a, button'));
    },
    { passive: true }
  );
  document.addEventListener('pointerleave', () => dot.classList.remove('is-on'));
  const tick = () => {
    x = lerp(x, tx, 0.22);
    y = lerp(y, ty, 0.22);
    dot.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    requestAnimationFrame(tick);
  };
  tick();
}

function initStone(root) {
  const stone = root.querySelector('[data-stone]');
  if (!stone) return () => {};
  const mobile = window.matchMedia('(max-width: 749px)');
  const list = POSES.map((a) => ({ ...a, atEl: root.querySelector(a.at), posEl: root.querySelector(a.pos) })).filter(
    (a) => a.atEl && a.posEl
  );
  const variants = [...stone.querySelectorAll('[data-v]')];
  let shown = 'ruby';
  let spin = false;
  const show = (gem) => {
    if (gem === shown || !variants.length) return;
    shown = gem;
    variants.forEach((v) => v.classList.toggle('is-on', v.dataset.v === gem));
  };

  const KEYS = ['px', 'py', 'w', 'rz', 'ry', 'rx', 'o', 'b'];
  const pose = {};
  const target = {};
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };

  const centre = (el) => {
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };

  const measure = (gem) => {
    if (gem === 'all') spin = true;
    else {
      spin = false;
      if (GEMS.includes(gem)) show(gem);
    }
    if (!list.length) return;
    const mid = window.innerHeight / 2;
    const sched = list.map((a) => {
      const r = a.atEl.getBoundingClientRect();
      return r.top + a.f * r.height - mid;
    });
    let i = 0;
    while (i < list.length - 1 && sched[i + 1] <= 0) i++;
    const A = list[i];
    const B = list[Math.min(i + 1, list.length - 1)];
    const t = sched[0] > 0 || A === B ? 0 : ease(clamp(-sched[i] / (sched[i + 1] - sched[i])));
    const [ax, ay] = centre(A.posEl);
    const [bx, by] = centre(B.posEl);
    target.px = lerp(ax, bx, t);
    target.py = lerp(ay, by, t);
    const wOf = (a) => (mobile.matches ? MOBILE_W[a.w] || a.w * 2 : a.w);
    target.w = lerp(wOf(A), wOf(B), t);
    for (const k of ['rz', 'ry', 'rx', 'o', 'b']) target[k] = lerp(A[k], B[k], t);
    if (sched[0] > 0) target.o = 0;
  };

  window.addEventListener(
    'pointermove',
    (e) => {
      mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
    },
    { passive: true }
  );

  let first = true;
  const render = (time) => {
    for (const k of KEYS) {
      const goal = target[k] ?? 0;
      pose[k] = first || pose[k] == null ? goal : lerp(pose[k], goal, k === 'px' || k === 'py' ? 0.22 : 0.1);
    }
    first = false;
    if (spin) show(GEMS[Math.floor(time / 1500) % GEMS.length]);
    mouse.x = lerp(mouse.x, mouse.tx, 0.05);
    mouse.y = lerp(mouse.y, mouse.ty, 0.05);
    const bob = Math.sin(time / 1800);
    const vw = window.innerWidth / 100;
    const st = stone.style;
    st.opacity = clamp(pose.o).toFixed(3);
    st.setProperty('--sx', `${(pose.px + mouse.x * 8).toFixed(1)}px`);
    st.setProperty('--sy', `${(pose.py + mouse.y * 6 + bob * 5).toFixed(1)}px`);
    st.setProperty('--sw', `${(pose.w * vw).toFixed(1)}px`);
    st.setProperty('--srz', `${pose.rz.toFixed(2)}deg`);
    st.setProperty('--sry', `${(pose.ry + mouse.x * 6 + bob * 2).toFixed(2)}deg`);
    st.setProperty('--srx', `${(pose.rx - mouse.y * 4).toFixed(2)}deg`);
    st.setProperty('--sb', pose.b.toFixed(3));
    requestAnimationFrame(render);
  };

  measure('ruby');
  requestAnimationFrame(render);
  return measure;
}

function initReveals(root) {
  const items = [...root.querySelectorAll('.ha-in')];
  if (!('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('is-in'));
    return;
  }
  root.classList.add('is-ready');
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('is-in');
        io.unobserve(e.target);
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.1 }
  );
  items.forEach((el) => io.observe(el));
  setTimeout(() => items.forEach((el) => el.classList.add('is-in')), 6000);
}

function init(root) {
  if (root.dataset.haReady) return;
  root.dataset.haReady = '1';
  if (reduceMotion) return;

  root.classList.add('is-js');
  initEntrance(root).then(() => root.classList.add('is-open'));
  initReveals(root);

  /* The theme's sticky header slides part of itself away; follow what is actually visible. */
  const header = document.querySelector('#header-component') || document.querySelector('header');
  const syncHeader = () => {
    if (header) root.style.setProperty('--ha-top', `${Math.max(0, Math.round(header.getBoundingClientRect().bottom))}px`);
  };

  const story = initStory(root);
  const beliefs = initBeliefs(root);
  const furniture = initFurniture(root);
  const stone = initStone(root);
  initDot(root);

  let queued = false;
  const onScroll = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      syncHeader();
      story();
      beliefs();
      stone(furniture());
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  /* From 990px the theme scrolls inside .page-wrapper rather than the window. */
  document.querySelector('.page-wrapper')?.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  onScroll();
}

const boot = () => document.querySelectorAll('[data-ha]').forEach(init);
boot();
document.addEventListener('shopify:section:load', (e) => {
  const root = e.target.querySelector('[data-ha]');
  if (root) init(root);
});

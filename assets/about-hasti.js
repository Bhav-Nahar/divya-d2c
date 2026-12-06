/*
 * About HASTI: scroll story.
 * GSAP + ScrollTrigger drive the chapters; three.js renders the gemstone.
 * Libraries load from jsDelivr only on this page. If anything fails to load,
 * the page stays a fully readable static layout.
 */

const GSAP = 'https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/gsap.min.js';
const SCROLL_TRIGGER = 'https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/ScrollTrigger.min.js';
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

/* Sapphire, ruby, emerald: the gem colour, the deep page colour, the lit word colour. */
const PALETTE = [
  { gem: [0.16, 0.33, 0.86], deep: [11, 21, 49], lit: '#9db8ff' },
  { gem: [0.78, 0.07, 0.2], deep: [38, 9, 17], lit: '#ff8fa3' },
  { gem: [0.05, 0.6, 0.38], deep: [6, 30, 22], lit: '#7fe3b5' },
];
const GEM_WORDS = [/sapphires?/i, /rubies|ruby/i, /emeralds?/i];

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const loadScript = (src) =>
  new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded) return resolve();
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', reject);
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => {
      s.dataset.loaded = '1';
      resolve();
    };
    s.onerror = reject;
    document.head.append(s);
  });

const lerp = (a, b, t) => a + (b - a) * t;
const mixPalette = (v, key) => {
  const i = Math.max(0, Math.min(PALETTE.length - 1.0001, v));
  const a = PALETTE[Math.floor(i)][key];
  const b = PALETTE[Math.floor(i) + 1][key];
  const t = i - Math.floor(i);
  return a.map((x, k) => lerp(x, b[k], t));
};

/* ---------- text splitting ---------- */

function textNodes(el) {
  const out = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) out.push(walk.currentNode);
  return out;
}

/** Wrap each word in spans. masked: word rises out of a clipping mask. */
function splitWords(el, masked = false) {
  if (el.dataset.split) return [...el.querySelectorAll(masked ? '.ah-m > span' : '.ah-w')];
  el.dataset.split = '1';
  const words = [];
  for (const node of textNodes(el)) {
    const parts = node.textContent.split(/(\s+)/);
    const frag = document.createDocumentFragment();
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        frag.append(part);
        continue;
      }
      const inner = document.createElement('span');
      inner.textContent = part;
      if (masked) {
        const m = document.createElement('span');
        m.className = 'ah-m';
        m.append(inner);
        frag.append(m);
      } else {
        inner.className = 'ah-w';
        frag.append(inner);
      }
      words.push(inner);
    }
    node.replaceWith(frag);
  }
  return words;
}

/** Split into characters, kept inside word groups so lines never break mid-word. */
function splitChars(el) {
  if (el.dataset.split) return [...el.querySelectorAll('.ah-c')];
  el.dataset.split = '1';
  const chars = [];
  for (const node of textNodes(el)) {
    const frag = document.createDocumentFragment();
    for (const part of node.textContent.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        frag.append(part);
        continue;
      }
      const word = document.createElement('span');
      word.className = 'ah-m';
      for (const ch of part) {
        const c = document.createElement('span');
        c.className = 'ah-c';
        c.textContent = ch;
        word.append(c);
        chars.push(c);
      }
      frag.append(word);
    }
    node.replaceWith(frag);
  }
  return chars;
}

/** Wrap sapphire/ruby/emerald in spans so they can light up. */
function markGemWords(el) {
  const found = [];
  for (const node of textNodes(el)) {
    let rest = node;
    for (let g = 0; g < GEM_WORDS.length; g++) {
      if (found[g]) continue;
      const m = rest.textContent.match(GEM_WORDS[g]);
      if (!m) continue;
      const before = rest.splitText(m.index);
      const after = before.splitText(m[0].length);
      const span = document.createElement('span');
      span.className = 'ah-gemword';
      span.dataset.gem = g;
      span.textContent = before.textContent;
      before.replaceWith(span);
      found[g] = span;
      rest = after;
    }
  }
  return found;
}

function highlightClosing(el) {
  const phrase = el.dataset.highlight;
  if (!phrase || el.querySelector('.ah-hl')) return el.querySelector('.ah-hl path');
  for (const node of textNodes(el)) {
    const i = node.textContent.indexOf(phrase);
    if (i < 0) continue;
    const mid = node.splitText(i);
    mid.splitText(phrase.length);
    const span = document.createElement('span');
    span.className = 'ah-hl';
    span.textContent = mid.textContent;
    span.insertAdjacentHTML(
      'beforeend',
      '<svg viewBox="0 0 200 20" preserveAspectRatio="none" aria-hidden="true"><path d="M2 14 C40 6, 90 4, 120 9 S175 16, 198 7" /></svg>'
    );
    mid.replaceWith(span);
    return span.querySelector('path');
  }
  return null;
}

/* ---------- 3D gem ---------- */

async function createGem(canvas, state) {
  let THREE;
  try {
    THREE = await import(THREE_URL);
  } catch {
    return null;
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0, 8);

  /* A small light studio, baked into an environment map: gives the facets their flashes. */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const studio = new THREE.Scene();
  studio.add(new THREE.Mesh(new THREE.BoxGeometry(12, 12, 12), new THREE.MeshBasicMaterial({ color: 0x0a0a0a, side: THREE.BackSide })));
  const panels = [
    [0, 5.5, 0, 8, 3, 7],
    [-5.5, 1, 1, 1.2, 6, 4],
    [5.5, -0.5, 1.5, 1.5, 5, 5],
    [1.5, 1.5, 5.5, 2.5, 1.2, 3],
    [-2, -5.5, 2, 4, 1, 1.5],
  ];
  for (const [x, y, z, w, h, k] of panels) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide }));
    p.position.set(x, y, z);
    p.lookAt(0, 0, 0);
    studio.add(p);
  }
  scene.environment = pmrem.fromScene(studio, 0.02).texture;

  /* Brilliant-cut profile turned on a lathe; flat shading turns each segment into a facet. */
  const profile = [
    [0.001, -1.08],
    [0.52, -0.58],
    [1.0, -0.03],
    [1.0, 0.05],
    [0.8, 0.27],
    [0.56, 0.42],
    [0.001, 0.42],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const geometry = new THREE.LatheGeometry(profile, 16);

  const color = new THREE.Color();
  const inner = new THREE.MeshPhysicalMaterial({
    side: THREE.BackSide,
    roughness: 0.05,
    metalness: 0,
    flatShading: true,
    envMapIntensity: 1.6,
    emissiveIntensity: 0.35,
  });
  const outer = new THREE.MeshPhysicalMaterial({
    roughness: 0,
    metalness: 0.15,
    transparent: true,
    opacity: 0.58,
    flatShading: true,
    clearcoat: 1,
    clearcoatRoughness: 0,
    iridescence: 0.5,
    iridescenceIOR: 1.4,
    envMapIntensity: 3.2,
  });

  const gem = new THREE.Group();
  gem.add(new THREE.Mesh(geometry, inner));
  gem.add(new THREE.Mesh(geometry, outer));
  gem.add(
    new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry, 1),
      new THREE.LineBasicMaterial({ color: 0xe8d3a0, transparent: true, opacity: 0.32 })
    )
  );
  gem.rotation.x = 0.42;

  /* A fine gold orbit: the metal to the stone. */
  const gold = new THREE.MeshStandardMaterial({ color: 0xd8b26e, metalness: 1, roughness: 0.22, envMapIntensity: 1.4 });
  const orbit = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.012, 12, 160), gold);
  orbit.rotation.set(1.2, 0.2, 0);
  const orbit2 = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.006, 8, 160), gold);
  orbit2.rotation.set(1.0, -0.5, 0.3);

  /* Glints */
  const count = 70;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 1.6 + Math.random() * 1.6;
    const t = Math.random() * Math.PI * 2;
    const p = Math.acos(2 * Math.random() - 1);
    pos.set([r * Math.sin(p) * Math.cos(t), r * Math.cos(p) * 0.7, r * Math.sin(p) * Math.sin(t)], i * 3);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({ color: 0xfff1d0, size: 0.03, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending })
  );

  const rig = new THREE.Group();
  rig.add(gem, orbit, orbit2, dust);
  scene.add(rig);

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  window.addEventListener(
    'pointermove',
    (e) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
    },
    { passive: true }
  );

  const wrap = canvas.parentElement;
  let halfW = 1;
  const resize = () => {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    halfW = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z * camera.aspect;
  };
  new ResizeObserver(resize).observe(wrap);
  resize();

  let visible = true;
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(wrap.parentElement);

  const clock = new THREE.Clock();
  let lastDeep = '';
  const frame = () => {
    requestAnimationFrame(frame);
    if (!visible) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    pointer.x += (pointer.tx - pointer.x) * 0.05;
    pointer.y += (pointer.ty - pointer.y) * 0.05;

    const [r, g, b] = mixPalette(state.gem, 'gem');
    color.setRGB(r, g, b, THREE.SRGBColorSpace);
    inner.color.copy(color);
    inner.emissive.copy(color).multiplyScalar(0.55);
    outer.color.copy(color);

    const deep = `rgb(${mixPalette(state.gem, 'deep').map(Math.round).join(' ')})`;
    if (deep !== lastDeep) {
      state.stage.style.setProperty('--ah-bg', deep);
      lastDeep = deep;
    }

    if (!reduceMotion) {
      gem.rotation.y += dt * 0.35;
      orbit.rotation.z += dt * 0.12;
      orbit2.rotation.z -= dt * 0.08;
      dust.rotation.y += dt * 0.04;
      dust.material.opacity = 0.5 + Math.sin(t * 1.7) * 0.2;
    }
    rig.position.x = state.x * halfW + pointer.x * 0.15;
    rig.position.y = state.y + Math.sin(t * 0.8) * 0.06 - pointer.y * 0.1;
    rig.rotation.x = pointer.y * 0.2;
    rig.rotation.y = pointer.x * 0.35;
    rig.scale.setScalar(state.scale);
    canvas.style.opacity = state.opacity;

    renderer.render(scene, camera);
  };
  frame();
  return true;
}

/* ---------- story ---------- */

async function init(root) {
  if (root.dataset.ahReady) return;
  root.dataset.ahReady = '1';

  const stage = root.querySelector('[data-stage]');
  const isDesk = window.matchMedia('(min-width: 750px)').matches;
  const state = { gem: 0, x: isDesk ? 0.5 : 0, y: isDesk ? 0 : 0.85, scale: isDesk ? 1 : 0.72, opacity: 1, stage };

  const gemWords = [];
  root.querySelectorAll('[data-gem-words]').forEach((el) => gemWords.push(...markGemWords(el).filter(Boolean)));
  const names = [...root.querySelectorAll('[data-gem-names] span')];
  let activeGem = -1;
  const setGem = (v) => {
    const i = Math.round(v);
    if (i === activeGem) return;
    activeGem = i;
    names.forEach((n, k) => n.classList.toggle('is-active', k === i));
    gemWords.forEach((w) => {
      const lit = Number(w.dataset.gem) === i;
      w.classList.toggle('is-lit', lit);
      if (lit) w.style.setProperty('--ah-lit', PALETTE[i].lit);
    });
  };
  setGem(0);

  const canvas = root.querySelector('[data-gem]');
  createGem(canvas, state).then((ok) => {
    if (!ok) canvas.parentElement.classList.add('is-static');
  });

  if (reduceMotion) return;

  try {
    await loadScript(GSAP);
    await loadScript(SCROLL_TRIGGER);
  } catch {
    return;
  }
  const { gsap, ScrollTrigger } = window;
  gsap.registerPlugin(ScrollTrigger);

  /* From 990px the theme scrolls inside .page-wrapper, not the window. */
  const wrapper = document.querySelector('.page-wrapper');
  const usesWrapper = wrapper && getComputedStyle(wrapper).overflowY !== 'visible' && wrapper.scrollHeight > wrapper.clientHeight;
  if (usesWrapper) {
    wrapper.style.scrollBehavior = 'auto';
    ScrollTrigger.defaults({ scroller: wrapper, pinType: 'transform' });
  }

  const ctx = gsap.context(() => {
    const mm = gsap.matchMedia();

    /* Hero: words rise in on load. */
    const heroWords = splitWords(root.querySelector('.ah-hero [data-split-rise]'), true);
    gsap
      .timeline({ delay: 0.15 })
      .from('[data-hero-eyebrow]', { opacity: 0, y: 14, duration: 0.8, ease: 'power2.out' })
      .from(heroWords, { yPercent: 110, rotate: 4, duration: 1.2, ease: 'expo.out', stagger: 0.045 }, '-=0.5')
      .from('[data-hero-line]', { opacity: 0, y: 24, duration: 1, ease: 'power3.out' }, '-=0.6')
      .from('[data-scroll-cue]', { opacity: 0, duration: 0.8 }, '-=0.4');

    /* Hero → chapter one: the gem drifts across and grows; hero copy lifts away. */
    gsap
      .timeline({ scrollTrigger: { trigger: '[data-hero]', start: 'top top', end: 'bottom top', scrub: 1 } })
      .to(state, { x: isDesk ? -0.48 : 0, y: isDesk ? 0 : 0.95, scale: isDesk ? 1.02 : 0.8, ease: 'none' }, 0)
      .to('.ah-hero__copy', { y: -120, opacity: 0, ease: 'none' }, 0)
      .to('[data-scroll-cue]', { opacity: 0, ease: 'none', duration: 0.2 }, 0);

    /* Chapter one: heading rises, then the gem turns sapphire → ruby → emerald. */
    const ch1Title = splitWords(root.querySelector('.ah-ch1 [data-split-rise]'), true);
    gsap.from(ch1Title, {
      yPercent: 110,
      duration: 1.1,
      ease: 'expo.out',
      stagger: 0.05,
      scrollTrigger: { trigger: '[data-ch1]', start: 'top 40%' },
    });

    gsap
      .timeline({
        scrollTrigger: {
          trigger: '[data-ch1]',
          start: 'top top',
          end: 'bottom bottom',
          scrub: 1,
          onUpdate: () => setGem(state.gem),
        },
      })
      .to(state, { gem: 0, duration: 0.6 })
      .to(state, { gem: 1, duration: 0.6, ease: 'power1.inOut' })
      .to(state, { gem: 1, duration: 0.5 })
      .to(state, { gem: 2, duration: 0.6, ease: 'power1.inOut' })
      .to(state, { gem: 2, duration: 0.6 })
      .to(state, { scale: isDesk ? 0.9 : 0.6, opacity: 0.2, duration: 0.4 });

    /* Paragraphs fill in word by word as you read. */
    root.querySelectorAll('[data-scrub-words]').forEach((el) => {
      const words = splitWords(el);
      gsap.fromTo(
        words,
        { opacity: 0.14 },
        {
          opacity: 1,
          ease: 'none',
          stagger: 0.1,
          scrollTrigger: {
            trigger: el.closest('[data-ch1]') ? '[data-ch1]' : el,
            start: el.closest('[data-ch1]') ? 'top -10%' : 'top 80%',
            end: el.closest('[data-ch1]') ? '60% bottom' : 'bottom 45%',
            scrub: true,
          },
        }
      );
    });

    /* The distance: products float at different depths. */
    const cloud = root.querySelector('[data-cloud]');
    if (cloud) {
      cloud.querySelectorAll('[data-depth]').forEach((card) => {
        const d = parseFloat(card.dataset.depth);
        gsap.fromTo(
          card,
          { y: 260 * d, z: -300 + d * 220, rotateY: (Math.random() - 0.5) * 30, rotateX: 10 },
          {
            y: -260 * d,
            rotateY: (Math.random() - 0.5) * 30,
            rotateX: -10,
            ease: 'none',
            scrollTrigger: { trigger: '[data-distance]', start: 'top bottom', end: 'bottom top', scrub: true },
          }
        );
      });
    }

    /* The question: held on screen while it is asked, then HASTI rises. */
    const quoteWords = splitWords(root.querySelector('[data-q-quote]'));
    const brandChars = splitChars(root.querySelector('[data-brand]'));
    gsap.set(quoteWords, { opacity: 0.08, filter: 'blur(6px)' });
    gsap
      .timeline({
        scrollTrigger: { trigger: '[data-question]', start: 'top top', end: '+=230%', pin: true, scrub: 1, anticipatePin: 1 },
      })
      .from('[data-q-lead]', { opacity: 0, y: 20, duration: 0.3 })
      .to(quoteWords, { opacity: 1, filter: 'blur(0px)', stagger: 0.06, duration: 0.3 })
      .from('[data-q-became]', { opacity: 0, y: 20, duration: 0.4 }, '+=0.2')
      .from(brandChars, { yPercent: 105, rotateX: -95, opacity: 0, stagger: 0.12, duration: 0.6, ease: 'power3.out' })
      .to({}, { duration: 0.5 });

    /* Big display headings: letters rise in. */
    root.querySelectorAll('[data-split-chars]').forEach((el) => {
      gsap.from(splitChars(el), {
        yPercent: 115,
        duration: 1,
        ease: 'expo.out',
        stagger: 0.02,
        scrollTrigger: { trigger: el, start: 'top 85%' },
      });
    });

    /* Gentle fade-ups */
    ScrollTrigger.batch(root.querySelectorAll('[data-fade]'), {
      start: 'top 88%',
      onEnter: (els) => gsap.from(els, { opacity: 0, y: 36, duration: 1.1, ease: 'power3.out', stagger: 0.12, overwrite: true }),
      once: true,
    });

    /* Detail cards: line drawings draw themselves. */
    const drawCard = (card, containerAnimation) => {
      const paths = card.querySelectorAll('.ah-card__art > *');
      paths.forEach((p) => {
        const len = (p.getTotalLength ? p.getTotalLength() : 400) + 2;
        gsap.set(p, { strokeDasharray: len, strokeDashoffset: len, opacity: 0 });
      });
      /* Cards already on screen draw as the row scrolls into view; the rest as they slide in. */
      const onScreen = !containerAnimation || card.getBoundingClientRect().left < window.innerWidth * 0.85;
      gsap.to(paths, {
        strokeDashoffset: 0,
        opacity: 1,
        duration: 1.6,
        ease: 'power2.inOut',
        stagger: 0.15,
        scrollTrigger: onScreen
          ? { trigger: card, start: 'top 75%' }
          : { trigger: card, containerAnimation, start: 'left 85%' },
      });
    };

    const wrap = root.querySelector('[data-track-wrap]');
    const track = root.querySelector('[data-track]');
    mm.add('(min-width: 750px)', () => {
      wrap.classList.add('is-pinned');
      const distance = () => Math.max(0, track.scrollWidth - wrap.clientWidth);
      const slide = gsap.to(track, {
        x: () => -distance(),
        ease: 'none',
        scrollTrigger: {
          trigger: wrap,
          start: 'top top',
          end: () => '+=' + distance(),
          pin: true,
          scrub: 1,
          invalidateOnRefresh: true,
        },
      });
      track.querySelectorAll('.ah-card').forEach((c) => drawCard(c, slide));
      return () => wrap.classList.remove('is-pinned');
    });
    mm.add('(max-width: 749px)', () => {
      track.querySelectorAll('.ah-card').forEach((c) => drawCard(c));
    });

    /* Craft image: opens like a curtain. */
    root.querySelectorAll('[data-clip]').forEach((fig) => {
      const img = fig.querySelector('img');
      gsap
        .timeline({ scrollTrigger: { trigger: fig, start: 'top 85%', end: 'center 45%', scrub: 1 } })
        .fromTo(fig, { clipPath: 'inset(18% 12% 18% 12%)' }, { clipPath: 'inset(0% 0% 0% 0%)', ease: 'none' }, 0)
        .fromTo(img, { scale: 1.3 }, { scale: 1, ease: 'none' }, 0);
    });

    root.querySelectorAll('[data-parallax] img').forEach((img) => {
      gsap.fromTo(
        img,
        { yPercent: -8, scale: 1.18 },
        { yPercent: 8, ease: 'none', scrollTrigger: { trigger: img.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } }
      );
    });

    /* Inseparable: the ring and the stone come together. */
    gsap
      .timeline({
        scrollTrigger: { trigger: '[data-insep]', start: 'top top', end: '+=160%', pin: true, scrub: 1, anticipatePin: 1 },
      })
      .from('[data-insep-l1]', { opacity: 0, y: 30, duration: 0.3 })
      .fromTo('[data-insep-ring]', { x: -170, rotate: -30 }, { x: 0, rotate: 0, duration: 1, ease: 'power2.inOut' }, '<')
      .fromTo('[data-insep-gem]', { x: 170, rotate: 40, scale: 1.25 }, { x: 0, rotate: 0, scale: 1, duration: 1, ease: 'power2.inOut' }, '<')
      .from('[data-insep-l2]', { opacity: 0, y: 30, duration: 0.4 })
      .to('[data-insep] svg', { scale: 1.06, duration: 0.3 }, '<');

    /* Point-of-view words flip up one by one. */
    gsap.from(root.querySelectorAll('[data-words] span'), {
      yPercent: 100,
      rotateX: -80,
      opacity: 0,
      stagger: 0.18,
      duration: 1.2,
      ease: 'expo.out',
      scrollTrigger: { trigger: '[data-words]', start: 'top 80%' },
    });

    /* Closing: the underline draws itself under "a little different". */
    const closing = root.querySelector('[data-closing]');
    const underline = closing && highlightClosing(closing);
    if (closing) {
      const words = splitWords(closing, true);
      const tl = gsap.timeline({ scrollTrigger: { trigger: closing, start: 'top 80%' } });
      tl.from(words, { yPercent: 110, duration: 1, ease: 'expo.out', stagger: 0.04 });
      if (underline) {
        const len = underline.getTotalLength();
        gsap.set(underline, { strokeDasharray: len, strokeDashoffset: len });
        tl.to(underline, { strokeDashoffset: 0, duration: 1, ease: 'power2.inOut' }, '-=0.3');
      }
    }
  }, root);

  root._ahCtx = ctx;
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
  window.addEventListener('load', () => ScrollTrigger.refresh(), { once: true });
}

const boot = () => document.querySelectorAll('[data-ah]').forEach(init);
boot();

document.addEventListener('shopify:section:load', (e) => {
  const root = e.target.querySelector('[data-ah]');
  if (root) init(root);
});
document.addEventListener('shopify:section:unload', (e) => {
  const root = e.target.querySelector('[data-ah]');
  root?._ahCtx?.revert();
});

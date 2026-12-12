// Homepage intro (first visit per session). Work images fly out of the depth towards the camera and past it,
// while the glass JP mark grows in and unwinds one full turn. The last image lands exactly on the hero's
// "New Work" card, which then takes over. Timings follow the goldfront.com intro:
//   images  z -12 → 9.6, 2.15 s each, power3.inOut, staggered 0.12 s; fade in over 40 % starting at 25 %;
//           mip blur 3.5 → 0 over the first 60 %.
//   mark    scale 0 → 1 and spin 2π → 0 over 3.35 s, expo.inOut.
//   card    fades in 0.5 s before the last image lands; nav and UI fade in over the final 0.8 s.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const FLIGHT = { startZ: -12, endZ: 9.6, dur: 2.15, blur: 3.5, pad: 0.25 };
const SLOTS = [
  { x: 4.6, y: 1.5, w: 3.5, h: 2.3, dz: -3.5, delay: 0 },
  { x: 6.9, y: 3.9, w: 1.4, h: 1.1, dz: -1.2, delay: 0.12 },
  { x: 5.4, y: -2.5, w: 4, h: 2.7, dz: -3, delay: 0.24 },
  { x: -5.4, y: 2.9, w: 3.1, h: 2.1, dz: -0.5, delay: 0.36 },
  { x: -1.4, y: 3.4, w: 1.7, h: 0.9, dz: -2.5, delay: 0.48 },
  { x: -2.9, y: -0.75, w: 4.7, h: 3.1, dz: 0, delay: 0.6 },
  { x: 4.8, y: 0.2, w: 1.7, h: 1.04, dz: -1.8, delay: 0.72 }, // lands on the hero card
];
const MARK_DUR = 3.35;
const LAND_AT = SLOTS[SLOTS.length - 1].delay + FLIGHT.dur; // 2.87 s
const END = Math.max(MARK_DUR, LAND_AT);
const UI_FADE = 0.8;
const TEXT_AT = END - UI_FADE - 0.5; // hero copy starts revealing here
const PRELOAD_TIMEOUT = 3000;

// Work flying past (the landing image is the hero card's own picture).
const FLYERS = [
  'img/tl-cover-800.webp',
  'img/grandzie-cover-800.webp',
  'img/btd-stream-800.webp',
  'img/obn-gameday-800.webp',
  'img/e404-banner-800.webp',
  'img/tuki-gameday-800.webp',
];

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = {
  p3io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  p1in: (t) => t * t,
  p1out: (t) => 1 - (1 - t) * (1 - t),
  expoIO: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2),
};
const lerp = (a, b, t) => a + (b - a) * t;
// progress of a tween that starts at `at` and lasts `dur`
const prog = (t, at, dur) => clamp01((t - at) / dur);

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
// Image fitted like object-fit: cover, blurred by sampling a smaller mip level, with a soft-edged rounded mask.
const FRAG = /* glsl */ `
  uniform sampler2D map;
  uniform vec2 imgSize;
  uniform vec2 planeSize;
  uniform float opacity;
  uniform float mipBias;
  uniform float radius;
  uniform float feather;
  varying vec2 vUv;

  vec2 coverUv(vec2 uv) {
    float planeRatio = planeSize.x / planeSize.y;
    float imgRatio = imgSize.x / imgSize.y;
    vec2 scale = planeRatio > imgRatio ? vec2(1.0, imgRatio / planeRatio) : vec2(planeRatio / imgRatio, 1.0);
    return (uv - 0.5) * scale + 0.5;
  }
  float boxDist(vec2 p, vec2 halfSize, float r) {
    vec2 q = abs(p) - halfSize + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }
  void main() {
    vec4 col = texture2D(map, coverUv(vUv), mipBias);
    float d = boxDist((vUv - 0.5) * planeSize, planeSize * 0.5, radius);
    float edge = 1.0 - smoothstep(-feather, 0.0, d);
    gl_FragColor = vec4(col.rgb, col.a * edge * opacity);
  }
`;

function loadTexture(loader, src) {
  return new Promise((resolve, reject) => {
    loader.load(src, (tex) => {
      tex.colorSpace = THREE.NoColorSpace; // shader writes the image's own sRGB values straight out
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.anisotropy = 4;
      resolve(tex);
    }, undefined, reject);
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Plays the intro. Resolves when the hero copy should start revealing (so the caller can run its reveals),
 * or straight away if anything is missing, in which case the page is simply shown.
 */
export async function play({ hero, loader, mark, lock = () => {} }) {
  const root = document.documentElement;
  const card = hero.querySelector('.hero__card');
  const cardMedia = card?.querySelector('.hero__cardimg');
  const cardImg = cardMedia?.querySelector('img');
  const ui = [document.querySelector('.nav'), hero.querySelector('.hero__down'), hero.querySelector('.hero__line')].filter(Boolean);

  root.classList.add('intro');
  lock(true);
  card?.removeAttribute('data-reveal'); // the intro hands this one over itself

  const canvas = document.createElement('canvas');
  canvas.className = 'intro__gl';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);

  let renderer = null;
  const finish = () => {
    lock(false);
    root.classList.remove('intro');
    canvas.remove();
    loader?.remove();
  };

  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) { finish(); return; }
  renderer.setClearColor(0xffffff, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  const ww = innerWidth, wh = innerHeight;
  renderer.setSize(ww, wh, false);

  const camera = new THREE.PerspectiveCamera(45, ww / wh, 0.1, 100);
  camera.position.z = 10;
  const scene = new THREE.Scene();

  // Load everything first; give up after a few seconds rather than keep a blank page waiting.
  const texLoader = new THREE.TextureLoader();
  const srcs = SLOTS.map((_, i) => (i === SLOTS.length - 1 ? (cardImg?.currentSrc || cardImg?.src || FLYERS[0]) : FLYERS[i % FLYERS.length]));
  const ready = Promise.all([Promise.all(srcs.map((s) => loadTexture(texLoader, s))), mark]);
  const result = await Promise.race([ready.catch(() => null), wait(PRELOAD_TIMEOUT).then(() => null)]);
  const textures = result?.[0];
  const handle = result?.[1];
  if (!textures || !handle?.intro) {
    renderer.dispose();
    if (card) card.setAttribute('data-reveal', '');
    finish();
    return;
  }

  // World size of the viewport at z = 0, for mapping DOM rectangles onto the scene.
  const visH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const visW = visH * camera.aspect;
  const pose = (r) => ({
    x: ((r.left + r.width / 2) / ww - 0.5) * visW,
    y: -((r.top + r.height / 2) / wh - 0.5) * visH,
    w: (r.width / ww) * visW,
    h: (r.height / wh) * visH,
  });
  const landRect = cardMedia?.getBoundingClientRect();
  const land = landRect && landRect.width > 0 ? pose(landRect) : null;

  // Narrow screens pull the scatter in; every image leaves just past the edge of the frame at its last z.
  const squeeze = Math.min(1, camera.aspect / 1.6);
  const halfHAtEnd = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (camera.position.z - FLIGHT.endZ);
  const exitX = (s) => Math.sign(s.x) * Math.max(Math.abs(s.x * squeeze), halfHAtEnd * camera.aspect + s.w / 2 + FLIGHT.pad);

  const geo = new THREE.PlaneGeometry(1, 1);
  const items = SLOTS.map((s, i) => {
    const tex = textures[i];
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false,
      uniforms: {
        map: { value: tex },
        imgSize: { value: new THREE.Vector2(tex.image.width || 1, tex.image.height || 1) },
        planeSize: { value: new THREE.Vector2(s.w, s.h) },
        opacity: { value: 0 },
        mipBias: { value: FLIGHT.blur },
        radius: { value: 0 },
        feather: { value: 0.004 },
      },
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.set(s.w, s.h, 1);
    mesh.position.set(s.x * squeeze, s.y, FLIGHT.startZ + s.dz);
    const lands = i === SLOTS.length - 1 && !!land;
    if (i === SLOTS.length - 1) mesh.renderOrder = 1;
    scene.add(mesh);
    return { s, mesh, mat, lands };
  });

  // Upload textures and compile before the clock starts, so the first frames don't stutter.
  try { await renderer.compileAsync(scene, camera); } catch (e) { renderer.compile(scene, camera); }
  textures.forEach((t) => renderer.initTexture(t));

  const markState = handle.intro;
  markState.scale = 0;
  markState.spin = Math.PI * 2;

  const fadeIn = (els, dur) => els.forEach((el) => {
    el.style.transition = `opacity ${dur}s cubic-bezier(0.5, 1, 0.89, 1)`;
    el.style.visibility = 'visible';
    el.style.opacity = '1';
  });

  return new Promise((resolveText) => {
    let start = 0, textDone = false, cardDone = false, uiDone = false, landed = false;
    const frame = () => {
      const now = performance.now();
      if (!start) { start = now; loader?.remove(); }
      const t = (now - start) / 1000;

      const m = ease.expoIO(prog(t, 0, MARK_DUR));
      markState.scale = m;
      markState.spin = Math.PI * 2 * (1 - m);

      if (!landed) for (const it of items) {
        const { s, mesh, mat, lands } = it;
        const f = prog(t, s.delay, FLIGHT.dur);
        if (lands) {
          const e = ease.p3io(f);
          mesh.position.set(lerp(s.x * squeeze, land.x, e), lerp(s.y, land.y, e), lerp(FLIGHT.startZ + s.dz, 0, e));
          const w = lerp(s.w, land.w, e), h = lerp(s.h, land.h, e);
          mesh.scale.set(w, h, 1);
          mat.uniforms.planeSize.value.set(w, h);
        } else {
          const e = ease.p3io(f);
          mesh.position.set(lerp(s.x * squeeze, exitX(s), e), s.y, lerp(FLIGHT.startZ + s.dz, FLIGHT.endZ, e));
        }
        mat.uniforms.opacity.value = ease.p1in(prog(t, s.delay + FLIGHT.dur * 0.25, FLIGHT.dur * 0.4));
        mat.uniforms.mipBias.value = FLIGHT.blur * (1 - ease.p1out(prog(t, s.delay, FLIGHT.dur * 0.6)));
      }
      if (!landed) renderer.render(scene, camera);

      if (!textDone && t >= TEXT_AT) { textDone = true; resolveText(); }
      if (!cardDone && t >= LAND_AT - 0.5) { cardDone = true; if (card) fadeIn([card], 0.5); }
      if (!uiDone && t >= END - UI_FADE) { uiDone = true; fadeIn(ui, UI_FADE); }
      if (!landed && t >= LAND_AT) {
        landed = true;
        // The real card now sits under the landed image: hand over and free the GPU.
        lock(false);
        requestAnimationFrame(() => {
          canvas.remove();
          geo.dispose();
          items.forEach((it) => it.mat.dispose());
          textures.forEach((tx) => tx.dispose());
          renderer.dispose();
        });
      }
      if (t < END) requestAnimationFrame(frame);
      else {
        markState.scale = 1; markState.spin = 0;
        root.classList.remove('intro');
        // Let the fades finish, then drop the inline styles so normal behaviour (nav hide/show) takes over.
        setTimeout(() => [card, ...ui].forEach((el) => el && el.style.removeProperty('transition')), 900);
        setTimeout(() => [card, ...ui].forEach((el) => { if (!el) return; el.style.removeProperty('opacity'); el.style.removeProperty('visibility'); }), 950);
      }
    };
    requestAnimationFrame(frame);
  });
}

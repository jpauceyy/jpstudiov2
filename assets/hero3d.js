// Free-floating JP glass mark for the hero, in the spirit of goldfront.com's monogram:
// it leans a little towards the cursor (or finger) on a spring, banks in the direction of travel and keeps turning.
// Geometry = the exact traced outlines from the "JP 3D logo" Blender work; single-colour electric-blue glass,
// reflections tinted electric/cyan (white light washes blue glass out to lavender).
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const HALVES = [
  [[188, 0], [488, 600], [0, 600], [118, 364], [157.13, 442.26], [114.26, 528], [373.74, 528], [148.87, 78.26]],
  [[512.6, 600], [212.6, 0], [700.6, 0], [582.6, 236], [543.47, 157.74], [586.33, 72], [326.86, 72], [551.73, 521.74]],
];
// Break long setup work into separate tasks so input and paint are never held for a whole second.
const yieldToMain = () => (globalThis.scheduler?.yield ? scheduler.yield() : new Promise((r) => setTimeout(r, 0)));

const W = 3.2;               // world width of the mark
const H = W * 600 / 700.6;
const K = W / 700.6;
const DEPTH = W * 0.14;      // ~14% of width, as in the Blender model

function markGeometry() {
  const shapes = HALVES.map((pts) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2((x - 350.3) * K, -(y - 300) * K))));
  const geo = new THREE.ExtrudeGeometry(shapes, { depth: DEPTH, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.04, bevelSegments: 8, curveSegments: 1 });
  geo.translate(0, 0, -DEPTH / 2);
  geo.computeVertexNormals();
  return geo;
}

function studioEnvironment(renderer) {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: 0x070b1c, side: THREE.BackSide })));
  const card = (w, h, color, power, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); env.add(m);
  };
  card(10, 3, 0xcdefff, 6, [0, 7, 2]);         // top softbox, ice
  card(2.2, 10, 0x4a86ff, 10, [-7.5, 0, 2.5]); // left strip, electric
  card(1.6, 9, 0x4fd6ff, 8, [7.5, 1, 1]);      // right strip, cyan
  card(9, 1.5, 0x1838b8, 3, [0, -6.5, -3]);    // floor bounce, royal
  card(6, 4, 0xe8f6ff, 2.2, [1, 1, 8]);        // front fill, near-white ice
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.035).texture;
  pmrem.dispose();
  return tex;
}

function glassMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: 0xa9c4ff, metalness: 0, roughness: 0.02, side: THREE.DoubleSide,
    transmission: 1, thickness: 1.0, ior: 1.52,
    attenuationColor: new THREE.Color(0x1f5bff), attenuationDistance: 0.95,
    emissive: new THREE.Color(0x1238c8), emissiveIntensity: 0.08,
    specularIntensity: 1, specularColor: new THREE.Color(0xcdefff),
    clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.6,
  });
}

export async function mount(hero, { reduced = false } = {}) {
  const canvas = hero.querySelector('[data-gl]');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0xffffff, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  await yieldToMain();
  scene.environment = studioEnvironment(renderer);
  await yieldToMain();

  const mark = new THREE.Mesh(markGeometry(), glassMaterial());
  const spin = new THREE.Group();   // continuous turn
  const bank = new THREE.Group();   // tilt from motion
  spin.add(mark); bank.add(spin); scene.add(bank);
  const key = new THREE.DirectionalLight(0xcdefff, 2.2); key.position.set(-3, 4, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0x4fd6ff, 2.6); rim.position.set(4, -1, -3); scene.add(rim);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0, 16);
  let visW = 1, visH = 1, scale = 1, small = false;
  const rest = { x: 0, y: 0 };
  const intro = { scale: 1, spin: 0 }; // driven by intro.js on first visit
  const fit = () => {
    const w = hero.clientWidth, h = hero.clientHeight;
    if (!w || !h) return;
    small = w < 900;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    visH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    visW = visH * camera.aspect;
    // Mark height ≈ 28% of the viewport on desktop (like the Gold Front monogram), larger share on phones.
    scale = (visH * (small ? 0.2 : 0.28)) / H;
    if (scale * W > visW * 0.62) scale = (visW * 0.62) / W;
    bank.scale.setScalar(scale);
    rest.x = small ? 0 : -visW * 0.02;
    rest.y = visH * (0.5 - (small ? 0.59 : 0.45));
    if (!started) { pos.x = rest.x; pos.y = rest.y; }
    draw(0);
  };

  // Spring-follow state (world units)
  const pos = { x: 0, y: 0 }, vel = { x: 0, y: 0 }, target = { x: 0, y: 0 };
  let started = false, pointerIn = false, lastMove = 0;
  const toWorld = (cx, cy) => {
    const r = hero.getBoundingClientRect();
    const nx = (cx - r.left) / r.width - 0.5, ny = (cy - r.top) / r.height - 0.5;
    const half = (scale * Math.max(W, H)) / 2;
    return {
      x: THREE.MathUtils.clamp(nx * visW, -visW / 2 + half, visW / 2 - half),
      y: THREE.MathUtils.clamp(-ny * visH, -visH / 2 + half, visH / 2 - half),
    };
  };
  // The cursor only nudges the mark a little from its resting spot and tilts it towards the pointer.
  const NUDGE = 0.08;
  const tilt = { x: 0, y: 0 };
  const follow = (cx, cy) => {
    const p = toWorld(cx, cy);
    target.x = rest.x + (p.x - rest.x) * NUDGE; target.y = rest.y + (p.y - rest.y) * NUDGE;
    const r = hero.getBoundingClientRect();
    tilt.x = THREE.MathUtils.clamp((cy - r.top) / r.height - 0.5, -0.5, 0.5); tilt.y = THREE.MathUtils.clamp((cx - r.left) / r.width - 0.5, -0.5, 0.5);
    pointerIn = true; lastMove = performance.now(); started = true; kick();
  };
  hero.addEventListener('pointermove', (e) => follow(e.clientX, e.clientY), { passive: true });
  hero.addEventListener('pointerleave', () => { pointerIn = false; kick(); });
  hero.addEventListener('touchmove', (e) => { const t = e.touches[0]; if (t) follow(t.clientX, t.clientY); }, { passive: true });
  hero.addEventListener('touchend', () => { pointerIn = false; kick(); }, { passive: true });

  let yaw = -0.5, last = performance.now(), raf = 0, firstFrame = true;
  function draw(dtMs) {
    const dt = Math.min(dtMs, 50) / 16.67; // frames at 60fps
    if (!reduced) {
      // Idle: drift back to rest after the pointer leaves or goes still for a while.
      const idle = !pointerIn || performance.now() - lastMove > 4500;
      const tx = idle ? rest.x : target.x, ty = idle ? rest.y : target.y;
      const k = 0.022, damp = 0.86;
      vel.x = (vel.x + (tx - pos.x) * k * dt) * Math.pow(damp, dt);
      vel.y = (vel.y + (ty - pos.y) * k * dt) * Math.pow(damp, dt);
      pos.x += vel.x * dt; pos.y += vel.y * dt;
      yaw += (0.0065 + Math.abs(vel.x) * 0.05) * dt;   // keeps turning, faster when thrown sideways
      const t = performance.now() / 1000;
      const tx2 = idle ? 0 : tilt.x * 0.22, tz2 = idle ? 0 : -tilt.y * 0.12;
      bank.rotation.z += ((-vel.x * 0.9 + tz2) - bank.rotation.z) * 0.08 * dt;
      bank.rotation.x += ((-vel.y * 0.9 + tx2 + Math.sin(t * 0.7) * 0.06) - bank.rotation.x) * 0.08 * dt;
      bank.position.set(pos.x, pos.y + Math.sin(t * 0.9) * visH * 0.004, 0);
    } else {
      bank.position.set(rest.x, rest.y, 0);
    }
    bank.scale.setScalar(scale * intro.scale);
    spin.rotation.y = (reduced ? -0.45 : yaw) + intro.spin;
    renderer.render(scene, camera);
    if (firstFrame) { firstFrame = false; requestAnimationFrame(() => hero.classList.add('has-gl')); }
  }

  // Only animate while the hero is actually on screen (it is pinned, so check the scroll position).
  const onStage = () => !document.hidden && scrollY < hero.offsetHeight * 1.02;
  const loop = (now) => { draw(now - last); last = now; raf = onStage() && !reduced ? requestAnimationFrame(loop) : 0; };
  function kick() { if (!raf && onStage() && !reduced) { last = performance.now(); raf = requestAnimationFrame(loop); } }
  addEventListener('scroll', kick, { passive: true });
  document.addEventListener('visibilitychange', kick);
  // Compile the glass shader off the main thread (KHR_parallel_shader_compile) before the first frame.
  await yieldToMain();
  try { await renderer.compileAsync(scene, camera); } catch (e) { /* first render compiles synchronously */ }
  new ResizeObserver(fit).observe(hero);
  fit();
  kick();
  return { intro, kick };
}

// Second appearance: one mark for the studio notes and about sections. A fixed, viewport-sized canvas is
// clipped to the wrapper, so the mark slips behind the cards. It rests by the notes heading, travels with
// the reader down the page and lands beside "Ten years in the game". It always keeps to that scroll path:
// the pointer only nudges and tilts it slightly.
export async function mountFloat(section, { reduced = false } = {}) {
  const canvas = section.querySelector('[data-gl2]');
  const anchors = [...section.querySelectorAll('[data-anchor]')];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0xffffff, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene();
  await yieldToMain();
  scene.environment = studioEnvironment(renderer);
  await yieldToMain();
  const spin = new THREE.Group(), bank = new THREE.Group();
  spin.add(new THREE.Mesh(markGeometry(), glassMaterial())); bank.add(spin); scene.add(bank);
  const key = new THREE.DirectionalLight(0xcdefff, 2.2); key.position.set(-3, 4, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0x4fd6ff, 2.6); rim.position.set(4, -1, -3); scene.add(rim);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0, 16);
  let visW = 1, visH = 1, small = false;
  const fit = () => {
    const w = innerWidth, h = innerHeight;
    small = w < 900;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    visH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    visW = visH * camera.aspect;
    bank.scale.setScalar((visH * (small ? 0.18 : 0.26)) / H);
  };
  const toWorld = (cx, cy) => ({ x: (cx / innerWidth - 0.5) * visW, y: -(cy / innerHeight - 0.5) * visH });

  // Each anchor's resting point in viewport pixels.
  const anchorPoint = (a) => {
    const r = a.getBoundingClientRect();
    const ax = parseFloat(a.dataset.x || '0.5'), ay = parseFloat(a.dataset.y || '0.5');
    if (!r.width || !r.height) return { x: innerWidth / 2, y: r.top };
    return { x: small ? r.left + r.width / 2 : innerWidth * ax, y: r.top + r.height * ay };
  };
  // Between two anchors, hold the mark at a steady height and slide it across, so it travels with the reader.
  const restPoint = () => {
    const pts = anchors.map(anchorPoint);
    const holdY = innerHeight * (small ? 0.42 : 0.45);
    if (pts.length === 1 || pts[0].y >= holdY) return pts[0];
    const last = pts[pts.length - 1];
    if (last.y <= holdY) return last;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (a.y <= holdY && b.y >= holdY) {
        const t = (holdY - a.y) / Math.max(1, b.y - a.y);
        const e = t * t * (3 - 2 * t);
        return { x: a.x + (b.x - a.x) * e, y: holdY };
      }
    }
    return last;
  };

  const pos = { x: 0, y: 0 }, vel = { x: 0, y: 0 };
  let pointer = null, lastMove = 0, lastScroll = scrollY, scrollSpin = 0;
  addEventListener('pointermove', (e) => {
    const r = section.getBoundingClientRect();
    const inside = e.clientY >= r.top && e.clientY <= r.bottom;
    pointer = inside && e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null;
    if (inside) { lastMove = performance.now(); kick(); }
  }, { passive: true });
  addEventListener('scroll', () => {
    scrollSpin += (scrollY - lastScroll) * 0.004; lastScroll = scrollY;
    // A scroll counts as moving on: let the mark go back to travelling with the page.
    if (pointer && performance.now() - lastMove > 600) pointer = null;
    kick();
  }, { passive: true });

  let yaw = 0.4, last = performance.now(), raf = 0, visible = false, first = true;
  try { await renderer.compileAsync(scene, camera); } catch (e) { /* first render compiles synchronously */ }
  fit();
  { const p = toWorld(...Object.values(restPoint())); pos.x = p.x; pos.y = p.y; }
  function draw(dtMs) {
    const dt = Math.min(dtMs, 50) / 16.67;
    const idle = !pointer || performance.now() - lastMove > 4500;
    const rp = restPoint();
    // Small, capped pull towards the cursor; the scroll path stays in charge.
    const cap = innerWidth * 0.025;
    const nx = idle ? 0 : THREE.MathUtils.clamp((pointer.x - rp.x) * 0.06, -cap, cap);
    const ny = idle ? 0 : THREE.MathUtils.clamp((pointer.y - rp.y) * 0.06, -cap, cap);
    const t = toWorld(rp.x + nx, rp.y + ny);
    if (reduced) { pos.x = t.x; pos.y = t.y; vel.x = vel.y = 0; }
    else {
      vel.x = (vel.x + (t.x - pos.x) * 0.03 * dt) * Math.pow(0.84, dt);
      vel.y = (vel.y + (t.y - pos.y) * 0.03 * dt) * Math.pow(0.84, dt);
      pos.x += vel.x * dt; pos.y += vel.y * dt;
      yaw += (0.0065 + Math.abs(vel.x) * 0.05) * dt + scrollSpin * 0.25;
      scrollSpin *= 0.75;
      const lean = idle ? 0 : THREE.MathUtils.clamp((pointer.y - rp.y) / innerHeight, -0.5, 0.5) * 0.25;
      bank.rotation.z += ((-vel.x * 0.6) - bank.rotation.z) * 0.1 * dt;
      bank.rotation.x += ((-vel.y * 0.4 + lean) - bank.rotation.x) * 0.1 * dt;
    }
    spin.rotation.y = reduced ? 0.5 : yaw;
    bank.position.set(pos.x, pos.y, 0);
    renderer.render(scene, camera);
    if (first) { first = false; requestAnimationFrame(() => section.classList.add('has-gl')); }
  }
  const loop = (now) => { draw(now - last); last = now; raf = visible && !document.hidden ? requestAnimationFrame(loop) : 0; };
  function kick() { if (!raf && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop); } }
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) { fit(); kick(); } }).observe(section);
  addEventListener('resize', fit);
  document.addEventListener('visibilitychange', kick);
}

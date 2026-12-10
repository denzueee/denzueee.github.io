// The hero scene: a tesseract (a 4D cube) turning slowly above a quiet field of dots.
// Black and white only, it follows the page's light or dark theme, it eases with the
// pointer and the scroll, and it stands still for people who prefer less motion.
// Build: esbuild src/scene.js --bundle --minify --format=esm --outfile=assets/scene.js
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Fog,
  Group,
  LineBasicMaterial,
  LineSegments,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Scene,
  WebGLRenderer,
} from 'three';

const canvas = document.getElementById('scene');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const darkScheme = matchMedia('(prefers-color-scheme: dark)');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (t) => t * t * (3 - 2 * t);

function start() {
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch {
    canvas.remove();
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));

  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, 0.1, 60);
  camera.position.set(0, 0.5, 8);
  camera.lookAt(0, -0.1, 0);

  // The tesseract: 16 corners at (±1, ±1, ±1, ±1), joined where they differ in one axis.
  const corners = [];
  for (let i = 0; i < 16; i++) {
    corners.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1, i & 8 ? 1 : -1]);
  }
  const edges = [];
  for (let i = 0; i < 16; i++) {
    for (let bit = 1; bit < 16; bit <<= 1) {
      if (!(i & bit)) edges.push([i, i | bit]);
    }
  }

  const cube = new Group();
  scene.add(cube);

  // The cube itself, plus two fainter echoes that lag behind it like a long exposure.
  const layers = [
    { lag: 0, strength: 1 },
    { lag: 0.18, strength: 0.28 },
    { lag: 0.36, strength: 0.12 },
  ].map(({ lag, strength }) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(edges.length * 6), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(edges.length * 6), 3));
    const material = new LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
    const lines = new LineSegments(geometry, material);
    cube.add(lines);
    return { lag, strength, geometry, material };
  });

  const cornerGeometry = new BufferGeometry();
  cornerGeometry.setAttribute('position', new BufferAttribute(new Float32Array(16 * 3), 3));
  const cornerMaterial = new PointsMaterial({ size: 3, sizeAttenuation: false, transparent: true, depthWrite: false });
  cube.add(new Points(cornerGeometry, cornerMaterial));

  // A field of dots under the cube, breathing like a quiet market before a release.
  const COLS = 110;
  const ROWS = 46;
  const field = new Float32Array(COLS * ROWS * 3);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const k = (r * COLS + c) * 3;
      field[k] = (c - (COLS - 1) / 2) * 0.2;
      field[k + 2] = (r - (ROWS - 1) / 2) * 0.2 - 2;
    }
  }
  const fieldGeometry = new BufferGeometry();
  fieldGeometry.setAttribute('position', new BufferAttribute(field, 3));
  const fieldMaterial = new PointsMaterial({ size: 0.022, transparent: true, depthWrite: false });
  const dots = new Points(fieldGeometry, fieldMaterial);
  dots.position.y = -1.9;
  scene.add(dots);

  const ink = new Color();
  const paper = new Color();
  const mix = new Color();
  function readTheme() {
    const style = getComputedStyle(document.documentElement);
    ink.set(style.getPropertyValue('--text').trim() || '#1b1f23');
    paper.set(style.getPropertyValue('--bg').trim() || '#fbfbfa');
    scene.fog = new Fog(paper, 6.5, 17);
    cornerMaterial.color.copy(ink);
    fieldMaterial.color.copy(ink);
  }

  // Turn a 4D point through two planes at once, then project it into 3D.
  const projected = corners.map(() => [0, 0, 0, 0]);
  function project(a, b) {
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    corners.forEach(([x, y, z, w], i) => {
      const x1 = x * ca - w * sa;
      const w1 = x * sa + w * ca;
      const y1 = y * cb - z * sb;
      const z1 = y * sb + z * cb;
      const y2 = y1 * Math.cos(a * 0.6) - w1 * Math.sin(a * 0.6);
      const w2 = y1 * Math.sin(a * 0.6) + w1 * Math.cos(a * 0.6);
      const k = 2.6 / (3 - w2);
      const p = projected[i];
      p[0] = x1 * k;
      p[1] = y2 * k;
      p[2] = z1 * k;
      p[3] = (w2 + 1) / 2;
    });
  }

  let width = 0;
  let height = 0;
  function resize() {
    width = innerWidth;
    height = innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  // Pointer and scroll, both eased so nothing jumps.
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', (event) => {
    pointer.tx = (event.clientX / width) * 2 - 1;
    pointer.ty = (event.clientY / height) * 2 - 1;
  }, { passive: true });
  let scroll = 0;
  let scrollTarget = 0;
  const readScroll = () => { scrollTarget = clamp(scrollY / (height * 0.9), 0, 1); };
  addEventListener('scroll', readScroll, { passive: true });

  // Where the cube sits: right of the text on wide screens, behind the name on narrow ones.
  function place(progress) {
    const wide = width >= 900;
    const halfHeight = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
    const halfWidth = halfHeight * camera.aspect;
    const p = ease(progress);
    const sx = wide ? 0.5 + 0.24 * p : 0.36 + 0.1 * p;
    const sy = wide ? 0.04 + 0.44 * p : 0.5 + 0.2 * p;
    cube.position.set(sx * halfWidth, sy * halfHeight, 0);
    cube.scale.setScalar((wide ? 0.5 : 0.3) * (1 - 0.4 * p));
    return wide ? 1 : 0.45;
  }

  let clock = 0;
  let last = performance.now();
  function frame(now) {
    const still = reduce.matches;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!still) clock += dt;
    scroll += (scrollTarget - scroll) * (still ? 1 : 0.08);
    pointer.x += (pointer.tx - pointer.x) * 0.05;
    pointer.y += (pointer.ty - pointer.y) * 0.05;

    const presence = place(scroll);
    const fade = 1 - 0.78 * ease(scroll);
    cube.rotation.y = 0.5 + pointer.x * 0.28;
    cube.rotation.x = -0.25 + pointer.y * 0.18;

    const turn = clock * 0.22 + scroll * Math.PI * 0.9;
    for (const layer of layers) {
      if (still && layer.lag) {
        layer.material.opacity = 0;
        continue;
      }
      project(turn - layer.lag, turn * 0.7 - layer.lag * 0.7 + 0.6);
      const position = layer.geometry.attributes.position.array;
      const colour = layer.geometry.attributes.color.array;
      edges.forEach(([from, to], e) => {
        for (const [slot, index] of [[0, from], [1, to]]) {
          const p = projected[index];
          const k = e * 6 + slot * 3;
          position[k] = p[0];
          position[k + 1] = p[1];
          position[k + 2] = p[2];
          // The far side of the fourth dimension fades into the page.
          mix.copy(paper).lerp(ink, 0.22 + 0.78 * p[3]);
          colour[k] = mix.r;
          colour[k + 1] = mix.g;
          colour[k + 2] = mix.b;
        }
      });
      layer.geometry.attributes.position.needsUpdate = true;
      layer.geometry.attributes.color.needsUpdate = true;
      layer.material.opacity = layer.strength * fade * presence;
      if (!layer.lag) {
        const corner = cornerGeometry.attributes.position.array;
        projected.forEach((p, i) => {
          corner[i * 3] = p[0];
          corner[i * 3 + 1] = p[1];
          corner[i * 3 + 2] = p[2];
        });
        cornerGeometry.attributes.position.needsUpdate = true;
      }
    }
    cornerMaterial.opacity = 0.85 * fade * presence;

    const positions = fieldGeometry.attributes.position.array;
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i];
      const z = positions[i + 2];
      positions[i + 1] = 0.13 * Math.sin(x * 0.75 + clock * 0.55) + 0.1 * Math.cos(z * 1.1 - clock * 0.4)
        + 0.05 * Math.sin((x + z) * 1.7 + clock * 0.9);
    }
    fieldGeometry.attributes.position.needsUpdate = true;
    fieldMaterial.opacity = 0.42 * (1 - ease(scroll)) * (width >= 900 ? 1 : 0.6);
    dots.rotation.y = pointer.x * 0.05;

    renderer.render(scene, camera);
    if (!still) requestAnimationFrame(frame);
  }

  const redraw = () => {
    if (reduce.matches) requestAnimationFrame(frame);
  };
  readTheme();
  resize();
  readScroll();
  scroll = scrollTarget;
  addEventListener('resize', () => { resize(); redraw(); });
  addEventListener('scroll', redraw, { passive: true });
  darkScheme.addEventListener('change', () => { readTheme(); redraw(); });
  reduce.addEventListener('change', () => { last = performance.now(); requestAnimationFrame(frame); });
  canvas.classList.add('on');
  requestAnimationFrame(frame);
}

start();

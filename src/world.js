// The 3D tour. The page's own HTML is read once and laid out in a three.js world: cards are real
// HTML placed in 3D with the CSS3D renderer (sharp, selectable, readable by screen readers), and a
// WebGL layer behind them draws the tesseract, the floor of dots, the ring and the timeline.
// Scrolling moves the camera from one stop to the next. A card opens its full story in a reader.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Fog,
  Line,
  LineBasicMaterial,
  LineSegments,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { CSS3DObject, CSS3DRenderer } from 'three/addons/renderers/CSS3DRenderer.js';
import { createTesseract } from './tesseract.js';

const TAU = Math.PI * 2;
const FOV = 40;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (t) => t * t * (3 - 2 * t);
const ramp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
const pad = (n) => String(n).padStart(2, '0');

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// What the page says, read from the plain document so both views always agree.
function readDocument(doc) {
  const sections = [];
  let current = null;
  for (const node of doc.children) {
    if (node.tagName === 'H2') {
      current = { title: node.textContent.trim(), note: '', cards: [], list: null };
      sections.push(current);
    } else if (current && node.matches('p.sub') && !current.note) current.note = node.textContent.trim();
    else if (current && node.matches('details.card')) current.cards.push(node);
    else if (current && node.matches('ul.plain')) current.list = node;
  }
  return sections;
}

function summaryOf(details) {
  const summary = details.querySelector('summary');
  const text = (selector) => summary.querySelector(selector)?.textContent.trim() ?? '';
  const tags = [...(details.querySelector('.detail > ul.tags')?.children ?? [])].map((li) => li.textContent.trim());
  return { year: text('.year'), title: text('.title'), sub: text('.sub'), tags };
}

export function startWorld({ onFail } = {}) {
  const root = document.documentElement;
  const doc = document.getElementById('doc');
  const stage = document.getElementById('world');
  const spacer = document.getElementById('spacer');
  const hud = document.querySelector('.hud');
  const hint = document.querySelector('.w-hint');
  const reader = document.getElementById('reader');
  const [projects, voc, experience, skills] = readDocument(doc);

  const renderer = new WebGLRenderer({ canvas: stage.querySelector('canvas'), antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const css = new CSS3DRenderer();
  css.domElement.className = 'w-css';
  stage.append(css.domElement);

  const scene = new Scene();
  const cssScene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 1, 40000);
  scene.add(camera);

  const items = [];
  function place(node, x, y, z, { ry = 0, scale = 1, kind = 'plain', step = 0 } = {}) {
    const object = new CSS3DObject(node);
    node.style.userSelect = '';
    object.position.set(x, y, z);
    object.rotation.y = ry;
    object.scale.setScalar(scale);
    cssScene.add(object);
    const item = { object, node, kind, step, opacity: -1 };
    items.push(item);
    return item;
  }

  // ---- The reader: a card's full story, moved in from the plain page and back again. ----
  const readerHead = reader.querySelector('.reader-head');
  const readerBody = reader.querySelector('.reader-body');
  let borrowed = null;
  function openReader(details) {
    const info = summaryOf(details);
    const detail = details.querySelector('.detail');
    readerHead.querySelector('.r-year').textContent = info.year;
    readerHead.querySelector('.r-year').hidden = !info.year;
    readerHead.querySelector('.r-title').textContent = info.title;
    readerHead.querySelector('.r-sub').textContent = info.sub;
    readerBody.replaceChildren(detail);
    borrowed = { details, detail };
    reader.showModal();
    reader.scrollTop = 0;
  }
  reader.addEventListener('close', () => {
    if (borrowed) borrowed.details.append(borrowed.detail);
    borrowed = null;
  });
  reader.addEventListener('click', (event) => { if (event.target === reader) reader.close(); });
  reader.querySelector('.reader-close').addEventListener('click', () => reader.close());

  // ---- Scroll stops. Every stop is one screen of scrolling; the camera eases between them. ----
  let W = innerWidth;
  let H = innerHeight;
  let D = 1000;
  let STEP = 800;
  const stops = [];
  const go = (step) => scrollTo({ top: step * STEP, behavior: 'smooth' });

  function card(details, index, total, kind, step) {
    const info = summaryOf(details);
    const button = el('button', `w-card w-${kind}`);
    button.type = 'button';
    button.setAttribute('aria-haspopup', 'dialog');
    const inner = el('span', 'w-in');
    const row = el('span', 'w-row');
    row.append(info.year ? el('span', 'year', info.year) : el('span', 'w-kind', kind === 'job' ? 'Experience' : ''));
    row.append(el('span', 'w-idx', `${pad(index + 1)} / ${pad(total)}`));
    inner.append(row, el('span', 'w-title', info.title), el('span', 'w-sub', info.sub));
    if (info.tags.length) {
      const tags = el('span', 'w-tags');
      info.tags.slice(0, 5).forEach((tag) => tags.append(el('span', 'w-tag', tag)));
      inner.append(tags);
    }
    inner.append(el('span', 'w-more', 'Open the Details'));
    button.append(inner);
    button.addEventListener('click', () => openReader(details));
    button.addEventListener('focus', () => { if (Math.abs(scrollY / STEP - step) > 0.2) go(step); });
    button.addEventListener('pointermove', (event) => {
      const box = inner.getBoundingClientRect();
      inner.style.setProperty('--mx', `${((event.clientX - box.left) / box.width) * 100}%`);
      inner.style.setProperty('--my', `${((event.clientY - box.top) / box.height) * 100}%`);
    });
    return button;
  }

  function chapter(number, section, z, step) {
    const box = el('div', 'w-chapter');
    box.append(el('span', 'n', `${pad(number)} / 04`), el('h2', 't', section.title));
    if (section.note) box.append(el('p', 's', section.note));
    return place(box, -160, 20, z, { kind: 'chapter', step });
  }

  // Stop 0: the hero.
  const heroNode = doc.querySelector('header.hero').cloneNode(true);
  heroNode.classList.add('w-hero');
  heroNode.querySelector('.cue')?.remove();
  place(heroNode, -130, 0, 0, { kind: 'hero' });
  stops.push((d) => ({ pos: [0, 0, d], look: [0, 0, 0], tess: [0.52, 0.02, 230, 1] }));

  // Stops 1 to 5: projects, alternating left and right; the camera sways towards each.
  const PROJECTS_Z = -1500;
  chapter(1, projects, PROJECTS_Z, 1);
  stops.push((d) => ({ pos: [0, 0, PROJECTS_Z + d], look: [0, 0, PROJECTS_Z], tess: [0.6, 0.5, 120, 0.7] }));
  const projectCards = projects.cards.map((details, k) => {
    const side = k % 2 === 0 ? -1 : 1;
    const p = [side * 300, -side * 28, PROJECTS_Z - 1400 - 1400 * k];
    const step = stops.length;
    place(card(details, k, projects.cards.length, 'project', step), p[0], p[1], p[2], { ry: -side * 0.2, kind: 'card', step });
    stops.push((d) => ({ pos: [p[0] * 0.3, p[1] * 0.4, p[2] + d], look: [p[0] * 0.75, p[1], p[2]], tess: [-side * 0.78, 0.66, 60, 0.55] }));
    return p;
  });

  // Stops 6 to 11: VOC and Centarisone, a ring of cards that turns as you scroll.
  const VOC_Z = projectCards.at(-1)[2] - 1500;
  const VOC_STEP = stops.length;
  chapter(2, voc, VOC_Z, VOC_STEP);
  stops.push((d) => ({ pos: [0, 0, VOC_Z + d], look: [0, 0, VOC_Z], tess: [0.6, 0.5, 120, 0.7] }));
  const RING_R = 660;
  const RING_FRONT = VOC_Z - 1500;
  const ringCenter = new Vector3(0, 0, RING_FRONT - RING_R);
  const RING0 = stops.length;
  const ring = voc.cards.map((details, i) => {
    const item = place(card(details, i, voc.cards.length, 'team', RING0 + i), 0, 0, 0, { kind: 'ring', step: RING0 + i });
    item.node.classList.add('w-back-hidden');
    stops.push((d) => ({ pos: [0, 24, RING_FRONT + d * 1.05], look: [0, 0, RING_FRONT], tess: [0.8, 0.68, 60, 0.55] }));
    return item;
  });

  // Stops 12 to 17: experience, a timeline the camera follows sideways.
  const EXP_Z = ringCenter.z - RING_R - 1500;
  const EXP_STEP = stops.length;
  chapter(3, experience, EXP_Z, EXP_STEP);
  stops.push((d) => ({ pos: [0, 0, EXP_Z + d], look: [0, 0, EXP_Z], tess: [0.6, 0.5, 120, 0.7] }));
  const jobs = experience.cards.map((details, i) => {
    const p = [760 + 1000 * i, i % 2 === 0 ? 190 : -190, EXP_Z];
    const step = stops.length;
    place(card(details, i, experience.cards.length, 'job', step), p[0], p[1], p[2], { kind: 'card', step });
    stops.push((d) => ({ pos: [p[0], p[1] * 0.25, EXP_Z + d], look: [p[0], p[1] * 0.55, EXP_Z], tess: [0.8, -0.7, 60, 0.5] }));
    return p;
  });

  // Stop 18: skills, a slowly turning sphere of names beside the list itself.
  const SKILLS = new Vector3(jobs.at(-1)[0] + 1550, 0, EXP_Z);
  const SKILLS_STEP = stops.length;
  const skillRows = [...skills.list.children].map((li) => {
    const name = li.querySelector('strong')?.textContent.replace(/:$/, '').trim() ?? '';
    const text = li.textContent.slice(li.querySelector('strong')?.textContent.length ?? 0).trim();
    return { name, text };
  });
  const legend = el('div', 'w-skills');
  legend.append(el('span', 'n', '04 / 04'), el('h2', 't', skills.title));
  const list = el('dl', 'w-list');
  skillRows.forEach(({ name, text }) => list.append(el('dt', '', name), el('dd', '', text)));
  legend.append(list);
  place(legend, SKILLS.x - 640, 0, SKILLS.z + 40, { kind: 'skills', step: SKILLS_STEP });
  const words = skillRows
    .flatMap(({ text }) => text.split(/,\s*|\s+and\s+/))
    .map((word) => word.replace(/^a little\s+/i, '').trim())
    .filter(Boolean);
  const SPHERE_R = 330;
  const sphere = words.map((word, i) => {
    const y = 1 - (2 * (i + 0.5)) / words.length;
    const r = Math.sqrt(1 - y * y);
    const theta = i * Math.PI * (3 - Math.sqrt(5));
    const node = el('span', 'w-word', word);
    node.setAttribute('aria-hidden', 'true');
    const item = place(node, 0, 0, 0, { kind: 'word', step: SKILLS_STEP });
    item.unit = new Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r);
    return item;
  });
  stops.push((d) => ({ pos: [SKILLS.x - 320, 0, SKILLS.z + d * 1.08], look: [SKILLS.x - 320, 0, SKILLS.z], tess: [0.84, 0.72, 50, 0.45] }));

  // Stop 19: the end, the camera pulls back.
  const end = el('div', 'w-end');
  end.append(
    el('p', 'n', 'End of the Tour'),
    el('p', 't', 'Thanks for Scrolling All the Way Down'),
  );
  const endLinks = el('p', 'w-end-links');
  const github = el('a', '', 'GitHub');
  github.href = 'https://github.com/denzueee';
  const source = el('a', '', 'Source of This Page');
  source.href = 'https://github.com/denzueee/denzueee.github.io';
  const plain = el('a', '', 'Plain View');
  plain.href = '?flat';
  for (const link of [github, source]) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  const back = el('button', '', 'Back to the Top');
  back.type = 'button';
  back.addEventListener('click', () => go(0));
  endLinks.append(github, source, plain, back);
  end.append(endLinks);
  place(end, SKILLS.x - 320, -470, SKILLS.z + 120, { kind: 'end', scale: 1.4 });
  stops.push((d) => ({ pos: [SKILLS.x - 320, -90, SKILLS.z + d * 1.75], look: [SKILLS.x - 320, -110, SKILLS.z], tess: [0, 0.6, 90, 1] }));
  const LAST = stops.length - 1;
  const cardStops = new Set(items.filter((item) => item.kind === 'card').map((item) => item.step));

  // ---- WebGL: the companion tesseract, the floor, the ring and the timeline. ----
  const ink = new Color();
  const paper = new Color();
  const companion = createTesseract();
  camera.add(companion.group);

  const floorCols = 150;
  const floorRows = 190;
  const floorX0 = -2200;
  const floorX1 = SKILLS.x + 1800;
  const floorZ0 = 1600;
  const floorZ1 = EXP_Z - 1800;
  const floor = new Float32Array(floorCols * floorRows * 3);
  for (let r = 0; r < floorRows; r++) {
    for (let c = 0; c < floorCols; c++) {
      const k = (r * floorCols + c) * 3;
      floor[k] = floorX0 + ((floorX1 - floorX0) * c) / (floorCols - 1);
      floor[k + 1] = -520;
      floor[k + 2] = floorZ0 + ((floorZ1 - floorZ0) * r) / (floorRows - 1);
    }
  }
  const floorGeometry = new BufferGeometry();
  floorGeometry.setAttribute('position', new BufferAttribute(floor, 3));
  const floorMaterial = new PointsMaterial({ size: 3.2, transparent: true, depthWrite: false, opacity: 0.5 });
  scene.add(new Points(floorGeometry, floorMaterial));

  const lineMaterial = new LineBasicMaterial({ transparent: true, opacity: 0.35 });
  const ringPoints = [];
  for (let i = 0; i <= 160; i++) {
    const a = (i / 160) * TAU;
    ringPoints.push(ringCenter.x + Math.sin(a) * (RING_R + 60), -250, ringCenter.z + Math.cos(a) * (RING_R + 60));
  }
  const ringGeometry = new BufferGeometry();
  ringGeometry.setAttribute('position', new BufferAttribute(new Float32Array(ringPoints), 3));
  scene.add(new Line(ringGeometry, lineMaterial));

  const timeline = [300, 0, EXP_Z, jobs.at(-1)[0] + 300, 0, EXP_Z];
  jobs.forEach(([x, y]) => timeline.push(x, 0, EXP_Z, x, y > 0 ? y - 120 : y + 120, EXP_Z));
  const timelineGeometry = new BufferGeometry();
  timelineGeometry.setAttribute('position', new BufferAttribute(new Float32Array(timeline), 3));
  const timelineMaterial = new LineBasicMaterial({ transparent: true, opacity: 0.35 });
  scene.add(new LineSegments(timelineGeometry, timelineMaterial));
  const knots = new BufferGeometry();
  knots.setAttribute('position', new BufferAttribute(new Float32Array(jobs.flatMap(([x]) => [x, 0, EXP_Z])), 3));
  const knotMaterial = new PointsMaterial({ size: 7, sizeAttenuation: false, transparent: true, opacity: 0.9 });
  scene.add(new Points(knots, knotMaterial));

  const sphereDots = new Float32Array(700 * 3);
  for (let i = 0; i < 700; i++) {
    const y = 1 - (2 * (i + 0.5)) / 700;
    const r = Math.sqrt(1 - y * y);
    const t = i * Math.PI * (3 - Math.sqrt(5));
    sphereDots.set([Math.cos(t) * r * (SPHERE_R - 40), y * (SPHERE_R - 40), Math.sin(t) * r * (SPHERE_R - 40)], i * 3);
  }
  const sphereGeometry = new BufferGeometry();
  sphereGeometry.setAttribute('position', new BufferAttribute(sphereDots, 3));
  const sphereMaterial = new PointsMaterial({ size: 2.4, transparent: true, opacity: 0.4, depthWrite: false });
  const sphereCloud = new Points(sphereGeometry, sphereMaterial);
  sphereCloud.position.copy(SKILLS);
  scene.add(sphereCloud);

  function readTheme() {
    const style = getComputedStyle(root);
    ink.set(style.getPropertyValue('--text').trim() || '#1b1f23');
    paper.set(style.getPropertyValue('--bg').trim() || '#fbfbfa');
    scene.fog = new Fog(paper, D * 0.9, D * 3.6);
    for (const material of [floorMaterial, lineMaterial, timelineMaterial, knotMaterial, sphereMaterial]) material.color.copy(ink);
  }

  // ---- The chapter rail on the left. ----
  const chapters = [
    ['Intro', 0],
    [projects.title, 1],
    [voc.title, VOC_STEP],
    [experience.title, EXP_STEP],
    [skills.title, SKILLS_STEP],
  ];
  const rail = chapters.map(([label, step], i) => {
    const button = el('button');
    button.type = 'button';
    button.append(el('span', 'n', pad(i)), el('span', 'l', label));
    button.addEventListener('click', () => go(step));
    hud.append(button);
    return { button, step };
  });
  stage.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="#"]');
    const jump = { '#projects': 1, '#experience': EXP_STEP, '#skills': SKILLS_STEP }[link?.hash];
    if (jump == null) return;
    event.preventDefault();
    go(jump);
  });

  // ---- Layout: the camera sits at distance D from what it looks at, where 1 unit is 1 CSS pixel. ----
  let path = [];
  function layout() {
    W = innerWidth;
    H = innerHeight;
    D = H / 2 / Math.tan((FOV * Math.PI) / 360);
    STEP = Math.round(H * 0.85);
    renderer.setSize(W, H, false);
    css.setSize(W, H);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    path = stops.map((stop) => {
      const s = stop(D);
      return { pos: new Vector3(...s.pos), look: new Vector3(...s.look), tess: s.tess };
    });
    spacer.style.height = `${LAST * STEP + H}px`;
    spacer.replaceChildren(...path.map((_, i) => {
      const mark = el('span', 'snap');
      mark.style.top = `${i * STEP}px`;
      return mark;
    }));
    readTheme();
  }

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', (event) => {
    pointer.tx = (event.clientX / W) * 2 - 1;
    pointer.ty = (event.clientY / H) * 2 - 1;
  }, { passive: true });

  const position = new Vector3();
  const look = new Vector3();
  const forward = new Vector3();
  const offset = new Vector3();
  const toCamera = new Vector3();
  const tess = [0, 0, 0, 0];
  let progress = 0;
  let intro = 1;
  let clock = 0;
  let last = performance.now();
  let active = -1;

  function setOpacity(item, value) {
    if (Math.abs(item.opacity - value) < 0.004) return;
    item.opacity = value;
    item.object.visible = value > 0.01;
    item.node.style.opacity = value.toFixed(3);
    item.node.style.pointerEvents = value > 0.55 ? '' : 'none';
  }

  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    clock += dt;
    const target = clamp(scrollY / STEP, 0, LAST);
    progress += (target - progress) * (1 - Math.exp(-dt * 6));
    intro = Math.max(0, intro - dt / 2);
    pointer.x += (pointer.tx - pointer.x) * 0.05;
    pointer.y += (pointer.ty - pointer.y) * 0.05;

    const i = Math.min(Math.floor(progress), LAST - 1);
    const f = smooth(progress - i);
    const a = path[i];
    const b = path[i + 1];
    position.lerpVectors(a.pos, b.pos, f);
    look.lerpVectors(a.look, b.look, f);
    const enter = smooth(intro);
    position.z += enter * D * 0.55;
    position.y += enter * 80;
    look.x += pointer.x * 26;
    look.y -= pointer.y * 18;
    camera.position.copy(position);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    camera.getWorldDirection(forward);

    for (let k = 0; k < 4; k++) tess[k] = a.tess[k] + (b.tess[k] - a.tess[k]) * f;
    companion.group.position.set((tess[0] * W) / 2, (tess[1] * H) / 2, -D);
    companion.group.scale.setScalar(tess[2] / 2.3);
    companion.group.rotation.set(-0.25 + pointer.y * 0.2, 0.5 + pointer.x * 0.3, 0);
    companion.update(clock * 0.22 + progress * 0.55, ink, paper, tess[3] * (1 - enter * 0.7));

    // The ring turns one card per stop.
    const ringT = clamp(progress - RING0, 0, ring.length - 1);
    const turn = ((Math.floor(ringT) + smooth(ringT % 1)) * TAU) / ring.length;
    ring.forEach((item, n) => {
      const angle = (n * TAU) / ring.length - turn;
      item.object.position.set(ringCenter.x + Math.sin(angle) * RING_R, 0, ringCenter.z + Math.cos(angle) * RING_R);
      item.object.rotation.y = angle;
      item.facing = Math.cos(angle);
    });

    // The sphere of skills turns on its own and a little with the scroll.
    const spin = clock * 0.12 + progress * 0.35;
    const cs = Math.cos(spin);
    const sn = Math.sin(spin);
    sphereCloud.rotation.y = spin;
    toCamera.copy(camera.position).sub(SKILLS).normalize();
    for (const item of sphere) {
      const u = item.unit;
      offset.set(u.x * cs + u.z * sn, u.y, -u.x * sn + u.z * cs);
      item.object.position.copy(SKILLS).addScaledVector(offset, SPHERE_R);
      item.object.quaternion.copy(camera.quaternion);
      item.facing = offset.dot(toCamera);
    }

    const here = Math.round(progress);
    for (const item of items) {
      offset.copy(item.object.position).sub(camera.position);
      const depth = offset.dot(forward);
      let value = ramp(0.25 * D, 0.62 * D, depth) * (1 - ramp(2.6 * D, 4.4 * D, depth));
      const focus = smooth(1 - clamp(Math.abs(progress - item.step), 0, 1));
      // Cards hint at their neighbours, but never show through a chapter title.
      if (item.kind === 'card') value *= Math.max(focus, cardStops.has(here) ? 0.16 : 0);
      else if (item.kind === 'chapter') value *= focus;
      else if (item.kind === 'skills') value *= smooth(clamp(progress - item.step + 1, 0, 1));
      else if (item.kind === 'end') value *= smooth(clamp(progress - LAST + 1, 0, 1));
      else if (item.kind === 'ring') {
        value *= item.facing <= 0.05 ? 0 : 0.16 + 0.84 * smooth(clamp(item.facing, 0, 1)) ** 3;
        value *= smooth(clamp(progress - VOC_STEP, 0, 1));
      }
      else if (item.kind === 'word') value *= 0.14 + 0.86 * ramp(-0.7, 0.85, item.facing);
      else if (item.kind === 'hero') value *= 1 - enter * 0.25;
      setOpacity(item, value);
    }

    const floorPoints = floorGeometry.attributes.position.array;
    for (let k = 0; k < floorPoints.length; k += 3) {
      const x = floorPoints[k] * 0.004;
      const z = floorPoints[k + 2] * 0.004;
      floorPoints[k + 1] = -520 + 26 * Math.sin(x * 1.3 + clock * 0.5) + 20 * Math.cos(z * 1.1 - clock * 0.38)
        + 9 * Math.sin((x + z) * 2.2 + clock * 0.9);
    }
    floorGeometry.attributes.position.needsUpdate = true;
    const timelineFade = 1 - ramp(SKILLS_STEP - 0.6, SKILLS_STEP + 0.2, progress);
    timelineMaterial.opacity = 0.35 * timelineFade;
    knotMaterial.opacity = 0.9 * timelineFade;

    renderer.render(scene, camera);
    css.render(cssScene, camera);

    const near = Math.round(progress);
    const current = chapters.reduce((found, [, step], index) => (near >= step ? index : found), 0);
    if (current !== active) {
      active = current;
      rail.forEach(({ button }, index) => {
        if (index === current) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
      });
    }
    hint.style.opacity = String(1 - ramp(0.05, 0.4, progress));
    root.style.setProperty('--tour', String(clamp(progress / 0.8, 0, 1)));
  }

  // Any failure, first frame or later, hands over to the plain page instead of leaving a blank tour.
  function tick(now) {
    if (!root.classList.contains('three')) return;
    try {
      // Behind an open reader the scene is blurred out anyway: hold it still and save the frames.
      if (reader.open) last = now;
      else frame(now);
    } catch (error) {
      console.error(error);
      window.__flat?.();
      onFail?.();
      return;
    }
    if (!stage.classList.contains('ready')) {
      stage.classList.add('ready');
      clearTimeout(window.__worldTimer);
    }
    requestAnimationFrame(tick);
  }

  layout();
  progress = clamp(scrollY / STEP, 0, LAST);
  const jump = { '#projects': 1, '#experience': EXP_STEP, '#skills': SKILLS_STEP }[location.hash];
  if (jump != null) {
    scrollTo(0, jump * STEP);
    progress = jump;
  }
  addEventListener('resize', layout);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', readTheme);
  // Crossing to a small screen or to reduced motion means the plain page; reload to switch.
  const wide = matchMedia('(min-width: 900px) and (min-height: 560px)');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const leave = () => { if (!wide.matches || calm.matches) location.reload(); };
  wide.addEventListener('change', leave);
  calm.addEventListener('change', leave);

  requestAnimationFrame((now) => {
    last = now;
    tick(now);
  });
}

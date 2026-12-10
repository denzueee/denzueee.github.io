// A tesseract (a 4D cube) as three.js lines: 16 corners at (±1, ±1, ±1, ±1), joined where they
// differ in one axis. It turns through two 4D planes at once and is projected into 3D. The far
// side of the fourth dimension fades into the page, and two echoes lag behind like a long exposure.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LineBasicMaterial,
  LineSegments,
  Points,
  PointsMaterial,
} from 'three';

const corners = [];
for (let i = 0; i < 16; i++) corners.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1, i & 8 ? 1 : -1]);
const edges = [];
for (let i = 0; i < 16; i++) {
  for (let bit = 1; bit < 16; bit <<= 1) if (!(i & bit)) edges.push([i, i | bit]);
}

export function createTesseract({ cornerSize = 3 } = {}) {
  const group = new Group();
  const projected = corners.map(() => [0, 0, 0, 0]);
  const mix = new Color();

  const layers = [
    { lag: 0, strength: 1 },
    { lag: 0.18, strength: 0.28 },
    { lag: 0.36, strength: 0.12 },
  ].map(({ lag, strength }) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(edges.length * 6), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(edges.length * 6), 3));
    const material = new LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false });
    group.add(new LineSegments(geometry, material));
    return { lag, strength, geometry, material };
  });
  const cornerGeometry = new BufferGeometry();
  cornerGeometry.setAttribute('position', new BufferAttribute(new Float32Array(16 * 3), 3));
  const cornerMaterial = new PointsMaterial({
    size: cornerSize, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false,
  });
  group.add(new Points(cornerGeometry, cornerMaterial));

  function project(a, b) {
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    const cc = Math.cos(a * 0.6), sc = Math.sin(a * 0.6);
    corners.forEach(([x, y, z, w], i) => {
      const x1 = x * ca - w * sa;
      const w1 = x * sa + w * ca;
      const y1 = y * cb - z * sb;
      const z1 = y * sb + z * cb;
      const y2 = y1 * cc - w1 * sc;
      const w2 = y1 * sc + w1 * cc;
      const k = 2.6 / (3 - w2);
      const p = projected[i];
      p[0] = x1 * k;
      p[1] = y2 * k;
      p[2] = z1 * k;
      p[3] = (w2 + 1) / 2;
    });
  }

  // turn: the 4D angle. opacity: 0 to 1. echoes: false draws the cube alone.
  function update(turn, ink, paper, opacity, echoes = true) {
    for (const layer of layers) {
      if (layer.lag && !echoes) {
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
          mix.copy(paper).lerp(ink, 0.22 + 0.78 * p[3]);
          colour[k] = mix.r;
          colour[k + 1] = mix.g;
          colour[k + 2] = mix.b;
        }
      });
      layer.geometry.attributes.position.needsUpdate = true;
      layer.geometry.attributes.color.needsUpdate = true;
      layer.material.opacity = layer.strength * opacity;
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
    cornerMaterial.color.copy(ink);
    cornerMaterial.opacity = 0.85 * opacity;
  }

  return { group, update };
}

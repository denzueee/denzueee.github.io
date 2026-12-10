// Entry point. The inline script in index.html decides early, before the first paint, whether this
// screen gets the 3D tour (wide screen, motion allowed, WebGL, no ?flat) and marks <html class="three">.
// Everything else, or any failure, gets the plain page with its quiet hero scene.
// Build: npx esbuild src/main.js --bundle --minify --format=esm --target=es2020 --legal-comments=inline --outfile=assets/scene.js
import { startHero } from './hero.js';
import { startWorld } from './world.js';

const root = document.documentElement;
if (root.classList.contains('three')) {
  clearTimeout(window.__worldTimer);
  try {
    startWorld();
  } catch (error) {
    console.error(error);
    window.__flat?.();
    startHero();
  }
} else {
  startHero();
}

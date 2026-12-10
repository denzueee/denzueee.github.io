# denzueee.github.io

Portfolio page of Yoga Putra Pratama ([@denzueee](https://github.com/denzueee)), served by GitHub Pages at
<https://denzueee.github.io>.

It lists four projects and has a short note on Modbus holding registers:

- **TESSERACT**: <https://tesseract.centarisone.com>
- **Ultima, Bandwidth on Demand**: <https://ultima.lintasarta.co.id>
- **Building automation over Modbus TCP/IP**, an R&D project at the Graha Niaga Tatautama
  office building: <https://www.grahaniaga.co.id>
- **Modbus middleware, holding registers over HTTP**:
  <https://github.com/denzueee/modbus-middleware-holding-register>

The page is one static file, `index.html`, plus `assets/scene.js`: the hero scene, a tesseract drawn
with [three.js](https://threejs.org) 0.187.0 (MIT). The page reads fine without it, and the scene
stands still for people who prefer less motion.

The scene's source is `src/scene.js`. To rebuild the bundle:

```sh
npm install --no-save three@0.187.0 esbuild
npx esbuild src/scene.js --bundle --minify --format=esm --target=es2020 --legal-comments=inline --outfile=assets/scene.js
```

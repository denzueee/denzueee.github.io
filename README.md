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

The page is one static file, `index.html`, plus `assets/scene.js`, built with
[three.js](https://threejs.org) (MIT):

- **Wide screens** get a 3D tour. The page's own HTML is laid out in a three.js world (cards are real
  HTML placed with the CSS3D renderer), and scrolling moves the camera from stop to stop: projects
  along a path, VOC and Centarisone on a turning ring, experience on a timeline, skills on a sphere.
  A card opens its full story in a reader.
- **Phones, reduced motion, no WebGL or `?flat`** get the plain page with a quiet tesseract behind
  the hero. The plain page is also what the tour reads its content from, so both always agree.

The source is in `src/` (`main.js` picks the mode, `world.js` is the tour, `hero.js` the plain
hero, `tesseract.js` the shared 4D cube). To rebuild the bundle:

```sh
npm install --no-save three esbuild
npx esbuild src/main.js --bundle --minify --format=esm --target=es2020 --legal-comments=inline --outfile=assets/scene.js
```

Then set the `?v=` on the `assets/scene.js` script tag in `index.html` to the start of the bundle's
SHA-256, so a browser never pairs a new page with an old cached bundle.

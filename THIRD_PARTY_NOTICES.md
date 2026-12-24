# Third-party notices

## Jeep model

`src/game/scene/assets/jeep.bin` is converted (by `tools/jeep2bin.mjs`)
from `public/jeep.glb` in Md's own "Infinite Jeep World" project. That
project does not record where the model first came from; check its licence
before showing the demo outside the course.

## Sounds

None. Every sound is made in code at run time (`src/game/audio/`);
there are no recordings or sound files. See [docs/sounds.md](docs/sounds.md).

## folio-2025 by Bruno Simon

Source: https://github.com/brunosimon/folio-2025 (license file: `license.md`, MIT).

The trees, bushes and flowers of the "hill road" scene are ported from
folio-2025, and include material taken from it:

- `src/game/scene/folio-data.ts` holds data extracted from his files:
  the trunk meshes and vertex colours of his oak, birch and cherry trees
  (`static/trees/*/*Visual.glb` with their palette texture), the positions and
  sizes of the leaf balls inside each tree, and his foliage SDF texture
  (`static/foliage/foliageSDF.png`). `tools/folio2ts.mjs` produces it from a
  checkout of folio-2025.
- `src/game/scene/foliage.ts` ports his code: `Foliage.js` (leaf ball
  geometry, alpha, see-through), `Trees.js`, `Bushes.js` and `Flowers.js`
  (colours, flower geometry), `Materials/MeshDefaultMaterial.js` (shading),
  `Wind.js`, the perlin function from `Noises.js`, and the Alea random
  generator from the `seedrandom` package he uses (MIT, David Bau; Alea by
  Johannes Baagøe).
- `src/game/scene/grass.ts` ports his `World/Grass.js`: the field of
  single-triangle blades wrapped around a moving centre, the blade size
  formula, the perlin height variation, the camera-facing turn, the wind on
  the tip and the shade at the blade base.
- `src/game/effects` follows his explosives and wind: `ExplosiveCrates.js` and
  `Explosions.js` (the fuse, the push, the camera's roll), `Fireballs.js` (the
  ball of fire and its shader), `Time.js` (bullet time and its numbers),
  `WindLines.js` with `WindLineGeometry.js`, and the behaviour of `Leaves.js`.
  The crate models and all sounds are our own.
- `src/game/effects/tornado.ts` ports the look of his tornado
  (`World/VisualTornado.js`: the twisted cylinder and its two scrolling
  noises), and `src/game/scene/daycycle.ts` his storm sky (`Tornado.js`). The
  torn dust in `tornado-smoke.ts` follows the beam of his altar
  (`World/Areas/AltarArea.js`).
- `src/game/scene/tracks.ts` ports his `Tracks.js` (the `Track` sample
  history and ribbon shader, and the `Tracks` render target and top-down
  camera) and the way his `World/Terrain.js` lowers the grass where the wheels
  went.
- `src/game/scene/boost.ts` ports his boost: `Trails.js` (the glowing
  ribbons, their rotation matrix and gradient colours), the speed lines from
  `View.js`, and the stronger engine and higher top speed from
  `Physics/PhysicsVehicle.js` (in `src/game/scene/vehicle.ts`).
- `src/game/vehicle/details.ts` follows his `World/VisualVehicle.js` in
  blinking the indicators while the car turns and finishing the last blink,
  and the horn's little hop follows `honk()` in his `Player.js`. The code, the
  lamps and the horn's sound are our own.
- `src/game/scene/vehicle.ts` also follows his self-righting from
  `Physics/PhysicsVehicle.js` and `Player.js`: when the car lies on its side
  or roof for a moment, an upward impulse plus a turn about its long axis
  puts it back on its wheels (`flip.jump`). Its wheel radius and suspension
  travel are taken from his settings; the physics runs on Rapier.
- `src/game/scene/chunks.ts` and the terrain material in
  `src/game/scene/index.ts` use his floor (`World/Floor.js`) and the grass
  and dirt colours from `World/Terrain.js`.

- `src/game/scene/daycycle.ts` ports the idea of his
  `Cycles/DayCycles.js`: four presets (day, dusk, night, dawn) blended by the
  time of day, with his light colours, light strengths and shadow colours
  (dusk and night lifted a little). The sky colours are ours.
- `src/game/scene/fog.ts` ports his `Fog.js` (distance fog whose colour blends
  between two across the screen), with the fog colours and distances of his day
  presets in `daycycle.ts`; the night fog starts further out than his.
- `src/game/scene/fireflies.ts` ports the fireflies from his
  `World/PoleLights.js`: small camera-facing discs with his orange emissive
  radial gradient (`Materials.js`, `createEmissiveGradient`) and his sine
  flying pattern. Where they appear (around the jeep, over the hills) is ours.
- `src/game/scene/water.ts` ports the look of his
  `World/WaterSurface.js` and the water part of `World/Floor.js`: ripple bands
  that follow the depth and drift over time, broken up by perlin noise, a white
  rim at the shore, and a floor that darkens with depth. Lake placement and
  the basins in the hills are ours.

- `src/game/scene/weather.ts` ports his `Weather.js`: the weather
  properties and his formulas for rain, snow and lightning from them, and the
  eased override. The 5-minute script that drives them is ours.
- `src/game/scene/weatherfx.ts` ports his `World/RainLines.js` (line
  geometry, elevation, length, speed, incline, visible ratio),
  `World/Lightnings.js` (anticipation sparks, arc, explosion, colours, timing)
  and `Geometries/LineGeometry.js`. The ground lookup under each drop on our
  hills, the wider snow, the strike pool placed ahead of the jeep and the sky
  greying and flash are ours.

- `src/game/scene/jeepbody.ts` follows the layout of his car
  (`World/VisualVehicle.js` and `static/vehicle/default.glb`): a painted body
  with a top-to-bottom colour gradient on a dark chassis, the wheels outside
  the body, each under its own guard on a short strut, the front guards
  turning with the wheels, and the lamps as faces that glow; `jeep.ts` shades
  it with the port of his MeshDefaultMaterial. The shape, proportions and
  colours are ours and no geometry was copied. The wheels are Md's own, from
  his jeep game.

The bench, bricks, crates, bowling set, cones, outhouse, lanterns and stand in
`kit.ts` are our own simple shapes, inspired by the playful objects in his
world; no geometry was copied.

Placement in the endless world, the pooling per chunk, the camera-facing
leaf balls, the fog hookup, the ground map that the grass reads on our hills
and the fade at the edge of the grass field are ours. The rest of the scene
(terrain shape, road, rocks, jeep handling) is our own code.

The earlier "sunny island" scene (removed on 2026-12-15, still in the git
history) also adapted code from folio-2025 in `grass.ts`, `trees.ts` and
`wind.ts`.

```
MIT License

Copyright (c) 2025 Bruno Simon

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Downloaded models

All of these are CC0 1.0 (public domain), so credit is not required; thank you
all the same. `tools/plants/build.mjs` slims them down and packs them into
`plants.bin`, `plants.webp` and `town.bin` in `src/game/scene/assets/`. We
recolour them per biome and draw them with the port of Bruno Simon's material.

- Stylized Nature MegaKit by Quaternius (flowers, ferns, grasses, agaves,
  pines, bare and twisted trees, rocks):
  https://opengameart.org/content/stylized-nature-megakit
- Low Poly Mushroom Kit by Asset Quest (every mushroom, small and giant):
  https://opengameart.org/content/low-poly-mushroom-kit
- Lowpoly Crystals Pack by iPoly3D (crystals, basalt columns):
  https://opengameart.org/content/lowpoly-crystals-pack
- Mobile Cactus: https://opengameart.org/content/mobile-cactus
- Fantasy Town Kit 2.0 by Kenney, www.kenney.nl (villages, castles, temple
  ruins, market, windmill): https://opengameart.org/content/fantasy-town-kit

## Dashboard UI

The React dashboard (`src/components/ui`) copies component code from
shadcn/ui (https://github.com/shadcn-ui/ui), MIT License, Copyright (c) 2023
shadcn. It uses Radix UI (MIT), lucide-react (ISC), roughjs (MIT, Preet Shihn)
and the fonts Bricolage Grotesque, IBM Plex Sans and Caveat (SIL Open Font
License 1.1) through Fontsource.

## World props and boards

The small props (`src/game/scene/kit.ts`: fences, lamps, camp, standing
stones, logs, hay) are our own procedural geometry, drawn with the port of
Bruno Simon's MeshDefaultMaterial above.

The board pictures (`src/game/scene/assets/boards.png`) were drawn for this
project in HTML and CSS and rendered to PNG. The lettering uses Bricolage
Grotesque (SIL Open Font License 1.1, via Fontsource). The play-button and
camera marks are simple shapes drawn by us that point to Md's own YouTube and
Instagram pages.

## Infinite World

The height formula of the hills (`src/game/scene/terrain.ts`) and the way far land splits into finer tiles near the jeep (`src/game/scene/farland.ts`) follow Bruno Simon's [infinite-world](https://github.com/brunosimon/infinite-world). Its `package.json` gives the licence as ISC; the repository has no licence file.

## RocketSim

Source: https://github.com/ZealanL/RocketSim (MIT). No code is copied. The
double jump and flips (`src/game/abilities/dodge.ts`) and the extra push a car
gives a football (`kick` in `src/game/physics/toys.ts`) follow its description
of how Rocket League works, with numbers changed to suit the jeep.

## three.js example: tornado

The swirl of dust on the ground (`src/game/effects/tornado-smoke.ts`) follows the
floor of three.js's `examples/webgpu_tsl_vfx_tornado.html` (MIT, three.js authors).

## Too Close

Source: https://github.com/spawnite/arcade/tree/main/too-close (code under MIT
No Attribution, which asks for no credit; given anyway). No model, texture or
sound of it is used. The outlines of the barn, silos, grain bin, wind pump,
bales and power poles (`src/game/world/farmyard.ts`, `src/game/scene/bale.ts`,
`src/game/scene/power-line.ts`, `windPumpGeometry` in `src/game/scene/kit.ts`),
the jeep's lacquer (`jeepCoat` in `src/game/scene/wet.ts`) and the soft shadow
under it (`src/game/scene/contact-shadow.ts`) follow its code, rebuilt in our
own shapes and flat colours. The tornado (`src/game/world/tornado.ts`,
`src/game/effects/tornado.ts`, `tornado-grip.ts`, `tornado-shapes.ts`) takes
these ideas from it: a path worked out from a seed and the clock, a funnel that
leans the way it will turn, farm things flying round in it, a line of strokes on
the ground where it takes you, a cloud that comes down round it in steps with a
torn rim, and the ride round before the throw.

The moving, hard-cut noise on the lakes follows Roystan Ross's toon water
(https://github.com/IronWarrior/ToonWaterShader, Unlicense).

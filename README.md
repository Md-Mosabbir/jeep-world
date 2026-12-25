# Jeep World

An endless jeep driving game in the browser. Drive, drift, fly and flip through thirteen strange lands, alone or with friends.

**[Play it now](https://jeep-world.vercel.app)** · **[Watch the trailer](https://youtu.be/8dKHyYN1xUY)**

<a href="https://youtu.be/8dKHyYN1xUY"><img src="docs/images/trailer.webp" alt="Watch the Jeep World trailer on YouTube" width="100%"></a>

## How it looks

<table>
  <tr>
    <td width="50%"><img src="docs/images/village.jpg" alt="A village on its cobbled square"><br><sub>Village</sub></td>
    <td width="50%"><img src="docs/images/farm.jpg" alt="A farm with a barn, a windmill, silos and hay bales"><br><sub>Farm</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/desert-village.jpg" alt="A desert town on a mosaic of tiles"><br><sub>Desert town</sub></td>
    <td width="50%"><img src="docs/images/snow-village.jpg" alt="A snow village on swept stone"><br><sub>Snow village</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/garden.jpg" alt="A red gate over a garden of raked gravel"><br><sub>Gate garden</sub></td>
    <td width="50%"><img src="docs/images/stunt-park.jpg" alt="Ramps on a pad with a red and white kerb"><br><sub>Stunt park</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/ember-gate.jpg" alt="A purple portal on basalt columns"><br><sub>Ember gate</sub></td>
    <td width="50%"><img src="docs/images/sky-gate.jpg" alt="A pavilion among clouds"><br><sub>Sky gate</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/hollow-lake.jpg" alt="A glowing pink lake in pale hills"><br><sub>The Hollow's lake</sub></td>
    <td width="50%"><img src="docs/images/lava-lake.jpg" alt="A lake of lava in red land"><br><sub>Ember lava</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/glowwood-lake.jpg" alt="A teal lake among purple grass and giant mushrooms"><br><sub>Glowwood lake</sub></td>
    <td width="50%"><img src="docs/images/glow-temple.jpg" alt="A temple on dark slabs with light in the joints"><br><sub>Glowing temple</sub></td>
  </tr>
</table>

Everything runs in the browser: Next.js for the app, Three.js on WebGPU for the world, with WebGL 2 as the fallback, and Rapier for the physics.

It began as the jeep scene of [Frameslice](https://github.com/Md-Mosabbir/frameslice). The Frameslice scheduler runs the per-frame work, from npm: [`@frameslice/kit`](https://www.npmjs.com/package/@frameslice/kit).

## Run it

Needs Node 22.

```bash
npm ci
npm run dev
```

`npm run check` runs the type check, the tests and the build. What comes next is in [docs/plan.md](docs/plan.md).

## Controls

| Key | Does |
| --- | --- |
| WASD | Drive; tilt and turn the jeep in the air |
| Shift | Boost: free on the ground, uses the meter in the air |
| Shift + A or D | Roll in the air |
| Q and E | Roll left and right in the air |
| Space | Drift; with A or D in the air, roll |
| C | Jump. Again in the air: a second hop, or with a direction held, a flip that throws the jeep that way. Hold the opposite direction to cancel the flip and keep the speed |
| Arrows | Dance like a lowrider: lean forward, back, left or right on the springs; tap to hop, and hold two opposite arrows to stand tall |
| H | Horn; it flashes the headlamps and makes the jeep hop, and friends nearby hear it |
| P | Back to the road, or to the last checkpoint in a race |
| Scroll button | Hold and move the mouse to look around; press once to reset |
| Esc | Menu |
| I | Stats: frame rate, frame times and what each job costs |
| M | Sound on or off |
| F | Full screen |

All but I, M, F and Esc can be changed under Controls, to other keys or mouse buttons.

Touch screens get a stick to drive with, buttons for boost, drift, jump, dance, the horn and rotating in the air, and one to go back to the road. Drag on the right half to look around, and tap there to look ahead again. Pick Low, Medium or High under Graphics in the menu. `?renderer=webgl` or `?quality=low` (or `medium`, `high`) in the address forces a setting.

## Out in the world

- **Thirteen lands.** Meadow, desert, snow, badlands and the Glowwood, and eight more: pink Blossom Hills, the green-skied Jade land, the dark Hollow with its pale ground, the red Ember Thicket, the grey Cinder flats, the golden Cloud Sea, the pale Hushwood and the Golden Hayfield, with cut strips full of bales and farms with a turning windmill. Each has its own grass, trees, plants, sky and buildings.
- **The jeep's own details.** Indicators blink as you turn, with a quiet tick, and both blink if you end up on the roof. It has brake and reversing lamps, headlamps that light the road at night, wipers that swing in the rain and an aerial that whips about. Friends see all of it on your jeep.
- **Footballs.** Big ones lie about. The harder you hit them, the farther they fly. Friends see where they go.
- **Bowling.** Alleys with ten pins and a big ball. Push the ball down the lane; the pins are counted and set up again. Pins are each player's own.
- **Explosives.** TNT crates, fuel barrels, jump mines and boxes of fireworks stand along the road and in the villages. Touch one or land on it: it goes off, sets off its neighbours and throws the jeep. A big blast slows time for a moment (not in races). They come back once you are away.
- **Catapult pads.** Stone platforms with a plank plate, all over the land. Drive up and stay on it: the plate sinks, twelve lamps light up one by one and the arc shows in the sky. Then it throws you the way its arrows point: the small one (teal, 0.9 s) about 110 m, the medium one (amber, 1.4 s) about 230 m, the large one (red, 2.2 s) about 420 m and 100 m high. Drive off in time and nothing happens. In the air you steer, roll and boost as always, and close to the ground the air catches you. The seed picks them and checks every one: dry, open ground to land on and no hill in the way. Friends find the same ones and see yours wind up. `world/catapults.ts` places them, `effects/catapults.ts` runs them.
- **Caves.** Real ones, dug into the land: a way down through a stone arch, a fork (straight on is a ledge over a drop, the other way winds down the side), a great hall, a deeper room, and a second way out. The jump in the hall throws you into the shaft, and its wind carries you out through the roof. Every biome has its own: a lake under the meadow, sand falls and banked sides in the desert, a frozen hall you slide across, a dynamite mine in the badlands, mushrooms that bounce you in the glowwood, a wind full of petals in the blossom woods, a river cave in jade, a dark hollow whose crystals wake when you honk, stepping stones over lava in ember, ash vents that blow by the clock in cinder, floating stones and little weight in the cloud sea, great roots in the hushwood, a hay cellar in the hayfields. In the deepest room stands a great crystal: touch it for 45 seconds of endless boost. There are 13 kinds, and the game remembers which you have found. The rock is one distance function (`world/caves.ts`) turned into a mesh with surface nets (`world/cave-shape.ts`), a little each frame as you come near; `world/cave-traits.ts` says what each biome's cave has, `effects/cave-powers.ts` what that does to the jeep.
- **Tornadoes.** Usually two or three stand somewhere on the horizon, along the road and out in the open land, each in the colours of its land under a small storm cloud. Only the nearest one matters: as it comes close its cloud spreads over the sky, with lightning, and an arrow shows where it is. Its wind drags at you from 130 m, and boost still beats that. Inside the glowing ring on the ground nothing helps, neither brakes nor boost: it lifts you off, whirls you up to its top and throws you 260 to 390 m, forwards or back. Nothing breaks. Friends see the same ones, and a race has many more along the road. `?tornado` in the address calls one up.
- **Weather by place.** Rain wets the jeep and leaves puddles. In the snowfield it falls as snow, and the desert stays dry.
- **Wind and leaves.** Gusts carry fallen leaves, and so do the jeep and blasts.
- **Places with ground of their own.** Every kind of place stands on its own floor: cobbles, a mosaic, raked gravel, basalt columns, a frozen pond, a trodden farmyard. Those near the road have a path to it.
- **Villages.** Each is laid out from its place in the world, so no two are alike.
- **Lakes.** Their colour belongs to the land: teal and glowing in the Glowwood, pink in the Hollow, green in Jade, and lava in the Ember Thicket.

## Friends and races

Pick a name under Friends and send the invite link. Up to 8 players share a world. Anyone in it can set up a race: choose a start and a finish on the map, and random checkpoints appear on the way.

Browsers talk straight to each other over WebRTC, so the game has no server of its own. PeerJS's free public server introduces them by friend code. To use another one, set `NEXT_PUBLIC_PEER_SERVER=host:port` when building. To try friends on one machine:

```bash
npm run peer
```

```bash
NEXT_PUBLIC_PEER_SERVER=localhost:9000 npm run dev
```

There is no TURN relay beyond PeerJS's own, so some strict networks can't connect. Everyone finds the same explosives in the same places, but the blasts are worked out on each player's own machine. Jeeps bump into each other. Each player's machine works out its own side of a crash, so the two can look a little different. Weather and time of day are each player's own.

## How Frameslice runs the frame

At 60 fps a frame has 16.7 ms. This game wants to do far more than that: build new land, plant trees and grass, move the rain, draw the sky and the minimap. Done all at once, that work makes the picture stutter whenever the jeep reaches new ground.

So each of those is a job, given to [`@frameslice/kit`](https://www.npmjs.com/package/@frameslice/kit) in `src/game/live.ts`:

```ts
const kit = createScheduler({ budgetMs: 9, policy: 'priority-aging' });
kit.submit({ name, priority, run });
```

Every frame the scheduler runs what fits in 9 ms, most important first. On a computer so slow that drawing alone takes that long, the other jobs still get 4 ms. The ground under the wheels comes before the minimap. A job that keeps missing its turn moves up the queue, so none waits forever. The picture itself is drawn every frame, and so is anything that would look frozen if it waited, such as falling rain.

What it does for the frame rate, measured on the same drive with and without it:

| Late frames | Every job, every frame | With Frameslice |
| --- | --- | --- |
| Full-speed processor | 0.5% | 0.6% |
| Processor slowed down 3 times | 66% | 3 to 9% |
| Processor slowed down 6 times | 99.6% | 24% |

So on a fast computer it changes nothing: everything fits in the frame anyway. It is there for slow laptops and phones, where the picture stays smooth and the grass, the glow and the minimap are updated less often instead. The scheduler itself takes about 0.006 ms a frame.

A few lines of our own that ran the small jobs every 12th frame came close (12 to 14% late at 3 times slower), so the gain over careful hand-tuning is modest. The kit's governor, which switches policies by itself, is off: it made no reliable difference here.

These are short runs in headless Chromium on a cloud machine with no graphics card, with the draw calls turned off so that only the game's own work counts. They say nothing about games held back by the graphics card. Press I in the game to see your own numbers.

It also helped in ways a table doesn't show:

- Mountains now reach the horizon. The far land is built a few rows at a time by the same job that builds the near ground, only when there is time left.
- Its per-job costs showed what was slow. The rain took 5.7 ms of the 9 ms, so it kept losing its turn and froze. It now takes about 0.4 ms.
- New features are new jobs. Snow, landmarks and skid marks each went in without retuning the rest.

## How it loads

The first screen is part of the page itself, so it is there before any script runs: pictures from the game, the menu, and the jeep driving along the loading bar (tap it, or press space). It moves by transform and opacity only, so it keeps moving while the game works. Every button works at once; Drive, Friends and Race wait for the world and then open by themselves.

- **Small pieces** (`src/game/loading.ts`): setting up is cut into pieces, and the browser gets a turn between them.
- **Drive first, grow later** (`src/game/scene/rise.ts`): the jeep can drive as soon as the ground around it is there, in thick mist. Plants and buildings then grow out of the ground from near to far, as jobs given to `@frameslice/kit`, and the mist draws back.
- **Shapes when needed** (`Kit.dress`): of about 180 kinds of things, the ones in sight are made first and the rest while you drive.
- **No time limit**: it only gives up when nothing at all has happened for a minute.

| | Before | After |
| --- | --- | --- |
| First picture | 0.2 s | 0.3 s, now a real one |
| Until you can drive | 19.9 s | 11.5 s |
| Longest freeze | 9.7 s | 1.5 s |

One run before and the average of four after, on a cloud machine slowed down 4 times, without a graphics card, on a simulated 4G connection, Low quality. A real device will differ.

## How fast it runs

**On your own device:** Menu, Graphics, "Run the benchmark". It drives the same three stretches everywhere (road, open land on full boost, a cave) for 33 seconds. Then it shows the average frame rate, the slowest 1% and how sharp the picture stayed, and suggests a quality.

**Processor only, for developers:** `tools/bench.mjs` runs the page's own frame loop on that route with the draw calls switched off.

```bash
npm i --no-save playwright && npm run build && npm start
```

```bash
node tools/bench.mjs pc     # or: phone
```

What the last round of optimisation changed, in ms of processor time a frame (average / 99th percentile):

| | Before | After |
| --- | --- | --- |
| PC, Medium: road | 12.6 / 36.9 | 7.5 / 13.6 |
| PC, Medium: open land, full boost | 10.6 / 19.2 | 7.4 / 15.5 |
| PC, Medium: cave | 9.2 / 21.0 | 6.6 / 15.8 |
| Phone, Low: road | 43.4 / 95.5 | 36.0 / 65.2 |
| Phone, Low: open land, full boost | 34.7 / 80.2 | 31.3 / 56.0 |
| Phone, Low: cave | 49.9 / 116.1 | 40.1 / 67.9 |

Each is the average of two runs in headless Chromium on a cloud machine without a graphics card. "Phone" is that machine slowed down 4 times, not a real phone, so compare the columns and don't read them as frame rates. Runs differ by about 10%.

What did it:

- **Fewer shaders.** Each kind of plant and building had its own. Now they share a few, and what differs is in a small table (`scene/kind-table.ts`).
- **Still things are left alone.** three.js went over every plant, rock and piece of ground before drawing it, each frame. Those that never change now skip that (`scene/still.ts`).
- **The minimap keeps its picture.** It is drawn again after 22 m, and turned and slid in between, where it used to be drawn 15 to 30 times a second.
- **Work in small steps.** Planting a piece of land took one long go; now it stops when its time is up. Villages and castles ahead are worked out before you get there.
- **The land remembers.** Heights and biomes asked for again come from a cache (`world/memo.ts`).

## Layout

| Folder | What is in it |
| --- | --- |
| `src/app` | Next.js pages and styles |
| `src/components` | React: the game view and what sits over it |
| `src/game` | The engine, with no React. `start-game.ts` is the way in |
| `src/game/scene` | Everything drawn, and the frame's jobs |
| `src/game/physics`, `vehicle`, `abilities` | Rapier, the jeep, and its boost, drift and air control |
| `src/game/world` | Biomes, structures, village layouts, caves, and where explosives stand |
| `src/game/effects` | Explosions, footballs and bowling, slow motion, leaves and wind lines |
| `src/game/net` | Friends: codes, messages and rooms |
| `src/game/race` | Courses, checkpoints and the map |
| `src/game/session.ts` | Ties friends and races to the scene |
| `src/game/audio` | Sounds, all made in code |
| `tests` | Tests for the world, the jeep, friends, races and the sounds |

Third-party credits are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

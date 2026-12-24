# Jeep World

An endless jeep driving game in the browser: hills, lakes, a winding road, jumps, weather, seasons and a day cycle. Next.js for the app, Three.js on WebGPU for the world, with WebGL 2 as the fallback.

Copied from the jeep scene of [Frameslice](https://github.com/Md-Mosabbir/frameslice), without its dashboard and benchmark. The Frameslice scheduler runs the per-frame work, from npm: [`@frameslice/kit`](https://www.npmjs.com/package/@frameslice/kit).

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
| P | Back to the road, or to the last checkpoint in a race |
| Scroll button | Hold and move the mouse to look around; press once to reset |
| Esc | Menu |
| I | Stats: frame rate, frame times and what each job costs |
| M | Sound on or off |
| F | Full screen |

All but I, M, F and Esc can be changed under Controls, to other keys or mouse buttons.

Touch screens get a stick to drive with, buttons for boost, drift, jump, dance and rotating in the air, and one to go back to the road. Drag on the right half to look around, and tap there to look ahead again. Pick Low, Medium or High under Graphics in the menu. `?renderer=webgl` or `?quality=low` (or `medium`, `high`) in the address forces a setting.

## Out in the world

- **Thirteen lands.** Meadow, desert, snow, badlands and the Glowwood, and eight more: pink Blossom Hills, the green-skied Jade land, the dark Hollow with its pale ground, the red Ember Thicket, the grey Cinder flats, the golden Cloud Sea, the pale Hushwood and the Golden Hayfield, with cut strips full of bales and farms with a turning windmill. Each has its own grass, trees, plants, sky and buildings.
- **Footballs.** Big ones lie about. The harder you hit them, the farther they fly. Friends see where they go.
- **Bowling.** Alleys with ten pins and a big ball. Push the ball down the lane; the pins are counted and set up again. Pins are each player's own.
- **Explosives.** TNT crates, fuel barrels, jump mines and boxes of fireworks stand along the road and in the villages. Touch one or land on it: it goes off, sets off its neighbours and throws the jeep. A big blast slows time for a moment (not in races). They come back once you are away.
- **Weather by place.** Rain wets the jeep and leaves puddles. In the snowfield it falls as snow, and the desert stays dry.
- **Wind and leaves.** Gusts carry fallen leaves, and so do the jeep and blasts.
- **Villages.** They stand on raised, cobbled squares. Each is laid out from its place in the world, so no two are alike.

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

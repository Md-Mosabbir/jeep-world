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
| WASD or arrows | Drive; tilt and turn the jeep in the air |
| Shift | Boost: free on the ground, uses the meter in the air |
| Shift + A or D | Roll in the air |
| Q and E | Roll left and right in the air |
| Space | Drift; with A or D in the air, roll |
| C | Jump |
| P | Back to the road, or to the last checkpoint in a race |
| Scroll button | Hold and move the mouse to look around; press once to reset |
| Esc | Menu |
| M | Sound on or off |
| F | Full screen |

All but M, F and Esc can be changed under Controls, to other keys or mouse buttons.

Touch screens get a stick and buttons. Add `?renderer=webgl` or `?quality=low` (or `medium`, `high`) to the address to force a setting.

## Friends and races

Pick a name under Friends and send the invite link. Up to 8 players share a world. Anyone in it can set up a race: choose a start and a finish on the map, and random checkpoints appear on the way.

Browsers talk straight to each other over WebRTC, so the game has no server of its own. PeerJS's free public server introduces them by friend code. To use another one, set `NEXT_PUBLIC_PEER_SERVER=host:port` when building. To try friends on one machine:

```bash
npm run peer
```

```bash
NEXT_PUBLIC_PEER_SERVER=localhost:9000 npm run dev
```

There is no TURN relay beyond PeerJS's own, so some strict networks can't connect. Friends see each other's jeeps but drive through them, and weather and time of day are each player's own.

## Layout

| Folder | What is in it |
| --- | --- |
| `src/app` | Next.js pages and styles |
| `src/components` | React: the game view and what sits over it |
| `src/game` | The engine, with no React. `start-game.ts` is the way in |
| `src/game/scene` | Everything drawn, and the frame's jobs |
| `src/game/physics`, `vehicle`, `abilities` | Rapier, the jeep, and its boost, drift and air control |
| `src/game/world` | Biomes, structures and caves |
| `src/game/net` | Friends: codes, messages and rooms |
| `src/game/race` | Courses, checkpoints and the map |
| `src/game/session.ts` | Ties friends and races to the scene |
| `src/game/audio` | Sounds, all made in code |
| `tests` | Tests for the world, the jeep, friends, races and the sounds |

Third-party credits are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

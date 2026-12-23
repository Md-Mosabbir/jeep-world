# Jeep World

An endless jeep driving game in the browser: hills, lakes, a winding road, jumps, weather, seasons and a day cycle. Next.js for the app, Three.js on WebGPU for the world, with WebGL 2 as the fallback.

Copied from the jeep scene of [Frameslice](https://github.com/Md-Mosabbir/frameslice), without its dashboard and benchmark. The Frameslice scheduler still runs the per-frame work (`packages/core`).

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
| WASD or arrows | Drive; tilt the jeep in the air |
| Shift | Boost |
| Space | Brake |
| R | Roll in the air |
| P | Autopilot |
| M | Sound on or off |
| F | Full screen |

Touch screens get a stick and buttons. Add `?renderer=webgl` or `?quality=low` (or `medium`, `high`) to the address to force a setting.

## Layout

| Folder | What is in it |
| --- | --- |
| `src/app` | Next.js pages and styles |
| `src/components` | React: the game view and what sits over it |
| `src/game` | The engine, with no React. `start-game.ts` is the way in |
| `src/game/scene` | The world, the jeep and its physics |
| `src/game/audio` | Sounds, all made in code |
| `packages` | The Frameslice scheduler and its Three.js adapter |
| `tests` | Tests for the world, the jeep and the sounds |

Third-party credits are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

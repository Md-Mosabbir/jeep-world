# Plan

Each feature is its own module with a small interface. Next.js and React own the screens; the engine in `src/game` has no React in it. Game rules stay free of Three.js and the page, so they can be tested in Node. All of it is built.

| Module | Owns | Knows nothing about |
| --- | --- | --- |
| `src/game/physics` | Rapier world, raycast jeep, terrain colliders, fixed 120 Hz step | Keys, drawing |
| `src/game/abilities` | One file each: `drift`, `air-control`, `boost` | Each other |
| `src/game/input` | Keys, touch and gamepad turned into one input state | The jeep |
| `src/game/world` | Seeded and infinite: `biomes`, `structures`, `caves` | The jeep, the network |
| `src/game/net` | Rooms, friends, player positions | Race rules |
| `src/game/race` | Start, checkpoints, finish, who is ahead | How players connect |
| `src/components` | Home screen, boost meter, race screen | Physics |

Adding a biome or a structure should mean adding one file and one line in a list.

## Worth knowing

- **Caves:** the ground is a height map, which can't have a roof. Caves need their own meshes and colliders, joined to holes in the ground.
- **Same world for everyone:** friends share a seed, so only player positions travel over the network.
- **Same page version for everyone:** raise `VERSION` in `src/game/net/protocol.ts` when messages or the shape of the world change, so old and new pages don't share a world.
- **Races are timed by each player's own browser**, so distance between players doesn't cost anyone time. It also means a modified page could cheat.

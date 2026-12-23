# Plan

Each feature is its own module with a small interface. Next.js and React own the screens; the engine in `src/game` has no React in it. Game rules stay free of Three.js and the page, so they can be tested in Node. Nothing below is built yet.

| Module | Owns | Knows nothing about |
| --- | --- | --- |
| `src/game/physics` | Rapier world, raycast jeep, terrain colliders, fixed 120 Hz step | Keys, drawing |
| `src/game/abilities` | One file each: `drift`, `air-control`, `boost` | Each other |
| `src/game/input` | Keys, touch and gamepad turned into one input state | The jeep |
| `src/game/world` | Seeded and infinite: `biomes`, `structures`, `caves` | The jeep, the network |
| `src/game/net` | Rooms, friends, player positions | Race rules |
| `src/game/race` | Point A, point B, countdown, who arrived first | How players connect |
| `src/components` | Home screen, boost meter, race screen | Physics |

Adding a biome or a structure should mean adding one file and one line in a list.

## Order

1. Rapier jeep, with spins left and right that carry real momentum, and free flight
2. Boost meter: no time limit in the air; refills over time, faster in the air and while spinning
3. Drift button
4. Home screen and controls screen
5. Biomes, then random structures, then shallow caves
6. Friends by invite code, then races from A to B

## Worth knowing

- **Caves:** the ground is a height map, which can't have a roof. Caves need their own meshes and colliders, joined to holes in the ground.
- **Same world for everyone:** friends share a seed, so only player positions travel over the network.
- **Multiplayer needs a server** to connect players. Which one is still to be chosen.

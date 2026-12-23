# Driving physics: reference and targets

Plan: replace the hand-written body in `src/game/scene/vehicle.ts` with Rapier (`@dimforge/rapier3d-compat`), using the raycast vehicle in [game_port](https://github.com/Md-Mosabbir/game_port) (`lib/rapier-raycast-vehicle.ts`) as the starting point.

The numbers come from [RocketSim](https://github.com/ZealanL/RocketSim) and [RLUtilities](https://github.com/samuelpmish/RLUtilities), community reverse-engineering of Rocket League, not official values. 1 uu = 1 cm.

| Part | Reference | Target here |
| --- | --- | --- |
| Drift grip | Sideways grip falls to 10% at full slide | Same |
| Drift button | Ramps up in 0.2 s, releases in 0.5 s, never brakes | Same |
| Drift steering | About 1.6x normal lock at 1000 uu/s, 2.2x at 1500 | Same idea, scaled to our speeds |
| Air pitch, yaw, roll | 12.5, 9.1, 38 rad/s² | Same, both roll directions |
| Air damping | 2.9, 1.9, 4.8 per second; pitch and yaw damping fade with input | Same |
| Top spin | 5.5 rad/s | Same, tune by feel |
| Boost use | 33% of the tank per second | Same |
| Boost refill | None in the normal game | Over time; faster in the air and while spinning |
| Physics step | 120 Hz | 120 Hz |

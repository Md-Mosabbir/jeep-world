/**
 * Bruno Simon's fog from folio-2025 (Fog.js, MIT, see THIRD_PARTY_NOTICES.md):
 * two colours blended across the screen from one corner to the other, over a
 * distance that changes with the time of day. His background is the same
 * blend, so far land melts into it.
 *
 * Ours: his far camera has no horizon. Our sky fades into the fog just above it.
 */
import type { Node } from 'three/webgpu';
import { distance, mix, positionWorld, renderGroup, smoothstep, uniform, vec2, viewportUV } from 'three/tsl';
import type { DayCycle } from './daycycle';

/** His largest far ratio: the end of what is loaded. */
const FARTHEST = 1.25;

export class Fog {
  readonly near = uniform(0).setGroup(renderGroup);
  readonly far = uniform(1).setGroup(renderGroup);
  /** His blend from the top left corner (0, 0). */
  readonly color: Node<'vec3'>;
  readonly factor: Node<'float'>;

  constructor(
    private readonly cycle: DayCycle,
    /** How far there is land to see, in metres. */
    private readonly reach: number,
    /** The driver's camera. The minimap's own one is so high up that all would be fog. */
    eye: Node<'vec3'>,
  ) {
    const across = vec2(viewportUV.xy).length().smoothstep(0, 1);
    this.color = mix(cycle.fog, cycle.fogB, across) as unknown as Node<'vec3'>;
    this.factor = smoothstep(this.near, this.far, distance(positionWorld, eye)) as unknown as Node<'float'>;
    this.update();
  }

  /** Every frame, after the time of day moved. */
  update(): void {
    this.near.value = (this.cycle.fogNear / FARTHEST) * this.reach;
    this.far.value = (this.cycle.fogFar / FARTHEST) * this.reach;
  }
}

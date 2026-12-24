import { Group, MeshBasicMaterial } from 'three/webgpu';
import { float, vec3 } from 'three/tsl';
import type { Solid } from '../../src/game/physics/physics-world';
import { ChunkField, type Chunk } from '../../src/game/scene/chunks';
import type { ShadingContext } from '../../src/game/scene/foliage';
import { Landmarks } from '../../src/game/scene/landmarks';
import { readModels } from '../../src/game/scene/models';
import { Props } from '../../src/game/scene/props';
import { SiteField } from '../../src/game/scene/site-field';
import type { World } from '../../src/game/scene/terrain';
import { plantFile } from './plant-file';

export const shading: ShadingContext = { lightDir: vec3(0, 1, 0), fogFactor: float(0), fogColor: vec3(1), bounceColor: vec3(0) };

/** Everything that stands on the ground, as the page puts it there, without drawing it. */
export async function furnish(world: World, addSolid: (s: Solid) => () => void, density = 1, maxChunks = 60) {
  const group = new Group();
  const props = new Props(world, group, { maxChunks, density, models: await readModels(plantFile(), null, null), shadows: false, shading, night: float(0), addSolid });
  const landmarks = new Landmarks(world, props.kit, group, float(0), addSolid);
  const sites = new SiteField(world, props.kit, group, shading, false, addSolid);
  return {
    props,
    landmarks,
    sites,
    place(c: Chunk) {
      props.place(c);
      landmarks.place(c);
      sites.place(c);
    },
    release(c: Chunk) {
      sites.release(c);
      props.release(c);
      landmarks.release(c);
    },
  };
}

export const chunkAt = (cx: number, cz: number): Chunk => ({ cx, cz, key: `${cx},${cz}`, mesh: null, propsPlaced: false, landmarksPlaced: false, snow: 0 });

export const fieldOf = (world: World, radius: number, segments: number, near = segments) => new ChunkField(world, new Group(), new MeshBasicMaterial(), radius, segments, near);

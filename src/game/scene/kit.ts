import { InstancePool, moreNode, placeNode } from "./instance-pool";
import { KindTable } from "./kind-table";
/**
 * The prop kit: everything in the world that is not a tree, a bush, Bruno's
 * white flowers or a rock. Basalt column clusters, rail fences and lamps along
 * the road, logs and stumps at the forest edge, hay bales, an empty campsite,
 * standing stones, a little windmill, mushrooms and coloured flower patches.
 * Nothing alive: no animals, no people (Md's rule).
 *
 * Each kind is one small mesh built here from boxes, prisms and balls, with
 * its colours baked into the vertices, drawn as one instanced pool through
 * Bruno's MeshDefaultMaterial port (so it gets his light, coloured shadows and
 * our fog). Flowers sway in his wind; windmill sails turn with it; lamps and
 * the camp's embers glow at night.
 *
 * Like the trees, a chunk borrows slots when the "props" job scatters it and
 * gives them back when the chunk is dropped.
 */
import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  IcosahedronGeometry,
  SphereGeometry,
  TorusGeometry,
  type Group,
  type Node,
} from "three/webgpu";
import {
  Fn,
  If,
  attribute,
  cos,
  normalLocal,
  positionLocal,
  sin,
  varying,
  vec3,
} from "three/tsl";
import { Builder, at } from "./builder";
import { PLANTS, PLANT_KINDS, type PlantKind, type PlantSpec } from "../world/plants";
import type { Models } from "./models";
import type { Town } from "./town";
import { plantCells, plantMaterial } from "./plant-material";
import { MARKET, STRUCTURES, STRUCTURE_KINDS, WINDMILL, type StructureKind } from "../world/structures";
import { PIECES, PIECE_KINDS, type PieceKind } from "../world/pieces";
import { blueprintGeometry, blueprintSteps, type Blueprint } from "../world/blueprint";
import { APRONS, type Aproned } from "../world/grounds";
import {
  defaultMaterial,
  type ShadingContext,
  type Wind,
} from "./foliage";
import { linear } from "./palette";
import { skinned } from "./skins";
import { isTaken, settle, takenBy } from "./footing";
import { hash2, type World } from "./terrain";
import type { Biome } from "../world/biomes";
import {
  CAMERA_STEP,
  RAMP_HALF_WIDTH,
  RAMP_HEIGHT,
  RAMP_LENGTH,
  RAMP_STEP,
  cameraZ,
  featuresIn,
  rampZ,
} from "./road";

import { Matrix4, Quaternion, Vector3 } from "three/webgpu";
import { baleGeometry } from "./bale";
import { MOWN_EVERY } from "./terrain";

export { Builder, at };

type RGB = readonly [number, number, number];
const C = (hex: number): RGB => linear(hex);

// ------------------------------------------------------------------ builder

/** A tiny seeded random for building shapes (not for placement, which uses hash2 on world cells). */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ colours

const WOOD = C(0x9a6b45);
const WOOD_DARK = C(0x6e4a2f);
const WOOD_CUT = C(0xe3c48f);
const MOSS = C(0x8f9d45);
const STONE = C(0xb3a898);
const STONE_DARK = C(0x9a9184);
const TENT = C(0xe8743f);
const TENT_DOOR = C(0x8c3d22);
const EMBER = C(0xff9a3c);
const LAMP = C(0xffd27a);
const IRON = C(0x3a3a3c);
const WALL = C(0xf1e7d4);
const ROOF = C(0xc8553d);
const SAIL = C(0xf6efdf);
const BENCH = C(0xb5703f);
const BENCH_TOP = C(0xc9864f);
const BRICKS = [C(0xb5523b), C(0xc4634a), C(0xa3462f)];
const CRATE = C(0xd8352a);
const BAND = C(0xffc32e);
const CONE = C(0xff7a1a);
const WHITE = C(0xfbf7ef);
const MOON = C(0xffe28a);
const LANTERNS = [
  C(0xff6b6b),
  C(0xffb347),
  C(0xffe066),
  C(0x7bd389),
  C(0x6ec6ff),
  C(0xc792ea),
];
const AWNING = C(0xe2483d);
const COOKIE = C(0xc98c4a);
const CHIP = C(0x4a2c1d);
const TURBINE = C(0xf4f2ee);
const TURBINE_SHADE = C(0xd9d6d0);
const STRIPE = C(0xd8352a);
const CONCRETE_DARK = C(0x9d978c);
const STEEL = C(0x6d7178);
const SIGN = C(0xfbf7ef);
const INK = C(0x222222);

// ------------------------------------------------------------------ shapes

/** One 2.5 m length of rail fence along local z: two posts, two rails. */
export function fenceGeometry(): BufferGeometry {
  const b = new Builder("planks");
  for (const z of [-1.25, 1.25])
    b.add(
      new BoxGeometry(0.16, 2.3, 0.16),
      at(0, 0, z, 0.04, 0, 0.03),
      WOOD_DARK,
      { top: WOOD_CUT },
    );
  b.add(new BoxGeometry(0.08, 0.12, 2.7), at(0.04, 0.95, 0, 0, 0, 0.02), WOOD);
  b.add(new BoxGeometry(0.08, 0.12, 2.7), at(0.04, 0.5, 0, 0.03), WOOD);
  return b.build();
}

/** A fallen log lying along x, with pale cut ends, and a short branch stub. */
export function logGeometry(): BufferGeometry {
  const b = new Builder();
  const g = new CylinderGeometry(0.28, 0.32, 2.6, 14);
  b.add(g, at(0, 0.22, 0, 0, 0, Math.PI / 2), WOOD_DARK, { top: WOOD_CUT });
  // The cut faces point along x after the turn; paint them by hand.
  b.add(
    new CylinderGeometry(0.27, 0.27, 0.02, 14),
    at(1.3, 0.22, 0, 0, 0, Math.PI / 2),
    WOOD_CUT,
  );
  b.add(
    new CylinderGeometry(0.31, 0.31, 0.02, 14),
    at(-1.3, 0.22, 0, 0, 0, Math.PI / 2),
    WOOD_CUT,
  );
  b.add(
    new CylinderGeometry(0.05, 0.08, 0.5, 9),
    at(0.3, 0.55, 0.1, 0.5, 0, -0.3),
    WOOD_DARK,
  );
  return b.build();
}

/** A tree stump with a few roots and a pale top. */
export function stumpGeometry(): BufferGeometry {
  const b = new Builder();
  b.add(new CylinderGeometry(0.38, 0.48, 1.0, 14), at(0, 0.05, 0), WOOD_DARK, {
    top: WOOD_CUT,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    b.add(
      new BoxGeometry(0.16, 0.2, 0.6),
      at(
        Math.cos(a) * 0.45,
        -0.02,
        Math.sin(a) * 0.45,
        0,
        -a + Math.PI / 2,
        0.25,
      ),
      WOOD_DARK,
    );
  }
  return b.build();
}

/** An empty campsite: a tent, a ring of stones round glowing embers, firewood, a crate. */
export function campGeometry(): BufferGeometry {
  const b = new Builder();
  // Tent: a triangular prism along z, a flat side down.
  b.add(
    new CylinderGeometry(1.3, 1.3, 2.6, 3),
    at(0, 0.62, 0, Math.PI / 2, Math.PI, 0),
    TENT,
    { top: TENT },
  );
  b.add(
    new CylinderGeometry(0.5, 0.5, 0.02, 3),
    at(0, 0.3, 1.31, Math.PI / 2, Math.PI, 0),
    TENT_DOOR,
  );
  b.add(new BoxGeometry(0.06, 0.06, 3.2), at(0, 1.92, 0), WOOD_DARK);
  // Fire ring.
  const fx = 0.4;
  const fz = 3.2;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.add(
      new DodecahedronGeometry(0.2, 0),
      at(
        fx + Math.cos(a) * 0.7,
        0.08,
        fz + Math.sin(a) * 0.7,
        a,
        a * 2,
        0,
        1,
        0.75,
        1,
      ),
      i % 2 ? STONE : STONE_DARK,
    );
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.add(
      new CylinderGeometry(0.06, 0.07, 0.9, 9),
      at(fx + Math.cos(a) * 0.15, 0.2, fz + Math.sin(a) * 0.15, 0, -a, 1.1),
      WOOD_DARK,
    );
  }
  b.add(
    new IcosahedronGeometry(0.28, 2),
    at(fx, 0.12, fz, 0, 0, 0, 1, 0.6, 1),
    EMBER,
    { glow: 1 },
  );
  // Firewood stack and a crate.
  for (let i = 0; i < 5; i++)
    b.add(
      new CylinderGeometry(0.11, 0.11, 1.1, 10),
      at(
        -1.9,
        0.12 + (i > 2 ? 0.2 : 0),
        1.4 + (i % 3) * 0.23 + (i > 2 ? 0.11 : 0),
        Math.PI / 2,
        0,
        0,
      ),
      WOOD,
      { top: WOOD_CUT },
    );
  b.add(new BoxGeometry(0.7, 0.6, 0.7), at(2.0, 0.3, 1.6, 0, 0.4, 0), WOOD, {
    top: WOOD_CUT,
  });
  return b.build();
}

/** A lamp post: dark iron, a crossbar, a lantern that glows at night. */
export function lampGeometry(): BufferGeometry {
  const b = new Builder();
  b.add(new CylinderGeometry(0.07, 0.1, 3.8, 10), at(0, 1.4, 0), IRON);
  b.add(new BoxGeometry(0.07, 0.07, 0.8), at(0, 3.2, 0.35), IRON);
  b.add(new BoxGeometry(0.34, 0.42, 0.34), at(0, 2.88, 0.7), LAMP, { glow: 1 });
  b.add(
    new ConeGeometry(0.3, 0.22, 4),
    at(0, 3.2, 0.7, 0, Math.PI / 4, 0),
    IRON,
  );
  return b.build();
}

/** Standing stones: two uprights with a lintel, and three more in a broken ring. */
export function stonesGeometry(): BufferGeometry {
  const b = new Builder("rock");
  const r = seeded(77);
  b.add(new BoxGeometry(0.8, 3.4, 0.6), at(-0.9, 1.2, 0, 0, 0, 0.03), STONE, {
    top: MOSS,
  });
  b.add(new BoxGeometry(0.8, 3.2, 0.6), at(0.9, 1.1, 0, 0, 0, -0.02), STONE, {
    top: MOSS,
  });
  b.add(
    new BoxGeometry(2.9, 0.6, 0.7),
    at(0, 3.0, 0, 0, 0.03, 0.02),
    STONE_DARK,
    { top: MOSS },
  );
  for (let i = 0; i < 3; i++) {
    const a = 1.2 + i * 1.3;
    const h = 1.6 + r() * 1.4;
    b.add(
      new BoxGeometry(0.7, h, 0.5),
      at(
        Math.cos(a) * 4,
        h / 2 - 0.6,
        Math.sin(a) * 4,
        (r() - 0.5) * 0.2,
        -a,
        (r() - 0.5) * 0.25,
      ),
      i % 2 ? STONE_DARK : STONE,
      { top: MOSS },
    );
  }
  // One fallen.
  b.add(
    new BoxGeometry(2.2, 0.55, 0.6),
    at(-3.4, 0.15, -2.2, 0, 0.7, 0.05),
    STONE_DARK,
    { top: MOSS },
  );
  return b.build();
}

/** Bales lie this far apart along a cut strip (m), and this many strips out from the road have them. */
const BALE_STEP = 11;
const BALE_ROWS = 6;

/** The hub of the windmill's sails in its own space (sails turn about local z there). */
export const WINDMILL_HUB = [0, 6.1, 1.75] as const;

/** A little windmill: a tapered round tower, a red cap, four sails that turn. */
export function windmillGeometry(): BufferGeometry {
  const b = new Builder();
  b.add(new CylinderGeometry(0.95, 1.35, 6.6, 18), at(0, 2.5, 0), WALL);
  b.add(new ConeGeometry(1.25, 1.6, 18), at(0, 6.6, 0), ROOF);
  b.add(new BoxGeometry(0.6, 1.0, 0.1), at(0, 0.5, 1.25, -0.08), WOOD_DARK);
  b.add(
    new BoxGeometry(0.4, 0.5, 0.1),
    at(0.6, 3.6, 1.06, -0.08, 0.35),
    WOOD_DARK,
  );
  const [hx, hy, hz] = WINDMILL_HUB;
  b.add(
    new CylinderGeometry(0.22, 0.22, 0.5, 14),
    at(hx, hy, hz, Math.PI / 2),
    WOOD_DARK,
    { spin: 1 },
  );
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    b.add(
      new BoxGeometry(0.1, 3.4, 0.08),
      at(hx + ux * 1.7, hy + uy * 1.7, hz + 0.18, 0, 0, a - Math.PI / 2),
      WOOD,
      { spin: 1 },
    );
    // The sail sits to one side of its spar.
    const px = -uy * 0.38;
    const py = ux * 0.38;
    b.add(
      new BoxGeometry(0.62, 2.6, 0.04),
      at(
        hx + ux * 2.0 + px,
        hy + uy * 2.0 + py,
        hz + 0.22,
        0,
        0,
        a - Math.PI / 2,
      ),
      SAIL,
      { spin: 1 },
    );
  }
  return b.build();
}

/** The hub of the wind pump's wheel. */
export const PUMP_HUB = [0, 9.6, 0.5] as const;

/**
 * A farm's wind pump: a steel tower, a wheel of many sails and a red tail, and
 * the trough it fills. After Too Close (MIT-0, src/views/land/farm.ts), with
 * fatter legs and sails.
 */
export function windPumpGeometry(): BufferGeometry {
  const b = new Builder();
  const steel = C(0x7f8ea0);
  const pale = C(0xdfe8ee);
  const red = C(0xd8352a);
  const [hx, hy, hz] = PUMP_HUB;
  const wide = (y: number) => 1.2 - (y / hy) * 1;
  /** A bar between two points. */
  const bar = (p: readonly [number, number, number], q: readonly [number, number, number], r: number, colour: RGB) => {
    const d = new Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    const long = d.length();
    const m = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()));
    m.setPosition((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2);
    b.add(new CylinderGeometry(r, r, long, 8), m, colour);
  };
  const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const;
  const levels = [0, 3.4, 6.5, hy - 0.2];
  corners.forEach(([sx, sz], i) => {
    const [nx, nz] = corners[(i + 1) % 4]!;
    bar([sx * wide(-0.5), -0.5, sz * wide(-0.5)], [sx * wide(hy - 0.2), hy - 0.2, sz * wide(hy - 0.2)], 0.1, steel);
    for (let k = 0; k < 3; k++) {
      const [lo, hi] = [levels[k]!, levels[k + 1]!];
      if (k < 2) bar([sx * wide(hi), hi, sz * wide(hi)], [nx * wide(hi), hi, nz * wide(hi)], 0.06, steel);
      if (k < 2) bar([sx * wide(lo), lo, sz * wide(lo)], [nx * wide(hi), hi, nz * wide(hi)], 0.045, steel);
    }
  });
  b.add(new CylinderGeometry(0.24, 0.24, 1.5, 12), at(hx, hy, hz - 0.65, Math.PI / 2), steel);
  b.add(new CylinderGeometry(0.34, 0.34, 0.3, 14), at(hx, hy, hz + 0.1, Math.PI / 2), red, { spin: 1 });
  const sails = 12;
  for (let i = 0; i < sails; i++) {
    const a = (i / sails) * Math.PI * 2;
    // Each sail is a flat paddle, a little turned to the wind.
    const m = at(hx, hy, hz + 0.1, 0, 0, a).multiply(at(0, 1.12, 0, 0, 0.42, 0));
    b.add(new BoxGeometry(0.52, 1.35, 0.07), m, i % 3 ? pale : red, { spin: 1 });
  }
  // The tail that keeps it to the wind.
  bar([0, hy, hz - 1.2], [0, hy, hz - 2.4], 0.06, steel);
  b.add(new BoxGeometry(0.1, 1.05, 1.3), at(0, hy + 0.1, hz - 2.8), red);
  // The trough.
  b.add(new CylinderGeometry(1.05, 1.05, 1.1, 18), at(2.3, 0.15, 0.5), pale);
  b.add(new CylinderGeometry(0.92, 0.92, 0.04, 18), at(2.3, 0.71, 0.5), C(0x3fa9c9));
  return b.build(true);
}

/** A park bench (his Benches): slatted seat and back on dark iron legs. */
export function benchGeometry(): BufferGeometry {
  const b = new Builder("planks");
  for (const x of [-0.85, 0.85]) {
    b.add(new BoxGeometry(0.08, 0.48, 0.5), at(x, 0.24, 0), IRON);
    b.add(new BoxGeometry(0.08, 0.6, 0.08), at(x, 0.72, -0.24, -0.2), IRON);
  }
  for (let i = 0; i < 3; i++)
    b.add(
      new BoxGeometry(2.0, 0.05, 0.13),
      at(0, 0.5, -0.17 + i * 0.16),
      BENCH,
      { top: BENCH_TOP },
    );
  for (let i = 0; i < 2; i++)
    b.add(
      new BoxGeometry(2.0, 0.13, 0.05),
      at(0, 0.72 + i * 0.2, -0.27 - i * 0.04, -0.2),
      BENCH,
    );
  return b.build();
}

/** A pile of bricks (his Bricks): a half-built wall and a few spilled on the grass. */
export function bricksGeometry(): BufferGeometry {
  const b = new Builder("stone");
  const r = seeded(41);
  const bw = 0.44;
  for (let row = 0; row < 5; row++) {
    const n = 6 - Math.floor(row * 1.1);
    for (let i = 0; i < n; i++) {
      const x = (i - n / 2 + 0.5) * (bw + 0.02) + (row % 2 ? bw / 2 : 0) - 0.4;
      b.add(
        new BoxGeometry(bw, 0.2, 0.22),
        at(x, 0.1 + row * 0.21, 0, 0, (r() - 0.5) * 0.05),
        BRICKS[Math.floor(r() * BRICKS.length)]!,
      );
    }
  }
  for (let i = 0; i < 6; i++) {
    b.add(
      new BoxGeometry(bw, 0.2, 0.22),
      at(
        0.6 + r() * 1.6,
        0.1,
        0.5 + r() * 1.2,
        (r() - 0.5) * 0.3,
        r() * 6,
        r() < 0.3 ? Math.PI / 2 : 0,
      ),
      BRICKS[i % BRICKS.length]!,
    );
  }
  return b.build();
}

/** His explosive crates: a red stack with yellow bands, one fallen off. */
export function cratesGeometry(): BufferGeometry {
  const b = new Builder("planks");
  const crate = (x: number, y: number, z: number, ry: number, rz = 0) => {
    b.add(new BoxGeometry(0.8, 0.8, 0.8), at(x, y, z, 0, ry, rz), CRATE, {
      top: CRATE,
    });
    b.add(
      new BoxGeometry(0.84, 0.14, 0.84),
      at(x, y + 0.2, z, 0, ry, rz),
      BAND,
    );
    b.add(
      new BoxGeometry(0.84, 0.14, 0.84),
      at(x, y - 0.2, z, 0, ry, rz),
      BAND,
    );
  };
  crate(0, 0.4, 0, 0.1);
  crate(0.86, 0.4, 0.1, -0.15);
  crate(0.4, 1.2, 0.05, 0.4);
  crate(-1.1, 0.35, 0.9, 0.9, 0.4);
  return b.build();
}

/** Traffic cones (his Circuit area) around a slalom. */
export function conesGeometry(): BufferGeometry {
  const b = new Builder();
  for (let i = 0; i < 6; i++) {
    const x = (i % 2 ? 1 : -1) * 0.9;
    const z = i * 1.5 - 3.7;
    const fallen = i === 3;
    b.add(new BoxGeometry(0.46, 0.05, 0.46), at(x, 0.025, z), CONE);
    b.add(
      new ConeGeometry(0.17, 0.6, 14),
      at(
        x,
        fallen ? 0.17 : 0.33,
        z,
        fallen ? Math.PI / 2 : 0,
        0,
        fallen ? 0.3 : 0,
      ),
      CONE,
    );
    b.add(
      new CylinderGeometry(0.105, 0.125, 0.09, 14),
      at(
        x,
        fallen ? 0.17 : 0.32,
        z,
        fallen ? Math.PI / 2 : 0,
        0,
        fallen ? 0.3 : 0,
      ),
      WHITE,
    );
  }
  return b.build();
}

/** His Toilet area's joke: a lone wooden outhouse with a moon cut in the door. */
export function outhouseGeometry(): BufferGeometry {
  const b = new Builder("planks");
  b.add(new BoxGeometry(1.2, 2.1, 1.2), at(0, 1.05, 0), WOOD, {
    top: WOOD_CUT,
  });
  b.add(new BoxGeometry(1.5, 0.1, 1.5), at(0, 2.22, 0, 0.12), ROOF);
  b.add(new BoxGeometry(0.8, 1.7, 0.05), at(0, 0.9, 0.62), WOOD_DARK);
  b.add(
    new TorusGeometry(0.11, 0.035, 8, 16, Math.PI * 1.3),
    at(0, 1.5, 0.65, 0, 0, 0.6),
    MOON,
    { glow: 1 },
  );
  b.add(new BoxGeometry(0.06, 0.06, 0.08), at(0.3, 0.95, 0.66), IRON);
  return b.build();
}

/** His Lanterns: a string of paper lanterns between two posts, glowing at night. */
export function lanternsGeometry(): BufferGeometry {
  const b = new Builder();
  const span = 6;
  for (const x of [-span / 2, span / 2])
    b.add(new CylinderGeometry(0.07, 0.09, 4.2, 10), at(x, 1.2, 0), WOOD_DARK);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / (n + 1);
    const x = -span / 2 + t * span;
    const y = 3.1 - Math.sin(t * Math.PI) * 0.55;
    const next = -span / 2 + ((i + 2) / (n + 1)) * span;
    if (i < n - 1)
      b.add(
        new BoxGeometry(span / (n + 1), 0.02, 0.02),
        at((x + next) / 2, y + 0.18, 0),
        IRON,
      );
    b.add(new BoxGeometry(0.02, 0.18, 0.02), at(x, y + 0.08, 0), IRON);
    b.add(
      new SphereGeometry(0.16, 14, 9),
      at(x, y - 0.1, 0, 0, 0, 0, 1, 1.3, 1),
      LANTERNS[i % LANTERNS.length]!,
      { glow: 1 },
    );
  }
  b.add(
    new BoxGeometry(span * 0.14, 0.02, 0.02),
    at(-span / 2 + span * 0.07, 2.98, 0),
    IRON,
  );
  b.add(
    new BoxGeometry(span * 0.14, 0.02, 0.02),
    at(span / 2 - span * 0.07, 2.98, 0),
    IRON,
  );
  return b.build();
}

/** His Cookie area: a little stand with a striped awning and a giant cookie on top. */
export function standGeometry(): BufferGeometry {
  const b = new Builder("planks");
  b.add(new BoxGeometry(2.2, 1.0, 1.0), at(0, 0.5, 0), WOOD, { top: WOOD_CUT });
  b.add(new BoxGeometry(2.3, 0.08, 1.1), at(0, 1.02, 0), WOOD_DARK);
  for (const x of [-1.05, 1.05])
    b.add(new BoxGeometry(0.1, 2.4, 0.1), at(x, 1.2, -0.45), WOOD_DARK);
  for (let i = 0; i < 6; i++)
    b.add(
      new BoxGeometry(2.4 / 6, 0.06, 1.4),
      at(-1.2 + (i + 0.5) * (2.4 / 6), 2.35, 0.15, 0.28),
      i % 2 ? WHITE : AWNING,
    );
  // The sign: a giant cookie with chips.
  b.add(
    new CylinderGeometry(0.55, 0.55, 0.12, 22),
    at(0, 3.0, -0.45, Math.PI / 2),
    COOKIE,
    { top: COOKIE },
  );
  const r = seeded(5);
  for (let i = 0; i < 7; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * 0.4;
    b.add(
      new BoxGeometry(0.08, 0.08, 0.05),
      at(Math.cos(a) * d, 3.0 + Math.sin(a) * d, -0.38, 0, 0, a),
      CHIP,
    );
  }
  // A plate of cookies on the counter.
  for (let i = 0; i < 4; i++)
    b.add(
      new CylinderGeometry(0.11, 0.11, 0.04, 14),
      at(-0.5 + i * 0.3, 1.1 + (i === 1 ? 0.04 : 0), 0.1),
      COOKIE,
    );
  return b.build();
}

// ------------------------------------------------------------------ landmarks (ours)

/** Where a turbine's rotor turns, in its own space. */
export const TURBINE_HUB = [0, 24, 1.9] as const;

/** A wind turbine: tapered white tower, nacelle, three long blades that turn with the wind. */
export function turbineGeometry(): BufferGeometry {
  const b = new Builder();
  b.add(new CylinderGeometry(0.5, 0.95, 24, 22), at(0, 12, 0), TURBINE);
  b.add(new CylinderGeometry(1.4, 1.6, 0.5, 22), at(0, 0.1, 0), CONCRETE_DARK);
  b.add(new BoxGeometry(1.2, 1.2, 3.2), at(0, 24, 0.1), TURBINE_SHADE);
  const [hx, hy, hz] = TURBINE_HUB;
  b.add(
    new ConeGeometry(0.55, 1.0, 18),
    at(hx, hy, hz + 0.25, Math.PI / 2),
    TURBINE,
    { spin: 1 },
  );
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    // A blade: a flat four-sided cone, root at the hub, tip outwards, with a red tip.
    b.add(
      new ConeGeometry(0.42, 10, 4),
      at(hx + ux * 5.4, hy + uy * 5.4, hz, 0, 0, a - Math.PI / 2, 1, 1, 0.3),
      TURBINE,
      { spin: 1 },
    );
    b.add(
      new ConeGeometry(0.1, 0.9, 4),
      at(
        hx + ux * 10.05,
        hy + uy * 10.05,
        hz,
        0,
        0,
        a - Math.PI / 2,
        1,
        1,
        0.3,
      ),
      STRIPE,
      { spin: 1 },
    );
  }
  return b.build();
}

/** Height of a lighthouse's lantern above its base, for the beam. */
export const LANTERN_Y = 13.2;

/** A lighthouse: red and white bands on a rocky base, a lantern that lights up at night. */
export function lighthouseGeometry(): BufferGeometry {
  const b = new Builder("plaster");
  const r = seeded(41);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + r();
    b.add(
      new DodecahedronGeometry(0.9 + r() * 0.6, 0),
      at(Math.cos(a) * 2.3, 0.3, Math.sin(a) * 2.3, r(), r(), r()),
      STONE,
      { top: STONE_DARK },
    );
  }
  const bands = 4;
  for (let i = 0; i < bands; i++) {
    const r0 = 1.75 - (i / bands) * 0.6;
    const r1 = 1.75 - ((i + 1) / bands) * 0.6;
    b.add(
      new CylinderGeometry(r1, r0, 3, 26),
      at(0, 1.5 + i * 3, 0),
      i % 2 ? WHITE : STRIPE,
    );
  }
  b.add(new BoxGeometry(0.8, 1.5, 0.2), at(0, 0.75, 1.72), WOOD_DARK);
  b.add(new CylinderGeometry(1.6, 1.6, 0.25, 26), at(0, 12.2, 0), IRON);
  b.add(new CylinderGeometry(0.85, 0.85, 1.5, 18), at(0, LANTERN_Y, 0), LAMP, {
    glow: 1,
  });
  b.add(new ConeGeometry(1.15, 1.2, 26), at(0, 14.5, 0), STRIPE);
  b.add(new SphereGeometry(0.18, 14, 9), at(0, 15.2, 0), IRON);
  return b.build();
}

/** A wooden jump ramp across the middle of the road, rising along local +z (see road.ts for its size). */
export function rampGeometry(
  length: number,
  height: number,
  halfWidth: number,
): BufferGeometry {
  const b = new Builder("planks");
  const slope = Math.atan2(height, length);
  const deck = Math.hypot(length, height);
  const planks = 6;
  const t = 0.14;
  for (let i = 0; i < planks; i++) {
    const s = (i + 0.5) / planks;
    b.add(
      new BoxGeometry(halfWidth * 2, t, deck / planks - 0.03),
      at(0, height * s - t / 2 / Math.cos(slope), length * s, -slope),
      i % 2 ? WOOD : BENCH_TOP,
    );
  }
  // Yellow rails down both sides, the back wall and two legs.
  for (const x of [-halfWidth - 0.06, halfWidth + 0.06]) {
    b.add(
      new BoxGeometry(0.14, 0.22, deck),
      at(x, height / 2 + 0.02, length / 2, -slope),
      BAND,
    );
    b.add(
      new BoxGeometry(0.16, height * 0.5, 0.16),
      at(x * 0.7, height * 0.25, length * 0.5),
      WOOD_DARK,
    );
  }
  b.add(
    new BoxGeometry(halfWidth * 2, height, 0.14),
    at(0, height / 2, length - 0.07),
    WOOD_DARK,
  );
  // Black and yellow stripes along the top edge, so the end shows from the road.
  for (let i = 0; i < 8; i++) {
    b.add(
      new BoxGeometry((halfWidth * 2) / 8, 0.08, 0.3),
      at(
        -halfWidth + (i + 0.5) * ((halfWidth * 2) / 8),
        height + 0.01,
        length - 0.2,
        -slope,
      ),
      i % 2 ? INK : BAND,
    );
  }
  return b.build();
}

/** Seven-segment digit made of boxes, facing local -z (towards a driver coming along +z). */
function digit(
  b: Builder,
  d: number,
  cx: number,
  cy: number,
  z: number,
  h: number,
  colour: RGB,
): void {
  const segs: Record<number, string> = { 0: "abcdef", 6: "acdefg" };
  const w = h * 0.55;
  const t = h * 0.14;
  // Seen from -z, the driver's right is -x.
  const right = -1;
  const parts: Record<string, [number, number, number, number]> = {
    a: [0, h / 2, w, t],
    d: [0, -h / 2, w, t],
    g: [0, 0, w, t],
    b: [(right * w) / 2, h / 4, t, h / 2],
    c: [(right * w) / 2, -h / 4, t, h / 2],
    f: [(-right * w) / 2, h / 4, t, h / 2],
    e: [(-right * w) / 2, -h / 4, t, h / 2],
  };
  for (const ch of segs[d] ?? "") {
    const [x, y, sw, sh] = parts[ch]!;
    b.add(new BoxGeometry(sw, sh, 0.03), at(cx + x, cy + y, z), colour);
  }
}

/** Where the camera housing hangs on a gantry, in its own space (for the flash). */
export const SPEEDCAM_LENS = [-1.4, 5.45, -0.55] as const;

/** A speed camera gantry over the road: two posts, a beam, a camera box and a 60 sign. */
export function gantryGeometry(): BufferGeometry {
  const b = new Builder();
  for (const x of [-5.8, 5.8]) {
    // Long enough to reach the ground beside the road where it falls away.
    b.add(new CylinderGeometry(0.16, 0.22, 9.4, 14), at(x, 1.7, 0), STEEL);
  }
  b.add(new BoxGeometry(12, 0.4, 0.4), at(0, 6.1, 0), STEEL);
  // The camera: a box hanging under the beam, lens towards oncoming cars.
  b.add(new BoxGeometry(0.1, 0.35, 0.1), at(SPEEDCAM_LENS[0], 5.75, 0), STEEL);
  b.add(
    new BoxGeometry(0.55, 0.45, 0.95),
    at(SPEEDCAM_LENS[0], SPEEDCAM_LENS[1], -0.1),
    BAND,
  );
  b.add(
    new CylinderGeometry(0.14, 0.14, 0.12, 18),
    at(
      SPEEDCAM_LENS[0],
      SPEEDCAM_LENS[1],
      SPEEDCAM_LENS[2] - 0.04,
      Math.PI / 2,
    ),
    INK,
  );
  // The 60 sign on the beam, facing the driver.
  const sx = 2.2;
  const sy = 6.1;
  b.add(
    new CylinderGeometry(0.62, 0.62, 0.06, 20),
    at(sx, sy, -0.24, Math.PI / 2),
    SIGN,
  );
  b.add(new TorusGeometry(0.54, 0.07, 8, 28), at(sx, sy, -0.29), STRIPE);
  digit(b, 6, sx + 0.17, sy, -0.29, 0.42, INK);
  digit(b, 0, sx - 0.17, sy, -0.29, 0.42, INK);
  return b.build();
}

// ------------------------------------------------------------------ the kit

export const KIT_KINDS = [
  "fence",
  "log",
  "stump",
  "hay",
  "camp",
  "lamp",
  "stones",
  "windmill",
  "windPump",
  "bench",
  "bricks",
  "crates",
  "cones",
  "outhouse",
  "lanterns",
  "stand",
  "turbine",
  "lighthouse",
  "ramp",
  "gantry",
] as const;
/** The fun spots near the road, in the spirit of the objects in Bruno's folio. */
export const FUN_KINDS = [
  "bench",
  "bricks",
  "crates",
  "cones",
  "outhouse",
  "lanterns",
  "stand",
] as const satisfies readonly KitKind[];
export type KitKind = (typeof KIT_KINDS)[number] | PlantKind | StructureKind | PieceKind;
/** Biome plants and structures, made from blueprints (see src/game/world). */
export const ALL_KINDS: readonly KitKind[] = [...KIT_KINDS, ...PLANT_KINDS, ...STRUCTURE_KINDS, ...PIECE_KINDS];
/** The kinds the "landmarks" job places (see planLandmarks); the "props" job places the rest. */
export const LANDMARK_KINDS = [
  "turbine",
  "lighthouse",
  "ramp",
  "gantry",
] as const satisfies readonly KitKind[];
export type LandmarkKind = (typeof LANDMARK_KINDS)[number];

interface KindSpec {
  /** Built here, or a downloaded plant. */
  geometry?: (town: Town | null) => BufferGeometry;
  /** Or built from this, which can be done a part at a time. */
  plan?: Blueprint;
  /** The piece of ground it stands on. */
  apron?: Blueprint;
  plant?: PlantSpec;
  /** Instances per chunk the pool is sized for. */
  perChunk: number;
  /** Its `spin` vertices turn about this point (in its own space) around local z, at `rate` x the wind's clock. */
  spins?: { hub: readonly [number, number, number]; rate: number };
  /** Whether its `glow` only shows at night (lamps, embers) or always. */
  glowAtNight?: boolean;
  /** Its glowing parts shine a little by day too, brighter at night (the glowing flowers). */
  glowAlways?: boolean;
  /** How much brighter than lit a glowing face gets (default 1.5). */
  glowGain?: number;
  shadows?: boolean;
}

const KINDS: Record<KitKind, KindSpec> = {
  ...(Object.fromEntries(
    PLANT_KINDS.map((kind) => [
      kind,
      { plant: PLANTS[kind] as PlantSpec, perChunk: PLANTS[kind].perChunk, shadows: (PLANTS[kind] as PlantSpec).shadows === true },
    ]),
  ) as Record<PlantKind, KindSpec>),
  ...(Object.fromEntries(
    STRUCTURE_KINDS.map((kind) => [
      kind,
      { plan: STRUCTURES[kind].parts, perChunk: 0.12, shadows: true, glowAlways: true },
    ]),
  ) as Record<StructureKind, KindSpec>),
  ...(Object.fromEntries(
    PIECE_KINDS.map((kind) => [
      kind,
      { plan: PIECES[kind], perChunk: 0.3, shadows: true, glowAlways: true },
    ]),
  ) as Record<PieceKind, KindSpec>),
  fence: { geometry: fenceGeometry, perChunk: 26, shadows: true },
  log: { geometry: logGeometry, perChunk: 4, shadows: true },
  stump: { geometry: stumpGeometry, perChunk: 4, shadows: true },
  hay: { geometry: baleGeometry, perChunk: 16, shadows: true },
  camp: {
    geometry: campGeometry,
    perChunk: 0.4,
    glowAtNight: true,
    shadows: true,
  },
  lamp: {
    geometry: lampGeometry,
    perChunk: 2,
    glowAtNight: true,
    shadows: true,
  },
  stones: { geometry: stonesGeometry, perChunk: 0.4, shadows: true },
  windmill: {
    geometry: (town) => (town ? blueprintGeometry(WINDMILL, town) : windmillGeometry()),
    perChunk: 0.7,
    spins: { hub: WINDMILL_HUB, rate: -0.6 },
    shadows: true,
  },
  windPump: { geometry: windPumpGeometry, perChunk: 0.4, spins: { hub: PUMP_HUB, rate: -1.6 }, shadows: true },
  bench: { geometry: benchGeometry, perChunk: 0.4, shadows: true },
  bricks: { geometry: bricksGeometry, perChunk: 0.4, shadows: true },
  crates: { geometry: cratesGeometry, perChunk: 0.4, shadows: true },
  cones: { geometry: conesGeometry, perChunk: 0.4, shadows: true },
  outhouse: {
    geometry: outhouseGeometry,
    perChunk: 0.4,
    glowAtNight: true,
    shadows: true,
  },
  lanterns: {
    geometry: lanternsGeometry,
    perChunk: 0.4,
    glowAtNight: true,
    glowGain: 1.8,
    shadows: true,
  },
  stand: { geometry: (town) => (town ? blueprintGeometry(MARKET, town) : standGeometry()), perChunk: 0.4, shadows: true },
  turbine: {
    geometry: turbineGeometry,
    perChunk: 1.2,
    spins: { hub: TURBINE_HUB, rate: -1.4 },
    shadows: true,
  },
  lighthouse: {
    geometry: lighthouseGeometry,
    perChunk: 0.3,
    glowAtNight: true,
    glowGain: 3,
    shadows: true,
  },
  ramp: {
    geometry: () => rampGeometry(RAMP_LENGTH, RAMP_HEIGHT, RAMP_HALF_WIDTH),
    perChunk: 0.3,
    shadows: true,
  },
  gantry: { geometry: gantryGeometry, perChunk: 0.3, shadows: true },
};

// What stands by itself beside the road has its own small piece of ground.
for (const [kind, parts] of Object.entries(APRONS) as [Aproned, Blueprint][]) {
  KINDS[kind].apron = parts;
}

/** Makes the shape of a kind, a bit at a time. Null when its file is missing. */
function* shapeSteps(spec: KindSpec, models: Models | null): Generator<void, BufferGeometry | null> {
  const { plant, plan, apron } = spec;
  if (plant && !plant.shape) return models?.shapes[plant.model!].clone() ?? null;
  const town = models?.town ?? null;
  const bare = plant ? yield* blueprintSteps(plant.shape!) : plan ? yield* blueprintSteps(plan, town) : spec.geometry!(town);
  if (!apron) return bare;
  yield;
  const ground = yield* blueprintSteps(apron);
  yield;
  return new Builder().join(bare).join(ground).build();
}

export interface KitOptions {
  perlin: import("three/webgpu").Texture;
  /** Skins drawn on what is built; plain colours without. */
  painted: boolean;
  ctx: ShadingContext;
  wind: Wind;
  /** 0 by day, 1 at night. */
  night: Node<"float">;
  maxChunks: number;
  density: number;
  shadows: boolean;
  /** The downloaded plants and rocks. */
  models: Models | null;
  /** Shapes are made later, by `dress()`, those in use first. */
  later?: boolean;
}

export function yaw(p: Node<"vec3">, a: Node<"float">): Node<"vec3"> {
  const c = cos(a);
  const s = sin(a);
  return vec3(
    p.x.mul(c).add(p.z.mul(s)),
    p.y,
    p.z.mul(c).sub(p.x.mul(s)),
  ) as unknown as Node<"vec3">;
}

/** A built thing's row in the table: the hub its sails turn about and how fast; its glow at night, by day, and how bright. */
const thingCells = ({ spins, glowAtNight, glowAlways, glowGain = 1.5 }: KindSpec): [number, number, number, number][] => [
  spins ? [spins.hub[0], spins.hub[1], spins.rate, 0] : [0, 0, 0, 0],
  [...((glowAtNight ? [0.9, 0.12] : glowAlways ? [0.75, 0.3] : [0, 0]) as [number, number]), glowGain, 0],
];

export class Kit {
  readonly pools = {} as Record<KitKind, InstancePool>;
  private readonly materials: { dispose(): void }[] = [];

  private readonly plants = new KindTable(3, PLANT_KINDS.length);
  private readonly things = new KindTable(2, ALL_KINDS.length);

  constructor(group: Group, private readonly opts: KitOptions) {
    // One material for the downloaded plants and one for all that is built, so two shaders for nearly 200 kinds.
    const plantLook = this.track(plantMaterial(opts, this.plants));
    const builtLook = this.track(this.material(opts));
    for (const kind of ALL_KINDS) {
      const spec = KINDS[kind];
      const cap =
        Math.ceil(spec.perChunk * opts.maxChunks * Math.max(1, opts.density)) +
        4;
      const { plant } = spec;
      const built = plant?.shape;
      const drawn = plant && !built;
      const row = drawn ? this.plants.add(...plantCells(plant)) : this.things.add(...thingCells(built && plant.glow ? { ...spec, glowAlways: true } : spec));
      const pool = new InstancePool(null, cap, row);
      pool.mesh.material = drawn ? plantLook : builtLook;
      // Without the files (or, in tests, without a browser) there is nothing to draw it with.
      pool.enabled = !plant || !!built || !!opts.models?.texture;
      pool.mesh.castShadow = opts.shadows && spec.shadows === true;
      pool.mesh.receiveShadow = true;
      group.add(pool.mesh);
      this.pools[kind] = pool;
      this.bare.push(kind);
    }
    if (!opts.later) this.dress(Infinity);
  }

  /** Kinds that have no shape yet, and the one being made. */
  private readonly bare: KitKind[] = [];
  private making: { kind: KitKind; steps: Generator<void, BufferGeometry | null> } | null = null;

  /** Something stands in the world that can't be seen yet. */
  get wanted(): boolean {
    return (!!this.making && this.pools[this.making.kind].wanted) || this.bare.some((k) => this.pools[k].wanted);
  }

  /** Shapes still to be made, wanted or not. */
  get undressed(): number {
    return this.bare.length + (this.making ? 1 : 0);
  }

  /** Makes shapes for up to `ms`: first what is in the world, then the rest, so that nothing has to be made in a hurry later. */
  dress(ms: number): void {
    const end = performance.now() + ms;
    do {
      if (!this.making) {
        if (!this.bare.length) return;
        const next = Math.max(0, this.bare.findIndex((k) => this.pools[k].wanted));
        const kind = this.bare.splice(next, 1)[0]!;
        this.making = { kind, steps: shapeSteps(KINDS[kind], this.opts.models) };
      }
      const s = this.making.steps.next();
      if (!s.done) continue;
      const pool = this.pools[this.making.kind];
      if (s.value) pool.dress(s.value);
      else pool.enabled = false;
      this.making = null;
    } while (performance.now() < end);
  }

  private track<M extends { dispose(): void }>(m: M): M {
    this.materials.push(m);
    return m;
  }

  /** One material for everything that is built; `things` holds what differs. */
  private material(o: KitOptions) {
    const inst = placeNode();
    const extra = moreNode();
    const turning = this.things.read(0, extra.z);
    const glowing = varying(this.things.read(1, extra.z));
    const glow = attribute<"float">("glow", "float");
    const colour: Node<"vec3"> = attribute<"vec3">("color", "vec3");
    const m = defaultMaterial(o.ctx, {
      colorNode: o.painted ? skinned(colour, attribute<"vec3">("look", "vec3"), o.perlin) : colour,
      groundY: extra.y,
      glowNode: glow.mul(o.night.mul(glowing.x).add(glowing.y)) as unknown as Node<"float">,
      glowGain: glowing.z as unknown as Node<"float">,
    });
    m.positionNode = Fn(() => {
      const p = vec3(positionLocal).toVar();
      const n = vec3(normalLocal).toVar();
      // Sails and blades turn about the hub with the wind's own clock.
      If(turning.z.notEqual(0), () => {
        const [hx, hy] = [turning.x, turning.y];
        const s = attribute<"float">("spin", "float");
        const a = o.wind.localTime.mul(turning.z).mul(s);
        const c = cos(a);
        const sn = sin(a);
        const dx = p.x.sub(hx);
        const dy = p.y.sub(hy);
        p.assign(
          vec3(
            dx.mul(c).sub(dy.mul(sn)).add(hx),
            dx.mul(sn).add(dy.mul(c)).add(hy),
            p.z,
          ),
        );
        n.assign(
          vec3(n.x.mul(c).sub(n.y.mul(sn)), n.x.mul(sn).add(n.y.mul(c)), n.z),
        );
      });
      normalLocal.assign(yaw(n, extra.x));
      const world = inst.xyz.add(yaw(p, extra.x).mul(inst.w));
      return world;
    })();
    return m;
  }

  counts(): Record<KitKind, number> {
    const out = {} as Record<KitKind, number>;
    for (const k of ALL_KINDS) out[k] = this.pools[k].used;
    return out;
  }

  dispose(): void {
    for (const k of ALL_KINDS) {
      const p = this.pools[k];
      p.mesh.removeFromParent();
      p.geometry.dispose();
    }
    for (const m of this.materials) m.dispose();
    this.plants.dispose();
    this.things.dispose();
  }
}

// ------------------------------------------------------------------ placement

export interface Placement {
  kind: KitKind;
  x: number;
  z: number;
  /** Sink below the ground (m), so posts and columns never float on a slope. */
  sink: number;
  scale: number;
  yaw: number;
}

/** Spacing of fence posts along the road (one fence instance per step). */
export const FENCE_STEP = 2.5;
/** Spacing of lamps along the road. */
export const LAMP_STEP = 72;

/** Whether z is beside a speed camera's posts, where fences and lamps would clash. */
export function onRoadFeature(world: World, z: number): boolean {
  for (const c of featuresIn(world, z - 3, z + 3, CAMERA_STEP, cameraZ))
    if (Math.abs(c - z) < 3) return true;
  return false;
}

/**
 * Where the "landmarks" job puts things on one chunk: wind turbines in rows
 * on the high ground, now and then a lighthouse on a rise, and the road's own
 * features (jump ramps and speed camera gantries, from road.ts).
 * Pure and deterministic, like planKit.
 */
export function planLandmarks(
  world: World,
  cx: number,
  cz: number,
  size: number,
): Placement[] {
  const out: Placement[] = [];
  const x0 = cx * size;
  const z0 = cz * size;
  const h = (k: number) => hash2(cx, cz, world.seed + 6421 + k * 331);
  const inside = (x: number, z: number) =>
    x >= x0 && x < x0 + size && z >= z0 && z < z0 + size;
  const firm = (x: number, z: number, ny = 0.86) =>
    world.canGrow(x, z) &&
    world.normalY(x, z, 3) > ny &&
    world.ground(x, z, world.normalY(x, z, 2)) !== "water" &&
    !world.water(x, z);

  // A row of wind turbines on the high ground, all facing the same way into the wind.
  if (h(1) < 0.4) {
    const side = h(2) < 0.5 ? -1 : 1;
    const zc = z0 + 12 + h(3) * (size - 24);
    const off = 45 + 55 * h(4);
    const n = 1 + Math.floor(h(5) * 3);
    for (let k = 0; k < n; k++) {
      const z = zc + (k - (n - 1) / 2) * 24;
      const x = world.roadX(z) + side * (off + k * 6);
      if (!inside(x, z) || !firm(x, z) || world.forest(x, z) > 0.6) continue;
      out.push({
        kind: "turbine",
        x,
        z,
        sink: 0.3,
        scale: 0.9 + 0.2 * hash2(cx * 7 + k, cz, world.seed + 6431),
        yaw: 0.35 + (h(6) - 0.5) * 0.1,
      });
    }
  }
  // A lighthouse on a rise, in sight of the road.
  if (h(11) < 0.16) {
    const z = z0 + 10 + h(12) * (size - 20);
    const side = h(13) < 0.5 ? -1 : 1;
    const x = world.roadX(z) + side * (24 + 30 * h(14));
    if (
      inside(x, z) &&
      firm(x, z, 0.82) &&
      world.height(x, z) > world.roadHeight(z) + 1 &&
      world.forest(x, z) < 0.6
    ) {
      out.push({
        kind: "lighthouse",
        x,
        z,
        sink: 0.3,
        scale: 1,
        yaw: h(15) * Math.PI * 2,
      });
    }
  }
  // On the road: ramps and speed cameras. Local +z of each points along the road.
  const along = (kind: KitKind, z: number) => {
    const x = world.roadX(z);
    if (inside(x, z))
      out.push({
        kind,
        x,
        z,
        sink: kind === "ramp" ? 0.02 : 0,
        scale: 1,
        yaw: Math.atan(world.roadSlope(z)),
      });
  };
  for (const z of featuresIn(world, z0, z0 + size, RAMP_STEP, rampZ))
    along("ramp", z);
  for (const z of featuresIn(world, z0, z0 + size, CAMERA_STEP, cameraZ))
    along("gantry", z);
  return out.flatMap((p) => settle(world, p, size) ?? []);
}

/**
 * Where the kit's props go on one chunk. Pure and deterministic: the same
 * chunk always gets the same props, so a chunk dropped and built again matches.
 */
function planEverything(
  world: World,
  cx: number,
  cz: number,
  size: number,
  density: number,
): Placement[] {
  const hayland = (x: number, z: number) => world.biome(x, z) === "hayfield";
  const out: Placement[] = [];
  const x0 = cx * size;
  const z0 = cz * size;
  const h = (k: number) => hash2(cx, cz, world.seed + 5011 + k * 613);
  const roadOff = (x: number, z: number) => Math.abs(world.roadDistance(x, z));
  const inside = (x: number, z: number) =>
    x >= x0 && x < x0 + size && z >= z0 && z < z0 + size;
  const dry = (x: number, z: number) => world.canGrow(x, z);
  // Beside the road (fences, lamps stand on the verge, where nothing grows).
  const offWater = (x: number, z: number) => {
    const w = world.water(x, z);
    return !w || w.d > 1.2;
  };

  // Landmarks: at most one of each per chunk, rare.
  const spot = (k: number, margin = 8) =>
    [
      x0 + margin + h(k) * (size - 2 * margin),
      z0 + margin + h(k + 1) * (size - 2 * margin),
    ] as const;
  {
    const [x, z] = spot(1);
    const kind: KitKind = h(3) < 0.5 ? "basalt" : "basaltWide";
    if (
      h(2) < 0.32 &&
      dry(x, z) &&
      roadOff(x, z) > 13 &&
      world.ground(x, z, world.normalY(x, z, 2)) !== "water"
    ) {
      out.push({
        kind,
        x,
        z,
        sink: 0.1,
        scale: 0.85 + 0.5 * h(4),
        yaw: h(5) * Math.PI * 2,
      });
    }
  }
  {
    // A camp in a flat clearing a little way off the road.
    const z = z0 + 8 + h(11) * (size - 16);
    const side = h(14) < 0.5 ? -1 : 1;
    const x = world.roadX(z) + side * (15 + 12 * h(15));
    if (
      h(12) < 0.35 &&
      inside(x, z) &&
      dry(x, z) &&
      world.normalY(x, z, 3) > 0.9 &&
      world.forest(x, z) < 0.65
    ) {
      // Tent door (local +z) towards the road.
      out.push({
        kind: "camp",
        x,
        z,
        sink: 0.05,
        scale: 1,
        yaw: (side > 0 ? -Math.PI / 2 : Math.PI / 2) + (h(13) - 0.5) * 0.6,
      });
    }
  }
  {
    // Standing stones in an open field, in sight of the road.
    const z = z0 + 8 + h(21) * (size - 16);
    const x = world.roadX(z) + (h(25) < 0.5 ? -1 : 1) * (18 + 22 * h(26));
    if (
      h(22) < 0.4 &&
      inside(x, z) &&
      dry(x, z) &&
      world.normalY(x, z, 3) > 0.88 &&
      world.forest(x, z) < 0.55
    ) {
      out.push({
        kind: "stones",
        x,
        z,
        sink: 0.2,
        scale: 0.9 + 0.3 * h(23),
        yaw: h(24) * Math.PI * 2,
      });
    }
  }
  {
    // A windmill up on a rise beside the road, where it shows against the sky.
    const z = z0 + 8 + h(31) * (size - 16);
    const side = h(34) < 0.5 ? -1 : 1;
    const x = world.roadX(z) + side * (26 + 26 * h(35));
    if (
      h(32) < 0.8 &&
      inside(x, z) &&
      dry(x, z) &&
      world.normalY(x, z, 3) > 0.88 &&
      (hayland(x, z) || (world.height(x, z) > world.roadHeight(z) + 0.8 && world.forest(x, z) < 0.55))
    ) {
      // Sails (local +z) face the road.
      out.push({
        kind: "windmill",
        x,
        z,
        sink: 0.4,
        scale: 1,
        yaw: (side > 0 ? -Math.PI / 2 : Math.PI / 2) + (h(33) - 0.5) * 0.8,
      });
    }
  }

  {
    // A wind pump by itself out in a hayfield.
    const z = z0 + 8 + h(51) * (size - 16);
    const side = h(54) < 0.5 ? -1 : 1;
    const x = world.roadX(z) + side * (18 + 20 * h(55));
    if (h(52) < 0.9 && inside(x, z) && hayland(x, z) && dry(x, z) && world.normalY(x, z, 3) > 0.88)
      out.push({ kind: "windPump", x, z, sink: 0.2, scale: 0.9 + 0.2 * h(56), yaw: (side > 0 ? -Math.PI / 2 : Math.PI / 2) + (h(53) - 0.5) * 0.8 });
  }
  // Baled in rows where hay is made, down the middle of each cut strip.
  for (let n = Math.ceil(z0 / BALE_STEP) - 1; n * BALE_STEP < z0 + size; n++)
    for (let row = -BALE_ROWS; row <= BALE_ROWS; row++) {
      const q = (k: number) => hash2(n, row, world.seed + 6120 + k);
      const z = (n + 0.5 * (row & 1) + 0.25 * q(1)) * BALE_STEP;
      const slope = world.roadSlope(z);
      const x = world.roadX(z) + row * MOWN_EVERY * Math.sqrt(1 + slope * slope);
      if (!row || !inside(x, z) || !hayland(x, z) || !dry(x, z) || world.mown(x, z) < 0.35 || q(2) > 0.95 * Math.sqrt(density) || world.normalY(x, z, 1.5) < 0.9) continue;
      out.push({ kind: "hay", x, z, sink: 0.03, scale: 0.95 + 0.15 * q(3), yaw: Math.atan(slope) + (q(4) - 0.5) * 0.5 });
    }

  // Along the road: fence runs and lamps, on whichever chunk holds the spot.
  for (
    let z = Math.ceil(z0 / FENCE_STEP) * FENCE_STEP;
    z < z0 + size;
    z += FENCE_STEP
  ) {
    const slope = world.roadSlope(z);
    const k = Math.sqrt(1 + slope * slope);
    const run = Math.floor(z / 40);
    for (const side of [-1, 1]) {
      const x = world.roadX(z) + side * 5.6 * k;
      if (!inside(x, z)) continue;
      const on =
        hash2(run, side, world.seed + 911) < 0.4 &&
        world.forest(x, z) < 0.5 &&
        offWater(x, z) &&
        !world.sites.onWay(x, z, 1.6) &&
        !onRoadFeature(world, z);
      // A gap now and then, like a fallen rail.
      if (on && hash2(Math.round(z), side, world.seed + 912) > 0.08) {
        out.push({
          kind: "fence",
          x,
          z,
          sink: 0,
          scale: 1,
          yaw: Math.atan(slope),
        });
      }
    }
  }
  for (
    let z = Math.ceil(z0 / LAMP_STEP) * LAMP_STEP;
    z < z0 + size;
    z += LAMP_STEP
  ) {
    const i = Math.round(z / LAMP_STEP);
    if (hash2(Math.floor(i / 5), 0, world.seed + 931) > 0.7) continue;
    const slope = world.roadSlope(z);
    const side = i % 2 ? 1 : -1;
    const x = world.roadX(z) + side * 4.9 * Math.sqrt(1 + slope * slope);
    if (!inside(x, z) || !offWater(x, z) || onRoadFeature(world, z)) continue;
    // Lantern arm (local +z) reaches over the road.
    out.push({
      kind: "lamp",
      x,
      z,
      sink: 0,
      scale: 1,
      yaw: Math.atan(slope) + (side > 0 ? -Math.PI / 2 : Math.PI / 2),
    });
  }

  // Small things on an 8 m grid.
  const cell = 8;
  const cells = size / cell;
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const gx = cx * cells + i;
      const gz = cz * cells + j;
      const r = (k: number) => hash2(gx, gz, world.seed + 7331 + k * 977);
      const x = x0 + (i + r(1)) * cell;
      const z = z0 + (j + r(2)) * cell;
      if (!dry(x, z)) continue;
      const fo = world.forest(x, z);
      const ny = world.normalY(x, z, 1.5);
      const ground = world.ground(x, z, ny);
      if (
        fo > 0.42 &&
        fo < 0.72 &&
        ny > 0.85 &&
        r(10) < 0.035 * density
      ) {
        out.push({
          kind: r(11) < 0.55 ? "log" : "stump",
          x,
          z,
          sink: 0.08,
          scale: 0.8 + 0.4 * r(12),
          yaw: r(13) * Math.PI * 2,
        });
      } else if (
        (ground === "grass" || ground === "dry") &&
        ny > 0.95 &&
        roadOff(x, z) > 9 &&
        !hayland(x, z) && fo < 0.3 && r(14) < 0.035 * density
      ) {
        out.push({
          kind: "hay",
          x,
          z,
          sink: 0.05,
          scale: 0.9 + 0.2 * r(15),
          yaw: r(16) * Math.PI * 2,
        });
      }
    }
  }
  // Now and then a fun spot near the road, facing it: a bench, bricks, crates,
  // cones, an outhouse, lanterns or a cookie stand.
  if (h(42) < 0.8) {
    // A few tries for a flat, dry spot; the first one that fits gets it.
    for (let k = 0; k < 6; k++) {
      const q = (n: number) => h(41 + k * 9 + n);
      const z = z0 + 6 + q(0) * (size - 12);
      const side = q(3) < 0.5 ? -1 : 1;
      const x = world.roadX(z) + side * (8.5 + 7 * q(4));
      if (
        !inside(x, z) ||
        !dry(x, z) ||
        !offWater(x, z) ||
        world.normalY(x, z, 2.5) < 0.86 ||
        world.forest(x, z) > 0.7
      )
        continue;
      const kind = FUN_KINDS[Math.floor(h(43) * FUN_KINDS.length)]!;
      // Their front (local +z) faces the road.
      out.push({
        kind,
        x,
        z,
        sink: 0.04,
        scale: 1,
        yaw: (side > 0 ? -Math.PI / 2 : Math.PI / 2) + (q(5) - 0.5) * 0.5,
      });
      break;
    }
  }
  return out;
}

/** Soft green-country things that would look lost in sand or snow. */
const GREEN: readonly Biome[] = ["meadow", "blossom", "hushwood", "cloudsea", "hayfield"];
const GREEN_ONLY = new Set<KitKind>(["hay", "log", "stump"]);

/** Plans already made: the props job and the grass both ask for them. */
const plans = new WeakMap<World, Map<string, Placement[]>>();

/** Where the kit's props go on one chunk, leaving out what doesn't suit the biome. */
export function planKit(world: World, cx: number, cz: number, size: number, density: number): Placement[] {
  let made = plans.get(world);
  if (!made || made.size > 600) plans.set(world, (made = new Map()));
  const key = `${cx},${cz},${size},${density}`;
  let plan = made.get(key);
  if (!plan) made.set(key, (plan = planAnew(world, cx, cz, size, density)));
  return plan;
}

/** Whether something with ground of its own stands here, so that no grass grows through it. */
export function onApron(world: World, x: number, z: number, size: number, density: number): boolean {
  const reach = 6;
  for (let cz = Math.floor((z - reach) / size); cz <= Math.floor((z + reach) / size); cz++)
    for (let cx = Math.floor((x - reach) / size); cx <= Math.floor((x + reach) / size); cx++)
      for (const p of planKit(world, cx, cz, size, density)) {
        const r = CLEAR[p.kind];
        if (r && Math.hypot(p.x - x, p.z - z) < r * p.scale) return true;
      }
  return false;
}
const CLEAR: Partial<Record<KitKind, number>> = { windmill: 3.8, windPump: 2.4, stones: 4.8, camp: 5.6, outhouse: 1.8, bench: 2.4, stand: 5.6, lanterns: 3.4, crates: 2, bricks: 2.2 };

function planAnew(world: World, cx: number, cz: number, size: number, density: number): Placement[] {
  return planEverything(world, cx, cz, size, density)
    .filter((p) => !GREEN_ONLY.has(p.kind) || GREEN.includes(world.biome(p.x, p.z)))
    // No fence runs along a steep bank.
    .filter((p) => p.kind !== "fence" || world.normalY(p.x, p.z) > 0.8)
    .flatMap((p) => settle(world, p, size) ?? [])
    // Where two would share a spot, the first one has it.
    .filter((p, i, all) => !takenBy([p]).some((t) => isTaken(takenBy(all.slice(0, i)), t.x, t.z, t.room)));
}

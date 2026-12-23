/** The browser side of build.mjs. */
import * as THREE from 'three';
import { ColladaLoader } from 'three/addons/loaders/ColladaLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'meshoptimizer';

/** Pixels a side of each texture layer. The game's reader (models.ts) works it out from the picture. */
const SIDE = 512;
const loaded = new Map();

function load(file) {
  const kind = file.split('.').pop();
  const loader = kind === 'fbx' ? new FBXLoader() : kind === 'dae' ? new ColladaLoader() : new GLTFLoader();
  if (!loaded.has(file)) loaded.set(file, loader.loadAsync(`/packs/${file}`).then(o => o.scene ?? o));
  return loaded.get(file);
}

async function picture(file) {
  if (!file.endsWith('.glb')) return createImageBitmap(await (await fetch(`/packs/${file}`)).blob(), { premultiplyAlpha: 'none' });
  let map;
  (await load(file)).traverse(o => (map ??= o.material?.map));
  return map.image;
}

/** Colours on the left half, how solid each pixel is on the right: a lossy picture keeps both cleanly. */
async function layers(textures) {
  const files = Object.values(textures);
  const sheet = new OffscreenCanvas(SIDE * 2, SIDE * files.length);
  const out = sheet.getContext('2d');
  for (const [n, file] of files.entries()) {
    const small = new OffscreenCanvas(SIDE, SIDE);
    const g = small.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(await picture(file), 0, 0, SIDE, SIDE);
    const px = g.getImageData(0, 0, SIDE, SIDE);
    const alpha = new ImageData(SIDE, SIDE);
    for (let i = 0; i < px.data.length; i += 4) {
      alpha.data.fill(px.data[i + 3], i, i + 3);
      alpha.data[i + 3] = 255;
    }
    spread(px.data);
    out.putImageData(px, 0, n * SIDE);
    out.putImageData(alpha, SIDE, n * SIDE);
  }
  return sheet.convertToBlob({ type: 'image/webp', quality: 0.86 });
}

/** Runs each leaf's colour out over the clear pixels round it, so no pale edge shows when it is seen small. */
function spread(d) {
  let edge = [];
  const known = new Uint8Array(SIDE * SIDE);
  for (let i = 0; i < known.length; i++) if (d[i * 4 + 3] > 200) (known[i] = 1), edge.push(i);
  while (edge.length) {
    const next = [];
    for (const i of edge)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = (i % SIDE) + dx;
        const y = Math.floor(i / SIDE) + dy;
        const j = y * SIDE + x;
        if (x < 0 || y < 0 || x >= SIDE || y >= SIDE || known[j]) continue;
        known[j] = 1;
        for (let c = 0; c < 3; c++) d[j * 4 + c] = d[i * 4 + c];
        next.push(j);
      }
    edge = next;
  }
  for (let i = 3; i < d.length; i += 4) d[i] = 255;
}

/** One model as flat lists: every mesh in it moved into place, each vertex marked with its texture layer. */
async function flatten(m, recipe) {
  const names = Object.keys(recipe.textures);
  const whole = await load(m.file);
  const top = m.node ? whole.getObjectByName(m.node) : whole;
  whole.updateMatrixWorld(true);
  const list = { position: [], normal: [], uv: [], layer: [] };
  top.traverse(o => {
    if (!o.isMesh) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
    const materials = [o.material].flat();
    const groups = g.groups.length && materials.length > 1 ? g.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
    for (const { start, count, materialIndex } of groups) {
      const own = materials[materialIndex].name;
      const layer = names.indexOf(m.texture ?? recipe.sameTexture[own] ?? own);
      if (layer < 0) throw new Error(`${m.file}: no texture for ${own}`);
      for (let i = start; i < Math.min(start + count, g.attributes.position.count); i++) {
        list.position.push(...new THREE.Vector3().fromBufferAttribute(g.attributes.position, i));
        list.normal.push(...new THREE.Vector3().fromBufferAttribute(g.attributes.normal, i));
        const v = g.attributes.uv.getY(i);
        // glTF counts v from the top of the picture, the others from the bottom.
        list.uv.push(g.attributes.uv.getX(i), /\.(fbx|dae)$/.test(m.file) ? 1 - v : v);
        list.layer.push(layer);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  for (const [name, n] of [['position', 3], ['normal', 3], ['uv', 2], ['layer', 1]])
    g.setAttribute(name, new THREE.Float32BufferAttribute(list[name], n));
  g.computeBoundingBox();
  const b = g.boundingBox;
  const size = b.getSize(new THREE.Vector3());
  const k = m.height ? m.height / size.y : m.width / Math.max(size.x, size.z);
  // A tree stands on its trunk, which its maker put at the origin; the rest are put on their middle.
  const tree = size.y * k > 4 && !m.node;
  g.translate(tree ? 0 : -(b.min.x + b.max.x) / 2, -b.min.y, tree ? 0 : -(b.min.z + b.max.z) / 2);
  g.scale(k, k * (m.tall ?? 1), k);
  if (m.tall) g.computeVertexNormals();
  g.normalizeNormals();
  return mergeVertices(g, 1e-4);
}

/** `whole`: keep every loose part, as a bare tree is made of many. */
function simplify(g, triangles, whole) {
  const index = new Uint32Array(g.index.array);
  if (index.length <= triangles * 3) return index;
  if (whole) {
    // Shape alone counts, seams may move: the bark has no pattern to spoil.
    const joined = mergeVertices(new THREE.BufferGeometry().setAttribute('position', g.attributes.position).setIndex(g.index), 1e-4);
    const [kept] = MeshoptSimplifier.simplify(new Uint32Array(joined.index.array), joined.attributes.position.array, 3, triangles * 3, 1);
    const first = new Map();
    const at = (a, i) => [a.getX(i), a.getY(i), a.getZ(i)].map(n => n.toFixed(4)).join();
    for (let i = 0; i < g.attributes.position.count; i++) if (!first.has(at(g.attributes.position, i))) first.set(at(g.attributes.position, i), i);
    return kept.map(i => first.get(at(joined.attributes.position, i)));
  }
  const verts = g.attributes.position.count;
  const extra = new Float32Array(verts * 5);
  for (let i = 0; i < verts; i++)
    extra.set([g.attributes.normal.getX(i), g.attributes.normal.getY(i), g.attributes.normal.getZ(i), g.attributes.uv.getX(i), g.attributes.uv.getY(i)], i * 5);
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(index, g.attributes.position.array, 3, extra, 5, [0.2, 0.2, 0.2, 0.5, 0.5], null, triangles * 3, 1, ['Prune']);
  return kept;
}

const base64 = async blob => {
  const url = await new Promise(done => {
    const r = new FileReader();
    r.onload = () => done(r.result);
    r.readAsDataURL(blob);
  });
  return url.split(',')[1];
};

/** The town kit's pieces, as plain painted triangles: its texture is only a chart of colours. */
async function town(names) {
  const header = {};
  const body = [];
  let at = 0;
  const v = new THREE.Vector3();
  for (const name of names) {
    const whole = await load(`town/${name}.glb`);
    whole.updateMatrixWorld(true);
    const position = [];
    const colour = [];
    whole.traverse(o => {
      if (!o.isMesh) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
      const { map, color } = o.material;
      let chart = null;
      if (map) {
        const c = new OffscreenCanvas(map.image.width, map.image.height);
        const ctx = c.getContext('2d');
        ctx.drawImage(map.image, 0, 0);
        chart = ctx.getImageData(0, 0, c.width, c.height);
      }
      for (let i = 0; i < g.attributes.position.count; i++) {
        v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(o.matrixWorld);
        position.push(...v.toArray().map(n => Math.round(n * 8192)));
        if (chart) {
          const x = Math.min(chart.width - 1, Math.floor((g.attributes.uv.getX(i) % 1) * chart.width));
          const y = Math.min(chart.height - 1, Math.floor((g.attributes.uv.getY(i) % 1) * chart.height));
          colour.push(...chart.data.slice((y * chart.width + x) * 4, (y * chart.width + x) * 4 + 3));
        } else colour.push(...color.clone().convertLinearToSRGB().toArray().map(n => Math.round(n * 255)));
      }
    });
    header[name] = { at, count: position.length / 3 };
    body.push(new Int16Array(position), new Uint8Array([...colour, ...Array((4 - ((position.length * 3) % 4)) % 4).fill(0)]));
    at += position.length * 2 + colour.length + ((4 - ((position.length * 3) % 4)) % 4);
  }
  return pack(header, body);
}

/** The header's own length, the header, then the lists. */
function pack(header, body) {
  let text = JSON.stringify(header);
  while (new TextEncoder().encode(text).length % 4) text += ' ';
  const head = new TextEncoder().encode(text);
  return base64(new Blob([new Uint32Array([head.length]), head, ...body]));
}

window.build = async () => {
  await MeshoptSimplifier.ready;
  const recipe = await (await fetch('/recipe.json')).json();
  const header = {};
  const body = [];
  const report = {};
  let at = 0;
  const put = a => {
    const start = at;
    body.push(a, new Uint8Array((4 - (a.byteLength % 4)) % 4));
    at += Math.ceil(a.byteLength / 4) * 4;
    return start;
  };
  for (const [name, m] of Object.entries(recipe.models)) {
    const g = await flatten(m, recipe);
    const before = g.index.count / 3;
    const kept = simplify(g, m.triangles, m.whole);
    const order = new Map();
    const index = Uint16Array.from(kept, i => order.get(i) ?? (order.set(i, order.size), order.size - 1));
    const pick = (attr, n, scale, Kind) => {
      const out = new Kind(order.size * n);
      let k = 0;
      for (const i of order.keys()) for (let c = 0; c < n; c++) out[k++] = Math.round(g.attributes[attr].array[i * n + c] * scale);
      return out;
    };
    const reach = attr => Math.max(...[...order.keys()].flatMap(i => [...Array(g.attributes[attr].itemSize).keys()].map(c => Math.abs(g.attributes[attr].array[i * g.attributes[attr].itemSize + c]))));
    const size = reach('position');
    const uvSize = reach('uv');
    header[name] = {
      vertices: order.size,
      indices: index.length,
      size,
      uvSize,
      at: [
        put(pick('position', 3, 32767 / size, Int16Array)),
        put(pick('uv', 2, 32767 / uvSize, Int16Array)),
        put(pick('normal', 3, 127, Int8Array)),
        put(pick('layer', 1, 1, Uint8Array)),
        put(index),
      ],
    };
    report[name] = { before, after: index.length / 3, vertices: order.size };
  }
  return {
    report,
    bin: await pack(header, body),
    town: await town(recipe.town),
    picture: await base64(await layers(recipe.textures)),
  };
};

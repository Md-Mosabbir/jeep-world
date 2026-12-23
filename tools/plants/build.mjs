/**
 * Packs the downloaded plant and rock models (see THIRD_PARTY_NOTICES.md) into
 * src/game/scene/assets (plants.bin, plants.webp, town.bin), as told by recipe.json.
 *
 *   node tools/plants/build.mjs <folder>
 *
 * <folder> holds the unzipped packs as mega, mushrooms, crystals,
 * cactus and town (the kit's GLB folder).
 * The work runs in a browser page, where three's loaders and the picture
 * encoder live, so this needs Playwright with Chromium.
 */
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const packs = process.argv[2];
if (!packs) throw new Error('Give the folder with the unzipped packs');
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const FOLDERS = { '/modules/': join(root, 'node_modules'), '/packs/': resolve(packs), '/': here };
const TYPES = { js: 'text/javascript', mjs: 'text/javascript', html: 'text/html', json: 'application/json', png: 'image/png' };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(req.url.split('?')[0]));
  const at = Object.keys(FOLDERS).find(k => path.startsWith(k));
  try {
    const body = await readFile(join(FOLDERS[at], path.slice(at.length)));
    res.writeHead(200, { 'content-type': TYPES[path.split('.').pop()] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0, '127.0.0.1');
await new Promise(done => server.once('listening', done));

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.error(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/page.html`);
  await page.waitForFunction(() => window.build);
  const out = await page.evaluate(() => window.build());
  const save = async (name, base64) => {
    const bytes = Buffer.from(base64, 'base64');
    await writeFile(join(root, 'src/game/scene/assets', name), bytes);
    console.log(name, `${Math.round(bytes.length / 1024)} KB`);
  };
  console.table(out.report);
  await save('plants.bin', out.bin);
  await save('town.bin', out.town);
  await save('plants.webp', out.picture);
} finally {
  await browser.close();
  server.close();
}

/**
 * What the game costs the processor, on a fixed route, as a PC and as a phone.
 *
 *   npm run build && npm start          (in one terminal)
 *   node tools/bench.mjs [pc|phone] [--url http://localhost:3000] [--json out.json] [--profile out.cpuprofile]
 *
 * It runs the page's own frame loop by hand, one 60th of a second of game time per frame, and times
 * each frame. The draw calls themselves are switched off, so the numbers are the game's own work and
 * the renderer's, not the graphics card's: a machine without one gives the same answer. For the
 * graphics card, use the benchmark in the game (Graphics, Benchmark) on the device itself.
 *
 * "phone" is Low graphics on a small screen with the processor slowed down 4 times.
 * Needs Playwright (`npm i --no-save playwright`).
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const option = name => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const phone = args[0] === 'phone';
const url = option('--url') ?? 'http://localhost:3000';
const slower = Number(option('--slower') ?? (phone ? 4 : 1));
const quality = option('--quality') ?? (phone ? 'low' : 'medium');

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc'] });
const context = await browser.newContext(
  phone ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 } },
);
const page = await context.newPage();
page.on('pageerror', e => console.error('page error:', e.message));
await page.addInitScript(() => {
  // Once the bench starts, the page's frame callbacks wait here instead of for the screen.
  const real = window.requestAnimationFrame.bind(window);
  const waiting = [];
  window.bench = { on: false, waiting };
  window.requestAnimationFrame = f => (window.bench.on ? waiting.push(f) : real(t => (window.bench.on ? waiting.push(f) : f(t))));
});
const began = Date.now();
await page.goto(`${url}/?renderer=webgl&quality=${quality}`);
await page.waitForFunction(() => window.jeepWorld, null, { timeout: 60_000 });
const start = Date.now() - began;
await page.locator('nav button').first().click({ force: true });
await page.waitForTimeout(400);

const cdp = await context.newCDPSession(page);
await page.evaluate(() => {
  const { demo } = window.jeepWorld;
  window.bench.on = true;
  demo.setHeld(true);
  demo.setWeather('clear');
  demo.setSeason('summer');
  demo.setTimeOfDay('day', false);
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements'])
    WebGL2RenderingContext.prototype[name] = () => {};
});
await cdp.send('Emulation.setCPUThrottlingRate', { rate: slower });
const profile = option('--profile');
if (profile) {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  await cdp.send('Profiler.start');
}

const result = await page.evaluate(async () => {
  const { demo, kit } = window.jeepWorld;
  const { bench } = window;
  const v = demo.vehicle;
  let clock = performance.now() + 1e6;
  // Two names for the same thing, so that a profile can tell the measured frames from the warm-up.
  const warmFrame = (run, now) => run.forEach(f => f(now));
  const measuredFrame = (run, now) => run.forEach(f => f(now));
  const frames = async (count, before, frame = warmFrame) => {
    const times = [];
    for (let i = 0; i < count; i++) {
      before?.(i);
      const run = bench.waiting.splice(0);
      clock += 1000 / 60;
      const t = performance.now();
      frame(run, clock);
      times.push(performance.now() - t);
      // As between two real frames: the scheduler hears that this one is done, or it would skip the next.
      await new Promise(r => setTimeout(r));
    }
    return times;
  };
  const sum = times => {
    const s = [...times].sort((a, b) => a - b);
    const at = q => +s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(2);
    return {
      frames: s.length,
      mean: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(2),
      median: at(0.5),
      p95: at(0.95),
      p99: at(0.99),
      worst: at(1),
      late: +((100 * s.filter(t => t > 16.7).length) / s.length).toFixed(1),
    };
  };
  const out = {};
  const count = 400;

  demo.setAutopilot(true);
  demo.teleport(demo.world.roadX(300), 300, 0);
  await frames(120);
  out.road = sum(await frames(count, undefined, measuredFrame));

  // Straight over open land on full boost: the most new ground a second.
  demo.setAutopilot(false);
  demo.teleport(-1800, -900, 0.8);
  await frames(120, () => demo.setInput({ throttle: 0, steer: 0 }));
  out.land = sum(await frames(count, () => demo.setInput({ throttle: 1, steer: 0, boost: true }), measuredFrame));

  const cave = demo.world.sites.cavesNear(172, -604)[0];
  demo.teleport(cave.hall.x, cave.hall.z, 0);
  await frames(60);
  v.setPose({ position: [cave.hall.x, cave.hall.floor + 1.2, cave.hall.z], quaternion: [0, 0, 0, 1] });
  await frames(180);
  out.cave = sum(await frames(count / 2, i => demo.setInput({ throttle: 0.5, steer: i % 120 < 60 ? 1 : -1 }), measuredFrame));

  const jobs = Object.fromEntries(kit.stats().jobs.map(j => [j.name, +j.costMs.toFixed(2)]));
  return { ...out, jobs };
});
if (profile) writeFileSync(profile, JSON.stringify((await cdp.send('Profiler.stop')).profile));
await browser.close();

const { jobs, ...routes } = result;
console.log(`${phone ? 'phone' : 'pc'}, ${quality}, processor ${slower}x slower; started in ${start} ms`);
console.table(routes);
console.log('ms per run:', Object.entries(jobs).map(([k, v]) => `${k} ${v}`).join(', '));
const json = option('--json');
if (json) writeFileSync(json, JSON.stringify({ quality, slower, start, ...result }, null, 2));

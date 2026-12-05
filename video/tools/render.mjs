// Drive video/trailer.html frame by frame (deterministic) and encode.
// usage:
//   node render.mjs stills 1.5,8.4,26.6        -> build/stills/t_<T>.jpg
//   node render.mjs video [from] [to]          -> build/frames.mp4 (video only)
import { createRequire } from 'module';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright');
import { routeRepo, ORIGIN } from '../lib/serve.mjs';

const BUILD = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../build');
const FPS = 60, DUR = 46;
const [mode = 'stills', a = '0', b] = process.argv.slice(2);

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling'] });
const context = await browser.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
await routeRepo(context);
const page = await context.newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
await page.goto(`${ORIGIN}/video/trailer.html`);
await page.waitForFunction(() => window.ready === true, null, { timeout: 120000 }).catch(e => { console.log(errors.join('\n')); throw e; });

const grab = async T => {
  const url = await page.evaluate(T => { window.frame(T); return window.grab(0.95); }, T);
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
};

if (mode === 'stills') {
  fs.mkdirSync(`${BUILD}/stills`, { recursive: true });
  for (const t of a.split(',')) {
    const t0 = Date.now();
    fs.writeFileSync(`${BUILD}/stills/t_${t}.jpg`, await grab(+t));
    console.log(t, `${Date.now() - t0}ms`);
  }
} else {
  const from = Math.round(+a * FPS), to = Math.round((b ? +b : DUR) * FPS);
  const outFile = `${BUILD}/frames.mp4`;
  const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-tune', 'film',
    '-g', '120', '-bf', '3', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', outFile], { stdio: ['pipe', 'inherit', 'inherit'] });
  const t0 = Date.now();
  for (let f = from; f < to; f++) {
    const buf = await grab(f / FPS);
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if (f % 120 === 0) console.log(`frame ${f}/${to}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  console.log('wrote', outFile, `${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
console.log(errors.length ? 'console:\n' + [...new Set(errors)].slice(0, 20).join('\n') : 'no console errors');
await browser.close();

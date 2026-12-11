// Renders the film frame by frame from the built page (?hud=0, film quality, 60 fps, several sub-frames each
// for motion blur), records the page's own soundtrack, and encodes with NVENC. Every frame is drawn at
// 3840x2160 and scaled down to 1920x1080 with lanczos, so fine detail survives without shimmering.
//   media/era-world-film.mp4          the master (CQ 16)
//   media/era-world-film-x.mp4        for posting on X, about 40 Mbps
//   media/era-world-film-github.mp4   small enough to live in the repository (under 100 MB)
//   node tools/render-film.mjs --bench      a few frames only: time per frame and the expected total
//   node tools/render-film.mjs              the whole film, stills and README reel (resumes if it was interrupted)
//   node tools/render-film.mjs --stills     just the stills
//   node tools/render-film.mjs --test=1     one second, through the whole pipeline, into .film/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { serveStatic, launchBrowser, assertGpu, watchPage, bye, onExit, ROOT } from './browser.mjs';
import { FIRST_CUT, touchesEnds, withFirstCutEnds } from './film-ends.mjs';

const opt = (name, def) => { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; };
const flag = (name) => process.argv.includes(`--${name}`);
const FPS = 60, W = 1920, H = 1080;
const SS = 2;                                         // supersampling: the page draws at W*SS x H*SS
const SAMPLES = Number(opt('samples', 12));
const TEST = Number(opt('test', 0));
const PART = 300;                                     // frames per resumable piece (5 s)
const STILLS = [['01-whole-disc', 0.0], ['02-middle-ages', 29.0], ['03-industrial-age', 37.0], ['04-the-future', 57.0], ['05-sunset', 72.4]];

// keep the machine usable: everything started from here (browser, ffmpeg) runs below normal priority
try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not fatal */ }

const dist = path.join(ROOT, 'dist');
const html = path.join(dist, 'index.html');
if (!fs.existsSync(html)) throw new Error('run `pnpm build` first');
// the film opens and closes on the first cut's own frames (film-ends.mjs); --new-ends leaves that out
const KEEP_ENDS = !flag('new-ends');
if (KEEP_ENDS && !fs.existsSync(FIRST_CUT)) throw new Error(`the first cut is missing (${FIRST_CUT}); pass --new-ends to render without it`);
// pieces are only reused if the page they came from is unchanged
const build = crypto.createHash('sha1').update(fs.readFileSync(html)).update(`${SAMPLES} ss${SS} cq16${KEEP_ENDS ? ' first-cut-ends' : ''}`).digest('hex').slice(0, 10);
const work = path.join(ROOT, '.film', TEST ? `${build}-test` : build);
if (TEST) fs.rmSync(work, { recursive: true, force: true });
const media = path.join(ROOT, 'media');
fs.mkdirSync(work, { recursive: true });
fs.mkdirSync(path.join(media, 'stills'), { recursive: true });

const url = await serveStatic(dist);
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: SS });
const errors = watchPage(page);
await page.goto(`${url}?hud=0&q=film&shot=1`);
await assertGpu(page);
await page.waitForFunction(() => window.__era?.ready, null, { timeout: 300000 });
const drawn = await page.evaluate(() => [window.__era.renderer.domElement.width, window.__era.renderer.domElement.height]);
console.log(`[film] drawing at ${drawn.join('x')}, delivering ${W}x${H}`);
if (drawn[0] !== W * SS || drawn[1] !== H * SS) throw new Error(`expected ${W * SS}x${H * SS}`);
const duration = await page.evaluate(() => window.__era.film.duration);
const total = Math.round((TEST || duration) * FPS);

const preroll = (t) => page.evaluate((t) => window.__era.film.preroll(t), t);
const draw = (t, o) => page.evaluate(([t, o]) => window.__era.film.frame(t, o), [t, o]);
const grab = () => page.screenshot({ type: 'jpeg', quality: 98 });
const check = () => { if (errors.length) throw new Error(`the page reported errors:\n${errors.slice(0, 5).join('\n')}`); };

async function stills() {
  for (const [name, t] of STILLS) {
    await preroll(t);
    await draw(t, { samples: 24, shutter: 0 });
    const big = path.join(work, `still-${name}.jpg`);
    fs.writeFileSync(big, await page.screenshot({ type: 'jpeg', quality: 98 }));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', big, '-vf', `scale=${W}:${H}:flags=lanczos`, '-q:v', '2', path.join(media, 'stills', `${name}.jpg`)], { stdio: 'inherit' });
    console.log(`[film] still ${name} at ${t} s`);
  }
  check();
}

if (flag('bench')) {
  let ms = 0, n = 0;
  for (const t of [1, 12, 29, 37, 46, 57, 70]) {
    await preroll(t);
    await draw(t, { samples: SAMPLES });
    const a = performance.now();
    for (let i = 1; i <= 4; i++) { await draw(t + i / FPS, { samples: SAMPLES }); await grab(); n++; }
    ms += performance.now() - a;
    fs.writeFileSync(path.join(work, `bench-${t}.jpg`), await grab());
  }
  check();
  const each = ms / n;
  console.log(`[film] ${each.toFixed(0)} ms per frame with ${SAMPLES} sub-frames; ${total} frames ≈ ${((each * total) / 60000).toFixed(0)} min (build ${build})`);
  await bye(0);
}

if (flag('stills')) { await stills(); await bye(0); }

const nvenc = (rate) => [
  '-c:v', 'h264_nvenc', '-preset', 'p7', '-tune', 'hq', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-rc', 'vbr', ...rate,
  '-g', '120', '-bf', '3', '-spatial-aq', '1', '-temporal-aq', '1',
  '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
];

function encoder(file, first, last) {
  // CPU on purpose: scale_cuda cannot do the JPEG-to-BT.709 colour conversion in the same pass
  const convert = `scale=${W}:${H}:flags=lanczos+accurate_rnd+full_chroma_int:in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p`;
  const frames = Math.round(duration * FPS);
  const ends = KEEP_ENDS && touchesEnds(first, last, frames) ? withFirstCutEnds({ first, total: frames, fps: FPS, convert }) : null;
  const ff = spawn('ffmpeg', [
    '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', `${FPS}`, '-c:v', 'mjpeg', '-i', '-',
    ...(ends ? [...ends.input, '-filter_complex', ends.graph, '-map', '[v]'] : ['-vf', convert]),
    ...nvenc(['-cq', '16', '-b:v', '0', '-maxrate', '120M', '-bufsize', '240M']), file,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((resolve, reject) => {
    ff.on('error', reject);
    ff.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
  done.catch(() => {});
  onExit(() => { if (ff.exitCode === null) ff.kill(); });
  const write = (buf) => new Promise((resolve, reject) => ff.stdin.write(buf, (e) => (e ? reject(e) : resolve())));
  return { write, async end() { ff.stdin.end(); await done; } };
}

const parts = [];
const started = performance.now();
let rendered = 0;
for (let first = 0; first < total; first += PART) {
  const name = `part-${String(first / PART).padStart(3, '0')}.mp4`;
  const file = path.join(work, name);
  parts.push(file);
  if (fs.existsSync(file)) { console.log(`[film] ${name} already rendered`); continue; }
  const temp = path.join(work, `writing-${name}`);
  const last = Math.min(total, first + PART);
  const enc = encoder(temp, first, last);
  await preroll(first / FPS);
  for (let i = first; i < last; i++) {
    await draw(i / FPS, { fps: FPS, samples: SAMPLES });
    await enc.write(await grab());
    rendered++;
    if (i % 60 === 59) {
      const each = (performance.now() - started) / rendered;
      console.log(`[film] ${i + 1}/${total}  ${each.toFixed(0)} ms/frame  about ${(((total - i - 1) * each) / 60000).toFixed(0)} min left`);
      check();
    }
  }
  await enc.end();
  check();
  fs.renameSync(temp, file);
}

console.log('[film] recording the soundtrack');
const wav = path.join(work, 'sound.wav');
fs.writeFileSync(wav, Buffer.from(await page.evaluate(() => window.__era.film.soundtrack()), 'base64'));

const list = path.join(work, 'parts.txt');
fs.writeFileSync(list, parts.map((p) => `file '${p.replaceAll('\\', '/')}'`).join('\n'));
const folder = TEST ? work : media;
const out = path.join(folder, 'era-world-film.mp4');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', 'volume=4dB', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' });

// two delivery copies, both made from the master
const copy = (name, rate, audio) => {
  const file = path.join(folder, name);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-hwaccel', 'cuda', '-i', out, ...nvenc(rate), '-c:a', ...audio, '-movflags', '+faststart', file], { stdio: 'inherit' });
  return file;
};
const forX = copy('era-world-film-x.mp4', ['-cq', '17', '-b:v', '38M', '-maxrate', '55M', '-bufsize', '110M'], ['aac', '-b:a', '256k', '-ar', '48000']);
const forGitHub = copy('era-world-film-github.mp4', ['-multipass', 'fullres', '-b:v', '9M', '-maxrate', '14M', '-bufsize', '28M'], ['aac', '-b:a', '160k', '-ar', '48000']);
if (fs.statSync(forGitHub).size > 99e6) throw new Error(`the GitHub copy is ${(fs.statSync(forGitHub).size / 1e6).toFixed(0)} MB, over the 100 MB limit`);

if (!TEST) {
  await stills();
  // the animated picture at the top of the README: nine short moments cut out of the film
  const moments = [0.6, 11.4, 19.4, 28.8, 36.8, 46.2, 57.0, 61.6, 71.2];
  const inputs = moments.flatMap((t) => ['-ss', `${t}`, '-t', '1.1', '-i', out]);
  const graph = `${moments.map((_, i) => `[${i}:v]`).join('')}concat=n=${moments.length}:v=1:a=0,fps=12,scale=880:-2:flags=lanczos[v]`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', graph, '-map', '[v]', '-c:v', 'libwebp_anim', '-quality', '68', '-compression_level', '6', '-loop', '0', path.join(media, 'reel.webp')], { stdio: 'inherit' });
  console.log(`[film] reel ${(fs.statSync(path.join(media, 'reel.webp')).size / 1e6).toFixed(1)} MB`);
}

for (const file of [out, forX, forGitHub]) {
  const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,profile,pix_fmt,width,height,r_frame_rate,color_space:format=duration,size,bit_rate', '-of', 'compact', file]).toString();
  console.log(`[film] ${file}\n${probe}`);
}
console.log(`[film] done in ${((performance.now() - started) / 60000).toFixed(1)} min`);
await bye(0);

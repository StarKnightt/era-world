// Shared harness for every tool: a vite server (or the built page), a Chromium that is proven to be on the
// NVIDIA GPU, and teardown on every exit path so nothing is ever left running.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const cleanups = [];
let closing = false;
export async function bye(code = 0, why) {
  if (closing) return;
  closing = true;
  if (why) console.error('[teardown]', why?.stack ?? why);
  for (const fn of cleanups.reverse()) {
    try { await fn(); } catch { /* keep closing */ }
  }
  process.exit(code);
}
process.on('SIGINT', () => bye(130, 'interrupted'));
process.on('SIGTERM', () => bye(143, 'terminated'));
process.on('uncaughtException', (e) => bye(1, e));
process.on('unhandledRejection', (e) => bye(1, e));
export const onExit = (fn) => cleanups.push(fn);

/** Start a vite dev server on a free port. */
export async function startDev() {
  const { createServer } = await import('vite');
  const server = await createServer({ root: path.join(ROOT, 'src'), configFile: path.join(ROOT, 'vite.config.js'), server: { port: 0, host: '127.0.0.1', hmr: false }, logLevel: 'error' });
  await server.listen();
  onExit(() => server.close());
  const { port } = server.httpServer.address();
  return `http://127.0.0.1:${port}/`;
}

/** Serve one folder statically (for the built page). */
export async function serveStatic(dir) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4' };
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const f = path.join(dir, u === '/' ? 'index.html' : u);
    if (!f.startsWith(dir) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  onExit(() => { srv.closeAllConnections?.(); srv.close(); });
  return `http://127.0.0.1:${srv.address().port}/`;
}

export const GPU_ARGS = [
  '--use-angle=d3d11',
  '--use-gl=angle',
  '--enable-gpu',
  '--enable-gpu-rasterization',
  '--ignore-gpu-blocklist',
  '--force_high_performance_gpu',
  '--enable-unsafe-webgpu',
  '--autoplay-policy=no-user-gesture-required',
];

export async function launchBrowser({ headless = true, extraArgs = [] } = {}) {
  const browser = await chromium.launch({ headless, channel: 'chromium', args: [...GPU_ARGS, ...extraArgs] });
  onExit(() => browser.close());
  return browser;
}

/** Fails loudly unless the page can get a WebGPU adapter on the NVIDIA card. */
export async function assertGpu(page) {
  const info = await page.evaluate(async () => {
    const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    const gl = document.createElement('canvas').getContext('webgl2');
    const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
    return {
      webgpu: a ? `${a.info.vendor} ${a.info.architecture} ${a.info.description}` : null,
      webgl: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'none',
    };
  });
  console.log(`[gpu] webgpu: ${info.webgpu} | webgl: ${info.webgl}`);
  if (!info.webgpu || !/nvidia/i.test(info.webgpu)) throw new Error(`not on the NVIDIA GPU: ${JSON.stringify(info)}`);
  if (/swiftshader|llvmpipe|software|basic render/i.test(info.webgpu + info.webgl)) throw new Error(`CPU rasteriser: ${JSON.stringify(info)}`);
}

/** Collects console errors and WebGPU validation messages. */
export function watchPage(page, { echo = false } = {}) {
  const errors = [];
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' || /WebGPU|WGSL|THREE\.(WebGPU|TSL|NodeBuilder)|validation/i.test(t) && m.type() === 'warning') errors.push(`[${m.type()}] ${t}`);
    if (echo || /^\[(era|gpu|perf|flyers|film)\]/.test(t)) console.log(`  page: ${t}`);
  });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.stack || e.message}`));
  return errors;
}

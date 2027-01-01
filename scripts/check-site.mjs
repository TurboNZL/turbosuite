#!/usr/bin/env node
import { createHash } from 'node:crypto';
// Serves site/ and checks it in a real Chromium: the written pages (?plain) for a request to another host, a failed request, a console or
// page error, a broken image or link, sideways scrolling and the vibecoded notice; then the drawn site, that it comes up and draws.
// Usage: node scripts/check-site.mjs [--shots <dir>]
//   PLAYWRIGHT_MODULE=<path to playwright's index.mjs> if `playwright` is not resolvable (in the cloud sandbox: /opt/node-tools/node_modules/playwright/index.mjs)
//   CHROMIUM=<binary> (default: the one Playwright installed)
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../site', import.meta.url)));
const argv = process.argv.slice(2), shotsDir = argv.includes('--shots') ? resolve(argv[argv.indexOf('--shots') + 1]) : null;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.txt': 'text/plain', '.json': 'application/json' };

// the headers Cloudflare Pages will send for every path (the `/*` block of site/_headers), so a policy that breaks the page fails here
const allHeaders = {};
{
  let on = false;
  for (const line of (await readFile(join(root, '_headers'), 'utf8')).split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!line.startsWith(' ')) { on = line.trim() === '/*'; continue; }
    if (on) { const i = line.indexOf(':'); allHeaders[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  }
  if (!allHeaders['Content-Security-Policy']) { console.log('FAIL site/_headers has no Content-Security-Policy in its /* block'); process.exit(1); }
}

const server = createServer(async (req, res) => {
  try {
    let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (p.endsWith('/')) p += 'index.html';
    const file = join(root, p);
    if (!file.startsWith(root)) throw new Error('outside');
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', ...allHeaders });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const problems = [];
const bad = (where, msg) => { problems.push(`${where}: ${msg}`); console.log('FAIL', where, msg); };

function watch(page, tag) {
  const seen = [];
  page.on('pageerror', (e) => bad(tag, `page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') bad(tag, `console ${m.type()}: ${m.text()}`); });
  page.on('request', (r) => { seen.push(new URL(r.url()).pathname); if (!r.url().startsWith(origin) && !r.url().startsWith('data:')) bad(tag, `outside request: ${r.url()}`); });
  page.on('requestfailed', (r) => bad(tag, `request failed: ${r.url()} (${r.failure()?.errorText})`));
  page.on('response', (r) => { if (r.url().startsWith(origin) && r.status() >= 400) bad(tag, `HTTP ${r.status()}: ${r.url()}`); });
  return seen;
}

// the written pages (?plain: what a browser without WebGL 2 gets)
for (const [name, path] of [['home', '/?plain'], ['about', '/about/?plain']]) {
  for (const [size, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
    const tag = `${name}/${size}`, page = await (await browser.newContext({ viewport: { width, height } })).newPage();
    watch(page, tag);
    await page.goto(origin + path, { waitUntil: 'load' });
    const seen = await page.evaluate(() => ({
      over: document.documentElement.scrollWidth - window.innerWidth,
      broken: [...document.images].filter((i) => !i.naturalWidth || !i.hasAttribute('alt') || !i.hasAttribute('width') || !i.hasAttribute('height')).map((i) => i.src),
      note: document.querySelector('.hero-note a')?.getAttribute('href'), foot: document.querySelector('.site-foot')?.textContent ?? '',
      footLink: !!document.querySelector('.site-foot a[href="/about/"]'), nav: !!document.querySelector('.site-nav a[href="/about/"]'),
    }));
    if (seen.over > 0) bad(tag, `scrolls sideways by ${seen.over}px`);
    if (seen.broken.length) bad(tag, `broken or unlabelled images: ${seen.broken.join(', ')}`);
    if (name === 'home' && seen.note !== '/about/') bad('notice', 'the hero note must link to /about/');
    if (!/vibecoded/i.test(seen.foot) || !seen.footLink || !seen.nav) bad('notice', 'the top bar and footer must link to /about/, and the footer must say vibecoded');
    if (shotsDir) await page.screenshot({ path: join(shotsDir, `plain-${name}-${size}.png`), fullPage: true });
  }
}
for (const f of ['index.html', 'about/index.html']) {
  const html = await readFile(join(root, f), 'utf8');
  for (const [, u] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|data:|#)/.test(u)) continue;
    const bare = u.split(/[?#]/)[0], target = bare.endsWith('/') ? bare + 'index.html' : bare;
    try { await stat(join(root, target)); } catch { bad(`links ${f}`, `missing file ${u}`); }
  }
}
await browser.close();

// the drawn site (native/web): it takes over where there is WebGL 2, says what it must, and keeps the address
{
  const content = JSON.parse(await readFile(join(root, 'content.json'), 'utf8'));
  if (!/vibecoded/i.test(content.notice) || !content.about.some((n) => /vibecoded/i.test(n.text))) bad('drawn', 'content.json must say the apps are vibecoded');
  for (const a of content.apps) if (a.icon) await stat(join(root, a.icon)).catch(() => bad('drawn', `${a.id}: no icon at ${a.icon}`));
  const gl = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const hash = createHash('sha256');
  for (const f of ['assets/app.js', 'assets/boot.js', 'assets/site.css', 'wasm/site.js', 'wasm/site_bg.wasm']) hash.update(await readFile(join(root, f)));
  if (!(await readFile(join(root, 'index.html'), 'utf8')).includes(`/assets/app.js?v=${hash.digest('hex').slice(0, 10)}`)) bad('drawn', 'the pages name an older build: run node scripts/make-pages.mjs');
  const png = await readFile(join(root, 'icon-192.png'));
  for (const [name, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
    const page = await (await gl.newContext({ viewport: { width, height } })).newPage();
    // screenshots from the apps' repositories are stood in for: the check asks nothing of the network
    await page.route('https://raw.githubusercontent.com/**', (r) => (r.request().url().endsWith('.json') ? r.fulfill({ json: [], headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ body: png, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } })));
    page.on('pageerror', (e) => bad(`drawn/${name}`, `page error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') bad(`drawn/${name}`, `console error: ${m.text()}`); });
    for (const hash of ['', '#app/turbomusic', '#about', '#look']) {
      await page.goto(`${origin}/${hash}`);
      await page.reload();
      await page.waitForSelector('html.drawn', { timeout: 60000 }).catch(() => bad(`drawn/${name}`, `${hash || 'home'} was never drawn`));
      await page.waitForTimeout(1500);
      if (shotsDir) await page.screenshot({ path: join(shotsDir, `drawn-${name}-${hash.replace(/\W+/g, '-') || 'home'}.png`) });
    }
  }
  await gl.close();
}
server.close();
if (problems.length) { console.log(`\n${problems.length} problem(s)`); process.exit(1); }
console.log('\nsite ok');

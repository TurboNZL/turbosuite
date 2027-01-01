// The drawn site: the engine's painter in WebAssembly (native/web) over content.json. The plain page stays when the browser cannot
// (no WebAssembly or WebGL 2), when something fails, or when ?plain is in the address. This file fetches, remembers and keeps the address.
const RAW = 'https://raw.githubusercontent.com/TurboNZL';
const kept = (k) => { try { return localStorage.getItem(`suite.${k}`) || ''; } catch { return ''; } };
let wasm, canvas;
// make-pages stamps the address of this file with what the drawn site is made of, so no cache mixes an old part with a new one
const stamp = new URL(import.meta.url).search;
const asked = new Set();
// which app's logo belongs to a screenshot: it stands in while the picture loads, and sits in the corner of the app's card
const logos = new Map();
const image = (url) => new Promise((done, failed) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => done(i); i.onerror = failed; i.src = url; });
const sheet = (width, height) => Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });
const hand = (url, to) => wasm.give(url, to.canvas.width, to.canvas.height, new Uint8Array(to.getImageData(0, 0, to.canvas.width, to.canvas.height).data.buffer));
/** The logo in the middle of a plate of its own ground colour. */
function plate(logo, width, height) {
  const to = sheet(width, height), side = Math.round(height * 0.6), x = (width - side) / 2, y = (height - side) / 2;
  to.drawImage(logo, x, y, side, side);
  const [r, g, b] = to.getImageData(x + 2, y + 2, 1, 1).data;
  to.globalCompositeOperation = 'destination-over';
  to.fillStyle = `rgb(${r}, ${g}, ${b})`;
  to.fillRect(0, 0, width, height);
  return to;
}
/** A screenshot, with the logo's plate handed over first. */
async function screenshot(url) {
  const main = url.endsWith('#main'), src = logos.get(url.split('#')[0]);
  const logo = src ? await image(src).catch(() => null) : null;
  const loading = image(url);
  let loaded = false;
  loading.then(() => { loaded = true; }, () => {});
  await Promise.resolve();
  if (logo && !loaded) hand(url, main ? plate(logo, 640, 360) : plate(logo, 1440, 900));
  const picture = await loading;
  if (main) {
    // the top of it, filling the card's plate
    const to = sheet(640, 360);
    const scale = Math.max(640 / picture.naturalWidth, 360 / picture.naturalHeight);
    to.drawImage(picture, (640 - picture.naturalWidth * scale) / 2, 0, picture.naturalWidth * scale, picture.naturalHeight * scale);
    if (logo) {
      const side = 76, x = 640 - side - 16, y = 360 - side - 16;
      to.save();
      to.beginPath(); to.roundRect(x, y, side, side, 20); to.shadowColor = 'rgba(0, 0, 0, 0.55)'; to.shadowBlur = 14; to.fill(); to.shadowColor = 'transparent'; to.clip();
      to.drawImage(logo, x, y, side, side);
      to.restore();
      to.beginPath(); to.roundRect(x, y, side, side, 20); to.strokeStyle = 'rgba(255, 255, 255, 0.28)'; to.lineWidth = 2; to.stroke();
    }
    return hand(url, to);
  }
  // a phone's screen is shown narrow and whole: centred in a 9:16 frame, which the painter would otherwise cut it to
  const tall = picture.naturalHeight > picture.naturalWidth * 1.2;
  const drawnWide = Math.min(picture.naturalWidth, tall ? 520 : 1600);
  const height = Math.round((picture.naturalHeight * drawnWide) / picture.naturalWidth);
  const width = tall ? Math.max(drawnWide, Math.round((height * 9) / 16)) : drawnWide;
  const to = sheet(width, height);
  to.drawImage(picture, (width - drawnWide) / 2, 0, drawnWide, height);
  return hand(url, to);
}

/** An app's repository may say which screenshots to show: docs/screenshots/site.json, [{"file": "home.png", "caption": "…"}]. */
async function list(hash) {
  const app = /^#?app\/([a-z0-9-]+)$/.exec(hash)?.[1];
  if (!app || asked.has(app)) return;
  asked.add(app);
  try {
    const answer = await fetch(`${RAW}/${app}/HEAD/docs/screenshots/site.json`);
    if (!answer.ok) return;
    const shots = (await answer.json()).filter((s) => /^[\w-]+\.(png|webp|jpe?g)$/.test(s.file)).slice(0, 8);
    for (const s of shots) logos.set(`${RAW}/${app}/HEAD/docs/screenshots/${s.file}`, logos.get(app));
    wasm.shots(app, JSON.stringify(shots.map((s) => ({ url: `${RAW}/${app}/HEAD/docs/screenshots/${s.file}`, caption: String(s.caption ?? '') }))));
  } catch { /* the bundled ones stay */ }
}

window.site = {
  want(url) {
    // a card shows the icon smaller, on a wide plate of the icon's own ground colour
    const card = url.endsWith('#card');
    if (!card && !url.endsWith('.svg')) return void screenshot(url).catch(() => { /* the logo stays */ });
    image(url).then((picture) => {
      if (card) return hand(url, plate(picture, 480, 270));
      const to = sheet(192, 192);
      to.drawImage(picture, 0, 0, 192, 192);
      hand(url, to);
    }, () => {});
  },
  route(hash) {
    history.pushState(null, '', hash ? `/#${hash}` : '/');
    list(hash);
  },
  save(key, value) { try { localStorage.setItem(`suite.${key}`, value); } catch { /* not remembered */ } },
  leave(url) { location.assign(url); },
  shown(ground) {
    document.documentElement.classList.remove('drawing');
    document.documentElement.classList.add('drawn');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', ground);
    canvas = document.querySelector('body > canvas');
    canvas?.focus();
  },
};

const gaveUp = (why) => { document.documentElement.classList.remove('drawing'); console.warn(why); };

async function begin() {
  // asked for once, the written pages stay for this visit, so their links keep working as written pages
  try {
    if (new URLSearchParams(location.search).has('plain')) sessionStorage.setItem('suite.plain', '1');
    if (sessionStorage.getItem('suite.plain')) return;
  } catch { if (location.search.includes('plain')) return; }
  if (!document.createElement('canvas').getContext('webgl2')) return;
  document.documentElement.classList.add('drawing');
  const [module, content] = await Promise.all([import(`/wasm/site.js${stamp}`), fetch('/content.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.status))))]);
  await module.default({ module_or_path: `/wasm/site_bg.wasm${stamp}` });
  wasm = module;
  const about = location.pathname.startsWith('/about');
  if (about) history.replaceState(null, '', '/#about');
  addEventListener('popstate', () => { wasm.go(location.hash); list(location.hash); });
  const apps = JSON.parse(content).apps;
  for (const a of apps) {
    logos.set(a.id, a.icon);
    for (const s of a.shots) logos.set(s.url, a.icon);
    if (!a.links.length) asked.add(a.id); // no public repository to ask
  }
  wasm.start(content, location.hash, kept('look'), kept('palette'));
  list(location.hash);
  // the cards show each app's first screenshot, so every repository is asked once
  for (const a of apps) list(`#app/${a.id}`);
}
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', () => begin().catch(gaveUp)); else begin().catch(gaveUp);

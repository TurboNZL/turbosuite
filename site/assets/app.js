// The drawn site: the engine's painter in WebAssembly (native/web) over content.json. The plain page stays when the browser cannot
// (no WebAssembly or WebGL 2), when something fails, or when ?plain is in the address. This file fetches, remembers and keeps the address.
const RAW = 'https://raw.githubusercontent.com/TurboNZL';
const kept = (k) => { try { return localStorage.getItem(`suite.${k}`) || ''; } catch { return ''; } };
let wasm, canvas;
// make-pages stamps the address of this file with what the drawn site is made of, so no cache mixes an old part with a new one
const stamp = new URL(import.meta.url).search;
const asked = new Set();

/** An app's repository may say which screenshots to show: docs/screenshots/site.json, [{"file": "home.png", "caption": "…"}]. */
async function list(hash) {
  const app = /^#?app\/([a-z0-9-]+)$/.exec(hash)?.[1];
  if (!app || asked.has(app)) return;
  asked.add(app);
  try {
    const answer = await fetch(`${RAW}/${app}/HEAD/docs/screenshots/site.json`);
    if (!answer.ok) return;
    const shots = (await answer.json()).filter((s) => /^[\w-]+\.(png|webp|jpe?g)$/.test(s.file)).slice(0, 8);
    wasm.shots(app, JSON.stringify(shots.map((s) => ({ url: `${RAW}/${app}/HEAD/docs/screenshots/${s.file}`, caption: String(s.caption ?? '') }))));
  } catch { /* the bundled ones stay */ }
}

window.site = {
  want(url) {
    const picture = new Image();
    picture.crossOrigin = 'anonymous';
    picture.onload = () => {
      // a card shows the icon smaller, on a wide plate of the icon's own ground colour
      const card = url.endsWith('#card');
      // a screenshot standing for an app on its card: the top of it, filling the plate
      if (url.endsWith('#main')) {
        const to = Object.assign(document.createElement('canvas'), { width: 640, height: 360 }).getContext('2d', { willReadFrequently: true });
        const scale = Math.max(640 / picture.naturalWidth, 360 / picture.naturalHeight);
        to.drawImage(picture, (640 - picture.naturalWidth * scale) / 2, 0, picture.naturalWidth * scale, picture.naturalHeight * scale);
        wasm.give(url, 640, 360, new Uint8Array(to.getImageData(0, 0, 640, 360).data.buffer));
        return;
      }
      const icon = card || url.endsWith('.svg');
      // a phone's screen is shown narrow and whole: centred in a 9:16 frame, which the painter would otherwise cut it to
      const tall = !icon && picture.naturalHeight > picture.naturalWidth * 1.2;
      const drawnWide = icon ? 192 : Math.min(picture.naturalWidth, tall ? 520 : 1600);
      const height = card ? 270 : icon ? 192 : Math.round((picture.naturalHeight * drawnWide) / picture.naturalWidth);
      const width = card ? 480 : tall ? Math.max(drawnWide, Math.round((height * 9) / 16)) : drawnWide;
      const to = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });
      to.drawImage(picture, (width - drawnWide) / 2, card ? (height - drawnWide) / 2 : 0, drawnWide, card ? drawnWide : height);
      if (card) {
        const [r, g, b] = to.getImageData((width - drawnWide) / 2 + 2, (height - drawnWide) / 2 + 2, 1, 1).data;
        to.globalCompositeOperation = 'destination-over';
        to.fillStyle = `rgb(${r}, ${g}, ${b})`;
        to.fillRect(0, 0, width, height);
      }
      wasm.give(url, width, height, new Uint8Array(to.getImageData(0, 0, width, height).data.buffer));
    };
    picture.src = url;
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
  wasm.start(content, location.hash, kept('look'), kept('palette'));
  list(location.hash);
  // the cards show each app's first screenshot, so every repository is asked once
  for (const a of JSON.parse(content).apps) list(`#app/${a.id}`);
}
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', () => begin().catch(gaveUp)); else begin().catch(gaveUp);

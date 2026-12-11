// Kadrom uygulama simgesi ve açılış ekranı: siyah zemin, lime forma + K, KADROM yazısı.
// Kullanım (puppeteer-core ve Chrome gerekir, projeye bağımlılık olarak eklenmedi):
//   npm i --no-save puppeteer-core && node scripts/brand-assets.mjs "$PWD" && pnpm cap:assets
// Çıktı: assets/*.png (@capacitor/assets girdileri)
import puppeteer from 'puppeteer-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2];
const out = join(root, 'assets');
mkdirSync(out, { recursive: true });
const font = `data:font/woff2;base64,${readFileSync(`${root}/node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-800-normal.woff2`).toString('base64')}`;

const INK = '#070708';
const LIME = '#D2FF3C';
const SHIRT = 'M20 14l8-4c1.5 3 6.5 3 8 0l8 4 10 8-5 9-5-3v24H20V28l-5 3-5-9z';

// Forma + göğüste K. Merkez (32, 31); scale ile büyüklük.
const mark = (scale, { k = true } = {}) => `
  <g transform="translate(32 32) scale(${scale}) translate(-32 -31)">
    <path d="${SHIRT}" fill="${LIME}"/>
    ${k ? `<text x="32" y="45.5" text-anchor="middle" font-family="BC" font-weight="800" font-size="21" fill="${INK}">K</text>` : ''}
  </g>`;

const page = (size, svg, transparent = false) => `<!doctype html><html><head><style>
  @font-face { font-family: BC; src: url(${font}) format('woff2'); font-weight: 800; }
  html, body { margin: 0; width: ${size}px; height: ${size}px; background: ${transparent ? 'transparent' : INK}; overflow: hidden; }
  svg { display: block; width: ${size}px; height: ${size}px; }
</style></head><body>${svg}</body></html>`;

const square = (inner, bg = true) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${bg ? `<rect width="64" height="64" fill="${INK}"/>` : ''}${inner}</svg>`;

// Açılış: ortada forma, altında KADROM. Telefonlar kareyi ortadan kırptığı için içerik merkezde dar tutulur.
const splash = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2732 2732">
  <rect width="2732" height="2732" fill="${INK}"/>
  <g transform="translate(1366 1210) scale(9) translate(-32 -31)">
    <path d="${SHIRT}" fill="${LIME}"/>
    <text x="32" y="45.5" text-anchor="middle" font-family="BC" font-weight="800" font-size="21" fill="${INK}">K</text>
  </g>
  <text x="1366" y="1700" text-anchor="middle" font-family="BC" font-weight="800" font-size="190" letter-spacing="6" fill="${LIME}">KADROM</text>
</svg>`;

const jobs = [
  ['icon-only.png', 1024, square(mark(1.08))],
  // Android uyarlanabilir simge: görünür alan ortadaki ~%66; forma daha küçük.
  ['icon-foreground.png', 1024, square(mark(0.78), false), true],
  ['icon-background.png', 1024, square('')],
  ['splash.png', 2732, splash],
  ['splash-dark.png', 2732, splash],
];

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
try {
  const p = await browser.newPage();
  for (const [name, size, svg, transparent] of jobs) {
    await p.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
    await p.setContent(page(size, svg, transparent), { waitUntil: 'load' });
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: join(out, name), omitBackground: Boolean(transparent) });
    console.log('yazıldı', name);
  }
} finally {
  await browser.close();
}

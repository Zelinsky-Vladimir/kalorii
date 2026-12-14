// Делает PNG-иконки для iPhone и Windows из рисунка ниже.
// Запуск: npm run icons
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const art = `
  <circle cx="256" cy="256" r="150" fill="none" stroke="#20242C" stroke-width="56"/>
  <circle cx="256" cy="256" r="150" fill="none" stroke="#9BE36A" stroke-width="56" stroke-linecap="round" stroke-dasharray="612 943" transform="rotate(-90 256 256)"/>
  <circle cx="256" cy="256" r="48" fill="#9BE36A"/>`;

const svg = (radius, scale) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${radius}" fill="#0E1014"/>
  <g transform="translate(${256 - 256 * scale} ${256 - 256 * scale}) scale(${scale})">${art}</g>
</svg>`);

const out = (name) => fileURLToPath(new URL(`../public/${name}`, import.meta.url));
const root = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));

// десктопное приложение (Electron): иконка установщика/окна и значок в трее
await sharp(svg(112, 1)).resize(512, 512).png().toFile(root('build/icon.png'));
await sharp(svg(112, 1)).resize(256, 256).png().toFile(root('electron/assets/icon.png'));
await sharp(svg(96, 1)).resize(32, 32).png().toFile(root('electron/assets/tray.png'));

await sharp(svg(112, 1)).resize(192, 192).png().toFile(out('pwa-192.png'));
await sharp(svg(112, 1)).resize(512, 512).png().toFile(out('pwa-512.png'));
// maskable: фон на весь квадрат, рисунок меньше, чтобы его не обрезало
await sharp(svg(0, 0.75)).resize(512, 512).png().toFile(out('pwa-maskable-512.png'));
// iPhone сам скругляет углы, поэтому квадрат без прозрачности
await sharp(svg(0, 1)).resize(180, 180).png().toFile(out('apple-touch-icon.png'));
console.log('Иконки готовы в папке public/');

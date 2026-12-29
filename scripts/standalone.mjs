import { readFile, writeFile } from 'node:fs/promises';

const dist = new URL('../dist/', import.meta.url);
const html = await readFile(new URL('index.html', dist), 'utf8');
const script = html.match(/<script\b[^>]+src="([^"]+)"[^>]*><\/script>/);
const stylesheet = html.match(/<link\s+rel="stylesheet"[^>]+href="([^"]+)"[^>]*>/);
const icon = html.match(/<link\s+rel="icon"[^>]+href="([^"]+)"[^>]*>/);
if (!script || !stylesheet || !icon) throw new Error('В сборке не найдены ресурсы страницы.');

const [js, css, svg] = await Promise.all([
  readFile(new URL(script[1], dist), 'utf8'),
  readFile(new URL(stylesheet[1], dist), 'utf8'),
  readFile(new URL(icon[1], dist)),
]);
const standalone = html
  .replace(script[0], () => `<script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script>`)
  .replace(stylesheet[0], () => `<style>${css}</style>`)
  .replace(icon[0], () => `<link rel="icon" href="data:image/svg+xml;base64,${svg.toString('base64')}">`);
await writeFile(new URL('partitura-gor.html', dist), standalone);

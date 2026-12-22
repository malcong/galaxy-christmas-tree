import { build } from 'vite';
import { readFile, readdir, mkdir, cp, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const root = 'dist-local';
const options = { mode: 'offline', base: './', logLevel: 'warn' };

// 局域网版只在点手势时加载识别引擎，音乐也保留逐首加载。
await build({ ...options, build: { outDir: root + '/car/site' } });
await cp('scripts/car', root + '/car', { recursive: true });

// 车机浏览器可能未开放 WebGL 2。可选的本地短片只在用户点击时加载。
if (process.argv[2]) {
  const site = root + '/car/site/';
  await cp(process.argv[2], site + 'starlight.mp4');
  const link = '<a class="clip-link" href="./film.html">播放 15 秒本地短片 ↗</a>';
  const index = (await readFile(site + 'index.html', 'utf8'))
    .replace('<div id="share-fallback"', link + '<div id="share-fallback"')
    .replace('<div id="status"', link + '<div id="status"');
  await writeFile(site + 'index.html', index);
  await writeFile(site + 'film.html', `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>星河圣诞树 · 本地短片</title>
    <style>body{margin:0;background:#000}video{width:100vw;height:100vh;display:block}a{position:fixed;left:18px;top:18px;padding:12px 18px;background:#08122cca;color:#ffe5ab;border-radius:30px;text-decoration:none;font:16px system-ui}</style>
    <video src="starlight.mp4" controls playsinline loop autoplay></video><a href="./">返回互动场景</a></html>`);
}

// 单文件版将模块合并，避免 file:// 的跨源限制。使用非执行型 script
// 存放模型，打开页面时不用解压两套 WASM 或解码整张歌单。
const { output } = await build({
  ...options,
  configFile: false,
  build: {
    copyPublicDir: false,
    write: false,
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});

const assets = new Map(output.map(entry => [entry.fileName, entry]));
const [{ code }] = output.filter(entry => entry.isEntry);
const stylesheet = output.find(entry => entry.fileName.endsWith('.css'));
const css = stylesheet.source
  .replace(/,\s*url\([^)]*\.woff\)\s*format\(["']?woff["']?\)/g, '')
  .replace(/url\(\.?\/?([^)]*\.woff2)\)/g, (_, path) =>
    'url(data:font/woff2;base64,' + Buffer.from((assets.get(path) || assets.get('assets/' + path)).source).toString('base64') + ')');
if (/url\((?!["']?data:)/.test(css)) throw new Error('还有未打包的 CSS 资源');

const icon = (await readFile('public/star.svg')).toString('base64');
const parts = [];
async function embed(path, compress) {
  const input = await readFile('public/' + path);
  const bytes = compress ? gzipSync(input) : input;
  parts.push('<script type="application/octet-stream" id="asset:./' + path + '">' + bytes.toString('base64') + '</script>');
}
for (const dir of ['audio/music', 'audio/fireworks']) {
  for (const name of (await readdir('public/' + dir)).sort()) {
    if (name.endsWith('.mp3')) await embed(dir + '/' + name, false);
  }
}
for (const name of (await readdir('public/mediapipe/wasm')).sort()) {
  if (!name.includes('_module_')) await embed('mediapipe/wasm/' + name, true);
}
await embed('mediapipe/hand_landmarker.task', true);
const credits = await Promise.all(['audio/music/credits.txt', 'fonts/great-vibes-OFL.txt', 'fonts/long-cang-OFL.txt']
  .map(path => readFile('public/' + path, 'utf8')));
parts.push('<script id="music-credits" type="text/plain">' + credits.join('\n\n') + '</script>');

const page = assets.get('index.html').source
  .replace(/<script type="module"[^>]*src="[^"]+"[^>]*><\/script>/, '')
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css + '</style>')
  .replace('href="./star.svg"', 'href="data:image/svg+xml;base64,' + icon + '"')
  .replace('</body>', () => '<div id="offline-assets" hidden>' + parts.join('\n') +
    '</div><script type="module">' + code.replace(/<\/script/gi, '<\\/script') + '</script></body>');
if (page.includes('src="./assets/') || !page.includes('<style>')) throw new Error('离线入口打包失败');
await mkdir(root, { recursive: true });
await writeFile(root + '/Christmas.html', page);
console.log('离线文件已生成  ' + root + '/Christmas.html  ' + (Buffer.byteLength(page) / 1048576).toFixed(1) + ' MiB');

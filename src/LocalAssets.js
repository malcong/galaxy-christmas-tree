// 在单文件版里按需读取资源，绕开 file:// 对相邻文件 fetch 的限制。
// 普通网页和局域网版不内嵌素材，由浏览器按需读取相对路径。
export const offline = import.meta.env?.MODE === 'offline';
const embedded = offline && typeof document !== 'undefined' && document.getElementById('offline-assets');

function assetData(path) {
  return embedded && document.getElementById('asset:' + path);
}

export function audioUrl(path) {
  const asset = assetData(path);
  if (!asset) return path;
  if (!asset.dataset.url) {
    const bytes = decode(asset.textContent);
    asset.dataset.url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
    asset.textContent = '';
  }
  return asset.dataset.url;
}

function decode(data) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(data);
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function readLocalModel(path) {
  const asset = assetData(path);
  if (!asset) return null;
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('此浏览器无法解压离线模型，请在新版 Chrome 或 Edge 中打开。');
  }
  const stream = new Blob([decode(asset.textContent)]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function setupLocalCredits() {
  const credits = document.getElementById('music-credits');
  if (!credits) return;
  const link = document.querySelector('.music-credit a');
  link.href = URL.createObjectURL(new Blob([credits.textContent], { type: 'text/plain;charset=utf-8' }));
}

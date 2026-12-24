// Temporary static preview. No request bodies, storage API, directory listing or proxy.
import { createServer } from 'node:http';
import { createReadStream, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { join, extname } from 'node:path';
const product = process.argv[2] === '--product';
const ip = process.argv[product ? 3 : 2];
const iface = Object.values(networkInterfaces()).flat().find(i => i.address === ip);
if (!iface || !/^(?:192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.|127\.0\.0\.1$)/.test(ip)) throw Error('Select local IPv4');
const root = fileURLToPath(new URL(product ? '../../../.qa/package-app/dist/' : '../../../.qa/ocr012/dist/', import.meta.url));
const port = product ? Number(process.argv[4] ?? 5173) : 5187;
const assets = new Set(readdirSync(join(root,'assets')).map(file => '/assets/' + file));
assets.add('/ocr-licenses.txt');
if(product) for(const name of ['food-sources.md','geist-OFL.txt','software-licenses.txt','index.html']) assets.add('/'+name);
const types = {'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html; charset=utf-8','.wasm':'application/wasm','.woff2':'font/woff2','.css':'text/css','.png':'image/png','.webp':'image/webp','.md':'text/plain; charset=utf-8','.txt':'text/plain; charset=utf-8'};
const local = address => address.split('.').every((part, i) => {
  const mask = Number(iface.netmask.split('.')[i]);
  return (Number(part) & mask) === (Number(ip.split('.')[i]) & mask);
});
createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (!local(req.socket.remoteAddress) || req.headers.host !== ip + ':' + port ||
    !['HEAD','GET'].includes(req.method) || (url !== '/' && !assets.has(url))) {
    res.writeHead(404).end(); return;
  }
  const file = join(root, url === '/' ? 'index.html' : url);
  res.writeHead(200, {
    'Content-Type': types[extname(file)] || 'application/octet-stream',
    'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
    'Cross-Origin-Resource-Policy':'same-origin', 'Cache-Control':'no-store',
    // The pinned Emscripten OpenCV bindings construct functions at runtime.
    'Content-Security-Policy':"default-src 'none'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' blob: data:; worker-src 'self' blob:; connect-src 'self' blob: data:; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"
  });
  if(req.method==='HEAD') return res.end();
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}).listen(port, ip, () => console.log('http://' + ip + ':' + port + '/'));

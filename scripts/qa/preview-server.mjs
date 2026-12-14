import { once } from 'node:events';
import { createReadStream, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { decodeStaticRequestPath } from '../utils/static-path.mjs';

const imageTypes = {
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};
const homepageTypes = {
  ...imageTypes,
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
};
const captureTypes = {
  ...imageTypes,
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
};

// The build finishes before preview starts. Only regular files from that build
// can be served. Request paths are lookup keys, never filesystem paths.
function indexBuild() {
  const files = new Map();
  const directories = new Set(['']);
  function visit(dir, prefix) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const key = prefix + '/' + entry.name;
      const file = join(dir, entry.name);
      if (entry.isDirectory()) {
        directories.add(key);
        visit(file, key);
      } else if (entry.isFile()) {
        files.set(key, file);
      }
    }
  }
  visit(resolve('dist'), '');
  return { files, directories };
}

function lookupKey(pathname) {
  if (!pathname?.startsWith('/') || pathname.includes('\\') || pathname.includes('\0')) return null;
  const segments = pathname.split('/').filter(Boolean);
  if (segments.some(part => part === '.' || part === '..')) return null;
  return segments.length ? '/' + segments.join('/') : '';
}

function createPreviewServer(mimeTypes, { decodePath = false, homepage = false } = {}) {
  const { files, directories } = indexBuild();
  return createServer((req, res) => {
    const rawPath = req.url.split('?')[0];
    const key = lookupKey(decodePath ? decodeStaticRequestPath(rawPath) : rawPath);
    let file = files.get(key);
    if (key !== null && !file) {
      if (homepage) {
        if (!key || !directories.has(key)) file = files.get('/index.html');
      } else if (directories.has(key)) {
        file = files.get(key + '/index.html');
      }
    }
    if (file) {
      const extension = extname(file);
      const mime = mimeTypes[homepage ? extension : extension.toLowerCase()];
      const stream = createReadStream(file);
      stream.once('open', () => {
        res.writeHead(200, { 'Content-Type': mime || 'application/octet-stream' });
        stream.pipe(res);
      });
      stream.once('error', () => {
        if (res.headersSent) res.destroy();
        else res.writeHead(404).end('Not found');
      });
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end(homepage ? 'Not Found' : 'Not found');
  });
}

export function createHomepagePreviewServer() {
  return createPreviewServer(homepageTypes, { homepage: true });
}

export function createCapturePreviewServer() {
  return createPreviewServer(captureTypes, { decodePath: true });
}

export async function startDesignPreviewServer(port) {
  const server = createPreviewServer({
    ...captureTypes,
    '.jpeg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.ttf': 'font/ttf',
  });
  await once(server.listen(port, '127.0.0.1'), 'listening');
  return server;
}

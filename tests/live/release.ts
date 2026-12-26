import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2' };
const BACKEND = { host: '127.0.0.1', port: 4180 };

/**
 * Stands in for nginx: files of one release with the headers of deploy/nginx/site.conf, everything under /api from
 * the real server. `use` switches the release like `onyviq deploy` does; files of the version before are gone then.
 */
export class Site {
  version: string | null = null;
  asked: string[] = [];
  /** An address of its own: the server limits how often one may ask. */
  readonly visitor = `10.${[...randomBytes(3)].join('.')}`;
  /** Milliseconds before the page itself is answered: a bad connection. */
  delay = 0;
  private constructor(private server: Server, private web: string, readonly url: string) {}
  static async start(web: string) {
    const server = createServer((req, res) => {
      const path = new URL(req.url!, 'http://x').pathname;
      if (path === '/api/config' && site.version) return void res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ ...CONFIG, version: site.version }));
      if (path.startsWith('/api/')) {
        const up = request({ ...BACKEND, method: req.method, path: req.url, headers: { ...req.headers, host: 'localhost:4180', 'x-forwarded-for': site.visitor, ...(req.headers.origin ? { origin: 'http://localhost:4180' } : {}) } }, (r) => {
          res.writeHead(r.statusCode!, r.headers);
          r.pipe(res);
        });
        up.on('error', () => res.writeHead(502).end());
        return void req.pipe(up);
      }
      site.asked.push(path);
      let file = join(site.web, path === '/' ? 'index.html' : path);
      if (!existsSync(file) || !statSync(file).isFile()) {
        if (path.startsWith('/assets/')) return void res.writeHead(404).end();
        file = join(site.web, 'index.html');
      }
      const s = statSync(file);
      const etag = `"${Math.floor(s.mtimeMs).toString(16)}-${s.size.toString(16)}"`;
      const headers = { etag, 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' };
      const answer = () => (req.headers['if-none-match'] === etag ? res.writeHead(304, headers).end() : res.writeHead(200, { ...headers, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file)));
      if (site.delay && file.endsWith('index.html')) setTimeout(answer, site.delay);
      else answer();
    });
    server.on('upgrade', (req, socket, head) => {
      const up = connect(BACKEND.port, BACKEND.host, () => {
        const headers = Object.entries({ ...req.headers, host: 'localhost:4180', origin: 'http://localhost:4180' }).map(([k, v]) => `${k}: ${v}`);
        up.write(`GET ${req.url} HTTP/1.1\r\n${headers.join('\r\n')}\r\n\r\n`);
        up.write(head);
        up.pipe(socket).pipe(up);
      });
      up.on('error', () => socket.destroy());
      socket.on('error', () => up.destroy());
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const site: Site = new Site(server, web, `http://localhost:${(server.address() as AddressInfo).port}/`);
    return site;
  }
  use(web: string) {
    this.web = web;
  }
  stop() {
    this.server.closeAllConnections();
    this.server.close();
  }
}
const CONFIG = { env: 'alpha', registration: 'invite', mail: false, privateImages: false, signal: false, games: false, communities: true, trust: false, safeZone: false, pushKey: null, imprint: null, privacy: null, terms: null };

/** The release after this one: same content, but every script has a new name, as after a real change. */
export function nextRelease(web: string) {
  const dir = mkdtempSync(join(tmpdir(), 'onyviq-next-'));
  cpSync(web, dir, { recursive: true });
  const names = readdirSync(join(dir, 'assets')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3));
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  for (const file of walk(dir)) {
    if (!/\.(js|html)$/.test(file)) continue;
    let text = readFileSync(file, 'utf8');
    for (const n of names) text = text.replaceAll(`${n}.js`, `${n}Next.js`);
    // The stored page belongs to a version of its own.
    if (file.endsWith('sw.js')) text = text.replace(/("?revision"?:")[\da-f]{4}([\da-f]{28}","?url"?:"index\.html")/, '$1beef$2');
    writeFileSync(file, text);
  }
  for (const n of names) renameSync(join(dir, 'assets', `${n}.js`), join(dir, 'assets', `${n}Next.js`));
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
}

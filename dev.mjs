// Runs the site on this computer with a working form: node dev.mjs [port]
// Requests are saved in .local/leads.db, and the Slack message is printed here instead of being sent.
// For local testing only. The live site runs on Cloudflare and never uses this file.
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
// On Windows an older server can share the port, and the browser would keep opening that one. So look for any answer first.
const answers = (host, port) => new Promise(done => {
  const socket = net.connect({ host, port, timeout: 500 });
  const finish = result => { socket.destroy(); done(result); };
  socket.on('connect', () => finish(true)).on('error', () => finish(false)).on('timeout', () => finish(false));
});
const wanted = Number(process.argv[2]) || 3000;
let port = wanted;
while ((await Promise.all(['127.0.0.1', '::1'].map(host => answers(host, port)))).includes(true)) port++;
const { DatabaseSync } = await import('node:sqlite').catch(() => {
  console.error(`This needs Node 22.13 or newer. You have ${process.version}. Get the current version from https://nodejs.org`);
  process.exit(1);
});

fs.mkdirSync(path.join(root, '.local'), { recursive: true });
const db = new DatabaseSync(path.join(root, '.local/leads.db'));
if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'leads'").get()) db.exec(fs.readFileSync(path.join(root, 'functions/schema.sql'), 'utf8'));
// The part of Cloudflare's D1 interface that the form uses.
const statement = (sql, values = []) => ({
  bind: (...next) => statement(sql, next),
  first: async () => db.prepare(sql).get(...values) ?? null,
  all: async () => ({ results: db.prepare(sql).all(...values) }),
  run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...values).changes) } }),
});
const env = { DB: { prepare: sql => statement(sql) }, DEMO_WEBHOOK_URL: `http://127.0.0.1:${port}/__slack` };
const { onRequestPost } = await import(`data:text/javascript;base64,${fs.readFileSync(path.join(root, 'functions/api/demo.js')).toString('base64')}`);

const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.xml': 'application/xml', '.txt': 'text/plain' };
const bodyOf = async request => { const parts = []; for await (const part of request) parts.push(part); return Buffer.concat(parts); };

function sendFile(request, response, pathname) {
  let file = path.join(root, pathname);
  const inside = path.relative(root, file);
  let status = 200;
  if (inside.startsWith('..') || inside.split(path.sep).some(part => part.startsWith('.')) || /^functions\b/.test(inside)) file = '';
  if (file && fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    if (!pathname.endsWith('/')) { response.writeHead(308, { Location: `${pathname}/` }); return response.end(); }
    file = path.join(file, 'index.html');
  }
  if (!file || !fs.existsSync(file)) { file = path.join(root, '404.html'); status = 404; }
  const size = fs.statSync(file).size;
  const headers = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' };
  // Browsers ask for videos in parts.
  const range = status === 200 && /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '');
  let start = 0, end = size - 1;
  if (range && Number(range[1]) < size) {
    start = Number(range[1]);
    end = range[2] ? Math.min(Number(range[2]), end) : end;
    status = 206;
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = Math.max(0, end - start + 1);
  response.writeHead(status, headers);
  if (request.method === 'HEAD' || !size) return response.end();
  fs.createReadStream(file, { start, end }).on('error', () => response.destroy()).pipe(response);
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host}`);
    if (request.method === 'POST' && url.pathname === '/__slack') {
      const { text } = JSON.parse(await bodyOf(request));
      console.log(`\nSaved. Your team would get this in Slack:\n${text.replace(/^/gm, '  ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')}`);
      return response.end('ok');
    }
    if (request.method === 'POST' && url.pathname === '/api/demo') {
      const answer = await onRequestPost({ request: new Request(url, { method: 'POST', headers: request.headers, body: await bodyOf(request) }), env, waitUntil: work => work });
      response.writeHead(answer.status, Object.fromEntries(answer.headers));
      return response.end(await answer.text());
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') { response.writeHead(405); return response.end(); }
    sendFile(request, response, decodeURIComponent(url.pathname));
  } catch (error) {
    console.error(error);
    if (!response.headersSent) response.writeHead(500);
    response.end();
  }
});
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} can't be used. Choose another one: node dev.mjs ${port + 1}` : error);
  process.exit(1);
});
server.listen(port, '127.0.0.1', () => {
  if (port !== wanted) console.log(`Another server is already using port ${wanted}. The form can't save there, so don't use that address.`);
  console.log(`Open this address: http://localhost:${port}\nThe form works here. Press Ctrl+C to stop.`);
});

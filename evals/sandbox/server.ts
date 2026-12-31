import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 4173);
const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};
const SERVED_FILES = new Set(['index.html', 'app.js', 'styles.css']);

const server = http.createServer((request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  const fileName = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (!SERVED_FILES.has(fileName)) {
    response.writeHead(404).end('Not found');
    return;
  }
  response.writeHead(200, { 'Content-Type': CONTENT_TYPES[path.extname(fileName)] ?? 'application/octet-stream' });
  fs.createReadStream(path.join(ROOT, fileName)).pipe(response);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Sandbox listening on http://127.0.0.1:${PORT}`);
});

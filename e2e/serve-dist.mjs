// Serve dist/ como o Cloudflare: cabeçalhos do `_headers` e fallback SPA. Só para os testes E2E.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve('dist');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp4': 'video/mp4' };
const rules = readFileSync(path.join(root, '_headers'), 'utf8')
  .split(/\n\n+/)
  .filter(Boolean)
  .map((block) => {
    const [pattern, ...lines] = block.trim().split('\n');
    return { prefix: pattern.replace('*', ''), headers: lines.map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]) };
  });

createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = path.join(root, pathname);
  if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(root, 'index.html');
  for (const rule of rules) if (pathname.startsWith(rule.prefix)) rule.headers.forEach(([name, value]) => res.setHeader(name, value));
  res.setHeader('Content-Type', types[path.extname(file)] ?? 'application/octet-stream');
  res.end(readFileSync(file));
}).listen(4300, () => console.log('http://localhost:4300'));

// Tiny local server: node serve.mjs, then open http://localhost:8080
import http from 'node:http';
import { readFile } from 'node:fs/promises';

const files = {
  '/': ['index.html', 'text/html'],
  '/generator.js': ['generator.js', 'text/javascript'],
  '/data/elements.json': ['data/elements.json', 'application/json'],
  '/data/rules.json': ['data/rules.json', 'application/json'],
};
const port = process.env.PORT || 8080;

http.createServer(async (req, res) => {
  const file = files[req.url.split('?')[0]];
  if (!file) return res.writeHead(404).end('Not found');
  try {
    const body = await readFile(new URL(file[0], import.meta.url));
    res.writeHead(200, { 'Content-Type': `${file[1]}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(body);
  } catch (err) {
    res.writeHead(500).end(err.message);
  }
}).listen(port, '127.0.0.1', () => console.log(`Pinball Palette: http://localhost:${port}`));

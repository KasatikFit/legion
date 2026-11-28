const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const port = 8765;

const types = {
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.jpg': 'image/jpeg'
};

http
  .createServer((req, res) => {
    let u = decodeURIComponent((req.url || '/').split('?')[0]);
    if (u === '/') u = '/yaroslav-plank-pushup-a4.html';
    const f = path.resolve(root, '.' + u);
    if (!f.startsWith(root)) {
      res.writeHead(403);
      return res.end('forbidden');
    }
    fs.readFile(f, (err, data) => {
      if (err) {
        res.writeHead(404);
        return res.end('not found');
      }
      res.writeHead(200, { 'Content-Type': types[path.extname(f).toLowerCase()] || 'text/plain' });
      res.end(data);
    });
  })
  .listen(port, '127.0.0.1', () => {
    console.log(`READY http://127.0.0.1:${port}/yaroslav-plank-pushup-a4.html`);
    console.log(`SVG   http://127.0.0.1:${port}/yaroslav-plank-pushup-a4.svg`);
  });

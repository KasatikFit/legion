const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'public_html', 'images', 'coach-icons');

/** Glyphs in 24×24 coords; placed inside 64×64 circle at (20,20). */
const symbols = {
  makarenkov: '<path d="M12 2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 14.5 7.2 17l.9-5.4L4.2 7.7l5.4-.8L12 2z"/>',
  kasatkin: '<path d="M3 3h18v2H3V3zm2 3h14v1.2c0 2.4-1.4 4.5-3.5 5.5l.8 2.2H14v2.5H10V14.9h1.7l.8-2.2C10.4 11.7 9 9.6 9 7.2V6zm3.5 12h5V21h-5v-3z"/>',
  yakutin: '<path d="M5 8.5c0-1.7 1.3-3 3-3h1.5C9.9 4.2 10.9 3.5 12 3.5s2.1.7 2.5 2H16c1.7 0 3 1.3 3 3V10c1 .4 1.7 1.4 1.7 2.6 0 1.2-.8 2.3-1.9 2.6L17.5 20h-11l-1.3-4.8c-1.1-.3-1.9-1.4-1.9-2.6 0-1.2.7-2.2 1.7-2.6V8.5z"/>',
  nikonov: '<path d="M2 13c2.8-3.2 5.6-4.8 10-4.8S19.2 9.8 22 13l-1.5 1.5C18 11.8 15.2 10.5 12 10.5S6 11.8 3.5 14.5L2 13zm3 3.2c2-2.2 4.4-3.2 7-3.2s5 1 7 3.2L17.5 17.7c-1.5-1.5-3.3-2.2-5.5-2.2s-4 .7-5.5 2.2L5 16.2zM12 6a2 2 0 110-4 2 2 0 010 4z"/>',
  parkhaev: '<path d="M9 3h6v2.2H9V3zm1.2 3.2h3.6l.9 2.6H18v2h-1.1l-1.3 9.2A2.2 2.2 0 0113.4 22h-2.8a2.2 2.2 0 01-2.2-1.9L7.1 10.8H6V8.8h3.3l.9-2.6z"/>',
  kostin: '<path d="M3 10.5h3.2V8.2h2.2v7.6H6.2V13.5H3v-3zm14.6 0H21v3h-3.2v2.3h-2.2V8.2h2.2v2.3zM8.8 11h6.4v2H8.8v-2z"/>',
  'prigozhin-aleksandr': '<circle cx="12" cy="12" r="7.5" fill="none" stroke="#f4f5f7" stroke-width="2.2"/><circle cx="12" cy="12" r="2.2"/>',
  prigozhin: '<circle cx="12" cy="12" r="7.5" fill="none" stroke="#f4f5f7" stroke-width="2.2"/><circle cx="12" cy="12" r="2.2"/>',
  'tarasenko-georgiy': '<path d="M7 4.5a2.5 2.5 0 115 0v.8c2.4.4 4.2 1.8 5.2 3.7l1.6-.7.9 2-1.7.7c.2.6.3 1.2.3 1.8 0 .7-.1 1.3-.4 1.9l1.8.6-.8 2.1-1.7-.6c-1.1 1.7-2.9 2.9-5.2 3.2v.8a2.5 2.5 0 11-5 0v-.9c-1.7-.4-3.1-1.4-4-2.8L3.2 16l1.8-1.2.9 1.3c.6.9 1.5 1.5 2.6 1.8v-9.8c-1.1.3-2 1-2.6 1.8l-.9 1.3L3.2 10l1.8-1.4C6 7.2 7.3 6.2 9 5.8V4.5zm2.5 2.4v10.2c1.9-.2 3.4-1.2 4.2-2.7.4-.7.6-1.5.6-2.4s-.2-1.7-.6-2.4c-.8-1.5-2.3-2.5-4.2-2.7z"/>',
  tarasenko: '<path d="M7 4.5a2.5 2.5 0 115 0v.8c2.4.4 4.2 1.8 5.2 3.7l1.6-.7.9 2-1.7.7c.2.6.3 1.2.3 1.8 0 .7-.1 1.3-.4 1.9l1.8.6-.8 2.1-1.7-.6c-1.1 1.7-2.9 2.9-5.2 3.2v.8a2.5 2.5 0 11-5 0v-.9c-1.7-.4-3.1-1.4-4-2.8L3.2 16l1.8-1.2.9 1.3c.6.9 1.5 1.5 2.6 1.8v-9.8c-1.1.3-2 1-2.6 1.8l-.9 1.3L3.2 10l1.8-1.4C6 7.2 7.3 6.2 9 5.8V4.5z"/>',
  'yudin-dmitriy': '<path d="M14.2 4.2a2 2 0 11-2.4 3.2A2 2 0 0114.2 4.2zM8.5 9.2l3.2-.8 1.6 2.8 3.5 1.2-1 2.3-3.2-1.1-1.5 4.3 3.8 2.1-.9 2.2-5.2-2.9 2.1-6.1-2.2-1.2.8-2.8z"/>',
  yudin: '<path d="M14.2 4.2a2 2 0 11-2.4 3.2A2 2 0 0114.2 4.2zM8.5 9.2l3.2-.8 1.6 2.8 3.5 1.2-1 2.3-3.2-1.1-1.5 4.3 3.8 2.1-.9 2.2-5.2-2.9 2.1-6.1-2.2-1.2.8-2.8z"/>',
  'cherkasov-aleksandr': '<path d="M12 2l8 3.2v5.4c0 5.2-3.4 9.9-8 11.4-4.6-1.5-8-6.2-8-11.4V5.2L12 2zm0 3.1L6.5 7.2v3.4c0 3.9 2.5 7.5 5.5 8.8 3-1.3 5.5-4.9 5.5-8.8V7.2L12 5.1z"/>',
  cherkasov: '<path d="M12 2l8 3.2v5.4c0 5.2-3.4 9.9-8 11.4-4.6-1.5-8-6.2-8-11.4V5.2L12 2z"/>',
  'zubchenko-aleksandr': '<path d="M8.2 3.5h3.2v4.2h5.8v3.1H11.4v2.4h5.2v3.1h-5.2V21H8.2v-4.7H5.5v-3.1h2.7V10.8H5.2V7.7h3V3.5z"/>',
  zubchenko: '<path d="M8.2 3.5h3.2v4.2h5.8v3.1H11.4v2.4h5.2v3.1h-5.2V21H8.2v-4.7H5.5v-3.1h2.7V10.8H5.2V7.7h3V3.5z"/>',
  kostikov: '<path d="M2 11h3v2H2v-2zm17 0h3v2h-3v-2zM6.2 8.5h2.4v7H6.2v-7zm9.2 0h2.4v7h-2.4v-7zM9.5 11h5v2h-5v-2z"/>',
  bezrukov: '<path d="M12 2a9 9 0 100 18 9 9 0 000-18zm0 2a7 7 0 110 14 7 7 0 010-14zm-.9 2.5h1.8v5.1l3.4 2-.9 1.5-4.3-2.5V6.5z"/>',
  'nikiforov-yaroslav': '<path d="M13.5 2L6 13.2h4.2L8.5 22 18 9.5h-4.5L13.5 2z"/>',
  // Цветок — по имени группы
  pervotsvet: '<path d="M12 10.2c1.6-2.6 3.9-3.9 5.8-3.4.4 2.2-.8 4.6-2.8 6.1 2 .7 3.4 2.2 3.5 4.1-2 .6-4.3-.4-5.8-2.4-1.5 2-3.8 3-5.8 2.4.1-1.9 1.5-3.4 3.5-4.1-2-1.5-3.2-3.9-2.8-6.1 1.9-.5 4.2.8 5.8 3.4z"/><circle cx="12" cy="12.5" r="2.1"/><path d="M11.2 14.8h1.6V21h-1.6z"/>',
  // Весло — как у старой цветной иконки Юдина
  'yudin-aleksey': '<path d="M11.1 2.2h1.8v9.2h-1.8V2.2zm-2.4 8.5l2.4 1.3 2.4-1.3 2.8 4.2c.6.9.5 2.1-.3 2.8l-3.3 2.9c-.8.7-2 .7-2.8 0l-3.3-2.9c-.8-.7-.9-1.9-.3-2.8l2.8-4.2zm.9 5.1l2.4 2.1 2.4-2.1-1.5-2.2h-1.8l-1.5 2.2z"/>',
};

const GLYPH = '#c8102e';

function paint(inner) {
  if (inner.includes('stroke=')) {
    return inner
      .replace(/stroke="#f4f5f7"/g, `stroke="${GLYPH}"`)
      .replace(/<circle cx="12" cy="12" r="2.2"\/>/g, `<circle cx="12" cy="12" r="2.2" fill="${GLYPH}"/>`);
  }
  return inner
    .replace(/<path /g, `<path fill="${GLYPH}" `)
    .replace(/<circle /g, `<circle fill="${GLYPH}" `);
}

function wrap(inner) {
  // 24×24 glyph → ~1.5× и чуть выше центра круга
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-hidden="true">
  <circle cx="32" cy="32" r="30" fill="#e8eaee" stroke="#c8102e" stroke-width="3"/>
  <g transform="translate(32 33) scale(1.52) translate(-12 -12)">${paint(inner)}</g>
</svg>
`;
}

fs.mkdirSync(dir, { recursive: true });
let n = 0;
for (const [slug, glyph] of Object.entries(symbols)) {
  fs.writeFileSync(path.join(dir, `coach-icon-${slug}.svg`), wrap(glyph), 'utf8');
  n += 1;
}
console.log('wrote', n, 'svg icons to', dir);

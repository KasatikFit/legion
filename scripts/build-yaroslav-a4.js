const fs = require('fs');
const path = require('path');

const days = [
  { n: 1, t: 'Л', k: 'l', p: '40 с × 3', u: '6 × 3' },
  { n: 2, t: 'С', k: 'm', p: '45 с × 3', u: '6 × 4' },
  { n: 3, t: 'Т', k: 'h', p: '40 с × 5', u: '8 × 3' },
  { n: 4, t: 'Л', k: 'l', p: '40×2 + 50×1', u: '6 × 3' },
  { n: 5, t: 'С', k: 'm', p: '50 с × 3', u: '8 × 4' },
  { n: 6, t: 'П', k: 'pk', p: '45 с × 4', u: '10 × 3' },
  { n: 7, rest: 1 },
  { n: 8, t: 'С', k: 'm', p: '50 с × 3', u: '8 × 3' },
  { n: 9, t: 'Л', k: 'l', p: '40 с × 3', u: '6 × 4' },
  { n: 10, t: 'Т', k: 'h', p: '60 с × 3', u: '10 × 3' },
  { n: 11, t: 'С', k: 'm', p: '45 с × 4', u: '8 × 5' },
  { n: 12, t: 'Л', k: 'l', p: '50 с × 2', u: '9 × 2' },
  { n: 13, t: 'П', k: 'pk', p: '40×3 + 70×1', u: '6–8–10–12' },
  { n: 14, rest: 1 },
  { n: 15, t: 'С', k: 'm', p: '55 с × 3', u: '9 × 3' },
  { n: 16, t: 'Т', k: 'h', p: '45 с × 5', u: '10 × 4' },
  { n: 17, t: 'Л', k: 'l', p: '40 с × 3', u: '7 × 3' },
  { n: 18, t: 'С', k: 'm', p: '60+50+40 с', u: '12 × 3' },
  { n: 19, t: 'Т', k: 'h', p: '55 с × 4', u: '9 × 5' },
  { n: 20, t: 'П', k: 'pk', p: '70×2 + 40×2', u: '12 × 4' },
  { n: 21, rest: 1 },
  { n: 22, t: 'Л', k: 'l', p: '50 с × 3', u: '8 × 3' },
  { n: 23, t: 'С', k: 'm', p: '60 с × 3', u: '10 × 4' },
  { n: 24, t: 'Т', k: 'h', p: '45 с × 6', u: '12 × 3' },
  { n: 25, t: 'Л', k: 'l', p: '40 с × 4', u: '9 × 3' },
  { n: 26, t: 'С', k: 'm', p: '65 с × 3', u: '12 × 3' },
  { n: 27, t: 'П', k: 'pk', p: '50×3 + 80×1', u: '6–9–12–15–10' },
  { n: 28, rest: 1 },
  { n: 29, t: 'К', k: 'm', p: '60 с × 4', u: '12 × 4' },
  { n: 30, t: 'Ф', k: 'f', p: '70 с × 3', u: '15 × 3' }
];

const W = 2480;
const H = 3508;
const pad = 72;
const headerH = 140;
const footerH = 100;
const cols = 5;
const rows = 6;
const gap = 18;
const gridTop = pad + headerH;
const gridH = H - pad - footerH - gridTop;
const cellW = (W - pad * 2 - gap * (cols - 1)) / cols;
const cellH = (gridH - gap * (rows - 1)) / rows;

const styles = {
  l: {
    fill: '#e8f7ef',
    stroke: '#2f9e62',
    accent: '#2f9e62',
    badge: '#2f9e62',
    label: '#1f7a4a'
  },
  m: {
    fill: '#fff4d6',
    stroke: '#e0a800',
    accent: '#e0a800',
    badge: '#d49200',
    label: '#a36b00'
  },
  h: {
    fill: '#ffe4cc',
    stroke: '#ef7a2a',
    accent: '#ef7a2a',
    badge: '#e86512',
    label: '#c44e00'
  },
  pk: {
    fill: '#ffe0e8',
    stroke: '#e11d48',
    accent: '#e11d48',
    badge: '#e11d48',
    label: '#be123c'
  },
  f: {
    fill: '#efe6ff',
    stroke: '#7c3aed',
    accent: '#7c3aed',
    badge: '#7c3aed',
    label: '#6d28d9'
  },
  r: {
    fill: '#e8eef8',
    stroke: '#64748b',
    accent: '#64748b',
    badge: '#64748b',
    label: '#475569'
  }
};

const titleFont = "Georgia, 'Times New Roman', serif";
const numFont = "Bahnschrift, 'Segoe UI', Arial, sans-serif";
const uiFont = "Candara, Calibri, 'Segoe UI', Arial, sans-serif";

function r(n) {
  return Math.round(n * 10) / 10;
}

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function valueSize(text) {
  const len = String(text).length;
  if (len <= 7) return 58;
  if (len <= 10) return 46;
  if (len <= 13) return 34;
  return 25;
}

let cells = '';
days.forEach((d, i) => {
  const col = i % cols;
  const row = Math.floor(i / cols);
  const x = r(pad + col * (cellW + gap));
  const y = r(gridTop + row * (cellH + gap));
  const w = r(cellW);
  const h = r(cellH);
  const cx = r(x + w / 2);
  const st = d.rest ? styles.r : styles[d.k] || styles.l;

  cells += `<rect x="${x + 4}" y="${y + 6}" width="${w}" height="${h}" rx="22" fill="rgba(26,26,34,0.08)"/>`;
  cells += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="22" fill="${st.fill}" stroke="${st.stroke}" stroke-width="3.5"/>`;
  cells += `<rect x="${x}" y="${y}" width="14" height="${h}" rx="22" fill="${st.accent}"/>`;
  cells += `<rect x="${x + 7}" y="${y}" width="7" height="${h}" fill="${st.accent}"/>`;

  if (d.rest) {
    cells += `<text x="${x + 34}" y="${y + 54}" font-size="44" font-weight="700" font-family="${numFont}" fill="#1a1a22">${d.n}</text>`;
    cells += `<rect x="${x + w - 60}" y="${y + 24}" width="36" height="36" rx="8" fill="#fff" stroke="${st.stroke}" stroke-width="3.5"/>`;
    cells += `<text x="${cx}" y="${y + h / 2 + 8}" text-anchor="middle" font-size="36" font-weight="700" font-family="${uiFont}" fill="#334155">ВЫХОДНОЙ</text>`;
    cells += `<text x="${cx}" y="${y + h / 2 + 48}" text-anchor="middle" font-size="18" font-family="${uiFont}" fill="#64748b">зачеркни □</text>`;
    return;
  }

  const pSize = valueSize(d.p);
  const uSize = valueSize(d.u);

  cells += `<text x="${x + 34}" y="${y + 52}" font-size="42" font-weight="700" font-family="${numFont}" fill="#1a1a22">${d.n}</text>`;

  const badgeW = 42;
  const badgeX = x + 78;
  const badgeY = y + 24;
  cells += `<rect x="${badgeX}" y="${badgeY}" width="${badgeW}" height="30" rx="15" fill="${st.badge}"/>`;
  cells += `<text x="${badgeX + badgeW / 2}" y="${badgeY + 22}" text-anchor="middle" font-size="16" font-weight="700" font-family="${uiFont}" fill="#ffffff">${esc(d.t)}</text>`;

  cells += `<rect x="${x + w - 60}" y="${y + 24}" width="36" height="36" rx="8" fill="#fff" stroke="${st.stroke}" stroke-width="3.5"/>`;

  cells += `<text x="${cx}" y="${y + 108}" text-anchor="middle" font-size="17" font-weight="700" letter-spacing="4" font-family="${uiFont}" fill="${st.label}">ПЛАНКА</text>`;
  cells += `<text x="${cx}" y="${y + 108 + pSize + 6}" text-anchor="middle" font-size="${pSize}" font-weight="700" font-family="${numFont}" fill="#111827">${esc(d.p)}</text>`;

  const midY = r(y + h * 0.55);
  cells += `<line x1="${x + 36}" y1="${midY}" x2="${x + w - 24}" y2="${midY}" stroke="${st.stroke}" stroke-width="2" stroke-dasharray="6 8" opacity="0.55"/>`;

  cells += `<text x="${cx}" y="${midY + 34}" text-anchor="middle" font-size="17" font-weight="700" letter-spacing="3" font-family="${uiFont}" fill="${st.label}">ОТЖИМАНИЯ</text>`;
  cells += `<text x="${cx}" y="${midY + 34 + uSize + 6}" text-anchor="middle" font-size="${uSize}" font-weight="700" font-family="${numFont}" fill="#111827">${esc(d.u)}</text>`;
});

const title = 'Тренировочная программа для Ярослава';

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fff7f0"/>
      <stop offset="35%" stop-color="#f3f8ff"/>
      <stop offset="70%" stop-color="#fff5f8"/>
      <stop offset="100%" stop-color="#f4fff8"/>
    </linearGradient>
    <radialGradient id="glow1" cx="12%" cy="8%" r="35%">
      <stop offset="0%" stop-color="#ffb4c4" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#ffb4c4" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="88%" cy="18%" r="30%">
      <stop offset="0%" stop-color="#ffe08a" stop-opacity="0.5"/>
      <stop offset="100%" stop-color="#ffe08a" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow3" cx="80%" cy="92%" r="28%">
      <stop offset="0%" stop-color="#9ae6b4" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="#9ae6b4" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow1)"/>
  <rect width="${W}" height="${H}" fill="url(#glow2)"/>
  <rect width="${W}" height="${H}" fill="url(#glow3)"/>
  <rect x="32" y="32" width="${W - 64}" height="${H - 64}" rx="28" fill="none" stroke="rgba(200,16,46,0.22)" stroke-width="4"/>
  <rect x="44" y="44" width="${W - 88}" height="${H - 88}" rx="20" fill="none" stroke="rgba(26,26,34,0.08)" stroke-width="2"/>

  <text x="${W / 2}" y="${pad + 72}" text-anchor="middle" font-size="54" font-weight="700" font-family="${titleFont}" fill="#1a1a22">${title}</text>

  ${cells}

  <text x="${W / 2}" y="${H - pad - 28}" text-anchor="middle" font-size="22" font-family="${uiFont}" fill="#64748b">Зачеркни квадрат, когда день выполнен · выходной тоже</text>
</svg>`;

const out = path.join(__dirname, '..', 'yaroslav-plank-pushup-a4.svg');
fs.writeFileSync(out, svg, 'utf8');
console.log('SVG OK', out);

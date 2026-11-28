const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', 'public_html', 'js', 'legion-tv.compat.js');
let s = fs.readFileSync(file, 'utf8');
const eol = s.includes('\r\n') ? '\r\n' : '\n';
s = s.replace(/\r\n/g, '\n');

const start = s.indexOf('function isLeague3RankUp');
if (start < 0) throw new Error('isLeague3RankUp not found');
const end = s.indexOf('\n  function ', start + 10);
if (end < 0) throw new Error('end not found');
const old = s.slice(start, end);
console.log('OLD LEN', old.length);

const neu = `function isLeague3RankUp(evt) {
    return resolveRankUpLeague(evt) === 3;
  }
  function resolveRankUpLeague(evt) {
    var _a;
    if (!evt || evt.type !== "rank") return null;
    const payload = evt.payload || {};
    const markIndex = Number(payload.markIndex);
    if (Number.isFinite(markIndex)) {
      if (markIndex >= 0 && markIndex < 20) return 3;
      if (markIndex >= 20 && markIndex < 40) return 2;
      if (markIndex >= 40 && markIndex < 60) return 1;
    }
    const league = Number(payload.league || ((_a = payload.rankProgress) == null ? void 0 : _a.league) || 0);
    if (league === 1 || league === 2 || league === 3) return league;
    const label = String(payload.leagueLabel || "").toLowerCase();
    if (label.indexOf("золот") >= 0) return 1;
    if (label.indexOf("сереб") >= 0) return 2;
    if (label.indexOf("бронз") >= 0) return 3;
    return null;
  }
`;

s = s.slice(0, start) + neu + s.slice(end);

// launch: treat any resolveRankUpLeague as epic (replace isLeague3RankUp call sites in launch)
s = s.replace(
  'const rank3 = isLeague3RankUp(evt);',
  'const rankLeague = resolveRankUpLeague(evt);\n    const rank3 = rankLeague != null;'
);

if (eol === '\r\n') s = s.replace(/\n/g, '\r\n');
fs.writeFileSync(file, s, 'utf8');
console.log('compat patched');

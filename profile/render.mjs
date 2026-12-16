// Draws every profile card as an animated SVG (light + dark) into profile/cards/ and writes README.md.
// Everything is made of squares, like the GitHub contribution graph.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';
import * as SI from 'simple-icons';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(DIR, '..');
const CARDS = path.join(DIR, 'cards');
const cfg = JSON.parse(await fs.readFile(path.join(DIR, 'config.json'), 'utf8'));
const FONT_DIR = path.join(REPO, 'node_modules/@fontsource/jetbrains-mono/files');
const FONT = {
  400: await fs.readFile(path.join(FONT_DIR, 'jetbrains-mono-latin-400-normal.woff2')),
  700: await fs.readFile(path.join(FONT_DIR, 'jetbrains-mono-latin-700-normal.woff2')),
};

// ---------- colours ----------
const THEMES = {
  light: {
    name: 'light', bg: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', muted: '#7A5E5A',
    sq: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'], hot: '#E1141A', other: '#DCC3BC',
  },
  dark: {
    name: 'dark', bg: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', muted: '#A98F8B',
    sq: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'], hot: '#FF5A5E', other: '#3D2427',
  },
};

// ---------- small helpers ----------
const r2 = (n) => Math.round(n * 100) / 100;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const d = (s) => `style="animation-delay:${r2(s)}s"`;
const hash7 = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 7);
const fmt = (n) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (iso) => { const [y, m, dd] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${dd}, ${y}`; };

function rng(seed) {
  let a = [...String(seed)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0, 1779033703);
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hex2rgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function rgb2hex(c) { return '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase(); }
function ramp(stops, n) {
  const cs = stops.map(hex2rgb);
  return Array.from({ length: n }, (_, i) => {
    const t = (i / (n - 1)) * (cs.length - 1);
    const k = Math.min(Math.floor(t), cs.length - 2), f = t - k;
    return rgb2hex(cs[k].map((v, j) => v + (cs[k + 1][j] - v) * f));
  });
}
function wrap(text, max) {
  const lines = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    if ((line + ' ' + w).trim().length > max) { lines.push(line); line = w; } else line = (line + ' ' + w).trim();
  }
  if (line) lines.push(line);
  return lines;
}
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

// ---------- data ----------
function sampleData() {
  const rand = rng('sample:' + cfg.username);
  const today = new Date();
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 364));
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  const days = [];
  let mood = 0.5, total = 0;
  for (let t = new Date(start); t <= today; t.setUTCDate(t.getUTCDate() + 1)) {
    mood = Math.min(0.95, Math.max(0.1, mood + (rand() - 0.5) * 0.25));
    const count = rand() < mood ? Math.floor(rand() * 9 * mood) + 1 : 0;
    total += count;
    days.push({ date: t.toISOString().slice(0, 10), count, level: ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'][count === 0 ? 0 : Math.min(4, Math.ceil(count / 2))] });
  }
  return {
    sample: true,
    stats: { commits: 412, prs: 23, issues: 9, stars: 14, repos: 11, followers: 0 },
    languages: [
      { name: 'TypeScript', size: 450 }, { name: 'Python', size: 220 }, { name: 'JavaScript', size: 150 },
      { name: 'C++', size: 80 }, { name: 'C', size: 60 }, { name: 'CSS', size: 40 },
    ],
    calendar: { total, days },
  };
}

let data;
try {
  data = JSON.parse(await fs.readFile(path.join(DIR, 'data', 'github.json'), 'utf8'));
} catch {
  data = sampleData();
}

function streaks(days) {
  let best = { len: 0 }, run = null;
  for (const day of days) {
    if (day.count > 0) {
      run = run ? { ...run, end: day.date, len: run.len + 1 } : { start: day.date, end: day.date, len: 1 };
      if (run.len > best.len) best = { ...run };
    } else run = null;
  }
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--; // today can still be empty
  let cur = { len: 0 };
  for (; i >= 0 && days[i].count > 0; i--) cur = { start: days[i].date, end: cur.end || days[i].date, len: cur.len + 1 };
  return { best, cur };
}

// ---------- icons ----------
function icon(slug, x, y, size, fill) {
  const s = r2(size / 24);
  const open = `<g transform="translate(${r2(x)} ${r2(y)}) scale(${s})" fill="${fill}">`;
  if (slug === 'linkedin') {
    return `${open}<rect x="2" y="2" width="20" height="20" rx="4" fill="none" stroke="${fill}" stroke-width="2"/><rect x="6" y="10" width="2.6" height="8"/><rect x="6" y="5.4" width="2.6" height="2.6" rx="1.3"/><path d="M11 18v-8h2.5v1.2c.6-.9 1.6-1.4 2.7-1.4 2 0 3 1.3 3 3.6V18h-2.6v-4.3c0-1.1-.4-1.7-1.3-1.7-1 0-1.7.7-1.7 1.9V18z"/></g>`;
  }
  if (slug === 'web') {
    return `${open}<g fill="none" stroke="${fill}" stroke-width="2"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.2" ry="10"/><path d="M2.5 9h19M2.5 15h19"/></g></g>`;
  }
  if (slug === 'mail') {
    return `${open}<g fill="none" stroke="${fill}" stroke-width="2"><rect x="2" y="4.5" width="20" height="15" rx="2.5"/><path d="M3 6l9 7 9-7"/></g></g>`;
  }
  const key = 'si' + slug.charAt(0).toUpperCase() + slug.slice(1);
  if (SI[key]) return `${open}<path d="${SI[key].path}"/></g>`;
  // no logo available: a simple line icon
  return `${open}<g fill="none" stroke="${fill}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="4"/><path d="M9 8.5L5.5 12 9 15.5M15 8.5l3.5 3.5-3.5 3.5"/></g></g>`;
}

// ---------- 5x7 pixel font ----------
const GLYPHS = {
  A: '.###. #...# #...# ##### #...# #...# #...#', B: '####. #...# #...# ####. #...# #...# ####.',
  C: '.###. #...# #.... #.... #.... #...# .###.', D: '####. #...# #...# #...# #...# #...# ####.',
  E: '##### #.... #.... ####. #.... #.... #####', F: '##### #.... #.... ####. #.... #.... #....',
  G: '.###. #...# #.... #.### #...# #...# .####', H: '#...# #...# #...# ##### #...# #...# #...#',
  I: '.###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.', J: '..### ...#. ...#. ...#. ...#. #..#. .##..',
  K: '#...# #..#. #.#.. ##... #.#.. #..#. #...#', L: '#.... #.... #.... #.... #.... #.... #####',
  M: '#...# ##.## #.#.# #.#.# #...# #...# #...#', N: '#...# #...# ##..# #.#.# #..## #...# #...#',
  O: '.###. #...# #...# #...# #...# #...# .###.', P: '####. #...# #...# ####. #.... #.... #....',
  Q: '.###. #...# #...# #...# #.#.# #..#. .##.#', R: '####. #...# #...# ####. #.#.. #..#. #...#',
  S: '.#### #.... #.... .###. ....# ....# ####.', T: '##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  U: '#...# #...# #...# #...# #...# #...# .###.', V: '#...# #...# #...# #...# #...# .#.#. ..#..',
  W: '#...# #...# #...# #.#.# #.#.# #.#.# .#.#.', X: '#...# #...# .#.#. ..#.. .#.#. #...# #...#',
  Y: '#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..', Z: '##### ....# ...#. ..#.. .#... #.... #####',
  0: '.###. #...# #..## #.#.# ##..# #...# .###.', 1: '..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.',
  2: '.###. #...# ....# ...#. ..#.. .#... #####', 3: '####. ....# ....# .###. ....# ....# ####.',
  4: '...#. ..##. .#.#. #..#. ##### ...#. ...#.', 5: '##### #.... ####. ....# ....# #...# .###.',
  6: '.###. #.... #.... ####. #...# #...# .###.', 7: '##### ....# ...#. ..#.. .#... .#... .#...',
  8: '.###. #...# #...# .###. #...# #...# .###.', 9: '.###. #...# #...# .#### ....# ....# .###.',
  ' ': '..... ..... ..... ..... ..... ..... .....', '-': '..... ..... ..... .###. ..... ..... .....',
  '.': '..... ..... ..... ..... ..... ..... ..#..',
};

// ---------- card shell ----------
const CHROME_H = 46;
function chrome(t, w, label) {
  return `<rect x="0.5" y="0.5" width="${w - 1}" height="__H__" rx="16" fill="${t.bg}" stroke="${t.border}"/>` +
    [t.sq[2], t.sq[3], t.sq[4]].map((c, i) => `<rect x="${22 + i * 15}" y="18" width="10" height="10" rx="2" fill="${c}"/>`).join('') +
    `<text x="78" y="28" class="t" font-size="14" fill="${t.muted}">${esc(label)}</text>` +
    `<rect x="1" y="${CHROME_H}" width="${w - 2}" height="1" fill="${t.border}"/>`;
}
function sampleTag(t, w) {
  const label = 'Sample data', pw = 18 + label.length * 7.8;
  return `<rect x="${r2(w - 20 - pw)}" y="12" width="${r2(pw)}" height="22" rx="11" fill="none" stroke="${t.hot}"/>` +
    `<text x="${r2(w - 20 - pw / 2)}" y="27.5" class="t" font-size="13" text-anchor="middle" fill="${t.hot}">${label}</text>`;
}

async function svg({ t, w, h, title, label, body, T = 12, css = '', sample = false, defs = '', bare = false }) {
  let inner = (bare ? `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="14" fill="${t.bg}" stroke="${t.border}"/>` : chrome(t, w, label).replace('__H__', h - 1)) + body + (sample ? sampleTag(t, w) : '');
  const text = new Set(' ');
  for (const m of inner.matchAll(/>([^<>]+)</g)) {
    for (const ch of m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')) text.add(ch);
  }
  const chars = [...text].join('');
  const f400 = (await subsetFont(FONT[400], chars, { targetFormat: 'woff2' })).toString('base64');
  const f700 = (await subsetFont(FONT[700], chars, { targetFormat: 'woff2' })).toString('base64');
  const style = `
@font-face{font-family:JBM;font-weight:400;src:url(data:font/woff2;base64,${f400}) format("woff2")}
@font-face{font-family:JBM;font-weight:700;src:url(data:font/woff2;base64,${f700}) format("woff2")}
.t{font-family:JBM,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.b{font-weight:700}
.p,.f,.dr,.fl,.g,.sw{animation-duration:${T}s;animation-iteration-count:infinite;animation-fill-mode:both;animation-timing-function:cubic-bezier(.2,.8,.2,1)}
.p{animation-name:pop;transform-box:fill-box;transform-origin:center}
.f{animation-name:fade}
.dr{animation-name:drop;transform-box:fill-box}
.fl{animation-name:flip;transform-box:fill-box;transform-origin:center}
@keyframes pop{0%{opacity:0;transform:scale(.2)}4%{opacity:1;transform:scale(1)}90%{opacity:1;transform:scale(1)}95%,100%{opacity:0;transform:scale(.2)}}
@keyframes fade{0%{opacity:0}4%{opacity:1}90%{opacity:1}95%,100%{opacity:0}}
@keyframes drop{0%{opacity:0;transform:translateY(-70px)}5%{opacity:1;transform:translateY(0)}90%{opacity:1;transform:translateY(0)}95%,100%{opacity:0;transform:translateY(0)}}
@keyframes flip{0%{opacity:0;transform:scaleX(0)}5%{opacity:1;transform:scaleX(1)}90%{opacity:1;transform:scaleX(1)}95%,100%{opacity:0;transform:scaleX(0)}}
${css}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">` +
    `<title>${esc(title)}</title><defs>${defs}<style>${style}</style></defs>${inner}</svg>`;
}

// ---------- cards ----------
const FULL = 1280, HALF = 630;

async function header(t) {
  const name = cfg.header.name.toUpperCase().slice(0, 16);
  const cols = name.length * 6 - 1 + 4, rows = 9;
  const gcell = Math.min(24, Math.floor((FULL - 80) / cols)), gs = gcell * 0.8;
  const gx = Math.round((FULL - cols * gcell) / 2), gy = 70;
  const on = new Set();
  [...name].forEach((ch, li) => {
    (GLYPHS[ch] || GLYPHS[' ']).split(' ').forEach((row, r) => [...row].forEach((c, k) => { if (c === '#') on.add(`${2 + li * 6 + k},${1 + r}`); }));
  });
  const grand = rng('grid:' + name);
  let grid = '', lit = '', clipRects = '';
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const x = r2(gx + c * gcell), y = r2(gy + r * gcell);
    const p = grand();
    const lvl = p < 0.9 ? 0 : 1;
    grid += `<rect class="p" x="${x}" y="${y}" width="${r2(gs)}" height="${r2(gs)}" rx="2.5" fill="${t.sq[lvl]}" ${d(0.1 + (c / cols) * 1.0 + grand() * 0.15)}/>`;
    if (on.has(`${c},${r}`)) {
      lit += `<rect class="p" x="${x}" y="${y}" width="${r2(gs)}" height="${r2(gs)}" rx="2.5" fill="${t.hot}" ${d(1.4 + (c / cols) * 1.6 + r * 0.02)}/>`;
      clipRects += `<rect x="${x}" y="${y}" width="${r2(gs)}" height="${r2(gs)}" rx="2.5"/>`;
    }
  }
  const gw = cols * gcell, gh = rows * gcell;
  const defs = `<clipPath id="nm">${clipRects}</clipPath><linearGradient id="sl" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".65"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
  const css = `.sw{animation-name:sweep}@keyframes sweep{0%,27%{transform:translateX(0)}40%,100%{transform:translateX(${gw + 240}px)}}`;
  const sweep = `<g clip-path="url(#nm)"><rect class="sw" x="${gx - 220}" y="${gy}" width="200" height="${gh}" fill="url(#sl)"/></g>`;
  const ty = gy + gh + 56, cx = FULL / 2;
  const text = `<text class="t b f" x="${cx}" y="${ty}" font-size="26" text-anchor="middle" fill="${t.text}" ${d(2.8)}>${esc(cfg.header.role)}</text>` +
    `<text class="t f" x="${cx}" y="${ty + 36}" font-size="19" text-anchor="middle" fill="${t.text}" ${d(3)}>${esc(cfg.header.focus || '')}</text>` +
    `<text class="t f" x="${cx}" y="${ty + 68}" font-size="16" text-anchor="middle" fill="${t.muted}" ${d(3.2)}>${esc(cfg.header.location)}  ·  github.com/${esc(cfg.username)}</text>`;
  return svg({
    t, w: FULL, h: ty + 100, T: 14, title: `${cfg.header.name}: ${cfg.header.role}. ${cfg.header.focus || ''} ${cfg.header.location}`,
    label: `${cfg.username} / README.md`, defs, css, body: grid + lit + sweep + text,
  });
}

async function about(t) {
  const items = cfg.about, n = items.length, top = 86, step = 52, T = 12;
  const growEnd = r2((((n - 1) * 0.35 + 0.2) / T) * 100);
  const css = `.g{animation-name:grow;transform-box:fill-box;transform-origin:50% 0}@keyframes grow{0%{transform:scaleY(0)}${growEnd}%{transform:scaleY(1)}90%{transform:scaleY(1)}95%,100%{transform:scaleY(0)}}`;
  let body = n > 1 ? `<rect class="g" x="58.5" y="${top}" width="3" height="${(n - 1) * step}" fill="${t.sq[2]}" ${d(0.3)}/>` : '';
  items.forEach((it, i) => {
    const y = top + i * step, delay = 0.3 + i * 0.35;
    const head = i === 0 ? `<tspan class="b" fill="${t.hot}">(HEAD -&gt; main) </tspan>` : '';
    body += `<rect class="p" x="52" y="${y - 8}" width="16" height="16" rx="3" fill="${i === 0 ? t.hot : t.sq[3]}" ${d(delay)}/>` +
      `<g class="f" ${d(delay + 0.08)}>` +
      `<text class="t" x="94" y="${y + 6}" font-size="19" fill="${t.sq[3]}">${hash7(it.msg)}</text>` +
      `<text class="t" x="196" y="${y + 6}" font-size="19" fill="${t.text}">${head}${esc(clip(it.msg, i === 0 ? 62 : 77))}</text>` +
      `<text class="t" x="${FULL - 40}" y="${y + 6}" font-size="16" text-anchor="end" fill="${t.muted}">${esc(it.date)}</text></g>`;
  });
  return svg({
    t, w: FULL, h: top + (n - 1) * step + 46, T, css, label: '~ $ git log --graph --oneline',
    title: 'About me: ' + items.map((i) => `${i.msg} (${i.date})`).join('; '), body,
  });
}

async function stack(t) {
  const items = cfg.stack.slice(0, 16), per = 8, tile = 136, gap = 16, top = 70;
  const rows = Math.ceil(items.length / per);
  let body = '';
  items.forEach((it, i) => {
    const row = Math.floor(i / per), inRow = Math.min(per, items.length - row * per);
    const startX = (FULL - (inRow * tile + (inRow - 1) * gap)) / 2;
    const x = startX + (i % per) * (tile + gap), y = top + row * (tile + gap);
    body += `<g class="fl" ${d(0.2 + i * 0.12)}><rect x="${r2(x)}" y="${y}" width="${tile}" height="${tile}" rx="14" fill="${t.sq[0]}" stroke="${t.border}"/>` +
      icon(it.icon, x + tile / 2 - 23, y + 30, 46, t.text) +
      `<text class="t" x="${r2(x + tile / 2)}" y="${y + 112}" font-size="15" text-anchor="middle" fill="${t.text}">${esc(it.name)}</text>` +
      `<rect x="${r2(x + 12)}" y="${y + 12}" width="8" height="8" rx="2" fill="${t.sq[1 + (i % 4)]}"/></g>`;
  });
  return svg({ t, w: FULL, h: top + rows * (tile + gap) + 10, label: 'ls ~/stack', title: 'Tech stack: ' + items.map((i) => i.name).join(', '), body });
}

async function stats(t) {
  const s = data.stats;
  const cols = [['commits', s.commits], ['PRs', s.prs], ['issues', s.issues], ['stars', s.stars], ['repos', s.repos]];
  const colW = 114, bw = 66, bh = 15, bg = 4, base = 300;
  let body = '';
  cols.forEach(([label, v], k) => {
    const cx = 30 + colW * k + colW / 2;
    const n = v > 0 ? Math.min(11, Math.max(1, Math.round(Math.log10(v + 1) * 3.2))) : 0;
    for (let j = 0; j < n; j++) {
      const fill = t.sq[1 + Math.min(3, Math.floor((j * 4) / 11))];
      body += `<rect class="dr" x="${r2(cx - bw / 2)}" y="${base - (j + 1) * (bh + bg)}" width="${bw}" height="${bh}" rx="3" fill="${fill}" ${d(0.3 + k * 0.3 + j * 0.07)}/>`;
    }
    if (n === 0) body += `<rect class="f" x="${r2(cx - bw / 2)}" y="${base - bh - bg}" width="${bw}" height="${bh}" rx="3" fill="none" stroke="${t.sq[2]}" stroke-dasharray="4 3" ${d(0.3 + k * 0.3)}/>`;
    const top = base - Math.max(1, n) * (bh + bg);
    body += `<text class="t b f" x="${r2(cx)}" y="${top - 12}" font-size="22" text-anchor="middle" fill="${t.text}" ${d(0.45 + k * 0.3 + n * 0.07)}>${fmt(v)}</text>` +
      `<text class="t" x="${r2(cx)}" y="${base + 28}" font-size="15" text-anchor="middle" fill="${t.muted}">${label}</text>`;
  });
  body += `<rect x="30" y="${base + 1}" width="${HALF - 60}" height="2" fill="${t.border}"/>` +
    `<text class="t" x="${HALF / 2}" y="${base + 62}" font-size="12" text-anchor="middle" fill="${t.muted}">public activity · commits from the past year</text>`;
  return svg({
    t, w: HALF, h: 380, sample: data.sample, label: 'git stats', body,
    title: `GitHub stats: ${s.commits} commits in the past year, ${s.prs} pull requests, ${s.issues} issues, ${s.stars} stars, ${s.repos} repos`,
  });
}

function languagePercents() {
  const langs = data.languages.filter((l) => l.size > 0);
  const total = langs.reduce((a, l) => a + l.size, 0);
  if (!total) return [];
  const top = langs.slice(0, 5);
  const rest = langs.slice(5).reduce((a, l) => a + l.size, 0);
  const list = top.map((l) => ({ name: l.name, size: l.size }));
  if (rest > 0) list.push({ name: 'Other', size: rest });
  const raw = list.map((l) => (l.size / total) * 100);
  const pct = raw.map(Math.floor);
  let left = 100 - pct.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - pct[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { pct[i]++; left--; } });
  return list.map((l, i) => ({ ...l, pct: pct[i] })).filter((l) => l.pct > 0);
}

async function languages(t) {
  const list = languagePercents();
  const colors = [...ramp([t.sq[4], t.sq[3], t.sq[2], t.sq[1]], 5)];
  list.forEach((l, i) => { l.color = l.name === 'Other' ? t.other : colors[i]; });
  const cells = [];
  list.forEach((l) => { for (let k = 0; k < l.pct; k++) cells.push(l.color); });
  const x0 = 40, y0 = 74, cell = 26, s = 22;
  let body = '';
  for (let i = 0; i < 100; i++) {
    const x = x0 + (i % 10) * cell, y = y0 + Math.floor(i / 10) * cell;
    body += `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="3" fill="${t.sq[0]}"/>`;
    if (cells[i]) body += `<rect class="p" x="${x}" y="${y}" width="${s}" height="${s}" rx="3" fill="${cells[i]}" ${d(0.2 + i * 0.025)}/>`;
  }
  list.forEach((l, i) => {
    const y = 96 + i * 40;
    body += `<g class="f" ${d(0.3 + i * 0.15)}><rect x="330" y="${y - 13}" width="16" height="16" rx="3" fill="${l.color}"/>` +
      `<text class="t" x="358" y="${y}" font-size="16" fill="${t.text}">${esc(clip(l.name, 14))}</text>` +
      `<text class="t b" x="${HALF - 34}" y="${y}" font-size="16" text-anchor="end" fill="${t.muted}">${l.pct}%</text></g>`;
  });
  if (!list.length) body += `<text class="t" x="330" y="100" font-size="16" fill="${t.muted}">no code yet</text>`;
  body += `<text class="t" x="330" y="${y0 + 10 * cell - 6}" font-size="12" fill="${t.muted}">1 square = 1% of my code</text>`;
  return svg({
    t, w: HALF, h: 380, sample: data.sample, label: 'languages --by-size', body,
    title: 'Languages: ' + list.map((l) => `${l.name} ${l.pct}%`).join(', '),
  });
}

async function streak(t) {
  const days = data.calendar.days;
  const { best, cur } = streaks(days);
  const offset = new Date(days[0].date + 'T00:00:00Z').getUTCDay();
  const LV = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
  const x0 = 78, y0 = 92, cell = 21, s = 17;
  let body = '', months = '', lastMonthCol = -9, streakIdx = 0;
  const streakLen = best.len, step = Math.min(0.09, 2.6 / Math.max(1, streakLen));
  ['Mon', 'Wed', 'Fri'].forEach((w, i) => { body += `<text class="t" x="40" y="${y0 + (1 + i * 2) * cell + 13}" font-size="12" fill="${t.muted}">${w}</text>`; });
  days.forEach((day, i) => {
    const pos = i + offset, col = Math.floor(pos / 7), row = pos % 7;
    const x = x0 + col * cell, y = y0 + row * cell;
    body += `<rect class="p" x="${x}" y="${y}" width="${s}" height="${s}" rx="3" fill="${t.sq[LV[day.level] ?? 0]}" ${d(0.1 + col * 0.03 + row * 0.01)}/>`;
    if (best.len && day.date >= best.start && day.date <= best.end) {
      body += `<rect class="p" x="${x}" y="${y}" width="${s}" height="${s}" rx="3" fill="${t.hot}" stroke="${t.text}" stroke-width="1.6" ${d(2.0 + streakIdx++ * step)}/>`;
    }
    if (day.date.endsWith('-01') || i === 0) {
      if (col - lastMonthCol >= 3) {
        months += `<text class="t" x="${x}" y="${y0 - 10}" font-size="12" fill="${t.muted}">${MONTHS[Number(day.date.slice(5, 7)) - 1]}</text>`;
        lastMonthCol = col;
      }
    }
  });
  const range = (r) => (r.len ? `${fmtDate(r.start)} – ${fmtDate(r.end)}` : 'no streak yet');
  const sy = y0 + 7 * cell + 62;
  const stat = (x, big, label, sub, color, delay) =>
    `<g class="f" ${d(delay)}><text class="t b" x="${x}" y="${sy}" font-size="32" fill="${color}">${big}</text>` +
    `<text class="t" x="${x}" y="${sy + 26}" font-size="15" fill="${t.text}">${label}</text>` +
    `<text class="t" x="${x}" y="${sy + 46}" font-size="12" fill="${t.muted}">${esc(sub)}</text></g>`;
  body += `<rect x="40" y="${sy - 42}" width="${FULL - 80}" height="1" fill="${t.border}"/>` +
    stat(78, fmt(data.calendar.total), 'contributions', 'in the last year', t.text, 0.6) +
    stat(478, `${cur.len} days`, 'current streak', range(cur), t.text, 0.9) +
    stat(878, `${best.len} days`, 'longest streak', range(best), t.hot, 1.2);
  return svg({
    t, w: FULL, h: y0 + 7 * cell + 140, T: 14, sample: data.sample, label: 'contributions --year', body: months + body,
    title: `${data.calendar.total} contributions in the last year. Current streak ${cur.len} days, longest streak ${best.len} days (${range(best)}).`,
  });
}

async function projectsHead(t) {
  const rand = rng('ph');
  let deco = '';
  for (let c = 0; c < 14; c++) for (let r = 0; r < 3; r++) {
    deco += `<rect class="p" x="${FULL - 40 - (14 - c) * 18}" y="${60 + r * 18}" width="14" height="14" rx="2.5" fill="${t.sq[Math.floor(rand() * 5)]}" ${d(0.1 + c * 0.06 + r * 0.03)}/>`;
  }
  const body = `<text class="t b f" x="40" y="88" font-size="30" fill="${t.text}" ${d(0.1)}>Projects</text>` +
    `<text class="t f" x="230" y="88" font-size="16" fill="${t.muted}" ${d(0.3)}>selected work · open a card to view the repository</text>` + deco;
  return svg({ t, w: FULL, h: 124, label: 'ls ~/projects', title: 'Projects', body });
}

async function project(t, p, i) {
  const rand = rng('proj:' + p.repo);
  let deco = '';
  for (let c = 0; c < 6; c++) for (let r = 0; r < 3; r++) {
    deco += `<rect class="p" x="${HALF - 40 - (6 - c) * 15}" y="${66 + r * 15}" width="12" height="12" rx="2" fill="${t.sq[Math.floor(rand() * 5)]}" ${d(0.2 + c * 0.08 + r * 0.03)}/>`;
  }
  const lines = wrap(p.description, 54).slice(0, 3);
  let body = `<text class="t b f" x="40" y="96" font-size="26" fill="${t.text}" ${d(0.15)}>${esc(clip(p.name, 24))}</text>` +
    lines.map((l, k) => `<text class="t f" x="40" y="${132 + k * 23}" font-size="16" fill="${t.muted}" ${d(0.3 + k * 0.1)}>${esc(l)}</text>`).join('') + deco;
  const by = 214;
  body += `<g class="f" ${d(0.7)}><rect x="40" y="${by - 12}" width="13" height="13" rx="2.5" fill="${t.hot}"/>` +
    `<text class="t" x="62" y="${by}" font-size="15" fill="${t.text}">${esc(p.language)}</text>`;
  let tx = 62 + p.language.length * 9 + 22;
  for (const tag of p.tags.slice(0, 3)) {
    const tw = 20 + tag.length * 8.4;
    body += `<rect x="${r2(tx)}" y="${by - 17}" width="${r2(tw)}" height="24" rx="12" fill="${t.sq[0]}" stroke="${t.border}"/>` +
      `<text class="t" x="${r2(tx + tw / 2)}" y="${by}" font-size="14" text-anchor="middle" fill="${t.text}">${esc(tag)}</text>`;
    tx += tw + 8;
  }
  body += '</g>';
  return svg({ t, w: HALF, h: 240, label: `${cfg.username}/${p.repo}`, title: `${p.name}: ${p.description}`, body });
}

async function linkButton(t, l, i) {
  const w = 300, h = 84;
  let deco = '';
  for (let k = 0; k < 3; k++) deco += `<rect class="p" x="${w - 30 - (3 - k) * 14}" y="${h / 2 - 5}" width="10" height="10" rx="2" fill="${t.sq[2 + k]}" ${d(0.4 + i * 0.1 + k * 0.08)}/>`;
  const body = `<g class="f" ${d(0.1 + i * 0.1)}>${icon(l.icon, 26, h / 2 - 15, 30, t.text)}` +
    `<text class="t b" x="72" y="${h / 2 + 7}" font-size="20" fill="${t.text}">${esc(l.label)}</text></g>` + deco;
  return svg({ t, w, h, bare: true, title: `${l.label}: ${l.url}`, body });
}

async function footer(t) {
  const cmd = 'git push origin main', cw = 13.2, fs = 22;
  let body = `<text class="t b f" x="40" y="96" font-size="${fs}" fill="${t.hot}" ${d(0.2)}>$</text>`;
  [...cmd].forEach((ch, i) => {
    if (ch !== ' ') body += `<text class="t f" x="${r2(66 + i * cw)}" y="96" font-size="${fs}" fill="${t.text}" ${d(0.35 + i * 0.055)}>${esc(ch)}</text>`;
  });
  body += `<text class="t f" x="40" y="146" font-size="18" fill="${t.muted}" ${d(1.5)}>Writing objects:</text>`;
  const bx = 250;
  for (let i = 0; i < 32; i++) {
    body += `<rect x="${bx + i * 22}" y="131" width="18" height="18" rx="3" fill="${t.sq[0]}"/>` +
      `<rect class="p" x="${bx + i * 22}" y="131" width="18" height="18" rx="3" fill="${t.sq[1 + Math.min(3, Math.floor(i / 8))]}" ${d(1.7 + i * 0.05)}/>`;
  }
  body += `<text class="t b f" x="${bx + 32 * 22 + 14}" y="146" font-size="18" fill="${t.text}" ${d(3.4)}>100%</text>` +
    `<text class="t b f" x="40" y="196" font-size="${fs}" fill="${t.hot}" ${d(3.8)}>Everything up-to-date</text>`;
  return svg({ t, w: FULL, h: 230, label: 'terminal', title: 'git push origin main: Everything up-to-date', body });
}

// ---------- write everything ----------
await fs.mkdir(CARDS, { recursive: true });
for (const f of await fs.readdir(CARDS)) if (f.endsWith('.svg')) await fs.unlink(path.join(CARDS, f));
const written = [];
for (const t of Object.values(THEMES)) {
  const out = {
    header: await header(t),
    about: await about(t),
    stack: await stack(t),
    stats: await stats(t),
    languages: await languages(t),
    streak: await streak(t),
    projects: await projectsHead(t),
    footer: await footer(t),
  };
  for (const [i, p] of cfg.projects.slice(0, 4).entries()) out[`project-${i + 1}`] = await project(t, p, i);
  for (const [i, l] of cfg.links.slice(0, 4).entries()) out[`link-${i + 1}`] = await linkButton(t, l, i);
  for (const [name, content] of Object.entries(out)) {
    const file = `${name}-${t.name}.svg`;
    await fs.writeFile(path.join(CARDS, file), content);
    written.push(file);
  }
}

// README
const pic = (name, alt, width, href) => {
  const img = `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg"><img src="profile/cards/${name}-light.svg" width="${width}" alt="${esc(alt)}"></picture>`;
  return href ? `<a href="${esc(href)}">${img}</a>` : img;
};
const s = data.stats;
const langs = languagePercents();
const { best } = streaks(data.calendar.days);
const readme = `<!-- Made by profile/render.mjs. To change anything, edit profile/config.json and push. -->
<div align="center">

${pic('header', `${cfg.header.name}: ${cfg.header.role}, ${cfg.header.location}`, '100%')}

${pic('about', 'About me: ' + cfg.about.map((a) => a.msg).join('; '), '100%')}

${pic('stack', 'Tech stack: ' + cfg.stack.map((x) => x.name).join(', '), '100%')}

${pic('stats', `GitHub stats: ${s.commits} commits in the past year, ${s.prs} PRs, ${s.issues} issues, ${s.stars} stars, ${s.repos} repos`, '49%')} ${pic('languages', 'Languages: ' + langs.map((l) => `${l.name} ${l.pct}%`).join(', '), '49%')}

${pic('streak', `${data.calendar.total} contributions in the last year, longest streak ${best.len} days`, '100%')}

${pic('projects', 'Projects', '100%')}

${cfg.projects.slice(0, 4).map((p, i) => pic(`project-${i + 1}`, `${p.name}: ${p.description}`, '49%', p.url)).reduce((acc, x, i) => acc + x + (i % 2 ? '\n\n' : ' '), '')}${cfg.links.slice(0, 4).map((l, i) => pic(`link-${i + 1}`, l.label, cfg.links.length >= 4 ? '23%' : cfg.links.length === 3 ? '32%' : '49%', l.url)).join(' ')}

${pic('footer', 'git push origin main: Everything up-to-date', '100%')}

</div>
`;
await fs.writeFile(path.join(REPO, 'README.md'), readme);

// local preview page (not committed)
const order = ['header', 'about', 'stack', ['stats', 'languages'], 'streak', 'projects', ['project-1', 'project-2'], ['project-3', 'project-4'], cfg.links.slice(0, 4).map((_, i) => `link-${i + 1}`), 'footer'];
const col = (theme) => order.map((row) => {
  const names = Array.isArray(row) ? row : [row];
  const w = names.length === 1 ? 100 : names.length === 2 ? 49 : names.length === 3 ? 32 : 23;
  return `<div class="row">${names.map((n) => `<img src="cards/${n}-${theme}.svg" style="width:${w}%">`).join('')}</div>`;
}).join('\n');
await fs.writeFile(path.join(DIR, 'preview.html'), `<!doctype html><meta charset="utf-8"><title>Profile preview</title>
<style>body{margin:0;display:flex;gap:24px;padding:24px;flex-wrap:wrap;justify-content:center;background:#888;font:14px system-ui}
.col{width:830px;padding:24px;border-radius:12px}.light{background:#fff}.dark{background:#0d1117;color:#e6edf3}
.row{display:flex;justify-content:center;gap:2%;margin:0 0 8px}img{display:block}h2{margin:0 0 12px}</style>
<div class="col light"><h2>Light</h2>${col('light')}</div><div class="col dark"><h2>Dark</h2>${col('dark')}</div>`);

console.log(`Wrote ${written.length} cards to profile/cards/ and README.md${data.sample ? ' (sample data)' : ''}.`);

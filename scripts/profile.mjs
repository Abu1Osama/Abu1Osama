// Draws the profile images: assets/hero-{light,dark}.svg and
// assets/bento-{light,dark}.svg. The stats tile reads the public contribution
// calendar, which counts private contributions when "Private contributions" is
// on in the profile settings; no repo names are read.
import { writeFile } from "node:fs/promises";
import { STACK_ICONS } from "./stack-icons.mjs";

const USER = process.env.STATS_USER ?? "Abu1Osama";

// Read the public contribution calendar, the same one under the profile README.
// The GraphQL calendar leaves out private contributions for other viewers, so
// it undercounts what a visitor sees.
const res = await fetch(`https://github.com/users/${USER}/contributions`, {
  headers: { "user-agent": "profile-images" },
  signal: AbortSignal.timeout(20_000),
});
if (!res.ok) throw new Error(`contributions page returned ${res.status}`);
const html = await res.text();

const dateById = new Map();
for (const m of html.matchAll(/<td\b[^>]*>/g)) {
  const date = m[0].match(/data-date="(\d{4}-\d{2}-\d{2})"/)?.[1];
  const id = m[0].match(/\bid="([^"]+)"/)?.[1];
  if (date && id) dateById.set(id, date);
}
const countByDate = new Map();
for (const m of html.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
  const date = dateById.get(m[1]);
  if (!date) continue;
  const n = m[2].match(/^([\d,]+) contributions?/)?.[1];
  countByDate.set(date, n ? Number(n.replace(/,/g, "")) : 0);
}
const headline = html.replace(/\s+/g, " ").match(/([\d,]+) contributions? in the last year/)?.[1];
const total = headline ? Number(headline.replace(/,/g, "")) : NaN;

const days = [...countByDate].sort(([a], [b]) => a.localeCompare(b)).map(([date, contributionCount]) => ({ date, contributionCount }));
const summed = days.reduce((a, d) => a + d.contributionCount, 0);
// Fail rather than draw wrong numbers if GitHub changes the page; the last good
// images stay in the repo.
if (days.length < 360 || dateById.size !== days.length || summed !== total) {
  throw new Error(`calendar parse failed: ${days.length} days, ${dateById.size} cells, sum ${summed}, headline ${headline}`);
}

const weeks = [];
for (const d of days) {
  if (weeks.length === 0 || new Date(d.date + "T00:00:00Z").getUTCDay() === 0) weeks.push([]);
  weeks.at(-1).push(d);
}
const today = days.at(-1).date;

// Today joins the streak only once it has a contribution, so the streak doesn't
// read as broken before the day's first commit.
let current = 0;
for (let i = days.length - 1; i >= 0; i--) {
  if (days[i].contributionCount > 0) current++;
  else if (days[i].date === today) continue;
  else break;
}
let longest = 0, run = 0;
for (const d of days) {
  run = d.contributionCount > 0 ? run + 1 : 0;
  longest = Math.max(longest, run);
}
const activeDays = days.filter((d) => d.contributionCount > 0).length;

// Levels from quartiles of active days, so one huge day doesn't wash out the year.
const counts = days.map((d) => d.contributionCount).filter((n) => n > 0).sort((a, b) => a - b);
const q = (p) => counts[Math.min(counts.length - 1, Math.floor(p * counts.length))] ?? 1;
const cuts = [q(0.25), q(0.5), q(0.75)];
const level = (n) => (n === 0 ? 0 : n <= cuts[0] ? 1 : n <= cuts[1] ? 2 : n <= cuts[2] ? 3 : 4);

const THEMES = {
  dark: {
    name: "dark", page: "#0d1117", tile: "#11161d", line: "#262c36", ink: "#f0f6fc", ink2: "#8b949e", ink3: "#6e7681",
    a1: "#60a5fa", a2: "#a78bfa", glow1: "#1d4ed8", glow2: "#6d28d9", dot: "#ffffff", dotOpacity: 0.07,
    chip: "#161c25", chipLine: "#2b3340", iconBg: "#162238",
    ramp: ["#1a212b", "#13325c", "#1d55a6", "#3b82f6", "#93c5fd"],
  },
  light: {
    name: "light", page: "#ffffff", tile: "#fbfcfd", line: "#e3e8ee", ink: "#0f172a", ink2: "#57606a", ink3: "#8c959f",
    a1: "#2563eb", a2: "#7c3aed", glow1: "#93c5fd", glow2: "#c4b5fd", dot: "#0f172a", dotOpacity: 0.06,
    chip: "#f3f5f8", chipLine: "#e3e8ee", iconBg: "#eaf1fe",
    ramp: ["#eef1f5", "#c7dbfb", "#8bb6f6", "#3f83ee", "#1d4fc4"],
  },
};

const FONT = `font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI Variable', 'Segoe UI', Inter, 'Noto Sans', Helvetica, Arial, sans-serif"`;
const MONO = `font-family="ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace"`;
const fmt = (n) => n.toLocaleString("en-US");
const plural = (n, w) => `${fmt(n)} ${w}${n === 1 ? "" : "s"}`;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// Syntax colours for the code window, after GitHub's own themes.
const CODE = {
  dark: { bg: "#0b0f14", bar: "#10151c", kw: "#ff7b72", str: "#a5d6ff", prop: "#79c0ff", punct: "#8b949e", plain: "#e6edf3", num: "#6e7681" },
  light: { bg: "#ffffff", bar: "#f6f8fa", kw: "#cf222e", str: "#0a3069", prop: "#0550ae", punct: "#57606a", plain: "#1f2328", num: "#8c959f" },
};

function hero(t) {
  const W = 1200, H = 360;
  const c = CODE[t.name];
  // Each line is a list of [colour key, text] runs.
  const lines = [
    [["kw", "const"], ["plain", " engineer "], ["punct", "= {"]],
    [["prop", "  name"], ["punct", ": "], ["str", '"Abu Osama"'], ["punct", ","]],
    [["prop", "  role"], ["punct", ": "], ["str", '"Software engineer"'], ["punct", ","]],
    [["prop", "  stack"], ["punct", ": ["], ["str", '"TypeScript"'], ["punct", ", "], ["str", '"Next.js"'], ["punct", ", "], ["str", '"Java"'], ["punct", "],"]],
    [["prop", "  focus"], ["punct", ": ["], ["str", '"AI"'], ["punct", ", "], ["str", '"reliability"'], ["punct", "],"]],
    [["punct", "};"]],
  ];
  const CW = 8.4, LH = 27; // monospace advance at 14px, line height
  const winX = 668, winY = 62, winW = 468, winH = 70 + lines.length * LH + 22;
  const codeX = winX + 58, codeY = winY + 82;
  let code = "";
  lines.forEach((runs, i) => {
    code += `<text x="${winX + 24}" y="${codeY + i * LH}" ${MONO} font-size="13" fill="${c.num}" text-anchor="start">${i + 1}</text>`;
    code += `<text x="${codeX}" y="${codeY + i * LH}" ${MONO} font-size="14" xml:space="preserve">` +
      runs.map(([k, txt]) => `<tspan fill="${c[k]}">${esc(txt)}</tspan>`).join("") + `</text>`;
  });
  const lastLen = lines.at(-1).reduce((n, [, txt]) => n + txt.length, 0);
  const cursorX = codeX + lastLen * CW + 4, cursorY = codeY + (lines.length - 1) * LH - 14;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Abu Osama, software engineer">
  <defs>
    <radialGradient id="g1" cx="0.72" cy="0.18" r="0.5"><stop offset="0" stop-color="${t.glow1}" stop-opacity="0.6"/><stop offset="1" stop-color="${t.glow1}" stop-opacity="0"/></radialGradient>
    <radialGradient id="g2" cx="0.95" cy="0.95" r="0.45"><stop offset="0" stop-color="${t.glow2}" stop-opacity="0.5"/><stop offset="1" stop-color="${t.glow2}" stop-opacity="0"/></radialGradient>
    <linearGradient id="role" x1="0" x2="1"><stop offset="0" stop-color="${t.a1}"/><stop offset="1" stop-color="${t.a2}"/></linearGradient>
    <linearGradient id="edge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.a1}" stop-opacity="0.7"/><stop offset="0.5" stop-color="${t.line}"/><stop offset="1" stop-color="${t.a2}" stop-opacity="0.7"/></linearGradient>
    <linearGradient id="fade" x1="0" x2="1"><stop offset="0.3" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="1"/></linearGradient>
    <mask id="dots-mask"><rect width="${W}" height="${H}" fill="url(#fade)"/></mask>
    <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.3" fill="${t.dot}" fill-opacity="${t.dotOpacity * 2}"/></pattern>
    <clipPath id="card"><rect width="${W}" height="${H}" rx="24"/></clipPath>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#000" flood-opacity="${t.name === "dark" ? 0.55 : 0.16}"/></filter>
  </defs>
  <g clip-path="url(#card)">
    <rect width="${W}" height="${H}" fill="${t.tile}"/>
    <rect width="${W}" height="${H}" fill="url(#g1)">
      <animate attributeName="opacity" values="0.85;1;0.85" dur="8s" repeatCount="indefinite"/>
    </rect>
    <rect width="${W}" height="${H}" fill="url(#g2)"/>
    <rect width="${W}" height="${H}" fill="url(#dots)" mask="url(#dots-mask)"/>
  </g>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="24" fill="none" stroke="${t.line}"/>

  <g transform="translate(64 64)">
    <rect width="118" height="30" rx="15" fill="${t.chip}" stroke="${t.chipLine}"/>
    <path d="M18 8.5c-2.8 0-5 2.1-5 4.8 0 3.4 5 8.2 5 8.2s5-4.8 5-8.2c0-2.7-2.2-4.8-5-4.8z" fill="none" stroke="${t.a1}" stroke-width="1.5"/>
    <circle cx="18" cy="13.3" r="1.6" fill="${t.a1}"/>
    <text x="31" y="20" ${FONT} font-size="13" font-weight="500" fill="${t.ink2}">Bihar, India</text>
  </g>
  <text x="60" y="184" ${FONT} font-size="76" font-weight="700" fill="${t.ink}" letter-spacing="-3">Abu Osama</text>
  <text x="64" y="228" ${FONT} font-size="26" font-weight="600" fill="url(#role)" letter-spacing="-0.4">Software engineer</text>
  <text x="64" y="274" ${FONT} font-size="18" fill="${t.ink2}" xml:space="preserve">I build <tspan fill="${t.ink}" font-weight="600">interfaces</tspan>, <tspan fill="${t.ink}" font-weight="600">backend services</tspan> and <tspan fill="${t.ink}" font-weight="600">AI features</tspan>,</text>
  <text x="64" y="302" ${FONT} font-size="18" fill="${t.ink2}" xml:space="preserve">and the <tspan fill="${t.ink}" font-weight="600">tests</tspan> that keep them <tspan fill="url(#role)" font-weight="700">reliable</tspan>.</text>

  <g filter="url(#shadow)">
    <rect x="${winX}" y="${winY}" width="${winW}" height="${winH}" rx="16" fill="${c.bg}"/>
  </g>
  <rect x="${winX + 0.5}" y="${winY + 0.5}" width="${winW - 1}" height="${winH - 1}" rx="16" fill="none" stroke="url(#edge)"/>
  <path d="M${winX + 1} ${winY + 46} V${winY + 16} a15 15 0 0 1 15 -15 H${winX + winW - 16} a15 15 0 0 1 15 15 V${winY + 46} Z" fill="${c.bar}"/>
  <line x1="${winX + 1}" x2="${winX + winW - 1}" y1="${winY + 46}" y2="${winY + 46}" stroke="${t.line}"/>
  <circle cx="${winX + 24}" cy="${winY + 23}" r="6" fill="#ff5f57"/>
  <circle cx="${winX + 44}" cy="${winY + 23}" r="6" fill="#febc2e"/>
  <circle cx="${winX + 64}" cy="${winY + 23}" r="6" fill="#28c840"/>
  <text x="${winX + winW / 2}" y="${winY + 28}" ${MONO} font-size="12.5" fill="${t.ink2}" text-anchor="middle">engineer.ts</text>
  ${code}
  <rect x="${cursorX}" y="${cursorY}" width="8" height="18" rx="1.5" fill="${t.a1}">
    <animate attributeName="opacity" values="1;1;0;0" keyTimes="0;0.5;0.5;1" dur="1.1s" repeatCount="indefinite"/>
  </rect>
</svg>
`;
}

// 24×24 stroke icons.
const ICONS = {
  ai: `<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>`,
  frontend: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18"/><circle cx="6.5" cy="6.5" r=".6"/><circle cx="9" cy="6.5" r=".6"/><path d="M8 14l-2 2 2 2M16 14l2 2-2 2M13 13l-2 6"/>`,
  backend: `<ellipse cx="12" cy="5.5" rx="7.5" ry="2.5"/><path d="M4.5 5.5v6c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5v-6"/><path d="M4.5 11.5v6c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5v-6"/>`,
  embed: `<rect x="3" y="3" width="18" height="18" rx="3"/><rect x="11" y="11" width="7" height="7" rx="1.5"/><path d="M7 7h6M7 10h3"/>`,
  testing: `<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16.5 9.5"/>`,
  perf: `<path d="M13 3L5 13.5h6L10 21l8.5-11H12.5z"/>`,
};

const TILES = [
  ["ai", "AI features", "LLM chat interfaces with streaming responses and tool calls."],
  ["frontend", "Frontend", "React and Next.js apps, rich editors and accessible design systems."],
  ["backend", "Backend and APIs", "Java, Spring and Node.js services, and API test automation."],
  ["embed", "Embeddable components", "Scripts that run safely and quickly on third-party websites."],
  ["testing", "Testing and CI", "Playwright end-to-end testing, CI pipelines and fixing flaky tests."],
  ["perf", "Performance", "Web performance and Core Web Vitals."],
];

const STACK = STACK_ICONS.map((i) => i.label);

function wrap(text, max) {
  const lines = [""];
  for (const word of text.split(" ")) {
    const last = lines.at(-1);
    if ((last + " " + word).trim().length > max) lines.push(word);
    else lines[lines.length - 1] = (last + " " + word).trim();
  }
  return lines;
}

function tileBox(t, x, y, w, h) {
  return `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${h - 1}" rx="20" fill="${t.tile}" stroke="${t.line}"/>`;
}

function bento(t) {
  const W = 1200, GAP = 16, COL = (W - 2 * GAP) / 3;
  const R1 = 270, R = 184;
  const H = R1 + GAP + R + GAP + R;
  let s = "";

  // Stats: spans two columns.
  {
    const x = 0, y = 0, w = 2 * COL + GAP, h = R1;
    s += tileBox(t, x, y, w, h);
    s += `<text x="${x + 32}" y="${y + 44}" ${FONT} font-size="13" font-weight="600" fill="${t.ink3}" letter-spacing="1.2">LAST 12 MONTHS</text>`;
    s += `<text x="${x + 30}" y="${y + 100}" ${FONT} font-size="54" font-weight="700" fill="${t.ink}" letter-spacing="-2">${fmt(total)}</text>`;
    s += `<text x="${x + 32}" y="${y + 126}" ${FONT} font-size="14" fill="${t.ink2}">contributions</text>`;
    const stats = [[current, "current streak"], [longest, "longest streak"], [activeDays, "active days"]];
    stats.forEach(([v, l], i) => {
      const sx = x + w - 32 - (2 - i) * 150;
      s += `<text x="${sx}" y="${y + 92}" ${FONT} font-size="26" font-weight="700" fill="${t.ink}" text-anchor="end" letter-spacing="-0.5">${fmt(v)}</text>`;
      s += `<text x="${sx}" y="${y + 114}" ${FONT} font-size="13" fill="${t.ink2}" text-anchor="end">${l}</text>`;
    });
    const CELL = 10, STEP = 13;
    const gridW = weeks.length * STEP - 3;
    const gx = x + (w - gridW) / 2, gy = y + 152;
    weeks.forEach((week, wi) => week.forEach((d) => {
      const dow = new Date(d.date + "T00:00:00Z").getUTCDay();
      s += `<rect x="${gx + wi * STEP}" y="${gy + dow * STEP}" width="${CELL}" height="${CELL}" rx="2.5" fill="${t.ramp[level(d.contributionCount)]}"><title>${d.date}: ${plural(d.contributionCount, "contribution")}</title></rect>`;
    }));
  }

  // Stack: chips flowing in the third column.
  {
    const x = 2 * COL + 2 * GAP, y = 0, w = COL, h = R1;
    s += tileBox(t, x, y, w, h);
    s += `<text x="${x + 28}" y="${y + 44}" ${FONT} font-size="13" font-weight="600" fill="${t.ink3}" letter-spacing="1.2">STACK</text>`;
    let cx = x + 28, cy = y + 66;
    for (const icon of STACK_ICONS) {
      const name = icon.label;
      // Rough 13px glyph widths: capitals are wider, dots and spaces narrower.
      const textW = [...name].reduce((a, c) => a + (/[A-Z]/.test(c) ? 9 : /[.\s]/.test(c) ? 4 : 7.2), 0);
      const cw = Math.round(textW + 47);
      if (cx + cw > x + w - 28) { cx = x + 28; cy += 37; }
      s += `<rect x="${cx}" y="${cy}" width="${cw}" height="28" rx="14" fill="${t.chip}" stroke="${t.chipLine}"/>`;
      const colour = t.name === "dark" ? icon.dark : icon.light;
      const [, , vw] = icon.viewBox.split(" ").map(Number);
      const fill = colour === "" ? "" : ` fill="${colour ?? t.ink}"`;
      s += `<g transform="translate(${cx + 12} ${cy + 7}) scale(${14 / vw})"${fill}>${icon.body}</g>`;
      s += `<text x="${cx + 33}" y="${cy + 18.5}" ${FONT} font-size="13" font-weight="550" fill="${t.ink}">${esc(name)}</text>`;
      cx += cw + 8;
    }
    // Placed under the last chip row so a longer stack can't run into it.
    const lineY = Math.max(cy + 28 + 18, y + h - 58);
    if (lineY + 40 > y + h) throw new Error("STACK has too many chips for the tile");
    s += `<line x1="${x + 28}" x2="${x + w - 28}" y1="${lineY}" y2="${lineY}" stroke="${t.line}"/>`;
    s += `<text x="${x + 28}" y="${lineY + 30}" ${FONT} font-size="15" fill="${t.ink2}"><tspan font-weight="700" fill="${t.ink}">3 years</tspan> in production</text>`;
  }

  // Skill tiles: two rows of three.
  TILES.forEach(([icon, title, desc], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = col * (COL + GAP), y = R1 + GAP + row * (R + GAP);
    s += tileBox(t, x, y, COL, R);
    s += `<rect x="${x + 28}" y="${y + 28}" width="44" height="44" rx="12" fill="${t.iconBg}"/>`;
    s += `<g transform="translate(${x + 36.4} ${y + 36.4}) scale(1.13)" fill="none" stroke="url(#accent)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[icon]}</g>`;
    s += `<text x="${x + 28}" y="${y + 106}" ${FONT} font-size="18" font-weight="650" fill="${t.ink}" letter-spacing="-0.2">${esc(title)}</text>`;
    wrap(desc, 42).forEach((line, li) => {
      s += `<text x="${x + 28}" y="${y + 134 + li * 21}" ${FONT} font-size="14.5" fill="${t.ink2}">${esc(line)}</text>`;
    });
  });

  const label = `${fmt(total)} contributions in the last 12 months, ${plural(current, "day")} current streak, ${plural(longest, "day")} longest, ${fmt(activeDays)} active days. Stack: ${STACK.join(", ")}. ` +
    TILES.map(([, a, b]) => `${a}: ${b}`).join(" ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
  <title>${esc(label)}</title>
  <defs><linearGradient id="accent" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.a1}"/><stop offset="1" stop-color="${t.a2}"/></linearGradient></defs>
  ${s}
</svg>
`;
}

for (const [name, t] of Object.entries(THEMES)) {
  await writeFile(new URL(`../assets/hero-${name}.svg`, import.meta.url), hero(t));
  await writeFile(new URL(`../assets/bento-${name}.svg`, import.meta.url), bento(t));
}
console.log(`total=${total} current=${current} longest=${longest} active=${activeDays}`);

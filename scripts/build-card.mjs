#!/usr/bin/env node
// Studge profile generator.
// Builds the SVGs used by README.md:
//   assets/studge-card.svg   live activity card (refreshed by the GitHub Action every 6 hours)
//   assets/hero.svg          name banner
//   assets/project-*.svg     "Currently building" cards
//   assets/stack.svg         toolkit strip
//   assets/link-*.svg        link buttons
// Everything comes from studge.config.json. No dependencies: Node 18+.
//
//   GH_TOKEN=... node scripts/build-card.mjs                 live data from GitHub
//   node scripts/build-card.mjs --sample [--mood zone]       fake data, for testing
//   node scripts/build-card.mjs --sample --outdir preview    write somewhere else

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] ? args[i + 1] : d; };

// ---------- design tokens (match the Studge X cover) ----------
// Flat palettes, one accent each. Pick one with "palette" in studge.config.json.
// "gold" is the accent slot.
const PALETTES = {
  mono: { bg1: "#0D1117", tile2: "#161B22", line: "#30363D", gold: "#F0F6FC", text: "#F0F6FC", soft: "#C9D1D9", muted: "#8B949E", ink: "#0D1117", mark: "#FFFFFF" },
  teal: { bg1: "#0F1618", tile2: "#152024", line: "#243338", gold: "#2EC4A6", text: "#EEF5F3", soft: "#B7C9C5", muted: "#7E9692", ink: "#0F1618", mark: "#EEF5F3" },
  terracotta: { bg1: "#191311", tile2: "#221A17", line: "#3A2C27", gold: "#E07A5F", text: "#F7EEE9", soft: "#D6C4BA", muted: "#9E887E", ink: "#191311", mark: "#F7EEE9" },
  indigo: { bg1: "#0E0D16", tile2: "#171624", line: "#2C2A45", gold: "#8B7CF6", text: "#F2F0FF", soft: "#C9C4EE", muted: "#A8A3C9", ink: "#0E0D16", mark: "#F2F0FF" },
};
const CFG0 = JSON.parse(await readFile(resolve(dirname(fileURLToPath(import.meta.url)), "..", "studge.config.json"), "utf8"));
const P0 = PALETTES[(() => { const i = process.argv.indexOf("--palette"); return i >= 0 ? process.argv[i + 1] : CFG0.palette; })()] || PALETTES.mono;
const C = { ...P0, bg2: P0.bg1, gold2: P0.gold, tile: "#FFFFFF" };
// Shared accent colours (same as the hero code window)
const SX = { violet: "#C792EA", sky: "#7DD3FC", pink: "#F9A8D4", green: "#86EFAC", amber: "#FBBF24", red: "#FF7A85" };
const SANS = "Inter,'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,'Helvetica Neue',Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// Rough text width for Inter / Segoe UI, used only to size pills.
const textW = (s, px, weight = 600) => [...String(s)].reduce((w, ch) => w + (/[il.,:;'|!]/.test(ch) ? 0.3 : /[mwMW@]/.test(ch) ? 0.88 : /[A-Z0-9]/.test(ch) ? 0.66 : ch === " " ? 0.28 : 0.56), 0) * px * (weight >= 600 ? 1.04 : 1);
const REDUCED = "@media (prefers-reduced-motion:reduce){*{animation:none!important}}";

function frame(W, H, body, { css = "", title = "", desc = "", glow = false } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img"${title ? ` aria-label="${esc(title)}"` : ""}>
${title ? `<title>${esc(title)}</title>` : ""}${desc ? `<desc>${esc(desc)}</desc>` : ""}
<style>${css}${REDUCED}</style>
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.bg1}"/><stop offset="1" stop-color="${C.bg2}"/></linearGradient>
  <radialGradient id="gGold"><stop offset="0" stop-color="${C.gold}" stop-opacity=".32"/><stop offset="1" stop-color="${C.gold}" stop-opacity="0"/></radialGradient>
  <radialGradient id="gBlue"><stop offset="0" stop-color="#4C6FFF" stop-opacity=".22"/><stop offset="1" stop-color="#4C6FFF" stop-opacity="0"/></radialGradient>
  <linearGradient id="goldFill"><stop offset="0" stop-color="${C.gold}"/></linearGradient>
  <clipPath id="clip"><rect width="${W}" height="${H}" rx="22"/></clipPath>
</defs>
<g clip-path="url(#clip)" font-family="${SANS}">
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  ${glow ? `<circle class="drift1" cx="${W * 0.86}" cy="${H * 0.05}" r="${Math.max(W, H) * 0.32}" fill="url(#gGold)"/>
  <circle class="drift2" cx="${W * 0.12}" cy="${H * 1.05}" r="${Math.max(W, H) * 0.34}" fill="url(#gBlue)"/>` : ""}
  ${body}
</g>
<rect x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="21.5" fill="none" stroke="${C.line}" stroke-width="1.5"/>
</svg>
`;
}
const DRIFT = `.drift1{animation:d1 14s ease-in-out infinite}.drift2{animation:d2 18s ease-in-out infinite}
@keyframes d1{0%,100%{transform:translate(0,0)}50%{transform:translate(-60px,30px)}}
@keyframes d2{0%,100%{transform:translate(0,0)}50%{transform:translate(70px,-25px)}}`;

// Studge mark: the real logo (assets/studge-logo-180.png, from the studge.in site) on a white rounded tile.
const LOGO = (await readFile(resolve(dirname(fileURLToPath(import.meta.url)), "..", "assets", "studge-logo-180.png"))).toString("base64");
const mark = (x, y, s) => `<g transform="translate(${x},${y})">
  <rect width="${s}" height="${s}" rx="${(s * 0.25).toFixed(1)}" fill="#FFFFFF"/>
  <image x="${(s * 0.08).toFixed(1)}" y="${(s * 0.08).toFixed(1)}" width="${(s * 0.84).toFixed(1)}" height="${(s * 0.84).toFixed(1)}" href="data:image/png;base64,${LOGO}"/>
</g>`;

// ---------- data ----------
async function fetchCalendar(token, login) {
  const to = new Date(), from = new Date(to.getTime() - 364 * 864e5);
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "studge-card" },
    body: JSON.stringify({
      query: `query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}`,
      variables: { login, from: from.toISOString(), to: to.toISOString() },
    }),
  });
  const json = await res.json();
  if (!res.ok || json.errors || !json.data?.user) throw new Error(`GitHub API error: ${JSON.stringify(json.errors || json)}`);
  return json.data.user.contributionsCollection.contributionCalendar.weeks.flatMap((w) => w.contributionDays).map((d) => ({ date: d.date, count: d.contributionCount }));
}

function sampleCalendar(mood) {
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const days = [], today = new Date();
  for (let i = 364; i >= 0; i--) {
    let count = rnd() < 0.7 ? Math.floor(rnd() * 9) + 1 : 0;
    if (i < 9) count = Math.floor(rnd() * 7) + 2;
    days.push({ date: new Date(today.getTime() - i * 864e5).toISOString().slice(0, 10), count });
  }
  const set = { napping: () => 0, warming: (i) => (i < 3 ? 1 : 0), building: () => 1 + Math.floor(rnd() * 2), zone: () => 2 + Math.floor(rnd() * 4), fire: () => 6 + Math.floor(rnd() * 8) }[mood];
  if (set) for (let i = 0; i < 7; i++) days[days.length - 1 - i].count = set(i);
  return days;
}

function computeStats(days) {
  const last = days.length - 1;
  const weekTotal = days.slice(-7).reduce((s, d) => s + d.count, 0);
  let i = days[last].count > 0 ? last : last - 1, streak = 0;
  while (i >= 0 && days[i].count > 0) { streak++; i--; }
  let best = 0, run = 0;
  for (const d of days) { run = d.count ? run + 1 : 0; best = Math.max(best, run); }
  const year = days[last].date.slice(0, 4);
  const yearTotal = days.filter((d) => d.date.startsWith(year)).reduce((s, d) => s + d.count, 0);
  const mood = weekTotal === 0 ? "napping" : weekTotal < 5 ? "warming" : weekTotal < 15 ? "building" : weekTotal < 30 ? "zone" : "fire";
  return { weekTotal, streak, best, year, yearTotal, mood, month: days.slice(-30), date: days[last].date };
}
const MOODS = {
  napping: ["Recharging", "a quiet week"],
  warming: ["Warming up", "getting back into it"],
  building: ["Building", "steady progress"],
  zone: ["In the zone", "shipping most days"],
  fire: ["On fire", "shipping at full speed"],
};

// ---------- activity card ----------
function smoothPath(pts, clampY) {
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    if (clampY) { c1[1] = Math.min(Math.max(c1[1], clampY[0]), clampY[1]); c2[1] = Math.min(Math.max(c2[1], clampY[0]), clampY[1]); }
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

function renderCard(s, cfg) {
  const W = 1200, H = 430;
  const [moodLabel, moodNote] = MOODS[s.mood];
  const fmt = (n) => n.toLocaleString("en-US");
  const FLAME = (x, y, col) => `<path transform="translate(${x},${y})" d="M8 0C9 4 13 6 13 11a5.5 5.5 0 0 1-11 0c0-2.4 1.2-3.8 2.6-5C4.8 8 6 9 7 9 6 6 7 3 8 0Z" fill="${col}"/>`;
  const tile = (x, y, label, big, unit, sub, delay, gold = false, col = C.gold, icon = "") => `
  <g class="up" style="animation-delay:${delay}s">
    <rect x="${x}" y="${y}" width="252" height="126" rx="16" fill="${C.tile2}" stroke="${C.line}"/>
    <rect x="${x + 22}" y="${y + 16}" width="28" height="3" rx="1.5" fill="${col}"/>
    <text x="${x + 22}" y="${y + 38}" font-size="12" font-weight="700" letter-spacing="1.6" fill="${col}">${label}</text>
    ${icon}
    <text x="${x + 22}" y="${y + 84}" font-size="${gold ? 32 : 42}" font-weight="800" letter-spacing="-1" fill="${gold ? col : C.text}">${big}${unit ? `<tspan dx="8" font-size="15" font-weight="500" letter-spacing="0" fill="${C.soft}">${unit}</tspan>` : ""}</text>
    <text x="${x + 22}" y="${y + 108}" font-size="13" fill="${C.muted}">${sub}</text>
  </g>`;

  // chart
  const PX = 592, PY = 112, PW = 560, PH = 270;
  const cx0 = PX + 28, cx1 = PX + PW - 28, cy0 = PY + 76, cy1 = PY + PH - 46;
  // 3-day moving average keeps the trend line calm instead of spiky
  const smooth = s.month.map((d, i, a) => { const w = a.slice(Math.max(0, i - 1), i + 2); return w.reduce((t, x) => t + x.count, 0) / w.length; });
  const sMax = Math.max(2, ...smooth);
  const pts = smooth.map((v, i) => [cx0 + (i * (cx1 - cx0)) / (smooth.length - 1), cy1 - (v / sMax) * (cy1 - cy0)]);
  const line = smoothPath(pts, [cy0 - 6, cy1]);
  const area = `${line} L${cx1},${cy1} L${cx0},${cy1} Z`;
  const lp = pts[pts.length - 1];
  const monthTotal = s.month.reduce((a, d) => a + d.count, 0);
  const dShort = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const grid = [0, 0.5, 1].map((f) => `<line x1="${cx0}" x2="${cx1}" y1="${(cy1 - f * (cy1 - cy0)).toFixed(1)}" y2="${(cy1 - f * (cy1 - cy0)).toFixed(1)}" stroke="#FFFFFF" stroke-opacity="${f ? 0.05 : 0.1}"/>`).join("");

  const LIVE = "#4ADE80"; // green "live" status
  const pillText = `Now shipping ${cfg.status}`;
  const pw = textW(pillText, 14) + 52;
  const updated = new Date(s.date + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

  const css = `${DRIFT}
.up{animation:up .7s cubic-bezier(.2,.7,.2,1) both}
@keyframes up{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
.draw{animation:draw 1.8s .5s cubic-bezier(.4,0,.2,1) both}
@keyframes draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
.fade{animation:fade 1.2s 1.2s ease both}
@keyframes fade{from{opacity:0}to{opacity:1}}
.ping{transform-box:fill-box;transform-origin:center;animation:ping 2s ease-out infinite}
@keyframes ping{0%{transform:scale(1);opacity:.7}100%{transform:scale(3.2);opacity:0}}`;

  const body = `
  ${mark(48, 36, 40)}
  <text x="104" y="54" font-size="21" font-weight="700" fill="${C.text}">Live activity</text>
  <text x="104" y="76" font-size="13" fill="${C.muted}">@${esc(cfg.username)} on GitHub</text>
  <g class="up" style="animation-delay:.2s">
    <rect x="${W - 48 - pw}" y="38" width="${pw}" height="38" rx="19" fill="${LIVE}" fill-opacity=".1" stroke="${LIVE}" stroke-opacity=".45"/>
    <circle class="ping" cx="${W - 48 - pw + 22}" cy="57" r="4" fill="${LIVE}"/>
    <circle cx="${W - 48 - pw + 22}" cy="57" r="4" fill="${LIVE}"/>
    <text x="${W - 48 - pw + 36}" y="62" font-size="14" font-weight="600" fill="${LIVE}">${esc(pillText)}</text>
  </g>
  ${tile(48, 112, "THIS WEEK", fmt(s.weekTotal), s.weekTotal === 1 ? "contribution" : "contributions", "last 7 days", 0.1, false, SX.sky)}
  ${tile(316, 112, "STREAK", s.streak, s.streak === 1 ? "day" : "days", `best ${s.best} in the past year`, 0.2, false, SX.amber, FLAME(316 + 214, 112 + 20, SX.amber))}
  ${tile(48, 256, `IN ${s.year}`, fmt(s.yearTotal), s.yearTotal === 1 ? "contribution" : "contributions", `since Jan 1, ${s.year}`, 0.3, false, SX.green)}
  ${tile(316, 256, "MOOD", moodLabel, "", moodNote, 0.4, true, SX.pink)}
  <g class="up" style="animation-delay:.3s">
    <rect x="${PX}" y="${PY}" width="${PW}" height="${PH}" rx="16" fill="${C.tile2}" stroke="${C.line}"/>
    <text x="${PX + 28}" y="${PY + 40}" font-size="16" font-weight="700" fill="${C.text}">Last 30 days</text>
    <text x="${PX + PW - 28}" y="${PY + 40}" text-anchor="end" font-size="14" font-weight="600" fill="${C.soft}">${fmt(monthTotal)} contributions</text>
  </g>
  ${grid}
  <linearGradient id="lineG" gradientUnits="userSpaceOnUse" x1="${cx0}" y1="0" x2="${cx1}" y2="0"><stop offset="0" stop-color="${SX.violet}"/><stop offset=".5" stop-color="${SX.sky}"/><stop offset="1" stop-color="${SX.green}"/></linearGradient>
  <path class="fade" d="${area}" fill="url(#lineG)" fill-opacity=".14"/>
  <path class="draw" d="${line}" fill="none" stroke="url(#lineG)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1"/>
  <g class="fade">
    <circle class="ping" cx="${lp[0].toFixed(1)}" cy="${lp[1].toFixed(1)}" r="5" fill="${SX.green}"/>
    <circle cx="${lp[0].toFixed(1)}" cy="${lp[1].toFixed(1)}" r="5.5" fill="${SX.green}" stroke="${C.bg1}" stroke-width="2.5"/>
  </g>
  <text x="${cx0}" y="${PY + PH - 18}" font-size="12" fill="${C.muted}">${dShort(s.month[0].date)}</text>
  <text x="${cx1}" y="${PY + PH - 18}" text-anchor="end" font-size="12" fill="${C.muted}">Today</text>
  <text x="48" y="${H - 22}" font-size="12" fill="${C.muted}">Updated ${updated} · refreshes every 6 hours from GitHub</text>
  <text x="${W - 70}" y="${H - 21}" text-anchor="end" font-size="15" font-weight="700" fill="${SX.amber}">studge.in</text>
  <path d="M${W - 62} ${H - 22} L${W - 51} ${H - 33} M${W - 59} ${H - 33} L${W - 51} ${H - 33} L${W - 51} ${H - 25}" fill="none" stroke="${SX.amber}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

  return frame(W, H, body, {
    css,
    title: `Live GitHub activity for @${cfg.username}`,
    desc: `${s.weekTotal} contributions in the last 7 days, ${s.streak}-day streak (best ${s.best}), ${s.yearTotal} contributions in ${s.year}. Mood: ${moodLabel}. Now shipping ${cfg.status}.`,
  });
}

// ---------- hero ----------
function renderHero(cfg) {
  const W = 1200, H = 340;
  const words = cfg.building || [cfg.status];
  const n = words.length, per = 3; // seconds per word
  const css = `${DRIFT}
.up{animation:up .8s cubic-bezier(.2,.7,.2,1) both}
@keyframes up{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
.bar{transform-box:fill-box;transform-origin:left;animation:bar 1s .5s cubic-bezier(.2,.7,.2,1) both}
@keyframes bar{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.float{animation:float 6s ease-in-out infinite}
@keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
.w{opacity:0;animation:w ${n * per}s linear infinite}
.w0{opacity:1}
@keyframes w{0%{opacity:0;transform:translateY(8px)}${(4).toFixed(0)}%,${(100 / n - 4).toFixed(1)}%{opacity:1;transform:translateY(0)}${(100 / n).toFixed(1)}%,100%{opacity:0;transform:translateY(-8px)}}
.cur{animation:blink 1.1s steps(1) infinite}
@keyframes blink{50%{opacity:0}}`;
  const rotating = words.map((w, i) => `<text class="w${i ? "" : " w0"}" style="animation-delay:${i * per}s" x="64" y="296" font-size="24" font-weight="700" fill="${C.gold}">${esc(w)}</text>`).join("");

  // Editor-style syntax colours for the code window
  const K = SX.violet, V = SX.sky, KEY = SX.pink, S = SX.green, P = "#A8A3C9", N = SX.amber;
  const code = [
    [[K, "const "], [V, "lakshmi"], [P, " = {"]],
    [[KEY, "  role"], [P, ": "], [S, '"full stack dev"'], [P, ","]],
    [[KEY, "  brand"], [P, ": "], [S, '"Studge"'], [P, ","]],
    [[KEY, "  shipping"], [P, ": ["], [S, '"HoverCSS"'], [P, ","]],
    [[S, '             "Studge Pass"'], [P, "],"]],
    [[KEY, "  coffee"], [P, ": "], [N, "Infinity"]],
    [[P, "};"]],
  ].map((parts, i) => `<text x="836" y="${128 + i * 24}" font-family="${MONO}" font-size="15" xml:space="preserve">${parts.map(([c, t]) => `<tspan fill="${c}">${esc(t)}</tspan>`).join("")}</text>`).join("");

  const pattern = `<pattern id="dots" width="26" height="26" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#FFFFFF" fill-opacity=".07"/></pattern>`;
  const body = `<defs>${pattern}</defs>
  <rect width="${W}" height="${H}" fill="url(#dots)"/>
  <g class="up">${mark(64, 50, 44)}
    <text x="122" y="80" font-size="15" font-weight="800" letter-spacing="5" fill="${C.gold}">STUDGE</text></g>
  <g class="up" style="animation-delay:.12s"><text x="62" y="164" font-size="58" font-weight="800" letter-spacing="-1.5" fill="${C.text}">${esc(cfg.name)}</text></g>
  <rect class="bar" x="64" y="186" width="84" height="5" rx="2.5" fill="url(#goldFill)"/>
  <g class="up" style="animation-delay:.25s"><text x="64" y="230" font-size="20" font-weight="500" fill="${C.soft}">${cfg.roles.map(esc).join(`<tspan fill="${C.gold}" dx="10" dy="0">·</tspan><tspan dx="10">`) + "</tspan>".repeat(cfg.roles.length - 1)}</text></g>
  <text x="64" y="266" font-size="12" font-weight="700" letter-spacing="2.4" fill="${C.muted}">CURRENTLY BUILDING</text>
  ${rotating}
  <g class="float">
    <rect x="808" y="58" width="340" height="232" rx="18" fill="${C.tile2}" stroke="${C.line}"/>
    <circle cx="832" cy="82" r="5" fill="#FF5F57"/><circle cx="850" cy="82" r="5" fill="#FEBC2E"/><circle cx="868" cy="82" r="5" fill="#28C840"/>
    <text x="1128" y="87" text-anchor="end" font-family="${MONO}" font-size="12" fill="${C.muted}">studge.ts</text>
    <line x1="808" x2="1148" y1="100" y2="100" stroke="#FFFFFF" stroke-opacity=".07"/>
    ${code}
    <rect class="cur" x="856" y="${128 + 6 * 24 - 13}" width="9" height="17" rx="1.5" fill="${C.gold}"/>
  </g>`;
  return frame(W, H, body, { css, title: `${cfg.name}: ${cfg.roles.join(", ")}` });
}

// ---------- project cards ----------
const ICONS = {
  cursor: `<path d="M17 13 L17 35 L22.5 29.5 L26.5 38 L30.5 36.2 L26.6 27.8 L34 27.8 Z" fill="${C.ink}" stroke="${C.ink}" stroke-width="1.5" stroke-linejoin="round"/>`,
  lock: `<rect x="14" y="22" width="20" height="15" rx="3.5" fill="${C.ink}"/><path d="M18 22v-4a6 6 0 0 1 12 0v4" fill="none" stroke="${C.ink}" stroke-width="3.2"/><circle cx="24" cy="29" r="2.4" fill="__PC__"/>`,
  globe: `<circle cx="24" cy="24" r="10.5" fill="none" stroke="${C.ink}" stroke-width="2.8"/><ellipse cx="24" cy="24" rx="4.5" ry="10.5" fill="none" stroke="${C.ink}" stroke-width="2.4"/><line x1="13.5" y1="24" x2="34.5" y2="24" stroke="${C.ink}" stroke-width="2.4"/>`,
};
function renderProject(p) {
  const W = 400, H = 220, pc = p.color || C.gold;
  let x = 28;
  const chips = p.tags.map((t, i) => {
    const w = textW(t, 12) + 24, out = `<rect x="${x}" y="176" width="${w}" height="26" rx="13" fill="${i ? "#FFFFFF" : pc}" fill-opacity="${i ? 0.05 : 0.15}"/><text x="${x + w / 2}" y="193" text-anchor="middle" font-size="12" font-weight="600" fill="${i ? C.soft : pc}">${esc(t)}</text>`;
    x += w + 8; return out;
  }).join("");
  const body = `
  <rect x="28" y="28" width="48" height="48" rx="13" fill="${pc}"/>
  <g transform="translate(28,28)">${(ICONS[p.icon] || ICONS.globe).replaceAll("__PC__", pc)}</g>
  <path d="M352 44 L368 28 M356 28 L368 28 L368 40" fill="none" stroke="${C.muted}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="28" y="114" font-size="25" font-weight="800" letter-spacing="-.4" fill="${C.text}">${esc(p.name)}</text>
  ${p.lines.map((l, i) => `<text x="28" y="${142 + i * 20}" font-size="15" fill="${C.soft}">${esc(l)}</text>`).join("")}
  ${chips}`;
  return frame(W, H, body, { css: DRIFT, title: `${p.name}: ${p.lines.join(" ")}` });
}

// ---------- toolkit strip ----------
function renderStack(cfg) {
  const W = 1200, H = 92;
  const widths = cfg.stack.map((t) => textW(t.name, 15, 500) + 44);
  const total = widths.reduce((a, b) => a + b, 0) + 10 * (widths.length - 1);
  let x = Math.max(196, 196 + (W - 40 - 196 - total) / 2);
  const chips = cfg.stack.map((t) => {
    const w = textW(t.name, 15, 500) + 44;
    const out = `<rect x="${x}" y="26" width="${w}" height="40" rx="20" fill="#FFFFFF" fill-opacity=".045" stroke="#FFFFFF" stroke-opacity=".08"/><circle cx="${x + 20}" cy="46" r="5" fill="${t.color || C.muted}"/><text x="${x + 32}" y="51" font-size="15" font-weight="500" fill="${C.text}">${esc(t.name)}</text>`;
    x += w + 10; return out;
  }).join("");
  const body = `<text x="44" y="52" font-size="12" font-weight="700" letter-spacing="2.4" fill="${C.gold}">MY TOOLKIT</text>${chips}`;
  return frame(W, H, body, { css: "", glow: false, title: `Toolkit: ${cfg.stack.map((s) => s.name).join(", ")}` });
}

// ---------- link buttons ----------
function renderLink(l) {
  const W = 300, H = 64;
  const tw = textW(l.label, 17);
  const x0 = (W - (tw + 30)) / 2;
  const arrow = `<path d="M${x0 + tw + 14} ${H / 2 + 6} L${x0 + tw + 26} ${H / 2 - 6} M${x0 + tw + 17} ${H / 2 - 6} L${x0 + tw + 26} ${H / 2 - 6} L${x0 + tw + 26} ${H / 2 + 3}" fill="none" stroke="${l.primary ? C.ink : C.gold}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(l.label)}">
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${(H - 2) / 2}" fill="${l.primary ? C.gold : C.bg1}" stroke="${l.primary ? "none" : C.line}" stroke-width="1.5"/>
<text x="${x0}" y="${H / 2 + 6}" font-family="${SANS}" font-size="17" font-weight="700" fill="${l.primary ? C.ink : C.text}">${esc(l.label)}</text>
${arrow}
</svg>
`;
}

// ---------- main ----------
const cfg = JSON.parse(await readFile(resolve(ROOT, "studge.config.json"), "utf8"));
cfg.username = process.env.GH_LOGIN || cfg.username;
const days = flag("sample")
  ? sampleCalendar(opt("mood"))
  : await fetchCalendar(process.env.GH_TOKEN || process.env.GITHUB_TOKEN || (() => { throw new Error("Set GH_TOKEN (or run with --sample)"); })(), cfg.username);

const out = resolve(ROOT, opt("outdir", "assets"));
await mkdir(out, { recursive: true });
const stats = computeStats(days);
const files = {
  "studge-card.svg": renderCard(stats, cfg),
  "hero.svg": renderHero(cfg),
  "stack.svg": renderStack(cfg),
  ...Object.fromEntries(cfg.projects.map((p) => [`project-${p.slug}.svg`, renderProject(p)])),
  ...Object.fromEntries(cfg.links.map((l) => [`link-${l.slug}.svg`, renderLink(l)])),
};
for (const [name, svg] of Object.entries(files)) await writeFile(join(out, name), svg);
console.log(`Wrote ${Object.keys(files).length} files to ${out}: mood=${stats.mood} week=${stats.weekTotal} streak=${stats.streak} best=${stats.best} ${stats.year}=${stats.yearTotal}`);

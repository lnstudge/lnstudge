#!/usr/bin/env node
// Studge card generator: builds assets/studge-card.svg from GitHub contribution data
// and refreshes the "shipped lately" line in README.md.
//
// Usage:
//   GH_TOKEN=... node scripts/build-card.mjs            # live data from GitHub
//   node scripts/build-card.mjs --sample                  # fake data, for testing
//   node scripts/build-card.mjs --sample --mood napping   # force a mood (napping|warming|building|zone|fire)
//   node scripts/build-card.mjs --out preview/x.svg       # write somewhere else
//
// No dependencies: needs Node 18+ (built-in fetch).

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

// ---------- palette (matches the Studge X cover) ----------
const C = {
  bg: "#0B1324",
  panel: "#0A1122",
  border: "#22304D",
  gold: "#F2C468",
  goldDim: "#8A6E35",
  wood: "#C99A45",
  cream: "#F4EBD8",
  text: "#E6EAF2",
  muted: "#8B97AD",
  slate: "#2B3A5A",
  ink: "#060A14",
  cheek: "#E9A07A",
  leaf: "#7FC48A",
};
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono','DejaVu Sans Mono',monospace";

// ---------- data ----------
async function gql(token, query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "studge-card" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GraphQL error: ${JSON.stringify(json.errors || json)}`);
  return json.data;
}

async function fetchCalendar(token, login) {
  const to = new Date();
  const from = new Date(to.getTime() - 364 * 864e5);
  const data = await gql(
    token,
    `query($login:String!,$from:DateTime!,$to:DateTime!){
      user(login:$login){
        contributionsCollection(from:$from,to:$to){
          contributionCalendar{ weeks{ contributionDays{ date contributionCount } } }
        }
      }
    }`,
    { login, from: from.toISOString(), to: to.toISOString() },
  );
  if (!data.user) throw new Error(`GitHub user "${login}" not found`);
  return data.user.contributionsCollection.contributionCalendar.weeks
    .flatMap((w) => w.contributionDays)
    .map((d) => ({ date: d.date, count: d.contributionCount }));
}

async function fetchMergedPRs(token, login) {
  try {
    const q = encodeURIComponent(`author:${login} is:pr is:merged is:public`);
    const res = await fetch(`https://api.github.com/search/issues?q=${q}&sort=updated&order=desc&per_page=10`, {
      headers: { Authorization: `bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "studge-card" },
    });
    if (!res.ok) return [];
    const json = await res.json();
    // Skip housekeeping PRs (dependency bumps, chores) so the line shows real features.
    const boring = /^(chore|build|ci|deps|fix\(deps\)|bump\b)|\bbump\b|dependabot/i;
    return (json.items || []).filter((it) => !boring.test(it.title) && it.user?.type !== "Bot").map((it) => ({
      name: `${it.repository_url.split("/").pop()}: ${it.title}`,
      url: it.html_url,
    }));
  } catch {
    return [];
  }
}

// Deterministic fake year of activity, ending today, for local tests.
function sampleCalendar(mood) {
  const days = [];
  const today = new Date();
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 364; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 864e5);
    let count = rnd() < 0.72 ? Math.floor(rnd() * 7) + 1 : 0;
    if (i < 12) count = Math.floor(rnd() * 6) + 2; // recent streak
    days.push({ date: d.toISOString().slice(0, 10), count });
  }
  const recent = { napping: 0, warming: 0.5, building: 1.6, zone: 3.6, fire: 7 }[mood];
  if (recent !== undefined) {
    for (let i = 0; i < 7; i++) {
      const idx = days.length - 1 - i;
      days[idx].count = mood === "napping" ? 0 : mood === "warming" ? (i < 3 ? 1 : 0) : Math.max(1, Math.round(recent * (0.6 + rnd() * 0.8)));
    }
    if (mood === "napping") for (let i = 7; i < 10; i++) days[days.length - 1 - i].count = 0;
  }
  return days;
}

// ---------- stats ----------
function computeStats(days, weeklyGoal) {
  const last = days.length - 1;
  const week = days.slice(-7);
  const weekTotal = week.reduce((s, d) => s + d.count, 0);

  // Current streak: today doesn't break it until the day is over.
  let i = days[last].count > 0 ? last : last - 1;
  let streak = 0;
  while (i >= 0 && days[i].count > 0) { streak++; i--; }

  let best = 0, run = 0;
  for (const d of days) { run = d.count > 0 ? run + 1 : 0; best = Math.max(best, run); }

  const year = days[last].date.slice(0, 4);
  const yearTotal = days.filter((d) => d.date.startsWith(year)).reduce((s, d) => s + d.count, 0);

  let mood;
  if (weekTotal === 0) mood = "napping";
  else if (weekTotal < 5) mood = "warming";
  else if (weekTotal < 15) mood = "building";
  else if (weekTotal < 30) mood = "zone";
  else mood = "fire";

  return {
    week, weekTotal, streak, best, yearTotal, year, mood,
    level: Math.max(1, Math.floor(Math.sqrt(yearTotal))),
    progress: Math.min(1, weekTotal / Math.max(1, weeklyGoal)),
    date: days[last].date,
  };
}

const MOODS = {
  napping: { label: "NAPPING", note: "commit to wake me" },
  warming: { label: "WARMING UP", note: "booting up" },
  building: { label: "BUILDING", note: "steady progress" },
  zone: { label: "IN THE ZONE", note: "keyboard is smoking" },
  fire: { label: "ON FIRE", note: "shipping at warp speed" },
};

// ---------- svg helpers ----------
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Pixel sprite: rows of characters, each mapped to a colour ('.' is empty). Runs are merged into one rect.
function sprite(rows, palette, ox, oy, P) {
  let out = "";
  rows.forEach((row, r) => {
    let c = 0;
    while (c < row.length) {
      const ch = row[c];
      let end = c;
      while (end + 1 < row.length && row[end + 1] === ch) end++;
      if (ch !== "." && palette[ch]) {
        out += `<rect x="${ox + c * P}" y="${oy + r * P}" width="${(end - c + 1) * P}" height="${P}" fill="${palette[ch]}"/>`;
      }
      c = end + 1;
    }
  });
  return out;
}

// ---------- the card ----------
function renderCard(s, cfg) {
  const W = 880, H = 320, P = 6;
  const mood = MOODS[s.mood];
  const asleep = s.mood === "napping";
  const fire = s.mood === "fire";

  // Scene box
  const SX = 20, SY = 52, SW = 310, SH = 232;
  const ox = 124, oy = 72; // mascot grid origin (col 0, row 0)
  const at = (c, r) => [ox + c * P, oy + r * P];

  const head = [
    ".......gg.......",
    ".......gg.......",
    "........o.......",
    "..oooooooooooo..",
    ".occcccccccccco.",
    ".occcccccccccco.",
    ".occcccccccccco.",
    ".occcccccccccco.",
    ".occcccccccccco.",
    ".ocpcccoocccpco.",
    ".occcccccccccco.",
    ".occcccccccccco.",
    ".occcccccccccco.",
    ".occcccccccccco.",
    ".occcccccccccco.",
    ".occcccccccccco.",
    ".occcccccccccco.",
    ".occcccccccccco.",
    "..oooooooooooo..",
  ];
  const headPal = { g: "url(#ant)", o: C.ink, c: C.cream, p: C.cheek };
  // eyes sit at cols 4-5 and 10-11, rows 6-7
  const eyeOpenRects = sprite(["wk....wk", "kk....kk"], { w: "#FFFFFF", k: C.ink }, ...at(4, 6), P);
  const eyeClosedRects = sprite(["......", "kk....kk"], { k: C.ink }, ...at(4, 6), P);

  // Laptop lid seen from behind, with a pixel "S" (the Studge mark)
  const S = [".kkkk.", "kk..kk", "kk....", ".kkkk.", "....kk", "kk..kk", ".kkkk."];
  const lid = [
    "o".repeat(10),
    "o" + "c".repeat(8) + "o",
    ...S.map((r) => "oc" + r.replace(/\./g, "c") + "co"),
    "o".repeat(10),
  ];
  const lidPal = { o: C.ink, c: C.cream, k: C.bg };

  // Plant grows with the streak
  const stage = s.streak >= 14 ? 4 : s.streak >= 7 ? 3 : s.streak >= 3 ? 2 : s.streak >= 1 ? 1 : 0;
  const plantRows = [
    [],
    ["......", "......", "......", "......", "......", ".l....", "..l..."],
    ["......", "......", "......", "l.....", ".l..l.", "..ll..", "..l..."],
    ["......", ".l..l.", "ll.ll.", ".lll..", "..l.l.", "..ll..", "..l..."],
    ["..ff..", ".fyyf.", "..ff..", "l.l.l.", "lllll.", "..ll..", "..l..."],
  ][stage];
  const plant = plantRows.length
    ? `<g class="sway">${sprite(plantRows, { l: C.leaf, f: C.gold, y: C.cream }, ...at(-8, 11), P)}</g>`
    : "";
  const pot = sprite(["kkkkkk", ".kddk.", ".kddk.", "..kk.."].map((r) => r), { k: C.goldDim, d: "#5A4524" }, ...at(-8, 18), P);

  const mug = sprite(["cccc.", "ccccg", "cccc.", ".cc.."], { c: C.cream, g: C.gold }, ...at(21, 18), P);
  const steam = asleep ? "" : [0, 1, 2].map((i) => {
    const [x, y] = at(21.5 + i, 16);
    return `<rect class="steam" style="animation-delay:${i * 0.6}s" x="${x}" y="${y}" width="${P / 2}" height="${P}" fill="${C.muted}"/>`;
  }).join("");

  // 7-day pixel bars
  const maxDay = Math.max(1, ...s.week.map((d) => d.count));
  const BX = 724, BY = 188, BW = 14, BGAP = 4, BH = 8, BMAX = 9;
  const dayNames = ["S", "M", "T", "W", "T", "F", "S"];
  const bars = s.week.map((d, i) => {
    const n = d.count === 0 ? 0 : Math.max(1, Math.round((d.count / maxDay) * BMAX));
    const x = BX + i * (BW + BGAP);
    let col = `<rect x="${x}" y="${BY - BMAX * (BH + 2)}" width="${BW}" height="${BMAX * (BH + 2)}" fill="${C.panel}"/>`;
    for (let b = 0; b < n; b++) {
      col += `<rect class="blk" style="animation-delay:${0.9 + i * 0.08 + b * 0.04}s" x="${x}" y="${BY - (b + 1) * (BH + 2)}" width="${BW}" height="${BH}" fill="${i === 6 ? C.gold : C.goldDim}"/>`;
    }
    if (n === 0) col += `<rect x="${x}" y="${BY - 3}" width="${BW}" height="2" fill="${C.slate}"/>`;
    const wd = dayNames[new Date(d.date + "T00:00:00Z").getUTCDay()];
    col += `<text x="${x + BW / 2}" y="${BY + 16}" text-anchor="middle" font-size="10" fill="${i === 6 ? C.gold : C.muted}">${wd}</text>`;
    return col;
  }).join("");

  // Build bar (weekly goal)
  const SEG = 20, filled = Math.round(s.progress * SEG);
  const buildBar = Array.from({ length: SEG }, (_, i) => {
    const x = 472 + i * 11;
    const on = i < filled;
    return `<rect ${on ? `class="seg" style="animation-delay:${1.2 + i * 0.05}s"` : ""} x="${x}" y="${218}" width="8" height="14" fill="${on ? C.gold : C.slate}"/>`;
  }).join("");

  // Stat rows
  const row = (y, label, value, extra, delay) =>
    `<g class="in" style="animation-delay:${delay}s"><text x="362" y="${y}" font-size="12" fill="${C.muted}" letter-spacing="1">${label}</text>` +
    `<text x="472" y="${y}" font-size="15" fill="${C.text}" font-weight="700">${value}${extra ? `<tspan dx="8" font-size="12" font-weight="400" fill="${C.muted}">${extra}</tspan>` : ""}</text></g>`;

  const plural = (n, w) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;
  const updated = new Date(s.date + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

  // Popups rising from the laptop
  const popWords = fire ? ["+1", "</>", "+1", "ship!"] : ["+1", "</>", "+1"];
  const pops = asleep ? "" : popWords.map((w, i) => {
    const [x, y] = at(i % 2 ? 15 : -1, 9);
    return `<text class="pop" style="animation-delay:${i * (fire ? 0.6 : 0.9)}s;animation-duration:${fire ? 2.4 : 2.7}s" x="${x}" y="${y}" font-size="12" font-weight="700" fill="${C.gold}">${esc(w)}</text>`;
  }).join("");
  const zzz = asleep ? ["z", "Z", "z"].map((w, i) => {
    const [x, y] = at(14 + i, 2 - i);
    return `<text class="pop" style="animation-delay:${i * 1}s;animation-duration:3s" x="${x}" y="${y}" font-size="${12 + i * 3}" font-weight="700" fill="${C.cream}">${w}</text>`;
  }).join("") : "";

  // Background twinkles
  const twinkles = [[40, 70], [300, 78], [64, 150], [288, 140], [240, 64], [92, 96], [312, 200], [34, 228]]
    .map(([x, y], i) => `<rect class="tw" style="animation-delay:${(i * 0.7) % 3}s" x="${x}" y="${y}" width="3" height="3" fill="${i % 3 ? C.muted : C.gold}"/>`)
    .join("");

  const [hlx, hly] = at(1, 15);
  const [hrx, hry] = at(13, 15);
  const [lidx, lidy] = at(3, 11);
  const [basex, basey] = at(0, 21);
  const deskY = oy + 22 * P;

  const css = `
    .in{animation:fadeIn .5s ease-out both}
    .blk,.seg{animation:fadeIn .25s steps(2) both}
    .bob{animation:bob ${asleep ? "3.2s" : fire ? ".6s" : "1.1s"} steps(2) infinite}
    .hl{animation:type ${fire ? ".22s" : ".34s"} steps(1) infinite}
    .hr{animation:type ${fire ? ".22s" : ".34s"} steps(1) infinite;animation-delay:${fire ? ".11s" : ".17s"}}
    .eo{animation:blinkO 4.2s steps(1) infinite}
    .ec{opacity:0;animation:blinkC 4.2s steps(1) infinite}
    .pop{opacity:0;animation:pop 2.7s ease-out infinite}
    .steam{opacity:0;animation:steam 1.8s steps(3) infinite}
    .tw{animation:tw 3s steps(2) infinite}
    .sway{transform-box:fill-box;transform-origin:50% 100%;animation:sway 3.6s ease-in-out infinite}
    .live{animation:tw 1.6s steps(1) infinite}
    @keyframes fadeIn{from{opacity:0}to{opacity:1}}
    @keyframes bob{0%{transform:translateY(0)}50%{transform:translateY(-${asleep ? 2 : 3}px)}}
    @keyframes type{0%{transform:translateY(0)}50%{transform:translateY(-4px)}}
    @keyframes blinkO{0%,93%{opacity:1}94%,97%{opacity:0}98%{opacity:1}}
    @keyframes blinkC{0%,93%{opacity:0}94%,97%{opacity:1}98%{opacity:0}}
    @keyframes pop{0%{opacity:0;transform:translateY(0)}15%{opacity:1}70%{opacity:1}100%{opacity:0;transform:translateY(-38px)}}
    @keyframes steam{0%{opacity:0;transform:translateY(0)}40%{opacity:.7}100%{opacity:0;transform:translateY(-14px)}}
    @keyframes tw{0%,100%{opacity:1}50%{opacity:.25}}
    @keyframes sway{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}
    @media (prefers-reduced-motion:reduce){*{animation:none!important}}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t d">
<title id="t">Studge card for @${esc(cfg.username)}</title>
<desc id="d">Mood ${mood.label}. ${plural(s.weekTotal, "contribution")} in the last 7 days, ${s.streak}-day streak, ${plural(s.yearTotal, "contribution")} in ${s.year}. Status: ${esc(cfg.status)}.</desc>
<style>${css}</style>
<defs>
  <pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1" fill="#FFFFFF" opacity=".035"/></pattern>
  <linearGradient id="ant" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${asleep ? C.goldDim : C.gold}"/><stop offset="1" stop-color="${C.goldDim}"/></linearGradient>
</defs>
<g font-family="${MONO}">
  <rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="14" fill="${C.bg}" stroke="${C.border}"/>
  <rect x="0" y="0" width="${W}" height="3" rx="1.5" fill="${C.gold}"/>

  <!-- title bar -->
  <rect x="20" y="17" width="8" height="8" fill="${C.gold}"/>
  <rect x="34" y="17" width="8" height="8" fill="${C.cream}"/>
  <rect x="48" y="17" width="8" height="8" fill="${C.slate}"/>
  <text x="68" y="25" font-size="13" fill="${C.gold}" font-weight="700">studge.sys<tspan fill="${C.muted}" font-weight="400"> / @${esc(cfg.username)}</tspan></text>
  <rect class="live" x="${W - 76}" y="18" width="7" height="7" fill="${C.gold}"/>
  <text x="${W - 20}" y="25" font-size="11" fill="${C.muted}" text-anchor="end" letter-spacing="1">LIVE</text>
  <rect x="20" y="38" width="${W - 40}" height="1" fill="${C.border}"/>

  <!-- scene -->
  <rect x="${SX}" y="${SY}" width="${SW}" height="${SH}" rx="8" fill="${C.panel}" stroke="${C.border}"/>
  ${twinkles}
  <g class="bob">
    ${sprite(head, headPal, ox, oy, P)}
    <g class="${asleep ? "" : "eo"}">${asleep ? "" : eyeOpenRects}</g>
    <g class="${asleep ? "" : "ec"}">${eyeClosedRects}</g>
  </g>
  ${pops}${zzz}
  ${asleep ? sprite(["kk"], { k: C.cream }, ...at(1, 15), P) + sprite(["kk"], { k: C.cream }, ...at(13, 15), P)
    : `<rect class="hl" x="${hlx}" y="${hly}" width="${2 * P}" height="${P}" fill="${C.cream}" stroke="${C.ink}" stroke-width="2"/>
  <rect class="hr" x="${hrx}" y="${hry}" width="${2 * P}" height="${P}" fill="${C.cream}" stroke="${C.ink}" stroke-width="2"/>`}
  ${sprite(lid, lidPal, lidx, lidy, P)}
  <rect x="${basex}" y="${basey}" width="${16 * P}" height="${P}" fill="${C.slate}"/>
  ${plant}${pot}${mug}${steam}
  <rect x="${SX + 18}" y="${deskY}" width="${SW - 36}" height="8" fill="${C.wood}"/>
  <rect x="${SX + 18}" y="${deskY + 8}" width="${SW - 36}" height="3" fill="${C.goldDim}"/>
  <rect x="${SX + 34}" y="${deskY + 11}" width="8" height="${SY + SH - deskY - 48}" fill="${C.goldDim}"/>
  <rect x="${SX + SW - 42}" y="${deskY + 11}" width="8" height="${SY + SH - deskY - 48}" fill="${C.goldDim}"/>
  <text x="${SX + SW / 2}" y="${SY + SH - 16}" text-anchor="middle" font-size="11" fill="${C.muted}" letter-spacing="1">STUDGE BOT<tspan fill="${C.gold}" font-weight="700" dx="10">LV ${s.level}</tspan></text>
  <rect x="${SX}" y="${SY}" width="${SW}" height="${SH}" rx="8" fill="url(#scan)"/>

  <!-- stats -->
  <rect x="346" y="${SY}" width="${W - 366}" height="${SH}" rx="8" fill="${C.panel}" stroke="${C.border}"/>
  <text x="362" y="76" font-size="12" fill="${C.muted}" class="in"><tspan fill="${C.gold}">$</tspan> studge status --user ${esc(cfg.username)}</text>
  ${row(106, "MOOD", `<tspan fill="${C.gold}">${mood.label}</tspan>`, mood.note, 0.2)}
  ${row(134, "THIS WEEK", plural(s.weekTotal, "contribution"), "", 0.35)}
  ${row(162, "STREAK", `${s.streak} ${s.streak === 1 ? "day" : "days"}`, `best ${s.best}`, 0.5)}
  ${row(190, "THIS YEAR", plural(s.yearTotal, "contribution"), "", 0.65)}
  <text x="${BX}" y="76" font-size="10" fill="${C.muted}" letter-spacing="1">LAST 7 DAYS</text>
  ${bars}
  <g class="in" style="animation-delay:.8s"><text x="362" y="230" font-size="12" fill="${C.muted}" letter-spacing="1">WEEK GOAL</text></g>
  ${buildBar}
  <text x="${472 + SEG * 11 + 6}" y="230" font-size="12" fill="${C.text}" font-weight="700" class="in" style="animation-delay:1.4s">${Math.round(s.progress * 100)}%<tspan fill="${C.muted}" font-weight="400"> of ${cfg.weeklyGoal}</tspan></text>
  <rect x="362" y="246" width="${W - 398}" height="1" fill="${C.border}"/>
  <text x="362" y="270" font-size="14" fill="${C.text}" class="in" style="animation-delay:1.6s"><tspan fill="${C.gold}" font-weight="700">&gt;</tspan> ${esc(cfg.status)}<tspan fill="${C.gold}">_<animate attributeName="fill-opacity" values="1;0" dur="1s" calcMode="discrete" repeatCount="indefinite"/></tspan></text>

  <!-- footer -->
  <text x="22" y="306" font-size="11" fill="${C.muted}">updated ${updated} · refreshes every 6h from GitHub</text>
  <text x="${W - 22}" y="306" font-size="12" fill="${C.gold}" font-weight="700" text-anchor="end">studge.in</text>
</g>
</svg>
`;
}

// ---------- README "shipped lately" ----------
async function updateReadme(items) {
  const path = resolve(ROOT, "README.md");
  let md;
  try { md = await readFile(path, "utf8"); } catch { return; }
  const line = items.length ? `**Shipped lately:** ${items.map((i) => `[${i.name.replace(/[[\]]/g, "")}](${i.url})`).join(" · ")}` : "";
  const next = md.replace(/(<!-- studge:shipped:start -->)[\s\S]*?(<!-- studge:shipped:end -->)/, `$1\n${line}\n$2`);
  if (next !== md) await writeFile(path, next);
}

// ---------- main ----------
const cfg = JSON.parse(await readFile(resolve(ROOT, "studge.config.json"), "utf8"));
cfg.username = process.env.GH_LOGIN || cfg.username;
cfg.weeklyGoal = cfg.weeklyGoal || 30;

let days, prs = [];
if (flag("sample")) {
  days = sampleCalendar(opt("mood"));
} else {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) throw new Error("Set GH_TOKEN (or run with --sample)");
  days = await fetchCalendar(token, cfg.username);
  prs = await fetchMergedPRs(token, cfg.username);
}

const stats = computeStats(days, cfg.weeklyGoal);
const out = resolve(ROOT, opt("out", "assets/studge-card.svg"));
await mkdir(dirname(out), { recursive: true });
await writeFile(out, renderCard(stats, cfg));
// Your own picks from studge.config.json first, then up to 2 recent public merged PRs.
if (!flag("sample")) await updateReadme([...(cfg.shipped || []), ...prs.slice(0, 2)]);
console.log(`Wrote ${out}: mood=${stats.mood} week=${stats.weekTotal} streak=${stats.streak} best=${stats.best} ${stats.year}=${stats.yearTotal}`);

#!/usr/bin/env node
// Builds the profile header (assets/header-dark.svg, assets/header-light.svg) from
// studge.config.json and refreshes the one live line in README.md
// (contributions this year). No dependencies: Node 18+.
//
//   GH_TOKEN=... node scripts/build-profile.mjs     header + live line
//   node scripts/build-profile.mjs --header-only    header only, no GitHub call

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cfg = JSON.parse(await readFile(resolve(ROOT, "studge.config.json"), "utf8"));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const SERIF = "Georgia,'Iowan Old Style','Palatino Linotype',Palatino,'Times New Roman',serif";
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif";
// Colours follow GitHub's own dark and light themes, with one accent.
const THEMES = {
  dark: { page: "#0D1117", ink: "#E6EDF3", soft: "#9198A1", accent: "#E3B341" },
  light: { page: "#FFFFFF", ink: "#1F2328", soft: "#59636E", accent: "#B7791F" },
};

function header(t) {
  const W = 1200, H = 260;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(cfg.name)}">
<title>${esc(cfg.name)}</title>
<style>
.ul{stroke-dasharray:1;stroke-dashoffset:1;animation:ul 1.1s .3s cubic-bezier(.6,0,.3,1) forwards}
@keyframes ul{to{stroke-dashoffset:0}}
@media (prefers-reduced-motion:reduce){.ul{animation:none;stroke-dashoffset:0}}
</style>
<g transform="translate(6,34)">
  <rect width="30" height="30" rx="7" fill="${t.ink}"/>
  <path d="M21.2 9.2A8.3 8.3 0 1 0 23.4 15" fill="none" stroke="${t.page}" stroke-width="2.6" stroke-linecap="round"/>
  <text x="15" y="19.6" text-anchor="middle" font-family="${SANS}" font-size="12" font-weight="800" fill="${t.page}">S</text>
</g>
<text x="50" y="55" font-family="${SANS}" font-size="13" font-weight="600" letter-spacing="4.5" fill="${t.soft}">STUDGE</text>
<text x="2" y="158" font-family="${SERIF}" font-size="78" letter-spacing="-1.2" fill="${t.ink}">${esc(cfg.name)}</text>
<path class="ul" pathLength="1" d="M6 184 C 70 177, 140 189, 210 182 S 330 178, 372 185" fill="none" stroke="${t.accent}" stroke-width="3.2" stroke-linecap="round"/>
<text x="4" y="230" font-family="${SERIF}" font-style="italic" font-size="23" fill="${t.soft}">${esc(cfg.tagline)}</text>
</svg>
`;
}

await mkdir(resolve(ROOT, "assets"), { recursive: true });
for (const [name, t] of Object.entries(THEMES)) await writeFile(resolve(ROOT, `assets/header-${name}.svg`), header(t));

if (!process.argv.includes("--header-only")) {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) throw new Error("Set GH_TOKEN (or use --header-only)");
  const year = new Date().getUTCFullYear();
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "studge-profile" },
    body: JSON.stringify({
      query: `query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){contributionCalendar{totalContributions}}}}`,
      variables: { login: process.env.GH_LOGIN || cfg.username, from: `${year}-01-01T00:00:00Z`, to: new Date().toISOString() },
    }),
  });
  const json = await res.json();
  if (!res.ok || json.errors || !json.data?.user) throw new Error(`GitHub API error: ${JSON.stringify(json.errors || json)}`);
  const total = json.data.user.contributionsCollection.contributionCalendar.totalContributions;
  const line = `<sub>${total.toLocaleString("en-US")} contributions on GitHub in ${year} so far, most of them in private repos.</sub>`;
  const path = resolve(ROOT, "README.md");
  const md = await readFile(path, "utf8");
  const next = md.replace(/(<!-- live:start -->)[\s\S]*?(<!-- live:end -->)/, `$1\n${line}\n$2`);
  if (next !== md) await writeFile(path, next);
  console.log(line);
}

# Studge card: setup (about 10 minutes)

What you get: an animated pixel-art card at the top of your GitHub profile. Studge Bot types on its S laptop when you commit, naps when you don't, and its plant grows with your streak. A GitHub Action redraws it every 6 hours from your contribution graph. No servers, no paid services.

## 1. Make the profile repo
Create a **public** repo named exactly `lnstudge` (same as your username). GitHub shows its README.md on your profile.

## 2. Add these files, keeping the folders
```
README.md
studge.config.json
assets/studge-card.svg
scripts/build-card.mjs
.github/workflows/studge-card.yml
```
(The `preview/` folder and this file are only for you; leave them out or keep them, either works.)

## 3. Count your private work
Most of your repos are private, so turn this on or the card will show low numbers:
GitHub → Settings → Public profile → Contributions & activity → tick **Include private contributions on my profile**.
Only counts are shown, never repo names.

## 4. Run it once
Repo → Actions tab → **Refresh Studge card** → Run workflow. (It also runs on its own right after the first push.)
The card in `assets/` starts with sample numbers until this first run replaces them.

If the run fails at "git push", go to the repo's Settings → Actions → General → Workflow permissions and pick **Read and write permissions**.

## 5. Make it yours
- `studge.config.json` → `status`: the line after `>` on the card (e.g. "shipping HoverCSS"). Keep it under ~40 characters.
- `studge.config.json` → `weeklyGoal`: contributions per week for the WEEK GOAL bar (default 30).
- `studge.config.json` → `shipped`: links in the "Shipped lately" line. Recent public merged PRs are added after them automatically.

## Moods (by contributions in the last 7 days)
| Last 7 days | Mood | Bot does |
|---|---|---|
| 0 | NAPPING | eyes shut, zZz |
| 1–4 | WARMING UP | slow typing |
| 5–14 | BUILDING | typing, +1 pops |
| 15–29 | IN THE ZONE | typing, +1 pops |
| 30+ | ON FIRE | fast typing, more pops |

Plant: nothing at 0 days of streak, sprout at 1, leaves at 3, bush at 7, gold flower at 14+.

## Test locally
```
node scripts/build-card.mjs --sample --mood zone --out preview/test.svg
```
Open the SVG in a browser to see the animation. Moods: napping, warming, building, zone, fire.

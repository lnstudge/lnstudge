# Studge profile: how it works

Everything on the profile is an SVG in `assets/`, drawn by `scripts/build-card.mjs` from `studge.config.json`.

- **Live activity card** (`assets/studge-card.svg`): the GitHub Action "Refresh Studge card" redraws it every 6 hours from your contribution graph (this week, streak, this year, last 30 days, mood). Run it any time from the Actions tab with "Run workflow".
- **Hero, project cards, toolkit, links**: drawn from the config. Change the config, push, and the Action redraws them.

## Things you can change in studge.config.json
- `status`: what the "Now shipping" pill on the activity card says.
- `building`: the words that rotate under CURRENTLY BUILDING on the hero.
- `projects`: the three cards (name, link, two short lines, tags).
- `stack`: the toolkit chips.
- `links`: the buttons at the bottom.

Private repos count because "Include private contributions on my profile" is on in your GitHub settings (only counts show, never repo names).

## Test locally
```
node scripts/build-card.mjs --sample --mood zone --outdir preview/test
```
Open the SVGs in a browser to see the animations. Moods: napping, warming, building, zone, fire.

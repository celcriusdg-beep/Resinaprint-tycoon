# Resinaprint Tycoon 2.1

Mobile resin-printing tycoon game, split from the original single file
(`original/Resinaprint-Tycoon-v2.1.html`, kept for reference) into a multi-file project.
No build step: open `index.html` directly or serve the folder with any static server.

```
index.html          markup (header, tab bar, modal/toast roots)
css/style.css       all styles
js/data.js          products, printers, resins, roles, spaces, carriers, upgrades, campaigns, goals
js/state.js         helpers, game state, save migration, local + cloud save, derived stats
js/simulation.js    production, delivery, messages, contracts, live clock, staff AI, admin, events
js/actions.js       player actions, modals, intro, game over, away report
js/expansions.js    v10–v12 content: social media, word of mouth, offers, catalog, quests, reviews
js/art.js           SVG printer and figure pictures
js/images.js        embedded product photos
js/patch-notes.js   version + patch notes popup
js/progression.js   studio level, trends, difficulty, themes, Empire › More
js/viewer3d.js      WebGL 3D viewer
js/views.js         Studio / Orders / Buy / Team / Empire screens and render()
js/main.js          event wiring and start
js/vault.js         2.2 Vault: level-up chests, 10 rarities (Common to Ethern), reveal screen
js/pwa.js           registers the offline service worker (not game logic)
sw.js               offline cache
manifest.webmanifest, icons/   installable app (home screen icon, full screen)
```

The files are plain (non-module) scripts loaded in order, so they share one global scope exactly
like the original `<script>` did, and the game still works from `file://`. The JS is the original
code byte for byte, cut at its own section markers. The save key (`resinaprint-tycoon-v2`) is
unchanged, so existing saves keep working.

## Install on your phone

Host the folder (e.g. GitHub Pages: Settings → Pages → Deploy from a branch → this branch, `/ (root)`),
open the link, then:
- **iPhone (Safari):** Share → Add to Home Screen.
- **Android (Chrome):** menu ⋮ → Install app / Add to Home screen.

It then opens full screen with its own icon and works offline. Progress saves automatically in
that device's browser storage.

## Equivalence test

The test compares against the original 2.1 game, so it applies to the first commit (the pure split). From 2.2 on the copy intentionally differs (Vault).

`node tests/compare.mjs [days]` runs the original and the copy side by side in a 390 px Chromium
with seeded randomness and a frozen clock, plays the same scripted days, and compares full game
state, every rendered screen, 3D geometry, screenshots, the live clock, the away report and
save/reload. Latest result: `tests/REPORT.md`; side-by-side screenshots: `tests/screenshots/`.

## Official photos

`assets/official/` holds manufacturer and licensor photos for the printers and figures. `js/official.js`
and `sw-assets.js` list them (rebuild with `python3 tools/make-official-map.py`). If a photo is missing,
the game falls back to the drawn picture.

## Age of Resin
A second game in `age-of-resin/` (open `age-of-resin/index.html`, or Empire > More in Resinaprint). Five ages, four units each, turrets, specials and an enemy AI. Saves only win counts in localStorage.

## Realm Heroes
A hero-collector gacha game in `realm-heroes/` (open `realm-heroes/index.html`, or Empire > More in Resinaprint).
Heroes are hand-made pixel sprites in `realm-heroes/img/` (cleaned up from AI pixel art with
`tools/pixel_cutout.py`, which rebuilds the pixel grid and removes the background), animated as one piece in battle.
`art.js` also has a code-drawn pixel rig used for any hero without a sprite. Battles render into a low-resolution
buffer so scenery, sprites and effects share one pixel grid. Summon with gems (40-pull
Legendary pity), build a 5-hero formation, and clear a 10-stage-per-chapter campaign in auto-battles; idle loot
builds up for 12 hours. `sim.js` computes each battle up front as an event list (no DOM, runs in Node);
`battle.js` plays it back with movement, projectiles, ultimates and damage numbers. Saves to localStorage
(`realm-heroes-v1`), with export/import in Settings.

## 3.5 The Workshop Update
Studio scene (js/workshop.js), story chapters, regulars, events and figure shelf (js/story.js), tech tree (js/tree.js), painting mini-game (js/minigame.js), sounds and confetti (js/fx.js), styles in css/game.css.

## 3.7 Shop and machines
Shop hub (js/shop.js), machine illustrations (js/machart.js) and the machine catalogue, fleet and tuning UI (js/machui.js).

## Riftborn Updates
A private phone app (PWA) in `riftshop/` (built) with its TypeScript/React source in `riftborn-src/`, for posting
game updates about Riftborn (a Roblox game) to Discord: updates, patch notes, sneak peeks, announcements, events,
new monsters and maintenance notices, with photos. It posts through each channel's Discord webhook link, which stays
on the device (no bot token, no server). The address `/riftshop/` is kept so the existing home-screen icon opens it;
the earlier Rift Trader card game is in git history (last commit: "Economy revamp: harder late game and market cycles").
`atomcore/` only redirects old ATOMCORE installs here.

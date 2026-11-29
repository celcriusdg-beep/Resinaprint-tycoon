# Handoff: Rift Trader (was Rift Shop)

A private, phone-first trading-card **trading** game (since 28 Nov 2026; before that a card-shop tycoon) (the user plays it alone on an iPhone 17 Pro, as a PWA).
Since 29 Nov 2026 it covers **three games in one shared world**: Riftbound, One Piece and Magic: The Gathering (same money and reputation; shop, binder, stash, traders, fairs mix games, with game tabs).
It replaced ATOMCORE (the nuclear tycoon), which was removed on 27 Nov 2026 and is still in git history
(last commit containing it: the parent of the commit "Replace ATOMCORE with Rift Shop").

- Repo: `celcriusdg-beep/Resinaprint-tycoon`, working branch **`claude/atomcore-nuclear-tycoon-py4rcf`** (push only there). GitHub Pages serves the branch.
- Built game: `riftshop/` (served at `/riftshop/`). `npm run build` in `riftshop-src/` writes it. Always rebuild before committing.
- `atomcore/` is only a redirect (index.html + a self-unregistering sw.js that clears ATOMCORE's caches) so the old home-screen icon opens Rift Shop.
- Other games in the repo (Resinaprint at the root, `age-of-resin/`, `realm-heroes/`) are untouched.

## Stack
Vite 5 + React 18 + TypeScript + Zustand, vite-plugin-pwa (Workbox; Riot CDN images cached CacheFirst as `card-art`). No 3D.
Tests: `npx vitest run` (pull rates, grading, marketplace/orders, selling and offers, trade acceptance, meetups, raffles, vaults, battles). Browser check: `npx vite preview --port 4174`, then
`PLAYWRIGHT_PATH=$(npm root -g)/playwright node tools/smoke.mjs http://localhost:4174/ <outDir>` (iPhone 13 profile).
The cloud sandbox cannot reach Riot's CDN, so screenshots show the drawn card faces; on the phone the official art loads.

## Data (`src/data/cards.json`, built by `tools/build-data.py`)
- Cards: Riot's official card gallery via `github.com/Dystorted888/riftbound-card-data` (snapshot 26 Oct 2026): 1,369 printings
  in the five booster sets OGN Origins, SFD Spiritforged, UNL Unleashed, RAD Radiance, VEN Vendetta (Proving Grounds starter set excluded).
  `kind`: std / alt (alternate art) / over (overnumbered) / sig (signed overnumbered). `img` = Riot CDN URL (never copied into the repo).
- Prices: TCGplayer market USD via `github.com/rleutz/riftbound-prices` (27 Nov 2026), keyed by printed code (`OGN-299*` → `OGN-299-SIG`). 5 missing → set/rarity median (`est`).
- Sealed: Origins and Unleashed pack/box/case from `github.com/ehreese/riftdex-data` (TCGplayer product ids 635366/635368/635369, 678149/678150/678152);
  all five sets' pack/box/case market prices come from riftdex-data by TCGplayer product id (see `TCG` in the build script). Release order: OGN, SFD, UNL, VEN, RAD.
- Refresh: clone the four repos into `../.data/` and run `npm run data` in `riftshop-src/`.

## One Piece + Magic data (`src/data/op.json`, `src/data/mtg.json`, built by `tools/build-tcg.py`)
- Source: TCGCSV (daily dumps of TCGplayer catalog + market prices; categories 68 = One Piece, 1 = Magic). Needs network access to tcgcsv.com (allowed in this environment). Run `python3 tools/build-tcg.py` in `riftshop-src/`.
- One Piece: every OPxx / EBxx booster set released so far that has a booster-box price (19 sets, ~2,900 printings). Box = 24 packs, case = 12 boxes, 12-card packs, no foil copies. kind from TCGplayer name tags: Alternate Art/Parallel → alt; Manga/SP/Gold/Treasure/Serial → over.
- Magic: the Play Booster era (MKM … TRK, 19 sets) plus each set's **Collector Booster** as a pseudo-set `XXX-C` (`base: 'XXX'`, `collector: true`, 12 packs/box). kind: borderless/showcase/extended → alt; special foils (Surge, Neon, Galaxy, Serialized…) → over; Signed → sig. Japanese, tokens, art cards and promos skipped. `sane()` fixes outlier case/pack listings.
- Compact rows `[id, name, number, set, rarity, kind, price, foil, tcgProductId, type]` are expanded in `cards.ts` (`GAMES`, `gameOf`, `binderSets`, `sealedSets`, `rarityName`, `kindLabel`, `kindBadge`, `productLabel`, `hasFoil`). Card pictures for OP/MTG = TCGplayer CDN photos.
- Pull rates (`packs.ts`): Riftbound keeps its published structure. One Piece / Play / Collector boosters are approximate slot recipes; since exact print runs of chase cards aren't public, each set gets one factor k (`tune`): a card worth more than a quarter box shows up (quarter box / price)^k as often, with k solved so a box pays back about `BOX_RETURN` (1×) its market price on average. Older OP sets stay below 1× (sealed collector premium). `tests/tcg.test.ts` checks sizes, sets and EV.
- Card prices now drift deterministically (`economy.cardDrift`: hash of save seed `g.marketSeed`, card, day; mean-reverting) so 12k cards don't bloat saves; `g.market.card` is no longer used. `cardsWorth` = per-day value-sorted index for quick random picks (traders, fair visitors).

## Game rules (src/game) — v10 "Rift Trader": a private person buying, selling and trading
The user asked (28 Nov 2026) to delete the store, levels and milestones: you're not a shop, just someone getting serious about Riftbound. Shop-game saves (version < 10) start fresh; the old save is put in Backups ("Card shop save (old version)") by `store.ts`. Money stays in $ (user's choice).
- `sim.ts`: state, inventory helpers (`takeItem`/`giveItem`, `takeSingle`/`giveSingle`, `ownedSingles`), opening, grading (PSA/BGS, no gates), time (`advance` ticks selling, orders, grading, feedback, trades, raffles; `endOfDay` = history, market drift, followers, trade board refresh every 2 days, incoming trade offers, events), `netWorth`. Start: $800, 6 Vendetta packs, 25 followers.
- `market.ts` — the **RiftMarket website**: fixed fictional `SELLERS` (stores, resellers, private sellers, B2B wholesalers) with rating, shipping, delivery days, loss risk and refund odds. What each seller lists and at what price is a deterministic hash of (day, seller, product) (`roll`), minus what you bought today (`g.bought`). Stores sell around MSRP and sell out when a set trades >15% over MSRP; resellers 0.92–1.22× market; private 0.72–1.0× (risky); B2B = `wholesale` (max 62% MSRP, 70% market) with minimum orders, Pro seller only. Slab sellers list PSA 9/10, BGS 9.5/10 and rare Black Labels. Cart → `checkout` = one order and one shipping fee per seller; orders arrive after the seller's `hours` (1–3 h fastest store, up to ~20 h for the slowest private seller; user asked for fast delivery), +6–12 h on postal-delay days; lost packages open a case decided within a day that refunds with the seller's `refund` chance.
- `selling.ts` — your online listings (limit by tier). People look at a listing per hour (`buyerRate`: price vs market, popularity, tier, followers, events); each one has a hidden max (`BUYER_MAX` 0.95–1.5× value; base 0.25 lookers/hour — at market a card sells in a few hours, +20% ~1 day, +30% ~2 days, +50% mostly offers; the user wanted only ~+40% and up to be slow): buys at your price or sends an offer (you accept, decline or counter; they accept within budget, meet halfway once, or walk). 5% fee (0 on fee-free days) + you pay shipping (`shipCost`). Feedback arrives 1.5–3.5 days after a sale (~70% leave it, 2.5% negative). Store buylist: instant 50%.
- `reputation.ts` — tiers New / Trusted (25+) / Pro (100+, 97%) / Top (400+, 98%): more listings, more buyers, slightly better trade odds, pre-order limits, B2B access from Pro. Followers grow daily, from sales, trades, giveaways, battles; they boost visibility and raffle ticket sales.
- `trading.ts` — trade board (7 traders: casual / fair / collector / shark, each with their own `wantMult` and `threshold`), `checkTrade`: they value cards on their want list (or `wantsTag` champion) at `wantMult`× market, other cards a bit less (casual 1.0, fair 0.97, collector 0.9, shark 0.85), their own a bit more; chance ramps from threshold−0.14 to +0.14 (thresholds casual 0.82, fair 0.87, collector 0.9, shark 1.02 — the user found exact-value-only trades too harsh). Declines cost patience; near misses come back with a cash counter. Incoming trade offers (0–2/day) range from shark rip-offs to generous collectors.
- `meetups.ts` — trade nights (Thu, Sat, free) and a card fair every other Sunday ($40 table): a queue of visitors who buy from you, sell to you or want to swap; haggle with counters (hidden limits, one meet-in-the-middle, then they walk). Cash, no fees.
- `events.ts` — market news (viral pulls, spoilers, reprints, tournament results → champion spike, postal delays, fee-free day, scam wave, buyer boom, slump, pop-up fair) and restock launches every 12 days with pre-orders at Riftside Games (just under MSRP, limit by tier) and launch-day hype.
- `vaults.ts` — Rift Vaults: 8 hit boxes (Bulk $10, Starter $50, Alt Art $100, Sealed $150, Collector $250, Slab $500, Grail $1,000, Signature $2,500) with a public prize list per day (`vaultTable`, seeded by day+vault, cached per day): 5 bands (chase ≥6×, high 2–6×, mid 0.9–2×, low 0.4–0.9×, floor 0.1–0.4× of the price); chase = the two most valuable items in the vault's theme + random ≥6× items; odds solved (bisection) so payback = `VAULT_RTP` 0.88 at today's prices. Prizes are real items at real market value (the user wanted a $1,000 vault Black Label Ahri Signature to be worth its ~$45k).
- `extras.ts` — pack battles (streamed: followers), raffles/giveaways for followers (ticket buyers ∝ followers).
- UI tabs: Home (net worth, reputation, news, to-do, giveaways, battles, activity), Shop (website: sealed, singles & slabs search, vaults, orders, cart), Stash (sealed: open / sell), Binder (cards + slabs & grading, card sheet: sell online, grade, store buylist), Sell (meetups, buyer offers, listings), Trade (inbox, board, trade builder with value bar).
- `Pct` chips are coloured by what's good for you: `mode="buy"` (under market green), `"sell"` (market…+30% green, +30–45% yellow, more red, under market yellow), `"more"` (money to you: above market green).
- Price nudges (`PriceSteps` in `ui/common.tsx`): −20/−5/−1/+1/+5/+20% change the *current* price (they stack); "Market" resets. Used when listing, editing a listing, countering buyer offers and haggling at meetups.
- Save safety, backups and debug hooks as before (`store.ts`, `?debug` → `window.__store`, `window.__advance(hours)`).

## Ideas not done yet
More sets as Riot releases them (rerun the data script), tournaments/events in the shop, trade-in nights, a price-history graph (riftdex-data has daily history), achievements.

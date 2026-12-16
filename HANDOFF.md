# Handoff: Riftborn Updates (Discord poster)

A private, phone-first PWA for posting **game updates about Riftborn** (the user's Roblox game, Monster Hunter
World–style) to their Discord server. Since 16 Dec 2026 it replaces the Rift Trader card game at the same address
(user asked: "change this whole app … connect it to my discord bot … sends the msg and photo … to the right channel").
The user plays/uses it on an iPhone 17 Pro.

- Repo: `celcriusdg-beep/Resinaprint-tycoon`, branch **`claude/atomcore-nuclear-tycoon-py4rcf`** (push only there). GitHub Pages serves the branch.
- Built app: `riftshop/` (served at `/riftshop/`, the address the existing home-screen icon uses). `npm run build` in `riftborn-src/` writes it. Always rebuild before committing.
- History: ATOMCORE (nuclear tycoon) → Rift Shop / Rift Trader (Riftbound card game, last commit "Economy revamp: harder late game and market cycles", source was `riftshop-src/`) → this app. All in git history.
- `atomcore/` is only a redirect to `../riftshop/`. Other games in the repo (Resinaprint at the root, `age-of-resin/`, `realm-heroes/`) are untouched.

## How it reaches Discord
User's choice: **channel webhooks** (not a bot token — a token in a public PWA could be stolen). Each channel's webhook link
(Channel settings → Integrations → Webhooks → Copy URL) is pasted in Setup and stored in localStorage only. Posts can use
the bot's name and avatar (`username` / `avatar_url` overrides). A "setup code" (`RIFTBORN-` + base64url JSON of the
settings) moves everything to another device — it contains the webhook links, so it's private.
If the user later wants posts to go *through* their own bot (e.g. the bot reacts or logs), the bot needs an HTTP endpoint;
ask for its code/hosting first.

## Code (`riftborn-src/src`)
- `discord.ts`: `parseWebhook` (any discord/discordapp/ptb/canary domain, any API version), `LIMITS`, `checkMessage`
  (Discord's limits: 2000 content, 256 title, 4096 description, 6000 total embed text, 10 files, ~10 MB upload),
  `formData` (multipart `payload_json` + `files[n]`), `send` (`?wait=true`, optional `thread_id`, one retry on 429,
  plain-language errors), `webhookInfo` (GET: name, guild, channel), `deleteMessage`, `messageLink`, `timeTag` (`<t:unix:F/R>`).
- `posts.ts`: post types (Update, Patch notes, Sneak peek, Announcement, Event, New monster, Maintenance) with fields;
  `buildPost` → embed card (colour per type, title, description, fields, main photo, footer, timestamp, optional
  "▶️ Play on Roblox" link) or plain text; photos as attachments, the first in the card, up to 3 more as a gallery
  (only when the game link is set: Discord groups embeds that share a `url`); pings none/@here/@everyone/role with
  matching `allowed_mentions`; forum channels get `thread_name`. Settings, drafts, setup code.
- Posting options (added 16 Dec 2026, user asked for "special letters"): `fancy.ts` = Unicode look-alike fonts (bold, italic,
  script, gothic, outline, typewriter, small caps, wide, bubbles, boxes… `toFont`/`toPlain`) and toolbar helpers (`wrap`,
  `prefixLines`, `insert`). `Editor.tsx` `RichInput`: formatting bar on multi-line boxes (bold, italic, underline, strike,
  spoiler, H1–H3, -# subtext, quote, list, code, link, timestamp) and 𝒜a special letters on every box (they also work in
  titles, where Discord ignores markdown). Draft options: card colour, footer, silent (`flags` 4096), spoiler photos
  (`SPOILER_` file names), corner picture (`thumbnail`). New **Poll** type (`payload.poll`: 2–10 answers ≤ 55 chars,
  1 h–2 weeks, multi-select; no card or photos). `fixDraft` fills new options into old saved drafts. Tests: `tests/options.test.ts`.
- Server (custom) emojis (added 16 Dec 2026): `emoji.ts` (`parseEmoji` reads `<:name:id>`, cdn.discordapp.com/emojis links,
  `name:id` or a bare ID; `emojiCode`, `emojiUrl`, `stripCustom`, `leadingCustom`). Settings `emojis` (library) and `icons`
  (slot → emoji; `ICONS` in posts.ts lists all 22 emojis the app uses, `icon(s, key)`). Discord doesn't render custom
  emojis in embed titles, field names or footers, so `buildPost` puts a title containing one in the message content as
  `## …` above the card and moves a field name's emoji into the value; forum thread names strip them; a leading custom
  emoji in a poll answer becomes `poll_media.emoji.id`. UI: 😀 button on every text box (picker), Setup → Server emojis
  (add, preview with "no such emoji" warning, swap slots). Webhooks need @everyone "Use External Emojis" in the channel if
  emojis show as :name: text. Tests: `tests/emoji.test.ts`. Environment also allows cdn.discordapp.com (emoji pictures).
- Threat stars (17 Dec 2026): monster threat is 0–10 (`threatLevel`, default 5) with icon spots `star`, `starhard`
  (used when the post's "Harder monster" toggle `hard` is on: purple flame stars) and `starempty`; `threatBar(n, hard, s)`.
  Every icon spot has a suggested emoji name `pack` (rb_star, rb_star_hard, rb_monster…; `slotFor`). Setup accepts a whole
  pasted Discord message of emoji codes (`parseAll`) and fills matching spots. Gemini prompts for the full set:
  `riftborn-src/EMOJI_PROMPTS.md` (the user makes the art with Gemini; nothing generated here).
- Weakness picker (17 Dec 2026): monster field `elements` (kind 'elements', CSV like "ice,fire", order = tap order) shown
  as element buttons; icon spots fire/water/thunder/ice/dragon (rb_fire… with aliases); the Weakness field (no heading emoji, like Habitat) lists
  "<emoji> Name" for each, then the optional free-text "weak spots / other" (`weakness`). `ELEMENTS`, `pickedElements`.
- `images.ts`: shrink photos on the phone (≤ 2048 px JPEG, quality down to ~0.6, then 1600 px) to ~900 KB; GIFs and
  small images untouched. `store.ts`: zustand; settings/draft/history in localStorage, draft photos in IndexedDB.
- UI: `Compose.tsx` (Post tab), `Preview.tsx` (Discord-look preview, small markdown renderer), `Sent.tsx` (history,
  open in Discord, delete, post again), `Setup.tsx` (channels + test, default channel per type, game/bot look, role ping,
  setup code), `App.tsx`, `ui.tsx`, `styles.css`. Icons: `tools/make-icons.py`.

## 🛡️ Server tab (17 Dec 2026): manage the Discord server through the user's bot
User made a Discord bot (Developer Portal, Server Members Intent on, invited with Manage Roles / Manage Events / Send
Messages…) and chose the **Cloudflare Worker** route: `riftborn-src/public/worker.js` (published at `/riftshop/worker.js`,
the app's "Copy Worker code" button copies it). The Worker holds `BOT_TOKEN`; the app sends `x-app-key` = `APP_KEY`
(made in the app, `newAppKey`). The Worker only forwards whitelisted Discord routes (`ALLOWED`: roles CRUD, member
search/get, add/remove member role, channels list, post message, scheduled events list/create/delete, @me, @me/guilds)
and handles `/interactions` (Ed25519-verified with `PUBLIC_KEY`; role buttons `custom_id` `rb_role:<id>` toggle the role,
ephemeral reply). App: `src/bot.ts` (client + `manageable`, `topPosition`, `rolePickerMessage`, `eventBody`), `src/Server.tsx`
(Connect steps, Roles, Members, Role buttons, Events). Settings `botUrl`, `botKey`, `guildId`, `guildName`.
Tests: `tests/worker.test.ts` (Worker in Node with fake Discord and real Ed25519 signatures), `tests/bot.test.ts`;
smoke runs the tab against a fake Worker. Not yet tried against the real Cloudflare/Discord.

## Look (studio dark, Dec 2026)
- Dark only. Colour tokens sit at the top of `src/styles.css` (`--bg`, `--surface*`, `--line*`, `--text*`, `--accent` violet `#8b5cf6`, `--good/--bad/--warn`). Change the theme there.
- Interface icons come from `lucide-react` (pinned to 1.80.0). Post-type icons are in `src/icons.ts` (`TYPE_ICON`). Emojis are only used inside the posts themselves, never in the app's own interface.
- Shared bits live in `src/ui.tsx`: `Button` (`icon` prop), `Card` (`icon` prop), `Modal` (sheet with a grabber), `Seg` (segmented control), `Toggle` (iOS switch).
- The header shows a status pill (channel count); each tab has a large page title. The `.dc*` rules in styles.css are the Discord look-alike preview and must stay Discord-coloured.

## Tests
`npx vitest run` (`tests/discord.test.ts`: webhook parsing, every post type, pings, gallery, forum, plain, limits, setup
code, multipart, 429 retry, errors, delete). Browser: `npx vite preview --port 4174`, then
`PLAYWRIGHT_PATH=$(npm root -g)/playwright node tools/smoke.mjs http://localhost:4174/ <outDir>` — runs the whole app
against a fake Discord (Playwright route), optional `BIG_PHOTO=<path>` to check shrinking. The sandbox can't reach
discord.com, so nothing was posted to a real server.

## Ideas not done yet
Scheduling posts (needs a server or the bot), editing a sent post (webhook PATCH), multiple games/profiles, templates
saved by the user, posting to several channels at once.

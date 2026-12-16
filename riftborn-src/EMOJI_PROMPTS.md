# Riftborn emoji prompts for Gemini

Make them one at a time **in the same Gemini chat**, so they all keep the same style.
Send **Prompt 1** first, then the others one by one. If one comes out too detailed, reply:
*"Simpler, thicker outline, bigger shapes — it has to read at 32 pixels."*

The name in **bold** is what to call the emoji when you upload it to Discord. Use exactly these names and the
app puts each one in the right spot by itself (Setup → Server emojis → "Made a whole set?").

---

## 1. Start here (sets the style, makes the yellow threat star) — `rb_star`

```
I'm making a matching set of custom Discord emojis for my Roblox game "Riftborn", a dark-fantasy monster hunting game (like Monster Hunter) where monsters come through glowing purple rifts. Every emoji in this chat must use the same style:
- glossy mobile-game icon style, bold simple shapes, thick dark outline, soft cel shading, a little inner glow
- colour palette: rift violet (#8B5CF6), electric cyan (#22D3EE), warm gold (#FBBF24), plus whatever the object needs
- ONE object, centred, filling about 85% of a square 1:1 image
- no text, no letters, no numbers, no border, no frame, no ground shadow
- plain solid pure white background (I will cut it out)
- it must still be clear when shrunk to 32×32 pixels
First emoji: a single chunky five-pointed star in bright warm yellow-gold, slightly rounded points, glossy highlight on the top left, soft golden glow. It's the "threat level" rating star.
```

## Threat stars

**`rb_star_hard`** — purple flame star (for harder monsters)
```
Same style. The exact same star shape and size as the yellow star, but made of purple and magenta flames, with licks of violet fire around the edges, a hot white-pink core and a few cyan sparks. It must line up perfectly next to the yellow star.
```

**`rb_star_empty`** — empty star (the unfilled slots)
```
Same style. The exact same star shape and size as the yellow star, but empty: a dark grey-purple hollow star, just a thick outline with a slightly darker inside, no glow. It's the unfilled slot in a 10-star rating.
```

**`rb_threat`** — threat / danger
```
Same style. A horned monster skull seen from the front, bone white with cracks, two short curved horns, deep eye sockets glowing red, a few jagged teeth.
```

## Post types

**`rb_monster`** — new monster
```
Same style. A fierce dragon-like monster head seen from the front, dark crimson scales, two big curved ivory horns, glowing cyan eyes, open jaw with sharp fangs, a faint purple rift glow behind it.
```

**`rb_update`** — update
```
Same style. A chunky rocket launching diagonally up to the right, violet body with a cyan window, flame trail in purple and gold.
```

**`rb_patch`** — patch notes
```
Same style. A blacksmith hammer and a wrench crossed in an X, steel heads with gold details, wooden handle on the hammer.
```

**`rb_peek`** — sneak peek
```
Same style. A single wide-open eye peeking, white eyeball, glowing violet iris with a vertical monster slit pupil, a cyan sparkle reflection.
```

**`rb_announce`** — announcement
```
Same style. A curved hunting war horn made of bone with gold bands, with three bold sound-wave arcs coming out of the wide end.
```

**`rb_event`** — event
```
Same style. A party popper bursting, gold cone with purple stripes, confetti and streamers in violet, cyan and gold.
```

**`rb_poll`** — poll
```
Same style. A simple bar chart with three rounded bars of rising height: violet, cyan and gold, on a short dark base line.
```

**`rb_maintenance`** — maintenance
```
Same style. A thick metal gear with a wrench lying diagonally across it, steel grey with a violet glow in the gear's centre.
```

## Patch notes sections

**`rb_new`** — ✨ New
```
Same style. A four-pointed sparkle star in gold with a smaller cyan sparkle next to it, glowing.
```

**`rb_changed`** — 🔧 Changed
```
Same style. Two curved arrows chasing each other in a circle (a refresh / swap symbol), electric cyan.
```

**`rb_fixed`** — 🐞 Fixed
```
Same style. A small cute beetle bug, dark red shell, with a big bold green check mark over it.
```

## Monster details

**`rb_habitat`** — habitat
```
Same style. An old map scroll with a little mountain range and a red location pin standing on it.
```

**`rb_weakness`** — weakness
```
Same style. A red-and-white crosshair target with an arrow stuck in the bullseye.
```

**`rb_drops`** — drops
```
Same style. A glowing monster crystal shard, faceted, violet fading to cyan, with a small sparkle.
```

## Events and maintenance

**`rb_starts`** — starts
```
Same style. A round alarm clock with a violet rim, white face and gold hands.
```

**`rb_ends`** — ends
```
Same style. A black-and-white checkered finish flag waving on a short gold pole.
```

**`rb_rewards`** — rewards
```
Same style. An open treasure chest, dark wood with gold trims, overflowing with gold coins and a glowing violet gem.
```

**`rb_down`** — maintenance starts
```
Same style. An hourglass with a gold frame and glowing violet sand running down.
```

**`rb_online`** — back online
```
Same style. A glowing green circle with a bold white check mark inside.
```

**`rb_gift`** — compensation
```
Same style. A wrapped gift box, violet paper with a gold ribbon and bow.
```

**`rb_play`** — play on Roblox
```
Same style. A rounded square button in violet with a bold white "play" triangle in the middle.
```

## Elements (the weakness picker on monster posts uses these)

**`rb_fire`**
```
Same style. A single bold flame, orange with a yellow core.
```

**`rb_water`**
```
Same style. A single water droplet, deep blue with a white shine.
```

**`rb_thunder`**
```
Same style. A bold zig-zag lightning bolt, bright yellow with a white core.
```

**`rb_ice`**
```
Same style. A chunky six-armed ice crystal snowflake, icy cyan and white.
```

**`rb_dragon`**
```
Same style. The dragon element: a dark red dragon eye with a black slit pupil, surrounded by a swirl of dark red energy.
```

## Extra

**`rb_logo`**
```
Same style. A glowing jagged rift tear in space, like a lightning-shaped crack, violet edges and a bright cyan-white core, small sparks around it.
```

---

## From Gemini to Discord (on your iPhone)

1. **Save** the image from Gemini to Photos.
2. **Cut out the white background:** open it in Photos, touch and hold the emoji until it glows, then tap
   **Share → Save Image**. That saves a copy without the background. (Or use any background-remover app.)
3. **Upload:** Discord → your server → Server Settings → **Emoji** → **Upload Emoji**. Pick the picture and give it
   the name from this list (for example `rb_star_hard`). It must be under 256 KB; Discord shrinks it to emoji size.
4. **Into the app:** Riftborn Updates → Setup → Server emojis → "Made a whole set?" → **Copy the line**, paste it in any
   channel and send. Long-press Discord's reply → **Copy Text**, paste it in the app's emoji box and tap **Add**.
   Every emoji goes straight into its spot: the threat stars, the monster head, the patch-note icons…

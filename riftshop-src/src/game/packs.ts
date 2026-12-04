import { CARDS, SETS, type Card, type SetId } from '../data/cards';
import { pick, random } from './rng';
import { foilPrice } from './economy';

// Booster contents per game.
// Riftbound (Riot's published structure, 14 cards): 7 Common, 3 Uncommon, 2 Rare-or-better, 1 Foil, 1 Rune.
//   About one Epic every four packs, two Alternate Arts per box, one Overnumbered every three boxes (1 in 10 signed).
// One Piece (12 cards, approximate): 7 Common, 3 Uncommon, 1 Rare, 1 hit slot — about 5 Super Rares and 2 Leaders
//   per box, a couple of parallels (alternate arts), a Secret Rare most boxes, manga/SP/gold rarely.
// Magic Play Booster (14 cards, approximate): 7 Common (one is the land/common slot), 3 Uncommon, 1 Rare (Mythic 1 in 7),
//   1 wildcard, 1 foil of any rarity, 1 special-frame slot that is sometimes borderless/showcase.
// Magic Collector Booster (15 cards, approximate): foil commons and uncommons, special-frame cards, foil rares and mythics,
//   and one slot that can hold the special foils and (very rarely) signed cards.

export interface Pull {
  cardId: string;
  foil: boolean;
  /** Which slot it came from (for the reveal order). */
  slot: 'common' | 'uncommon' | 'rare' | 'foil' | 'rune';
}

export const ODDS = {
  /** Riftbound: chance that a Rare-or-better slot holds an Epic (2 slots → ~1 Epic per 4 packs). */
  epicPerRareSlot: 0.125,
  /** Riftbound foil slot upgrades. */
  altArt: 2 / 24,
  overnumbered: 1 / 72,
  signedShare: 0.1,
  /** Alternate-art rune in the rune slot (sets that have them). */
  altRune: 1 / 24,
  /** Rarity of a plain foil in the foil slot. */
  foilRarity: { Common: 0.55, Uncommon: 0.28, Rare: 0.12, Epic: 0.05 },
};

interface Pools {
  common: Card[];
  uncommon: Card[];
  rare: Card[];
  epic: Card[];
  alt: Card[];
  over: Card[];
  sig: Card[];
  rune: Card[];
  altRune: Card[];
  /** One Piece only. */
  leader: Card[];
  sec: Card[];
  /** Magic Collector Boosters: low- and high-rarity special frames. */
  altLow: Card[];
  altHigh: Card[];
}

const poolCache = new Map<SetId, Pools>();

export function pools(set: SetId): Pools {
  let p = poolCache.get(set);
  if (p) return p;
  const base = SETS[set]?.base ?? set;
  const s = CARDS.filter((c) => c.set === base);
  const std = s.filter((c) => c.kind === 'std');
  const notRune = (c: Card) => c.type !== 'Rune';
  p = {
    common: std.filter((c) => c.rarity === 'Common' && notRune(c)),
    uncommon: std.filter((c) => c.rarity === 'Uncommon' && notRune(c)),
    rare: std.filter((c) => c.rarity === 'Rare' && c.r !== 'L' && notRune(c)),
    epic: std.filter((c) => c.rarity === 'Epic' && notRune(c)),
    alt: s.filter((c) => c.kind === 'alt' && notRune(c)),
    over: s.filter((c) => c.kind === 'over'),
    sig: s.filter((c) => c.kind === 'sig'),
    rune: std.filter((c) => c.type === 'Rune'),
    altRune: s.filter((c) => c.kind === 'alt' && c.type === 'Rune'),
    leader: std.filter((c) => c.r === 'L'),
    sec: std.filter((c) => c.r === 'SEC' || c.r === 'TR'),
    altLow: [],
    altHigh: [],
  };
  p.altLow = p.alt.filter((c) => c.rarity === 'Common' || c.rarity === 'Uncommon');
  p.altHigh = p.alt.filter((c) => c.rarity !== 'Common' && c.rarity !== 'Uncommon');
  // Fall back sensibly if a set lacks a pool.
  if (!p.common.length) p.common = std.length ? std : s;
  if (!p.uncommon.length) p.uncommon = p.common;
  if (!p.rare.length) p.rare = p.uncommon;
  if (!p.rune.length) p.rune = p.common;
  if (!p.epic.length) p.epic = p.rare;
  if (!p.leader.length) p.leader = p.rare;
  if (!p.sec.length) p.sec = p.epic;
  poolCache.set(set, p);
  return p;
}

function from(list: Card[], fallback: Card[]): Card {
  return pick(list.length ? list : fallback);
}

/** Cards in one pack of this set. */
export function packSize(set: SetId): number {
  const s = SETS[set];
  return s.game === 'op' ? 12 : s.collector ? 15 : 14;
}

export function openPack(set: SetId): Pull[] {
  const game = SETS[set].game;
  const out = game === 'rb' ? riftbound(set) : fromRecipe(set);
  if (out.length !== packSize(set)) throw new Error('bad pack');
  return out;
}

function riftbound(set: SetId): Pull[] {
  const p = pools(set);
  const out: Pull[] = [];
  for (let i = 0; i < 7; i++) out.push({ cardId: pick(p.common).id, foil: false, slot: 'common' });
  for (let i = 0; i < 3; i++) out.push({ cardId: pick(p.uncommon).id, foil: false, slot: 'uncommon' });
  for (let i = 0; i < 2; i++) {
    const epic = random() < ODDS.epicPerRareSlot;
    out.push({ cardId: (epic ? from(p.epic, p.rare) : pick(p.rare)).id, foil: false, slot: 'rare' });
  }
  // Foil slot
  const r = random();
  if (r < ODDS.overnumbered && p.over.length) {
    const signed = random() < ODDS.signedShare && p.sig.length;
    out.push({ cardId: (signed ? pick(p.sig) : pick(p.over)).id, foil: true, slot: 'foil' });
  } else if (r < ODDS.overnumbered + ODDS.altArt && p.alt.length) {
    out.push({ cardId: pick(p.alt).id, foil: true, slot: 'foil' });
  } else {
    const f = ODDS.foilRarity;
    const q = random();
    const list = q < f.Common ? p.common : q < f.Common + f.Uncommon ? p.uncommon : q < f.Common + f.Uncommon + f.Rare ? p.rare : p.epic;
    out.push({ cardId: pick(list).id, foil: true, slot: 'foil' });
  }
  // Rune slot
  const altRune = p.altRune.length && random() < ODDS.altRune;
  out.push({ cardId: (altRune ? pick(p.altRune) : pick(p.rune)).id, foil: !!altRune, slot: 'rune' });
  return out;
}

// ── One Piece and Magic: packs described as slots, so their value can be calibrated ──

type PoolName = keyof Pools;
/** [weight, pool, foil (or 'half' = 50/50)] */
type Option = [number, PoolName, boolean | 'half'];
interface Slot { n: number; slot: Pull['slot']; opts: Option[] }

const FALLBACK: Partial<Record<PoolName, PoolName>> = {
  sig: 'over', over: 'alt', altHigh: 'alt', altLow: 'alt', alt: 'rare', sec: 'epic', leader: 'rare', epic: 'rare', rare: 'uncommon', uncommon: 'common',
};

// One Piece (12 cards, approximate): 7 C, 3 UC, 1 R, 1 hit slot — about 5 Super Rares and 2 Leaders a box,
// a couple of parallels, a Secret Rare most boxes, manga / SP / gold rarely. No separate foil copies.
const ONE_PIECE: Slot[] = [
  { n: 7, slot: 'common', opts: [[1, 'common', false]] },
  { n: 3, slot: 'uncommon', opts: [[1, 'uncommon', false]] },
  { n: 1, slot: 'rare', opts: [[1, 'rare', false]] },
  { n: 1, slot: 'foil', opts: [[52, 'rare', false], [21, 'epic', false], [8.3, 'leader', false], [11, 'alt', false], [3.5, 'sec', false], [1.2, 'over', false]] },
];

// Magic Play Booster (14 cards, approximate): 7 C, 3 U, a rare (mythic 1 in 7), a wildcard, a foil of any rarity
// and a slot that is sometimes a borderless / showcase card.
const PLAY_BOOSTER: Slot[] = [
  { n: 7, slot: 'common', opts: [[1, 'common', false]] },
  { n: 3, slot: 'uncommon', opts: [[1, 'uncommon', false]] },
  { n: 1, slot: 'rare', opts: [[6, 'rare', false], [1, 'epic', false]] },
  { n: 1, slot: 'rare', opts: [[35, 'common', false], [35, 'uncommon', false], [18, 'rare', false], [3, 'epic', false], [8.8, 'alt', false], [0.2, 'over', false]] },
  { n: 1, slot: 'foil', opts: [[55, 'common', true], [28, 'uncommon', true], [11, 'rare', true], [2.5, 'epic', true], [3.5, 'alt', true]] },
  { n: 1, slot: 'rune', opts: [[88, 'common', false], [12, 'alt', false]] },
];

// Magic Collector Booster (15 cards, approximate): foil commons and uncommons, special frames, a foil rare or mythic,
// and a last slot that can hold the special foils and (very rarely) a signed card.
const COLLECTOR: Slot[] = [
  { n: 5, slot: 'common', opts: [[1, 'common', true]] },
  { n: 3, slot: 'uncommon', opts: [[1, 'uncommon', true]] },
  { n: 2, slot: 'uncommon', opts: [[1, 'altLow', 'half']] },
  { n: 1, slot: 'rare', opts: [[6, 'rare', true], [1, 'epic', true]] },
  { n: 2, slot: 'rare', opts: [[1, 'altHigh', false]] },
  { n: 1, slot: 'foil', opts: [[1, 'altHigh', true]] },
  { n: 1, slot: 'foil', opts: [[0.3, 'sig', true], [13.7, 'over', true], [86, 'altHigh', true]] },
];

function recipe(set: SetId): Slot[] {
  return SETS[set].game === 'op' ? ONE_PIECE : SETS[set].collector ? COLLECTOR : PLAY_BOOSTER;
}

function resolve(p: Pools, name: PoolName): Card[] {
  let n: PoolName | undefined = name;
  while (n && !p[n].length) n = FALLBACK[n];
  return n ? p[n] : p.common;
}

/**
 * Opening a box bought at market should lose a little on average (big swings either way), like in real life:
 * a box pays back about this share of its market price. One Piece / Magic pull rates are tuned to it; where the
 * cards alone are worth more (lots of pricey bulk), the sealed price is raised instead (see sealedFloor).
 */
export const BOX_RETURN = 0.88;

interface Entry { c: Card; foil: boolean; base: number; v: number }

/**
 * What a pulled card is really worth to you: cheap cards can't be sold online (shipping eats them), so they go to a
 * store buylist at half value. Pull rates and sealed prices are balanced on this, not on bulk's sticker price.
 */
export function realizable(v: number): number {
  return v >= 3 ? v : v * 0.5;
}
interface Tuned { k: number; ref: number; slots: { n: number; slot: Pull['slot']; entries: Entry[]; cum: number[] }[] }
const tuned = new Map<SetId, Tuned>();

/** Chance multiplier for a card worth more than `ref`: (ref / price)^k. Cheaper cards are untouched. */
const damp = (e: Entry, ref: number, k: number) => (k && e.c.price > ref ? Math.pow(ref / e.c.price, k) : 1);

function slotMean(entries: Entry[], ref: number, k: number): number {
  let w = 0, v = 0;
  for (const e of entries) { const x = e.base * damp(e, ref, k); w += x; v += x * e.v; }
  return w ? v / w : 0;
}

/**
 * Card prices come from the real market, but exact print runs aren't public. So each set gets one factor k:
 * a card worth more than a quarter of a box turns up (quarter box / price)^k as often as a plain pull would,
 * with k chosen so that a box pays back about BOX_RETURN × its market price on average. Big hits stay possible, just rare.
 */
export function tune(set: SetId): Tuned {
  let t = tuned.get(set);
  if (t) return t;
  const s = SETS[set];
  const p = pools(set);
  const ref = s.box / 4;
  const slots = recipe(set).map((sl) => {
    const W = sl.opts.reduce((a, o) => a + o[0], 0);
    const entries: Entry[] = [];
    for (const [w, name, foil] of sl.opts) {
      const list = resolve(p, name);
      for (const c of list) {
        const share = w / W / list.length;
        if (foil === 'half') {
          entries.push({ c, foil: true, base: share / 2, v: realizable(foilPrice(c)) }, { c, foil: false, base: share / 2, v: realizable(c.price) });
        } else entries.push({ c, foil, base: share, v: realizable(foil ? foilPrice(c) : c.price) });
      }
    }
    return { n: sl.n, slot: sl.slot, entries, cum: [] as number[] };
  });
  const mean = (k: number) => slots.reduce((a, sl) => a + sl.n * slotMean(sl.entries, ref, k), 0);
  const target = (BOX_RETURN * s.box) / s.perBox;
  let k = 0;
  if (mean(0) > target) {
    let lo = 0, hi = 12;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (mean(m) > target) lo = m; else hi = m; }
    k = hi;
  }
  for (const sl of slots) {
    let sum = 0;
    sl.cum = sl.entries.map((e) => (sum += e.base * damp(e, ref, k)));
  }
  t = { k, ref, slots };
  tuned.set(set, t);
  return t;
}

/** Average pack value at real prices (cheap cards at buylist value, see realizable). */
export function expectedPackValue(set: SetId): number {
  const t = tune(set);
  return t.slots.reduce((a, sl) => a + sl.n * slotMean(sl.entries, t.ref, t.k), 0);
}

function fromRecipe(set: SetId): Pull[] {
  const out: Pull[] = [];
  for (const sl of tune(set).slots) {
    const c = sl.cum;
    for (let i = 0; i < sl.n; i++) {
      const r = random() * c[c.length - 1];
      let lo = 0, hi = c.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] < r) lo = m + 1; else hi = m; }
      const e = sl.entries[lo];
      out.push({ cardId: e.c.id, foil: e.foil, slot: sl.slot });
    }
  }
  return out;
}

// ── What a box is worth opened, for every game ──

const uniformMean = (list: Card[], foil: boolean) => (list.length ? list.reduce((t, c) => t + realizable(foil ? foilPrice(c) : c.price), 0) / list.length : 0);

/** Riftbound: average pack value from the published odds (no simulation). */
function riftboundPackMean(set: SetId): number {
  const p = pools(set);
  const f = ODDS.foilRarity;
  let ev = 7 * uniformMean(p.common, false) + 3 * uniformMean(p.uncommon, false);
  ev += 2 * ((1 - ODDS.epicPerRareSlot) * uniformMean(p.rare, false) + ODDS.epicPerRareSlot * uniformMean(p.epic.length ? p.epic : p.rare, false));
  const over = p.over.length ? ODDS.overnumbered : 0;
  const alt = p.alt.length ? ODDS.altArt : 0;
  const overMean = p.sig.length ? (1 - ODDS.signedShare) * uniformMean(p.over, true) + ODDS.signedShare * uniformMean(p.sig, true) : uniformMean(p.over, true);
  const plain = f.Common * uniformMean(p.common, true) + f.Uncommon * uniformMean(p.uncommon, true) + f.Rare * uniformMean(p.rare, true) + f.Epic * uniformMean(p.epic, true);
  ev += over * overMean + alt * uniformMean(p.alt, true) + (1 - over - alt) * plain;
  const altRune = p.altRune.length ? ODDS.altRune : 0;
  ev += altRune * uniformMean(p.altRune, true) + (1 - altRune) * uniformMean(p.rune, false);
  return ev;
}

/** Average value of one pack's cards at real prices (cheap cards at buylist value). */
export function packMean(set: SetId): number {
  return SETS[set].game === 'rb' ? riftboundPackMean(set) : expectedPackValue(set);
}

const floors = new Map<SetId, number>();
/**
 * Sealed price multiplier so that opening at market never beats keeping it sealed: if a box's cards are worth more than
 * its real price, collectors would buy them all up, so the box trades at its opened value / BOX_RETURN.
 */
export function sealedFloor(set: SetId): number {
  let f = floors.get(set);
  if (f === undefined) {
    const s = SETS[set];
    f = Math.max(1, (packMean(set) * s.perBox) / BOX_RETURN / s.box);
    floors.set(set, Math.round(f * 1000) / 1000);
    f = floors.get(set)!;
  }
  return f;
}

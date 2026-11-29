import raw from './cards.json';
import opRaw from './op.json';
import mtgRaw from './mtg.json';
import scryfall from './scryfall.json';

// Three games: Riftbound (Riot's card gallery + TCGplayer prices), One Piece and Magic: The Gathering
// (TCGplayer catalog and prices via tcgcsv.com, built by tools/build-tcg.py). Card pictures load at runtime.

export type GameId = 'rb' | 'op' | 'mtg';
export type SetId = string;
/** Rarity on a common scale (for colours and sorting); `r` keeps the game's own rarity. */
export type Rarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Showcase';
/** std = normal printing, alt = alternate art / borderless / parallel, over = overnumbered / manga / special foil, sig = signed. */
export type Kind = 'std' | 'alt' | 'over' | 'sig';

export const GAMES: { id: GameId; name: string; icon: string }[] = [
  { id: 'rb', name: 'Riftbound', icon: '⚔️' },
  { id: 'op', name: 'One Piece', icon: '🏴‍☠️' },
  { id: 'mtg', name: 'Magic', icon: '🧙' },
];

export interface Card {
  id: string;
  game: GameId;
  code: string;
  n: number;
  name: string;
  set: SetId;
  rarity: Rarity;
  /** The game's own rarity code (C, UC, SR, SEC, M, …). */
  r: string;
  type: string;
  domains: string[];
  kind: Kind;
  img: string;
  w: number;
  h: number;
  /** TCGplayer market price, USD. */
  price: number;
  /** Price estimated from similar cards (no market price found). */
  est: boolean;
  /** TCGplayer product id (photo + prices), when known. */
  tcg?: number;
  /** TCGplayer market price of the foil finish, when known. */
  foil?: number;
}

export interface SetInfo {
  name: string;
  game: GameId;
  date?: string;
  msrpPack: number;
  msrpBox: number;
  /** Market prices, USD. */
  pack: number;
  box: number;
  case: number;
  /** Packs in a box and boxes in a case. */
  perBox: number;
  perCase: number;
  /** Magic Collector Boosters: the set whose cards they hold. */
  base?: string;
  collector?: boolean;
  /** TCGplayer product ids (official product photos). */
  tcg: { pack: number; box: number; case: number };
}

type Compact = [string, string, string, string, string, Kind, number, number, number, string];
interface GameFile { sets: Record<string, Omit<SetInfo, 'game'>>; cards: Compact[] }

const rb = raw as unknown as { meta: { pricesDate: string; sealedDate: string; galleryDate: string; source: string }; sets: Record<string, Omit<SetInfo, 'game' | 'perBox' | 'perCase'>>; cards: Omit<Card, 'game' | 'r'>[] };

const OP_RARITY: Record<string, Rarity> = { C: 'Common', UC: 'Uncommon', R: 'Rare', L: 'Rare', PR: 'Rare', SR: 'Epic', SEC: 'Showcase', TR: 'Showcase' };
const MTG_RARITY: Record<string, Rarity> = { C: 'Common', U: 'Uncommon', R: 'Rare', M: 'Epic', S: 'Showcase' };

function expand(game: GameId, f: GameFile): { sets: Record<string, SetInfo>; cards: Card[] } {
  const sets: Record<string, SetInfo> = {};
  for (const [id, s] of Object.entries(f.sets)) sets[id] = { ...s, game };
  const cards = f.cards.map(([id, name, num, set, r, kind, price, foil, tcg, type]): Card => ({
    id, game, name, set, r, kind, price, tcg, type,
    code: game === 'mtg' ? `${set} ${num}` : num,
    n: parseInt(num.replace(/^\D+/, '').replace(/^.*-/, ''), 10) || 0,
    rarity: (game === 'op' ? OP_RARITY : MTG_RARITY)[r] ?? 'Common',
    domains: [], img: '', w: 0, h: 0, est: false,
    foil: foil || undefined,
  }));
  return { sets, cards };
}

const op = expand('op', opRaw as unknown as GameFile);
const mtg = expand('mtg', mtgRaw as unknown as GameFile);

export const META = rb.meta;
export const SETS: Record<SetId, SetInfo> = {
  ...Object.fromEntries(Object.entries(rb.sets).map(([id, s]) => [id, { ...s, game: 'rb' as const, perBox: 24, perCase: 6 }])),
  ...op.sets,
  ...mtg.sets,
};
export const SET_IDS = Object.keys(SETS) as SetId[];
export const CARDS: Card[] = [...rb.cards.map((c) => ({ ...c, game: 'rb' as const, r: c.rarity })), ...op.cards, ...mtg.cards];
export const CARD_BY_ID: Record<string, Card> = Object.fromEntries(CARDS.map((c) => [c.id, c]));

export function gameOf(set: SetId): GameId {
  return SETS[set]?.game ?? 'rb';
}

/** Sets of a game that have their own cards (newest first), for the binder. */
export function binderSets(game: GameId): SetId[] {
  return SET_IDS.filter((s) => SETS[s].game === game && !SETS[s].collector).reverse();
}

/** Sealed products of a game (Collector Boosters included), newest first. */
export function sealedSets(game: GameId): SetId[] {
  const list = SET_IDS.filter((s) => SETS[s].game === game);
  return game === 'rb' ? list.reverse() : list.sort((a, b) => (SETS[b].date ?? '').localeCompare(SETS[a].date ?? '') || a.localeCompare(b));
}

export const RARITY_ORDER: Record<Rarity, number> = { Common: 0, Uncommon: 1, Rare: 2, Epic: 3, Showcase: 4 };

const RARITY_NAME: Record<GameId, Record<string, string>> = {
  rb: {},
  op: { C: 'Common', UC: 'Uncommon', R: 'Rare', L: 'Leader', SR: 'Super Rare', SEC: 'Secret Rare', TR: 'Treasure Rare', PR: 'Promo' },
  mtg: { C: 'Common', U: 'Uncommon', R: 'Rare', M: 'Mythic Rare', S: 'Special' },
};

export function rarityName(c: Card): string {
  return RARITY_NAME[c.game][c.r] ?? c.rarity;
}

/** Display label for a printing. */
export function kindLabel(c: Pick<Card, 'kind' | 'game'>): string {
  const k = c.kind;
  if (k === 'std') return '';
  if (c.game === 'op') return k === 'alt' ? 'Alternate Art' : 'Manga / SP / Gold';
  if (c.game === 'mtg') return k === 'alt' ? 'Borderless / Showcase' : k === 'sig' ? 'Signed' : 'Special Foil';
  return k === 'sig' ? 'Signed Overnumbered' : k === 'over' ? 'Overnumbered' : 'Alternate Art';
}

/** Short badge text for binder tiles. */
export function kindBadge(c: Pick<Card, 'kind' | 'game'>): string {
  const k = c.kind;
  if (c.game === 'op') return k === 'alt' ? 'ALT ART' : 'SPECIAL';
  if (c.game === 'mtg') return k === 'alt' ? 'BORDERLESS' : k === 'sig' ? 'SIGNED' : 'SPECIAL FOIL';
  return k === 'sig' ? 'SIGNED' : k === 'over' ? 'OVERNUMBERED' : 'ALT ART';
}

/** Whether a card can come as a separate foil copy (One Piece cards can't). */
export function hasFoil(c: Card): boolean {
  return c.game !== 'op';
}

const setCache = new Map<SetId, Card[]>();
/** Cards of one set in collector order (for the binder). */
export function setCards(set: SetId): Card[] {
  let list = setCache.get(set);
  if (!list) {
    list = CARDS.filter((c) => c.set === set).sort((a, b) => a.n - b.n || a.code.localeCompare(b.code));
    setCache.set(set, list);
  }
  return list;
}

/** Official product photo (TCGplayer), loaded at runtime. */
export function productImage(set: SetId, kind: 'pack' | 'box' | 'case', small = false): string {
  return `https://tcgplayer-cdn.tcgplayer.com/product/${SETS[set].tcg[kind]}_${small ? '200w' : 'in_1000x1000'}.jpg`;
}

const TCG_CDN = 'https://tcgplayer-cdn.tcgplayer.com/product/';

/** Riot's card art lives in a Sanity project; Sanity's public CDN can resize and compress it. */
export function sanityUrl(c: Card, width: number): string | undefined {
  const m = c.img.match(/^https:\/\/cmsassets\.rgpub\.io\/sanity\/images\/([^?]+)/);
  return m ? `https://cdn.sanity.io/images/${m[1]}?w=${width}&fm=webp&q=82` : undefined;
}

export function tcgUrl(c: Card, thumb: boolean): string | undefined {
  return c.tcg ? `${TCG_CDN}${c.tcg}_${thumb ? '200w' : 'in_1000x1000'}.jpg` : undefined;
}

const SCRYFALL = scryfall as Record<string, string>;

/** Scryfall's scan of a Magic card (clean and sharp): normal ≈ 488 px wide, large ≈ 672 px. */
export function scryfallUrl(c: Card, size: 'normal' | 'large'): string | undefined {
  const h = SCRYFALL[c.id];
  if (!h) return undefined;
  const uuid = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  return `https://cards.scryfall.io/${size}/front/${h[0]}/${h[1]}/${uuid}.jpg`;
}

/**
 * Picture sources for a card. `base` is a quick placeholder (TCGplayer's small photo); `chain` is the
 * best picture, each tried only if the one before fails. Riftbound uses Riot's official art, Magic
 * Scryfall's scans, One Piece TCGplayer's full-size photos.
 */
export function cardSources(c: Card, thumb: boolean): { base?: string; chain: string[] } {
  // Magic: Scryfall's scan, then TCGplayer's big photo. One Piece: TCGplayer's big photo (sharp; Bandai stamps "SAMPLE" on all of them).
  if (c.game === 'mtg') return { base: tcgUrl(c, true), chain: [scryfallUrl(c, thumb ? 'normal' : 'large'), tcgUrl(c, false)].filter((x): x is string => !!x) };
  if (c.game === 'op') return { base: tcgUrl(c, true), chain: [tcgUrl(c, false)].filter((x): x is string => !!x) };
  const chain = [sanityUrl(c, thumb ? 300 : 744), thumb ? undefined : c.img].filter((x): x is string => !!x);
  if (thumb && !chain.length) chain.push(c.img);
  return { base: tcgUrl(c, true), chain };
}

const preloaded = new Set<string>();
/** Start downloading card pictures before they are shown (pack openings). */
export function preloadCards(ids: string[]): void {
  for (const id of ids) {
    const c = CARD_BY_ID[id];
    if (!c) continue;
    const { base, chain } = cardSources(c, false);
    for (const src of [base, chain[0]]) {
      if (!src || preloaded.has(src)) continue;
      preloaded.add(src);
      const im = new Image();
      im.decoding = 'async';
      im.src = src;
    }
  }
}

/** "Booster Display (24 packs)" etc. in each game's own words. */
export function productLabel(set: SetId, kind: 'pack' | 'box' | 'case'): string {
  const s = SETS[set];
  if (s.game === 'mtg') {
    // Collector sets are already named "… Collector".
    const b = s.collector ? 'Booster' : 'Play Booster';
    return kind === 'pack' ? `${b} Pack` : kind === 'box' ? `${b} Box (${s.perBox} packs)` : `${b} Case (${s.perCase} boxes)`;
  }
  if (s.game === 'op') return kind === 'pack' ? 'Booster Pack' : kind === 'box' ? `Booster Box (${s.perBox} packs)` : `Booster Box Case (${s.perCase} boxes)`;
  return kind === 'pack' ? 'Booster Pack' : kind === 'box' ? `Booster Display (${s.perBox} packs)` : `Booster Case (${s.perCase} displays)`;
}

export function gameName(game: GameId): string {
  return GAMES.find((x) => x.id === game)!.name;
}

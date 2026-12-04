import { CARD_BY_ID, CARDS, SETS, type Card, type GameId, type SetId } from '../data/cards';
import type { GameState, Item, Product, SealedKind, Single } from './types';
import { slabMult } from './grading';
import { sealedFloor } from './packs';

// Prices, fees and time.

export const DAY_HOURS = 12; // you're active 09:00–21:00
export const SECONDS_PER_HOUR = 20; // a day lasts 4 real minutes
export const OPEN_HOUR = 9;
export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Marketplace fee on online sales: none (the user asked for no fees or taxes). */
export const MARKET_FEE = 0;

/** What you pay to ship something you sold online. */
export function shipCost(item: Item, price: number): number {
  if (item.kind === 'sealed') return item.sealed === 'case' ? 18 : item.sealed === 'box' ? 7.5 : 2.5;
  return item.s.slab || price >= 25 ? 4.5 : 1.2;
}

export function dayName(day: number): string {
  return DAY_NAMES[(day - 1) % 7];
}

/** Price of the foil finish: TCGplayer's foil price when known, otherwise an estimate. */
export function foilPrice(card: Card): number {
  if (card.foil) return card.foil;
  if (card.kind !== 'std' || card.game === 'op') return card.price;
  return card.price * (card.rarity === 'Common' || card.rarity === 'Uncommon' ? 2.5 : 1.6);
}

/**
 * Each card's price drifts day to day around its real market price (a mean-reverting random walk). It is worked
 * out from the save's seed, the card and the day, so nothing per card has to be saved (12,000+ cards).
 */
const drift = { key: '', map: new Map<string, number>() };

function hash32(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909); h ^= h >>> 16;
  return h >>> 0;
}

/** Roughly normal noise (mean 0, sd 1) from a hash. */
function noise(seed: number, id: string, day: number): number {
  const h = hash32(`${seed}|${id}|${day}`);
  return (((h & 1023) + ((h >>> 10) & 1023) + ((h >>> 20) & 1023)) / 1023 - 1.5) * 2;
}

export function cardDrift(g: GameState, card: Card): number {
  const key = `${g.marketSeed ?? 0}|${g.day}`;
  if (drift.key !== key) { drift.key = key; drift.map.clear(); }
  let m = drift.map.get(card.id);
  if (m === undefined) {
    const sd = card.price > 20 ? 0.035 : 0.05;
    let z = 0, w = 1;
    for (let k = 0; k < 24 && g.day - k >= 2; k++) { z += w * sd * noise(g.marketSeed ?? 0, card.id, g.day - k); w *= 0.92; }
    m = Math.max(0.4, Math.min(3, Math.exp(z)));
    drift.map.set(card.id, m);
  }
  return m;
}

/** Price impact of your own recent buying/selling of one product (market depth). */
export function flowMult(g: GameState, key: string): number {
  const f = g.flow?.[key] ?? 0;
  return f ? Math.max(0.55, Math.min(1.5, Math.exp(-f))) : 1;
}

/** Record that you sold (units > 0) or bought (units < 0) some of a product. Sealed units are boxes. */
export function addFlow(g: GameState, key: string, units: number): void {
  // Each copy you dump moves the price about 6% (cards) or 3% per box (sealed); buying moves it up about half that.
  const k = key.startsWith('s:') ? (units > 0 ? 0.03 : 0.015) : (units > 0 ? 0.06 : 0.03);
  g.flow = g.flow ?? {};
  const f = Math.max(-0.4, Math.min(0.6, (g.flow[key] ?? 0) + units * k));
  if (Math.abs(f) < 0.005) delete g.flow[key];
  else g.flow[key] = Math.round(f * 10000) / 10000;
}

/** A game's market mood (1 = normal, 1.3 boom, 0.7 crash). */
export function cycleMult(g: GameState, game: GameId): number {
  return g.cycle?.[game]?.mult ?? 1;
}

export function marketMult(g: GameState, card: Card): number {
  let m = cardDrift(g, card) * cycleMult(g, card.game) * (g.cardHype?.[card.set] ?? 1) * flowMult(g, `c:${card.id}`);
  const sp = g.market.spike;
  if (sp && g.day <= sp.until && card.name.includes(sp.champion)) m *= sp.factor;
  return m;
}

/** Market value of one raw copy, USD. */
export function rawValue(g: GameState, cardId: string, foil: boolean): number {
  const c = CARD_BY_ID[cardId];
  return (foil ? foilPrice(c) : c.price) * marketMult(g, c);
}

export function singleValue(g: GameState, s: Pick<Single, 'cardId' | 'foil' | 'slab'>): number {
  const raw = rawValue(g, s.cardId, s.foil);
  return raw * slabMult(s.slab, raw);
}

/** Market price of sealed product. */
export function sealedValue(g: GameState, set: SetId, kind: SealedKind): number {
  const s = SETS[set];
  return s[kind] * sealedFloor(set) * (g.market.sealed[set] ?? 1) * (g.hype?.[set] ?? 1) * cycleMult(g, s.game) * flowMult(g, `s:${set}`);
}

export function itemValue(g: GameState, it: Item): number {
  return it.kind === 'single' ? singleValue(g, it.s) : sealedValue(g, it.set, it.sealed) * it.qty;
}

export function productValue(g: GameState, p: Product): number {
  if (p.kind === 'sealed') return sealedValue(g, p.set, p.sealed);
  return singleValue(g, { cardId: p.cardId, foil: p.foil, slab: p.grade ? { ...p.grade, cert: 0 } : undefined });
}

export function fmt(n: number): string {
  const a = Math.abs(n);
  const s = a >= 1e6 ? `$${(a / 1e6).toFixed(2)}M` : a >= 10_000 ? `$${(a / 1e3).toFixed(1)}k` : a >= 100 ? `$${a.toFixed(0)}` : `$${a.toFixed(2)}`;
  return n < 0 ? `−${s}` : s;
}

export function clockLabel(hours: number): string {
  const h = OPEN_HOUR + (((hours % DAY_HOURS) + DAY_HOURS) % DAY_HOURS);
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm - (mm % 5)).padStart(2, '0')}`;
}

/** Round a price like a seller would: $x.99 above $10, cents below. */
export function shopPrice(p: number): number {
  if (p >= 10) return Math.max(0.99, Math.ceil(p) - 0.01);
  return Math.max(0.05, Math.round(p * 100) / 100);
}

/** Today's cards sorted by value (their usual printing), per game, for quick "a card worth $X–$Y" picks. */
const byValue = { key: '', lists: new Map<string, { c: Card; v: number }[]>() };

export function cardsWorth(g: GameState, min: number, max: number, game?: GameId): Card[] {
  const key = `${g.marketSeed ?? 0}|${g.day}|${g.market.spike?.champion ?? ''}|${g.market.spike?.until ?? ''}`;
  if (byValue.key !== key) { byValue.key = key; byValue.lists.clear(); }
  const gk = game ?? 'all';
  let list = byValue.lists.get(gk);
  if (!list) {
    list = CARDS.filter((c) => !game || c.game === game).map((c) => ({ c, v: rawValue(g, c.id, c.kind !== 'std') })).sort((a, b) => a.v - b.v);
    byValue.lists.set(gk, list);
  }
  const first = (x: number) => { let lo = 0, hi = list!.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list![m].v < x) lo = m + 1; else hi = m; } return lo; };
  const out = list.slice(first(min), first(max + 1e-9)).map((e) => e.c);
  return out.length ? out : list.map((e) => e.c);
}

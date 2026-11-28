import { CARD_BY_ID, SETS, type Card, type SetId } from '../data/cards';
import type { GameState, Item, Product, SealedKind, Single } from './types';
import { slabMult } from './grading';

// Prices, fees and time.

export const DAY_HOURS = 12; // you're active 09:00–21:00
export const SECONDS_PER_HOUR = 20; // a day lasts 4 real minutes
export const OPEN_HOUR = 9;
export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Marketplace fee on online sales (like Cardmarket's ~5%). */
export const MARKET_FEE = 0.05;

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
  if (card.kind !== 'std') return card.price;
  if (card.foil) return card.foil;
  return card.price * (card.rarity === 'Common' || card.rarity === 'Uncommon' ? 2.5 : 1.6);
}

export function marketMult(g: GameState, card: Card): number {
  let m = g.market.card[card.id] ?? 1;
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
  return SETS[set][kind] * (g.market.sealed[set] ?? 1) * (g.hype?.[set] ?? 1);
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

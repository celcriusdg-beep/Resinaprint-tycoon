import { CARD_BY_ID, CARDS, SET_IDS } from '../data/cards';
import { fmt, itemValue } from './economy';
import { slabTitle } from './grading';
import { mulberry32, random } from './rng';
import type { GameState, Item, SealedKind, Slab } from './types';
import { addCard, addSealed, itemName, log, spend } from './sim';

// Rift Vaults: online mystery boxes with a published prize list. Every prize is a real card, slab or sealed
// product worth its real market value — pull the Black Label and it's worth what a Black Label is worth.

export type VaultId = 'bulk' | 'starter' | 'alt' | 'sealed' | 'collector' | 'slab' | 'grail' | 'signature';
type Theme = 'any' | 'alt' | 'sealed' | 'slab' | 'sig';

export interface VaultDef {
  id: VaultId;
  name: string;
  icon: string;
  price: number;
  theme: Theme;
  blurb: string;
}

export const VAULTS: VaultDef[] = [
  { id: 'bulk', name: 'Bulk Vault', icon: '💫', price: 10, theme: 'any', blurb: 'Cheap thrills: mostly playables, sometimes a big alt art.' },
  { id: 'starter', name: 'Starter Vault', icon: '🎁', price: 50, theme: 'any', blurb: 'Foils, alt arts and the odd slab.' },
  { id: 'alt', name: 'Alt Art Vault', icon: '🎨', price: 100, theme: 'alt', blurb: 'Only alternate arts — raw and graded.' },
  { id: 'sealed', name: 'Sealed Vault', icon: '📦', price: 150, theme: 'sealed', blurb: 'Packs, boxes — or a whole case.' },
  { id: 'collector', name: 'Collector Vault', icon: '💼', price: 250, theme: 'any', blurb: 'Alt arts, overnumbered and PSA 10s.' },
  { id: 'slab', name: 'Slab Vault', icon: '🏅', price: 500, theme: 'slab', blurb: 'Every prize is a PSA or Beckett slab.' },
  { id: 'grail', name: 'Grail Vault', icon: '👑', price: 1_000, theme: 'any', blurb: 'The big one: signed overnumbered Black Labels in the prize pool.' },
  { id: 'signature', name: 'Signature Vault', icon: '✍️', price: 2_500, theme: 'sig', blurb: 'Only overnumbered and signed cards, raw or slabbed.' },
];

/** How much a vault pays back on average (like real hit-box sites: the house keeps a cut). */
export const VAULT_RTP = 0.88;

export type Band = 'chase' | 'high' | 'mid' | 'low' | 'floor';
/** Prize tiers, as multiples of the vault price. */
const BANDS: { band: Band; lo: number; hi: number; n: number }[] = [
  { band: 'chase', lo: 6, hi: Infinity, n: 5 },
  { band: 'high', lo: 2, hi: 6, n: 6 },
  { band: 'mid', lo: 0.9, hi: 2, n: 8 },
  { band: 'low', lo: 0.4, hi: 0.9, n: 8 },
  { band: 'floor', lo: 0.1, hi: 0.4, n: 8 },
];

export const BAND_LABEL: Record<Band, string> = { chase: '👑 Chase', high: '🔥 Big hits', mid: '✨ Wins', low: '🙂 Close', floor: '📄 Floor' };

export interface Prize {
  item: Item;
  value: number;
  band: Band;
  chance: number;
}

export interface VaultTable {
  prizes: Prize[];
  /** Average payout / price. */
  rtp: number;
}

const GRADES: (Omit<Slab, 'cert'>)[] = [
  { company: 'PSA', grade: 9 },
  { company: 'PSA', grade: 10 },
  { company: 'BGS', grade: 9.5, sub: { centering: 9.5, corners: 9.5, edges: 9.5, surface: 9.5 } },
  { company: 'BGS', grade: 10, sub: { centering: 10, corners: 10, edges: 9.5, surface: 10 } },
  { company: 'BGS', grade: 10, black: true, sub: { centering: 10, corners: 10, edges: 10, surface: 10 } },
];

/** Everything a vault with this theme could hold, with today's value. */
function candidates(g: GameState, theme: Theme): { item: Item; value: number }[] {
  const out: { item: Item; value: number }[] = [];
  if (theme === 'sealed') {
    for (const set of SET_IDS) {
      const add = (sealed: SealedKind, qty: number) => { const item: Item = { kind: 'sealed', set, sealed, qty }; out.push({ item, value: itemValue(g, item) }); };
      for (const q of [2, 3, 5, 8, 12]) add('pack', q);
      add('box', 1); add('box', 2); add('box', 3); add('case', 1);
    }
    return out;
  }
  for (const c of CARDS) {
    if (c.price < 0.5) continue;
    if (theme === 'alt' && c.kind !== 'alt') continue;
    if (theme === 'sig' && c.kind !== 'over' && c.kind !== 'sig') continue;
    const foil = c.kind !== 'std';
    if (theme !== 'slab') {
      const item: Item = { kind: 'single', s: { uid: 0, cardId: c.id, foil } };
      out.push({ item, value: itemValue(g, item) });
    }
    if (c.price < 3) continue;
    for (const gr of GRADES) {
      const item: Item = { kind: 'single', s: { uid: 0, cardId: c.id, foil, slab: { ...gr, cert: 0 } } };
      out.push({ item, value: itemValue(g, item) });
    }
  }
  return out;
}

function seed(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const ch of parts.join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

const cache = new Map<string, VaultTable>();

/** Today's prize list and odds. Prizes rotate daily; odds are set so the vault pays back ~88% at today's prices. */
export function vaultTable(g: GameState, v: VaultDef): VaultTable {
  const key = `${g.day}|${v.id}|${g.market.spike?.champion ?? ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const rnd = mulberry32(seed(g.day, v.id, 'vault'));
  const all = candidates(g, v.theme);
  const P = v.price;
  const picked: Record<Band, { item: Item; value: number }[]> = { chase: [], high: [], mid: [], low: [], floor: [] };
  for (const b of BANDS) {
    const pool = all.filter((x) => x.value >= b.lo * P && x.value < b.hi * P);
    if (!pool.length) continue;
    const chosen: { item: Item; value: number }[] = [];
    if (b.band === 'chase') {
      // The two most valuable things in the pool are always the headline prizes.
      pool.sort((a, c) => c.value - a.value);
      chosen.push(...pool.slice(0, 2));
      pool.splice(0, 2);
    }
    while (chosen.length < b.n && pool.length) chosen.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
    picked[b.band] = chosen;
  }
  const avg = (b: Band) => (picked[b].length ? picked[b].reduce((n, x) => n + x.value, 0) / picked[b].length / P : 0);
  const has = (b: Band) => picked[b].length > 0;
  const R = VAULT_RTP;
  const chase = has('chase') ? Math.min(0.02, (0.12 * R) / avg('chase')) : 0;
  /** Odds per tier when wins (mid/high) get `k` × their base share; "close" and "floor" share the rest to hit the target. */
  const shares = (k: number): Record<Band, number> => {
    const q: Record<Band, number> = { chase, high: has('high') ? 0.05 * k : 0, mid: has('mid') ? 0.14 * k : 0, low: 0, floor: 0 };
    const rest = Math.max(0, 1 - q.chase - q.high - q.mid);
    const base = q.chase * avg('chase') + q.high * avg('high') + q.mid * avg('mid');
    if (has('low') && has('floor')) {
      const lo = avg('floor'), hi = avg('low');
      q.low = Math.max(0, Math.min(rest, (R - base - rest * lo) / Math.max(0.01, hi - lo)));
      q.floor = rest - q.low;
    } else if (has('low')) q.low = rest;
    else q.floor = rest;
    return q;
  };
  const ev = (q: Record<Band, number>) => (Object.keys(q) as Band[]).reduce((n, b) => n + q[b] * avg(b), 0);
  // Find how generous the win tiers must be so the vault pays back R on average.
  let lo = 0.05, hi = 4;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (ev(shares(mid)) < R) lo = mid;
    else hi = mid;
  }
  const p = shares((lo + hi) / 2);
  const prizes: Prize[] = [];
  for (const b of BANDS) for (const x of picked[b.band]) prizes.push({ ...x, band: b.band, chance: p[b.band] / picked[b.band].length });
  const rtp = prizes.reduce((n, x) => n + x.chance * x.value, 0) / P;
  const t = { prizes, rtp };
  cache.set(key, t);
  return t;
}

export interface VaultResult {
  vault: VaultDef;
  item: Item;
  value: number;
  prize: Prize;
}

/** Buy and open a vault: one prize from today's list, at its odds, worth its real market value. */
export function openVault(g: GameState, id: VaultId): VaultResult | string {
  const vault = VAULTS.find((v) => v.id === id)!;
  if (g.cash < vault.price) return 'Not enough cash.';
  const table = vaultTable(g, vault);
  spend(g, vault.price);
  g.stats.bought += vault.price;
  let r = random();
  let prize = table.prizes[table.prizes.length - 1];
  for (const p of table.prizes) {
    if (r < p.chance) { prize = p; break; }
    r -= p.chance;
  }
  let item: Item = prize.item;
  if (item.kind === 'sealed') addSealed(g, `${item.set}:${item.sealed}`, item.qty);
  else if (item.s.slab) {
    item = { kind: 'single', s: { uid: g.nextUid++, cardId: item.s.cardId, foil: item.s.foil, slab: { ...item.s.slab, cert: 30_000_000 + Math.floor(random() * 69_999_999) } } };
    g.slabs.push(item.s);
  } else addCard(g, item.s.cardId, item.s.foil);
  const value = itemValue(g, item);
  const profit = value - vault.price;
  log(g, value >= vault.price ? 'hit' : 'info', `${vault.icon} ${vault.name}: ${itemName(item)} worth ${fmt(value)} (${profit >= 0 ? '+' : '−'}${fmt(Math.abs(profit))}).`);
  return { vault, item, value, prize };
}

/** "1 in 2,400" */
export function oddsText(chance: number): string {
  if (chance >= 0.1) return `${(chance * 100).toFixed(0)}%`;
  if (chance >= 0.01) return `${(chance * 100).toFixed(1)}%`;
  return `1 in ${Math.round(1 / chance).toLocaleString('en-US')}`;
}

export function prizeLabel(p: Prize): string {
  const it = p.item;
  if (it.kind === 'sealed') return itemName(it);
  const c = CARD_BY_ID[it.s.cardId];
  return `${c.name}${it.s.slab ? ` · ${slabTitle(it.s.slab)}` : c.kind === 'std' && it.s.foil ? ' (foil)' : ''}`;
}

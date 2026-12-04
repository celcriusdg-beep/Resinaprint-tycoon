import { CARD_BY_ID, CARDS, GAMES, SET_IDS, SETS, kindLabel, type SetId } from '../data/cards';
import { DAY_HOURS, fmt, itemValue, rawValue, sealedValue, singleValue } from './economy';
import { COMPANIES, rollGrade, slabTitle } from './grading';
import { openPack, type Pull } from './packs';
import { inPrint, marketDay } from './cycles';
import { between, gauss, pick, random } from './rng';
import type { Company, FeedItem, GameState, Item, SealedKey, SealedKind, Single } from './types';
import { ordersTick } from './market';
import { sellingTick } from './selling';
import { newTradeOffers, refreshTraders, tradeTick } from './trading';
import { closeEvents, openEvents } from './events';
import { raffleTick, drawRaffle } from './extras';
import { feedbackTick, growFollowers } from './reputation';

/** v10: the trader game (the shop game was v1–v6). */
export const SAVE_VERSION = 10;

export function newGame(): GameState {
  const g: GameState = {
    version: SAVE_VERSION,
    cash: 800,
    hours: 0,
    day: 1,
    feedback: { pos: 0, neg: 0 },
    followers: 25,
    sealed: { 'VEN:pack': 6 },
    cards: {},
    seen: {},
    slabs: [],
    grading: [],
    cart: [],
    orders: [],
    bought: {},
    listings: [],
    offers: [],
    pendingFeedback: [],
    traders: [],
    tradeInbox: [],
    meetup: null,
    attended: [],
    marketSeed: Math.floor(random() * 1e9),
    market: { card: {}, sealed: {}, spike: null },
    hype: {},
    flow: {},
    cycle: {},
    oop: [],
    reprinted: [],
    cardHype: {},
    wholesaleWeek: { week: 0, boxes: 0 },
    event: null,
    release: null,
    preorders: [],
    raffle: null,
    feed: [],
    notices: [],
    reveals: [],
    history: [],
    nextUid: 1,
    stats: { packsOpened: 0, sold: 0, bought: 0, trades: 0, profit: 0, bestPull: null },
    savedAt: Date.now(),
  };
  refreshTraders(g);
  return g;
}

/** Older trader saves: fill in anything added since. (Shop-game saves start fresh; see store.ts.) */
export function migrate(raw: Record<string, unknown>): GameState {
  const g = { ...newGame(), ...raw } as GameState;
  g.stats = { ...newGame().stats, ...(raw.stats as object) };
  // Grading got much faster: cards already at the graders come back within a few hours.
  for (const j of g.grading ?? []) j.readyAt = Math.min(j.readyAt, Math.max(j.sentAt, g.hours) + 5);
  // Per-card market moves are now worked out, not saved.
  g.market = { ...g.market, card: {} };
  if (typeof raw.marketSeed !== 'number') g.marketSeed = Math.floor(random() * 1e9);
  if (!raw.flow) {
    notify(g, '📊', 'The market got real', 'Wholesalers now only carry sets that are still in print, at about 65% of retail, with a weekly allocation. Opening boxes usually loses a little (keeping them sealed is safer). Dumping lots of one item pushes its price down for a few days, buying lots pushes it up. Each game now has booms and crashes — check Market mood on Home.');
  }
  g.version = SAVE_VERSION;
  return g;
}

// ── Helpers ─────────────────────────────────────────────────────────────

let feedId = 1;
export function nextId(): number {
  return feedId++ + Math.floor(random() * 1e6) * 1000;
}

export function log(g: GameState, kind: FeedItem['kind'], text: string, amount?: number): void {
  g.feed.unshift({ id: feedId++, t: g.hours, kind, text, amount });
  if (g.feed.length > 60) g.feed.length = 60;
}

export function notify(g: GameState, icon: string, title: string, text: string): void {
  g.notices.push({ icon, title, text });
  if (g.notices.length > 6) g.notices.shift();
}

/** Money in. */
export function earn(g: GameState, amount: number): void {
  g.cash += amount;
}

/** Money out. */
export function spend(g: GameState, amount: number): void {
  g.cash -= amount;
}

const KIND_NAME: Record<SealedKind, string> = { pack: 'booster pack', box: 'booster box', case: 'booster case' };
export function sealedName(set: SetId, kind: SealedKind, qty = 1): string {
  return `${qty > 1 ? qty + ' ' : ''}${SETS[set].name} ${KIND_NAME[kind]}${qty > 1 ? (kind === 'box' ? 'es' : 's') : ''}`;
}

export function singleName(s: Pick<Single, 'cardId' | 'foil' | 'slab'>): string {
  const c = CARD_BY_ID[s.cardId];
  const tag = c.kind !== 'std' && c.game !== 'rb' ? ` (${kindLabel(c).split(' /')[0]})` : '';
  return `${c.name}${tag}${s.foil && c.kind === 'std' ? ' (foil)' : ''}${s.slab ? ` · ${slabTitle(s.slab)}` : ''}`;
}

export function itemName(it: Item): string {
  return it.kind === 'single' ? singleName(it.s) : sealedName(it.set, it.sealed, it.qty);
}

export function sealedCount(g: GameState, set: SetId, kind: SealedKind): number {
  return g.sealed[`${set}:${kind}`] ?? 0;
}

export function addSealed(g: GameState, key: SealedKey, n: number): void {
  const v = (g.sealed[key] ?? 0) + n;
  if (v <= 0) delete g.sealed[key];
  else g.sealed[key] = v;
}

export function addCard(g: GameState, cardId: string, foil: boolean, n = 1): void {
  const e = g.cards[cardId] ?? [0, 0];
  e[foil ? 1 : 0] += n;
  if (e[0] <= 0 && e[1] <= 0) delete g.cards[cardId];
  else g.cards[cardId] = e;
  if (n > 0) g.seen[cardId] = 1;
}

export function rawCount(g: GameState, cardId: string, foil: boolean): number {
  return g.cards[cardId]?.[foil ? 1 : 0] ?? 0;
}

/** Take a raw copy (uid 0) or a slab (its uid) out of your collection. */
export function takeSingle(g: GameState, s: Single): Single | null {
  if (s.slab) {
    const i = g.slabs.findIndex((x) => x.uid === s.uid);
    if (i < 0) return null;
    return g.slabs.splice(i, 1)[0];
  }
  if (rawCount(g, s.cardId, s.foil) <= 0) return null;
  addCard(g, s.cardId, s.foil, -1);
  return { uid: 0, cardId: s.cardId, foil: s.foil };
}

export function giveSingle(g: GameState, s: Single): void {
  if (s.slab) g.slabs.push({ uid: s.uid || g.nextUid++, cardId: s.cardId, foil: s.foil, slab: s.slab });
  else addCard(g, s.cardId, s.foil, 1);
}

/** Remove an item from your stuff. Returns what was taken, or null if you don't have it. */
export function takeItem(g: GameState, it: Item): Item | null {
  if (it.kind === 'single') {
    const s = takeSingle(g, it.s);
    return s ? { kind: 'single', s } : null;
  }
  if (sealedCount(g, it.set, it.sealed) < it.qty) return null;
  addSealed(g, `${it.set}:${it.sealed}`, -it.qty);
  return { ...it };
}

export function giveItem(g: GameState, it: Item): void {
  if (it.kind === 'single') giveSingle(g, it.s);
  else addSealed(g, `${it.set}:${it.sealed}`, it.qty);
}

/** Whether you still own this single (a raw copy of that card/finish, or that exact slab). */
export function owns(g: GameState, s: Single): boolean {
  return s.slab ? g.slabs.some((x) => x.uid === s.uid) : rawCount(g, s.cardId, s.foil) > 0;
}

/** Everything you own that can be sold or traded, most valuable first (one entry per raw card/finish). */
export function ownedSingles(g: GameState, minValue = 0): Single[] {
  const raw: Single[] = Object.entries(g.cards).flatMap(([cardId, [n, f]]) => [
    ...(n > 0 ? [{ uid: 0, cardId, foil: false }] : []),
    ...(f > 0 ? [{ uid: 0, cardId, foil: true }] : []),
  ]);
  return [...g.slabs, ...raw].filter((s) => singleValue(g, s) >= minValue).sort((a, b) => singleValue(g, b) - singleValue(g, a));
}

// ── Opening ─────────────────────────────────────────────────────────────

/** Open sealed product. Packs return the pulls; boxes become 24 packs; cases 6 boxes. */
export function openSealed(g: GameState, set: SetId, kind: SealedKind): Pull[] | null {
  const key: SealedKey = `${set}:${kind}`;
  if ((g.sealed[key] ?? 0) <= 0) return null;
  addSealed(g, key, -1);
  if (kind === 'case') {
    addSealed(g, `${set}:box`, SETS[set].perCase);
    return [];
  }
  if (kind === 'box') {
    addSealed(g, `${set}:pack`, SETS[set].perBox);
    return [];
  }
  const pulls = openPack(set);
  g.stats.packsOpened++;
  for (const p of pulls) {
    addCard(g, p.cardId, p.foil);
    const v = rawValue(g, p.cardId, p.foil);
    if (!g.stats.bestPull || v > g.stats.bestPull.value) g.stats.bestPull = { cardId: p.cardId, foil: p.foil, value: v };
    if (v >= 25) log(g, 'hit', `Pulled ${singleName({ cardId: p.cardId, foil: p.foil })} — worth ${fmt(v)}!`, v);
  }
  return pulls;
}

// ── Grading ─────────────────────────────────────────────────────────────

export function sendToGrading(g: GameState, s: Single, company: Company, tierId: string): string | null {
  const tier = COMPANIES[company].tiers.find((t) => t.id === tierId)!;
  if (s.slab) return 'That card is already slabbed.';
  if (g.cash < tier.fee) return 'Not enough cash for the grading fee.';
  const t = takeSingle(g, s);
  if (!t) return 'You no longer have that card.';
  spend(g, tier.fee);
  g.grading.push({ uid: g.nextUid++, cardId: t.cardId, foil: t.foil, company, tier: tier.name, readyAt: g.hours + tier.hours, sentAt: g.hours });
  return null;
}

function gradingTick(g: GameState): void {
  for (const j of g.grading.filter((x) => x.readyAt <= g.hours)) {
    g.grading = g.grading.filter((x) => x.uid !== j.uid);
    const slab = rollGrade(j.company, 40_000_000 + Math.floor(random() * 59_999_999));
    const s: Single = { uid: j.uid, cardId: j.cardId, foil: j.foil, slab };
    g.slabs.push(s);
    g.reveals.push(s.uid);
    log(g, slab.grade >= 10 || slab.black ? 'hit' : 'info', `${j.company} returned ${CARD_BY_ID[j.cardId].name}: ${slabTitle(slab)}!`, singleValue(g, s));
  }
}

// ── Net worth ───────────────────────────────────────────────────────────

export function netWorth(g: GameState): { total: number; cash: number; sealed: number; cards: number; slabs: number; listed: number; incoming: number } {
  let sealed = 0;
  for (const [k, n] of Object.entries(g.sealed)) {
    const [set, kind] = k.split(':') as [SetId, SealedKind];
    sealed += sealedValue(g, set, kind) * (n ?? 0);
  }
  let cards = 0;
  for (const [id, [n, f]] of Object.entries(g.cards)) {
    if (!CARD_BY_ID[id]) continue;
    cards += n * rawValue(g, id, false) + f * rawValue(g, id, true);
  }
  for (const j of g.grading) cards += rawValue(g, j.cardId, j.foil);
  const slabs = g.slabs.reduce((n, s) => n + singleValue(g, s), 0);
  const listed = g.listings.reduce((n, l) => n + itemValue(g, l.item), 0);
  const incoming = g.orders.filter((o) => o.status === 'shipping').reduce((n, o) => n + o.paid, 0) + g.preorders.reduce((n, p) => n + sealedValue(g, p.set, p.sealed) * p.qty, 0);
  return { total: g.cash + sealed + cards + slabs + listed + incoming, cash: g.cash, sealed, cards, slabs, listed, incoming };
}

// ── Time ────────────────────────────────────────────────────────────────

/** Advance by `dt` hours. `offline` = the app was closed (online things keep happening). */
export function advance(g: GameState, dt: number, offline = false): void {
  let left = dt;
  while (left > 1e-9) {
    const step = Math.min(left, 0.25);
    left -= step;
    const before = g.hours;
    g.hours += step;
    sellingTick(g, step);
    ordersTick(g);
    gradingTick(g);
    feedbackTick(g);
    tradeTick(g);
    raffleTick(g, step, offline);
    if (Math.floor(before / DAY_HOURS) !== Math.floor(g.hours / DAY_HOURS)) endOfDay(g);
  }
}

export function endOfDay(g: GameState): void {
  closeEvents(g);
  if (g.raffle && g.raffle.endsDay <= g.day) drawRaffle(g);
  g.history.push({ day: g.day, worth: Math.round(netWorth(g).total) });
  if (g.history.length > 120) g.history.shift();
  g.day++;
  g.bought = {};
  if (g.meetup && g.meetup.day < g.day) g.meetup = null;
  driftMarket(g);
  marketDay(g);
  growFollowers(g);
  if ((g.day - 1) % 2 === 0) refreshTraders(g);
  newTradeOffers(g);
  openEvents(g);
}

/** Daily market movement for sealed product (cards drift in economy.cardDrift), plus meta spikes. */
export function driftMarket(g: GameState): void {
  SET_IDS.forEach((s) => {
    // Out-of-print sealed slowly climbs (about 0.3% a day); in-print sealed just wanders.
    const m = g.market.sealed[s] ?? 1;
    const trend = inPrint(g, s) ? -0.0003 : 0.003;
    g.market.sealed[s] = Math.round(Math.max(0.6, Math.min(3, m * Math.exp(gauss() * 0.02 + trend))) * 1000) / 1000;
  });
  const sp = g.market.spike;
  if (sp && g.day > sp.until) g.market.spike = null;
  if (!g.market.spike && random() < 0.18) startSpike(g, between(1.3, 2.2));
}

/** Characters / cards that can get hot in each game. */
const hot = new Map<string, string[]>();
export function hotNames(game: (typeof GAMES)[number]['id']): string[] {
  let list = hot.get(game);
  if (!list) { list = findHotNames(game); hot.set(game, list); }
  return list;
}

function findHotNames(game: (typeof GAMES)[number]['id']): string[] {
  if (game === 'rb') return [...new Set(CARDS.filter((c) => c.game === 'rb' && c.type === 'Legend' && c.kind === 'std').map((c) => c.name.split(' - ')[0].split(',')[0]))];
  const top = CARDS.filter((c) => c.game === game && c.kind === 'std' && (c.rarity === 'Epic' || c.rarity === 'Showcase') && c.price >= 1);
  return [...new Set(top.map((c) => c.name))];
}

export function startSpike(g: GameState, factor: number): string {
  const game = pick(GAMES).id;
  const champ = pick(hotNames(game));
  g.market.spike = { champion: champ, factor: Math.round(factor * 100) / 100, until: g.day + 2 + Math.floor(random() * 4) };
  log(g, 'info', `📈 Meta shake-up: ${champ} is winning everything — ${champ} cards are up ${Math.round((factor - 1) * 100)}%.`);
  return champ;
}

/** Catch up after the app was closed (capped at 5 days). */
export function catchUp(g: GameState, realSeconds: number, secondsPerHour: number): number {
  const hours = Math.min(5 * DAY_HOURS, Math.max(0, realSeconds / secondsPerHour));
  if (hours > 0.05) advance(g, hours, true);
  return hours;
}

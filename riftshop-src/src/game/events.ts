import { GAMES, SET_IDS, SETS, type SetId } from '../data/cards';
import { DAY_HOURS, MARKET_FEE, fmt } from './economy';
import { between, pick, random, weighted } from './rng';
import { tier } from './reputation';
import type { GameState, SealedKind } from './types';
import { addSealed, log, notify, sealedName, spend, startSpike } from './sim';

// News that moves the market, and restock launches with pre-orders.

// ── Hype (sealed prices above/below market for a while) ─────────────────

export function addHype(g: GameState, set: SetId, factor: number): void {
  g.hype[set] = Math.round((g.hype[set] ?? 1) * factor * 1000) / 1000;
}

function decayHype(g: GameState): void {
  for (const s of Object.keys(g.hype) as SetId[]) {
    const h = 1 + ((g.hype[s] ?? 1) - 1) * 0.8;
    if (Math.abs(h - 1) < 0.01) delete g.hype[s];
    else g.hype[s] = Math.round(h * 1000) / 1000;
  }
}

// ── Random events ───────────────────────────────────────────────────────

export interface EventDef {
  id: string;
  icon: string;
  title: string;
  /** Days it lasts (0 = happens once). */
  days: number;
  weight: number;
  apply: (g: GameState) => string;
}

export const EVENTS: EventDef[] = [
  { id: 'viral', icon: '📈', title: 'Viral pull video', days: 0, weight: 6, apply: (g) => { const s = pick(SET_IDS); addHype(g, s, 1.3); return `Someone pulled a monster card on stream. ${SETS[s].name} packs and boxes are up 30%!`; } },
  { id: 'spoilers', icon: '🔮', title: 'Spoiler season', days: 0, weight: 5, apply: (g) => { const s = pick(SET_IDS); addHype(g, s, 1.15); return `New spoilers have everyone talking about ${SETS[s].name}: sealed up 15%.`; } },
  { id: 'reprint', icon: '🖨️', title: 'Reprint announced', days: 0, weight: 4, apply: (g) => { const s = pick(SET_IDS); addHype(g, s, 0.8); return `The publisher announced another print run of ${SETS[s].name}. Sealed prices dropped 20% — good time to buy, bad time to sell.`; } },
  { id: 'meta', icon: '🏆', title: 'Tournament results', days: 0, weight: 5, apply: (g) => { const c = startSpike(g, between(1.3, 2)); return `${c} won the big regional. Everyone wants ${c} cards now — prices jumped!`; } },
  { id: 'delays', icon: '🚚', title: 'Postal delays', days: 2, weight: 4, apply: () => 'The post is backed up: new orders take a day or two longer to arrive.' },
  { id: 'feefree', icon: '🎉', title: 'Fee-free day', days: 1, weight: 4, apply: () => `The marketplace waives its ${Math.round(MARKET_FEE * 100)}% seller fee today. Good day to sell online!` },
  { id: 'scams', icon: '🚨', title: 'Scam wave', days: 3, weight: 3, apply: () => 'Lots of reports of private sellers not shipping. Be careful buying from accounts with low ratings.' },
  { id: 'boom', icon: '🔥', title: 'Buyers everywhere', days: 1, weight: 4, apply: () => `A big creator hyped ${pick(GAMES).name}: lots of new players are buying online today.` },
  { id: 'slump', icon: '🌧️', title: 'Quiet market', days: 2, weight: 4, apply: () => 'Payday is far away. Fewer buyers online for a couple of days.' },
  { id: 'popupfair', icon: '🎪', title: 'Pop-up card fair', days: 1, weight: 3, apply: () => 'A pop-up card fair is happening in town today! Check Meetups on the Sell tab.' },
];

const BY_ID = new Map(EVENTS.map((e) => [e.id, e]));

export function activeEvent(g: GameState): EventDef | null {
  if (!g.event || g.event.until <= g.hours) return null;
  return BY_ID.get(g.event.id) ?? null;
}

/** Online buyer activity from news. */
export function eventBuyers(g: GameState): number {
  const id = activeEvent(g)?.id;
  return id === 'boom' ? 1.5 : id === 'slump' ? 0.65 : 1;
}

export function feeRate(g: GameState): number {
  return activeEvent(g)?.id === 'feefree' ? 0 : MARKET_FEE;
}

function rollEvent(g: GameState): void {
  if (g.event && g.event.until <= g.hours) g.event = null;
  if (g.event || g.day < 3 || random() > 0.4) return;
  const e = weighted(EVENTS.map((x) => [x, x.weight] as [EventDef, number]));
  const text = e.apply(g);
  if (e.days > 0) g.event = { id: e.id, until: g.hours + e.days * DAY_HOURS, text };
  notify(g, e.icon, e.title, text);
  log(g, e.id === 'scams' || e.id === 'slump' || e.id === 'delays' ? 'bad' : 'info', `${e.icon} ${e.title}: ${text}`);
}

// ── Restock launches and pre-orders ─────────────────────────────────────

/** Pre-order price per unit at Riftside Games: a little under MSRP. */
export function preorderPrice(set: SetId, kind: SealedKind): number {
  const box = SETS[set].msrpBox * 0.97;
  return Math.round((kind === 'case' ? box * SETS[set].perCase : box) * 100) / 100;
}

/** Boxes you may pre-order per launch (a case counts as 6). */
export function preorderLimit(g: GameState): number {
  return tier(g).preorders;
}

export function preordered(g: GameState): number {
  return g.preorders.reduce((n, p) => n + p.qty * (p.sealed === 'case' ? SETS[p.set].perCase : 1), 0);
}

export function preorder(g: GameState, kind: 'box' | 'case'): string | null {
  const r = g.release;
  if (!r || r.day <= g.day) return 'No pre-orders open right now.';
  const boxes = kind === 'case' ? 6 : 1;
  if (preordered(g) + boxes > preorderLimit(g)) return `That's your pre-order limit as a ${tier(g).name} (${preorderLimit(g)} boxes). Better feedback raises it.`;
  const cost = preorderPrice(r.set, kind);
  if (g.cash < cost) return 'Not enough cash.';
  spend(g, cost);
  g.stats.bought += cost;
  const p = g.preorders.find((x) => x.sealed === kind);
  if (p) p.qty++;
  else g.preorders.push({ set: r.set, sealed: kind, qty: 1 });
  return null;
}

function scheduleRelease(g: GameState): void {
  const set = weighted(SET_IDS.filter((s) => !SETS[s].collector).map((s) => [s, (SETS[s].date ?? '2026') >= '2025' ? 3 : 1] as [SetId, number]));
  g.release = { set, day: g.day + 3 };
  notify(g, '📦', `${SETS[set].name} restock in 3 days`, `A new print run of ${SETS[set].name} lands on day ${g.release.day}. Riftside Games takes pre-orders at ${fmt(preorderPrice(set, 'box'))} a box (Shop tab). On launch day everyone wants it and prices jump.`);
  log(g, 'info', `📦 ${SETS[set].name} restock on day ${g.release.day} — pre-orders open.`);
}

function launch(g: GameState): void {
  const r = g.release!;
  for (const p of g.preorders) addSealed(g, `${p.set}:${p.sealed}`, p.qty);
  const got = g.preorders.map((p) => sealedName(p.set, p.sealed, p.qty)).join(', ');
  g.preorders = [];
  addHype(g, r.set, 1.35);
  notify(g, '🚀', `${SETS[r.set].name} launch day!`, `${got ? `Your pre-order arrived: ${got}. ` : ''}Everyone wants ${SETS[r.set].name} today — sealed prices are up 35%.`);
  log(g, 'hit', `🚀 ${SETS[r.set].name} launch day!`);
}

export function nextReleaseIn(g: GameState): number {
  if (g.day < 5) return 5 - g.day;
  return 12 - ((g.day - 5) % 12);
}

/** End of a day (nothing to close yet; kept as a hook). */
export function closeEvents(_g: GameState): void {}

/** Start of a new day. */
export function openEvents(g: GameState): void {
  decayHype(g);
  if (g.release && g.release.day === g.day) launch(g);
  else if (g.release && g.release.day < g.day) g.release = null;
  if (!g.release && g.day >= 5 && (g.day - 5) % 12 === 0) scheduleRelease(g);
  rollEvent(g);
}

import { SETS, type SetId } from '../data/cards';
import { fmt, rawValue, sealedValue, singleValue } from './economy';
import { openPack, type Pull } from './packs';
import { addFollowers } from './reputation';
import { pick, random, weighted } from './rng';
import type { GameState, SealedKind, Single } from './types';
import { addCard, earn, giveSingle, log, notify, openSealed, sealedCount, sealedName, singleName, takeSingle } from './sim';

// Raffles and giveaways for your followers, pack battles. (Mystery vaults are in vaults.ts.)

const NAMES = ['Alex', 'Sam', 'Jordan', 'Riley', 'Casey', 'Morgan', 'Jamie', 'Taylor', 'Quinn', 'Avery', 'Rowan', 'Kai', 'Noah', 'Mia', 'Leo', 'Zoe', 'Eli', 'Ivy'];

/** "+12%", "−5%" or "market": a price compared with what the item is worth. */
export function vsMarket(price: number, value: number): { text: string; tone: 'good' | 'warn' | 'bad' } {
  if (value <= 0) return { text: '', tone: 'good' };
  const pct = Math.round((price / value - 1) * 100);
  const text = pct === 0 ? 'market' : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`;
  return { text, tone: pct > 30 ? 'bad' : pct > 12 ? 'warn' : 'good' };
}

// ── Raffles and giveaways ───────────────────────────────────────────────

export type Prize = { type: 'single'; s: Single } | { type: 'sealed'; set: SetId; kind: SealedKind; qty: number };

export interface Raffle {
  prize: Prize;
  /** 0 = free giveaway. */
  ticket: number;
  tickets: number;
  sold: number;
  endsDay: number;
}

export function prizeName(p: Prize): string {
  return p.type === 'single' ? singleName(p.s) : sealedName(p.set, p.kind, p.qty);
}

export function prizeWorth(g: GameState, p: Prize): number {
  return p.type === 'single' ? singleValue(g, p.s) : sealedValue(g, p.set, p.kind) * p.qty;
}

/** How fast tickets sell: total ticket money compared with the prize's value. */
export function ticketDemand(g: GameState, r: Pick<Raffle, 'prize' | 'ticket' | 'tickets'>): number {
  if (r.ticket <= 0) return 1.5;
  const f = (r.ticket * r.tickets) / Math.max(1, prizeWorth(g, r.prize));
  return Math.max(0.05, Math.min(1.3, 1.6 - 0.7 * f)) * (prizeWorth(g, r.prize) >= 100 ? 1.2 : 1);
}

/** Roughly how many tickets sell in one shop day at this price. */
export function ticketsPerDay(g: GameState, r: Pick<Raffle, 'prize' | 'ticket' | 'tickets'>): number {
  return followerRate(g) * ticketDemand(g, r) * 2.5 * 12;
}

/** Followers who check out a raffle per hour. */
export function followerRate(g: GameState): number {
  return 0.3 + g.followers * 0.012;
}

export function startRaffle(g: GameState, prize: Prize, ticket: number, tickets: number, days: number): string | null {
  if (g.raffle) return 'A raffle is already running.';
  if (prize.type === 'single') {
    const t = takeSingle(g, prize.s);
    if (!t) return 'You no longer have that.';
    prize = { type: 'single', s: t };
  } else {
    if (sealedCount(g, prize.set, prize.kind) < prize.qty) return 'Not enough of that in the back room.';
    g.sealed[`${prize.set}:${prize.kind}`] = sealedCount(g, prize.set, prize.kind) - prize.qty;
    if (!g.sealed[`${prize.set}:${prize.kind}`]) delete g.sealed[`${prize.set}:${prize.kind}`];
  }
  g.raffle = { prize, ticket: Math.max(0, Math.round(ticket * 100) / 100), tickets: Math.max(1, Math.round(tickets)), sold: 0, endsDay: g.day + days - 1 };
  log(g, 'info', `🎟️ ${ticket > 0 ? `Raffle started: ${tickets} tickets at ${fmt(ticket)}` : 'Free giveaway started'} for ${prizeName(prize)}.`);
  return null;
}

/** Call off a raffle before anyone has bought a ticket: the prize goes back. */
export function cancelRaffle(g: GameState): string | null {
  const r = g.raffle;
  if (!r) return null;
  if (r.sold > 0 && r.ticket > 0) return 'Tickets are already sold — the draw has to happen.';
  if (r.prize.type === 'single') giveSingle(g, r.prize.s);
  else g.sealed[`${r.prize.set}:${r.prize.kind}`] = sealedCount(g, r.prize.set, r.prize.kind) + r.prize.qty;
  g.raffle = null;
  return null;
}

/** Ticket buyers during the shop day. */
export function raffleTick(g: GameState, step: number, _offline = false): void {
  const r = g.raffle;
  if (!r || r.sold >= r.tickets) return;
  const buyers = followerRate(g) * ticketDemand(g, r) * step;
  let n = 0;
  for (let i = 0; i < Math.floor(buyers) + (random() < buyers % 1 ? 1 : 0); i++) n += weighted<number>([[1, 5], [2, 3], [3, 1.5], [5, 1]]);
  n = Math.min(n, r.tickets - r.sold);
  if (n <= 0) return;
  r.sold += n;
  if (r.ticket > 0) earn(g, r.ticket * n);
  if (r.sold >= r.tickets) drawRaffle(g);
}

export function drawRaffle(g: GameState): void {
  const r = g.raffle;
  if (!r) return;
  g.raffle = null;
  const worth = prizeWorth(g, r.prize);
  const name = prizeName(r.prize);
  if (r.sold === 0) {
    // Nobody entered: you keep the prize.
    if (r.prize.type === 'single') giveSingle(g, r.prize.s);
    else g.sealed[`${r.prize.set}:${r.prize.kind}`] = sealedCount(g, r.prize.set, r.prize.kind) + r.prize.qty;
    notify(g, '🎟️', 'Raffle cancelled', `Nobody bought a ticket for ${name}, so you kept it. Try a lower ticket price or fewer tickets.`);
    return;
  }
  const winner = pick(NAMES);
  const takings = r.ticket * r.sold;
  const fair = r.ticket <= 0 || takings <= worth * 1.3;
  // Giveaways grow your following; fair raffles a bit too.
  addFollowers(g, r.ticket <= 0 ? Math.min(400, 5 + worth / 4 + r.sold * 0.3) : fair ? 2 + r.sold * 0.05 : 0);
  const text = r.ticket > 0
    ? `${winner} won ${name} (worth ${fmt(worth)}) with one of ${r.sold} tickets. You took in ${fmt(takings)} — ${takings >= worth ? `${fmt(takings - worth)} more` : `${fmt(worth - takings)} less`} than the prize is worth.`
    : `${winner} won ${name} in your free giveaway! ${r.sold} people entered and lots of new people followed you.`;
  notify(g, '🎉', 'Raffle winner!', text);
  log(g, 'hit', `🎉 ${text}`);
}


// ── Pack battles ────────────────────────────────────────────────────────

export interface Battle {
  set: SetId;
  packs: number;
  rival: string;
  mine: Pull[];
  theirs: Pull[];
  myTotal: number;
  theirTotal: number;
  won: boolean | null; // null = tie
}

const pullsValue = (g: GameState, ps: Pull[]) => ps.reduce((n, p) => n + rawValue(g, p.cardId, p.foil), 0);

/** You and a challenger each open `packs` packs of a set; the higher total value takes every card. */
export function packBattle(g: GameState, set: SetId, packs: number): Battle | string {
  if (sealedCount(g, set, 'pack') < packs) return `You need ${packs} ${SETS[set].name} packs in the back room.`;
  const mine: Pull[] = [];
  for (let i = 0; i < packs; i++) mine.push(...(openSealed(g, set, 'pack') ?? []));
  const theirs: Pull[] = [];
  for (let i = 0; i < packs; i++) theirs.push(...openPack(set));
  const myTotal = pullsValue(g, mine), theirTotal = pullsValue(g, theirs);
  const won = Math.abs(myTotal - theirTotal) < 0.005 ? null : myTotal > theirTotal;
  const rival = pick(NAMES);
  if (won === true) for (const p of theirs) addCard(g, p.cardId, p.foil);
  if (won === false) for (const p of mine) addCard(g, p.cardId, p.foil, -1);
  // You stream it: people tune in.
  addFollowers(g, 1 + packs * random() * 2);
  log(g, won ? 'hit' : 'info', `⚔️ Pack battle vs ${rival} (${packs} ${SETS[set].name} packs): ${fmt(myTotal)} vs ${fmt(theirTotal)} — ${won === null ? 'a tie, everyone keeps their cards' : won ? 'you won all the cards!' : `${rival} took all the cards.`}`);
  return { set, packs, rival, mine, theirs, myTotal, theirTotal, won };
}

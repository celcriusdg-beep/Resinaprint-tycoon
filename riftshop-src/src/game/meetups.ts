import { CARDS, SET_IDS } from '../data/cards';
import { dayName, fmt, itemValue, singleValue } from './economy';
import { between, pick, random, weighted } from './rng';
import { addFollowers } from './reputation';
import type { GameState, Item, Meetup, Single, Visitor, VisitorKind } from './types';
import { earn, giveItem, giveSingle, itemName, log, nextId, ownedSingles, owns, sealedCount, singleName, spend, takeItem, takeSingle } from './sim';
import { activeEvent } from './events';

// Meeting people in real life: trade nights and card fairs. Cash in hand, no fees — and everyone haggles.

const PEOPLE = ['Tom', 'Eva', 'Kevin', 'Sanne', 'Jesse', 'Nina', 'Max', 'Fleur', 'Omar', 'Julia', 'Thijs', 'Roos', 'Lars', 'Amira', 'Stijn', 'Mila', 'Finn', 'Hanna'];

export interface MeetupInfo {
  kind: 'night' | 'fair';
  name: string;
  fee: number;
  visitors: [number, number];
  text: string;
}

const NIGHT: MeetupInfo = { kind: 'night', name: 'Trade night at Riftside Games', fee: 0, visitors: [6, 9], text: 'Local players trade and sell in the back of the game store. Free entry.' };
const FAIR: MeetupInfo = { kind: 'fair', name: 'Card fair', fee: 40, visitors: [14, 18], text: 'A big fair with collectors and dealers. Table costs $40; more people, deeper pockets.' };

/** What's on today: trade nights on Thursday and Saturday, a card fair every other Sunday. */
export function meetupToday(g: GameState): MeetupInfo | null {
  if (activeEvent(g)?.id === 'popupfair') return { ...FAIR, name: 'Pop-up card fair', fee: 25 };
  const d = dayName(g.day);
  if (d === 'Sun' && Math.floor((g.day - 1) / 7) % 2 === 1) return FAIR;
  if (d === 'Thu' || d === 'Sat') return NIGHT;
  return null;
}

/** The next few days that have something on. */
export function upcomingMeetups(g: GameState, days = 7): { day: number; info: MeetupInfo }[] {
  const out: { day: number; info: MeetupInfo }[] = [];
  for (let d = g.day + 1; d <= g.day + days; d++) {
    const fake = { ...g, day: d, event: null };
    const m = meetupToday(fake as GameState);
    if (m) out.push({ day: d, info: m });
  }
  return out;
}

function yourItems(g: GameState): Item[] {
  const singles = ownedSingles(g, 1.5).slice(0, 40).map((s) => ({ kind: 'single', s }) as Item);
  const sealed = SET_IDS.flatMap((set) => (['box', 'pack'] as const).filter((k) => sealedCount(g, set, k) > 0).map((k) => ({ kind: 'sealed', set, sealed: k, qty: k === 'pack' ? Math.min(sealedCount(g, set, k), 1 + Math.floor(random() * 3)) : 1 }) as Item));
  return [...singles, ...sealed];
}

function round(n: number): number {
  return n >= 20 ? Math.round(n) : Math.round(n * 2) / 2;
}

function randomCard(g: GameState, min: number, max: number): Single {
  const pool = CARDS.filter((c) => {
    const v = singleValue(g, { cardId: c.id, foil: c.kind !== 'std' });
    return v >= min && v <= max;
  });
  const c = pick(pool.length ? pool : CARDS);
  return { uid: 0, cardId: c.id, foil: c.kind !== 'std' };
}

function makeVisitor(g: GameState, kind: VisitorKind, fair: boolean): Visitor | null {
  const name = pick(PEOPLE);
  const rich = fair ? 1.08 : 1;
  if (kind === 'buyer') {
    const items = yourItems(g);
    if (!items.length) return null;
    const item = weighted(items.map((it) => [it, Math.sqrt(itemValue(g, it))] as [Item, number]));
    const v = itemValue(g, item);
    const limit = v * between(0.8, 1.2) * rich;
    const offer = round(limit * between(0.75, 0.92));
    return { id: nextId(), name, kind, item, offer, limit, round: 0, line: pick([`How much for your ${itemName(item)}? I'd do ${fmt(offer)}.`, `Is your ${itemName(item)} for sale? ${fmt(offer)} cash?`, `I've been looking for ${itemName(item)}! ${fmt(offer)}?`]) };
  }
  if (kind === 'seller') {
    let item: Item;
    if (random() < 0.2) {
      const set = pick(SET_IDS);
      item = { kind: 'sealed', set, sealed: random() < 0.5 ? 'box' : 'pack', qty: 1 };
      if (item.sealed === 'pack') item.qty = 2 + Math.floor(random() * 6);
    } else {
      const s = randomCard(g, 4, fair ? 400 : 150);
      item = { kind: 'single', s };
    }
    const v = itemValue(g, item);
    const ask = round(v * between(0.75, 1.05));
    const limit = Math.min(ask * 0.95, v * between(0.55, 0.85));
    return { id: nextId(), name, kind, item, offer: ask, limit, round: 0, line: pick([`I'm selling my ${itemName(item)}. ${fmt(ask)}?`, `Need some cash — ${itemName(item)}, ${fmt(ask)}.`, `Want my ${itemName(item)}? ${fmt(ask)} and it's yours.`]) };
  }
  const mine = ownedSingles(g, 3);
  if (!mine.length) return null;
  const want = weighted(mine.slice(0, 25).map((s) => [s, Math.sqrt(singleValue(g, s))] as [Single, number]));
  const v = singleValue(g, want);
  const give = randomCard(g, v * 0.75, v * 1.35);
  const gv = singleValue(g, give);
  return { id: nextId(), name, kind: 'trader', item: { kind: 'single', s: give }, want, offer: 0, limit: v * between(0.95, 1.3) - gv, round: 0, line: `Would you trade your ${singleName(want)} for my ${singleName(give)}?` };
}

export function startMeetup(g: GameState): string | null {
  const m = meetupToday(g);
  if (!m) return 'Nothing on today.';
  if (g.attended.includes(g.day)) return 'You already went today.';
  if (g.cash < m.fee) return 'Not enough cash for the table.';
  spend(g, m.fee);
  g.attended = [...g.attended.slice(-10), g.day];
  const n = Math.round(between(m.visitors[0], m.visitors[1] + 0.99));
  const visitors: Visitor[] = [];
  for (let i = 0; i < n; i++) {
    const kind = weighted<VisitorKind>([['buyer', 50], ['seller', 30], ['trader', 20]]);
    const v = makeVisitor(g, kind, m.kind === 'fair') ?? makeVisitor(g, 'seller', m.kind === 'fair');
    if (v) visitors.push(v);
  }
  const meet: Meetup = { kind: m.kind, day: g.day, visitors, index: 0, earned: 0, spent: m.fee, deals: 0 };
  g.meetup = meet;
  return null;
}

export function currentVisitor(g: GameState): Visitor | null {
  const m = g.meetup;
  return m && m.index < m.visitors.length ? m.visitors[m.index] : null;
}

function next(g: GameState): void {
  if (g.meetup) g.meetup.index++;
}

function deal(g: GameState, v: Visitor, price: number): string | null {
  const m = g.meetup!;
  if (v.kind === 'buyer') {
    const t = takeItem(g, v.item);
    if (!t) return 'You no longer have that.';
    earn(g, price);
    m.earned += price;
    g.stats.sold += price;
    log(g, 'sale', `🤝 Sold ${itemName(v.item)} to ${v.name} at the ${m.kind === 'fair' ? 'fair' : 'trade night'} for ${fmt(price)} cash.`, price);
  } else if (v.kind === 'seller') {
    if (g.cash < price) return 'Not enough cash on you.';
    spend(g, price);
    m.spent += price;
    g.stats.bought += price;
    giveItem(g, v.item.kind === 'single' ? { kind: 'single', s: { ...v.item.s, uid: v.item.s.slab ? g.nextUid++ : 0 } } : v.item);
    log(g, 'buy', `🤝 Bought ${itemName(v.item)} from ${v.name} for ${fmt(price)} cash.`, price);
  } else {
    if (!v.want || !owns(g, v.want)) return 'You no longer have that card.';
    takeSingle(g, v.want);
    if (v.item.kind === 'single') giveSingle(g, v.item.s);
    if (price > 0) earn(g, price);
    g.stats.trades++;
    log(g, 'trade', `🤝 Traded your ${singleName(v.want)} to ${v.name} for ${itemName(v.item)}${price > 0 ? ` + ${fmt(price)}` : ''}.`);
  }
  v.done = 'deal';
  m.deals++;
  if (random() < 0.35) addFollowers(g, 1);
  next(g);
  return null;
}

/** Take their offer (buyer: sell at their price; seller: pay their ask; trader: swap). */
export function acceptVisitor(g: GameState): string | null {
  const v = currentVisitor(g);
  if (!v) return null;
  const err = deal(g, v, v.offer);
  if (err && v.kind !== 'seller') walkAway(g, v); // you no longer have what they wanted
  return err;
}

function walkAway(g: GameState, v: Visitor): void {
  v.done = 'walked';
  next(g);
}

export function passVisitor(g: GameState): void {
  const v = currentVisitor(g);
  if (!v) return;
  v.done = 'passed';
  next(g);
}

/**
 * Haggle: name your price. A buyer takes it if it's within their budget; a seller if it's above their lowest.
 * Otherwise they meet you somewhere in the middle once, then walk. Traders: ask them to add cash.
 */
export function counterVisitor(g: GameState, amount: number): { text: string; dealt: boolean } {
  const v = currentVisitor(g);
  if (!v) return { text: '', dealt: false };
  const ok = v.kind === 'buyer' ? amount <= v.limit : v.kind === 'seller' ? amount >= v.limit : amount <= v.limit;
  if (ok) {
    const err = deal(g, v, amount);
    if (err && v.kind !== 'seller') walkAway(g, v);
    return err ? { text: err, dealt: false } : { text: `${v.name}: "Deal!"`, dealt: true };
  }
  v.round++;
  if (v.round >= 2 || (v.kind === 'trader')) {
    v.done = 'walked';
    v.line = v.kind === 'buyer' ? 'Nah, too much for me. Good luck!' : v.kind === 'seller' ? "Then I'll keep it. Cheers." : "Straight swap or nothing, sorry.";
    const text = `${v.name}: "${v.line}"`;
    next(g);
    return { text, dealt: false };
  }
  if (v.kind === 'buyer') v.offer = round(Math.min(v.limit, (v.offer + amount) / 2));
  else v.offer = round(Math.max(v.limit, (v.offer + amount) / 2));
  v.line = v.kind === 'buyer' ? `Hmm… ${fmt(v.offer)}, final offer.` : `I can do ${fmt(v.offer)}, that's my lowest.`;
  return { text: `${v.name}: "${v.line}"`, dealt: false };
}

export function leaveMeetup(g: GameState): void {
  const m = g.meetup;
  if (m && m.deals) log(g, 'info', `🎒 Back from the ${m.kind === 'fair' ? 'card fair' : 'trade night'}: ${m.deals} deal${m.deals > 1 ? 's' : ''}, sold ${fmt(m.earned)}, spent ${fmt(m.spent)}.`);
  g.meetup = null;
}

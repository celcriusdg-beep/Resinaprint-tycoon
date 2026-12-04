import { DAY_HOURS, addFlow, fmt, itemValue, shipCost } from './economy';
import { boxUnits } from './cycles';
import { between, pick, random } from './rng';
import { addFollowers, followerBoost, tier } from './reputation';
import type { BuyerOffer, GameState, Item, Listing } from './types';
import { earn, giveItem, itemName, log, nextId, takeItem } from './sim';
import { eventBuyers, feeRate } from './events';

// Selling online: your listings on the marketplace, buyers, and their offers.

export const BUYER_NAMES = ['cardcrusher', 'rift_runner', 'mia.tcg', 'deckdoctor', 'foilfiend', 'noxusnerd', 'pilt_pal', 'ionia_joe', 'zaun_zoe', 'shuriman', 'baron_bob', 'drakehunter', 'pentakid', 'runeterra_ron', 'yordle_yuki', 'slabsnstuff'];

/** Range of the most a buyer will pay, × market: at market most buy, +20% about half, +45% almost nobody. */
export const BUYER_MAX: [number, number] = [0.95, 1.5];

export function listingLimit(g: GameState): number {
  return tier(g).listings;
}

export function listItem(g: GameState, item: Item, price: number): string | null {
  if (g.listings.length >= listingLimit(g)) return `You can have ${listingLimit(g)} listings up as a ${tier(g).name}. Sell or remove some first — better feedback raises the limit.`;
  const t = takeItem(g, item);
  if (!t) return 'You no longer have that.';
  g.listings.push({ uid: g.nextUid++, item: t, price: Math.max(0.05, Math.round(price * 100) / 100), listedAt: g.hours });
  return null;
}

export function unlist(g: GameState, uid: number): void {
  const l = g.listings.find((x) => x.uid === uid);
  if (!l) return;
  g.listings = g.listings.filter((x) => x.uid !== uid);
  g.offers = g.offers.filter((o) => o.listingUid !== uid);
  giveItem(g, l.item);
}

export function setListingPrice(g: GameState, uid: number, price: number): void {
  const l = g.listings.find((x) => x.uid === uid);
  if (l) l.price = Math.max(0.05, Math.round(price * 100) / 100);
}

/** Value of one unit of a listing (a stack of sealed is priced per unit). */
export function unitValue(g: GameState, l: Listing): number {
  return l.item.kind === 'sealed' ? itemValue(g, { ...l.item, qty: 1 }) : itemValue(g, l.item);
}

/** People looking at this listing per hour. Cheap listings show up first in search; pricey ones less. */
export function buyerRate(g: GameState, l: Listing): number {
  const v = unitValue(g, l);
  const x = l.price / Math.max(0.01, v);
  const demand = x <= 0.9 ? 2 : x <= 1 ? 2 - (x - 0.9) * 8 : Math.max(0.3, 1.2 - (x - 1) * 1.8);
  const pop = l.item.kind === 'sealed' ? (l.item.sealed === 'pack' ? 1.6 : 1.3) : l.item.s.slab ? 0.9 : v < 1 ? 0.45 : v < 5 ? 0.8 : 1;
  return 0.25 * demand * pop * tier(g).buyers * followerBoost(g) * eventBuyers(g);
}

/** Rough "sells in" estimate for the listing screen. */
export function sellEstimate(g: GameState, l: Listing): string {
  const x = l.price / Math.max(0.01, unitValue(g, l));
  const pBuy = Math.max(0, Math.min(1, (BUYER_MAX[1] - x) / (BUYER_MAX[1] - BUYER_MAX[0])));
  const perDay = buyerRate(g, l) * DAY_HOURS * pBuy;
  if (perDay < 0.05) return x > 1.2 ? 'too pricey — expect offers, not sales' : 'very unlikely to sell';
  const days = 1 / perDay;
  return days < 0.5 ? 'sells within hours' : days < 1.5 ? 'sells in about a day' : days < 7 ? `sells in ~${Math.round(days)} days` : 'slow seller';
}

/** What you get after shipping. */
export function netFor(g: GameState, item: Item, price: number): number {
  return price - price * feeRate(g) - shipCost(item, price);
}

function sell(g: GameState, l: Listing, price: number, buyer: string, qty = 1): void {
  const sold: Item = l.item.kind === 'sealed' ? { ...l.item, qty } : l.item;
  const gross = price * qty;
  const net = gross - gross * feeRate(g) - shipCost(sold, price);
  earn(g, net);
  g.stats.sold += net;
  soldFlow(g, sold);
  if (l.item.kind === 'sealed' && l.item.qty > qty) l.item.qty -= qty;
  else {
    g.listings = g.listings.filter((x) => x.uid !== l.uid);
    g.offers = g.offers.filter((o) => o.listingUid !== l.uid);
  }
  g.pendingFeedback.push({ at: g.hours + DAY_HOURS * between(1.5, 3.5), buyer, item: itemName(sold) });
  if (random() < 0.3) addFollowers(g, 1);
  log(g, 'sale', `💸 ${buyer} bought ${itemName(sold)} for ${fmt(gross)} — ${fmt(net)} after shipping.`, net);
}

/** Selling pushes that product's price down for a few days (market depth). */
export function soldFlow(g: GameState, it: Item, share = 1): void {
  if (it.kind === 'sealed') addFlow(g, `s:${it.set}`, boxUnits(it.set, it.sealed, it.qty) * share);
  else addFlow(g, `c:${it.s.cardId}`, share);
}

/** Buyers come by; they buy at your price or send you an offer. */
export function sellingTick(g: GameState, step: number): void {
  for (const l of [...g.listings]) {
    if (random() >= buyerRate(g, l) * step) continue;
    if (!g.listings.includes(l)) continue;
    const v = unitValue(g, l);
    const buyer = pick(BUYER_NAMES);
    const max = v * between(...BUYER_MAX);
    if (l.price <= max) {
      const qty = l.item.kind === 'sealed' && l.item.sealed === 'pack' ? Math.min(l.item.qty, 1 + Math.floor(random() * 3)) : 1;
      sell(g, l, l.price, buyer, qty);
    } else if (!g.offers.some((o) => o.listingUid === l.uid) && random() < 0.6) {
      const amount = Math.round(Math.min(l.price * between(0.8, 0.95), max * between(0.88, 1)) * 100) / 100;
      if (amount < l.price * 0.6) continue;
      g.offers.push({ id: nextId(), listingUid: l.uid, buyer, amount, max, expires: g.hours + DAY_HOURS });
      log(g, 'info', `✉️ ${buyer} offered ${fmt(amount)} for your ${itemName(l.item.kind === 'sealed' ? { ...l.item, qty: 1 } : l.item)} (listed at ${fmt(l.price)}).`);
    }
  }
  g.offers = g.offers.filter((o) => o.expires > g.hours && g.listings.some((l) => l.uid === o.listingUid));
}

export function acceptOffer(g: GameState, id: number): string | null {
  const o = g.offers.find((x) => x.id === id);
  const l = o && g.listings.find((x) => x.uid === o.listingUid);
  if (!o || !l) return 'That offer is gone.';
  g.offers = g.offers.filter((x) => x.id !== id);
  sell(g, l, o.amount, o.buyer);
  return null;
}

export function declineOffer(g: GameState, id: number): void {
  g.offers = g.offers.filter((x) => x.id !== id);
}

/** Counter a buyer's offer. They take it if it's within their budget, maybe meet you halfway once, or walk. */
export function counterOffer(g: GameState, id: number, amount: number): { result: 'sold' | 'countered' | 'walked'; text: string } {
  const o = g.offers.find((x) => x.id === id) as BuyerOffer | undefined;
  const l = o && g.listings.find((x) => x.uid === o.listingUid);
  if (!o || !l) return { result: 'walked', text: 'That offer is gone.' };
  if (amount <= o.max) {
    g.offers = g.offers.filter((x) => x.id !== id);
    sell(g, l, amount, o.buyer);
    return { result: 'sold', text: `${o.buyer} accepted ${fmt(amount)}!` };
  }
  if (!o.countered && random() < 0.55) {
    o.amount = Math.round(Math.min(o.max, (o.amount + amount) / 2) * 100) / 100;
    o.countered = true;
    return { result: 'countered', text: `${o.buyer}: "Can't do ${fmt(amount)}. Meet me at ${fmt(o.amount)}?"` };
  }
  g.offers = g.offers.filter((x) => x.id !== id);
  return { result: 'walked', text: `${o.buyer}: "Too much for me, I'll pass."` };
}

/** What a store's buylist pays you on the spot for singles (raw or slabbed). */
export const BUYLIST_RATE = 0.5;

export function sellToBuylist(g: GameState, item: Item): number {
  const t = takeItem(g, item);
  if (!t) return 0;
  const v = itemValue(g, t) * BUYLIST_RATE;
  // The store resells it, so it still adds a little supply.
  soldFlow(g, t, 0.5);
  earn(g, v);
  g.stats.sold += v;
  log(g, 'sale', `🏪 Sold ${itemName(t)} to a store buylist for ${fmt(v)}.`, v);
  return v;
}

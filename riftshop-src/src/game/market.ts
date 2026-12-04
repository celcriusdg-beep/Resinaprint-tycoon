import { CARD_BY_ID, CARDS, SETS, type SetId } from '../data/cards';
import { DAY_HOURS, addFlow, fmt, productValue, rawValue, sealedValue, shopPrice } from './economy';
import { boxUnits, inPrint } from './cycles';
import { random } from './rng';
import { tier } from './reputation';
import type { CartLine, GameState, Order, Product, SealedKind, Single } from './types';
import { addCard, addSealed, earn, log, nextId, notify, singleName, sealedName, spend } from './sim';
import { activeEvent } from './events';

// The marketplace website: sellers, what they list today, your cart and your orders.

export type SellerType = 'store' | 'reseller' | 'private' | 'b2b';

export interface Seller {
  id: string;
  name: string;
  type: SellerType;
  /** Feedback %, shown on the site. */
  rating: number;
  sales: number;
  ship: number;
  /** Free shipping from this order total (stores). */
  freeShip?: number;
  /** Delivery time in hours (a day is 12 hours). */
  hours: [number, number];
  /** Chance a package never arrives. */
  risk: number;
  /** Chance you get your money back when it doesn't. */
  refund: number;
  /** B2B: minimum boxes per order (a case counts as 6). */
  minBoxes?: number;
  /** Price factor range for sealed and for singles, relative to market. */
  sealedMult: [number, number];
  singlesMult?: [number, number];
  /** Lists graded slabs. */
  slabs?: boolean;
  blurb: string;
}

export const SELLERS: Seller[] = [
  { id: 'riftside', name: 'Riftside Games', type: 'store', rating: 99.8, sales: 18_400, ship: 4.99, freeShip: 100, hours: [3, 6], risk: 0.002, refund: 1, sealedMult: [1, 1.06], singlesMult: [1.08, 1.22], blurb: 'Local game store with a webshop. Sells at MSRP — when there is stock.' },
  { id: 'portal', name: 'Portal Hobby', type: 'store', rating: 99.9, sales: 52_100, ship: 5.99, freeShip: 150, hours: [1, 3], risk: 0.001, refund: 1, sealedMult: [1.03, 1.1], singlesMult: [1.12, 1.28], blurb: 'Big online hobby store. Fast shipping, rarely the cheapest.' },
  { id: 'nexus', name: 'Nexus Cards', type: 'store', rating: 99.5, sales: 7_900, ship: 3.99, freeShip: 75, hours: [3, 8], risk: 0.004, refund: 1, sealedMult: [0.98, 1.06], singlesMult: [1.05, 1.18], blurb: 'Card shop. Good singles prices.' },
  { id: 'flipzone', name: 'FlipZone', type: 'reseller', rating: 97.8, sales: 3_200, ship: 6.5, hours: [4, 10], risk: 0.01, refund: 0.9, sealedMult: [0.92, 1.22], singlesMult: [0.95, 1.15], slabs: true, blurb: 'Reseller. Sometimes a steal, sometimes a scalper.' },
  { id: 'slabking', name: 'SlabKing', type: 'reseller', rating: 98.9, sales: 1_450, ship: 8, hours: [6, 12], risk: 0.006, refund: 0.95, sealedMult: [1.05, 1.2], singlesMult: [1, 1.2], slabs: true, blurb: 'Graded cards specialist: PSA and Beckett slabs.' },
  { id: 'mike', name: 'mike_collects', type: 'private', rating: 100, sales: 12, ship: 3.5, hours: [4, 10], risk: 0.02, refund: 0.75, sealedMult: [0.8, 0.95], singlesMult: [0.8, 0.98], blurb: 'Private seller clearing out his collection.' },
  { id: 'jinx', name: 'jinx4life', type: 'private', rating: 96.1, sales: 77, ship: 2.9, hours: [6, 16], risk: 0.035, refund: 0.65, sealedMult: [0.82, 1], singlesMult: [0.78, 0.95], blurb: 'Private seller. Cheap, ships when they feel like it.' },
  { id: 'pete', name: 'pullrate_pete', type: 'private', rating: 91.4, sales: 23, ship: 3.2, hours: [8, 20], risk: 0.07, refund: 0.5, sealedMult: [0.75, 0.9], singlesMult: [0.72, 0.9], blurb: 'Too-good-to-be-true prices. Some buyers never got their stuff.' },
  { id: 'arcane', name: 'Arcane Distribution', type: 'b2b', rating: 99.6, sales: 2_300, ship: 0, hours: [6, 12], risk: 0.001, refund: 1, minBoxes: 6, sealedMult: [1, 1], blurb: 'Wholesaler (B2B). Business accounts only, minimum 6 boxes per order.' },
  { id: 'bandle', name: 'Bandle Wholesale', type: 'b2b', rating: 99.2, sales: 980, ship: 0, hours: [8, 16], risk: 0.003, refund: 1, minBoxes: 12, sealedMult: [0.96, 0.96], blurb: 'Wholesaler (B2B). Cheapest boxes around, minimum 12 boxes per order.' },
];

export const SELLER_BY_ID: Record<string, Seller> = Object.fromEntries(SELLERS.map((s) => [s.id, s]));

/** Same answer all day, different tomorrow: what each seller has and at what price. */
function roll(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const ch of parts.join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h += 0x6d2b79f5;
  let t = h;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const lerp = (r: [number, number], x: number) => r[0] + (r[1] - r[0]) * x;

export function productKey(p: Product): string {
  if (p.kind === 'sealed') return `${p.set}:${p.sealed}`;
  return `${p.cardId}:${p.foil ? 'f' : 'n'}${p.grade ? `:${p.grade.company}${p.grade.grade}${p.grade.black ? 'B' : ''}` : ''}`;
}

export function productName(p: Product, qty = 1): string {
  if (p.kind === 'sealed') return sealedName(p.set, p.sealed, qty);
  const g = p.grade;
  return `${qty > 1 ? `${qty}× ` : ''}${singleName({ cardId: p.cardId, foil: p.foil })}${g ? ` · ${g.company === 'PSA' ? 'PSA' : 'BGS'} ${g.black ? '10 Black Label' : g.grade}` : ''}`;
}

export interface WebOffer {
  seller: Seller;
  product: Product;
  price: number;
  stock: number;
}

function msrp(set: SetId, kind: SealedKind): number {
  const s = SETS[set];
  return kind === 'pack' ? s.msrpPack : kind === 'box' ? s.msrpBox : s.msrpBox * s.perCase;
}

/**
 * B2B price per unit: about 82% of today's market (distributors follow the market too), never under 60% of MSRP.
 * Only for sets still in print, and only up to your weekly allocation (see wholesaleLeft).
 */
export function wholesale(g: GameState, set: SetId, kind: SealedKind): number {
  const box = Math.max(SETS[set].msrpBox * 0.6, sealedValue(g, set, 'box') * 0.82);
  return kind === 'case' ? box * SETS[set].perCase * 0.97 : box;
}

function week(g: GameState): number {
  return Math.floor((g.day - 1) / 7);
}

/** Wholesale boxes you may still buy this week (cases count as their boxes). */
export function wholesaleLeft(g: GameState): number {
  const used = g.wholesaleWeek && g.wholesaleWeek.week === week(g) ? g.wholesaleWeek.boxes : 0;
  return Math.max(0, tier(g).allocation - used);
}

/** Days until the weekly wholesale allocation resets. */
export function allocationResetsIn(g: GameState): number {
  return 7 - ((g.day - 1) % 7);
}

/** Everyone selling this sealed product today, cheapest first. */
export function sealedOffers(g: GameState, set: SetId, kind: SealedKind): WebOffer[] {
  const out: WebOffer[] = [];
  const mkt = sealedValue(g, set, kind);
  const hot = mkt > msrp(set, kind) * 1.15; // stores sell out when a set trades over MSRP
  for (const s of SELLERS) {
    const r = (k: string) => roll(g.day, s.id, set, kind, k);
    let avail = 0;
    let price = 0;
    let stock = 0;
    if (s.type === 'b2b') {
      if (kind === 'pack' || !inPrint(g, set)) continue;
      avail = 1;
      price = wholesale(g, set, kind) * s.sealedMult[0];
      stock = 99;
    } else if (s.type === 'store') {
      avail = ({ pack: 0.9, box: 0.85, case: 0.35 } as const)[kind] * (hot ? 0.3 : 1) * (inPrint(g, set) ? 1 : 0.25);
      price = Math.max(msrp(set, kind), mkt * 0.97) * lerp(s.sealedMult, r('p'));
      stock = kind === 'pack' ? 12 + Math.floor(r('s') * 36) : kind === 'box' ? 1 + Math.floor(r('s') * 8) : 1 + Math.floor(r('s') * 2);
    } else {
      avail = s.type === 'reseller' ? ({ pack: 0.5, box: 0.7, case: 0.3 } as const)[kind] : ({ pack: 0.3, box: 0.25, case: 0 } as const)[kind];
      price = mkt * lerp(s.sealedMult, r('p'));
      stock = kind === 'pack' ? 2 + Math.floor(r('s') * 14) : 1 + Math.floor(r('s') * (s.type === 'reseller' ? 5 : 2));
    }
    if (r('a') >= avail) continue;
    stock -= g.bought[`${s.id}|${set}:${kind}`] ?? 0;
    if (stock <= 0) continue;
    out.push({ seller: s, product: { kind: 'sealed', set, sealed: kind }, price: shopPrice(price), stock });
  }
  return out.sort((a, b) => a.price - b.price);
}

const GRADES: { company: 'PSA' | 'BGS'; grade: number; black?: boolean; chance: number }[] = [
  { company: 'PSA', grade: 10, chance: 0.45 },
  { company: 'PSA', grade: 9, chance: 0.45 },
  { company: 'BGS', grade: 9.5, chance: 0.3 },
  { company: 'BGS', grade: 10, chance: 0.08 },
  { company: 'BGS', grade: 10, black: true, chance: 0.02 },
];

/** Everyone selling this card today (raw, and graded at the slab sellers), cheapest first. */
export function singleOffers(g: GameState, cardId: string, foil: boolean): WebOffer[] {
  const c = CARD_BY_ID[cardId];
  const raw = rawValue(g, cardId, foil);
  const out: WebOffer[] = [];
  for (const s of SELLERS) {
    if (!s.singlesMult) continue;
    const r = (k: string) => roll(g.day, s.id, cardId, foil ? 'f' : 'n', k);
    const avail = s.type === 'store' ? (raw > 50 ? 0.45 : 0.85) : s.type === 'private' ? 0.3 : s.id === 'slabking' ? 0.15 : 0.5;
    if (r('a') < avail) {
      const p: Product = { kind: 'single', cardId, foil };
      const stock = (s.type === 'private' ? 1 : 1 + Math.floor(r('s') * (raw > 20 ? 2 : 5))) - (g.bought[`${s.id}|${productKey(p)}`] ?? 0);
      if (stock > 0) out.push({ seller: s, product: p, price: shopPrice(Math.max(0.25, raw * lerp(s.singlesMult, r('p')))), stock });
    }
    if (s.slabs && raw >= 8 && (c.kind !== 'std' || c.rarity === 'Epic' || raw >= 15)) {
      for (const gr of GRADES) {
        if (gr.black && raw < 30) continue;
        if (r(`g${gr.company}${gr.grade}${gr.black ? 'B' : ''}`) >= gr.chance * (s.id === 'slabking' ? 1 : 0.4)) continue;
        const p: Product = { kind: 'single', cardId, foil, grade: { company: gr.company, grade: gr.grade, black: gr.black } };
        if (g.bought[`${s.id}|${productKey(p)}`]) continue;
        out.push({ seller: s, product: p, price: shopPrice(productValue(g, p) * lerp([0.95, 1.2], r(`gp${gr.company}${gr.grade}`))), stock: 1 });
      }
    }
  }
  return out.sort((a, b) => a.price - b.price);
}

/** Today's cheapest listing per card (for browsing), only cards worth at least `min`. */
export function bestSingleDeals(g: GameState, min = 3, limit = 30): WebOffer[] {
  const out: WebOffer[] = [];
  for (const c of CARDS) {
    if (c.price < min * 0.5) continue;
    const foil = c.kind !== 'std';
    if (rawValue(g, c.id, foil) < min) continue;
    const o = singleOffers(g, c.id, foil).find((x) => x.product.kind === 'single' && !x.product.grade);
    if (o && o.price < rawValue(g, c.id, foil) * 0.92) out.push(o);
  }
  return out.sort((a, b) => a.price / productValue(g, a.product) - b.price / productValue(g, b.product)).slice(0, limit);
}

// ── Cart ────────────────────────────────────────────────────────────────

export function inCart(g: GameState, sellerId: string, p: Product): number {
  return g.cart.filter((l) => l.sellerId === sellerId && productKey(l.product) === productKey(p)).reduce((n, l) => n + l.qty, 0);
}

export function addToCart(g: GameState, o: WebOffer, qty: number): string | null {
  if (o.seller.type === 'b2b' && !tier(g).b2b) return 'Wholesalers only sell to business accounts — you need Pro seller status.';
  const have = inCart(g, o.seller.id, o.product);
  if (have + qty > o.stock) return `Only ${o.stock} in stock.`;
  const line = g.cart.find((l) => l.sellerId === o.seller.id && productKey(l.product) === productKey(o.product));
  if (line) {
    line.qty += qty;
    line.price = o.price;
  } else g.cart.push({ sellerId: o.seller.id, product: o.product, qty, price: o.price });
  return null;
}

export function removeFromCart(g: GameState, i: number): void {
  g.cart.splice(i, 1);
}

export function shippingFor(sellerId: string, lines: CartLine[]): number {
  const s = SELLER_BY_ID[sellerId];
  const sub = lines.reduce((n, l) => n + l.price * l.qty, 0);
  return s.freeShip && sub >= s.freeShip ? 0 : s.ship;
}

export function cartTotal(g: GameState): { items: number; shipping: number; total: number; bySeller: Record<string, CartLine[]> } {
  const bySeller: Record<string, CartLine[]> = {};
  for (const l of g.cart) (bySeller[l.sellerId] ??= []).push(l);
  let items = 0, shipping = 0;
  for (const [id, lines] of Object.entries(bySeller)) {
    items += lines.reduce((n, l) => n + l.price * l.qty, 0);
    shipping += shippingFor(id, lines);
  }
  return { items, shipping, total: items + shipping, bySeller };
}

function boxesIn(lines: CartLine[]): number {
  return lines.reduce((n, l) => n + (l.product.kind === 'sealed' && l.product.sealed !== 'pack' ? boxUnits(l.product.set, l.product.sealed, l.qty) : 0), 0);
}

/** Pay for everything in the cart: one order (and one shipping fee) per seller. */
export function checkout(g: GameState): string | null {
  if (!g.cart.length) return 'Your cart is empty.';
  const t = cartTotal(g);
  for (const [id, lines] of Object.entries(t.bySeller)) {
    const s = SELLER_BY_ID[id];
    if (s.minBoxes && boxesIn(lines) < s.minBoxes) return `${s.name} has a minimum order of ${s.minBoxes} boxes (a case counts as its boxes).`;
  }
  const b2bBoxes = Object.entries(t.bySeller).reduce((n, [id, lines]) => n + (SELLER_BY_ID[id].type === 'b2b' ? boxesIn(lines) : 0), 0);
  if (b2bBoxes > wholesaleLeft(g)) return `Your wholesale allocation has ${wholesaleLeft(g)} boxes left this week (resets in ${allocationResetsIn(g)} day${allocationResetsIn(g) > 1 ? 's' : ''}). Better feedback raises it.`;
  if (g.cash < t.total) return 'Not enough cash for this order.';
  const delay = activeEvent(g)?.id === 'delays' ? 6 + random() * 6 : 0;
  for (const [id, lines] of Object.entries(t.bySeller)) {
    const s = SELLER_BY_ID[id];
    const ship = shippingFor(id, lines);
    const paid = lines.reduce((n, l) => n + l.price * l.qty, 0) + ship;
    spend(g, paid);
    let hours = s.hours[0] + random() * (s.hours[1] - s.hours[0]) + delay;
    if (s.type === 'private' && random() < 0.15) hours += 4 + random() * 6; // shipped late
    const scam = activeEvent(g)?.id === 'scams' && s.type === 'private' ? 3 : 1;
    const o: Order = { id: nextId(), sellerId: id, lines: lines.map((l) => ({ ...l })), paid, shipping: ship, placedAt: g.hours, arriveAt: g.hours + hours, lost: random() < s.risk * scam, status: 'shipping' };
    g.orders.unshift(o);
    for (const l of lines) {
      g.bought[`${id}|${productKey(l.product)}`] = (g.bought[`${id}|${productKey(l.product)}`] ?? 0) + l.qty;
      // Buying up stock pushes the price up (wholesale comes from the distributor, not the market).
      if (s.type !== 'b2b') addFlow(g, l.product.kind === 'sealed' ? `s:${l.product.set}` : `c:${l.product.cardId}`, -(l.product.kind === 'sealed' ? boxUnits(l.product.set, l.product.sealed, l.qty) : l.qty));
    }
    if (s.type === 'b2b') {
      const w = week(g);
      g.wholesaleWeek = { week: w, boxes: (g.wholesaleWeek?.week === w ? g.wholesaleWeek.boxes : 0) + boxesIn(lines) };
    }
    g.stats.bought += paid;
    log(g, 'buy', `🛒 Ordered from ${s.name}: ${lines.map((l) => productName(l.product, l.qty)).join(', ')} — ${fmt(paid)}.`, paid);
  }
  g.cart = [];
  return null;
}

function deliver(g: GameState, o: Order): void {
  for (const l of o.lines) {
    const p = l.product;
    if (p.kind === 'sealed') addSealed(g, `${p.set}:${p.sealed}`, l.qty);
    else if (p.grade) {
      for (let i = 0; i < l.qty; i++) {
        const sub = p.grade.company === 'BGS' ? (p.grade.black ? { centering: 10, corners: 10, edges: 10, surface: 10 } : { centering: p.grade.grade, corners: p.grade.grade, edges: Math.max(8, p.grade.grade - 0.5), surface: p.grade.grade }) : undefined;
        const s: Single = { uid: g.nextUid++, cardId: p.cardId, foil: p.foil, slab: { company: p.grade.company, grade: p.grade.grade, black: p.grade.black, sub, cert: 10_000_000 + Math.floor(random() * 80_000_000) } };
        g.slabs.push(s);
      }
    } else addCard(g, p.cardId, p.foil, l.qty);
  }
}

/** Packages arrive (or don't). */
export function ordersTick(g: GameState): void {
  for (const o of g.orders) {
    const s = SELLER_BY_ID[o.sellerId];
    if (o.status === 'shipping' && o.arriveAt <= g.hours) {
      if (o.lost) {
        o.status = 'lost';
        o.caseAt = g.hours + DAY_HOURS;
        notify(g, '📭', 'Package missing', `Your order from ${s.name} (${fmt(o.paid)}) should have arrived by now. You opened a case with the marketplace — they decide within a day.`);
        log(g, 'bad', `📭 Your package from ${s.name} never showed up. Case opened.`);
      } else {
        o.status = 'delivered';
        deliver(g, o);
        log(g, 'buy', `📦 Package from ${s.name} arrived: ${o.lines.map((l) => productName(l.product, l.qty)).join(', ')}.`);
      }
    } else if (o.status === 'lost' && o.caseAt && o.caseAt <= g.hours) {
      if (random() < s.refund) {
        o.status = 'refunded';
        earn(g, o.paid);
        notify(g, '✅', 'Case won', `The marketplace refunded your ${fmt(o.paid)} for the missing order from ${s.name}.`);
      } else {
        o.status = 'gone';
        notify(g, '❌', 'Case lost', `${s.name} claims they shipped it and the marketplace sided with them. ${fmt(o.paid)} gone. Private sellers with low ratings are a risk!`);
      }
    }
  }
  // Keep the order history short.
  const done = g.orders.filter((o) => o.status !== 'shipping' && o.status !== 'lost');
  if (done.length > 30) {
    const drop = new Set(done.slice(30).map((o) => o.id));
    g.orders = g.orders.filter((o) => !drop.has(o.id));
  }
}

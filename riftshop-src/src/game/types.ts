import type { GameId, SetId } from '../data/cards';

export type SealedKind = 'pack' | 'box' | 'case';
export type SealedKey = `${SetId}:${SealedKind}`;
export type Company = 'PSA' | 'BGS';

/** A graded card's slab. PSA grades whole numbers; Beckett (BGS) half grades with four subgrades. */
export interface Slab {
  company: Company;
  grade: number;
  sub?: { centering: number; corners: number; edges: number; surface: number };
  /** BGS Black Label: a 10 with four 10 subgrades. */
  black?: boolean;
  cert: number;
}

/** One physical single: raw copies use uid 0 (they live as counts in the binder); slabs have their own uid. */
export interface Single {
  uid: number;
  cardId: string;
  foil: boolean;
  slab?: Slab;
}

/** Something that can be bought, sold or traded. */
export type Item =
  | { kind: 'single'; s: Single }
  | { kind: 'sealed'; set: SetId; sealed: SealedKind; qty: number };

export interface GradingJob {
  uid: number;
  cardId: string;
  foil: boolean;
  company: Company;
  tier: string;
  readyAt: number; // game hours
  sentAt: number;
}

export interface FeedItem {
  id: number;
  t: number;
  kind: 'sale' | 'buy' | 'trade' | 'info' | 'bad' | 'hit';
  text: string;
  amount?: number;
}

export type CyclePhase = 'crash' | 'cool' | 'normal' | 'hot' | 'boom';
export interface MarketCycle {
  phase: CyclePhase;
  /** Current price multiplier; moves towards the phase's target a bit each day. */
  mult: number;
  /** Day the phase ends. */
  until: number;
}

export interface Spike {
  champion: string;
  factor: number;
  until: number; // day
}

export interface Notice {
  icon: string;
  title: string;
  text: string;
}

// ── Buying online ───────────────────────────────────────────────────────

/** What a seller lists: sealed product, or a single card (raw or graded). */
export type Product =
  | { kind: 'sealed'; set: SetId; sealed: SealedKind }
  | { kind: 'single'; cardId: string; foil: boolean; grade?: { company: Company; grade: number; black?: boolean } };

export interface CartLine {
  sellerId: string;
  product: Product;
  qty: number;
  price: number;
}

export interface Order {
  id: number;
  sellerId: string;
  lines: CartLine[];
  paid: number;
  shipping: number;
  placedAt: number;
  arriveAt: number;
  /** Decided when ordered: the package never shows up. */
  lost: boolean;
  status: 'shipping' | 'delivered' | 'lost' | 'refunded' | 'gone';
  /** When a lost-package case is decided. */
  caseAt?: number;
}

// ── Selling ─────────────────────────────────────────────────────────────

export interface Listing {
  uid: number;
  item: Item;
  price: number;
  listedAt: number;
}

export interface BuyerOffer {
  id: number;
  listingUid: number;
  buyer: string;
  amount: number;
  /** The most this buyer will pay (hidden). */
  max: number;
  /** A counter was already made once. */
  countered?: boolean;
  expires: number;
}

/** Feedback that will arrive once a buyer gets their package. */
export interface PendingFeedback {
  at: number;
  buyer: string;
  item: string;
}

// ── Trading ─────────────────────────────────────────────────────────────

export type TraderStyle = 'casual' | 'fair' | 'collector' | 'shark';

export interface Trader {
  id: number;
  name: string;
  style: TraderStyle;
  /** Their own feedback score (flavour). */
  rating: number;
  have: Single[];
  /** Cards they're hunting for (card ids). */
  wants: string[];
  /** Also want anything from this champion / of this kind. */
  wantsTag?: string;
  /** How much more they value cards on their want list (×). */
  wantMult: number;
  /** How good the trade must look to them (1 = even). */
  threshold: number;
  /** Declines left before they stop answering today. */
  patience: number;
  note: string;
  expiresDay: number;
}

/** A trade someone proposes to you. */
export interface TradeOffer {
  id: number;
  name: string;
  style: TraderStyle;
  give: Single[];
  /** What they want from you (raw copies by card id/foil, or a slab uid). */
  want: Single[];
  cash: number; // + they add cash, − they ask cash
  expires: number;
  text: string;
}

// ── Meetups (in person) ────────────────────────────────────────────────

export type VisitorKind = 'buyer' | 'seller' | 'trader';

export interface Visitor {
  id: number;
  name: string;
  kind: VisitorKind;
  /** buyer: one of your things; seller: what they sell; trader: what they give. */
  item: Item;
  /** trader: what they want from you. */
  want?: Single;
  /** The price they offer / ask right now. */
  offer: number;
  /** buyer: their max; seller: their lowest. */
  limit: number;
  round: number;
  line: string;
  done?: 'deal' | 'walked' | 'passed';
}

export interface Meetup {
  kind: 'night' | 'fair';
  day: number;
  visitors: Visitor[];
  index: number;
  earned: number;
  spent: number;
  deals: number;
}

// ── Game state ──────────────────────────────────────────────────────────

export interface GameState {
  version: number;
  cash: number;
  /** Hours since day 1 (12 "awake" hours per day). */
  hours: number;
  day: number;
  /** Your seller feedback. */
  feedback: { pos: number; neg: number };
  followers: number;
  /** Sealed product you own. */
  sealed: Partial<Record<SealedKey, number>>;
  /** Raw singles: cardId -> [normal, foil]. */
  cards: Record<string, [number, number]>;
  seen: Record<string, 1>;
  slabs: Single[];
  grading: GradingJob[];
  cart: CartLine[];
  orders: Order[];
  /** Units bought today per seller listing (stock goes down). */
  bought: Record<string, number>;
  listings: Listing[];
  offers: BuyerOffer[];
  pendingFeedback: PendingFeedback[];
  traders: Trader[];
  tradeInbox: TradeOffer[];
  meetup: Meetup | null;
  /** Meetup days already attended. */
  attended: number[];
  /** Seeds each card's daily price drift (see economy.cardDrift). */
  marketSeed: number;
  market: { card: Record<string, number>; sealed: Partial<Record<SetId, number>>; spike: Spike | null };
  hype: Partial<Record<SetId, number>>;
  /**
   * Market depth: your own recent selling (+) and buying (−) per product, as a log price impact.
   * Keys: `c:<cardId>` and `s:<set>`. Fades 30% a day. Price × e^−flow.
   */
  flow: Record<string, number>;
  /** Each game's market mood (booms and crashes). */
  cycle: Partial<Record<GameId, MarketCycle>>;
  /** Sets that went out of print during the game (no more wholesale; sealed slowly climbs). */
  oop: SetId[];
  /** Old sets that were reprinted (back in print). */
  reprinted: SetId[];
  /** Single-card price moves for a whole set (reprints etc.), fading back to 1. */
  cardHype: Partial<Record<SetId, number>>;
  /** Wholesale boxes bought this week (weekly allocation). */
  wholesaleWeek: { week: number; boxes: number };
  event: { id: string; until: number; text: string } | null;
  release: { set: SetId; day: number } | null;
  preorders: { set: SetId; sealed: SealedKind; qty: number }[];
  raffle: import('./extras').Raffle | null;
  feed: FeedItem[];
  notices: Notice[];
  /** Grades that came back and have not been revealed yet. */
  reveals: number[];
  history: { day: number; worth: number }[];
  nextUid: number;
  stats: { packsOpened: number; sold: number; bought: number; trades: number; profit: number; bestPull: { cardId: string; foil: boolean; value: number } | null };
  savedAt: number;
}

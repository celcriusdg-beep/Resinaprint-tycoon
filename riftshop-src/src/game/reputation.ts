import type { GameState } from './types';
import { log } from './sim';
import { random } from './rng';

// Your seller feedback (like Cardmarket / eBay) and your followers.

export interface Tier {
  id: 'new' | 'trusted' | 'pro' | 'top';
  name: string;
  icon: string;
  /** Positive feedback needed. */
  min: number;
  /** Positive % needed. */
  pct: number;
  /** Online listings you can have up at once. */
  listings: number;
  /** How many more buyers look at your listings. */
  buyers: number;
  /** Traders are a bit more willing to deal with a reputable seller. */
  trade: number;
  /** Wholesalers (B2B) will open an account for you. */
  b2b: boolean;
  /** Pre-order limit per launch (boxes). */
  preorders: number;
  /** Wholesale boxes you may buy per week (a case counts as its boxes). */
  allocation: number;
}

export const TIERS: Tier[] = [
  { id: 'new', name: 'New seller', icon: '🌱', min: 0, pct: 0, listings: 12, buyers: 0.75, trade: 0, b2b: false, preorders: 2, allocation: 0 },
  { id: 'trusted', name: 'Trusted seller', icon: '✅', min: 25, pct: 95, listings: 30, buyers: 1, trade: 0.03, b2b: false, preorders: 4, allocation: 0 },
  { id: 'pro', name: 'Pro seller', icon: '⭐', min: 100, pct: 97, listings: 80, buyers: 1.25, trade: 0.05, b2b: true, preorders: 8, allocation: 24 },
  { id: 'top', name: 'Top seller', icon: '👑', min: 400, pct: 98, listings: 200, buyers: 1.5, trade: 0.08, b2b: true, preorders: 16, allocation: 60 },
];

export function ratingPct(g: GameState): number {
  const n = g.feedback.pos + g.feedback.neg;
  return n ? (g.feedback.pos / n) * 100 : 100;
}

export function tier(g: GameState): Tier {
  const pct = ratingPct(g);
  return [...TIERS].reverse().find((t) => g.feedback.pos >= t.min && pct >= t.pct) ?? TIERS[0];
}

export function nextTier(g: GameState): Tier | null {
  const i = TIERS.indexOf(tier(g));
  return TIERS[i + 1] ?? null;
}

/** Followers make your listings a little more visible (diminishing). */
export function followerBoost(g: GameState): number {
  return 1 + Math.log10(1 + g.followers / 100) * 0.25;
}

export function addFeedback(g: GameState, positive: boolean, who: string, why: string): void {
  if (positive) g.feedback.pos++;
  else g.feedback.neg++;
  const before = tier(g);
  if (!positive) log(g, 'bad', `👎 ${who} left negative feedback: ${why}`);
  const after = tier(g);
  if (after !== before && positive) log(g, 'hit', `${after.icon} You're now a ${after.name}!`);
}

/** Feedback from online buyers arrives a couple of days after the sale. */
export function feedbackTick(g: GameState): void {
  const due = g.pendingFeedback.filter((f) => f.at <= g.hours);
  if (!due.length) return;
  g.pendingFeedback = g.pendingFeedback.filter((f) => f.at > g.hours);
  for (const f of due) {
    const r = random();
    if (r < 0.025) addFeedback(g, false, f.buyer, random() < 0.5 ? `"${f.item}" arrived damaged.` : 'took ages to arrive.');
    else if (r < 0.3) continue; // about a third of buyers never leave feedback
    else {
      const before = tier(g);
      g.feedback.pos++;
      if (tier(g) !== before) log(g, 'hit', `${tier(g).icon} You're now a ${tier(g).name}!`);
    }
  }
}

export function addFollowers(g: GameState, n: number): void {
  g.followers = Math.max(0, Math.round(g.followers + n));
}

/** A few people find you every day; more if you're already big. */
export function growFollowers(g: GameState): void {
  addFollowers(g, 1 + random() * 2 + g.followers * 0.004);
}

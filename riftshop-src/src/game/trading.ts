import { CARD_BY_ID, GAMES, hasFoil, type Card, type GameId } from '../data/cards';
import { DAY_HOURS, cardsWorth as cardsInRange, fmt, rawValue, singleValue } from './economy';
import { between, pick, random, weighted } from './rng';
import { addFollowers, tier } from './reputation';
import type { GameState, Single, TradeOffer, Trader, TraderStyle } from './types';
import { earn, giveSingle, hotNames, log, nextId, ownedSingles, owns, singleName, spend, takeSingle } from './sim';

// Trading with other players: the trade board, and offers people send you.

const TRADER_NAMES = ['Luca', 'Sven', 'Noor', 'Femke', 'Jonas', 'Aylin', 'Milan', 'Sara', 'Daan', 'Lina', 'Bram', 'Yara', 'Teun', 'Iris', 'Mehmet', 'Lotte', 'Ruben', 'Zara'];

export const STYLES: Record<TraderStyle, { label: string; icon: string; want: number; unwanted: number; attach: number; threshold: number; patience: number; notes: string[] }> = {
  casual: { label: 'Casual player', icon: '🙂', want: 1.5, unwanted: 1, attach: 1, threshold: 0.82, patience: 3, notes: ['Just want to finish my deck!', 'Trading away doubles.', 'Open to offers 🙂'] },
  fair: { label: 'Fair trader', icon: '🤝', want: 1.35, unwanted: 0.97, attach: 1, threshold: 0.87, patience: 2, notes: ['Trades at market value, TCGplayer prices.', 'Fair trades only please.', 'Value for value.'] },
  collector: { label: 'Collector', icon: '🧐', want: 1.6, unwanted: 0.9, attach: 1.05, threshold: 0.9, patience: 3, notes: ['Hunting alt arts and overnumbered.', 'Will pay up for my want list!', 'Completing my master set.'] },
  shark: { label: 'Shark', icon: '🦈', want: 1.25, unwanted: 0.85, attach: 1.05, threshold: 1.02, patience: 2, notes: ['Only trading up.', 'Lowballs = instant block.', 'I know what my cards are worth.'] },
};

const LEGENDS = (game: GameId) => hotNames(game);

function randomSingle(g: GameState, min: number, max: number, game?: GameId): Single {
  const c: Card = pick(cardsInRange(g, min, max, game));
  return { uid: 0, cardId: c.id, foil: c.kind !== 'std' || (c.rarity === 'Epic' && hasFoil(c) && random() < 0.2) };
}

function maybeSlab(g: GameState, s: Single): Single {
  if (rawValue(g, s.cardId, s.foil) < 10 || random() > 0.15) return s;
  const gr = weighted<[('PSA' | 'BGS'), number]>([[['PSA', 10], 3], [['PSA', 9], 4], [['BGS', 9.5], 3]]);
  return { ...s, uid: g.nextUid++, slab: { company: gr[0], grade: gr[1], cert: 20_000_000 + Math.floor(random() * 70_000_000), sub: gr[0] === 'BGS' ? { centering: 9.5, corners: 9.5, edges: 9.5, surface: 9.5 } : undefined } };
}

/** A fresh trade board: a handful of people with binders and want lists. */
export function refreshTraders(g: GameState): void {
  const owned = ownedSingles(g, 1);
  const names = [...TRADER_NAMES].sort(() => random() - 0.5);
  g.traders = Array.from({ length: 7 }, (_, i) => {
    const style = weighted<TraderStyle>([['casual', 35], ['fair', 30], ['collector', 20], ['shark', 15]]);
    // Each trader plays one game; lean towards the games you actually have cards of.
    const game = weighted<GameId>(GAMES.map((x) => [x.id, 1 + owned.filter((s) => CARD_BY_ID[s.cardId].game === x.id).length] as [GameId, number]));
    const mine = owned.filter((s) => CARD_BY_ID[s.cardId].game === game).map((s) => s.cardId);
    const have = Array.from({ length: 3 + Math.floor(random() * 4) }, () => maybeSlab(g, randomSingle(g, 2, style === 'collector' ? 250 : 80, game)));
    const wants = Array.from({ length: 6 + Math.floor(random() * 4) }, () =>
      mine.length && random() < 0.4 ? pick(mine) : randomSingle(g, 1, style === 'collector' ? 300 : 60, game).cardId);
    const t: Trader = {
      id: nextId(), name: names[i], style, rating: Math.round(between(94, 100) * 10) / 10,
      have, wants: [...new Set(wants)], wantsTag: game !== 'mtg' && random() < 0.3 ? pick(LEGENDS(game)) : undefined,
      wantMult: STYLES[style].want * between(0.85, 1.1), threshold: STYLES[style].threshold * between(0.95, 1.1),
      patience: STYLES[style].patience, note: pick(STYLES[style].notes), expiresDay: g.day + 2,
    };
    return t;
  });
}

export function wants(t: { wants: string[]; wantsTag?: string }, s: Single): boolean {
  return t.wants.includes(s.cardId) || (!!t.wantsTag && CARD_BY_ID[s.cardId].name.includes(t.wantsTag));
}

export interface TradeCheck {
  /** Market value of what you give / get (cash included). */
  give: number;
  get: number;
  /** How they value what they'd receive and lose. */
  receive: number;
  lose: number;
  /** How good it looks to them (1 = even). */
  ratio: number;
  chance: number;
}

/** How a trader sees your offer: they value cards on their want list more, other cards less. */
export function checkTrade(g: GameState, t: Trader, give: Single[], get: Single[], cash: number): TradeCheck {
  const st = STYLES[t.style];
  const receive = give.reduce((n, s) => n + singleValue(g, s) * (wants(t, s) ? t.wantMult : st.unwanted), 0) + Math.max(0, cash);
  const lose = get.reduce((n, s) => n + singleValue(g, s) * st.attach, 0) + Math.max(0, -cash);
  const ratio = receive / Math.max(0.01, lose);
  const thr = t.threshold - tier(g).trade;
  // From 14% under their bar (no chance) to 14% over it (sure yes): small lowballs often work.
  const chance = get.length === 0 && cash >= 0 ? 1 : Math.max(0, Math.min(1, (ratio - thr + 0.14) / 0.28));
  return {
    give: give.reduce((n, s) => n + singleValue(g, s), 0) + Math.max(0, cash),
    get: get.reduce((n, s) => n + singleValue(g, s), 0) + Math.max(0, -cash),
    receive, lose, ratio, chance,
  };
}

function execute(g: GameState, name: string, give: Single[], get: Single[], cash: number, t?: Trader): void {
  for (const s of give) takeSingle(g, s);
  for (const s of get) giveSingle(g, { ...s, uid: s.slab ? g.nextUid++ : 0 });
  if (cash > 0) spend(g, cash);
  if (cash < 0) earn(g, -cash);
  if (t) {
    for (const s of get) {
      const i = t.have.findIndex((x) => x.cardId === s.cardId && x.foil === s.foil && !!x.slab === !!s.slab);
      if (i >= 0) t.have.splice(i, 1);
    }
    t.have.push(...give);
    t.wants = t.wants.filter((id) => !give.some((s) => s.cardId === id));
  }
  g.stats.trades++;
  g.feedback.pos++;
  if (random() < 0.5) addFollowers(g, 1);
  const cashText = cash > 0 ? ` + ${fmt(cash)} from you` : cash < 0 ? ` + ${fmt(-cash)} to you` : '';
  log(g, 'trade', `🔄 Traded with ${name}: your ${give.map(singleName).join(', ') || 'cash'} for their ${get.map(singleName).join(', ') || 'cash'}${cashText}.`);
}

export interface TradeAnswer {
  ok: boolean;
  text: string;
  /** Cash they'd want added to say yes. */
  counter?: number;
}

/** Send a trade to someone on the board. */
export function proposeTrade(g: GameState, traderId: number, give: Single[], get: Single[], cash: number): TradeAnswer {
  const t = g.traders.find((x) => x.id === traderId);
  if (!t) return { ok: false, text: 'They left the board.' };
  if (t.patience <= 0) return { ok: false, text: `${t.name} isn't answering your messages anymore today.` };
  if (!give.length && !get.length) return { ok: false, text: 'Add something to the trade.' };
  if (give.some((s) => !owns(g, s))) return { ok: false, text: 'You no longer have one of those cards.' };
  if (cash > g.cash) return { ok: false, text: 'Not enough cash.' };
  const c = checkTrade(g, t, give, get, cash);
  if (random() < c.chance) {
    execute(g, t.name, give, get, cash, t);
    return { ok: true, text: pick([`${t.name}: "Deal! 🤝"`, `${t.name}: "Sounds good, sending now."`, `${t.name}: "Nice, pleasure doing business."`]) };
  }
  t.patience--;
  const thr = t.threshold - tier(g).trade;
  const need = Math.ceil((thr + 0.06) * c.lose - c.receive);
  if (t.patience > 0 && c.ratio >= thr - 0.3 && need > 0 && need <= Math.max(5, c.lose * 0.35)) {
    return { ok: false, counter: need, text: `${t.name}: "Close, but not quite. Add ${fmt(need)} and it's a deal."` };
  }
  const no = t.style === 'shark' ? ['"lol no."', '"Not even close."', '"Don\'t waste my time."'] : t.style === 'collector' ? ['"I\'d rather keep mine, sorry."', '"Not for that, no."'] : ['"No thanks, I\'ll pass."', '"Hmm, doesn\'t work for me."', '"Sorry, not interested."'];
  return { ok: false, text: `${t.name}: ${pick(no)}${t.patience <= 0 ? ' (they stopped replying)' : ''}` };
}

/** Take their counter: the same trade plus the cash they asked for. */
export function acceptCounter(g: GameState, traderId: number, give: Single[], get: Single[], cash: number): TradeAnswer {
  const t = g.traders.find((x) => x.id === traderId);
  if (!t) return { ok: false, text: 'They left the board.' };
  if (give.some((s) => !owns(g, s)) || cash > g.cash) return { ok: false, text: 'You no longer have everything for this trade.' };
  execute(g, t.name, give, get, cash, t);
  return { ok: true, text: `${t.name}: "Deal! 🤝"` };
}

// ── Offers people send you ──────────────────────────────────────────────

const RANGE: Record<TraderStyle, [number, number]> = { shark: [0.6, 0.88], casual: [0.88, 1.12], fair: [0.95, 1.12], collector: [1.08, 1.4] };

/** Cards adding up to about `target`. */
function cardsWorth(g: GameState, target: number, game?: GameId): Single[] {
  const out: Single[] = [];
  let left = target;
  for (let i = 0; i < 3 && left > 1.5; i++) {
    const s = randomSingle(g, Math.max(1, left * 0.4), left * 1.05, game);
    out.push(s);
    left -= singleValue(g, s);
  }
  return out;
}

export function newTradeOffers(g: GameState): void {
  const mine = ownedSingles(g, 3);
  if (!mine.length) return;
  const n = random() < 0.4 ? 0 : random() < 0.7 ? 1 : 2;
  for (let i = 0; i < n && g.tradeInbox.length < 4; i++) {
    const want = weighted(mine.slice(0, 25).map((s) => [s, Math.sqrt(singleValue(g, s))] as [Single, number]));
    const style = weighted<TraderStyle>([['casual', 35], ['fair', 30], ['collector', 20], ['shark', 15]]);
    const v = singleValue(g, want);
    const target = v * between(...RANGE[style]);
    const give = cardsWorth(g, target, CARD_BY_ID[want.cardId].game);
    const giveV = give.reduce((n2, s) => n2 + singleValue(g, s), 0);
    const cash = Math.abs(target - giveV) >= 2 ? Math.round(target - giveV) : 0;
    const o: TradeOffer = {
      id: nextId(), name: pick(TRADER_NAMES), style, give, want: [want], cash, expires: g.hours + DAY_HOURS * 1.5,
      text: pick([`Hey! I need your ${CARD_BY_ID[want.cardId].name} for my deck.`, `Saw you have ${CARD_BY_ID[want.cardId].name} — trade?`, `Would you trade your ${CARD_BY_ID[want.cardId].name}?`]),
    };
    g.tradeInbox.push(o);
    log(g, 'trade', `📨 ${o.name} sent you a trade offer for your ${singleName(want)}.`);
  }
}

export function acceptTradeOffer(g: GameState, id: number): string | null {
  const o = g.tradeInbox.find((x) => x.id === id);
  if (!o) return 'That offer is gone.';
  if (o.want.some((s) => !owns(g, s))) return 'You no longer have that card.';
  if (o.cash < 0 && g.cash < -o.cash) return 'Not enough cash.';
  g.tradeInbox = g.tradeInbox.filter((x) => x.id !== id);
  execute(g, o.name, o.want, o.give, -o.cash);
  return null;
}

export function declineTradeOffer(g: GameState, id: number): void {
  g.tradeInbox = g.tradeInbox.filter((x) => x.id !== id);
}

export function tradeTick(g: GameState): void {
  if (g.tradeInbox.some((o) => o.expires <= g.hours)) g.tradeInbox = g.tradeInbox.filter((o) => o.expires > g.hours);
}

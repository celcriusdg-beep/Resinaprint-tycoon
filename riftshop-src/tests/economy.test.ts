import { describe, expect, it } from 'vitest';
import { CARDS, SET_IDS, SETS } from '../src/data/cards';
import { mulberry32, setRandom } from '../src/game/rng';
import { addCard, endOfDay, newGame } from '../src/game/sim';
import { rawValue, sealedValue } from '../src/game/economy';
import { addToCart, checkout, sealedOffers, wholesale, wholesaleLeft } from '../src/game/market';
import { sellToBuylist } from '../src/game/selling';
import { PHASES, inPrint, marketDay, reprint } from '../src/game/cycles';
import { tier } from '../src/game/reputation';

const pro = () => {
  const g = newGame();
  g.feedback.pos = 120;
  g.cash = 100_000;
  expect(tier(g).id).toBe('pro');
  return g;
};

describe('wholesale', () => {
  it('only carries sets that are still in print', () => {
    const g = pro();
    expect(inPrint(g, 'OP05')).toBe(false); // 2023
    expect(inPrint(g, 'OP16')).toBe(true);
    expect(inPrint(g, 'TRK-C')).toBe(true);
    expect(sealedOffers(g, 'OP05', 'box').some((o) => o.seller.type === 'b2b')).toBe(false);
    expect(sealedOffers(g, 'OP16', 'box').some((o) => o.seller.type === 'b2b')).toBe(true);
  });

  it('leaves only a small margin over market, never the old +43%', () => {
    const g = pro();
    for (const set of SET_IDS.filter((s) => inPrint(g, s))) {
      const margin = sealedValue(g, set, 'box') / wholesale(g, set, 'box');
      expect(margin, set).toBeLessThan(1.25);
    }
  });

  it('has a weekly allocation', () => {
    const g = pro();
    expect(wholesaleLeft(g)).toBe(24);
    const b2b = sealedOffers(g, 'OP16', 'box').find((o) => o.seller.id === 'arcane')!;
    expect(addToCart(g, b2b, 30)).toBeNull();
    expect(checkout(g)).toMatch(/allocation has 24 boxes left/);
    g.cart = [];
    expect(addToCart(g, b2b, 20)).toBeNull();
    expect(checkout(g)).toBeNull();
    expect(wholesaleLeft(g)).toBe(4);
    for (let i = 0; i < 7; i++) endOfDay(g);
    expect(wholesaleLeft(g)).toBe(24);
  });
});

describe('market depth', () => {
  it('dumping copies of one card lowers its price; it recovers over a few days', () => {
    setRandom(mulberry32(3));
    const g = newGame();
    const c = CARDS.find((x) => x.game === 'rb' && x.kind === 'std' && x.price > 5)!;
    const before = rawValue(g, c.id, false);
    addCard(g, c.id, false, 6);
    for (let i = 0; i < 6; i++) sellToBuylist(g, { kind: 'single', s: { uid: 0, cardId: c.id, foil: false } });
    const after = rawValue(g, c.id, false);
    expect(after / before).toBeLessThan(0.9);
    for (let d = 0; d < 6; d++) marketDay(g);
    expect(rawValue(g, c.id, false) / before).toBeGreaterThan(0.97);
  });

  it('buying up a store\'s stock pushes the price up', () => {
    setRandom(mulberry32(4));
    const g = newGame();
    g.cash = 50_000;
    const before = sealedValue(g, 'VEN', 'box');
    const offers = sealedOffers(g, 'VEN', 'box').filter((o) => o.seller.type !== 'b2b' && o.seller.type !== 'private');
    for (const o of offers) addToCart(g, o, o.stock);
    expect(checkout(g)).toBeNull();
    expect(sealedValue(g, 'VEN', 'box')).toBeGreaterThan(before);
  });
});

describe('market cycles', () => {
  it('each game booms and crashes within limits, with news', () => {
    setRandom(mulberry32(5));
    const g = newGame();
    const seen = new Set<string>();
    let lo = 9, hi = 0;
    for (let d = 0; d < 300; d++) {
      g.day++;
      marketDay(g);
      for (const c of Object.values(g.cycle)) { seen.add(c!.phase); lo = Math.min(lo, c!.mult); hi = Math.max(hi, c!.mult); }
    }
    expect(seen.has('boom')).toBe(true);
    expect(seen.has('crash')).toBe(true);
    expect(lo).toBeGreaterThanOrEqual(PHASES.crash.target - 0.01);
    expect(hi).toBeLessThanOrEqual(PHASES.boom.target + 0.01);
    expect(g.notices.length).toBeGreaterThan(5);
  });

  it('sets go out of print over time and reprints bring them back', () => {
    setRandom(mulberry32(6));
    const g = newGame();
    for (let d = 0; d < 200; d++) { g.day++; marketDay(g); }
    expect(g.oop.length).toBeGreaterThan(0);
    const set = g.oop[0];
    expect(inPrint(g, set)).toBe(false);
    const c = CARDS.find((x) => x.set === set && x.price > 5)!;
    const before = rawValue(g, c.id, false);
    reprint(g, set);
    expect(inPrint(g, set)).toBe(true);
    expect(rawValue(g, c.id, false)).toBeLessThan(before);
    // An old set can be reprinted too.
    reprint(g, 'OP05');
    expect(inPrint(g, 'OP05')).toBe(true);
    expect(SETS.OP05.date! < '2025').toBe(true);
  });
});

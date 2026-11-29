import { describe, expect, it } from 'vitest';
import { CARD_BY_ID, CARDS, SET_IDS, SETS } from '../src/data/cards';
import { openPack } from '../src/game/packs';
import { mulberry32, setRandom } from '../src/game/rng';
import { SAVE_VERSION, addCard, advance, endOfDay, netWorth, newGame, openSealed, sendToGrading } from '../src/game/sim';
import { rollGrade, slabMult } from '../src/game/grading';
import { packBattle, startRaffle, vsMarket } from '../src/game/extras';
import { VAULTS, VAULT_RTP, openVault, vaultTable } from '../src/game/vaults';
import { EVENTS, preorder } from '../src/game/events';
import { rawValue, sealedValue } from '../src/game/economy';
import { SELLERS, addToCart, cartTotal, checkout, sealedOffers, singleOffers, wholesale } from '../src/game/market';
import { counterOffer, listItem, unlist } from '../src/game/selling';
import { STYLES, acceptCounter, acceptTradeOffer, checkTrade, newTradeOffers, proposeTrade } from '../src/game/trading';
import { acceptVisitor, counterVisitor, currentVisitor, leaveMeetup, meetupToday, passVisitor, startMeetup } from '../src/game/meetups';
import { tier } from '../src/game/reputation';
import type { Trader, TraderStyle } from '../src/game/types';

describe('booster packs', () => {
  it('follow the published structure and odds', () => {
    setRandom(mulberry32(7));
    for (const set of SET_IDS.filter((x) => SETS[x].game === 'rb')) {
      const N = 24 * 200;
      let epics = 0, alts = 0, overs = 0, valueSum = 0;
      const g = newGame();
      for (let i = 0; i < N; i++) {
        const p = openPack(set);
        expect(p).toHaveLength(14);
        expect(p.filter((x) => x.slot === 'common')).toHaveLength(7);
        expect(p.filter((x) => x.slot === 'foil')).toHaveLength(1);
        for (const x of p) {
          const c = CARD_BY_ID[x.cardId];
          expect(c.set).toBe(set);
          if (x.slot === 'rare' && c.rarity === 'Epic') epics++;
          if (x.slot === 'foil' && c.kind === 'alt') alts++;
          if (x.slot === 'foil' && (c.kind === 'over' || c.kind === 'sig')) overs++;
          valueSum += rawValue(g, x.cardId, x.foil);
        }
      }
      const boxes = N / 24;
      expect(epics / N).toBeGreaterThan(0.2);
      expect(epics / N).toBeLessThan(0.3);
      expect(alts / boxes).toBeGreaterThan(1.6);
      expect(alts / boxes).toBeLessThan(2.4);
      expect(overs / boxes).toBeGreaterThan(0.2);
      expect(overs / boxes).toBeLessThan(0.5);
      // A box is worth opening on average, but not wildly more than buying it sealed.
      const ev = (valueSum / N) * 24;
      console.log(set, 'box EV', ev.toFixed(0), 'box market', SETS[set].box, 'wholesale', wholesale(g, set, 'box').toFixed(0));
      expect(ev).toBeGreaterThan(SETS[set].box * 0.25);
      expect(ev).toBeLessThan(SETS[set].box * 3);
    }
  });
});

describe('grading', () => {
  it('Beckett overall grades follow the subgrades', () => {
    setRandom(mulberry32(5));
    let black = 0;
    for (let i = 0; i < 50000; i++) {
      const s = rollGrade('BGS', i);
      const subs = Object.values(s.sub!);
      expect(s.grade).toBeLessThanOrEqual(Math.min(...subs) + 1);
      if (s.black) { black++; expect(s.grade).toBe(10); }
    }
    expect(black).toBeGreaterThan(0);
    expect(black).toBeLessThan(60);
  });

  it('values slabs: BGS 10 is 5% under PSA 10, Black Label is ~12x on chase cards', () => {
    const psa10 = slabMult({ company: 'PSA', grade: 10, cert: 1 }, 3000);
    const bgs10 = slabMult({ company: 'BGS', grade: 10, cert: 1 }, 3000);
    expect(bgs10 / psa10).toBeCloseTo(0.95, 5);
    const black = 3000 * slabMult({ company: 'BGS', grade: 10, black: true, cert: 1 }, 3000);
    expect(black).toBeGreaterThanOrEqual(30_000);
    expect(black).toBeLessThanOrEqual(40_000);
  });

});

describe('vaults and pack battles', () => {
  it('every vault has a prize list that pays back ~88%, never under 10% of the price', () => {
    const g = newGame();
    for (const v of VAULTS) {
      const t = vaultTable(g, v);
      const total = t.prizes.reduce((n, p) => n + p.chance, 0);
      console.log(v.name, 'prizes', t.prizes.length, 'rtp', t.rtp.toFixed(3), 'top', t.prizes[0].value.toFixed(0), 'odds 1 in', Math.round(1 / t.prizes[0].chance));
      expect(total).toBeCloseTo(1, 6);
      expect(t.rtp).toBeGreaterThan(VAULT_RTP - 0.02);
      expect(t.rtp).toBeLessThan(VAULT_RTP + 0.02);
      for (const p of t.prizes) expect(p.value).toBeGreaterThanOrEqual(v.price * 0.1 - 1e-9);
      expect(t.prizes.some((p) => p.value >= v.price)).toBe(true);
    }
  });

  it('a chase prize is worth its full value: a Black Label from the $1,000 vault', () => {
    const g = newGame();
    g.cash = 2_000;
    const grail = VAULTS.find((v) => v.id === 'grail')!;
    const top = vaultTable(g, grail).prizes[0];
    expect(top.band).toBe('chase');
    expect(top.item.kind === 'single' && top.item.s.slab?.black).toBe(true);
    expect(top.value).toBeGreaterThan(30_000);
    setRandom(() => 0); // the very first prize on the list
    const r = openVault(g, 'grail');
    if (typeof r === 'string') throw new Error(r);
    expect(r.value).toBeCloseTo(top.value, 2);
    expect(r.item.kind === 'single' && r.item.s.slab?.black).toBe(true);
    expect(g.slabs).toHaveLength(1);
    expect(g.cash).toBe(1_000);
    expect(netWorth(g).slabs).toBeCloseTo(top.value, 2);
    expect(openVault(g, 'signature')).toMatch(/cash/i);
  });

  it('opening many vaults averages out near the published payback', () => {
    setRandom(mulberry32(77));
    const g = newGame();
    g.cash = 1e9;
    let paid = 0, got = 0;
    for (let i = 0; i < 4000; i++) {
      const r = openVault(g, 'starter');
      if (typeof r === 'string') throw new Error(r);
      paid += 50;
      got += r.value;
    }
    console.log('starter vault: paid', paid, 'got', got.toFixed(0), 'ratio', (got / paid).toFixed(3));
    expect(got / paid).toBeGreaterThan(0.6);
    expect(got / paid).toBeLessThan(1.2);
  });

  it('pack battles: the winner takes every card', () => {
    setRandom(mulberry32(15));
    const g = newGame();
    g.sealed['VEN:pack'] = 10;
    const count = () => Object.values(g.cards).reduce((n, [a, b]) => n + a + b, 0);
    let wins = 0, losses = 0;
    for (let i = 0; i < 6; i++) {
      const before = count();
      const b = packBattle(g, 'VEN', 1);
      if (typeof b === 'string') throw new Error(b);
      expect(b.mine).toHaveLength(14);
      if (b.won === true) { wins++; expect(count()).toBe(before + 28); }
      if (b.won === false) { losses++; expect(count()).toBe(before); }
    }
    expect(wins + losses).toBeGreaterThan(3);
    expect(packBattle(g, 'VEN', 5)).toMatch(/need/i);
  });

  it('shows how far a price is from market', () => {
    expect(vsMarket(112, 100)).toEqual({ text: '+12%', tone: 'good' });
    expect(vsMarket(95, 100).text).toBe('−5%');
    expect(vsMarket(100, 100).text).toBe('market');
    expect(vsMarket(140, 100).tone).toBe('bad');
  });
});

describe('the marketplace website', () => {
  it('lists sealed product from several sellers, cheapest first, and B2B needs Pro status', () => {
    setRandom(mulberry32(1));
    const g = newGame();
    const offers = sealedOffers(g, 'VEN', 'box');
    expect(offers.length).toBeGreaterThan(2);
    for (let i = 1; i < offers.length; i++) expect(offers[i].price).toBeGreaterThanOrEqual(offers[i - 1].price);
    const b2b = offers.find((o) => o.seller.type === 'b2b')!;
    expect(b2b.price).toBeLessThan(sealedValue(g, 'VEN', 'box'));
    expect(addToCart(g, b2b, 6)).toMatch(/Pro seller/);
    g.feedback.pos = 120;
    expect(tier(g).id).toBe('pro');
    expect(addToCart(g, b2b, 2)).toBeNull();
    expect(checkout(g)).toMatch(/minimum order of (6|12)/);
  });

  it('one shipping fee per seller; packages arrive after a few days', () => {
    setRandom(mulberry32(2));
    const g = newGame();
    g.cash = 5_000;
    const packs = sealedOffers(g, 'VEN', 'pack').find((o) => o.seller.id !== 'pete' && o.stock >= 3)!;
    const card = CARDS.find((c) => c.kind === 'std' && c.price > 2 && singleOffers(g, c.id, false).some((o) => o.seller.id === packs.seller.id))!;
    const single = singleOffers(g, card.id, false).find((o) => o.seller.id === packs.seller.id)!;
    expect(addToCart(g, packs, 3)).toBeNull();
    expect(addToCart(g, single, 1)).toBeNull();
    const t = cartTotal(g);
    expect(Object.keys(t.bySeller)).toHaveLength(1);
    const cash = g.cash;
    expect(checkout(g)).toBeNull();
    expect(g.cash).toBeCloseTo(cash - t.total, 5);
    expect(g.orders).toHaveLength(1);
    expect(g.cart).toHaveLength(0);
    const o = g.orders[0];
    o.lost = false;
    const before = g.sealed['VEN:pack'] ?? 0;
    advance(g, o.arriveAt - g.hours + 0.3);
    expect(o.status).toBe('delivered');
    expect(g.sealed['VEN:pack']).toBe(before + 3);
    expect(g.cards[card.id][0]).toBe(1);
    // Stock went down for the rest of the day
    const again = sealedOffers({ ...g, day: o.placedAt < 12 ? 1 : g.day }, 'VEN', 'pack').find((x) => x.seller.id === packs.seller.id);
    if (g.day === 1 && again) expect(again.stock).toBe(packs.stock - 3);
  });

  it('a lost package goes to a case: refund or not', () => {
    setRandom(mulberry32(3));
    let refunded = 0, gone = 0;
    for (let i = 0; i < 40; i++) {
      const g = newGame();
      g.cash = 1_000;
      const o = sealedOffers(g, 'VEN', 'pack').find((x) => x.seller.id === 'pete') ?? sealedOffers(g, 'VEN', 'pack')[0];
      addToCart(g, o, 1);
      checkout(g);
      g.orders[0].lost = true;
      g.orders[0].sellerId = 'pete';
      advance(g, 12 * 12);
      if (g.orders[0].status === 'refunded') refunded++;
      if (g.orders[0].status === 'gone') gone++;
    }
    expect(refunded + gone).toBe(40);
    expect(refunded).toBeGreaterThan(8);
    expect(gone).toBeGreaterThan(8);
  });

  it('graded slabs are for sale at the slab sellers', () => {
    setRandom(mulberry32(4));
    const g = newGame();
    let slabs = 0;
    for (const c of CARDS.filter((x) => x.kind === 'alt' && x.price > 10).slice(0, 40)) slabs += singleOffers(g, c.id, true).filter((o) => o.product.kind === 'single' && o.product.grade).length;
    expect(slabs).toBeGreaterThan(5);
  });
});

describe('selling online', () => {
  const sellTest = (markup: number, seed: number) => {
    setRandom(mulberry32(seed));
    const g = newGame();
    g.feedback.pos = 30;
    const card = CARDS.find((c) => c.kind === 'alt' && c.price > 15 && c.price < 60)!;
    addCard(g, card.id, true);
    expect(listItem(g, { kind: 'single', s: { uid: 0, cardId: card.id, foil: true } }, rawValue(g, card.id, true) * markup)).toBeNull();
    let hours = 0;
    while (g.listings.length && hours < 12 * 14) { advance(g, 1); hours++; }
    return { g, hours, sold: g.listings.length === 0 };
  };

  it('a card listed at market sells within a few days; fees and shipping come off', () => {
    const days: number[] = [];
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = sellTest(1, seed);
      expect(r.sold).toBe(true);
      days.push(r.hours / 12);
      expect(r.g.feed.some((f) => f.kind === 'sale' && f.text.includes('after shipping'))).toBe(true);
    }
    console.log('days to sell at market', days.map((d) => d.toFixed(2)));
    expect(days.reduce((a, b) => a + b) / days.length).toBeLessThan(1);
  });

  it('sells fast near market, slower at +20–30%, barely past +45%', () => {
    const avgDays = (markup: number) => {
      let total = 0;
      for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
        setRandom(mulberry32(seed * 7 + Math.round(markup * 100)));
        const g = newGame();
        const card = CARDS.find((c) => c.kind === 'alt' && c.price > 15 && c.price < 60)!;
        addCard(g, card.id, true);
        listItem(g, { kind: 'single', s: { uid: 0, cardId: card.id, foil: true } }, rawValue(g, card.id, true) * markup);
        g.offers = [];
        let h = 0;
        while (g.listings.length && h < 12 * 10) { advance(g, 0.5); g.offers = []; h += 0.5; }
        total += h / 12;
      }
      return total / 8;
    };
    const d = [1, 1.2, 1.3, 1.5].map(avgDays);
    console.log('average days to sell at market / +20% / +30% / +50% (new seller):', d.map((x) => x.toFixed(2)));
    expect(d[0]).toBeLessThan(0.6);
    expect(d[1]).toBeLessThan(2.5);
    expect(d[2]).toBeLessThan(5);
    expect(d[3]).toBeGreaterThan(5);
  });

  it('an overpriced card gets offers instead of sales', () => {
    setRandom(mulberry32(9));
    const g = newGame();
    const card = CARDS.find((c) => c.kind === 'alt' && c.price > 15 && c.price < 60)!;
    addCard(g, card.id, true);
    listItem(g, { kind: 'single', s: { uid: 0, cardId: card.id, foil: true } }, rawValue(g, card.id, true) * 1.6);
    for (let i = 0; i < 120 && !g.offers.length; i++) advance(g, 0.5);
    expect(g.offers.length).toBe(1);
    const o = g.offers[0];
    expect(o.amount).toBeLessThan(g.listings[0].price);
    // Countering inside their budget sells.
    const r = counterOffer(g, o.id, Math.floor(o.max * 100) / 100);
    expect(r.result).toBe('sold');
    expect(g.listings).toHaveLength(0);
  });

  it('limits listings for new sellers', () => {
    const g = newGame();
    g.sealed['VEN:pack'] = 40;
    for (let i = 0; i < 12; i++) expect(listItem(g, { kind: 'sealed', set: 'VEN', sealed: 'pack', qty: 1 }, 5)).toBeNull();
    expect(listItem(g, { kind: 'sealed', set: 'VEN', sealed: 'pack', qty: 1 }, 5)).toMatch(/12 listings/);
    unlist(g, g.listings[0].uid);
    expect(g.sealed['VEN:pack']).toBe(29);
  });

  it('feedback builds up into better seller tiers', () => {
    setRandom(mulberry32(12));
    const g = newGame();
    g.sealed['VEN:pack'] = 300;
    for (let i = 0; i < 10; i++) listItem(g, { kind: 'sealed', set: 'VEN', sealed: 'pack', qty: 30 }, sealedValue(g, 'VEN', 'pack') * 0.95);
    advance(g, 12 * 10);
    console.log('after 10 days with 10 listings: feedback', g.feedback, 'tier', tier(g).name, 'sold', g.stats.sold.toFixed(0));
    expect(g.feedback.pos).toBeGreaterThanOrEqual(10);
    expect(tier(g).id).not.toBe('new');
  });
});

describe('trading', () => {
  /** Your card worth about `myValue`, theirs as close as possible to `ratio` × yours. */
  const setup = (style: TraderStyle, myValue: number, theirValue: number, wanted: boolean) => {
    const g = newGame();
    g.market.card = {};
    const std = CARDS.filter((c) => c.kind === 'std');
    const mine = std.reduce((a, c) => (Math.abs(c.price - myValue) < Math.abs(a.price - myValue) ? c : a));
    const target = (mine.price * theirValue) / myValue;
    const theirs = std.filter((c) => c.id !== mine.id).reduce((a, c) => (Math.abs(c.price - target) < Math.abs(a.price - target) ? c : a));
    addCard(g, mine.id, false);
    const st = STYLES[style];
    const t: Trader = { id: 1, name: 'Luca', style, rating: 99, have: [{ uid: 0, cardId: theirs.id, foil: false }], wants: wanted ? [mine.id] : [], wantMult: st.want, threshold: st.threshold, patience: 3, note: '', expiresDay: 9 };
    g.traders = [t];
    return { g, t, give: [{ uid: 0, cardId: mine.id, foil: false }], get: [{ uid: 0, cardId: theirs.id, foil: false }] };
  };

  it('your $10 card for their $15–18 card: often if they want yours, not always', () => {
    const avg = (t: Trader) => { t.wantMult = STYLES[t.style].want * 0.975; t.threshold = STYLES[t.style].threshold * 1.025; };
    const a = setup('casual', 10, 15, true);
    avg(a.t);
    const c15 = checkTrade(a.g, a.t, a.give, a.get, 0).chance;
    const b = setup('casual', 10, 18, true);
    avg(b.t);
    const c18 = checkTrade(b.g, b.t, b.give, b.get, 0).chance;
    const c = setup('casual', 10, 22, true);
    avg(c.t);
    const c22 = checkTrade(c.g, c.t, c.give, c.get, 0).chance;
    console.log('casual who wants your $10 card: for $15', c15.toFixed(2), 'for $18', c18.toFixed(2), 'for $22', c22.toFixed(2));
    expect(c15).toBeGreaterThan(0.8);
    expect(c18).toBeGreaterThan(0.1);
    expect(c18).toBeLessThan(0.8);
    expect(c22).toBe(0);
  });

  it('small lowballs often work, big ones and sharks do not', () => {
    const avg = (t: Trader) => { t.wantMult = STYLES[t.style].want * 0.975; t.threshold = STYLES[t.style].threshold * 1.025; };
    const lowball = setup('casual', 10, 11, false); // a card they don't need, $1 under
    avg(lowball.t);
    const lb = checkTrade(lowball.g, lowball.t, lowball.give, lowball.get, 0).chance;
    const fair = setup('fair', 10, 11, false);
    avg(fair.t);
    const fb = checkTrade(fair.g, fair.t, fair.give, fair.get, 0).chance;
    console.log('$10 unwanted for $11: casual', lb.toFixed(2), 'fair trader', fb.toFixed(2));
    expect(lb).toBeGreaterThan(0.6);
    expect(fb).toBeGreaterThan(0.35);
    const big = setup('casual', 10, 14, false);
    avg(big.t);
    expect(checkTrade(big.g, big.t, big.give, big.get, 0).chance).toBeLessThan(0.15);
    const shark = setup('shark', 10, 10, false);
    avg(shark.t);
    expect(checkTrade(shark.g, shark.t, shark.give, shark.get, 0).chance).toBe(0);
  });

  it('a declined trade can come back with a cash counter; accepting it swaps the cards', () => {
    setRandom(mulberry32(12));
    const { g, t, give, get } = setup('fair', 10, 12, true);
    let ans = proposeTrade(g, t.id, give, get, 0);
    for (let i = 0; i < 3 && !ans.ok && !ans.counter; i++) ans = proposeTrade(g, t.id, give, get, 0);
    if (ans.ok) return; // lucky yes
    expect(ans.counter).toBeGreaterThan(0);
    const cash = g.cash;
    expect(acceptCounter(g, t.id, give, get, ans.counter!).ok).toBe(true);
    expect(g.cash).toBe(cash - ans.counter!);
    expect(g.cards[get[0].cardId][0]).toBe(1);
    expect(g.cards[give[0].cardId]).toBeUndefined();
    expect(g.stats.trades).toBe(1);
  });

  it('people send you trade offers for your cards', () => {
    setRandom(mulberry32(13));
    const g = newGame();
    const card = CARDS.find((c) => c.kind === 'alt' && c.price > 20)!;
    addCard(g, card.id, true);
    for (let i = 0; i < 10 && !g.tradeInbox.length; i++) newTradeOffers(g);
    expect(g.tradeInbox.length).toBeGreaterThan(0);
    const o = g.tradeInbox[0];
    expect(o.want[0].cardId).toBe(card.id);
    expect(acceptTradeOffer(g, o.id)).toBeNull();
    expect(g.cards[card.id]).toBeUndefined();
    for (const s of o.give) expect(g.cards[s.cardId] || g.slabs.length).toBeTruthy();
  });
});

describe('meetups', () => {
  it('trade nights on Thursday and Saturday, a card fair every other Sunday', () => {
    const g = newGame();
    const days = Array.from({ length: 14 }, (_, i) => meetupToday({ ...g, day: i + 1 })?.kind ?? '-');
    expect(days).toEqual(['-', '-', '-', 'night', '-', 'night', '-', '-', '-', '-', 'night', '-', 'night', 'fair']);
  });

  it('visitors buy, sell and trade, and you can haggle', () => {
    setRandom(mulberry32(21));
    const g = newGame();
    g.day = 4;
    g.cash = 2_000;
    for (const c of CARDS.filter((x) => x.kind === 'alt' && x.price > 5).slice(0, 10)) addCard(g, c.id, true);
    expect(startMeetup(g)).toBeNull();
    expect(startMeetup(g)).toMatch(/already/);
    const m = g.meetup!;
    expect(m.visitors.length).toBeGreaterThanOrEqual(6);
    let sold = 0, bought = 0;
    while (currentVisitor(g)) {
      const v = currentVisitor(g)!;
      if (v.kind === 'buyer') {
        const r = counterVisitor(g, Math.round(v.limit * 0.98 * 100) / 100); // just under their max: deal
        if (r.dealt) sold++;
      } else if (v.kind === 'seller') {
        const r = counterVisitor(g, v.limit * 0.5); // lowball: they come back once
        expect(r.dealt).toBe(false);
        if (currentVisitor(g) === v) { if (acceptVisitor(g) === null) bought++; else passVisitor(g); }
      } else passVisitor(g);
      if (currentVisitor(g) === v) passVisitor(g);
    }
    expect(sold + bought).toBeGreaterThan(2);
    expect(g.meetup!.deals).toBe(sold + bought);
    leaveMeetup(g);
    expect(g.meetup).toBeNull();
  });
});

describe('followers and raffles', () => {
  it('a raffle sells tickets to your followers; more followers sell faster', () => {
    const run = (followers: number) => {
      setRandom(mulberry32(31));
      const g = newGame();
      g.followers = followers;
      g.sealed = { 'VEN:box': 1 };
      const worth = sealedValue(g, 'VEN', 'box');
      startRaffle(g, { type: 'sealed', set: 'VEN', kind: 'box', qty: 1 }, (worth * 1.2) / 50, 50, 1);
      advance(g, 6);
      return g.raffle?.sold ?? 50;
    };
    expect(run(2000)).toBeGreaterThan(run(25));
  });

  it('a free giveaway brings followers', () => {
    setRandom(mulberry32(32));
    const g = newGame();
    const before = g.followers;
    startRaffle(g, { type: 'sealed', set: 'VEN', kind: 'pack', qty: 3 }, 0, 50, 1);
    advance(g, 12.1);
    expect(g.followers).toBeGreaterThan(before + 5);
  });
});

describe('save, grading, events', () => {
  it('starts as a trader with a little cash and a few packs', () => {
    const g = newGame();
    expect(g.version).toBe(SAVE_VERSION);
    expect(g.cash).toBe(800);
    expect(g.sealed['VEN:pack']).toBe(6);
    expect(g.traders.length).toBeGreaterThan(3);
    expect(tier(g).id).toBe('new');
  });

  it('grades with PSA and Beckett', () => {
    setRandom(mulberry32(11));
    const g = newGame();
    openSealed(g, 'VEN', 'pack');
    const ids = Object.keys(g.cards);
    const one = (i: number) => ({ uid: 0, cardId: ids[i], foil: g.cards[ids[i]][0] === 0 });
    expect(sendToGrading(g, one(0), 'PSA', 'express')).toBeNull();
    expect(sendToGrading(g, one(1), 'BGS', 'express')).toBeNull();
    advance(g, 13);
    expect(g.slabs.length).toBe(2);
    expect(g.reveals.length).toBe(2);
    expect(g.slabs.find((x) => x.slab!.company === 'BGS')!.slab!.sub).toBeDefined();
  });

  it('pre-orders arrive on launch day; random events happen', () => {
    setRandom(mulberry32(12));
    const g = newGame();
    g.cash = 50_000;
    while (!g.release) endOfDay(g);
    expect(preorder(g, 'box')).toBeNull();
    expect(preorder(g, 'box')).toBeNull();
    expect(preorder(g, 'box')).toMatch(/limit/);
    const set = g.release.set;
    const before = g.sealed[`${set}:box`] ?? 0;
    while (g.day < g.release!.day) endOfDay(g);
    expect(g.sealed[`${set}:box`]).toBe(before + 2);
    expect(g.hype[set]).toBeGreaterThan(1.2);
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) { g.notices = []; g.hours += 12; endOfDay(g); for (const n of g.notices) if (EVENTS.some((e) => e.title === n.title)) seen.add(n.title); }
    expect(seen.size).toBeGreaterThan(2);
    expect(EVENTS.length).toBeGreaterThan(8);
  });

  it('net worth counts listings and packages on the way', () => {
    const g = newGame();
    g.sealed['VEN:pack'] = 10;
    const w = netWorth(g).total;
    listItem(g, { kind: 'sealed', set: 'VEN', sealed: 'pack', qty: 10 }, 99);
    expect(netWorth(g).total).toBeCloseTo(w, 5);
  });
});

describe('fast delivery', () => {
  it('every seller delivers within a day (hours, not days)', () => {
    for (const s of SELLERS) {
      expect(s.hours[1]).toBeLessThanOrEqual(20);
      expect(s.hours[0]).toBeGreaterThanOrEqual(1);
    }
    setRandom(mulberry32(41));
    const g = newGame();
    g.cash = 5_000;
    const o = sealedOffers(g, 'VEN', 'pack').find((x) => x.seller.type === 'store')!;
    addToCart(g, o, 2);
    checkout(g);
    g.orders[0].lost = false;
    const placed = g.hours;
    let waited = 0;
    while (g.orders[0].status === 'shipping' && waited < 40) { advance(g, 0.5); waited += 0.5; }
    expect(g.orders[0].status).toBe('delivered');
    expect(g.hours - placed).toBeLessThanOrEqual(o.seller.hours[1] + 0.5);
  });
});

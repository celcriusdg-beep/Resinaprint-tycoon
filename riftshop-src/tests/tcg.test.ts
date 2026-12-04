import { describe, expect, it } from 'vitest';
import { CARD_BY_ID, SET_IDS, SETS, binderSets, sealedSets } from '../src/data/cards';
import { BOX_RETURN, expectedPackValue, openPack, packMean, packSize, realizable, sealedFloor } from '../src/game/packs';
import { mulberry32, setRandom } from '../src/game/rng';
import { newGame, openSealed, addSealed } from '../src/game/sim';
import { rawValue, sealedValue } from '../src/game/economy';

const OTHER = SET_IDS.filter((s) => SETS[s].game !== 'rb');

describe('One Piece and Magic', () => {
  it('have lots of sets and cards', () => {
    expect(binderSets('op').length).toBeGreaterThanOrEqual(15);
    expect(binderSets('mtg').length).toBeGreaterThanOrEqual(15);
    expect(sealedSets('mtg').filter((s) => SETS[s].collector).length).toBeGreaterThanOrEqual(15);
  });

  it('packs have the right size and come from their own set', () => {
    setRandom(mulberry32(11));
    for (const set of OTHER) {
      const base = SETS[set].base ?? set;
      for (let i = 0; i < 40; i++) {
        const p = openPack(set);
        expect(p).toHaveLength(packSize(set));
        for (const x of p) expect(CARD_BY_ID[x.cardId].set).toBe(base);
        if (SETS[set].game === 'op') expect(p.every((x) => !x.foil)).toBe(true);
      }
    }
  });

  it('opening a box bought at market loses a little on average (every game)', () => {
    for (const set of SET_IDS) {
      const s = SETS[set];
      const ratio = (packMean(set) * s.perBox) / (s.box * sealedFloor(set));
      expect(ratio, set).toBeGreaterThan(0.3);
      expect(ratio, set).toBeLessThanOrEqual(BOX_RETURN + 0.001);
      // Sealed prices stay close to the real ones.
      expect(sealedFloor(set), set).toBeLessThan(1.8);
    }
  });

  it('simulated boxes match the expected value', () => {
    setRandom(mulberry32(5));
    const g = newGame();
    for (const set of ['OP13', 'FDN', 'FDN-C']) {
      const N = SETS[set].perBox * 400;
      let v = 0;
      for (let i = 0; i < N; i++) for (const x of openPack(set)) v += realizable(rawValue(g, x.cardId, x.foil));
      const sim = v / N;
      expect(sim / expectedPackValue(set), set).toBeGreaterThan(0.75);
      expect(sim / expectedPackValue(set), set).toBeLessThan(1.3);
    }
  });

  it('boxes and cases open into the right number of packs', () => {
    const g = newGame();
    addSealed(g, 'OP13:case', 1);
    openSealed(g, 'OP13', 'case');
    expect(g.sealed['OP13:box']).toBe(12);
    openSealed(g, 'OP13', 'box');
    expect(g.sealed['OP13:pack']).toBe(24);
    addSealed(g, 'FDN-C:box', 1);
    openSealed(g, 'FDN-C', 'box');
    expect(g.sealed['FDN-C:pack']).toBe(12);
    expect(sealedValue(g, 'FDN-C', 'box')).toBeGreaterThan(sealedValue(g, 'FDN', 'box'));
  });
});

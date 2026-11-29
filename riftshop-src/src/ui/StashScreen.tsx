import { useState } from 'react';
import { GAMES, SET_IDS, SETS, preloadCards, type SetId } from '../data/cards';
import { fmt, sealedValue } from '../game/economy';
import { SELLER_BY_ID, productName } from '../game/market';
import { etaText } from './ShopWeb';
import type { Pull } from '../game/packs';
import { openSealed, sealedCount, sealedName } from '../game/sim';
import type { Item, SealedKind } from '../game/types';
import { act, useStore } from '../store';
import { Button, Section } from './common';
import { ListSheet } from './ListSheet';
import { ProductImage } from './visuals';

const KINDS: SealedKind[] = ['case', 'box', 'pack'];

/** Your sealed product: open it, keep it, or sell it. */
export function StashScreen() {
  const g = useStore((s) => s.g);
  useStore((s) => s.rev);
  const [listing, setListing] = useState<Item | null>(null);
  const owned = SET_IDS.filter((s) => KINDS.some((k) => sealedCount(g, s, k) > 0));
  const total = owned.reduce((n, set) => n + KINDS.reduce((m, k) => m + sealedCount(g, set, k) * sealedValue(g, set, k), 0), 0);
  const coming = g.orders.filter((o) => o.status === 'shipping');

  const open = (set: SetId, n: number) => {
    const packs: Pull[][] = [];
    act((s) => {
      for (let i = 0; i < n; i++) {
        const p = openSealed(s, set, 'pack');
        if (p) packs.push(p);
      }
    });
    if (packs.length) {
      preloadCards(packs.slice(0, 3).flat().map((p) => p.cardId));
      useStore.getState().setOpening({ set, packs });
    }
  };

  return (
    <div className="screen">
      <Section title="📦 Your sealed stash" right={<span className="muted small">worth {fmt(total)}</span>}>
        {owned.length === 0 && <p className="muted small">No sealed product. Buy packs, boxes and cases on the 🛒 Shop tab.</p>}
        {owned.map((set) => (
          <div className="sealed-set" key={set}>
            <b>{GAMES.find((x) => x.id === SETS[set].game)!.icon} {SETS[set].name}</b>
            {KINDS.filter((k) => sealedCount(g, set, k) > 0).map((kind) => {
              const n = sealedCount(g, set, kind);
              return (
                <div className="sealed-row" key={kind}>
                  <ProductImage set={set} kind={kind} qty={n} />
                  <div className="sealed-info">
                    <span>{sealedName(set, kind, n)}</span>
                    <span className="muted small">market {fmt(sealedValue(g, set, kind))} each</span>
                    <div className="row wrap">
                      {kind === 'pack' ? (
                        <>
                          <Button small kind="primary" onClick={() => open(set, 1)}>Open</Button>
                          {n >= 5 && <Button small onClick={() => open(set, Math.min(n, SETS[set].perBox))}>Open {Math.min(n, SETS[set].perBox)}</Button>}
                        </>
                      ) : (
                        <Button small kind="primary" onClick={() => act((s) => openSealed(s, set, kind))}>{kind === 'box' ? `Open box → ${SETS[set].perBox} packs` : `Open case → ${SETS[set].perCase} boxes`}</Button>
                      )}
                      <Button small kind="gold" onClick={() => setListing({ kind: 'sealed', set, sealed: kind, qty: n })}>Sell online</Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </Section>

      {(coming.length > 0 || g.preorders.length > 0) && (
        <Section title="🚚 On the way">
          {coming.map((o) => (
            <div key={o.id} className="order">
              <div className="row between"><b>{SELLER_BY_ID[o.sellerId].name}</b><span className="muted small">{etaText(o.arriveAt - g.hours)}</span></div>
              <span className="small">{o.lines.map((l) => productName(l.product, l.qty)).join(', ')}</span>
            </div>
          ))}
          {g.preorders.map((p) => (
            <div key={p.set + p.sealed} className="order">
              <b>Pre-order · {sealedName(p.set, p.sealed, p.qty)}</b>
              <span className="muted small">arrives on launch day{g.release ? ` (day ${g.release.day})` : ''}</span>
            </div>
          ))}
        </Section>
      )}

      {listing && <ListSheet item={listing} onClose={() => setListing(null)} />}
    </div>
  );
}

import { useState } from 'react';
import { SET_IDS } from '../data/cards';
import { flowMult, fmt, itemValue, shipCost } from '../game/economy';
import { feeRate } from '../game/events';
import { listItem, listingLimit, sellEstimate } from '../game/selling';
import { itemName, ownedSingles, sealedCount } from '../game/sim';
import type { Item, Listing, SealedKind } from '../game/types';
import { tryAct, useStore } from '../store';
import { CardImage } from './CardImage';
import { Button, Modal, Pct, PriceInput, PriceSteps } from './common';
import { ProductImage, Slab } from './visuals';

export function ItemImage({ item, big }: { item: Item; big?: boolean }) {
  if (item.kind === 'sealed') return <ProductImage set={item.set} kind={item.sealed} qty={item.qty > 1 ? item.qty : undefined} big={big} />;
  const s = item.s;
  return s.slab ? <Slab s={{ ...s, slab: s.slab }} small={!big} /> : <CardImage id={s.cardId} foil={s.foil} thumb={!big} />;
}

/** Put something up for sale online at your price. Sealed stacks are priced per unit. */
export function ListSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const g = useStore((s) => s.g);
  const have = item.kind === 'sealed' ? sealedCount(g, item.set, item.sealed) : 1;
  const [qty, setQty] = useState(item.kind === 'sealed' ? Math.min(have, item.qty || have) : 1);
  const unit: Item = item.kind === 'sealed' ? { ...item, qty: 1 } : item;
  const v = itemValue(g, unit);
  const [price, setPrice] = useState(Math.max(0.1, Math.round(v * 100) / 100));
  const listed: Item = item.kind === 'sealed' ? { ...item, qty } : item;
  const fake: Listing = { uid: 0, item: listed, price, listedAt: g.hours };
  const net = price - price * feeRate(g) - shipCost(unit, price);
  const full = g.listings.length >= listingLimit(g);
  return (
    <Modal title={itemName(unit)} onClose={onClose} footer={
      <Button kind="primary" wide disabled={full} onClick={() => { if (tryAct((st) => listItem(st, listed, price), 'Listed on the marketplace.')) onClose(); }}>
        {full ? `Listing limit reached (${listingLimit(g)})` : `List ${qty > 1 ? `${qty} × ` : ''}${fmt(price)}`}
      </Button>
    }>
      <div className="sheet-hero"><ItemImage item={unit} big /></div>
      <div className="price-help">
        <div><span>Market</span><b>{fmt(v)}</b></div>
        <div><span>Your price</span><b>{fmt(price)} <Pct price={price} value={v} /></b></div>
        <div><span>You get</span><b className={net > 0 ? 'up' : 'down'}>{fmt(net)}</b></div>
      </div>
      <PriceInput value={price} onChange={setPrice} big />
      <PriceSteps price={price} market={v} onChange={setPrice} />
      {item.kind === 'sealed' && have > 1 && (
        <label className="markup">
          <span>How many: <b>{qty}</b> of {have}</span>
          <input type="range" min={1} max={have} value={qty} onChange={(e) => setQty(parseInt(e.target.value))} />
        </label>
      )}
      <p className="muted small center">{sellEstimate(g, fake)} · no fees, you pay {fmt(shipCost(unit, price))} shipping per sale.</p>
      {(() => {
        const m = flowMult(g, item.kind === 'sealed' ? `s:${item.set}` : `c:${item.s.cardId}`);
        return m < 0.99 ? <p className="small center down">📉 You've been selling a lot of this: its price is down {Math.round((1 - m) * 100)}% for now. It recovers over a few days — each sale pushes it lower.</p>
          : <p className="muted small center">Each sale pushes its market price down a little for a few days — don't flood the market.</p>;
      })()}
    </Modal>
  );
}

/** Pick anything you own to list. */
export function PickToList({ onPick, onClose }: { onPick: (it: Item) => void; onClose: () => void }) {
  const g = useStore((s) => s.g);
  const sealed: Item[] = SET_IDS.flatMap((set) => (['case', 'box', 'pack'] as SealedKind[]).filter((k) => sealedCount(g, set, k) > 0).map((k) => ({ kind: 'sealed', set, sealed: k, qty: sealedCount(g, set, k) }) as Item));
  const singles = ownedSingles(g, 0.25).slice(0, 80);
  return (
    <Modal title="What do you want to sell?" onClose={onClose}>
      {sealed.length > 0 && <h3 className="build-h">Sealed</h3>}
      <div className="pick-cards">
        {sealed.map((it) => (
          <button key={itemName(it)} className="pick" onClick={() => onPick(it)}>
            <ItemImage item={it} />
            <b>{fmt(itemValue(g, { ...it, qty: 1 } as Item))}</b>
          </button>
        ))}
      </div>
      {singles.length > 0 && <h3 className="build-h">Cards and slabs</h3>}
      <div className="pick-cards">
        {singles.map((s) => (
          <button key={`${s.uid}-${s.cardId}-${s.foil}`} className="pick" onClick={() => onPick({ kind: 'single', s })}>
            <ItemImage item={{ kind: 'single', s }} />
            <b>{fmt(itemValue(g, { kind: 'single', s }))}</b>
          </button>
        ))}
      </div>
      {!sealed.length && !singles.length && <p className="muted">Nothing to sell yet.</p>}
    </Modal>
  );
}

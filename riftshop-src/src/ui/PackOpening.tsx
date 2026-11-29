import { useState } from 'react';
import { CARD_BY_ID, SETS, kindLabel, preloadCards, rarityName } from '../data/cards';
import { fmt, rawValue } from '../game/economy';
import type { Pull } from '../game/packs';
import { useStore } from '../store';
import { CardImage } from './CardImage';
import { Button } from './common';
import { ProductImage } from './visuals';

/** Full-screen pack opening: tap to flip each card, rare slots last. */
export function PackOpening() {
  const opening = useStore((s) => s.opening);
  const g = useStore((s) => s.g);
  const [packIdx, setPackIdx] = useState(0);
  const [shown, setShown] = useState(0);
  const [torn, setTorn] = useState(false);
  const [all, setAll] = useState(false);
  if (!opening) return null;
  const pack = opening.packs[packIdx];
  const order = { common: 0, uncommon: 1, rune: 2, rare: 3, foil: 4 };
  const cards = [...pack].sort((a, b) => order[a.slot] - order[b.slot]);
  const done = shown >= cards.length;
  const value = cards.reduce((a, p) => a + rawValue(g, p.cardId, p.foil), 0);
  const totalAll = opening.packs.flat().reduce((a, p) => a + rawValue(g, p.cardId, p.foil), 0);
  const close = () => {
    useStore.getState().setOpening(null);
    setPackIdx(0);
    setShown(0);
    setTorn(false);
    setAll(false);
  };
  const nextPack = () => {
    preloadCards((opening.packs[packIdx + 2] ?? []).map((p) => p.cardId));
    setPackIdx((i) => i + 1);
    setShown(0);
    setTorn(false);
  };
  const current = cards[Math.min(shown, cards.length - 1)];
  const grid = (list: Pull[]) => (
    <div className="summary-grid">
      {list.map((p, i) => (
        <div className="slot" key={i} onClick={() => useStore.getState().showCard(p.cardId)}>
          <CardImage id={p.cardId} foil={p.foil} thumb />
          <span className="tag">{fmt(rawValue(g, p.cardId, p.foil))}</span>
        </div>
      ))}
    </div>
  );
  const byValue = (list: Pull[]) => [...list].sort((a, b) => rawValue(g, b.cardId, b.foil) - rawValue(g, a.cardId, a.foil));
  return (
    <div className="opening">
      <div className="opening-top">
        <span>{SETS[opening.set].name} · pack {packIdx + 1}/{opening.packs.length}</span>
        <button className="x" onClick={close}>✕</button>
      </div>
      {all ? (
        <div className="summary">
          <b>Best pulls from {opening.packs.length} packs</b>
          {grid(byValue(opening.packs.flat()).slice(0, 15))}
          <p>Total value <b>{fmt(totalAll)}</b> ({opening.packs.flat().length} cards)</p>
          <Button kind="primary" onClick={close}>Done</Button>
        </div>
      ) : !torn ? (
        <div className="tear">
          <div className="tear-pack" onClick={() => setTorn(true)}><ProductImage set={opening.set} kind="pack" big /></div>
          <p>Tap the pack to rip it open</p>
          {opening.packs.length > 1 && <Button small kind="ghost" onClick={() => setAll(true)}>Skip to best pulls</Button>}
        </div>
      ) : !done ? (
        <div className="reveal" onClick={() => setShown((n) => n + 1)}>
          <div key={shown} className={`reveal-card ${current.slot === 'rare' || current.slot === 'foil' ? 'big-hit' : ''}`}>
            <CardImage id={current.cardId} foil={current.foil} />
          </div>
          <div className="reveal-info">
            <b>{CARD_BY_ID[current.cardId].name}</b>
            <span>{rarityName(CARD_BY_ID[current.cardId])}{kindLabel(CARD_BY_ID[current.cardId]) ? ` · ${kindLabel(CARD_BY_ID[current.cardId])}` : ''}{current.foil && CARD_BY_ID[current.cardId].kind === 'std' ? ' · Foil' : ''} · {fmt(rawValue(g, current.cardId, current.foil))}</span>
          </div>
          <p className="muted small">Tap for the next card ({shown + 1}/{cards.length})</p>
          <Button small kind="ghost" onClick={() => setShown(cards.length)}>Show all</Button>
        </div>
      ) : (
        <div className="summary">
          {grid(byValue(cards))}
          <p>Pack value <b>{fmt(value)}</b>{opening.packs.length > 1 ? <> · all {opening.packs.length} packs <b>{fmt(totalAll)}</b></> : null}</p>
          <div className="row">
            {packIdx + 1 < opening.packs.length ? (
              <>
                <Button kind="primary" onClick={nextPack}>Next pack</Button>
                <Button onClick={() => setAll(true)}>Skip to best pulls</Button>
              </>
            ) : opening.packs.length > 1 ? (
              <Button kind="primary" onClick={() => setAll(true)}>See all hits</Button>
            ) : (
              <Button kind="primary" onClick={close}>Done</Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

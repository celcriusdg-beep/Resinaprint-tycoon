import { useState } from 'react';
import { dayName, fmt, itemValue } from '../game/economy';
import { feeRate } from '../game/events';
import { acceptVisitor, counterVisitor, currentVisitor, leaveMeetup, meetupToday, passVisitor, startMeetup, upcomingMeetups } from '../game/meetups';
import { tier } from '../game/reputation';
import { acceptOffer, counterOffer, declineOffer, listingLimit, netFor, sellEstimate, setListingPrice, unitValue, unlist } from '../game/selling';
import { itemName } from '../game/sim';
import type { Item } from '../game/types';
import { act, tryAct, useStore } from '../store';
import { Button, Modal, Pct, PriceInput, PriceSteps, Section } from './common';
import { ItemImage, ListSheet, PickToList } from './ListSheet';

/** Selling: your online listings, offers from buyers, and meetups in real life. */
export function SellScreen() {
  const g = useStore((s) => s.g);
  useStore((s) => s.rev);
  const [picking, setPicking] = useState(false);
  const [listing, setListing] = useState<Item | null>(null);
  const [edit, setEdit] = useState<number | null>(null);
  return (
    <div className="screen">
      <Meetups />
      {g.offers.length > 0 && (
        <Section title={`✉️ Offers from buyers (${g.offers.length})`}>
          {g.offers.map((o) => <OfferRow key={o.id} id={o.id} />)}
        </Section>
      )}
      <Section title={`🌐 Your online listings ${g.listings.length}/${listingLimit(g)}`} right={<Button small kind="primary" onClick={() => setPicking(true)}>＋ List</Button>}>
        {g.listings.length === 0 && <p className="muted small">Nothing listed. Tap ＋ List to put cards, slabs or sealed product up on the marketplace. Buyers buy at your price or send offers — even while the app is closed.</p>}
        <p className="muted small">{Math.round(feeRate(g) * 100)}% fee per sale · you pay shipping · {tier(g).icon} {tier(g).name}: up to {listingLimit(g)} listings</p>
        {g.listings.map((l) => {
          const v = unitValue(g, l);
          return (
            <button key={l.uid} className="listing-row" onClick={() => setEdit(l.uid)}>
              <div className="offer-thumb"><ItemImage item={l.item.kind === 'sealed' ? { ...l.item, qty: 1 } : l.item} /></div>
              <div className="offer-info">
                <b>{itemName(l.item)}</b>
                <span className="small">{fmt(l.price)}{l.item.kind === 'sealed' && l.item.qty > 1 ? ' each' : ''} <Pct price={l.price} value={v} /> · market {fmt(v)}</span>
                <span className="muted small">{sellEstimate(g, l)}{g.offers.some((o) => o.listingUid === l.uid) ? ' · ✉️ offer waiting' : ''}</span>
              </div>
              <span className="chev">›</span>
            </button>
          );
        })}
      </Section>
      {picking && <PickToList onPick={(it) => { setPicking(false); setListing(it); }} onClose={() => setPicking(false)} />}
      {listing && <ListSheet item={listing} onClose={() => setListing(null)} />}
      {edit !== null && <EditListing uid={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function EditListing({ uid, onClose }: { uid: number; onClose: () => void }) {
  const g = useStore((s) => s.g);
  useStore((s) => s.rev);
  const l = g.listings.find((x) => x.uid === uid);
  if (!l) return null;
  const v = unitValue(g, l);
  const unit: Item = l.item.kind === 'sealed' ? { ...l.item, qty: 1 } : l.item;
  return (
    <Modal title={itemName(l.item)} onClose={onClose}>
      <div className="sheet-hero"><ItemImage item={unit} big /></div>
      <div className="price-help">
        <div><span>Market</span><b>{fmt(v)}</b></div>
        <div><span>Your price</span><b>{fmt(l.price)} <Pct price={l.price} value={v} /></b></div>
        <div><span>You get</span><b>{fmt(netFor(g, unit, l.price))}</b></div>
      </div>
      <PriceInput value={l.price} onChange={(p) => act((s) => setListingPrice(s, uid, p))} big />
      <PriceSteps price={l.price} market={v} onChange={(p) => act((s) => setListingPrice(s, uid, p))} />
      <p className="muted small center">{sellEstimate(g, l)}</p>
      <Button kind="ghost" wide onClick={() => { act((s) => unlist(s, uid)); onClose(); }}>Take it down</Button>
    </Modal>
  );
}

function OfferRow({ id }: { id: number }) {
  const g = useStore((s) => s.g);
  const o = g.offers.find((x) => x.id === id);
  const l = o && g.listings.find((x) => x.uid === o.listingUid);
  const [counter, setCounter] = useState(l ? Math.round(((o!.amount + l.price) / 2) * 100) / 100 : 0);
  const [msg, setMsg] = useState('');
  if (!o || !l) return null;
  const v = unitValue(g, l);
  return (
    <div className="offer-card">
      <div className="offer-thumb"><ItemImage item={l.item.kind === 'sealed' ? { ...l.item, qty: 1 } : l.item} /></div>
      <div className="offer-info">
        <b>{o.buyer} offers {fmt(o.amount)}</b>
        <span className="small">for your {itemName(l.item.kind === 'sealed' ? { ...l.item, qty: 1 } : l.item)} · listed {fmt(l.price)} · market {fmt(v)} <Pct price={o.amount} value={v} mode="more" /></span>
        {msg && <span className="small chat">{msg}</span>}
        <div className="row wrap">
          <Button kind="primary" small onClick={() => tryAct((s) => acceptOffer(s, id), `Sold to ${o.buyer}!`)}>Accept</Button>
          <Button small kind="ghost" onClick={() => act((s) => declineOffer(s, id))}>Decline</Button>
        </div>
        <PriceSteps price={counter} market={v} onChange={setCounter} />
        <div className="row">
          <PriceInput value={counter} onChange={setCounter} />
          <Button small onClick={() => { const r = act((s) => counterOffer(s, id, counter)); setMsg(r.text); if (r.result !== 'countered') useStore.getState().say(r.text, r.result === 'walked'); }}>Counter</Button>
        </div>
      </div>
    </div>
  );
}

function Meetups() {
  const g = useStore((s) => s.g);
  const [open, setOpen] = useState(false);
  const today = meetupToday(g);
  const went = g.attended.includes(g.day);
  return (
    <Section title="🤝 Meet up in real life">
      {today ? (
        <div className="meetup-card">
          <b>{today.kind === 'fair' ? '🎪' : '🎲'} Today: {today.name}</b>
          <span className="muted small">{today.text} Cash in hand, no fees — and everyone haggles.</span>
          {g.meetup ? <Button kind="gold" onClick={() => setOpen(true)}>Back to the {today.kind === 'fair' ? 'fair' : 'trade night'}</Button>
            : went ? <span className="muted small">You already went today.</span>
            : <Button kind="gold" disabled={g.cash < today.fee} onClick={() => { if (tryAct(startMeetup)) setOpen(true); }}>Go{today.fee ? ` (table ${fmt(today.fee)})` : ''}</Button>}
        </div>
      ) : <p className="muted small">Nothing on today ({dayName(g.day)}).</p>}
      <div className="upcoming">
        {upcomingMeetups(g, 7).map(({ day, info }) => <span key={day} className="small">{dayName(day)} (day {day}): {info.kind === 'fair' ? '🎪' : '🎲'} {info.name}</span>)}
      </div>
      {open && g.meetup && <MeetupSheet onClose={() => setOpen(false)} />}
    </Section>
  );
}

const KIND_ICON = { buyer: '🙋', seller: '🧳', trader: '🔄' };

function MeetupSheet({ onClose }: { onClose: () => void }) {
  const g = useStore((s) => s.g);
  useStore((s) => s.rev);
  const m = g.meetup!;
  const v = currentVisitor(g);
  const [price, setPrice] = useState(v ? v.offer : 0);
  const [said, setSaid] = useState('');
  const [lastId, setLastId] = useState(v?.id);
  if (v && v.id !== lastId) {
    setLastId(v.id);
    setPrice(v.kind === 'buyer' ? Math.round(itemValue(g, v.item) * 1.05) : v.kind === 'seller' ? Math.round(v.offer * 0.8) : 0);
    setSaid('');
  }
  const done = () => { act(leaveMeetup); onClose(); };
  if (!v) {
    return (
      <Modal title={m.kind === 'fair' ? '🎪 Card fair' : '🎲 Trade night'} onClose={done} footer={<Button kind="primary" wide onClick={done}>Head home</Button>}>
        <div className="levelup">
          <div className="notice-icon">🎒</div>
          <b className="levelup-title">That's everyone!</b>
          <span className="notice-text">{m.deals} deal{m.deals === 1 ? '' : 's'} · sold {fmt(m.earned)} · spent {fmt(m.spent)}</span>
        </div>
      </Modal>
    );
  }
  const mv = itemValue(g, v.item);
  return (
    <Modal title={`${m.kind === 'fair' ? '🎪 Card fair' : '🎲 Trade night'} · ${m.index + 1}/${m.visitors.length}`} onClose={onClose}>
      <div className="visitor">
        <div className="visitor-head"><span className="visitor-icon">{KIND_ICON[v.kind]}</span><b>{v.name}</b><span className="badge">{v.kind === 'buyer' ? 'wants to buy' : v.kind === 'seller' ? 'is selling' : 'wants to trade'}</span></div>
        <p className="chat">"{v.line}"</p>
        <div className={`visitor-items${v.kind === 'trader' ? ' two' : ''}`}>
          {v.kind === 'trader' && v.want && (
            <div><span className="muted small">You give</span><ItemImage item={{ kind: 'single', s: v.want }} /><b>{fmt(itemValue(g, { kind: 'single', s: v.want }))}</b></div>
          )}
          <div><span className="muted small">{v.kind === 'buyer' ? 'Your' : v.kind === 'seller' ? 'Their' : 'You get'}</span><ItemImage item={v.item} /><b>market {fmt(mv)}</b></div>
        </div>
        {said && <p className="chat">{said}</p>}
        {v.kind !== 'trader' ? (
          <>
            <Button kind="primary" wide onClick={() => tryAct((s) => acceptVisitor(s), v.kind === 'buyer' ? `Sold for ${fmt(v.offer)}!` : `Bought for ${fmt(v.offer)}!`)}>
              {v.kind === 'buyer' ? `Sell for ${fmt(v.offer)}` : `Buy for ${fmt(v.offer)}`} <Pct price={v.offer} value={mv} mode={v.kind === 'buyer' ? 'more' : 'buy'} />
            </Button>
            <PriceSteps price={price} market={mv} onChange={setPrice} />
            <div className="row">
              <PriceInput value={price} onChange={setPrice} />
              <Button onClick={() => { const r = act((s) => counterVisitor(s, price)); setSaid(r.text); }}>{v.kind === 'buyer' ? 'Ask this' : 'Offer this'}</Button>
            </div>
          </>
        ) : (
          <Button kind="primary" wide onClick={() => tryAct((s) => acceptVisitor(s), 'Traded!')}>Trade</Button>
        )}
        <Button kind="ghost" wide onClick={() => act(passVisitor)}>No thanks</Button>
        <span className="muted small center">Sold {fmt(m.earned)} · spent {fmt(m.spent)} · cash {fmt(g.cash)}</span>
      </div>
    </Modal>
  );
}

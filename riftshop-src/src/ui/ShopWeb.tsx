import { useMemo, useState, type ReactNode } from 'react';
import { CARD_BY_ID, CARDS, GAMES, SETS, gameName, hasFoil, kindLabel, productLabel, rarityName, sealedSets, type GameId, type SetId } from '../data/cards';
import { DAY_HOURS, fmt, productValue, rawValue, sealedValue } from '../game/economy';

/** "1–3 h" / "8–16 h" delivery labels. */
export function deliveryText(h: [number, number]): string {
  return `${h[0]}–${h[1]} h`;
}

/** Time left until a package arrives. */
export function etaText(hoursLeft: number): string {
  if (hoursLeft < 0.75) return 'arriving any minute';
  if (hoursLeft < DAY_HOURS) return `arrives in ~${Math.ceil(hoursLeft)} h`;
  return `arrives in ~${(hoursLeft / DAY_HOURS).toFixed(1)} days`;
}
import { preorder, preorderLimit, preorderPrice, preordered } from '../game/events';
import {
  SELLER_BY_ID, addToCart, allocationResetsIn, bestSingleDeals, wholesaleLeft, cartTotal, checkout, inCart, productName, removeFromCart, sealedOffers, shippingFor, singleOffers,
  type Seller, type WebOffer,
} from '../game/market';
import { tier } from '../game/reputation';
import { inPrint } from '../game/cycles';
import type { Product, SealedKind } from '../game/types';
import { act, tryAct, useStore } from '../store';
import { CardImage } from './CardImage';
import { Button, GameTabs, Modal, Pct, SetSelect, useRemembered } from './common';
import { VaultsSection } from './ExtrasUI';
import { ProductImage, Slab } from './visuals';

type Page = 'sealed' | 'singles' | 'vaults' | 'orders';
const KINDS: SealedKind[] = ['pack', 'box', 'case'];
const TYPE_BADGE: Record<Seller['type'], string> = { store: '🏪 Store', reseller: '💼 Reseller', private: '👤 Private', b2b: '🏭 B2B' };

export function ProductThumb({ p }: { p: Product }) {
  if (p.kind === 'sealed') return <ProductImage set={p.set} kind={p.sealed} />;
  if (p.grade) return <Slab s={{ uid: 0, cardId: p.cardId, foil: p.foil, slab: { ...p.grade, cert: 0, sub: p.grade.company === 'BGS' ? { centering: p.grade.grade, corners: p.grade.grade, edges: p.grade.grade, surface: p.grade.grade } : undefined } }} small />;
  return <CardImage id={p.cardId} foil={p.foil} thumb />;
}

/** The marketplace website: everything for sale from stores, resellers, private sellers and wholesalers. */
export function ShopScreen() {
  const g = useStore((s) => s.g);
  useStore((s) => s.rev);
  const [page, setPage] = useState<Page>('sealed');
  const [cartOpen, setCartOpen] = useState(false);
  const count = g.cart.reduce((n, l) => n + l.qty, 0);
  const shipping = g.orders.filter((o) => o.status === 'shipping').length;
  return (
    <div className="screen web">
      <div className="web-bar">
        <b className="web-logo">🛒 RiftMarket</b>
        <button className="cart-btn" onClick={() => setCartOpen(true)}>🛍️ Cart{count ? <i>{count}</i> : null}</button>
      </div>
      <div className="web-tabs">
        {(['sealed', 'singles', 'vaults', 'orders'] as Page[]).map((p) => (
          <button key={p} className={p === page ? 'on' : ''} onClick={() => setPage(p)}>
            {p === 'sealed' ? 'Sealed' : p === 'singles' ? 'Singles & slabs' : p === 'vaults' ? 'Vaults' : `Orders${shipping ? ` (${shipping})` : ''}`}
          </button>
        ))}
      </div>
      <PreorderBanner />
      {page === 'sealed' && <SealedBrowse />}
      {page === 'singles' && <SinglesBrowse />}
      {page === 'vaults' && <VaultsSection />}
      {page === 'orders' && <Orders />}
      {cartOpen && <Cart onClose={() => setCartOpen(false)} />}
    </div>
  );
}

function PreorderBanner() {
  const g = useStore((s) => s.g);
  const r = g.release;
  if (!r || r.day <= g.day) return null;
  const left = preorderLimit(g) - preordered(g);
  return (
    <div className="preorder">
      <div className="row between"><b>📦 Pre-order: {SETS[r.set].name} restock</b><span className="muted small">arrives day {r.day}</span></div>
      <span className="muted small">Riftside Games takes pre-orders just under MSRP. Prices usually jump on launch day. Your limit: {preorderLimit(g)} boxes ({tier(g).name}).</span>
      <div className="row">
        <Button kind="primary" small disabled={left < 1 || g.cash < preorderPrice(r.set, 'box')} onClick={() => tryAct((s) => preorder(s, 'box'), 'Pre-ordered a box!')}>Box · {fmt(preorderPrice(r.set, 'box'))}</Button>
        <Button small disabled={left < 6 || g.cash < preorderPrice(r.set, 'case')} onClick={() => tryAct((s) => preorder(s, 'case'), 'Pre-ordered a case!')}>Case · {fmt(preorderPrice(r.set, 'case'))}</Button>
        <span className="muted small">{preordered(g)}/{preorderLimit(g)} ordered</span>
      </div>
    </div>
  );
}

function SealedBrowse() {
  const g = useStore((s) => s.g);
  const [game, setGame] = useRemembered<GameId>('riftshop-shop-game', () => 'rb');
  const [picked, setSet] = useState<SetId | null>(null);
  const set = picked && SETS[picked]?.game === game ? picked : sealedSets(game)[0];
  const [open, setOpen] = useState<{ set: SetId; kind: SealedKind } | null>(null);
  return (
    <>
      <GameTabs value={game} onPick={(x) => { if (x !== 'all') { setGame(x); setSet(null); } }} />
      <div className="binder-tools"><SetSelect sets={sealedSets(game)} value={set} onPick={(s) => s !== 'ALL' && setSet(s)} /></div>
      <div className="web-list">
        {KINDS.map((kind) => {
          const all = sealedOffers(g, set, kind);
          const offers = all.filter((o) => o.seller.type !== 'b2b' || tier(g).b2b);
          const b2b = all.find((o) => o.seller.type === 'b2b' && !tier(g).b2b);
          const mkt = sealedValue(g, set, kind);
          return (
            <button key={kind} className="web-item" onClick={() => setOpen({ set, kind })}>
              <div className="web-thumb"><ProductImage set={set} kind={kind} /></div>
              <div className="web-info">
                <b>{SETS[set].name} {productLabel(set, kind)}</b>
                <span className="muted small">Market {fmt(mkt)} · MSRP {fmt(kind === 'pack' ? SETS[set].msrpPack : kind === 'box' ? SETS[set].msrpBox : SETS[set].msrpBox * SETS[set].perCase)}</span>
                {offers.length ? <span className="small">from <b>{fmt(offers[0].price)}</b> <Pct price={offers[0].price} value={mkt} mode="buy" /> · {offers.length} offer{offers.length > 1 ? 's' : ''}</span> : <span className="small down">Sold out everywhere today</span>}
                {kind !== 'pack' && !inPrint(g, set) && <span className="muted small">🏭 Out of print — no wholesale, stores rarely restock</span>}
                {b2b && <span className="muted small">🔒 wholesale {fmt(b2b.price)} for Pro sellers</span>}
              </div>
              <span className="chev">›</span>
            </button>
          );
        })}
      </div>
      <p className="muted small">Stock and prices change every day. Wholesalers (B2B) only carry sets still in print, need Pro seller status and big orders{tier(g).b2b ? <> — your allocation: <b>{wholesaleLeft(g)}</b> of {tier(g).allocation} boxes left this week (resets in {allocationResetsIn(g)} day{allocationResetsIn(g) > 1 ? 's' : ''})</> : ''}. Buying up lots of one thing pushes its price up.</p>
      {open && <OffersSheet title={`${SETS[open.set].name} ${open.kind}`} offers={sealedOffers(g, open.set, open.kind)} market={sealedValue(g, open.set, open.kind)} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Value ranges for browsing singles. */
const RANGES: { id: string; label: string; min: number; max: number }[] = [
  { id: 'any', label: 'Any value', min: 0, max: Infinity },
  { id: 'u5', label: 'Under $5', min: 0, max: 5 },
  { id: '5', label: '$5–25', min: 5, max: 25 },
  { id: '25', label: '$25–100', min: 25, max: 100 },
  { id: '100', label: '$100–500', min: 100, max: 500 },
  { id: '500', label: '$500–2k', min: 500, max: 2000 },
  { id: '2k', label: '$2k+', min: 2000, max: Infinity },
];
type SingleSort = 'value-desc' | 'value-asc' | 'name' | 'newest';
const SINGLE_SORTS: { id: SingleSort; label: string }[] = [
  { id: 'value-desc', label: 'Value: high → low' },
  { id: 'value-asc', label: 'Value: low → high' },
  { id: 'name', label: 'Name A–Z' },
  { id: 'newest', label: 'Newest set' },
];
const SET_ORDER = new Map(Object.keys(SETS).map((s, i) => [s, i]));
const SINGLES_PAGE = 40;

function SinglesBrowse() {
  const g = useStore((s) => s.g);
  const [q, setQ] = useState('');
  const [game, setGame] = useRemembered<GameId | 'all'>('riftshop-singles-game', () => 'all');
  const [range, setRange] = useRemembered<string>('riftshop-singles-range', () => 'any');
  const [sort, setSort] = useRemembered<SingleSort>('riftshop-singles-sort', () => 'value-desc');
  const [limit, setLimit] = useState(SINGLES_PAGE);
  const [card, setCard] = useState<string | null>(null);
  const r = RANGES.find((x) => x.id === range) ?? RANGES[0];
  const allDeals = useMemo(() => bestSingleDeals(g, 3, 120), [g.day]); // eslint-disable-line react-hooks/exhaustive-deps
  const deals = allDeals.filter((o) => {
    if (o.product.kind !== 'single') return false;
    const v = rawValue(g, o.product.cardId, o.product.foil);
    return (game === 'all' || CARD_BY_ID[o.product.cardId].game === game) && v >= r.min && v < r.max;
  }).slice(0, 24);
  const query = q.trim().toLowerCase();
  const browsing = query.length >= 2 || range !== 'any';
  const results = useMemo(() => {
    if (!browsing) return [];
    const list = CARDS.filter((c) => (game === 'all' || c.game === game) && (query.length < 2 || c.name.toLowerCase().includes(query) || c.code.toLowerCase().includes(query)))
      .map((c) => ({ c, v: rawValue(g, c.id, c.kind !== 'std') }))
      .filter((x) => x.v >= r.min && x.v < r.max);
    list.sort((a, b) => {
      switch (sort) {
        case 'value-asc': return a.v - b.v;
        case 'name': return a.c.name.localeCompare(b.c.name) || b.v - a.v;
        case 'newest': return (SETS[b.c.set].date ?? '').localeCompare(SETS[a.c.set].date ?? '') || (SET_ORDER.get(b.c.set) ?? 0) - (SET_ORDER.get(a.c.set) ?? 0) || b.v - a.v;
        default: return b.v - a.v;
      }
    });
    return list;
  }, [browsing, game, query, r, sort, g.day]); // eslint-disable-line react-hooks/exhaustive-deps
  const reset = () => setLimit(SINGLES_PAGE);
  const row = (cardId: string, foil: boolean, from?: number) => {
    const c = CARD_BY_ID[cardId];
    const mkt = rawValue(g, cardId, foil);
    return (
      <button key={cardId + foil} className="web-item" onClick={() => setCard(cardId)}>
        <div className="web-thumb card"><CardImage id={cardId} foil={foil} thumb /></div>
        <div className="web-info">
          <b>{c.name}</b>
          <span className="muted small">{GAMES.find((x) => x.id === c.game)!.icon} {SETS[c.set].name} · {c.code} · {kindLabel(c) || rarityName(c)}</span>
          <span className="small">Market {fmt(mkt)}{from !== undefined && <> · from <b>{fmt(from)}</b> <Pct price={from} value={mkt} mode="buy" /></>}</span>
        </div>
        <span className="chev">›</span>
      </button>
    );
  };
  return (
    <>
      <GameTabs value={game} onPick={(x) => { setGame(x); reset(); }} all />
      <input className="search" type="search" placeholder={`Search ${game === 'all' ? 'any' : gameName(game)} card name or code…`} value={q} onChange={(e) => { setQ(e.target.value); reset(); }} />
      <div className="seg scroll value-filter">
        {RANGES.map((x) => <button key={x.id} className={x.id === range ? 'on' : ''} onClick={() => { setRange(x.id); reset(); }}>{x.label}</button>)}
      </div>
      {browsing ? (
        <>
          <div className="row between">
            <span className="muted small">{results.length.toLocaleString('en-US')} card{results.length === 1 ? '' : 's'}</span>
            <select className="sort" value={sort} onChange={(e) => { setSort(e.target.value as SingleSort); reset(); }} aria-label="Sort">
              {SINGLE_SORTS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </div>
          <div className="web-list">
            {results.slice(0, limit).map((x) => row(x.c.id, x.c.kind !== 'std'))}
            {!results.length && <p className="muted small">No cards match.</p>}
          </div>
          {results.length > limit && <Button wide onClick={() => setLimit((n) => n + SINGLES_PAGE)}>Show more ({(results.length - limit).toLocaleString('en-US')} left)</Button>}
        </>
      ) : (
        <>
          <h3 className="build-h">🔥 Under market today</h3>
          <div className="web-list">{deals.map((o) => o.product.kind === 'single' && row(o.product.cardId, o.product.foil, o.price))}</div>
          <p className="muted small">Search a name or pick a value range to browse every card.</p>
        </>
      )}
      {card && <CardOffers cardId={card} onClose={() => setCard(null)} />}
    </>
  );
}

function CardOffers({ cardId, onClose }: { cardId: string; onClose: () => void }) {
  const g = useStore((s) => s.g);
  const c = CARD_BY_ID[cardId];
  const [foil, setFoil] = useState(c.kind !== 'std');
  return (
    <OffersSheet title={c.name} offers={singleOffers(g, cardId, foil)} market={rawValue(g, cardId, foil)} onClose={onClose}
      top={c.kind === 'std' && hasFoil(c) ? (
        <div className="seg">{[false, true].map((f) => <button key={String(f)} className={f === foil ? 'on' : ''} onClick={() => setFoil(f)}>{f ? 'Foil' : 'Regular'} · {fmt(rawValue(g, cardId, f))}</button>)}</div>
      ) : undefined} />
  );
}

function OffersSheet({ title, offers, market, onClose, top }: { title: string; offers: WebOffer[]; market: number; onClose: () => void; top?: ReactNode }) {
  const g = useStore((s) => s.g);
  useStore((s) => s.rev);
  const [qty, setQty] = useState<Record<string, number>>({});
  return (
    <Modal title={title} onClose={onClose}>
      {top}
      {!offers.length && <p className="muted">Nobody is selling this today. Check back tomorrow.</p>}
      {offers.length > 0 && <p className="muted small"><span className="pct good">green</span> under market · <span className="pct warn">yellow</span> a bit over · <span className="pct bad">red</span> overpriced</p>}
      <div className="offers">
        {offers.map((o, i) => {
          const key = `${o.seller.id}-${i}`;
          const n = qty[key] ?? (o.seller.minBoxes && o.product.kind === 'sealed' && o.product.sealed === 'box' ? o.seller.minBoxes : 1);
          const left = o.stock - inCart(g, o.seller.id, o.product);
          const v = productValue(g, o.product);
          const locked = o.seller.type === 'b2b' && !tier(g).b2b;
          return (
            <div key={key} className={`offer${locked ? ' locked' : ''}`}>
              <div className="offer-thumb"><ProductThumb p={o.product} /></div>
              <div className="offer-info">
                <b>{o.seller.name} <span className="badge">{TYPE_BADGE[o.seller.type]}</span></b>
                <span className="muted small">{o.seller.rating}% · {o.seller.sales.toLocaleString('en-US')} sales · delivery {deliveryText(o.seller.hours)} · {o.seller.ship ? `${fmt(o.seller.ship)} shipping` : 'free shipping'}{o.seller.freeShip ? ` (free over ${fmt(o.seller.freeShip)})` : ''}</span>
                {o.product.kind === 'single' && o.product.grade && <span className="small">{productName(o.product)}</span>}
                <span className="small"><b className="offer-price">{fmt(o.price)}</b> <Pct price={o.price} value={o.product.kind === 'single' && o.product.grade ? v : market} mode="buy" /> · {left} in stock{o.seller.minBoxes ? ` · min ${o.seller.minBoxes} boxes` : ''}</span>
                {locked ? <span className="locked-note">🔒 Business account needed (Pro seller)</span> : (
                  <div className="row">
                    {o.stock > 1 && (
                      <div className="stepper small">
                        <button onClick={() => setQty({ ...qty, [key]: Math.max(1, n - 1) })}>−</button>
                        <b>{n}</b>
                        <button onClick={() => setQty({ ...qty, [key]: Math.min(left, n + 1) })}>+</button>
                      </div>
                    )}
                    <Button kind="primary" small disabled={left < 1} onClick={() => tryAct((s) => addToCart(s, o, Math.min(n, left)), 'Added to cart.')}>{left < 1 ? 'In cart' : `Add · ${fmt(o.price * Math.min(n, Math.max(1, left)))}`}</Button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <RiskNote offers={offers} />
    </Modal>
  );
}

function RiskNote({ offers }: { offers: WebOffer[] }) {
  return offers.some((o) => o.seller.type === 'private' && o.seller.rating < 95) ? <p className="muted small">⚠️ Low-rated private sellers are cheap for a reason: packages sometimes never arrive.</p> : null;
}

function Cart({ onClose }: { onClose: () => void }) {
  const g = useStore((s) => s.g);
  useStore((s) => s.rev);
  const t = cartTotal(g);
  return (
    <Modal title="🛍️ Your cart" onClose={onClose} footer={g.cart.length ? (
      <Button kind="primary" wide disabled={g.cash < t.total} onClick={() => { if (tryAct(checkout, 'Order placed! Track it under Orders.')) onClose(); }}>
        {g.cash < t.total ? `Not enough cash (${fmt(t.total)})` : `Pay ${fmt(t.total)}`}
      </Button>
    ) : undefined}>
      {!g.cart.length && <p className="muted">Your cart is empty.</p>}
      {Object.entries(t.bySeller).map(([id, lines]) => {
        const s = SELLER_BY_ID[id];
        const ship = shippingFor(id, lines);
        return (
          <div key={id} className="cart-group">
            <b>{s.name} <span className="badge">{TYPE_BADGE[s.type]}</span></b>
            {lines.map((l) => (
              <div key={productName(l.product)} className="cart-line">
                <div className="offer-thumb small"><ProductThumb p={l.product} /></div>
                <span>{productName(l.product, l.qty)}</span>
                <b>{fmt(l.price * l.qty)}</b>
                <button className="x small" onClick={() => act((st) => removeFromCart(st, st.cart.indexOf(l)))}>✕</button>
              </div>
            ))}
            <div className="row between small muted"><span>Shipping · {deliveryText(s.hours)}</span><span>{ship ? fmt(ship) : 'free'}</span></div>
          </div>
        );
      })}
      {g.cart.length > 0 && (
        <div className="price-help">
          <div><span>Items</span><b>{fmt(t.items)}</b></div>
          <div><span>Shipping</span><b>{fmt(t.shipping)}</b></div>
          <div><span>Total</span><b>{fmt(t.total)}</b></div>
        </div>
      )}
    </Modal>
  );
}

function Orders() {
  const g = useStore((s) => s.g);
  if (!g.orders.length && !g.preorders.length) return <p className="muted small">No orders yet. Buy something and it shows up here while it's on the way.</p>;
  const status = (o: (typeof g.orders)[number]) => {
    if (o.status === 'shipping') return etaText(o.arriveAt - g.hours);
    return o.status === 'delivered' ? '✅ delivered' : o.status === 'lost' ? '📭 missing — case open' : o.status === 'refunded' ? '💰 refunded' : '❌ lost';
  };
  return (
    <div className="web-list">
      {g.preorders.length > 0 && g.release && (
        <div className="order">
          <b>Riftside Games · pre-order</b>
          <span className="small">{g.preorders.map((p) => `${p.qty}× ${SETS[p.set].name} ${p.sealed}`).join(', ')}</span>
          <span className="muted small">arrives on launch day (day {g.release.day})</span>
        </div>
      )}
      {g.orders.map((o) => (
        <div key={o.id} className={`order ${o.status}`}>
          <div className="row between"><b>{SELLER_BY_ID[o.sellerId].name}</b><span className="small">{fmt(o.paid)}</span></div>
          <span className="small">{o.lines.map((l) => productName(l.product, l.qty)).join(', ')}</span>
          <span className="muted small">{status(o)}</span>
        </div>
      ))}
    </div>
  );
}

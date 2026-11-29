import { useMemo, useState } from 'react';
import { CARD_BY_ID, RARITY_ORDER, SET_IDS, SETS, binderSets, gameName, hasFoil, kindBadge, kindLabel, rarityName, setCards, type GameId, type SetId } from '../data/cards';
import { fmt, marketMult, rawValue, singleValue } from '../game/economy';
import { COMPANIES, slabTitle } from '../game/grading';
import { BUYLIST_RATE, sellToBuylist } from '../game/selling';
import { rawCount, sendToGrading } from '../game/sim';
import type { Company, Item, Single } from '../game/types';
import { Slab } from './visuals';
import { act, tryAct, useStore } from '../store';
import { CardImage, RARITY_COLOR } from './CardImage';
import { Button, GameTabs, Modal, Section, SetSelect } from './common';
import { ListSheet } from './ListSheet';

type Filter = 'all' | 'owned' | 'missing';
type Printing = 'all' | 'std' | 'alt' | 'over' | 'sig';

function printings(game: GameId): { id: Printing; label: string }[] {
  const list: { id: Printing; label: string }[] = [{ id: 'all', label: 'All printings' }, { id: 'std', label: 'Regular' }];
  if (game === 'op') return [...list, { id: 'alt', label: 'Alt art' }, { id: 'over', label: 'Manga / SP / Gold' }];
  if (game === 'mtg') return [...list, { id: 'alt', label: 'Borderless / Showcase' }, { id: 'over', label: 'Special foil' }, { id: 'sig', label: 'Signed' }];
  return [...list, { id: 'alt', label: 'Alt art' }, { id: 'over', label: 'Overnumbered' }, { id: 'sig', label: 'Signed' }];
}

const PAGE = 150;
type Sort = 'number' | 'value-desc' | 'value-asc' | 'name' | 'rarity' | 'owned';

const SORTS: { id: Sort; label: string }[] = [
  { id: 'number', label: 'Card number' },
  { id: 'value-desc', label: 'Value: high → low' },
  { id: 'value-asc', label: 'Value: low → high' },
  { id: 'name', label: 'Name A–Z' },
  { id: 'rarity', label: 'Rarity' },
  { id: 'owned', label: 'Most owned' },
];

const SORT_KEY = 'riftshop-binder-sort';
const ORDER = new Map(SET_IDS.map((s, i) => [s, i]));
const setOrder = (s: SetId) => ORDER.get(s) ?? 0;

export function BinderScreen() {
  const [view, setView] = useState<'cards' | 'slabs'>('cards');
  const g = useStore((s) => s.g);
  return (
    <div className="screen">
      <div className="seg big">
        <button className={view === 'cards' ? 'on' : ''} onClick={() => setView('cards')}>📖 Cards</button>
        <button className={view === 'slabs' ? 'on' : ''} onClick={() => setView('slabs')}>🏅 Slabs & grading{g.grading.length ? ` (${g.grading.length})` : ''}</button>
      </div>
      {view === 'cards' ? <Cards /> : <Slabs />}
    </div>
  );
}

function Cards() {
  const g = useStore((s) => s.g);
  useStore((s) => s.rev);
  // Open on the set you own the most of.
  const [set, setSetState] = useState<SetId | 'ALL'>(() => {
    const n: Record<string, number> = {};
    for (const id of Object.keys(g.seen)) if (CARD_BY_ID[id]) n[CARD_BY_ID[id].set] = (n[CARD_BY_ID[id].set] ?? 0) + 1;
    return (Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] as SetId) ?? 'VEN';
  });
  const [game, setGameState] = useState<GameId>(() => (set === 'ALL' ? 'rb' : SETS[set].game));
  const [limit, setLimit] = useState(PAGE);
  const setSet = (s: SetId | 'ALL') => { setSetState(s); setLimit(PAGE); };
  const setGame = (x: GameId) => {
    setGameState(x);
    // Jump to the set of this game you own the most of, else its newest set.
    const n: Record<string, number> = {};
    for (const id of Object.keys(g.seen)) { const c = CARD_BY_ID[id]; if (c?.game === x) n[c.set] = (n[c.set] ?? 0) + 1; }
    setSet((Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] as SetId) ?? binderSets(x)[0]);
    setPrinting('all');
  };
  const [filter, setFilter] = useState<Filter>('all');
  const [printing, setPrinting] = useState<Printing>('all');
  const [query, setQuery] = useState('');
  const [sort, setSortState] = useState<Sort>(() => {
    try { return (localStorage.getItem(SORT_KEY) as Sort) || 'number'; } catch { return 'number'; }
  });
  const setSort = (v: Sort) => { setSortState(v); try { localStorage.setItem(SORT_KEY, v); } catch { /* ignore */ } };
  const all = useMemo(() => (set === 'ALL' ? binderSets(game).flatMap((s) => setCards(s)) : setCards(set)), [set, game]);
  const owned = (id: string) => (g.cards[id]?.[0] ?? 0) + (g.cards[id]?.[1] ?? 0);
  const value = (id: string) => rawValue(g, id, false);
  const q = query.trim().toLowerCase();
  const list = all
    .filter((c) => printing === 'all' || c.kind === printing)
    .filter((c) => filter === 'all' || (filter === 'owned' ? owned(c.id) > 0 : !g.seen[c.id]))
    .filter((c) => !q || c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q))
    .sort((a, b) => {
      switch (sort) {
        case 'value-desc': return value(b.id) - value(a.id);
        case 'value-asc': return value(a.id) - value(b.id);
        case 'name': return a.name.localeCompare(b.name);
        case 'rarity': return RARITY_ORDER[b.rarity] - RARITY_ORDER[a.rarity] || value(b.id) - value(a.id);
        case 'owned': return owned(b.id) - owned(a.id) || value(b.id) - value(a.id);
        default: return setOrder(a.set) - setOrder(b.set) || a.n - b.n || a.code.localeCompare(b.code);
      }
    });
  const base = all.filter((c) => c.kind === 'std');
  const have = base.filter((c) => g.seen[c.id]).length;
  const ownedValue = list.reduce((t, c) => t + (g.cards[c.id]?.[0] ?? 0) * rawValue(g, c.id, false) + (g.cards[c.id]?.[1] ?? 0) * rawValue(g, c.id, true), 0);
  return (
    <>
      <GameTabs value={game} onPick={(x) => x !== 'all' && setGame(x)} />
      <div className="binder-tools">
        <SetSelect sets={binderSets(game)} value={set} onPick={setSet} all={`All ${gameName(game)} sets`} />
      </div>
      <div className="binder-head">
        <div>
          <b>{set === 'ALL' ? `All ${gameName(game)} sets` : SETS[set].name}</b>
          <div className="muted small">{have}/{base.length} regular cards · {all.filter((c) => c.kind === 'alt' && g.seen[c.id]).length}/{all.filter((c) => c.kind === 'alt').length} alt art · {all.filter((c) => (c.kind === 'over' || c.kind === 'sig') && g.seen[c.id]).length}/{all.filter((c) => c.kind === 'over' || c.kind === 'sig').length} {game === 'rb' ? 'overnumbered' : 'special'}</div>
          <div className="bar"><div style={{ width: `${(have / Math.max(1, base.length)) * 100}%` }} /></div>
        </div>
        <div className="seg">
          {(['all', 'owned', 'missing'] as Filter[]).map((f) => <button key={f} className={f === filter ? 'on' : ''} onClick={() => { setFilter(f); setLimit(PAGE); }}>{f}</button>)}
        </div>
      </div>
      <div className="seg scroll">
        {printings(game).map((p) => (
          <button key={p.id} className={p.id === printing ? (p.id === 'over' || p.id === 'sig' ? 'on gold' : 'on') : ''} onClick={() => { setPrinting(p.id); setLimit(PAGE); }}>{p.label}</button>
        ))}
      </div>
      <div className="binder-tools">
        <input className="search" type="search" placeholder="Search name or code" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} />
        <select className="sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
          {SORTS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </div>
      <div className="muted small">{list.length} cards{ownedValue > 0 ? ` · your copies worth ${fmt(ownedValue)}` : ''}</div>
      <div className="grid3">
        {list.slice(0, limit).map((c) => {
          const n = owned(c.id);
          return (
            <div className="slot" key={c.id} onClick={() => useStore.getState().showCard(c.id)}>
              <CardImage id={c.id} thumb dim={!g.seen[c.id]} />
              <span className="tag">{fmt(value(c.id))}</span>
              {n > 0 && <span className="count">×{n}</span>}
              {!g.seen[c.id] && <span className="code">{c.code.split('/')[0]}</span>}
              {c.kind !== 'std' && <span className={`kind-badge ${c.kind}`}>{kindBadge(c)}</span>}
            </div>
          );
        })}
        {list.length === 0 && <p className="muted small">No cards match.</p>}
      </div>
      {list.length > limit && <Button wide onClick={() => setLimit((n) => n + PAGE * 2)}>Show more ({list.length - limit} left)</Button>}
    </>
  );
}

function Slabs() {
  const g = useStore((s) => s.g);
  useStore((s) => s.rev);
  const slabs = [...g.slabs].sort((a, b) => singleValue(g, b) - singleValue(g, a));
  return (
    <>
      <Section title={`At the graders (${g.grading.length})`}>
        {g.grading.length === 0 && <p className="muted small">Nothing at PSA or Beckett. Tap a card you own → Grade it.</p>}
        {g.grading.map((j) => {
          const left = Math.max(0, j.readyAt - g.hours);
          const total = Math.max(0.01, j.readyAt - j.sentAt);
          return (
            <div className="listing" key={j.uid}>
              <CardImage id={j.cardId} foil={j.foil} thumb />
              <div className="listing-info">
                <b>{CARD_BY_ID[j.cardId].name}</b>
                <span className="small"><b className={j.company === 'PSA' ? 'psa-txt' : 'bgs-txt'}>{j.company === 'PSA' ? 'PSA' : 'Beckett'}</b> {j.tier} · back in {left < 1 ? `${Math.max(1, Math.round(left * 60))} min` : `${left.toFixed(1)} h`}</span>
                <div className="bar"><div style={{ width: `${(1 - left / total) * 100}%` }} /></div>
              </div>
            </div>
          );
        })}
      </Section>
      <Section title={`Your slabs (${slabs.length})`}>
        {slabs.length === 0 && <p className="muted small">Graded cards come back in PSA or Beckett slabs. You can also buy slabs on the Shop tab.</p>}
        <div className="slab-grid">
          {slabs.map((s) => (
            <div key={s.uid} onClick={() => useStore.getState().showCard(s.cardId)}>
              <Slab s={{ ...s, slab: s.slab! }} small />
              <div className="slab-val"><span>{slabTitle(s.slab!)}</span><b>{fmt(singleValue(g, s))}</b></div>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}

/** Card details and everything you can do with your copies. */
export function CardModal() {
  const id = useStore((s) => s.cardId);
  const g = useStore((s) => s.g);
  useStore((s) => s.rev);
  const [action, setAction] = useState<{ s: Single; mode: 'grade' } | null>(null);
  const [listing, setListing] = useState<Item | null>(null);
  const [company, setCompany] = useState<Company>('PSA');
  const [tier, setTier] = useState('regular');
  if (!id) return null;
  const c = CARD_BY_ID[id];
  const close = () => { setAction(null); useStore.getState().showCard(null); };
  const trend = marketMult(g, c);
  const copies: { s: Single; label: string }[] = [];
  for (const foil of [false, true]) {
    if (rawCount(g, id, foil) > 0) copies.push({ s: { uid: 0, cardId: id, foil }, label: `${foil && c.kind === 'std' ? 'Foil' : 'Raw'} ×${rawCount(g, id, foil)}` });
  }
  for (const sl of g.slabs.filter((x) => x.cardId === id)) copies.push({ s: sl, label: slabTitle(sl.slab!) });
  const pickCompany = (co: Company) => { setCompany(co); setTier(COMPANIES[co].tiers[1].id); };
  const t = COMPANIES[company].tiers.find((x) => x.id === tier) ?? COMPANIES[company].tiers[1];
  return (
    <Modal title={c.name} onClose={close}>
      <div className="card-detail">
        <CardImage id={id} foil={c.kind !== 'std'} />
        <div className="cd-info">
          <span className="pill" style={{ background: RARITY_COLOR[c.rarity] }}>{rarityName(c)}</span>
          {c.kind !== 'std' && <span className="pill gold">{kindLabel(c)}</span>}
          <div className="muted small">{gameName(c.game)} · {SETS[c.set].name} · {[c.code, c.type, c.domains.join('/')].filter(Boolean).join(' · ')}</div>
          <div className="price-big">{fmt(rawValue(g, id, false))}</div>
          <div className="muted small">
            Real TCGplayer price {fmt(c.price)}{c.est ? ' (estimated)' : ''} · in-game market {trend >= 1 ? '+' : ''}{Math.round((trend - 1) * 100)}%
            {c.kind === 'std' && hasFoil(c) && <> · foil {fmt(rawValue(g, id, true))}</>}
          </div>
        </div>
      </div>
      {copies.length === 0 && <p className="muted small center">You don't own this card yet.</p>}
      {!action && copies.map(({ s, label }) => (
        <div className="copy-row" key={`${s.uid}-${s.foil}`}>
          {s.slab && <div className="copy-slab"><Slab s={{ ...s, slab: s.slab }} small /></div>}
          <div><b>{label}</b><div className="muted small">worth {fmt(singleValue(g, s))}</div></div>
          <div className="row wrap">
            <Button small kind="primary" onClick={() => setListing({ kind: 'single', s })}>Sell online</Button>
            {!s.slab && <Button small kind="gold" onClick={() => { pickCompany('PSA'); setAction({ s, mode: 'grade' }); }}>Grade it</Button>}
            <Button small kind="ghost" onClick={() => {
              const v = act((st) => sellToBuylist(st, { kind: 'single', s }));
              if (v > 0) useStore.getState().say(`Sold to a store buylist for ${fmt(v)}.`);
            }}>Store buylist {fmt(singleValue(g, s) * BUYLIST_RATE)}</Button>
          </div>
        </div>
      ))}
      {action && action.mode === 'grade' && (
        <div className="action-box">
          <b>Send for grading</b>
          <div className="companies">
            {(['PSA', 'BGS'] as Company[]).map((co) => (
              <button key={co} className={`co ${co.toLowerCase()}${co === company ? ' on' : ''}`} onClick={() => pickCompany(co)}>
                <b>{co === 'PSA' ? 'PSA' : 'BECKETT'}</b><span>{COMPANIES[co].full}</span>
              </button>
            ))}
          </div>
          <p className="muted small">{COMPANIES[company].blurb}</p>
          <div className="tiers">
            {COMPANIES[company].tiers.map((x) => (
              <button key={x.id} className={x.id === t.id ? 'on' : ''} onClick={() => setTier(x.id)}>
                <b>{x.name}</b><span>{`${fmt(x.fee)} · ${x.hours < 1 ? `${x.hours * 60} min` : `${x.hours} h`}`}</span>
              </button>
            ))}
          </div>
          <p className="muted small">The grade is luck of the draw. Worth {fmt(singleValue(g, action.s))} raw — a {company === 'PSA' ? 'PSA 10' : 'BGS 9.5'} would be about {fmt(singleValue(g, { ...action.s, slab: company === 'PSA' ? { company: 'PSA', grade: 10, cert: 0 } : { company: 'BGS', grade: 9.5, cert: 0 } }))}, a {company === 'PSA' ? 'PSA 7' : 'BGS 8'} about {fmt(singleValue(g, { ...action.s, slab: company === 'PSA' ? { company: 'PSA', grade: 7, cert: 0 } : { company: 'BGS', grade: 8, cert: 0 } }))}.</p>
          <div className="row">
            <Button kind="primary" onClick={() => { if (tryAct((st) => sendToGrading(st, action.s, company, t.id), `Sent to ${company}.`)) setAction(null); }}>Send to {company} ({fmt(t.fee)})</Button>
            <Button kind="ghost" onClick={() => setAction(null)}>Cancel</Button>
          </div>
        </div>
      )}
      {listing && <ListSheet item={listing} onClose={() => setListing(null)} />}
    </Modal>
  );
}

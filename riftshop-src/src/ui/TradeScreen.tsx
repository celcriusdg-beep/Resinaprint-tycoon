import { useState } from 'react';
import { CARD_BY_ID } from '../data/cards';
import { DAY_HOURS, fmt, singleValue } from '../game/economy';
import { tier } from '../game/reputation';
import { ownedSingles, owns } from '../game/sim';
import { STYLES, acceptCounter, acceptTradeOffer, checkTrade, declineTradeOffer, proposeTrade, wants, type TradeAnswer } from '../game/trading';
import type { Single } from '../game/types';
import { act, tryAct, useStore } from '../store';
import { Button, Modal, PriceInput, Section } from './common';
import { ItemImage } from './ListSheet';

const key = (s: Single) => `${s.uid}|${s.cardId}|${s.foil}`;
const total = (g: ReturnType<typeof useStore.getState>['g'], list: Single[]) => list.reduce((n, s) => n + singleValue(g, s), 0);

function Thumbs({ list, size = 'small' }: { list: Single[]; size?: 'small' | 'tiny' }) {
  return <div className={`thumbs ${size}`}>{list.map((s, i) => <div key={i}><ItemImage item={{ kind: 'single', s }} /></div>)}</div>;
}

/** Trading with other players. */
export function TradeScreen() {
  const g = useStore((s) => s.g);
  useStore((s) => s.rev);
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="screen">
      {g.tradeInbox.length > 0 && (
        <Section title={`📨 Trade offers for you (${g.tradeInbox.length})`}>
          {g.tradeInbox.map((o) => {
            const give = total(g, o.give) + Math.max(0, o.cash);
            const get = total(g, o.want) + Math.max(0, -o.cash);
            const have = o.want.every((s) => owns(g, s));
            return (
              <div key={o.id} className="trade-offer">
                <b>{STYLES[o.style].icon} {o.name} <span className="muted small">· expires {o.expires - g.hours > DAY_HOURS ? 'tomorrow' : 'today'}</span></b>
                <p className="chat">"{o.text}"</p>
                <div className="trade-sides">
                  <div><span className="muted small">They give · {fmt(give)}</span><Thumbs list={o.give} />{o.cash > 0 && <span className="small">+ {fmt(o.cash)} cash</span>}</div>
                  <span className="trade-arrow">⇄</span>
                  <div><span className="muted small">You give · {fmt(get)}</span><Thumbs list={o.want} />{o.cash < 0 && <span className="small">+ {fmt(-o.cash)} cash</span>}</div>
                </div>
                <ValueBar give={get} get={give} />
                <div className="row">
                  <Button kind="primary" small disabled={!have} onClick={() => tryAct((s) => acceptTradeOffer(s, o.id), 'Trade done! 🤝')}>{have ? 'Accept' : "You don't have it"}</Button>
                  <Button kind="ghost" small onClick={() => act((s) => declineTradeOffer(s, o.id))}>Decline</Button>
                </div>
              </div>
            );
          })}
        </Section>
      )}
      <Section title="🔄 Trade board" right={<span className="muted small">new posts every 2 days</span>}>
        <p className="muted small">People post what they have and what they want. Cards on their want list are worth more to them — that's how you trade up. {tier(g).trade > 0 ? `As a ${tier(g).name}, people trust you a bit more.` : ''}</p>
        {g.traders.map((t) => {
          const matches = ownedSingles(g, 0).filter((s) => wants(t, s));
          return (
            <button key={t.id} className="trader" onClick={() => setOpen(t.id)} disabled={t.patience <= 0}>
              <div className="row between"><b>{STYLES[t.style].icon} {t.name} <span className="badge">{STYLES[t.style].label}</span></b><span className="muted small">{t.rating}%</span></div>
              <span className="muted small">"{t.note}"</span>
              <span className="small">Has:</span>
              <Thumbs list={t.have} size="tiny" />
              <span className="small">Wants: {t.wants.slice(0, 4).map((id) => CARD_BY_ID[id].name).join(', ')}{t.wants.length > 4 ? ` +${t.wants.length - 4}` : ''}{t.wantsTag ? ` · anything ${t.wantsTag}` : ''}</span>
              {matches.length > 0 && <span className="small up">✨ You have {matches.length} card{matches.length > 1 ? 's' : ''} they want</span>}
              {t.patience <= 0 && <span className="small down">Not answering anymore today</span>}
            </button>
          );
        })}
      </Section>
      {open !== null && <TradeBuilder traderId={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ValueBar({ give, get }: { give: number; get: number }) {
  const sum = Math.max(0.01, give + get);
  const diff = get - give;
  return (
    <div className="value-bar">
      <div className="vb"><div className="vb-give" style={{ width: `${(give / sum) * 100}%` }} /><div className="vb-get" style={{ width: `${(get / sum) * 100}%` }} /></div>
      <span className={`small ${diff >= 0 ? 'up' : 'down'}`}>{diff >= 0 ? `You gain ${fmt(diff)} in market value` : `You lose ${fmt(-diff)} in market value`}</span>
    </div>
  );
}

function TradeBuilder({ traderId, onClose }: { traderId: number; onClose: () => void }) {
  const g = useStore((s) => s.g);
  useStore((s) => s.rev);
  const t = g.traders.find((x) => x.id === traderId);
  const [give, setGive] = useState<Single[]>([]);
  const [get, setGet] = useState<Single[]>([]);
  const [cash, setCash] = useState(0);
  const [answer, setAnswer] = useState<TradeAnswer | null>(null);
  if (!t) return null;
  const mine = ownedSingles(g, 0.5);
  const sortedMine = [...mine.filter((s) => wants(t, s)), ...mine.filter((s) => !wants(t, s))].slice(0, 60);
  const toggle = (list: Single[], set: (l: Single[]) => void, s: Single) => {
    setAnswer(null);
    set(list.some((x) => key(x) === key(s)) ? list.filter((x) => key(x) !== key(s)) : [...list, s]);
  };
  const giveV = total(g, give) + Math.max(0, cash);
  const getV = total(g, get) + Math.max(0, -cash);
  const send = () => {
    const r = act((s) => proposeTrade(s, t.id, give, get, cash));
    setAnswer(r);
    if (r.ok) { setGive([]); setGet([]); setCash(0); }
  };
  const takeCounter = () => {
    const r = act((s) => acceptCounter(s, t.id, give, get, cash + (answer?.counter ?? 0)));
    setAnswer(r);
    if (r.ok) { setGive([]); setGet([]); setCash(0); }
  };
  const picker = (list: Single[], selected: Single[], set: (l: Single[]) => void, wantMark: boolean) => (
    <div className="trade-pick">
      {list.map((s) => {
        const on = selected.some((x) => key(x) === key(s));
        return (
          <button key={key(s)} className={`pick${on ? ' on' : ''}`} onClick={() => toggle(selected, set, s)}>
            <ItemImage item={{ kind: 'single', s }} />
            <b>{fmt(singleValue(g, s))}</b>
            {wantMark && wants(t, s) && <span className="want-tag">WANTED</span>}
          </button>
        );
      })}
    </div>
  );
  return (
    <Modal title={`${STYLES[t.style].icon} Trade with ${t.name}`} onClose={onClose} footer={
      <div className="trade-foot">
        <ValueBar give={giveV} get={getV} />
        {answer && <p className={`chat ${answer.ok ? 'good' : ''}`}>{answer.text}</p>}
        {answer?.counter ? (
          <div className="row">
            <Button kind="gold" disabled={g.cash < cash + answer.counter} onClick={takeCounter}>Add {fmt(answer.counter)} — deal</Button>
            <Button kind="ghost" onClick={() => setAnswer(null)}>No</Button>
          </div>
        ) : (
          <Button kind="primary" wide disabled={(!give.length && !get.length) || t.patience <= 0} onClick={send}>Send offer</Button>
        )}
      </div>
    }>
      <p className="muted small">"{t.note}" · {STYLES[t.style].label} · {t.patience} tr{t.patience === 1 ? 'y' : 'ies'} left today</p>
      <h3 className="build-h">Their cards — tap what you want</h3>
      {t.have.length ? picker(t.have, get, setGet, false) : <p className="muted small">They traded everything away.</p>}
      <h3 className="build-h">Your cards — tap what you offer</h3>
      {mine.length ? picker(sortedMine, give, setGive, true) : <p className="muted small">You have no cards to trade yet.</p>}
      <h3 className="build-h">Cash</h3>
      <div className="row between">
        <div className="seg">
          <button className={cash >= 0 ? 'on' : ''} onClick={() => setCash(Math.abs(cash))}>I add</button>
          <button className={cash < 0 ? 'on' : ''} onClick={() => setCash(-Math.abs(cash))}>I ask</button>
        </div>
        <PriceInput value={Math.abs(cash)} onChange={(v) => { setAnswer(null); setCash(cash < 0 ? -Math.max(0, v) : Math.max(0, v)); }} />
      </div>
      <p className="muted small">Market values: you give {fmt(giveV)}, you get {fmt(getV)}. {give.some((s) => wants(t, s)) ? 'Cards on their want list count for more to them.' : 'Tip: offer cards on their want list (marked WANTED).'}</p>
      <p className="muted small">{checkTrade(g, t, give, get, cash).ratio >= 1.15 ? '😃 They\'ll probably like this.' : ''}</p>
    </Modal>
  );
}

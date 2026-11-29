import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { act, useStore } from '../store';
import { fmt } from '../game/economy';
import { vsMarket } from '../game/extras';
import { GAMES, SETS, type GameId, type SetId } from '../data/cards';

export function Button({ children, onClick, kind = 'default', disabled, small, wide }: {
  children: ReactNode; onClick?: () => void; kind?: 'default' | 'primary' | 'danger' | 'ghost' | 'gold'; disabled?: boolean; small?: boolean; wide?: boolean;
}) {
  return (
    <button className={`btn ${kind}${small ? ' small' : ''}${wide ? ' wide' : ''}`} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export function Toast() {
  const t = useStore((s) => s.toast);
  const [shown, setShown] = useState<typeof t>(null);
  useEffect(() => {
    if (!t) return;
    setShown(t);
    const h = setTimeout(() => setShown(null), 2600);
    return () => clearTimeout(h);
  }, [t]);
  if (!shown) return null;
  return <div className={`toast${shown.bad ? ' bad' : ''}`}>{shown.text}</div>;
}

/**
 * Bottom sheet. Rendered straight into <body> so it always sits above the tab bar and scrolls on its
 * own (on iPhone a sheet inside the scrolling page gets trapped under the tabs). `footer` stays pinned
 * at the bottom of the sheet.
 */
export function Modal({ children, onClose, title, footer }: { children: ReactNode; onClose: () => void; title?: string; footer?: ReactNode }) {
  useEffect(() => {
    document.body.classList.add('sheet-open');
    return () => document.body.classList.remove('sheet-open');
  }, []);
  return createPortal(
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <b>{title}</b>
          <button className="x" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Price input with − / + steps. */
export function PriceInput({ value, onChange, big }: { value: number; onChange: (v: number) => void; big?: boolean }) {
  const step = value >= 100 ? 5 : value >= 10 ? 1 : value >= 1 ? 0.25 : 0.05;
  return (
    <div className={`price-input${big ? ' big' : ''}`}>
      <button onClick={() => onChange(Math.max(0.05, +(value - step).toFixed(2)))}>−</button>
      <input inputMode="decimal" value={value} onChange={(e) => { const v = parseFloat(e.target.value); if (!isNaN(v)) onChange(v); }} />
      <button onClick={() => onChange(+(value + step).toFixed(2))}>+</button>
    </div>
  );
}

/**
 * "+12%" vs market, coloured by what's good for you:
 * buy  — paying: under market is green, a bit over yellow, well over red.
 * sell — your asking price: market or a bit above is green; yellow from +30% (sells slower), red past +45%
 *        (barely sells); under market is yellow (sells fast, but you give value away).
 * more — money coming to you (offers, raffle takings): above market green, below red.
 */
export function Pct({ price, value, mode = 'sell', moreIsBetter }: { price: number; value: number; mode?: 'buy' | 'sell' | 'more'; moreIsBetter?: boolean }) {
  const m = vsMarket(price, value);
  if (!m.text) return null;
  const pct = (price / value - 1) * 100;
  const how = moreIsBetter ? 'more' : mode;
  const tone = how === 'buy' ? (pct <= 0.5 ? 'good' : pct <= 10 ? 'warn' : 'bad')
    : how === 'more' ? (pct >= -0.5 ? 'good' : pct >= -15 ? 'warn' : 'bad')
    : pct < -0.5 ? 'warn' : pct <= 30 ? 'good' : pct <= 45 ? 'warn' : 'bad';
  return <span className={`pct ${tone}`}>{m.text}</span>;
}


/** A row of choice chips. */
export function Chips({ label, value, options, fmt: f, onPick }: { label: string; value: number; options: number[]; fmt: (v: number) => string; onPick: (v: number) => void }) {
  return (
    <div className="chips-row">
      <span className="muted small">{label}</span>
      <div className="chips">{options.map((o) => <button key={o} className={o === value ? 'on' : ''} onClick={() => onPick(o)}>{f(o)}</button>)}</div>
    </div>
  );
}

/** One popup at a time for news, launches and results. */
export function NoticePopup() {
  const g = useStore((s) => s.g);
  const n = g.notices[0];
  if (!n) return null;
  const close = () => act((s) => { s.notices.shift(); });
  return (
    <Modal title="" onClose={close} footer={<Button kind="primary" wide onClick={close}>{g.notices.length > 1 ? 'Next' : 'OK'}</Button>}>
      <div className="levelup">
        <div className="notice-icon">{n.icon}</div>
        <b className="levelup-title">{n.title}</b>
        <span className="notice-text">{n.text}</span>
      </div>
    </Modal>
  );
}

/** Simple line chart of net worth per day. */
export function WorthChart({ points }: { points: { day: number; v: number }[] }) {
  if (points.length < 2) return <p className="muted small">The graph fills in as the days go by.</p>;
  const W = 320, H = 110, P = 6;
  const min = Math.min(...points.map((p) => p.v)), max = Math.max(...points.map((p) => p.v));
  const span = Math.max(1, max - min);
  const x = (i: number) => P + (i / (points.length - 1)) * (W - 2 * P);
  const y = (v: number) => H - P - ((v - min) / span) * (H - 2 * P);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const up = points[points.length - 1].v >= points[0].v;
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <path d={`${d} L${x(points.length - 1)},${H} L${x(0)},${H} Z`} className={`area${up ? '' : ' down'}`} />
        <path d={d} className={`line${up ? '' : ' down'}`} />
      </svg>
      <div className="chart-axis"><span>Day {points[0].day}</span><span>{fmt(min)} – {fmt(max)}</span><span>Day {points[points.length - 1].day}</span></div>
    </div>
  );
}

const STEPS = [-0.2, -0.05, -0.01, 0.01, 0.05, 0.2];

/** Nudge a price: each button adds or takes off that % of the current price. "Market" resets it. */
export function PriceSteps({ price, market, onChange }: { price: number; market: number; onChange: (p: number) => void }) {
  const set = (p: number) => onChange(Math.max(0.05, Math.round(p * 100) / 100));
  return (
    <div className="price-steps">
      {STEPS.slice(0, 3).map((x) => <button key={x} className="minus" onClick={() => set(price * (1 + x))}>−{Math.round(-x * 100)}%</button>)}
      <button className="mkt" onClick={() => set(market)}>Market</button>
      {STEPS.slice(3).map((x) => <button key={x} className="plus" onClick={() => set(price * (1 + x))}>+{Math.round(x * 100)}%</button>)}
    </div>
  );
}

/** Riftbound / One Piece / Magic tabs; the choice is remembered per screen. */
export function GameTabs({ value, onPick, all }: { value: GameId | 'all'; onPick: (g: GameId | 'all') => void; all?: boolean }) {
  return (
    <div className="set-tabs game-tabs">
      {all && <button className={value === 'all' ? 'on' : ''} onClick={() => onPick('all')}>All games</button>}
      {GAMES.map((x) => <button key={x.id} className={x.id === value ? 'on' : ''} onClick={() => onPick(x.id)}>{x.icon} {x.name}</button>)}
    </div>
  );
}

export function useRemembered<T extends string>(key: string, initial: () => T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try { return (localStorage.getItem(key) as T) || initial(); } catch { return initial(); }
  });
  return [v, (next: T) => { setV(next); try { localStorage.setItem(key, next); } catch { /* ignore */ } }];
}

/** A dropdown of sets. */
export function SetSelect({ sets, value, onPick, all }: { sets: SetId[]; value: SetId | 'ALL'; onPick: (s: SetId | 'ALL') => void; all?: string }) {
  return (
    <select className="sort set-select" value={value} onChange={(e) => onPick(e.target.value as SetId)} aria-label="Set">
      {all && <option value="ALL">{all}</option>}
      {sets.map((s) => <option key={s} value={s}>{SETS[s].name}</option>)}
    </select>
  );
}

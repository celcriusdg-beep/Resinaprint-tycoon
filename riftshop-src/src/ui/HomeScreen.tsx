import { GAMES, SETS } from '../data/cards';
import { PHASES } from '../game/cycles';
import { fmt } from '../game/economy';
import { activeEvent } from '../game/events';
import { meetupToday } from '../game/meetups';
import { TIERS, nextTier, ratingPct, tier } from '../game/reputation';
import { netWorth } from '../game/sim';
import { useStore, type Tab } from '../store';
import { Section, WorthChart } from './common';
import { BattlePanel, RafflePanel } from './ExtrasUI';

/** Your trading life at a glance. */
export function HomeScreen() {
  const g = useStore((s) => s.g);
  useStore((s) => s.rev);
  const go = (t: Tab) => useStore.getState().setTab(t);
  const w = netWorth(g);
  const t = tier(g);
  const nt = nextTier(g);
  const ev = activeEvent(g);
  const meet = meetupToday(g);
  const shipping = g.orders.filter((o) => o.status === 'shipping').length;
  const todo: { icon: string; text: string; tab: Tab }[] = [];
  if (g.offers.length) todo.push({ icon: '✉️', text: `${g.offers.length} offer${g.offers.length > 1 ? 's' : ''} from buyers`, tab: 'sell' });
  if (g.tradeInbox.length) todo.push({ icon: '📨', text: `${g.tradeInbox.length} trade offer${g.tradeInbox.length > 1 ? 's' : ''} for you`, tab: 'trade' });
  if (meet && !g.attended.includes(g.day)) todo.push({ icon: meet.kind === 'fair' ? '🎪' : '🎲', text: `${meet.name} today`, tab: 'sell' });
  if (g.release && g.release.day > g.day) todo.push({ icon: '📦', text: `Pre-orders open: ${SETS[g.release.set].name} restock (day ${g.release.day})`, tab: 'shop' });
  if (shipping) todo.push({ icon: '🚚', text: `${shipping} package${shipping > 1 ? 's' : ''} on the way`, tab: 'shop' });
  return (
    <div className="screen">
      <div className="worth-card">
        <span className="muted small">Net worth</span>
        <div className="worth-big">{fmt(w.total)}</div>
        <div className="worth-split">
          <span>Cash <b>{fmt(w.cash)}</b></span>
          <span>Cards <b>{fmt(w.cards)}</b></span>
          <span>Slabs <b>{fmt(w.slabs)}</b></span>
          <span>Sealed <b>{fmt(w.sealed)}</b></span>
          {w.listed > 0 && <span>Listed <b>{fmt(w.listed)}</b></span>}
          {w.incoming > 0 && <span>On the way <b>{fmt(w.incoming)}</b></span>}
        </div>
        <WorthChart points={[...g.history.map((h) => ({ day: h.day, v: h.worth })), { day: g.day, v: Math.round(w.total) }]} />
      </div>

      <div className="rep-card">
        <div className="rep-tier"><span className="rep-icon">{t.icon}</span><div><b>{t.name}</b><span className="muted small">{g.feedback.pos} positive · {ratingPct(g).toFixed(1)}% · {g.followers.toLocaleString('en-US')} followers</span></div></div>
        {nt && (
          <>
            <div className="bar big"><div style={{ width: `${Math.min(100, (g.feedback.pos / nt.min) * 100)}%` }} /></div>
            <span className="muted small">{nt.icon} {nt.name} at {nt.min} positive feedback ({nt.pct}%+): {nt.listings} listings, more buyers, {nt.preorders} pre-orders{nt.b2b && !t.b2b ? ', wholesale (B2B) accounts' : ''}.</span>
          </>
        )}
        <details className="tiers-info">
          <summary className="small">How reputation works</summary>
          <p className="muted small">Every online sale and every trade can earn you feedback. Better feedback means more buyers see your listings, traders trust you a bit more, more listings, bigger pre-orders — and from Pro seller, wholesalers sell to you at B2B prices.</p>
          {TIERS.map((x) => <span key={x.id} className="small">{x.icon} {x.name}: {x.min}+ · {x.listings} listings · buyers ×{x.buyers}{x.b2b ? ` · B2B ${x.allocation} boxes/week` : ''}</span>)}
        </details>
      </div>

      <Section title="Market mood">
        <div className="mood-row">
          {GAMES.map((x) => {
            const c = g.cycle?.[x.id];
            const ph = PHASES[c?.phase ?? 'normal'];
            const pct = Math.round(((c?.mult ?? 1) - 1) * 100);
            return (
              <div key={x.id} className={`mood ${c?.phase ?? 'normal'}`}>
                <span className="small">{x.icon} {x.name}</span>
                <b>{ph.icon} {ph.label}</b>
                <span className={`small ${pct > 0 ? 'up' : pct < 0 ? 'down' : 'muted'}`}>{pct > 0 ? '+' : ''}{pct}% prices</span>
              </div>
            );
          })}
        </div>
        <p className="muted small">Each game has booms and crashes: buy in a crash, sell in a boom. Sets that go out of print slowly climb; reprints knock them back.{g.oop?.length ? ` Out of print since you started: ${g.oop.map((s) => SETS[s].name).join(', ')}.` : ''}</p>
      </Section>

      {ev && (
        <div className="event-card">
          <span className="tile-icon big">{ev.icon}</span>
          <div><b>{ev.title}</b><span className="muted small">{g.event?.text}</span></div>
        </div>
      )}
      {g.market.spike && g.day <= g.market.spike.until && (
        <div className="event-card"><span className="tile-icon big">📈</span><div><b>{g.market.spike.champion} is hot</b><span className="muted small">{g.market.spike.champion} cards are up {Math.round((g.market.spike.factor - 1) * 100)}% until day {g.market.spike.until}. Good time to sell them.</span></div></div>
      )}

      {todo.length > 0 && (
        <Section title="To do">
          {todo.map((x) => <button key={x.text} className="todo" onClick={() => go(x.tab)}><span>{x.icon}</span><span>{x.text}</span><span className="chev">›</span></button>)}
        </Section>
      )}

      <Section title="🎟️ Giveaways & raffles for your followers">
        <RafflePanel />
      </Section>
      <Section title="⚔️ Pack battles (streamed)">
        <BattlePanel />
      </Section>

      <Section title="Activity">
        <div className="feed">
          {g.feed.slice(0, 25).map((f) => (
            <div key={f.id} className={`feed-row ${f.kind}`}>
              <span>{f.text}</span>
              {f.amount !== undefined && (f.kind === 'sale') && <b>+{fmt(f.amount)}</b>}
            </div>
          ))}
          {!g.feed.length && <p className="muted small">Your trading story starts here. Open your packs, check the 🛒 Shop for deals, and sell or trade what you don't need.</p>}
        </div>
      </Section>
    </div>
  );
}

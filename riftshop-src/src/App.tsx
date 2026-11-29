import { useEffect, useState } from 'react';
import { CARD_BY_ID, CARDS, productImage, sanityUrl, tcgUrl } from './data/cards';
import { DAY_HOURS, clockLabel, dayName, fmt, rawValue, singleValue } from './game/economy';
import { slabTitle } from './game/grading';
import { tier } from './game/reputation';
import { act, loadProblem, resetGame, useStore, type Tab } from './store';
import { Slab } from './ui/visuals';
import { HomeScreen } from './ui/HomeScreen';
import { ShopScreen } from './ui/ShopWeb';
import { StashScreen } from './ui/StashScreen';
import { BinderScreen, CardModal } from './ui/BinderScreen';
import { SellScreen } from './ui/SellScreen';
import { TradeScreen } from './ui/TradeScreen';
import { PackOpening } from './ui/PackOpening';
import { Button, Modal, NoticePopup, Toast } from './ui/common';
import { BackupsSheet } from './ui/BackupsSheet';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'home', label: 'Home', icon: '🏠' },
  { id: 'shop', label: 'Shop', icon: '🛒' },
  { id: 'stash', label: 'Stash', icon: '📦' },
  { id: 'binder', label: 'Binder', icon: '📖' },
  { id: 'sell', label: 'Sell', icon: '💸' },
  { id: 'trade', label: 'Trade', icon: '🔄' },
];

export default function App() {
  const tab = useStore((s) => s.tab);
  const g = useStore((s) => s.g);
  useStore((s) => s.rev);
  const welcome = useStore((s) => s.welcome);
  const [backups, setBackups] = useState(false);
  useEffect(() => {
    if (loadProblem) act((s) => { s.notices.push({ icon: '⚠️', title: 'Save problem', text: loadProblem! }); });
  }, []);
  useEffect(() => {
    document.querySelector('.content')?.scrollTo(0, 0);
  }, [tab]);
  const dayProgress = (g.hours % DAY_HOURS) / DAY_HOURS;
  return (
    <div className="app">
      <header className="top">
        <div className="cash">{fmt(g.cash)}</div>
        <div className="clock">
          <span>{dayName(g.day)} · day {g.day} · {clockLabel(g.hours)}</span>
          <div className="bar"><div style={{ width: `${dayProgress * 100}%` }} /></div>
        </div>
        <button className="rep" title="Seller rating" onClick={() => useStore.getState().setTab('home')}>{tier(g).icon} {g.feedback.pos}</button>
      </header>
      <main className="content">
        {tab === 'home' && <HomeScreen />}
        {tab === 'shop' && <ShopScreen />}
        {tab === 'stash' && <StashScreen />}
        {tab === 'binder' && <BinderScreen />}
        {tab === 'sell' && <SellScreen />}
        {tab === 'trade' && <TradeScreen />}
        <div className="footer-actions">
          <PictureCheck />
          <button className="link" onClick={() => setBackups(true)}>Backups</button>
          <button className="link" onClick={() => { if (confirm('Start over as a new trader? Your current save is kept under Backups.')) resetGame(); }}>Start over</button>
        </div>
      </main>
      {backups && <BackupsSheet onClose={() => setBackups(false)} />}
      <nav className="nav">
        {TABS.map((t) => (
          <button key={t.id} className={t.id === tab ? 'on' : ''} onClick={() => useStore.getState().setTab(t.id)}>
            <span className="ic">{t.icon}</span>
            <span>{t.label}</span>
            {t.id === 'sell' && g.offers.length > 0 && <i className="dot">{g.offers.length}</i>}
            {t.id === 'trade' && g.tradeInbox.length > 0 && <i className="dot gold">{g.tradeInbox.length}</i>}
            {t.id === 'shop' && g.cart.length > 0 && <i className="dot blue">{g.cart.reduce((n, l) => n + l.qty, 0)}</i>}
          </button>
        ))}
      </nav>
      <PackOpening />
      <CardModal />
      <Toast />
      {welcome && (
        <Modal title="Welcome back" onClose={() => useStore.getState().closeWelcome()}>
          <p>You were away for about {welcome.hours >= DAY_HOURS ? `${(welcome.hours / DAY_HOURS).toFixed(1)} days` : `${welcome.hours.toFixed(1)} hours`}.</p>
          <p className="muted small">Your online listings kept selling, packages kept arriving and the graders kept grading. Check Home for what happened.</p>
          <Button kind="primary" wide onClick={() => useStore.getState().closeWelcome()}>Let's go</Button>
        </Modal>
      )}
      {g.reveals.length > 0 && !useStore.getState().opening && <GradeReveal />}
      {g.notices.length > 0 && !g.reveals.length && !useStore.getState().opening && <NoticePopup />}
      {g.stats.packsOpened === 0 && g.day === 1 && g.hours < 0.5 && !welcome && <FirstRun />}
    </div>
  );
}

function FirstRun() {
  const close = () => useStore.getState().g.hours < 0.5 && (useStore.getState().g.hours = 0.5);
  return (
    <Modal title="Rift Trader" onClose={close}>
      <p>You're not a shop — just you, <b>$800</b>, 6 Vendetta packs and a plan to get serious about trading cards — Riftbound, One Piece and Magic.</p>
      <ul className="howto">
        <li>🛒 Buy from stores, resellers, private sellers and (later) wholesalers on the marketplace. Compare prices, shipping and seller ratings.</li>
        <li>💸 Sell online at your price — buyers buy or make offers. Or go to trade nights and card fairs and haggle in person.</li>
        <li>🔄 Trade with people: cards on their want list are worth more to them. Trade up — but they won't always say yes.</li>
        <li>⭐ Good feedback makes you a Trusted, Pro and Top seller: more buyers, more listings, wholesale prices.</li>
      </ul>
      <Button kind="primary" wide onClick={() => { close(); useStore.getState().setTab('stash'); }}>Open my packs</Button>
    </Modal>
  );
}

/** Shows which picture servers this phone can load from (to report problems). */
function PictureCheck() {
  const [open, setOpen] = useState(false);
  const c = CARDS.find((x) => x.tcg && x.set === 'OGN')!;
  const tests: [string, string | undefined][] = [
    ['Riot art via Sanity', sanityUrl(c, 300)],
    ['Riot art (original server)', c.img],
    ['TCGplayer card photo', tcgUrl(c, true)],
    ['TCGplayer product photo', productImage('OGN', 'pack', true)],
  ];
  return (
    <div className="pic-check">
      <button className="link" onClick={() => setOpen((v) => !v)}>Picture check</button>
      {open && tests.map(([label, src]) => <PicTest key={label} label={label} src={src} />)}
    </div>
  );
}

function PicTest({ label, src }: { label: string; src?: string }) {
  const [st, setSt] = useState<'…' | '✓' | '✗'>(src ? '…' : '✗');
  const [t0] = useState(() => performance.now());
  const [ms, setMs] = useState(0);
  return (
    <div className="pic-test">
      {src && <img src={`${src}${src.includes('?') ? '&' : '?'}check=${t0.toFixed(0)}`} alt="" onLoad={() => { setSt('✓'); setMs(performance.now() - t0); }} onError={() => setSt('✗')} />}
      <span>{st} {label}{st === '✓' ? ` (${(ms / 1000).toFixed(1)} s)` : ''}</span>
    </div>
  );
}

/** A grade just came back: show the slab. */
function GradeReveal() {
  const g = useStore((s) => s.g);
  const uid = g.reveals[0];
  const s = g.slabs.find((x) => x.uid === uid);
  const next = () => act((st) => { st.reveals.shift(); });
  if (!s || !s.slab) { next(); return null; }
  const raw = rawValue(g, s.cardId, s.foil);
  const v = singleValue(g, s);
  const great = s.slab.black || s.slab.grade >= (s.slab.company === 'PSA' ? 10 : 9.5);
  return (
    <div className="opening reveal-grade" onClick={next}>
      <div className="opening-top"><span>{s.slab.company === 'PSA' ? 'PSA' : 'Beckett'} returned your card</span></div>
      <div className="summary">
        <div className={`grade-pop${great ? ' great' : ''}`}><Slab s={{ ...s, slab: s.slab }} /></div>
        <b className="grade-title">{slabTitle(s.slab)}</b>
        <p>{CARD_BY_ID[s.cardId].name}: raw {fmt(raw)} → <b className={v >= raw ? 'up' : 'down'}>{fmt(v)}</b></p>
        <Button kind="primary" onClick={next}>{g.reveals.length > 1 ? 'Next slab' : 'Nice'}</Button>
      </div>
    </div>
  );
}

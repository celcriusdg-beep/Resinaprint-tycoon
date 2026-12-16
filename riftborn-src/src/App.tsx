import { useEffect } from 'react';
import { CircleAlert, CircleCheck, ExternalLink, History, Settings, Shield, SquarePen, type LucideIcon } from 'lucide-react';
import { Compose } from './Compose';
import { Sent } from './Sent';
import { Setup } from './Setup';
import { ServerTab } from './Server';
import { loadPhotos, useStore, type Tab } from './store';

const TABS: { id: Tab; icon: LucideIcon; label: string; title: string }[] = [
  { id: 'post', icon: SquarePen, label: 'Post', title: 'New post' },
  { id: 'sent', icon: History, label: 'Sent', title: 'Sent' },
  { id: 'server', icon: Shield, label: 'Server', title: 'Server' },
  { id: 'setup', icon: Settings, label: 'Setup', title: 'Setup' },
];

export function App() {
  const { tab, toast, settings } = useStore();
  useEffect(() => { void loadPhotos(); }, []);
  useEffect(() => { document.querySelector('.content')?.scrollTo(0, 0); }, [tab]);
  const n = settings.channels.length;
  const current = TABS.find((t) => t.id === tab)!;
  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <img src="./icons/icon-192.png" alt="" />
          <span>{settings.gameName || 'Riftborn'} <em>Updates</em></span>
        </div>
        <span className={`status${n ? ' live' : ''}`}><i />{n ? `${n} channel${n > 1 ? 's' : ''}` : 'Not connected'}</span>
      </header>
      <main className="content">
        <h1 className="page-title">{current.title}</h1>
        {tab === 'post' && <Compose />}
        {tab === 'sent' && <Sent />}
        {tab === 'server' && <ServerTab />}
        {tab === 'setup' && <Setup />}
      </main>
      {toast && (
        <div className={`toast ${toast.kind}`} role="status" onClick={() => useStore.setState({ toast: null })}>
          {toast.kind === 'err' ? <CircleAlert size={18} strokeWidth={2} /> : <CircleCheck size={18} strokeWidth={2} />}
          <span>{toast.text}</span>
          {toast.link && <a href={toast.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>Open <ExternalLink size={14} strokeWidth={2} /></a>}
        </div>
      )}
      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={t.id === tab ? 'on' : ''} onClick={() => useStore.getState().setTab(t.id)} aria-current={t.id === tab ? 'page' : undefined}>
            <t.icon size={22} strokeWidth={t.id === tab ? 2.1 : 1.75} />
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

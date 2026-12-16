import { useEffect } from 'react';
import { Compose } from './Compose';
import { Sent } from './Sent';
import { Setup } from './Setup';
import { ServerTab } from './Server';
import { loadPhotos, useStore, type Tab } from './store';

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: 'post', icon: '✍️', label: 'Post' },
  { id: 'sent', icon: '🕘', label: 'Sent' },
  { id: 'server', icon: '🛡️', label: 'Server' },
  { id: 'setup', icon: '⚙️', label: 'Setup' },
];

export function App() {
  const { tab, toast, settings } = useStore();
  useEffect(() => { void loadPhotos(); }, []);
  useEffect(() => { document.querySelector('.content')?.scrollTo(0, 0); }, [tab]);
  return (
    <div className="app">
      <header className="top">
        <img src="./icons/icon-192.png" alt="" />
        <div>
          <b>{settings.gameName || 'Riftborn'} Updates</b>
          <span>{settings.channels.length ? `${settings.channels.length} channel${settings.channels.length > 1 ? 's' : ''} connected` : 'Not connected yet'}</span>
        </div>
      </header>
      <main className="content">
        {tab === 'post' && <Compose />}
        {tab === 'sent' && <Sent />}
        {tab === 'server' && <ServerTab />}
        {tab === 'setup' && <Setup />}
      </main>
      {toast && (
        <div className={`toast ${toast.kind}`} role="status" onClick={() => useStore.setState({ toast: null })}>
          <span>{toast.text}</span>
          {toast.link && <a href={toast.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>Open in Discord</a>}
        </div>
      )}
      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={t.id === tab ? 'on' : ''} onClick={() => useStore.getState().setTab(t.id)}>
            <span>{t.icon}</span>{t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

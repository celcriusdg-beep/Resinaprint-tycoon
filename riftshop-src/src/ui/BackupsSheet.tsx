import { useState } from 'react';
import { fmt } from '../game/economy';
import { exportSave, listBackups, restoreSave, useStore } from '../store';
import { Button, Modal } from './common';

/** Backups kept on this phone, export/import, and putting lost progress back. */
export function BackupsSheet({ onClose }: { onClose: () => void }) {
  const say = useStore((s) => s.say);
  const backups = listBackups();
  const [importing, setImporting] = useState(false);
  const [text, setText] = useState('');
  const restore = (data: string) => {
    if (!confirm('Load this save? Your current game is backed up first.')) return;
    const err = restoreSave(data);
    if (err) say(err, true);
  };
  const copy = async () => {
    const data = exportSave();
    try {
      await navigator.clipboard.writeText(data);
      say('Save copied — paste it into Notes to keep it safe.');
    } catch {
      setText(data);
      setImporting(true);
      say('Copy the text in the box below.', true);
    }
  };
  return (
    <Modal title="💾 Backups" onClose={onClose}>
      <p className="muted small">The game keeps a copy of your save every shop day, before updates and before a restore. Tap one to go back to it.</p>
      {backups.length === 0 && <p className="muted small">No backups yet — one is made at the end of each shop day.</p>}
      <div className="backups">
        {backups.map((b) => (
          <div key={b.at + b.label} className="backup-row">
            <div>
              <b>{b.label}</b>
              <span className="muted small">{new Date(b.at).toLocaleString()} · {b.day ? `${b.level ? `shop level ${b.level} · ` : ''}${fmt(b.cash)} · day ${b.day}` : 'unreadable'}</span>
            </div>
            <Button small onClick={() => restore(b.data)}>Restore</Button>
          </div>
        ))}
      </div>

      <h3 className="build-h">Keep your own copy</h3>
      <div className="row">
        <Button small onClick={copy}>Copy save</Button>
        <Button small kind="ghost" onClick={() => setImporting((v) => !v)}>Paste a save</Button>
      </div>
      {importing && (
        <div className="import">
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste a copied save here" rows={4} />
          <Button kind="primary" small disabled={!text.trim()} onClick={() => restore(text.trim())}>Load this save</Button>
        </div>
      )}

    </Modal>
  );
}

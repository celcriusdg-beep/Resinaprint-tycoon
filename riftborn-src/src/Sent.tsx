import { useState } from 'react';
import { deleteMessage, messageLink, parseWebhook } from './discord';
import { TYPE_BY_ID, fixDraft } from './posts';
import { useStore, type Sent as SentT } from './store';
import { Button, Card, timeAgo } from './ui';

export function Sent() {
  const { history, settings } = useStore();
  const [busy, setBusy] = useState<string | null>(null);

  async function remove(s: SentT) {
    const ch = settings.channels.find((c) => c.id === s.channelId);
    const hook = ch && parseWebhook(ch.url);
    if (!hook) { useStore.getState().say(`#${s.channelName} isn't set up on this device anymore, so the post can't be deleted from here. Delete it in Discord.`, 'err'); return; }
    if (!confirm(`Delete “${s.title}” from #${s.channelName}? This can't be undone.`)) return;
    setBusy(s.id);
    try {
      await deleteMessage(hook, s.messageId, s.threadId);
      useStore.getState().updateSent(s.id, { deleted: true });
      useStore.getState().say('Deleted from Discord.');
    } catch (e) {
      useStore.getState().say((e as Error).message, 'err');
    } finally {
      setBusy(null);
    }
  }

  function again(s: SentT) {
    if (!s.draft) return;
    useStore.getState().setDraft(() => ({ ...fixDraft(s.draft!, settings), channelId: settings.channels.some((c) => c.id === s.draft!.channelId) ? s.draft!.channelId : settings.channels[0]?.id ?? '' }));
    useStore.getState().setTab('post');
    useStore.getState().say('Loaded into a new post — add photos and send.');
  }

  return (
    <div className="screen">
      <Card title={`🕘 Sent (${history.length})`}>
        {!history.length && <p className="muted">Nothing sent yet. Your posts show up here, with a link to open them in Discord.</p>}
        <div className="sent-list">
          {history.map((s) => {
            const t = TYPE_BY_ID[s.type];
            return (
              <div key={s.id} className={`sent${s.deleted ? ' deleted' : ''}`}>
                <div className="sent-thumb">{s.thumb ? <img src={s.thumb} alt="" /> : <span>{t?.icon ?? '📝'}</span>}</div>
                <div className="sent-info">
                  <b>{s.title}</b>
                  <span className="muted small">#{s.channelName} · {timeAgo(s.at)}{s.photos ? ` · ${s.photos} photo${s.photos > 1 ? 's' : ''}` : ''}{s.deleted ? ' · deleted' : ''}</span>
                  <div className="row">
                    {!s.deleted && <a className="btn small" href={messageLink(s.guildId, s.discordChannelId, s.messageId)} target="_blank" rel="noreferrer">Open in Discord</a>}
                    {s.draft && <Button small onClick={() => again(s)}>Post again</Button>}
                    {!s.deleted && <Button small kind="danger" disabled={busy === s.id} onClick={() => remove(s)}>{busy === s.id ? 'Deleting…' : 'Delete'}</Button>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

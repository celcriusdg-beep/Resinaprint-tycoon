import { useState } from 'react';
import { deleteMessage, messageLink, parseWebhook } from './discord';
import { TYPE_BY_ID, fixDraft } from './posts';
import { useStore, type Sent as SentT } from './store';
import { Button, timeAgo } from './ui';
import { ExternalLink, History, LoaderCircle, RotateCcw, Trash2 } from 'lucide-react';
import { TYPE_ICON } from './icons';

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
      {!history.length && (
        <div className="empty">
          <History size={28} strokeWidth={1.5} />
          <b>Nothing sent yet</b>
          <p className="muted">Your posts show up here, with a link to open them in Discord.</p>
        </div>
      )}
        <div className="sent-list">
          {history.map((s) => {
            const t = TYPE_BY_ID[s.type];
            return (
              <div key={s.id} className={`sent${s.deleted ? ' deleted' : ''}`}>
                <div className="sent-thumb">{s.thumb ? <img src={s.thumb} alt="" /> : (() => { const I = TYPE_ICON[s.type] ?? History; return <I size={22} strokeWidth={1.75} />; })()}</div>
                <div className="sent-info">
                  <b>{s.title}</b>
                  <span className="muted small">{t?.name ?? 'Post'} · #{s.channelName} · {timeAgo(s.at)}{s.photos ? ` · ${s.photos} photo${s.photos > 1 ? 's' : ''}` : ''}{s.deleted ? ' · deleted' : ''}</span>
                  <div className="row">
                    {!s.deleted && <a className="btn small" href={messageLink(s.guildId, s.discordChannelId, s.messageId)} target="_blank" rel="noreferrer"><ExternalLink size={15} strokeWidth={2} />Open</a>}
                    {s.draft && <Button small icon={RotateCcw} onClick={() => again(s)}>Post again</Button>}
                    {!s.deleted && <button type="button" className="btn small danger icon-only" disabled={busy === s.id} onClick={() => remove(s)} aria-label="Delete from Discord" title="Delete from Discord">{busy === s.id ? <LoaderCircle size={15} strokeWidth={2} className="spin" /> : <Trash2 size={15} strokeWidth={2} />}</button>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
    </div>
  );
}

import { useMemo, useRef, useState } from 'react';
import { checkMessage, messageLink, parseWebhook, send, webhookInfo } from './discord';
import { shrink, thumbnail } from './images';
import { POST_TYPES, TYPE_BY_ID, buildPost, missing, newDraft, plainTitle, threatBar, type FieldDef, type PostType } from './posts';
import { DiscordPreview } from './Preview';
import { uid, useStore, type DraftPhoto } from './store';
import { Button, Card, Label, Modal, Seg } from './ui';

const MAX_PHOTOS = 10;

export function Compose() {
  const { draft, settings, photos } = useStore();
  const setDraft = useStore((s) => s.setDraft);
  const [preview, setPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [adding, setAdding] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const type = TYPE_BY_ID[draft.type];
  const channel = settings.channels.find((c) => c.id === draft.channelId) ?? settings.channels[0];

  const built = useMemo(() => buildPost({ ...draft, channelId: channel?.id ?? '' }, settings, photos), [draft, settings, photos, channel]);
  const problems = [...missing(draft).map((m) => `Fill in “${m.replace(/ \(optional\)$/, '')}”.`), ...checkMessage(built.payload, built.files)];
  const bytes = photos.reduce((t, p) => t + p.blob.size, 0);

  const set = (key: string, v: string) => setDraft((d) => ({ ...d, values: { ...d.values, [key]: v } }));
  const pickType = (t: PostType) => setDraft((d) => ({ ...d, type: t, channelId: settings.defaults[t] ?? d.channelId, play: TYPE_BY_ID[t].play }));

  async function addFiles(list: FileList | null) {
    if (!list?.length) return;
    setAdding(true);
    const room = MAX_PHOTOS - useStore.getState().photos.length;
    const added: DraftPhoto[] = [];
    for (const f of [...list].slice(0, room)) {
      if (!f.type.startsWith('image/')) continue;
      try {
        const { blob, name } = await shrink(f);
        added.push({ id: uid(), name, blob, url: URL.createObjectURL(blob) });
      } catch {
        useStore.getState().say(`Couldn't read ${f.name}.`, 'err');
      }
    }
    if (list.length > room) useStore.getState().say(`Discord takes ${MAX_PHOTOS} photos per post — added the first ${room}.`, 'err');
    useStore.getState().setPhotos([...useStore.getState().photos, ...added]);
    setAdding(false);
    if (fileRef.current) fileRef.current.value = '';
  }

  const removePhoto = (id: string) => {
    const p = photos.find((x) => x.id === id);
    if (p) URL.revokeObjectURL(p.url);
    useStore.getState().setPhotos(photos.filter((x) => x.id !== id));
  };
  const makeMain = (id: string) => useStore.getState().setPhotos([...photos.filter((x) => x.id === id), ...photos.filter((x) => x.id !== id)]);

  function clear() {
    for (const p of photos) URL.revokeObjectURL(p.url);
    useStore.getState().setPhotos([]);
    setDraft((d) => ({ ...newDraft(d.type, settings), channelId: d.channelId }));
  }

  async function post() {
    if (!channel || problems.length || sending) return;
    const hook = parseWebhook(channel.url);
    if (!hook) { useStore.getState().say(`The webhook link for #${channel.name} looks wrong. Fix it in Setup.`, 'err'); return; }
    setSending(true);
    try {
      const msg = await send(hook, built.payload, built.files);
      let guildId = channel.guildId;
      if (!guildId) {
        // Learn the server once so "Open in Discord" links work.
        try {
          const info = await webhookInfo(hook);
          guildId = info.guild_id;
          useStore.getState().setSettings((s) => ({ ...s, channels: s.channels.map((c) => (c.id === channel.id ? { ...c, guildId, discordChannelId: info.channel_id, hookName: info.name } : c)) }));
        } catch { /* links fall back to the channel */ }
      }
      const thumb = photos[0] ? await thumbnail(photos[0].blob) : undefined;
      useStore.getState().addSent({
        id: uid(), at: Date.now(), type: draft.type, title: plainTitle(draft), channelId: channel.id, channelName: channel.name,
        messageId: msg.id, discordChannelId: msg.channel_id, guildId, threadId: channel.forum ? msg.channel_id : undefined,
        photos: photos.length, thumb, draft: { ...draft, channelId: channel.id },
      });
      useStore.getState().say(`Posted to #${channel.name} ✓`, 'ok', messageLink(guildId, msg.channel_id, msg.id));
      setPreview(false);
      clear();
    } catch (e) {
      useStore.getState().say((e as Error).message, 'err');
    } finally {
      setSending(false);
    }
  }

  if (!settings.channels.length) {
    return (
      <div className="screen">
        <Card title="👋 Connect a Discord channel first">
          <p className="muted">Paste a channel's webhook link in Setup — it takes a minute. After that, everything you write here goes straight to that channel.</p>
          <Button kind="primary" wide onClick={() => useStore.getState().setTab('setup')}>Go to Setup</Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="screen">
      <div className="types" role="tablist">
        {POST_TYPES.map((t) => (
          <button key={t.id} role="tab" aria-selected={t.id === draft.type} className={`type${t.id === draft.type ? ' on' : ''}`} style={{ ['--tc' as string]: `#${t.color.toString(16).padStart(6, '0')}` }} onClick={() => pickType(t.id)}>
            <span className="type-icon">{t.icon}</span>
            <b>{t.name}</b>
          </button>
        ))}
      </div>
      <p className="muted small type-blurb">{type.icon} {type.blurb}</p>

      <Card>
        {type.fields.map((f) => <FieldInput key={`${draft.type}-${f.key}`} def={f} value={draft.values[f.key] ?? ''} onChange={(v) => set(f.key, v)} />)}
      </Card>

      <Card title={`📷 Photos${photos.length ? ` (${photos.length}/${MAX_PHOTOS})` : ''}`} right={photos.length ? <span className="muted small">{(bytes / 1024 / 1024).toFixed(1)} MB</span> : undefined}>
        <div className="photos">
          {photos.map((p, i) => (
            <div key={p.id} className={`photo${i === 0 ? ' main' : ''}`}>
              <img src={p.url} alt="" />
              {i === 0 ? <span className="badge">Main</span> : <button className="star" onClick={() => makeMain(p.id)} aria-label="Make main photo">★</button>}
              <button className="rm" onClick={() => removePhoto(p.id)} aria-label="Remove photo">✕</button>
            </div>
          ))}
          {photos.length < MAX_PHOTOS && (
            <button className="photo add" onClick={() => fileRef.current?.click()} disabled={adding}>
              <span>{adding ? '⏳' : '＋'}</span>
              <small>{adding ? 'Adding…' : 'Add photos'}</small>
            </button>
          )}
        </div>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
        {photos.length > 1 && !settings.gameLink && draft.style === 'embed' && <p className="hint">Tip: add your Roblox game link in Setup and the first 4 photos show together as a gallery.</p>}
      </Card>

      <Card title="📨 Where and how">
        <Label text="Channel" hint={channel?.forum ? 'Forum channel: this post starts a new thread named after the title.' : undefined}>
          <select value={channel?.id} onChange={(e) => setDraft((d) => ({ ...d, channelId: e.target.value }))}>
            {settings.channels.map((c) => <option key={c.id} value={c.id}>#{c.name}{c.forum ? ' (forum)' : ''}</option>)}
          </select>
        </Label>
        <div className="field">
          <span className="field-label">Ping</span>
          <Seg value={draft.ping} onPick={(v) => setDraft((d) => ({ ...d, ping: v }))} options={[
            { id: 'none', label: 'No ping' },
            { id: 'here', label: '@here' },
            { id: 'everyone', label: '@everyone' },
            ...(settings.roleId ? [{ id: 'role' as const, label: `@${settings.roleName || 'role'}` }] : []),
          ]} />
        </div>
        <div className="field">
          <span className="field-label">Look</span>
          <Seg value={draft.style} onPick={(v) => setDraft((d) => ({ ...d, style: v }))} options={[{ id: 'embed', label: '🪪 Card' }, { id: 'plain', label: '💬 Plain text' }]} />
        </div>
        {settings.gameLink && (
          <label className="check"><input type="checkbox" checked={draft.play} onChange={(e) => setDraft((d) => ({ ...d, play: e.target.checked }))} /> Add “▶️ Play on Roblox” link</label>
        )}
      </Card>

      {problems.length > 0 && <div className="problems">{problems.map((p) => <span key={p}>⚠️ {p}</span>)}</div>}

      <div className="send-bar">
        <Button kind="ghost" onClick={clear}>Clear</Button>
        <Button onClick={() => setPreview(true)}>👁 Preview</Button>
        <Button kind="primary" disabled={!!problems.length || sending} onClick={post}>{sending ? 'Sending…' : `Send to #${channel?.name}`}</Button>
      </div>

      {preview && (
        <Modal title={`Preview · #${channel?.name}`} onClose={() => setPreview(false)} footer={
          <Button kind="primary" wide disabled={!!problems.length || sending} onClick={post}>{sending ? 'Sending…' : problems.length ? 'Fix the warnings first' : `Send to #${channel?.name}`}</Button>
        }>
          <DiscordPreview payload={built.payload} photos={built.files.map((f, i) => ({ name: f.name, url: photos[i]?.url }))} roleName={settings.roleName} />
          {problems.length > 0 && <div className="problems">{problems.map((p) => <span key={p}>⚠️ {p}</span>)}</div>}
        </Modal>
      )}
    </div>
  );
}

function FieldInput({ def, value, onChange }: { def: FieldDef; value: string; onChange: (v: string) => void }) {
  const label = <>{def.label}{def.required && <em> *</em>}</>;
  switch (def.kind) {
    case 'textarea':
    case 'lines':
      return (
        <Label text={label} hint={def.hint} count={def.kind === 'textarea' ? [value.length, 4000] : undefined}>
          <textarea value={value} rows={def.kind === 'lines' ? 3 : 4} placeholder={def.placeholder} onChange={(e) => onChange(e.target.value)} />
        </Label>
      );
    case 'datetime':
      return (
        <Label text={label} hint={def.hint}>
          <input type="datetime-local" value={value} onChange={(e) => onChange(e.target.value)} />
        </Label>
      );
    case 'threat': {
      const n = parseFloat(value) || 5;
      return (
        <Label text={label} hint={threatBar(n)}>
          <input type="range" min={1} max={10} step={1} value={n} onChange={(e) => onChange(e.target.value)} />
        </Label>
      );
    }
    default:
      return (
        <Label text={label} hint={def.hint}>
          <input type="text" value={value} placeholder={def.placeholder} onChange={(e) => onChange(e.target.value)} />
        </Label>
      );
  }
}

import { useMemo, useRef, useState } from 'react';
import { checkMessage, messageLink, parseWebhook, send, webhookInfo } from './discord';
import { shrink, thumbnail } from './images';
import { COLORS, POST_TYPES, TYPE_BY_ID, buildPost, missing, newDraft, plainTitle, threatBar, threatLevel, ELEMENTS, icon, pickedElements, type FieldDef, type PostType } from './posts';
import { md } from './Preview';
import { EmojiView } from './Setup';
import { DiscordPreview } from './Preview';
import { uid, useStore, type DraftPhoto } from './store';
import { Button, Card, Label, Modal, Seg, Toggle } from './ui';
import { Eye, ImagePlus, LoaderCircle, Palette, PictureInPicture2, RotateCcw, Send, SlidersHorizontal, Star, TriangleAlert, X } from 'lucide-react';
import { IC, TYPE_ICON } from './icons';
import { RichInput } from './Editor';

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
  const pickType = (t: PostType) => setDraft((d) => ({ ...d, type: t, channelId: settings.defaults[t] ?? d.channelId, play: TYPE_BY_ID[t].play, color: null }));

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

  const cornerId = photos[draft.corner]?.id;
  const reorder = (list: DraftPhoto[], corner: string | undefined) => {
    useStore.getState().setPhotos(list);
    setDraft((d) => ({ ...d, corner: corner ? list.findIndex((x) => x.id === corner) : -1 }));
  };
  const removePhoto = (id: string) => {
    const p = photos.find((x) => x.id === id);
    if (p) URL.revokeObjectURL(p.url);
    reorder(photos.filter((x) => x.id !== id), cornerId === id ? undefined : cornerId);
  };
  const makeMain = (id: string) => reorder([...photos.filter((x) => x.id === id), ...photos.filter((x) => x.id !== id)], cornerId === id ? undefined : cornerId);
  const toggleCorner = (id: string) => setDraft((d) => ({ ...d, corner: cornerId === id ? -1 : photos.findIndex((x) => x.id === id) }));
  const mainId = photos.find((x) => x.id !== cornerId)?.id;
  const poll = draft.type === 'poll';
  const typeColor = `#${type.color.toString(16).padStart(6, '0')}`;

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
        id: uid(), at: Date.now(), type: draft.type, title: plainTitle(draft, settings), channelId: channel.id, channelName: channel.name,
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
        <div className="empty">
          <Send size={28} strokeWidth={1.5} />
          <b>Connect a Discord channel first</b>
          <p className="muted">Paste a channel's webhook link in Setup — it takes a minute. After that, everything you write here goes straight to that channel.</p>
          <Button kind="primary" onClick={() => useStore.getState().setTab('setup')}>Go to Setup</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="screen">
      <div className="types" role="tablist">
        {POST_TYPES.map((t) => (
          (() => {
            const Icon = TYPE_ICON[t.id];
            return (
              <button key={t.id} role="tab" aria-selected={t.id === draft.type} className={`type${t.id === draft.type ? ' on' : ''}`} style={{ ['--tc' as string]: `#${t.color.toString(16).padStart(6, '0')}` }} onClick={() => pickType(t.id)}>
                <span className="type-icon"><Icon {...IC} size={20} /></span>
                <b>{t.name}</b>
              </button>
            );
          })()
        ))}
      </div>
      <p className="muted small type-blurb">{type.blurb}</p>

      <Card>
        {type.fields.map((f) => <FieldInput key={`${draft.type}-${f.key}`} def={f} value={draft.values[f.key] ?? ''} onChange={(v) => set(f.key, v)} />)}
      </Card>

      {poll ? <p className="muted small note">Polls can't have photos or a card — Discord shows the poll itself. Voting results stay up after it closes.</p> : (
      <Card icon={ImagePlus} title={`Photos${photos.length ? ` · ${photos.length}/${MAX_PHOTOS}` : ''}`} right={photos.length ? <span className="muted small">{(bytes / 1024 / 1024).toFixed(1)} MB</span> : undefined}>
        <div className="photos">
          {photos.map((p) => (
            <div key={p.id} className={`photo${p.id === mainId ? ' main' : ''}${p.id === cornerId ? ' corner' : ''}${draft.spoiler ? ' spoiler' : ''}`}>
              <img src={p.url} alt="" />
              {p.id === mainId ? <span className="badge">Main</span> : p.id === cornerId ? <span className="badge corner">Corner</span> : <button className="star" onClick={() => makeMain(p.id)} aria-label="Make main photo"><Star size={14} strokeWidth={2} /></button>}
              {draft.style === 'embed' && <button className="cornerbtn" onClick={() => toggleCorner(p.id)} aria-label="Show small in the corner" title="Show small in the card's corner"><PictureInPicture2 size={14} strokeWidth={2} /></button>}
              <button className="rm" onClick={() => removePhoto(p.id)} aria-label="Remove photo"><X size={14} strokeWidth={2.25} /></button>
            </div>
          ))}
          {photos.length < MAX_PHOTOS && (
            <button className="photo add" onClick={() => fileRef.current?.click()} disabled={adding}>
              {adding ? <LoaderCircle className="spin" size={22} strokeWidth={1.75} /> : <ImagePlus size={22} strokeWidth={1.75} />}
              <small>{adding ? 'Adding…' : 'Add photos'}</small>
            </button>
          )}
        </div>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
        {photos.length > 0 && draft.style === 'embed' && <p className="hint">Star makes a photo the big picture; the corner button shows it small in the card's top corner (great for a monster icon or logo).</p>}
        {photos.length > 1 && !settings.gameLink && draft.style === 'embed' && <p className="hint">Tip: add your Roblox game link in Setup and the first 4 photos show together as a gallery.</p>}
      </Card>
      )}

      <Card icon={Send} title="Delivery">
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
        {!poll && (
          <div className="field">
            <span className="field-label">Look</span>
            <Seg value={draft.style} onPick={(v) => setDraft((d) => ({ ...d, style: v }))} options={[{ id: 'embed', label: 'Card' }, { id: 'plain', label: 'Plain text' }]} />
          </div>
        )}
        {settings.gameLink && !poll && (
          <Toggle checked={draft.play} onChange={(v) => setDraft((d) => ({ ...d, play: v }))}>Add “Play on Roblox” link</Toggle>
        )}
      </Card>

      <details className="card more" open={draft.silent || draft.spoiler || draft.color !== null || !!draft.footer}>
        <summary><h2><SlidersHorizontal {...IC} size={16} />More options</h2></summary>
        <div className="more-body">
        {!poll && draft.style === 'embed' && (
          <div className="field">
            <span className="field-label">Card colour</span>
            <div className="swatches">
              <button type="button" className={`swatch auto${draft.color === null ? ' on' : ''}`} style={{ background: typeColor }} onClick={() => setDraft((d) => ({ ...d, color: null }))} aria-label="Post type colour" title="Post type colour">{(() => { const I = TYPE_ICON[draft.type]; return <I size={15} strokeWidth={2.25} />; })()}</button>
              {COLORS.map(([c, name]) => {
                const hex = `#${c.toString(16).padStart(6, '0')}`;
                return <button type="button" key={c} className={`swatch${draft.color === c ? ' on' : ''}`} style={{ background: hex }} onClick={() => setDraft((d) => ({ ...d, color: c }))} aria-label={name} title={name} />;
              })}
              <label className="swatch custom" title="Any colour">
                <input type="color" value={draft.color !== null ? `#${draft.color.toString(16).padStart(6, '0')}` : typeColor} onChange={(e) => setDraft((d) => ({ ...d, color: parseInt(e.target.value.slice(1), 16) }))} />
                <Palette size={16} strokeWidth={2} />
              </label>
            </div>
          </div>
        )}
        {!poll && draft.style === 'embed' && (
          <Label text="Footer (small line at the bottom)">
            <RichInput value={draft.footer} placeholder={settings.gameName || 'Riftborn'} onChange={(v) => setDraft((d) => ({ ...d, footer: v }))} />
          </Label>
        )}
        <Toggle checked={draft.silent} onChange={(v) => setDraft((d) => ({ ...d, silent: v }))} hint="No notification sound or push.">Silent post</Toggle>
        {!poll && <Toggle checked={draft.spoiler} onChange={(v) => setDraft((d) => ({ ...d, spoiler: v }))} hint="Blurred until people tap them.">Spoiler photos</Toggle>}
        <p className="hint">Formatting: select text and use the bar above each box. <b>𝒜a</b> gives special letters (also in titles). Server emojis: type <code>{'<:name:id>'}</code> (get it by sending <code>{'\\:emoji:'}</code> in Discord).</p>
        </div>
      </details>

      {problems.length > 0 && <div className="problems">{problems.map((p) => <span key={p}><TriangleAlert size={15} strokeWidth={2} />{p}</span>)}</div>}

      <div className="send-bar">
        <button type="button" className="btn ghost icon-only" onClick={clear} aria-label="Clear the post" title="Clear the post"><RotateCcw size={18} strokeWidth={2} /></button>
        <Button icon={Eye} onClick={() => setPreview(true)}>Preview</Button>
        <Button kind="primary" icon={Send} disabled={!!problems.length || sending} onClick={post}>{sending ? 'Sending…' : `Send to #${channel?.name}`}</Button>
      </div>

      {preview && (
        <Modal title={`Preview · #${channel?.name}`} onClose={() => setPreview(false)} footer={
          <Button kind="primary" wide disabled={!!problems.length || sending} onClick={post}>{sending ? 'Sending…' : problems.length ? 'Fix the warnings first' : `Send to #${channel?.name}`}</Button>
        }>
          <DiscordPreview payload={built.payload} photos={built.files.map((f, i) => ({ name: f.name, url: photos[i]?.url }))} roleName={settings.roleName} />
          {problems.length > 0 && <div className="problems">{problems.map((p) => <span key={p}><TriangleAlert size={15} strokeWidth={2} />{p}</span>)}</div>}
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
          <RichInput multiline plain={def.plain} value={value} rows={def.kind === 'lines' ? 3 : 4} placeholder={def.placeholder} onChange={onChange} />
        </Label>
      );
    case 'datetime':
      return (
        <Label text={label} hint={def.hint}>
          <input type="datetime-local" value={value} onChange={(e) => onChange(e.target.value)} />
        </Label>
      );
    case 'threat':
      return <ThreatInput label={label} value={value} onChange={onChange} />;
    case 'select':
      return (
        <Label text={label} hint={def.hint}>
          <select value={value || def.options?.find((o) => o[0] === '24')?.[0] || def.options?.[0]?.[0]} onChange={(e) => onChange(e.target.value)}>
            {def.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Label>
      );
    case 'elements':
      return <ElementPicker label={label} hint={def.hint} value={value} onChange={onChange} />;
    case 'toggle':
      return <Toggle checked={value === '1'} onChange={(v) => onChange(v ? '1' : '')}>{def.label}</Toggle>;
    default:
      return (
        <Label text={label} hint={def.hint}>
          <RichInput value={value} placeholder={def.placeholder} onChange={onChange} />
        </Label>
      );
  }
}

/** Threat slider with a live preview of the stars (your own emojis if you set them). */
function ThreatInput({ label, value, onChange }: { label: React.ReactNode; value: string; onChange: (v: string) => void }) {
  const settings = useStore((s) => s.settings);
  const hard = useStore((s) => !!s.draft.values.hard);
  const n = threatLevel(value);
  return (
    <Label text={label} hint={<span className="stars" dangerouslySetInnerHTML={{ __html: md(threatBar(n, hard, settings)) }} />}>
      <input type="range" min={0} max={10} step={1} value={n} onChange={(e) => onChange(e.target.value)} />
    </Label>
  );
}

/** Tap elements on/off; the order you tap is the order they're listed. Uses your own element emojis if set. */
function ElementPicker({ label, hint, value, onChange }: { label: React.ReactNode; hint?: string; value: string; onChange: (v: string) => void }) {
  const settings = useStore((s) => s.settings);
  const picked = pickedElements(value);
  const toggle = (id: string) => onChange((picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]).join(','));
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="elements">
        {ELEMENTS.map((e) => {
          const n = picked.indexOf(e.id);
          return (
            <button type="button" key={e.id} className={`element${n >= 0 ? ' on' : ''}`} onClick={() => toggle(e.id)} aria-pressed={n >= 0}>
              <EmojiView value={icon(settings, e.id)} />
              <span>{e.name}</span>
              {n >= 0 && picked.length > 1 && <i>{n + 1}</i>}
            </button>
          );
        })}
      </div>
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

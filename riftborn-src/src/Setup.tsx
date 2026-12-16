import { useState } from 'react';
import { parseWebhook, webhookInfo } from './discord';
import { EXTRA_EMOJIS, ICONS, POST_TYPES, autoFill, exportCode, importCode, slotFor, threatBar, type Channel } from './posts';
import { md } from './Preview';
import { CUSTOM_RE, emojiCode, emojiUrl, parseAll, parseEmoji, type CustomEmoji } from './emoji';
import { uid, useStore } from './store';
import { Button, Card, Label, Toggle } from './ui';
import { CircleCheck, Gamepad2, Hash, KeyRound, LayoutTemplate, Plug, Smile, Trash2, X } from 'lucide-react';

export function Setup() {
  const { settings } = useStore();
  const update = useStore((s) => s.setSettings);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [forum, setForum] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const say = useStore.getState().say;
  const urlOk = !url.trim() || !!parseWebhook(url);

  async function test(c: Channel, quiet = false) {
    const hook = parseWebhook(c.url);
    if (!hook) return;
    setTesting(c.id);
    try {
      const info = await webhookInfo(hook);
      update((s) => ({ ...s, channels: s.channels.map((x) => (x.id === c.id ? { ...x, guildId: info.guild_id, discordChannelId: info.channel_id, hookName: info.name } : x)) }));
      if (!quiet) say(`#${c.name} works (webhook “${info.name}”)`);
    } catch (e) {
      say((e as Error).message, 'err');
    } finally {
      setTesting(null);
    }
  }

  function add() {
    const hook = parseWebhook(url);
    if (!hook || !name.trim()) return;
    const c: Channel = { id: uid(), name: name.trim().replace(/^#/, '').replace(/\s+/g, '-').toLowerCase(), url: url.trim(), forum };
    update((s) => ({ ...s, channels: [...s.channels, c] }));
    // The first channel becomes the default for everything.
    if (!settings.channels.length) useStore.getState().setDraft((d) => ({ ...d, channelId: c.id }));
    setName(''); setUrl(''); setForum(false);
    say(`Added #${c.name}.`);
    void test(c, true);
  }

  function removeChannel(c: Channel) {
    if (!confirm(`Remove #${c.name} from this app? (The channel and its webhook in Discord stay.)`)) return;
    update((s) => {
      const defaults = { ...s.defaults };
      for (const k of Object.keys(defaults) as (keyof typeof defaults)[]) if (defaults[k] === c.id) delete defaults[k];
      return { ...s, channels: s.channels.filter((x) => x.id !== c.id), defaults };
    });
  }

  function doImport() {
    const s = importCode(code);
    if (!s) { say('That code doesn\'t look right. Copy the whole RIFTBORN-… code again.', 'err'); return; }
    if (settings.channels.length && !confirm(`Replace your setup with the one in the code (${s.channels.length} channel${s.channels.length === 1 ? '' : 's'})?`)) return;
    update(() => s);
    useStore.getState().setDraft((d) => ({ ...d, channelId: s.channels[0]?.id ?? '' }));
    setCode('');
    say(`Setup loaded: ${s.channels.length} channel${s.channels.length === 1 ? '' : 's'}.`);
  }

  async function copyCode() {
    const c = exportCode(settings);
    try {
      await navigator.clipboard.writeText(c);
      say('Setup code copied. Keep it private — it contains your webhook links.');
    } catch {
      setShowCode(true);
    }
  }

  return (
    <div className="screen">
      <Card icon={Hash} title="Channels" right={<span className="muted small">{settings.channels.length}</span>}>
        {settings.channels.map((c) => (
          <div key={c.id} className="channel">
            <div>
              <b><Hash size={15} strokeWidth={2} />{c.name}</b>{c.forum && <span className="tag">forum</span>}
              <span className="muted small">{c.hookName ? <><CircleCheck size={13} strokeWidth={2.25} className="ok" /> webhook “{c.hookName}”</> : 'not tested yet'} · …{parseWebhook(c.url)?.token.slice(-6)}</span>
            </div>
            <div className="row">
              <Button small icon={Plug} disabled={testing === c.id} onClick={() => test(c)}>{testing === c.id ? 'Testing…' : 'Test'}</Button>
              <Button small kind="danger" icon={Trash2} onClick={() => removeChannel(c)}>Remove</Button>
            </div>
          </div>
        ))}
        <div className="add-channel">
          <b>Add a channel</b>
          <Label text="Channel name (just for you)">
            <input type="text" placeholder="updates" value={name} onChange={(e) => setName(e.target.value)} />
          </Label>
          <Label text="Webhook link" hint={urlOk ? undefined : <span className="err">That isn't a Discord webhook link. It looks like https://discord.com/api/webhooks/123…/abc…</span>}>
            <input type="url" inputMode="url" autoComplete="off" placeholder="https://discord.com/api/webhooks/…" value={url} onChange={(e) => setUrl(e.target.value)} />
          </Label>
          <Toggle checked={forum} onChange={setForum} hint="Each post starts a new thread.">Forum channel</Toggle>
          <Button kind="primary" wide disabled={!name.trim() || !parseWebhook(url)} onClick={add}>Add channel</Button>
        </div>
        <details className="howto">
          <summary>How do I get a webhook link?</summary>
          <ol>
            <li>In Discord, open your server and long-press (or right-click) the channel → <b>Edit Channel</b>.</li>
            <li><b>Integrations</b> → <b>Webhooks</b> → <b>New Webhook</b>.</li>
            <li>Give it your bot's name and picture if you like, then <b>Copy Webhook URL</b>.</li>
            <li>Paste it above. Repeat for each channel (#updates, #patch-notes, #sneak-peeks…).</li>
          </ol>
          <p className="muted small">You need the “Manage Webhooks” permission. Anyone with a webhook link can post in that channel, so don't share it.</p>
        </details>
      </Card>

      {settings.channels.length > 0 && (
        <Card icon={LayoutTemplate} title="Default channel per post type">
          <div className="defaults">
            {POST_TYPES.map((t) => (
              <Label key={t.id} text={t.name}>
                <select value={settings.defaults[t.id] ?? ''} onChange={(e) => update((s) => ({ ...s, defaults: { ...s.defaults, [t.id]: e.target.value || undefined } }))}>
                  <option value="">Last used</option>
                  {settings.channels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}
                </select>
              </Label>
            ))}
          </div>
        </Card>
      )}

      <EmojiSetup />

      <Card icon={Gamepad2} title="Your game and bot">
        <Label text="Game name">
          <input type="text" value={settings.gameName} onChange={(e) => update((s) => ({ ...s, gameName: e.target.value }))} />
        </Label>
        <Label text="Roblox game link (optional)" hint="Adds a “Play on Roblox” link and lets 4 photos show as a gallery.">
          <input type="url" inputMode="url" placeholder="https://www.roblox.com/games/…" value={settings.gameLink} onChange={(e) => update((s) => ({ ...s, gameLink: e.target.value.trim() }))} />
        </Label>
        <Label text="Post as (name)" hint="Posts show this name, like your bot's. Leave empty to use the webhook's own name.">
          <input type="text" maxLength={80} value={settings.botName} onChange={(e) => update((s) => ({ ...s, botName: e.target.value }))} />
        </Label>
        <Label text="Profile picture link (optional)" hint="A link to an image, e.g. your bot's avatar (right-click it in Discord → Copy Link).">
          <div className="avatar-row">
            <input type="url" inputMode="url" placeholder="https://cdn.discordapp.com/avatars/…" value={settings.avatarUrl} onChange={(e) => update((s) => ({ ...s, avatarUrl: e.target.value.trim() }))} />
            {settings.avatarUrl && <img src={settings.avatarUrl} alt="" />}
          </div>
        </Label>
        <Label text="Role to ping (optional)" hint="Name, then its ID: Server Settings → Roles → ⋯ → Copy Role ID (turn on Developer Mode in Discord's Advanced settings).">
          <div className="row">
            <input type="text" placeholder="Hunters" value={settings.roleName} onChange={(e) => update((s) => ({ ...s, roleName: e.target.value }))} />
            <input type="text" inputMode="numeric" placeholder="123456789012345678" value={settings.roleId} onChange={(e) => update((s) => ({ ...s, roleId: e.target.value.replace(/\D/g, '') }))} />
          </div>
        </Label>
      </Card>

      <Card icon={KeyRound} title="Setup code">
        <p className="muted small">Move everything to another phone or computer: copy the code here, paste it there. It contains your webhook links — keep it private.</p>
        <Button wide disabled={!settings.channels.length} onClick={copyCode}>Copy my setup code</Button>
        {showCode && <textarea className="code" readOnly rows={4} value={exportCode(settings)} onFocus={(e) => e.target.select()} />}
        <Label text="Paste a setup code">
          <textarea rows={3} placeholder="RIFTBORN-…" value={code} onChange={(e) => setCode(e.target.value)} />
        </Label>
        <Button wide disabled={!code.trim()} onClick={doImport}>Load setup</Button>
      </Card>

      <p className="muted small center">Your links stay on this device. Nothing goes anywhere except Discord.<br />Version {__BUILD__}</p>
    </div>
  );
}

/** Show an emoji: a server emoji as its picture, a normal emoji as itself. */
export function EmojiView({ value }: { value: string }) {
  const [broken, setBroken] = useState(false);
  const m = value.match(new RegExp(CUSTOM_RE.source));
  if (m && !broken) return <img key={m[3]} className="cemoji big" src={emojiUrl(m[3], m[1] === 'a', 64)} alt={`:${m[2]}:`} onError={() => setBroken(true)} />;
  if (m) return <span className="uemoji small" title="Couldn't load this emoji">:{m[2]}:</span>;
  return <span className="uemoji">{value}</span>;
}

function EmojiSetup() {
  const { settings } = useStore();
  const update = useStore((s) => s.setSettings);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [broken, setBroken] = useState<string | null>(null);
  const [showLine, setShowLine] = useState(false);
  const many = parseAll(code);
  const parsed = many.length > 1 ? null : code.trim() ? parseEmoji(code, name) : null;
  const list = settings.emojis ?? [];
  const icons = settings.icons ?? {};

  function add() {
    const list: CustomEmoji[] = many.length > 1 ? many : parsed ? [parsed] : [];
    if (!list.length) return;
    let filled = 0;
    update((s) => {
      const icons = { ...(s.icons ?? {}) };
      // Emojis named like the suggestions (rb_star, rb_monster…) go straight into their spot.
      for (const e of list) {
        const slot = slotFor(e.name);
        if (slot) { icons[slot] = emojiCode(e); filled++; }
      }
      const ids = new Set(list.map((e) => e.id));
      return { ...s, emojis: [...(s.emojis ?? []).filter((e) => !ids.has(e.id)), ...list], icons };
    });
    setCode(''); setName('');
    useStore.getState().say(list.length > 1 ? `Added ${list.length} emojis${filled ? ` and filled ${filled} emoji spot${filled > 1 ? 's' : ''}` : ''}.` : `Added :${list[0].name}:${filled ? ' and put it in its spot' : ''}.`);
  }
  async function copyLine() {
    const line = [...ICONS.map((i) => i.pack), ...EXTRA_EMOJIS].map((n) => `\\:${n}:`).join(' ');
    try { await navigator.clipboard.writeText(line); useStore.getState().say('Copied. Paste it in any Discord channel and send.'); } catch { setShowLine(true); }
  }
  function remove(id: string) {
    update((s) => {
      const keep = Object.fromEntries(Object.entries(s.icons ?? {}).filter(([, v]) => !v?.includes(`:${id}>`)));
      return { ...s, emojis: (s.emojis ?? []).filter((e) => e.id !== id), icons: keep };
    });
  }
  const setIcon = (key: string, v: string) => update((s) => ({ ...s, icons: { ...(s.icons ?? {}), [key]: v || undefined } }));

  return (
    <Card icon={Smile} title="Server emojis" right={<span className="muted small">{list.length}</span>}>
      <p className="muted small">Use your own server emojis in posts: pick them with the smiley button on any text box, and swap the app's emojis (🐉, ☠️…) for yours below.</p>
      {list.length > 0 && (
        <div className="emoji-grid">
          {list.map((e) => (
            <div key={e.id} className="emoji-pick">
              <img src={emojiUrl(e.id, e.animated, 96)} alt="" />
              <span>:{e.name}:</span>
              <button className="rm" onClick={() => remove(e.id)} aria-label={`Remove :${e.name}:`}><X size={12} strokeWidth={2.5} /></button>
            </div>
          ))}
        </div>
      )}
      <div className="add-channel">
        <b>Add an emoji</b>
        <Label text="Emoji code or link" hint={many.length > 1 ? <span className="ok">Found {many.length} emojis — {many.filter((e) => slotFor(e.name)).length} go straight into their spot.</span> : code.trim() && !parsed ? <span className="err">That isn't an emoji code. It looks like {'<:xenako:123456789012345678>'} or a cdn.discordapp.com/emojis/… link.</span> : undefined}>
          <div className="avatar-row">
            <textarea rows={1} autoComplete="off" autoCapitalize="off" placeholder="<:xenako:123456789012345678>" value={code} onChange={(e) => setCode(e.target.value)} />
            {parsed && broken !== parsed.id && <img key={parsed.id} src={emojiUrl(parsed.id, parsed.animated, 96)} alt="" onError={() => setBroken(parsed.id)} />}
          </div>
        </Label>
        {parsed && broken === parsed.id && <p className="hint err">Discord has no emoji with ID {parsed.id} (or you're offline). Check the code — a wrong one shows as :{parsed.name}: text in posts.</p>}
        <Label text="Name (optional)">
          <input type="text" autoCapitalize="off" placeholder={parsed?.name ?? 'xenako'} value={name} onChange={(e) => setName(e.target.value)} />
        </Label>
        <Button kind="primary" wide disabled={!parsed && many.length < 2} onClick={add}>{many.length > 1 ? `Add ${many.length} emojis` : 'Add emoji'}</Button>
      </div>
      <details className="howto">
        <summary>Made a whole set? Add them all at once</summary>
        <ol>
          <li>Upload your emojis in Discord (Server Settings → Emoji) with these names: <code>{[...ICONS.map((i) => i.pack), ...EXTRA_EMOJIS].join(', ')}</code>.</li>
          <li>Tap <b>Copy the line</b>, paste it in any channel (a private one is fine) and send.</li>
          <li>Discord shows every emoji's code. Long-press that message → <b>Copy Text</b>, paste it in the box above and tap <b>Add</b>. Each emoji goes straight into its spot (rb_star → threat star, rb_monster → new monster…).</li>
        </ol>
        <Button small onClick={copyLine}>Copy the line</Button>
        {showLine && <textarea className="code" readOnly rows={3} value={[...ICONS.map((i) => i.pack), ...EXTRA_EMOJIS].map((n) => `\\:${n}:`).join(' ')} onFocus={(e) => e.target.select()} />}
      </details>
      <details className="howto">
        <summary>How do I get an emoji's code?</summary>
        <ol>
          <li><b>Easiest (computer):</b> in any channel type a backslash and the emoji, like <code>{'\\:xenako:'}</code>, and send. Discord shows <code>{'<:xenako:1234…>'}</code> — copy that.</li>
          <li><b>Or:</b> right-click (or long-press) the emoji in a message → <b>Copy Link</b>, and paste the link.</li>
          <li><b>Or:</b> Server Settings → Emoji, then copy the link of the picture.</li>
        </ol>
        <p className="muted small">Emojis from your own server work in posts. If one shows up as <code>:name:</code> text instead of the picture, give <b>@everyone</b> the “Use External Emojis” permission in that channel (webhooks use @everyone's permissions).</p>
      </details>

      <div className="star-status">
        <b>Threat stars now</b>
        <div className="star-row"><span className="small">Normal</span><span className="stars" dangerouslySetInnerHTML={{ __html: md(threatBar(6, false, settings)) }} /></div>
        <div className="star-row"><span className="small">Harder</span><span className="stars" dangerouslySetInnerHTML={{ __html: md(threatBar(6, true, settings)) }} /></div>
        <span className="hint">
          {['star', 'starhard', 'starempty'].every((k) => icons[k]) ? 'All three stars are your own emojis.'
            : `Still the app's own: ${['star', 'starhard', 'starempty'].filter((k) => !icons[k]).map((k) => ICONS.find((i) => i.key === k)!.pack).join(', ')}. Add emojis with those names (paste their codes above), or pick them under “Swap the app's emojis”.`}

        </span>
        {list.length > 0 && (
          <Button small onClick={() => {
            const r = autoFill(useStore.getState().settings, true);
            update(() => r.settings);
            useStore.getState().say(r.filled ? `Filled ${r.filled} emoji spot${r.filled > 1 ? 's' : ''} from your emoji names.` : `None of your emoji names match a spot (${list.map((e) => e.name).slice(0, 4).join(', ')}…). Pick them by hand below.`, r.filled ? 'ok' : 'err');
          }}>Fill spots from my emoji names</Button>
        )}
      </div>

      <details className="howto" open={Object.values(icons).some(Boolean)}>
      <summary>Swap the app's emojis (🐉 ☠️ 🗺️ …) for yours</summary>
      <p className="muted small">In a card, Discord doesn't show server emojis in the title or the small headings, so the app moves them: a title becomes a big heading just above the card, and a heading's emoji moves into its text.</p>
      <div className="icon-slots">
        {ICONS.map((ic) => {
          const v = icons[ic.key] ?? '';
          return (
            <label key={ic.key} className="icon-slot">
              <EmojiView value={v || ic.def} />
              <span className="small">{ic.label}<i className="muted"> · {ic.pack}</i></span>
              <select value={v} onChange={(e) => setIcon(ic.key, e.target.value)}>
                <option value="">{ic.def} default</option>
                {list.map((e) => <option key={e.id} value={emojiCode(e)}>:{e.name}:</option>)}
              </select>
            </label>
          );
        })}
      </div>
      </details>
    </Card>
  );
}

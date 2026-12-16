import { useState } from 'react';
import { parseWebhook, webhookInfo } from './discord';
import { POST_TYPES, exportCode, importCode, type Channel } from './posts';
import { uid, useStore } from './store';
import { Button, Card, Label } from './ui';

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
      if (!quiet) say(`#${c.name} works ✓ (webhook “${info.name}”)`);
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
      <Card title="🔗 Channels" right={<span className="muted small">{settings.channels.length}</span>}>
        {settings.channels.map((c) => (
          <div key={c.id} className="channel">
            <div>
              <b>#{c.name}</b>{c.forum && <span className="tag">forum</span>}
              <span className="muted small">{c.hookName ? `✓ webhook “${c.hookName}”` : 'not tested yet'} · …{parseWebhook(c.url)?.token.slice(-6)}</span>
            </div>
            <div className="row">
              <Button small disabled={testing === c.id} onClick={() => test(c)}>{testing === c.id ? 'Testing…' : 'Test'}</Button>
              <Button small kind="danger" onClick={() => removeChannel(c)}>Remove</Button>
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
          <label className="check"><input type="checkbox" checked={forum} onChange={(e) => setForum(e.target.checked)} /> It's a forum channel (each post starts a thread)</label>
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
        <Card title="📌 Default channel per post type">
          <div className="defaults">
            {POST_TYPES.map((t) => (
              <Label key={t.id} text={`${t.icon} ${t.name}`}>
                <select value={settings.defaults[t.id] ?? ''} onChange={(e) => update((s) => ({ ...s, defaults: { ...s.defaults, [t.id]: e.target.value || undefined } }))}>
                  <option value="">Last used</option>
                  {settings.channels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}
                </select>
              </Label>
            ))}
          </div>
        </Card>
      )}

      <Card title="🎮 Your game and bot">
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

      <Card title="📱 Setup code">
        <p className="muted small">Move everything to another phone or computer: copy the code here, paste it there. It contains your webhook links — keep it private.</p>
        <Button wide disabled={!settings.channels.length} onClick={copyCode}>Copy my setup code</Button>
        {showCode && <textarea className="code" readOnly rows={4} value={exportCode(settings)} onFocus={(e) => e.target.select()} />}
        <Label text="Paste a setup code">
          <textarea rows={3} placeholder="RIFTBORN-…" value={code} onChange={(e) => setCode(e.target.value)} />
        </Label>
        <Button wide disabled={!code.trim()} onClick={doImport}>Load setup</Button>
      </Card>

      <p className="muted small center">Your links stay on this device. Nothing goes anywhere except Discord.</p>
    </div>
  );
}

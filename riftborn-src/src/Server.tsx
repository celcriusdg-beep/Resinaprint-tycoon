import { useCallback, useEffect, useState } from 'react';
import {
  addRole, avatarUrl, blobToDataUrl, createEvent, createRole, deleteEvent, deleteRole, displayName, editRole, eventBody, getChannels,
  getEvents, getGuilds, getMe, getMember, getRoles, manageable, newAppKey, postMessage, removeRole, roleHex, rolePickerMessage,
  searchMembers, topPosition, type BotConn, type ButtonStyle, type Guild, type GuildChannel, type Member, type Role, type ServerEvent, type User,
} from './bot';
import { RichInput } from './Editor';
import { shrink } from './images';
import { COLORS, parseLocal } from './posts';
import { useStore } from './store';
import { Button, Card, Label, Modal, Seg, Toggle } from './ui';
import { CalendarDays, CalendarPlus, Check, ChevronRight, Lock, MousePointerClick, Palette, Plus, Search, Shield, Tags, Trash2, Users } from 'lucide-react';

// The 🛡️ Server tab: manage your Discord server through your bot (via your Cloudflare Worker).

type View = 'roles' | 'members' | 'buttons' | 'events';

function useConn(): BotConn & { guildId: string; guildName: string } {
  const s = useStore((x) => x.settings);
  return { botUrl: s.botUrl ?? '', botKey: s.botKey ?? '', guildId: s.guildId ?? '', guildName: s.guildName ?? '' };
}

const say = (t: string, k: 'ok' | 'err' = 'ok') => useStore.getState().say(t, k);
const fail = (e: unknown) => say((e as Error).message, 'err');

/** Roles plus the bot's highest position (what it may manage). */
function useRoles(c: BotConn, g: string) {
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [top, setTop] = useState(0);
  const load = useCallback(async () => {
    try {
      const [rs, me] = await Promise.all([getRoles(c, g), getMe(c)]);
      const bm = await getMember(c, g, me.id);
      setRoles(rs.sort((a, b) => b.position - a.position));
      setTop(topPosition(rs, bm.roles));
    } catch (e) { fail(e); setRoles([]); }
  }, [c.botUrl, c.botKey, g]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  return { roles, top, load, setRoles };
}

export function ServerTab() {
  const c = useConn();
  const [view, setView] = useState<View>('roles');
  if (!c.botUrl || !c.botKey || !c.guildId) return <Connect />;
  return (
    <div className="screen">
      <div className="server-head">
        <div><b>{c.guildName || 'Your server'}</b><span className="muted small">through your bot</span></div>
        <Button small kind="ghost" onClick={() => useStore.getState().setSettings((s) => ({ ...s, guildId: '' }))}>Change</Button>
      </div>
      <Seg value={view} onPick={setView} options={[
        { id: 'roles', label: 'Roles' },
        { id: 'members', label: 'Members' },
        { id: 'buttons', label: 'Role buttons' },
        { id: 'events', label: 'Events' },
      ]} />
      {view === 'roles' && <Roles />}
      {view === 'members' && <Members />}
      {view === 'buttons' && <RoleButtons />}
      {view === 'events' && <Events />}
    </div>
  );
}

// ── Connect ──

function Connect() {
  const s = useStore((x) => x.settings);
  const update = useStore((x) => x.setSettings);
  const [url, setUrl] = useState(s.botUrl ?? '');
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState<User | null>(null);
  const [guilds, setGuilds] = useState<Guild[] | null>(null);
  const key = s.botKey ?? '';

  async function copyWorker() {
    try {
      const code = await (await fetch('./worker.js', { cache: 'no-store' })).text();
      await navigator.clipboard.writeText(code);
      say('Worker code copied. Paste it into your Cloudflare Worker.');
    } catch {
      window.open('./worker.js', '_blank');
    }
  }
  async function copyKey() {
    try { await navigator.clipboard.writeText(key); say('App key copied. Paste it as APP_KEY in Cloudflare.'); } catch { say('Select the key and copy it.', 'err'); }
  }
  async function connect() {
    const conn = { botUrl: url.trim().replace(/\/+$/, ''), botKey: key };
    update((x) => ({ ...x, botUrl: conn.botUrl }));
    setBusy(true);
    try {
      const [m, gs] = await Promise.all([getMe(conn), getGuilds(conn)]);
      setMe(m);
      setGuilds(gs);
      if (gs.length === 1) pick(gs[0]);
      if (!gs.length) say('The bot isn\'t in any server yet. Invite it first (Developer Portal → OAuth2 → URL Generator).', 'err');
    } catch (e) { fail(e); } finally { setBusy(false); }
  }
  function pick(g: Guild) {
    update((x) => ({ ...x, guildId: g.id, guildName: g.name }));
    say(`Connected to ${g.name}`);
  }

  return (
    <div className="screen">
      <Card icon={Shield} title="Manage your server">
        <p className="muted small">Roles, giving people roles, role buttons and server events — done by your bot. The bot's token stays in a small free Cloudflare Worker that only you control; this app only knows the Worker's link and a key.</p>
        <ol className="steps">
          <li>
            <p><b>Make the Worker.</b> On <a href="https://dash.cloudflare.com" target="_blank" rel="noreferrer">dash.cloudflare.com</a> (free account): Workers & Pages → Create → <i>Start with Hello World</i> → Deploy → <b>Edit code</b>. Delete what's there, paste the Worker code, tap <b>Deploy</b>.</p>
            <Button small onClick={copyWorker}>Copy Worker code</Button>
          </li>
          <li>
            <p><b>Give it the secrets.</b> In the Worker: Settings → Variables and Secrets → Add:</p>
            <ul>
              <li><code>BOT_TOKEN</code> (Secret): your bot token (Developer Portal → Bot → Reset Token).</li>
              <li><code>APP_KEY</code> (Secret): this key —
                {key ? <span className="keybox"><code>{key}</code><Button small onClick={copyKey}>Copy</Button></span>
                  : <Button small onClick={() => update((x) => ({ ...x, botKey: newAppKey() }))}>Make my app key</Button>}
              </li>
              <li><code>PUBLIC_KEY</code> (Text, for role buttons): Developer Portal → General Information → Public Key.</li>
            </ul>
          </li>
          <li>
            <p><b>Paste the Worker's link</b> (shown at the top of the Worker, like <code>https://riftborn.yourname.workers.dev</code>):</p>
            <input type="url" inputMode="url" autoComplete="off" placeholder="https://riftborn.yourname.workers.dev" value={url} onChange={(e) => setUrl(e.target.value)} />
            <Button kind="primary" wide disabled={!/^https:\/\/\S+/.test(url.trim()) || !key || busy} onClick={connect}>{busy ? 'Connecting…' : 'Connect'}</Button>
          </li>
        </ol>
        {me && <p className="small ok"><Check size={14} strokeWidth={2.5} /> Bot: <b>{me.global_name || me.username}</b></p>}
        {guilds && guilds.length > 1 && (
          <div className="field">
            <span className="field-label">Which server?</span>
            {guilds.map((g) => <Button key={g.id} wide onClick={() => pick(g)}>{g.name}</Button>)}
          </div>
        )}
      </Card>
      <p className="muted small center">Keep the bot's role above the roles it should manage (Server Settings → Roles), or Discord will say no.</p>
    </div>
  );
}

// ── Roles ──

function Roles() {
  const c = useConn();
  const { roles, top, load } = useRoles(c, c.guildId);
  const [edit, setEdit] = useState<Role | 'new' | null>(null);
  if (!roles) return <p className="muted">Loading roles…</p>;
  return (
    <Card icon={Tags} title={`Roles · ${roles.length - 1}`} right={<Button small kind="primary" icon={Plus} onClick={() => setEdit('new')}>New role</Button>}>
      <div className="role-list">
        {roles.filter((r) => r.id !== c.guildId).map((r) => {
          const ok = manageable(r, top, c.guildId);
          return (
            <button key={r.id} className={`role-row${ok ? '' : ' locked'}`} onClick={() => (ok ? setEdit(r) : say(r.managed ? 'That role belongs to a bot or integration; Discord manages it.' : 'That role is above your bot\'s role. Drag the bot\'s role higher in Server Settings → Roles to manage it.', 'err'))}>
              <span className="dot" style={{ background: roleHex(r.color) }} />
              <span className="role-name" style={{ color: r.color ? roleHex(r.color) : undefined }}>{r.name}</span>
              <span className="muted small">{r.hoist ? 'shown separately' : ''}{r.mentionable ? `${r.hoist ? ' · ' : ''}@-able` : ''}</span>
              <span className="chev">{ok ? <ChevronRight size={16} strokeWidth={2} /> : <Lock size={15} strokeWidth={2} />}</span>
            </button>
          );
        })}
      </div>
      <p className="hint">The lock means the role is above your bot's role (or is a bot's own role). Higher roles are listed first, like in Discord.</p>
      {edit && <RoleSheet role={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); void load(); }} />}
    </Card>
  );
}

function RoleSheet({ role, onClose, onDone }: { role: Role | null; onClose: () => void; onDone: () => void }) {
  const c = useConn();
  const [name, setName] = useState(role?.name ?? '');
  const [color, setColor] = useState(role?.color ?? 0x8b5cf6);
  const [hoist, setHoist] = useState(role?.hoist ?? false);
  const [mentionable, setMentionable] = useState(role?.mentionable ?? false);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      if (role) await editRole(c, c.guildId, role.id, { name, color, hoist, mentionable });
      else await createRole(c, c.guildId, { name, color, hoist, mentionable });
      say(role ? `Saved ${name}.` : `Created ${name}.`);
      onDone();
    } catch (e) { fail(e); } finally { setBusy(false); }
  }
  async function remove() {
    if (!role || !confirm(`Delete the role “${role.name}”? Everyone loses it. This can't be undone.`)) return;
    setBusy(true);
    try { await deleteRole(c, c.guildId, role.id); say(`Deleted ${role.name}.`); onDone(); } catch (e) { fail(e); } finally { setBusy(false); }
  }
  const hex = roleHex(color);
  return (
    <Modal title={role ? `Edit ${role.name}` : 'New role'} onClose={onClose} footer={
      <div className="row">
        {role && <Button kind="danger" disabled={busy} onClick={remove}>Delete</Button>}
        <Button kind="primary" disabled={busy || !name.trim()} onClick={save}>{busy ? 'Saving…' : role ? 'Save' : 'Create role'}</Button>
      </div>
    }>
      <div className="role-preview"><span style={{ color: hex }}>@{name || 'role'}</span></div>
      <Label text="Name"><RichInput value={name} placeholder="Hunter Rank 5" onChange={setName} /></Label>
      <div className="field">
        <span className="field-label">Colour</span>
        <div className="swatches">
          <button type="button" className={`swatch${color === 0 ? ' on' : ''}`} style={{ background: '#99aab5' }} onClick={() => setColor(0)} title="No colour" />
          {COLORS.map(([c2, n]) => <button type="button" key={c2} className={`swatch${color === c2 ? ' on' : ''}`} style={{ background: `#${c2.toString(16).padStart(6, '0')}` }} onClick={() => setColor(c2)} title={n} />)}
          <label className="swatch custom" title="Any colour"><input type="color" value={color ? hex : '#8b5cf6'} onChange={(e) => setColor(parseInt(e.target.value.slice(1), 16))} /><Palette size={16} strokeWidth={2} /></label>
        </div>
      </div>
      <Toggle checked={hoist} onChange={setHoist}>Show members separately in the member list</Toggle>
      <Toggle checked={mentionable} onChange={setMentionable}>Anyone can @mention this role</Toggle>
      <p className="hint">Permissions and the role's position are best changed in Discord itself.</p>
    </Modal>
  );
}

// ── Members ──

function Members() {
  const c = useConn();
  const { roles, top } = useRoles(c, c.guildId);
  const [q, setQ] = useState('');
  const [list, setList] = useState<Member[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Member | null>(null);
  async function search() {
    if (!q.trim()) return;
    setBusy(true);
    try { setList(await searchMembers(c, c.guildId, q.trim())); } catch (e) { fail(e); } finally { setBusy(false); }
  }
  return (
    <Card icon={Users} title="Give or take roles">
      <form className="row" onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <input type="text" autoCapitalize="off" placeholder="Name or username" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button type="submit" kind="primary" icon={Search} disabled={busy || !q.trim()}>{busy ? '…' : 'Search'}</Button>
      </form>
      {list && !list.length && <p className="muted small">Nobody found. Search by the start of their name or username.</p>}
      <div className="member-list">
        {list?.map((m) => (
          <button key={m.user.id} className="member-row" onClick={() => setOpen(m)}>
            <img src={avatarUrl(m.user)} alt="" />
            <div><b>{displayName(m)}</b><span className="muted small">@{m.user.username} · {m.roles.length} role{m.roles.length === 1 ? '' : 's'}</span></div>
            <span className="chev"><ChevronRight size={16} strokeWidth={2} /></span>
          </button>
        ))}
      </div>
      {open && roles && (
        <MemberSheet member={open} roles={roles} top={top} onClose={() => setOpen(null)} onChange={(m) => { setOpen(m); setList((l) => l?.map((x) => (x.user.id === m.user.id ? m : x)) ?? null); }} />
      )}
    </Card>
  );
}

function MemberSheet({ member, roles, top, onClose, onChange }: { member: Member; roles: Role[]; top: number; onClose: () => void; onChange: (m: Member) => void }) {
  const c = useConn();
  const [busy, setBusy] = useState<string | null>(null);
  const list = roles.filter((r) => manageable(r, top, c.guildId));
  async function toggle(r: Role) {
    const has = member.roles.includes(r.id);
    setBusy(r.id);
    try {
      if (has) await removeRole(c, c.guildId, member.user.id, r.id);
      else await addRole(c, c.guildId, member.user.id, r.id);
      onChange({ ...member, roles: has ? member.roles.filter((x) => x !== r.id) : [...member.roles, r.id] });
      say(has ? `Took ${r.name} from ${displayName(member)}.` : `Gave ${displayName(member)} ${r.name}.`);
    } catch (e) { fail(e); } finally { setBusy(null); }
  }
  return (
    <Modal title={displayName(member)} onClose={onClose}>
      <div className="member-row static"><img src={avatarUrl(member.user)} alt="" /><div><b>{displayName(member)}</b><span className="muted small">@{member.user.username}</span></div></div>
      <p className="muted small">Tap a role to give it or take it away.</p>
      <div className="role-chips">
        {list.map((r) => {
          const on = member.roles.includes(r.id);
          return (
            <button key={r.id} className={`role-chip${on ? ' on' : ''}`} style={{ ['--rc' as string]: roleHex(r.color) }} disabled={busy === r.id} onClick={() => toggle(r)}>
              {on ? <Check size={14} strokeWidth={2.5} /> : <Plus size={14} strokeWidth={2.25} />}{r.name}
            </button>
          );
        })}
      </div>
      {!list.length && <p className="muted small">Your bot can't manage any roles yet. Move its role higher in Server Settings → Roles.</p>}
    </Modal>
  );
}

// ── Role buttons ──

function RoleButtons() {
  const c = useConn();
  const { roles, top } = useRoles(c, c.guildId);
  const [channels, setChannels] = useState<GuildChannel[] | null>(null);
  const [channel, setChannel] = useState('');
  const [title, setTitle] = useState('Pick your roles');
  const [text, setText] = useState('Tap a button to get a role. Tap it again to remove it.');
  const [picked, setPicked] = useState<{ id: string; emoji: string }[]>([]);
  const [style, setStyle] = useState<ButtonStyle>(2);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getChannels(c, c.guildId).then((cs) => {
      const text = cs.filter((x) => x.type === 0 || x.type === 5).sort((a, b) => a.position - b.position);
      setChannels(text);
      setChannel((v) => v || text[0]?.id || '');
    }).catch(fail);
  }, [c.botUrl, c.guildId]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = (roles ?? []).filter((r) => manageable(r, top, c.guildId));
  const toggle = (id: string) => setPicked((p) => (p.some((x) => x.id === id) ? p.filter((x) => x.id !== id) : [...p, { id, emoji: '' }]));
  async function post() {
    const rs = picked.map((p) => ({ id: p.id, name: list.find((r) => r.id === p.id)?.name ?? 'role', emoji: p.emoji }));
    setBusy(true);
    try {
      await postMessage(c, channel, rolePickerMessage(title, text, rs, style, 0x8b5cf6));
      say(`Posted ${rs.length} role button${rs.length === 1 ? '' : 's'} in #${channels?.find((x) => x.id === channel)?.name ?? ''}.`);
    } catch (e) { fail(e); } finally { setBusy(false); }
  }
  return (
    <Card icon={MousePointerClick} title="Role buttons">
      <p className="muted small">Posts a message with buttons. People tap one to get that role (tap again to remove). Your bot does it.</p>
      <details className="howto">
        <summary>One-time setup for buttons</summary>
        <p className="small">Developer Portal → your app → General Information → <b>Interactions Endpoint URL</b>: paste <code>{c.botUrl.replace(/\/+$/, '')}/interactions</code> and Save. Also add the Worker's <code>PUBLIC_KEY</code> (same page, “Public Key”). Without this, tapping a button says “This interaction failed”.</p>
      </details>
      <Label text="Channel">
        <select value={channel} onChange={(e) => setChannel(e.target.value)}>
          {channels?.map((ch) => <option key={ch.id} value={ch.id}>#{ch.name}</option>)}
        </select>
      </Label>
      <Label text="Title"><RichInput value={title} onChange={setTitle} /></Label>
      <Label text="Text"><RichInput multiline rows={2} value={text} onChange={setText} /></Label>
      <div className="field">
        <span className="field-label">Roles ({picked.length}/25)</span>
        <div className="role-chips">
          {list.map((r) => <button key={r.id} className={`role-chip${picked.some((p) => p.id === r.id) ? ' on' : ''}`} style={{ ['--rc' as string]: roleHex(r.color) }} onClick={() => toggle(r.id)}>{picked.some((p) => p.id === r.id) ? <Check size={14} strokeWidth={2.5} /> : <Plus size={14} strokeWidth={2.25} />}{r.name}</button>)}
        </div>
      </div>
      {picked.length > 0 && (
        <div className="field">
          <span className="field-label">Button emojis (optional)</span>
          {picked.map((p) => (
            <div key={p.id} className="row">
              <span className="small picked-name">{list.find((r) => r.id === p.id)?.name}</span>
              <input type="text" placeholder="🔥 or <:name:id>" value={p.emoji} onChange={(e) => setPicked((all) => all.map((x) => (x.id === p.id ? { ...x, emoji: e.target.value } : x)))} />
            </div>
          ))}
        </div>
      )}
      <div className="field">
        <span className="field-label">Button colour</span>
        <Seg value={String(style)} onPick={(v) => setStyle(Number(v) as ButtonStyle)} options={[{ id: '1', label: 'Blurple' }, { id: '2', label: 'Grey' }, { id: '3', label: 'Green' }, { id: '4', label: 'Red' }]} />
      </div>
      <Button kind="primary" wide disabled={busy || !channel || !picked.length || picked.length > 25} onClick={post}>{busy ? 'Posting…' : 'Post role buttons'}</Button>
    </Card>
  );
}

// ── Events ──

function Events() {
  const c = useConn();
  const gameLink = useStore((x) => x.settings.gameLink);
  const gameName = useStore((x) => x.settings.gameName);
  const [list, setList] = useState<ServerEvent[] | null>(null);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [where, setWhere] = useState(gameLink || `${gameName || 'Riftborn'} on Roblox`);
  const [image, setImage] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => getEvents(c, c.guildId).then((e) => setList(e.sort((a, b) => a.scheduled_start_time.localeCompare(b.scheduled_start_time)))).catch((e) => { fail(e); setList([]); }), [c.botUrl, c.guildId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  const s = parseLocal(start);
  const past = !!s && s.getTime() < Date.now();
  async function pickImage(f?: File) {
    if (!f) return;
    try { const { blob } = await shrink(f); setImage(await blobToDataUrl(blob)); } catch { say('Couldn\'t read that picture.', 'err'); }
  }
  async function create() {
    if (!s) return;
    setBusy(true);
    try {
      await createEvent(c, c.guildId, eventBody({ name, description: desc, start: s, end: parseLocal(end), location: where, image }));
      say(`Event “${name}” created.`);
      setName(''); setDesc(''); setStart(''); setEnd(''); setImage(undefined);
      void load();
    } catch (e) { fail(e); } finally { setBusy(false); }
  }
  async function remove(ev: ServerEvent) {
    if (!confirm(`Cancel and delete “${ev.name}”?`)) return;
    try { await deleteEvent(c, c.guildId, ev.id); say('Event deleted.'); void load(); } catch (e) { fail(e); }
  }
  return (
    <>
      <Card icon={CalendarPlus} title="New server event">
        <p className="muted small">Shows in your server's Events list with an “Interested” button and a reminder when it starts.</p>
        <Label text="Event name *"><RichInput value={name} placeholder="Double XP weekend" onChange={setName} /></Label>
        <Label text="Description"><RichInput multiline rows={3} value={desc} placeholder="Hunt anything for double XP…" onChange={setDesc} /></Label>
        <Label text="Starts *" hint={past ? <span className="err">That's in the past — Discord needs a future time.</span> : undefined}><input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></Label>
        <Label text="Ends (optional, default 2 hours later)"><input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></Label>
        <Label text="Where"><input type="text" value={where} onChange={(e) => setWhere(e.target.value)} /></Label>
        <Label text="Cover picture (optional)" hint="Wide pictures look best (about 800×320).">
          <div className="row">
            <input type="file" accept="image/*" onChange={(e) => void pickImage(e.target.files?.[0])} />
            {image && <img className="event-cover" src={image} alt="" />}
          </div>
        </Label>
        <Button kind="primary" wide disabled={busy || !name.trim() || !s || past} onClick={create}>{busy ? 'Creating…' : 'Create event'}</Button>
      </Card>
      <Card icon={CalendarDays} title={`Upcoming · ${list?.length ?? '…'}`}>
        {list && !list.length && <p className="muted small">No events yet.</p>}
        {list?.map((ev) => (
          <div key={ev.id} className="event-row">
            <div>
              <b>{ev.name}</b>
              <span className="muted small">{new Date(ev.scheduled_start_time).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{ev.user_count ? ` · ${ev.user_count} interested` : ''}</span>
            </div>
            <Button small kind="danger" icon={Trash2} onClick={() => remove(ev)}>Delete</Button>
          </div>
        ))}
      </Card>
    </>
  );
}

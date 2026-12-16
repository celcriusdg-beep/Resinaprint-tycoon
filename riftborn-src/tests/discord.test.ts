import { describe, expect, it, vi } from 'vitest';
import { DiscordError, checkMessage, deleteMessage, embedChars, formData, messageLink, parseWebhook, send, webhookInfo } from '../src/discord';
import { DEFAULT_SETTINGS, POST_TYPES, buildPost, bullets, exportCode, importCode, missing, newDraft, threatBar, type Draft, type Settings } from '../src/posts';

const URL1 = 'https://discord.com/api/webhooks/123456789012345678/AbCdEfGhIjKlMnOpQrStUvWxYz_0123456789-abcdefghijklmnop';
const settings: Settings = {
  ...DEFAULT_SETTINGS,
  gameLink: 'https://www.roblox.com/games/1234567/Riftborn',
  botName: 'Riftborn Bot',
  avatarUrl: 'https://cdn.discordapp.com/avatars/1/abc.png',
  roleId: '998877665544332211',
  roleName: 'Hunters',
  channels: [
    { id: 'a', name: 'updates', url: URL1, forum: false },
    { id: 'b', name: 'patch-notes', url: URL1, forum: true },
  ],
};
const photo = (n: number) => ({ name: `shot${n}.jpg`, blob: new Blob([new Uint8Array(1000)], { type: 'image/jpeg' }) });

describe('webhook links', () => {
  it('reads every Discord webhook link format', () => {
    expect(parseWebhook(URL1)).toEqual({ id: '123456789012345678', token: 'AbCdEfGhIjKlMnOpQrStUvWxYz_0123456789-abcdefghijklmnop' });
    expect(parseWebhook(URL1.replace('discord.com', 'discordapp.com'))).not.toBeNull();
    expect(parseWebhook(URL1.replace('discord.com', 'canary.discord.com').replace('/api/', '/api/v10/'))).not.toBeNull();
    expect(parseWebhook(`  ${URL1}?wait=true  `)?.id).toBe('123456789012345678');
    expect(parseWebhook('https://discord.com/channels/1/2')).toBeNull();
    expect(parseWebhook('https://evil.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz')).toBeNull();
  });

  it('builds message links', () => {
    expect(messageLink('1', '2', '3')).toBe('https://discord.com/channels/1/2/3');
  });
});

describe('posts', () => {
  it('every post type builds a valid message once required fields are filled', () => {
    for (const t of POST_TYPES) {
      const d: Draft = { ...newDraft(t.id, settings), channelId: 'a' };
      for (const f of t.fields) d.values[f.key] = f.kind === 'datetime' ? '2026-12-24T18:00' : f.kind === 'threat' ? '8' : f.placeholder ?? 'x';
      expect(missing(d), t.id).toEqual([]);
      const { payload, files } = buildPost(d, settings, [photo(1)]);
      expect(checkMessage(payload, files), t.id).toEqual([]);
      if (t.id === 'poll') expect(payload.poll!.answers.length).toBe(3);
      else expect(payload.embeds![0].image?.url).toBe('attachment://photo1.jpg');
      expect(payload.username).toBe('Riftborn Bot');
      expect(payload.avatar_url).toBe(settings.avatarUrl);
    }
  });

  it('patch notes turn lines into bullet lists per section', () => {
    const d: Draft = { ...newDraft('patch', settings), channelId: 'a', values: { version: 'v1.4.2', added: 'Charge attack\n- Co-op', fixed: '• Falling through the map' } };
    const e = buildPost(d, settings, []).payload.embeds![0];
    expect(e.title).toBe('🛠️ Patch notes v1.4.2');
    expect(e.description).toContain('**✨ New**\n• Charge attack\n• Co-op');
    expect(e.description).toContain('**🐞 Fixed**\n• Falling through the map');
    expect(e.description).not.toContain('Changed');
  });

  it('events get a countdown in everyone\'s own time zone', () => {
    const d: Draft = { ...newDraft('event', settings), channelId: 'a', values: { title: 'Double XP', start: '2026-12-24T18:00' } };
    const f = buildPost(d, settings, []).payload.embeds![0].fields!;
    const unix = Math.floor(new Date('2026-12-24T18:00').getTime() / 1000);
    expect(f[0].value).toBe(`<t:${unix}:F>\n<t:${unix}:R>`);
  });

  it('monsters show a threat bar and details', () => {
    expect(threatBar(7)).toBe('★★★★★★★☆☆☆ 7/10');
    const d: Draft = { ...newDraft('monster', settings), channelId: 'a', values: { name: 'Glaciarch', epithet: 'The Frozen Tyrant', threat: '9', weakness: 'Fire' } };
    const e = buildPost(d, settings, []).payload.embeds![0];
    expect(e.title).toBe('🐉 New monster: Glaciarch — The Frozen Tyrant');
    expect(e.fields!.map((x) => x.name)).toEqual(['☠️ Threat', '🎯 Weakness', '▶️ Play']);
  });

  it('pings only who you chose', () => {
    const base: Draft = { ...newDraft('announce', settings), channelId: 'a', values: { title: 'Hi', body: 'Hello @everyone' } };
    expect(buildPost(base, settings, []).payload.allowed_mentions).toEqual({ parse: [] });
    expect(buildPost(base, settings, []).payload.content).toBeUndefined();
    const here = buildPost({ ...base, ping: 'here' }, settings, []).payload;
    expect(here.content).toBe('@here');
    expect(here.allowed_mentions).toEqual({ parse: ['everyone'] });
    const role = buildPost({ ...base, ping: 'role' }, settings, []).payload;
    expect(role.content).toBe('<@&998877665544332211>');
    expect(role.allowed_mentions).toEqual({ parse: [], roles: ['998877665544332211'] });
  });

  it('shows up to 4 photos as a gallery when the game link is set', () => {
    const d: Draft = { ...newDraft('peek', settings), channelId: 'a', values: {} };
    const p = buildPost(d, settings, [1, 2, 3, 4, 5].map(photo)).payload;
    expect(p.embeds).toHaveLength(4);
    expect(p.embeds!.every((e) => e.url === settings.gameLink)).toBe(true);
    const noLink = buildPost(d, { ...settings, gameLink: '' }, [1, 2].map(photo)).payload;
    expect(noLink.embeds).toHaveLength(1);
  });

  it('forum channels start a thread named after the post', () => {
    const d: Draft = { ...newDraft('update', settings), channelId: 'b', values: { version: 'v2.0', title: 'Frost Rift' } };
    expect(buildPost(d, settings, []).payload.thread_name).toBe('🚀 v2.0 — Frost Rift');
  });

  it('plain text style puts everything in the message', () => {
    const d: Draft = { ...newDraft('update', settings), channelId: 'a', style: 'plain', ping: 'everyone', values: { title: 'Frost Rift', highlights: 'Ice\nSnow' } };
    const p = buildPost(d, settings, [photo(1)]).payload;
    expect(p.embeds).toBeUndefined();
    expect(p.content).toBe('@everyone\n**🚀 Frost Rift**\n• Ice\n• Snow\n**▶️ Play:** [Play Riftborn on Roblox](https://www.roblox.com/games/1234567/Riftborn)');
  });

  it('catches what Discord would refuse', () => {
    const d: Draft = { ...newDraft('announce', settings), channelId: 'a', values: { title: 'x'.repeat(300), body: 'y'.repeat(5000) } };
    expect(missing({ ...d, values: {} })).toEqual(['Title', 'Message']);
    const { payload, files } = buildPost(d, settings, []);
    const problems = checkMessage(payload, files);
    expect(problems.some((p) => p.includes('too long'))).toBe(true);
    expect(embedChars(payload.embeds!)).toBeGreaterThan(5000);
    const big = Array.from({ length: 11 }, (_, i) => ({ name: `p${i}.jpg`, blob: new Blob([new Uint8Array(1024 * 1024)]) }));
    const issues = checkMessage({ content: 'hi', allowed_mentions: { parse: [] } }, big);
    expect(issues.some((p) => p.includes('Too many photos'))).toBe(true);
    expect(issues.some((p) => p.includes('MB'))).toBe(true);
  });

  it('bullets ignore blank lines and existing markers', () => {
    expect(bullets('a\n\n- b\n* c\n• d')).toBe('• a\n• b\n• c\n• d');
  });
});

describe('setup code', () => {
  it('round-trips everything, emoji included', () => {
    const s = { ...settings, gameName: 'Riftborn 🐉' };
    const code = exportCode(s);
    expect(code.startsWith('RIFTBORN-')).toBe(true);
    expect(importCode(code)).toEqual(s);
    expect(importCode(`  ${code}\n`)).toEqual(s);
    expect(importCode('RIFTBORN-nope')).toBeNull();
    expect(importCode('hello')).toBeNull();
  });
});

describe('sending (fake Discord)', () => {
  const hook = parseWebhook(URL1)!;
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('posts multipart with payload_json and the photos, and waits for the message', async () => {
    const d: Draft = { ...newDraft('update', settings), channelId: 'a', values: { title: 'Frost Rift' } };
    const { payload, files } = buildPost(d, settings, [photo(1), photo(2)]);
    const f = vi.fn(async (_u: RequestInfo | URL, _i?: RequestInit) => json(200, { id: '555', channel_id: '777' }));
    const msg = await send(hook, payload, files, undefined, f as unknown as typeof fetch);
    expect(msg).toEqual({ id: '555', channel_id: '777' });
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toBe(`${URL1}?wait=true`);
    const body = init!.body as FormData;
    const pj = JSON.parse(body.get('payload_json') as string);
    expect(pj.attachments).toEqual([{ id: 0, filename: 'photo1.jpg' }, { id: 1, filename: 'photo2.jpg' }]);
    expect((body.get('files[1]') as File).name).toBe('photo2.jpg');
  });

  it('waits and retries once when rate-limited', async () => {
    vi.useFakeTimers();
    let n = 0;
    const f = vi.fn(async () => (n++ === 0 ? json(429, { retry_after: 0.5 }) : json(200, { id: '1', channel_id: '2' })));
    const p = send(hook, { content: 'hi', allowed_mentions: { parse: [] } }, [], undefined, f as unknown as typeof fetch);
    await vi.advanceTimersByTimeAsync(600);
    await expect(p).resolves.toEqual({ id: '1', channel_id: '2' });
    expect(f).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('explains errors in plain words', async () => {
    const gone = vi.fn(async () => json(404, { message: 'Unknown Webhook', code: 10015 }));
    await expect(send(hook, { content: 'hi', allowed_mentions: { parse: [] } }, [], undefined, gone as unknown as typeof fetch)).rejects.toThrow(/doesn't exist anymore/);
    const offline = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    await expect(send(hook, { content: 'hi', allowed_mentions: { parse: [] } }, [], undefined, offline as unknown as typeof fetch)).rejects.toBeInstanceOf(DiscordError);
    const bad = vi.fn(async () => json(400, { message: 'Invalid Form Body', errors: { embeds: {} } }));
    await expect(send(hook, { content: 'hi', allowed_mentions: { parse: [] } }, [], undefined, bad as unknown as typeof fetch)).rejects.toThrow(/Invalid Form Body/);
  });

  it('tests a webhook and deletes messages', async () => {
    const f = vi.fn(async (_u: RequestInfo | URL, i?: RequestInit) => (i?.method === 'DELETE' ? new Response(null, { status: 204 }) : json(200, { name: 'Captain Hook', channel_id: '9', guild_id: '8' })));
    expect((await webhookInfo(hook, f as unknown as typeof fetch)).guild_id).toBe('8');
    await deleteMessage(hook, '555', '777', f as unknown as typeof fetch);
    expect(String(f.mock.calls[1][0])).toBe(`${URL1}/messages/555?thread_id=777`);
  });

  it('formData works without photos', () => {
    const fd = formData({ content: 'hi', allowed_mentions: { parse: [] } }, []);
    expect(JSON.parse(fd.get('payload_json') as string).attachments).toEqual([]);
  });
});

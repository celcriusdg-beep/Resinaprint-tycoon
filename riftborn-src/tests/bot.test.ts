import { describe, expect, it, vi } from 'vitest';
import { BotError, bot, eventBody, manageable, newAppKey, rolePickerMessage, topPosition, type Role } from '../src/bot';

const conn = { botUrl: 'https://rb.example.workers.dev/', botKey: 'secret-key' };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const role = (id: string, position: number, extra: Partial<Role> = {}): Role => ({ id, name: id, color: 0, hoist: false, position, managed: false, mentionable: false, ...extra });

describe('talking to the Worker', () => {
  it('sends the app key to /api/<discord path>', async () => {
    const f = vi.fn(async () => json(200, [{ id: '1' }]));
    expect(await bot(conn, 'GET', '/guilds/9/roles', undefined, f as unknown as typeof fetch)).toEqual([{ id: '1' }]);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://rb.example.workers.dev/api/guilds/9/roles');
    expect((init.headers as Record<string, string>)['x-app-key']).toBe('secret-key');
  });

  it('explains every way it can go wrong', async () => {
    const call = (r: Response) => bot(conn, 'PUT', '/x', undefined, (async () => r) as unknown as typeof fetch);
    await expect(call(json(401, { message: 'Wrong app key. Copy it again…' }))).rejects.toThrow(/APP_KEY in Cloudflare/);
    await expect(call(json(401, { message: '401: Unauthorized', code: 0 }))).rejects.toThrow(/BOT_TOKEN/);
    await expect(call(json(403, { message: 'Missing Permissions', code: 50013 }))).rejects.toThrow(/drag the bot's role above/);
    await expect(call(json(403, { message: 'Not allowed.' }))).rejects.toThrow(/Update the Worker code/);
    await expect(call(new Response(null, { status: 204 }))).resolves.toBeUndefined();
    await expect(bot(conn, 'GET', '/x', undefined, (async () => { throw new TypeError('offline'); }) as unknown as typeof fetch)).rejects.toBeInstanceOf(BotError);
    await expect(bot({ botUrl: 'nope', botKey: 'k' }, 'GET', '/x')).rejects.toThrow(/Worker link/);
  });
});

describe('roles', () => {
  it('only roles below the bot, never @everyone or bot roles', () => {
    const roles = [role('everyone-guild', 0), role('a', 1), role('bot', 5, { managed: true }), role('b', 4), role('top', 9)];
    const top = topPosition(roles, ['bot']);
    expect(top).toBe(5);
    expect(roles.filter((r) => manageable(r, top, 'everyone-guild')).map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('makes a long random app key', () => {
    const a = newAppKey();
    expect(a).toMatch(/^[\w-]{32}$/);
    expect(newAppKey()).not.toBe(a);
  });
});

describe('role buttons', () => {
  it('puts up to 25 buttons in rows of 5, with emojis', () => {
    const roles = Array.from({ length: 7 }, (_, i) => ({ id: String(100 + i), name: `Role ${i}`, emoji: i === 0 ? '🔥' : i === 1 ? '<a:fire:123456789012345678>' : '' }));
    const m = rolePickerMessage('Pick roles', 'Tap one', roles, 3, 0x8b5cf6) as { embeds: { title: string }[]; components: { components: Record<string, unknown>[] }[] };
    expect(m.embeds[0].title).toBe('Pick roles');
    expect(m.components.map((r) => r.components.length)).toEqual([5, 2]);
    expect(m.components[0].components[0]).toEqual({ type: 2, style: 3, label: 'Role 0', custom_id: 'rb_role:100', emoji: { name: '🔥' } });
    expect(m.components[0].components[1].emoji).toEqual({ id: '123456789012345678', name: 'fire', animated: true });
    expect(m.components[0].components[2].emoji).toBeUndefined();
  });
});

describe('server events', () => {
  it('external event in your game, 2 hours by default', () => {
    const start = new Date('2026-12-24T18:00:00Z');
    const b = eventBody({ name: 'Double XP', description: '', start, location: '' });
    expect(b).toEqual({ name: 'Double XP', privacy_level: 2, entity_type: 3, scheduled_start_time: '2026-12-24T18:00:00.000Z', scheduled_end_time: '2026-12-24T20:00:00.000Z', entity_metadata: { location: 'Riftborn on Roblox' } });
    const withEnd = eventBody({ name: 'x', description: 'Hunt!', start, end: new Date('2026-12-25T18:00:00Z'), location: 'https://www.roblox.com/games/1', image: 'data:image/jpeg;base64,AAA' });
    expect(withEnd.scheduled_end_time).toBe('2026-12-25T18:00:00.000Z');
    expect(withEnd.description).toBe('Hunt!');
    expect(withEnd.image).toBe('data:image/jpeg;base64,AAA');
  });
});

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// The Cloudflare Worker (public/worker.js), run in Node against a fake Discord.
let worker: { fetch: (r: Request, env: Record<string, string>) => Promise<Response> };
let keys: CryptoKeyPair;
let env: Record<string, string>;
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

beforeAll(async () => {
  worker = (await import('../public/worker.js' as string)).default;
  keys = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  env = { BOT_TOKEN: 'bot-token-123', APP_KEY: 'k'.repeat(32), PUBLIC_KEY: hex(await crypto.subtle.exportKey('raw', keys.publicKey)) };
});
afterEach(() => vi.unstubAllGlobals());

const W = 'https://rb.example.workers.dev';
const app = (path: string, init: RequestInit = {}, key = env.APP_KEY) => new Request(W + path, { ...init, headers: { 'x-app-key': key, 'content-type': 'application/json', ...(init.headers ?? {}) } });

function fakeDiscord(reply: (url: string, init: RequestInit) => Response = () => new Response('{"ok":1}', { status: 200 })) {
  const f = vi.fn(async (u: RequestInfo | URL, i?: RequestInit) => reply(String(u), i ?? {}));
  vi.stubGlobal('fetch', f);
  return f;
}

async function signed(body: unknown) {
  const text = JSON.stringify(body);
  const ts = '1700000000';
  const sig = hex(await crypto.subtle.sign('Ed25519', keys.privateKey, new TextEncoder().encode(ts + text)));
  return new Request(`${W}/interactions`, { method: 'POST', body: text, headers: { 'x-signature-ed25519': sig, 'x-signature-timestamp': ts } });
}

describe('worker: the app proxy', () => {
  it('passes allowed calls to Discord with the bot token', async () => {
    const f = fakeDiscord(() => new Response('[{"id":"1","name":"Hunters"}]', { status: 200, headers: { 'content-type': 'application/json' } }));
    const r = await worker.fetch(app('/api/guilds/111111111111111111/roles'), env);
    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    expect(await r.json()).toEqual([{ id: '1', name: 'Hunters' }]);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://discord.com/api/v10/guilds/111111111111111111/roles');
    expect((init!.headers as Record<string, string>).authorization).toBe('Bot bot-token-123');
  });

  it('keeps query strings and bodies', async () => {
    const f = fakeDiscord();
    await worker.fetch(app('/api/guilds/111111111111111111/members/search?query=xen&limit=10'), env);
    expect(f.mock.calls[0][0]).toBe('https://discord.com/api/v10/guilds/111111111111111111/members/search?query=xen&limit=10');
    await worker.fetch(app('/api/guilds/111111111111111111/roles', { method: 'POST', body: '{"name":"Beta"}' }), env);
    expect(f.mock.calls[1][1]!.body).toBe('{"name":"Beta"}');
  });

  it('refuses a wrong key, unknown routes and missing setup', async () => {
    const f = fakeDiscord();
    expect((await worker.fetch(app('/api/users/@me', {}, 'nope'), env)).status).toBe(401);
    expect((await worker.fetch(app('/api/guilds/1/bans/2', { method: 'PUT' }), env)).status).toBe(403);
    expect((await worker.fetch(app('/api/guilds/111/members/222', { method: 'DELETE' }), env)).status).toBe(403); // no kicking
    expect((await worker.fetch(app('/api/users/@me'), { ...env, BOT_TOKEN: '' })).status).toBe(500);
    expect(f).not.toHaveBeenCalled();
  });

  it('answers the browser preflight', async () => {
    const r = await worker.fetch(new Request(`${W}/api/users/@me`, { method: 'OPTIONS' }), env);
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-headers')).toContain('x-app-key');
  });
});

describe('worker: role buttons', () => {
  const click = (roles: string[]) => ({ type: 3, guild_id: '111111111111111111', data: { custom_id: 'rb_role:333333333333333333' }, member: { user: { id: '222222222222222222' }, roles } });

  it('answers Discord\'s check and refuses bad signatures', async () => {
    fakeDiscord();
    const ok = await worker.fetch(await signed({ type: 1 }), env);
    expect(await ok.json()).toEqual({ type: 1 });
    const req = await signed({ type: 1 });
    const bad = new Request(req, { headers: { 'x-signature-ed25519': '00'.repeat(64), 'x-signature-timestamp': '1700000000' } });
    expect((await worker.fetch(bad, env)).status).toBe(401);
  });

  it('gives the role, or takes it away when they already have it', async () => {
    const f = fakeDiscord(() => new Response(null, { status: 204 }));
    const give = await (await worker.fetch(await signed(click([])), env)).json();
    expect(f.mock.calls[0][1]!.method).toBe('PUT');
    expect(f.mock.calls[0][0]).toBe('https://discord.com/api/v10/guilds/111111111111111111/members/222222222222222222/roles/333333333333333333');
    expect(give.data.content).toContain('You got');
    expect(give.data.flags).toBe(64);
    const take = await (await worker.fetch(await signed(click(['333333333333333333'])), env)).json();
    expect(f.mock.calls[1][1]!.method).toBe('DELETE');
    expect(take.data.content).toContain('Removed');
  });

  it('explains when the bot\'s role is too low', async () => {
    fakeDiscord(() => new Response('{"message":"Missing Permissions"}', { status: 403 }));
    const r = await (await worker.fetch(await signed(click([])), env)).json();
    expect(r.data.content).toContain('move my role above it');
  });
});

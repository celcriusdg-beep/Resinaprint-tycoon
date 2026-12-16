import { describe, expect, it } from 'vitest';
import { emojiCode, emojiUrl, parseAll, parseEmoji, stripCustom } from '../src/emoji';
import { checkMessage } from '../src/discord';
import { md } from '../src/Preview';
import { DEFAULT_SETTINGS, buildPost, icon, importCode, exportCode, newDraft, plainTitle, threatBar, threatLevel, slotFor, autoFill, pickedElements, ICONS, type Draft, type Settings } from '../src/posts';

const XEN = '<:xenako:112233445566778899>';
const SKULL = '<a:skull:223344556677889900>';
const settings: Settings = {
  ...DEFAULT_SETTINGS,
  channels: [{ id: 'a', name: 'sneak-peak', url: 'https://discord.com/api/webhooks/123456789012345678/AbCdEfGhIjKlMnOpQrStUvWxYz012345', forum: true }],
  emojis: [{ name: 'xenako', id: '112233445566778899', animated: false }, { name: 'skull', id: '223344556677889900', animated: true }],
  icons: { monster: XEN, threat: SKULL, added: XEN },
};

describe('reading server emojis', () => {
  it('understands codes, links, name:id and bare IDs', () => {
    expect(parseEmoji(XEN)).toEqual({ name: 'xenako', id: '112233445566778899', animated: false });
    expect(parseEmoji(SKULL)).toEqual({ name: 'skull', id: '223344556677889900', animated: true });
    expect(parseEmoji('https://cdn.discordapp.com/emojis/112233445566778899.webp?size=96&quality=lossless', 'Xenako!')).toEqual({ name: 'Xenako', id: '112233445566778899', animated: false });
    expect(parseEmoji('https://cdn.discordapp.com/emojis/112233445566778899.webp?size=96&animated=true')?.animated).toBe(true);
    expect(parseEmoji('https://cdn.discordapp.com/emojis/112233445566778899.gif')?.animated).toBe(true);
    expect(parseEmoji(':xenako:112233445566778899')?.name).toBe('xenako');
    expect(parseEmoji('112233445566778899', 'rift star')?.name).toBe('rift_star');
    expect(parseEmoji('🐉')).toBeNull();
    expect(parseEmoji('hello')).toBeNull();
    expect(emojiCode({ name: 'skull', id: '1', animated: true })).toBe('<a:skull:1>');
    expect(emojiUrl('9', true)).toContain('/emojis/9.gif');
    expect(stripCustom(`${XEN} New monster`)).toBe('New monster');
  });
});

describe('posting with server emojis', () => {
  const monster = (): Draft => ({ ...newDraft('monster', settings), channelId: 'a', values: { name: 'XENAKO', epithet: 'The awakened star', threat: '1', habitat: 'Rift edge' } });

  it('swaps the app emoji for yours and moves it where Discord shows it', () => {
    const { payload, files } = buildPost(monster(), settings, []);
    const e = payload.embeds![0];
    // Title with a server emoji: shown as a big heading above the card instead.
    expect(e.title).toBeUndefined();
    expect(payload.content).toBe(`## ${XEN} New monster: XENAKO — The awakened star`);
    // Field heading with a server emoji: the emoji moves into the value.
    expect(e.fields![0]).toEqual({ name: 'Threat', value: `${SKULL} ★☆☆☆☆☆☆☆☆☆ 1/10` });
    // Normal emojis stay in headings.
    // Habitat and Weakness have no emoji.
    expect(e.fields![1].name).toBe('Habitat');
    expect(checkMessage(payload, files)).toEqual([]);
    // Forum thread names can't show custom emojis.
    expect(payload.thread_name).toBe('New monster: XENAKO — The awakened star');
    expect(plainTitle(monster(), settings)).toBe('New monster: XENAKO — The awakened star');
  });

  it('keeps the ping first, then the heading', () => {
    const p = buildPost({ ...monster(), ping: 'here' }, settings, []).payload;
    expect(p.content).toBe(`@here\n## ${XEN} New monster: XENAKO — The awakened star`);
  });

  it('works in descriptions (patch sections) and plain text', () => {
    const d: Draft = { ...newDraft('patch', settings), channelId: 'a', values: { version: '1.2', added: 'Xenako' } };
    expect(buildPost(d, settings, []).payload.embeds![0].description).toBe(`**${XEN} New**\n• Xenako`);
    const plain = buildPost({ ...monster(), style: 'plain' }, settings, []).payload;
    expect(plain.content).toContain(`**${XEN} New monster: XENAKO — The awakened star**`);
    expect(plain.content).toContain(`**${SKULL} Threat:**`);
  });

  it('defaults stay when nothing is swapped', () => {
    expect(icon(DEFAULT_SETTINGS, 'monster')).toBe('🐉');
    const p = buildPost({ ...monster() }, { ...settings, icons: {} }, []).payload;
    expect(p.embeds![0].title).toBe('🐉 New monster: XENAKO — The awakened star');
    expect(p.content).toBeUndefined();
  });

  it('a server emoji at the start of a poll answer becomes its icon', () => {
    const d: Draft = { ...newDraft('poll', settings), channelId: 'a', values: { question: 'Next?', answers: `${XEN} Xenako\n🐍 Wyvern` } };
    expect(buildPost(d, settings, []).payload.poll!.answers).toEqual([
      { poll_media: { text: 'Xenako', emoji: { id: '112233445566778899' } } },
      { poll_media: { text: '🐍 Wyvern' } },
    ]);
  });

  it('preview draws server emojis as pictures', () => {
    const h = md(`## ${XEN} Hi ${SKULL}`);
    expect(h).toContain('src="https://cdn.discordapp.com/emojis/112233445566778899.webp');
    expect(h).toContain('223344556677889900.gif');
    expect(h).toContain('class="h2"');
  });

  it('the setup code carries your emojis', () => {
    const back = importCode(exportCode(settings))!;
    expect(back.emojis).toHaveLength(2);
    expect(back.icons.monster).toBe(XEN);
  });
});

describe('threat stars', () => {
  const STAR = '<:rb_star:300000000000000001>';
  const FLAME = '<a:rb_flame:300000000000000002>';
  const EMPTY = '<:rb_star_empty:300000000000000003>';
  const icons = { star: STAR, starhard: FLAME, starempty: EMPTY };

  it('0 to 10, default 5', () => {
    expect(threatLevel('')).toBe(5);
    expect(threatLevel('0')).toBe(0);
    expect(threatLevel('12')).toBe(10);
    expect(threatBar(0)).toBe('☆☆☆☆☆☆☆☆☆☆ 0/10');
    expect(threatBar(3, true)).toBe('🔥🔥🔥☆☆☆☆☆☆☆ 3/10');
  });

  it('uses your own star emojis, purple flames for harder monsters', () => {
    expect(threatBar(2, false, { icons })).toBe(`${STAR}${STAR}${EMPTY.repeat(8)} 2/10`);
    expect(threatBar(10, true, { icons })).toBe(`${FLAME.repeat(10)} 10/10`);
    const s: Settings = { ...settings, icons: { ...settings.icons, ...icons } };
    const d: Draft = { ...newDraft('monster', s), channelId: 'a', values: { name: 'Xenako', threat: '9', hard: '1' } };
    const f = buildPost(d, s, []).payload.embeds![0].fields![0];
    expect(f.name).toBe('Threat — Hard');
    expect(f.value).toBe(`${SKULL} ${FLAME.repeat(9)}${EMPTY} 9/10`);
    expect(f.value.length).toBeLessThan(1024);
  });
});

describe('adding a whole set at once', () => {
  it('reads every code in a pasted Discord message and knows each spot', () => {
    const msg = '<:rb_star:300000000000000001> <a:rb_star_hard:300000000000000002>\n<:rb_monster:300000000000000004> <:rb_fire:300000000000000005> <:rb_star:300000000000000001>';
    const all = parseAll(msg);
    expect(all.map((e) => e.name)).toEqual(['rb_star', 'rb_star_hard', 'rb_monster', 'rb_fire']);
    expect(all[1].animated).toBe(true);
    expect(slotFor('rb_star')).toBe('star');
    expect(slotFor('RB_Star_Hard')).toBe('starhard');
    expect(slotFor('rb_monster')).toBe('monster');
    expect(slotFor('rb_fire')).toBe('fire');
    expect(slotFor('rb_logo')).toBeUndefined();
    // Every spot has a unique suggested name.
    expect(new Set(ICONS.map((i) => i.pack)).size).toBe(ICONS.length);
  });
});

describe('filling the star spots', () => {
  it('understands slightly different names', () => {
    expect(slotFor('rb_empty_star')).toBe('starempty');
    expect(slotFor('rbStarEmpty')).toBe('starempty');
    expect(slotFor('purple_flame_star')).toBe('starhard');
    expect(slotFor('rb_star_flame')).toBe('starhard');
    expect(slotFor('yellow_star')).toBe('star');
    expect(slotFor('Riftborn_Star')).toBe('star');
    expect(slotFor('emoji')).toBeUndefined();
  });

  it('fills empty spots from emojis already added, without overwriting your picks', () => {
    const s: Settings = { ...DEFAULT_SETTINGS, emojis: [
      { name: 'rb_star', id: '400000000000000001', animated: false },
      { name: 'rb_star_hard', id: '400000000000000002', animated: true },
      { name: 'rb_star_empty', id: '400000000000000003', animated: false },
      { name: 'emoji', id: '400000000000000009', animated: false },
    ], icons: { starempty: '<:mine:400000000000000004>' } };
    const r = autoFill(s);
    expect(r.filled).toBe(2);
    expect(r.settings.icons.star).toBe('<:rb_star:400000000000000001>');
    expect(r.settings.icons.starhard).toBe('<a:rb_star_hard:400000000000000002>');
    expect(r.settings.icons.starempty).toBe('<:mine:400000000000000004>');
    expect(autoFill(s, true).settings.icons.starempty).toBe('<:rb_star_empty:400000000000000003>');
    expect(threatBar(2, false, r.settings)).toBe('<:rb_star:400000000000000001><:rb_star:400000000000000001>' + '<:mine:400000000000000004>'.repeat(8) + ' 2/10');
  });
});

describe('weakness picker', () => {
  const base = (values: Record<string, string>): Draft => ({ ...newDraft('monster', DEFAULT_SETTINGS), channelId: 'a', values: { name: 'Xenako', ...values } });
  const weakField = (d: Draft, s: Settings = { ...DEFAULT_SETTINGS, channels: settings.channels }) => buildPost(d, s, []).payload.embeds![0].fields!.find((f) => f.name.includes('Weakness'));

  it('lists the picked elements in the order you tapped them', () => {
    expect(pickedElements('ice,fire,ice,nope')).toEqual(['ice', 'fire']);
    expect(weakField(base({ elements: 'ice,fire' }))!.value).toBe('❄️ Ice  🔥 Fire');
    expect(weakField(base({ elements: 'dragon', weakness: 'Head, tail' }))!.value).toBe('🐲 Dragon\nHead, tail');
    expect(weakField(base({}))).toBeUndefined();
  });

  it('uses your own element emojis', () => {
    const s: Settings = { ...DEFAULT_SETTINGS, channels: settings.channels, icons: { fire: '<:rb_fire:500000000000000001>', weakness: '<:rb_weakness:500000000000000002>' } };
    const f = weakField(base({ elements: 'fire,thunder' }), s)!;
    expect(f.name).toBe('Weakness');
    expect(f.value).toBe('<:rb_fire:500000000000000001> Fire  ⚡ Thunder');
    expect(slotFor('rb_fire')).toBe('fire');
    expect(slotFor('rb_lightning')).toBe('thunder');
  });
});

import { describe, expect, it } from 'vitest';
import { emojiCode, emojiUrl, parseEmoji, stripCustom } from '../src/emoji';
import { checkMessage } from '../src/discord';
import { md } from '../src/Preview';
import { DEFAULT_SETTINGS, buildPost, icon, importCode, exportCode, newDraft, plainTitle, type Draft, type Settings } from '../src/posts';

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
    expect(e.fields![1].name).toBe('🗺️ Habitat');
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

import { describe, expect, it } from 'vitest';
import { FONTS, fontSelection, prefixLines, toFont, toPlain, wrap } from '../src/fancy';
import { SILENT, checkMessage } from '../src/discord';
import { md } from '../src/Preview';
import { DEFAULT_SETTINGS, buildPost, fixDraft, newDraft, type Draft, type Settings } from '../src/posts';

const settings: Settings = {
  ...DEFAULT_SETTINGS,
  gameLink: 'https://www.roblox.com/games/1/Riftborn',
  channels: [{ id: 'a', name: 'updates', url: 'https://discord.com/api/webhooks/123456789012345678/AbCdEfGhIjKlMnOpQrStUvWxYz012345', forum: false }],
};
const photo = (n: number) => ({ name: `p${n}.jpg`, blob: new Blob([new Uint8Array(10)], { type: 'image/jpeg' }) });

describe('special letters', () => {
  it('converts to each font and back', () => {
    expect(toFont('Riftborn 2', 'bold')).toBe('𝐑𝐢𝐟𝐭𝐛𝐨𝐫𝐧 𝟐');
    expect(toFont('Hello', 'script')).toBe('ℋℯ𝓁𝓁ℴ');
    expect(toFont('Riftborn', 'gothic')).toBe('ℜ𝔦𝔣𝔱𝔟𝔬𝔯𝔫');
    expect(toFont('CHAOS', 'outline')).toBe('ℂℍ𝔸𝕆𝕊');
    expect(toFont('Hunt', 'smallcaps')).toBe('ʜᴜɴᴛ');
    expect(toFont('hi 5', 'wide')).toBe('ｈｉ　５');
    expect(toFont('ab1', 'circled')).toBe('ⓐⓑ①');
    for (const f of FONTS) {
      const fancy = toFont('Riftborn Rises 2026', f.id);
      expect(fancy, f.id).not.toBe('Riftborn Rises 2026');
      // Back to plain letters (fonts without digits or case keep those as they were).
      expect(toPlain(fancy).toLowerCase(), f.id).toBe('riftborn rises 2026');
    }
    // Switching fonts goes through plain letters first.
    expect(toFont(toFont('Rift', 'bold'), 'mono')).toBe(toFont('Rift', 'mono'));
    // Emoji and punctuation are left alone.
    expect(toFont('🐉 Go!', 'bold')).toBe('🐉 𝐆𝐨!');
  });

  it('applies to the selection or the whole box', () => {
    expect(fontSelection('New monster', 4, 11, 'bold').value).toBe('New 𝐦𝐨𝐧𝐬𝐭𝐞𝐫');
    expect(fontSelection('New', 2, 2, 'smallcaps').value).toBe('ɴᴇᴡ');
  });
});

describe('formatting bar', () => {
  it('wraps and unwraps', () => {
    const e = wrap('a big hunt', 2, 5, '**');
    expect(e.value).toBe('a **big** hunt');
    expect(e.value.slice(e.start, e.end)).toBe('big');
    expect(wrap(e.value, e.start, e.end, '**').value).toBe('a big hunt');
    expect(wrap('x', 1, 1, '||', '||', 'secret').value).toBe('x||secret||');
  });

  it('prefixes lines for headers, quotes and lists, switching between them', () => {
    expect(prefixLines('one\ntwo', 0, 7, '- ').value).toBe('- one\n- two');
    expect(prefixLines('- one\n- two', 0, 11, '- ').value).toBe('one\ntwo');
    expect(prefixLines('# Title', 0, 7, '## ').value).toBe('## Title');
    expect(prefixLines('a\nsmall\nb', 3, 3, '-# ').value).toBe('a\n-# small\nb');
  });

  it('previews Discord formatting', () => {
    const h = md('# Big\n-# tiny\n> quoted\n- item\n||secret|| ~~old~~ ***both*** `code`\n```\nblock\n```');
    expect(h).toContain('<span class="h1">Big</span>');
    expect(h).toContain('<span class="sub">tiny</span>');
    expect(h).toContain('<span class="quote">quoted</span>');
    expect(h).toContain('• item');
    expect(h).toContain('class="spoil"');
    expect(h).toContain('<s>old</s>');
    expect(h).toContain('<b><i>both</i></b>');
    expect(h).toContain('<pre>block</pre>');
    expect(md('<script>alert(1)</script>')).not.toContain('<script>');
  });
});

describe('post options', () => {
  const base = (): Draft => ({ ...newDraft('update', settings), channelId: 'a', values: { title: 'Frost Rift' } });

  it('colour, footer and silent', () => {
    const d = { ...base(), color: 0xf97316, footer: 'Riftborn · 𝐒𝐞𝐚𝐬𝐨𝐧 𝟏', silent: true };
    const p = buildPost(d, settings, []).payload;
    expect(p.embeds![0].color).toBe(0xf97316);
    expect(p.embeds![0].footer!.text).toBe('Riftborn · 𝐒𝐞𝐚𝐬𝐨𝐧 𝟏');
    expect(p.flags).toBe(SILENT);
    expect(buildPost(base(), settings, []).payload.flags).toBeUndefined();
  });

  it('spoiler photos and a corner picture', () => {
    const d = { ...base(), spoiler: true, corner: 1 };
    const { payload, files } = buildPost(d, settings, [photo(1), photo(2), photo(3)]);
    expect(files.map((f) => f.name)).toEqual(['SPOILER_photo1.jpg', 'SPOILER_photo2.jpg', 'SPOILER_photo3.jpg']);
    expect(payload.embeds![0].thumbnail!.url).toBe('attachment://SPOILER_photo2.jpg');
    expect(payload.embeds![0].image!.url).toBe('attachment://SPOILER_photo1.jpg');
    expect(payload.embeds![1].image!.url).toBe('attachment://SPOILER_photo3.jpg');
    expect(payload.embeds).toHaveLength(2);
  });

  it('polls', () => {
    const d: Draft = { ...newDraft('poll', settings), channelId: 'a', ping: 'here', values: { question: 'Which monster next?', answers: '🐍 Venom wyvern\n- 🦅 Storm griffin\n\n🐢 Lava tortoise', duration: '72', multi: '1', body: 'You decide!' } };
    const { payload, files } = buildPost(d, settings, [photo(1)]);
    expect(payload.poll).toEqual({ question: { text: 'Which monster next?' }, answers: [{ poll_media: { text: '🐍 Venom wyvern' } }, { poll_media: { text: '🦅 Storm griffin' } }, { poll_media: { text: '🐢 Lava tortoise' } }], duration: 72, allow_multiselect: true });
    expect(payload.embeds).toBeUndefined();
    expect(files).toEqual([]);
    expect(payload.content).toBe('@here\nYou decide!');
    expect(checkMessage(payload, files)).toEqual([]);
    const one = buildPost({ ...d, values: { question: 'Q', answers: 'only one' } }, settings, []).payload;
    expect(one.poll!.duration).toBe(24);
    expect(checkMessage(one, []).some((x) => x.includes('at least 2'))).toBe(true);
  });

  it('old saved drafts get the new options', () => {
    const old = { type: 'patch', channelId: 'a', values: { version: '1' }, ping: 'none', style: 'embed', play: true } as unknown as Draft;
    const d = fixDraft(old, settings);
    expect(d.corner).toBe(-1);
    expect(d.silent).toBe(false);
    expect(d.values.version).toBe('1');
    expect(fixDraft({ type: 'nope' } as unknown as Draft, settings).type).toBe('update');
  });
});

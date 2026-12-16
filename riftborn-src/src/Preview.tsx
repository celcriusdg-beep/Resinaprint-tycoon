import type { Embed, MessagePayload } from './discord';

// A close-enough picture of how the post will look in Discord.

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function stamp(unix: number, style: string): string {
  const d = new Date(unix * 1000);
  if (style === 'R') {
    const s = Math.round((d.getTime() - Date.now()) / 1000);
    const a = Math.abs(s);
    const [n, u] = a < 3600 ? [Math.round(a / 60), 'minute'] : a < 86400 ? [Math.round(a / 3600), 'hour'] : [Math.round(a / 86400), 'day'];
    const t = `${n} ${u}${n === 1 ? '' : 's'}`;
    return s >= 0 ? `in ${t}` : `${t} ago`;
  }
  if (style === 'f') return d.toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' });
  return d.toLocaleString(undefined, { weekday: 'long', dateStyle: 'long', timeStyle: 'short' } as Intl.DateTimeFormatOptions);
}

/** Inline Discord markdown (bold, links, spoilers…) on already-escaped text. */
function inline(h: string, roleName: string): string {
  h = h.replace(/&lt;t:(\d+):([FfRtTdD])&gt;/g, (_, u, s) => `<span class="ts">${esc(stamp(parseInt(u, 10), s))}</span>`);
  h = h.replace(/&lt;@&amp;\d+&gt;/g, `<span class="mention">@${esc(roleName)}</span>`);
  h = h.replace(/&lt;(a?):(\w+):(\d+)&gt;/g, (_, an, name, id) => `<img class="cemoji" alt=":${name}:" title=":${name}:" onerror="this.replaceWith(this.alt)" src="https://cdn.discordapp.com/emojis/${id}.${an ? 'gif' : 'webp'}?size=48&amp;quality=lossless">`);
  h = h.replace(/@(everyone|here)/g, '<span class="mention">@$1</span>');
  h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  h = h.replace(/`([^`]+)`/g, '<code>$1</code>');
  h = h.replace(/\|\|(.+?)\|\|/g, '<span class="spoil" onclick="this.classList.add(\'open\')">$1</span>');
  h = h.replace(/\*\*\*(.+?)\*\*\*/g, '<b><i>$1</i></b>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/__(.+?)__/g, '<u>$1</u>');
  h = h.replace(/~~(.+?)~~/g, '<s>$1</s>').replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<i>$2</i>');
  return h;
}

/** Discord-flavoured markdown → safe HTML for the preview: headers, -# subtext, quotes, lists, code blocks, inline styles. */
export function md(text: string, roleName = 'role'): string {
  const parts = esc(text).split(/```(?:\w*\n)?([\s\S]*?)```/g);
  return parts.map((chunk, i) => {
    if (i % 2) return `<pre>${chunk.replace(/\n$/, '')}</pre>`;
    return chunk.split('\n').map((line) => {
      let m: RegExpMatchArray | null;
      if ((m = line.match(/^(#{1,3}) (.+)$/))) return `<span class="h${m[1].length}">${inline(m[2], roleName)}</span>`;
      if ((m = line.match(/^-# (.+)$/))) return `<span class="sub">${inline(m[1], roleName)}</span>`;
      if ((m = line.match(/^&gt; ?(.*)$/))) return `<span class="quote">${inline(m[1], roleName)}</span>`;
      if ((m = line.match(/^[-*] (.+)$/))) return `<span class="li">• ${inline(m[1], roleName)}</span>`;
      return `${inline(line, roleName)}<br>`;
    }).join('').replace(/<br>$/, '');
  }).join('');
}


function hex(n?: number): string {
  return `#${(n ?? 0x5865f2).toString(16).padStart(6, '0')}`;
}

export function DiscordPreview({ payload, photos, roleName }: { payload: MessagePayload; photos: { name: string; url: string }[]; roleName?: string }) {
  const name = payload.username || 'Webhook';
  const embeds = payload.embeds ?? [];
  const urlOf = (ref?: string) => photos.find((p) => ref === `attachment://${p.name}`)?.url;
  const used = new Set(embeds.flatMap((e) => [e.image?.url, e.thumbnail?.url]).filter(Boolean));
  const loose = photos.filter((p) => !used.has(`attachment://${p.name}`));
  const gallery = embeds.slice(1).filter((e) => e.image && !e.title && !e.description);
  const main: Embed | undefined = embeds[0];
  const now = new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const spoiler = photos.some((p) => p.name.startsWith('SPOILER_'));
  const poll = payload.poll;
  return (
    <div className={`dc${spoiler ? ' spoilers' : ''}`}>
      {payload.thread_name && <div className="dc-thread">🧵 New forum post: <b>{payload.thread_name}</b></div>}
      {payload.flags === 4096 && <div className="dc-thread">🔕 Silent: no notification sound or push</div>}
      <div className="dc-msg">
        <div className="dc-avatar">{payload.avatar_url ? <img src={payload.avatar_url} alt="" /> : <span>{name.slice(0, 1).toUpperCase()}</span>}</div>
        <div className="dc-main">
          <div className="dc-name"><b>{name}</b><span className="dc-app">APP</span><span className="dc-time">Today at {now}</span></div>
          {payload.content && <div className="dc-content" dangerouslySetInnerHTML={{ __html: md(payload.content, roleName) }} />}
          {loose.length > 0 && (
            <div className={`dc-attach n${Math.min(loose.length, 4)}`}>
              {loose.map((p) => <img key={p.name} src={p.url} alt="" />)}
            </div>
          )}
          {poll && (
            <div className="dc-poll">
              <b>{poll.question.text}</b>
              <span className="dc-time">{poll.allow_multiselect ? 'Select one or more answers' : 'Select one answer'}</span>
              {poll.answers.map((a, i) => <div key={i} className="dc-answer"><span>{a.poll_media.text}</span><i /></div>)}
              <span className="dc-time">0 votes · {poll.duration >= 24 ? `${Math.round(poll.duration / 24)}d` : `${poll.duration}h`} left</span>
            </div>
          )}
          {main && (
            <div className={`dc-embed${main.thumbnail ? ' has-thumb' : ''}`} style={{ borderLeftColor: hex(main.color) }}>
              {main.thumbnail && <img className="dc-thumb" src={urlOf(main.thumbnail.url)} alt="" />}
              {main.title && <div className="dc-title">{main.url ? <a href={main.url} target="_blank" rel="noreferrer">{main.title}</a> : main.title}</div>}
              {main.description && <div className="dc-desc" dangerouslySetInnerHTML={{ __html: md(main.description, roleName) }} />}
              {main.fields && main.fields.length > 0 && (
                <div className="dc-fields">
                  {main.fields.map((f, i) => (
                    <div key={i} className={`dc-field${f.inline ? ' inline' : ''}`}>
                      <b>{f.name}</b>
                      <div dangerouslySetInnerHTML={{ __html: md(f.value, roleName) }} />
                    </div>
                  ))}
                </div>
              )}
              {main.image && (
                gallery.length ? (
                  <div className={`dc-gallery n${gallery.length + 1}`}>
                    {[main, ...gallery].map((e, i) => <img key={i} src={urlOf(e.image?.url)} alt="" />)}
                  </div>
                ) : <img className="dc-image" src={urlOf(main.image.url)} alt="" />
              )}
              {main.footer && <div className="dc-footer">{main.footer.text}{main.timestamp ? ` • Today at ${now}` : ''}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

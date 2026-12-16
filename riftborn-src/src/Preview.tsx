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

/** Discord-flavoured markdown → safe HTML for the preview. */
export function md(text: string, roleName = 'role'): string {
  let h = esc(text);
  h = h.replace(/&lt;t:(\d+):([FfRtTdD])&gt;/g, (_, u, s) => `<span class="ts">${esc(stamp(parseInt(u, 10), s))}</span>`);
  h = h.replace(/&lt;@&amp;\d+&gt;/g, `<span class="mention">@${esc(roleName)}</span>`);
  h = h.replace(/@(everyone|here)/g, '<span class="mention">@$1</span>');
  h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  h = h.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/__(.+?)__/g, '<u>$1</u>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
  return h.replace(/\n/g, '<br>');
}

function hex(n?: number): string {
  return `#${(n ?? 0x5865f2).toString(16).padStart(6, '0')}`;
}

export function DiscordPreview({ payload, photos, roleName }: { payload: MessagePayload; photos: { name: string; url: string }[]; roleName?: string }) {
  const name = payload.username || 'Webhook';
  const embeds = payload.embeds ?? [];
  const urlOf = (ref?: string) => photos.find((p) => ref === `attachment://${p.name}`)?.url;
  const used = new Set(embeds.map((e) => e.image?.url).filter(Boolean));
  const loose = photos.filter((p) => !used.has(`attachment://${p.name}`));
  const gallery = embeds.slice(1).filter((e) => e.image && !e.title && !e.description);
  const main: Embed | undefined = embeds[0];
  const now = new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return (
    <div className="dc">
      {payload.thread_name && <div className="dc-thread">🧵 New forum post: <b>{payload.thread_name}</b></div>}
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
          {main && (
            <div className="dc-embed" style={{ borderLeftColor: hex(main.color) }}>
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

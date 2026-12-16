import { create } from 'zustand';
import { DEFAULT_SETTINGS, autoFill, fixDraft, type Draft, type PostType, type Settings } from './posts';

// Everything lives on this device only: settings (with the webhook links) and history in localStorage,
// the draft's photos in IndexedDB so they survive the app being closed.

const K = { settings: 'riftborn-settings', draft: 'riftborn-draft', history: 'riftborn-history' };

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, v: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full or blocked */ }
}

export interface Sent {
  id: string;
  at: number;
  type: PostType;
  title: string;
  channelId: string;
  channelName: string;
  messageId: string;
  discordChannelId: string;
  guildId?: string;
  /** Forum posts and thread replies: the thread the message lives in. */
  threadId?: string;
  photos: number;
  /** Small picture of the first photo. */
  thumb?: string;
  deleted?: boolean;
  /** The words of the post (no photos), to post it again. */
  draft?: Draft;
}

export interface DraftPhoto { id: string; name: string; blob: Blob; url: string }

export type Tab = 'post' | 'sent' | 'server' | 'setup';

interface State {
  tab: Tab;
  settings: Settings;
  draft: Draft;
  photos: DraftPhoto[];
  history: Sent[];
  toast: { text: string; kind: 'ok' | 'err'; link?: string } | null;
  setTab(t: Tab): void;
  setSettings(fn: (s: Settings) => Settings): void;
  setDraft(fn: (d: Draft) => Draft): void;
  setPhotos(list: DraftPhoto[]): void;
  addSent(s: Sent): void;
  updateSent(id: string, patch: Partial<Sent>): void;
  say(text: string, kind?: 'ok' | 'err', link?: string): void;
}

// Emojis added before spots were filled automatically: fill the empty spots from their names.
const settings0 = autoFill({ ...DEFAULT_SETTINGS, ...read<Partial<Settings>>(K.settings, {}) }).settings;
const draft0 = fixDraft(read<Partial<Draft>>(K.draft, {}), settings0);

export const useStore = create<State>((set, get) => ({
  tab: settings0.channels.length ? 'post' : 'setup',
  settings: settings0,
  draft: draft0,
  photos: [],
  history: read<Sent[]>(K.history, []),
  toast: null,
  setTab: (tab) => set({ tab }),
  setSettings: (fn) => {
    const s = fn(get().settings);
    write(K.settings, s);
    set({ settings: s });
  },
  setDraft: (fn) => {
    const d = fn(get().draft);
    write(K.draft, d);
    set({ draft: d });
  },
  setPhotos: (list) => {
    set({ photos: list });
    void savePhotos(list);
  },
  addSent: (s) => {
    const h = [s, ...get().history].slice(0, 200);
    write(K.history, h);
    set({ history: h });
  },
  updateSent: (id, patch) => {
    const h = get().history.map((x) => (x.id === id ? { ...x, ...patch } : x));
    write(K.history, h);
    set({ history: h });
  },
  say: (text, kind = 'ok', link) => {
    set({ toast: { text, kind, link } });
    const t = get().toast;
    setTimeout(() => { if (get().toast === t) set({ toast: null }); }, kind === 'err' ? 7000 : 5000);
  },
}));

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

// ── Draft photos in IndexedDB ──

function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('riftborn', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('draft');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function savePhotos(list: DraftPhoto[]): Promise<void> {
  try {
    const d = await db();
    const tx = d.transaction('draft', 'readwrite');
    tx.objectStore('draft').put(list.map(({ id, name, blob }) => ({ id, name, blob })), 'photos');
  } catch { /* private mode etc. */ }
}

/** Bring back the draft's photos after the app was closed. */
export async function loadPhotos(): Promise<void> {
  try {
    const d = await db();
    const req = d.transaction('draft').objectStore('draft').get('photos');
    const list = await new Promise<{ id: string; name: string; blob: Blob }[] | undefined>((res) => { req.onsuccess = () => res(req.result); req.onerror = () => res(undefined); });
    if (list?.length && !useStore.getState().photos.length) {
      useStore.setState({ photos: list.map((p) => ({ ...p, url: URL.createObjectURL(p.blob) })) });
    }
  } catch { /* ignore */ }
}

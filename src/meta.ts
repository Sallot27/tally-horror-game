/** What the building remembers about you, across sessions. Local only (localStorage). */
export interface Meta {
  sessions: number; runs: number; lookBacks: number; resets: number; floorsWalked: number;
  seconds: number; endings: string[]; phoneAnswers: number; crashShown: boolean; firstSeen: number;
}
export interface Save {
  v: 2; seed: number; code: number[]; act: 'prologue' | 'loop'; count: number; solved: string[];
  pages: number[]; phone: number; battery: number; hasUV: boolean; prologuePages: number[];
}
const MK = 'tally.meta.v2', SK = 'tally.save.v2';
const read = <T,>(k: string): T | null => { try { const s = localStorage.getItem(k); return s ? (JSON.parse(s) as T) : null; } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable: the building forgets */ } };

export const meta: Meta = Object.assign(
  { sessions: 0, runs: 0, lookBacks: 0, resets: 0, floorsWalked: 0, seconds: 0, endings: [], phoneAnswers: 0, crashShown: false, firstSeen: Date.now() },
  read<Meta>(MK) || {},
);
meta.sessions++;
export const saveMeta = () => write(MK, meta);
saveMeta();

export const loadSave = () => { const s = read<Save>(SK); return s && s.v === 2 ? s : null; };
export const writeSave = (s: Save) => write(SK, s);
export const clearSave = () => { try { localStorage.removeItem(SK); } catch {} };

export const ENDINGS: { id: string; name: string; hint: string }[] = [
  { id: 'day1', name: 'Day 1', hint: 'Walk out alone.' },
  { id: 'two', name: 'Two', hint: 'Find all seven pages. Do not leave her counting.' },
  { id: 'stay', name: 'Count With Me', hint: 'Some calls should not be answered. Three times.' },
  { id: 'unseen', name: 'Unseen', hint: 'Stop. Darkness. Wait. Let the count forget you.' },
];

export function hostName(): string {
  const n = (window as any).tallyHost?.username as string | undefined;
  if (n && /^[\w .\-]{1,24}$/.test(n)) return n;
  return 'E';
}
export function fmtTime(sec: number) { const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60); return h ? `${h}h ${m}m` : `${m}m`; }

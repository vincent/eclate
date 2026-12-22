import { emptyProgress, type Box, type Progress } from './srs';

export interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export const storageKey = (machineId: string) => `eclate:v1:progress:${machineId}`;
/** Key used before the project was renamed; read once, then moved to `storageKey`. */
const legacyKey = (machineId: string) => `partlab:v1:progress:${machineId}`;

function readSaved(machineId: string, backend: StorageLike): string | null {
  const raw = backend.getItem(storageKey(machineId));
  if (raw !== null) return raw;
  const old = backend.getItem(legacyKey(machineId));
  if (old !== null) {
    try { backend.setItem(storageKey(machineId), old); backend.removeItem(legacyKey(machineId)); } catch { /* quota: keep the old key, retry next load */ }
  }
  return old;
}

const memory = new Map<string, string>();
const memoryBackend: StorageLike = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => void memory.set(k, v),
  removeItem: (k) => void memory.delete(k),
};

/** localStorage if usable, else an in-memory fallback (private mode, disabled, quota). */
export function defaultBackend(): StorageLike {
  try {
    const ls = (globalThis as { localStorage?: StorageLike }).localStorage;
    if (!ls) return memoryBackend;
    ls.setItem('eclate:probe', '1'); ls.removeItem('eclate:probe');
    return ls;
  } catch { return memoryBackend; }
}

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Never throws. Corrupt/old data -> empty progress; part ids not in `validIds` are dropped. */
export function loadProgress(machineId: string, validIds: ReadonlySet<string>, backend: StorageLike = defaultBackend()): Progress {
  try {
    const raw = readSaved(machineId, backend);
    if (!raw) return emptyProgress();
    const d = JSON.parse(raw) as Record<string, unknown>;
    switch (d.schema) { // add migrations as cases here
      case 1: break;
      default: return emptyProgress();
    }
    const parts: Progress['parts'] = {};
    for (const [id, v] of Object.entries((d.parts ?? {}) as Record<string, Record<string, unknown>>)) {
      if (!validIds.has(id) || !v || typeof v !== 'object') continue;
      const box = Math.min(3, Math.max(0, Math.trunc(num(v.box)))) as Box;
      parts[id] = { box, seen: num(v.seen), wrong: num(v.wrong), due: num(v.due) };
    }
    const history = Array.isArray(d.history)
      ? (d.history as Record<string, unknown>[]).slice(-20).map((h) => ({ at: num(h.at), score: num(h.score), correct: num(h.correct), total: num(h.total) }))
      : [];
    return { schema: 1, parts, best: num(d.best), history };
  } catch { return emptyProgress(); }
}

export function saveProgress(machineId: string, p: Progress, backend: StorageLike = defaultBackend()): void {
  try { backend.setItem(storageKey(machineId), JSON.stringify(p)); } catch { /* quota / disabled: progress stays in memory only */ }
}

export function resetProgress(machineId: string, backend: StorageLike = defaultBackend()): void {
  try { backend.removeItem(storageKey(machineId)); backend.removeItem(legacyKey(machineId)); } catch { /* ignore */ }
}

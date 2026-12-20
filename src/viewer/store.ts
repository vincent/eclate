export interface State {
  selectedId: string | null;
  hoveredId: string | null;
  explode: number;
  showLines: boolean;
  /** Quiz mode: the info panel must not reveal part details. */
  quiz: boolean;
}
type Listener = (s: State, changed: keyof State) => void;

export class Store {
  state: State = { selectedId: null, hoveredId: null, explode: 0, showLines: false, quiz: false };
  private listeners = new Set<Listener>();
  on(l: Listener): () => void { this.listeners.add(l); return () => this.listeners.delete(l); }
  set<K extends keyof State>(key: K, value: State[K]): void {
    if (this.state[key] === value) return;
    this.state[key] = value;
    for (const l of this.listeners) l(this.state, key);
  }
}

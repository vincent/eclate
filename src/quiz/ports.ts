/** What the quiz needs from the viewer. Satisfied structurally by src/viewer/Viewer. */
export interface PortState { selectedId: string | null; quiz: boolean }
export interface ViewerPort {
  store: {
    state: PortState;
    set<K extends keyof PortState>(key: K, value: PortState[K]): void;
    on(l: (s: PortState, changed: string) => void): () => void;
  };
  focusPart(id: string): void;
  explodeTo(target: number): void;
  /** New hook: briefly flash a part green/red. */
  flashPart(id: string, kind: 'ok' | 'bad'): void;
}

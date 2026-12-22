declare module 'virtual:machines' {
  /** One entry per machines/<id>/ folder, built by scripts/machines-index.ts. */
  export interface MachineEntry { id: string; name: string; lang: string; parts: number }
  export const machines: MachineEntry[];
}

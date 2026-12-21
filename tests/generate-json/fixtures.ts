import { exampleGeometry, exampleMachine } from '../../scripts/generate-json/example.js';

export const reply = (machine: unknown, geometry: string): string =>
  `Here you go.\n<machine_json>\n${JSON.stringify(machine)}\n</machine_json>\n<geometry_script>\n${geometry}\n</geometry_script>\n`;

/** A reply that passes everything: the worked example under another id (explode left as in drain-pump, the solver rewrites it). */
export const validReply = (): string => reply(exampleMachine(), exampleGeometry());

export function brokenReply(mutate: (m: any) => void): string {
  const m = exampleMachine();
  mutate(m);
  return reply(m, exampleGeometry());
}

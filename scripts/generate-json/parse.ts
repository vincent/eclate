/** Turns claude's stdout into the two sections the generator asked for. */
export interface Parsed { machineText: string; machine: unknown; geometry: string }
export type ParseResult = ({ ok: true } & Parsed) | { ok: false; error: string; raw: string };

/** `claude --output-format json` prints one JSON object whose `result` is the reply; plain text is accepted too. */
export function replyText(stdout: string): { text: string; isError: boolean } {
  try {
    const o = JSON.parse(stdout);
    if (o && typeof o === 'object' && typeof o.result === 'string') return { text: o.result, isError: !!o.is_error };
  } catch { /* not the json wrapper */ }
  return { text: stdout, isError: false };
}

const section = (text: string, tag: string): string | undefined => {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(text);
  if (!m) return undefined;
  // tolerate a markdown fence around the content
  return m[1].trim().replace(/^```[a-z]*\n/i, '').replace(/\n```$/, '').trim();
};

export function parseReply(text: string): ParseResult {
  const machineText = section(text, 'machine_json');
  const geometry = section(text, 'geometry_script');
  if (machineText === undefined) return { ok: false, error: 'reply has no <machine_json>...</machine_json> section', raw: text };
  if (geometry === undefined) return { ok: false, error: 'reply has no <geometry_script>...</geometry_script> section', raw: text };
  let machine: unknown;
  try { machine = JSON.parse(machineText); } catch (e) {
    return { ok: false, error: `<machine_json> is not valid JSON: ${(e as Error).message}`, raw: text };
  }
  if (!machine || typeof machine !== 'object' || Array.isArray(machine)) return { ok: false, error: '<machine_json> must be a JSON object', raw: text };
  if (!geometry) return { ok: false, error: '<geometry_script> is empty', raw: text };
  return { ok: true, machineText, machine, geometry };
}

import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { netnsAvailable, runGeometry } from '../../scripts/generate-json/sandbox.js';
import { exampleGeometry } from '../../scripts/generate-json/example.js';
import { readGlbNodes } from '../../src/machine/glb.js';

describe.skipIf(!netnsAvailable())('geometry sandbox', () => {
  const head = "import { box, part, writeGlb } from './lib.mjs';\n";
  const ok = "writeGlb(process.argv[2], [part('A', [0,0,0], [box({size:[1,1,1]})])]);\n";

  it('runs the example and returns a glb with the named nodes', async () => {
    const r = await runGeometry(exampleGeometry());
    expect(r.ok).toBe(true);
    expect(readGlbNodes(r.glb!).meshNodes).toContain('PumpMotor');
  });

  it('kills an endless loop at the timeout', async () => {
    const t = Date.now();
    const r = await runGeometry('while (true) {}', { timeoutMs: 800 });
    expect(r.ok).toBe(false);
    expect(r.log).toContain('timeout');
    expect(Date.now() - t).toBeLessThan(10000);
  });

  it('cannot read files outside its directory', async () => {
    const r = await runGeometry(`import { readFileSync } from 'node:fs';\nreadFileSync('/etc/passwd');\n${head}${ok}`);
    expect(r.ok).toBe(false);
    expect(r.log).toMatch(/ERR_ACCESS_DENIED|Access to this API has been restricted/);
  });

  it('cannot write outside its directory', async () => {
    const target = `/tmp/partlab-sandbox-escape-${process.pid}`;
    const r = await runGeometry(`import { writeFileSync } from 'node:fs';\nwriteFileSync('${target}', 'x');\n${head}${ok}`);
    expect(r.ok).toBe(false);
    expect(existsSync(target)).toBe(false);
  });

  it('cannot start processes', async () => {
    const r = await runGeometry(`import { execSync } from 'node:child_process';\nexecSync('id');\n${head}${ok}`);
    expect(r.ok).toBe(false);
  });

  it('has no network', async () => {
    const r = await runGeometry(`const res = await fetch('http://1.1.1.1/').catch((e) => { console.log('NET_FAIL'); process.exit(7); });\n${head}${ok}`, { timeoutMs: 8000 });
    expect(r.ok).toBe(false);
  });

  it('does not see the parent environment', async () => {
    process.env.PARTLAB_TEST_SECRET = 's3cret';
    const r = await runGeometry(`if (process.env.PARTLAB_TEST_SECRET) throw new Error('leak');\n${head}${ok}`);
    expect(r.ok).toBe(true);
  });

  it('fails when the script writes nothing', async () => {
    const r = await runGeometry('console.log("hi")');
    expect(r.ok).toBe(false);
  });
});

describe('without a network namespace', () => {
  it('refuses unless explicitly allowed (when unshare is unavailable)', async () => {
    if (netnsAvailable()) return;
    expect((await runGeometry('1')).log).toContain('--unsafe-no-netns');
  });
});

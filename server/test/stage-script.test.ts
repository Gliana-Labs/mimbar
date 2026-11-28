import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { watchPage } from '../src/watch';
import type { Env } from '../src/env';

// The stage is one big inline module script, which tsc never sees. A duplicate name in it (a `crowd` function next to
// the `crowd` list, 2026-11-28) killed the whole stage for ten minutes; this parses it the way the browser will.
describe('stage page', () => {
  it('its module script parses', async () => {
    const html = await watchPage({ CLUSTER: 'devnet' } as Env, { room: 'x' }).text();
    const scripts = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(scripts.length).toBeGreaterThan(0);
    const dir = mkdtempSync(join(tmpdir(), 'stage-'));
    scripts.forEach((src, i) => {
      const f = join(dir, `s${i}.mjs`);
      writeFileSync(f, src);
      expect(() => execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' })).not.toThrow();
    });
  });
});

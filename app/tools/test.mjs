// SPDX-License-Identifier: GPL-3.0-or-later
// Bundles the self-tests and runs them in Node: `npm test`.
import { build } from 'esbuild';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// A stuck test should say so, not hang.
setTimeout(() => { console.log('FAIL  tests took more than 90 s'); process.exit(1); }, 90_000).unref();
const dir = mkdtempSync(join(tmpdir(), 'bench-test-'));
let failed = 0;
try {
  // The two file suites come from logicweb and end the process themselves.
  const suites = ['src/files/lwcap-selftest.ts', 'src/files/sr-selftest.ts'];
  await build({
    entryPoints: ['src/selftest.ts', ...suites], bundle: true, platform: 'node', format: 'esm',
    outdir: dir, outbase: 'src', outExtension: { '.js': '.mjs' }, logLevel: 'error',
  });
  const files = Promise.all(suites.map((s) => new Promise((done) => {
    execFile(process.execPath, [join(dir, s.replace('src/', '').replace('.ts', '.mjs'))], (err, out, errOut) => {
      if (err) failed++;
      done(`${err ? 'FAIL' : 'ok  '}  ${s}${err ? `\n${out}${errOut}` : ''}`);
    });
  })));
  const { tests } = await import(pathToFileURL(join(dir, 'selftest.mjs')).href);
  for (const [name, run] of tests) {
    const t = performance.now();
    try { await run(); console.log(`ok    ${name} (${Math.round(performance.now() - t)} ms)`); }
    catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.stack ?? e}`); }
  }
  for (const line of await files) console.log(line);
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Daniel Tralamazza
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/*
 * Fail the build when a run-time asset is missing, rather than shipping a bundle that
 * looks fine and 404s on first use.
 *
 * `public/pyodide/` and `public/decoders/` are gitignored - they are vendored by
 * `npm run vendor` - so a fresh clone would otherwise build something that dies on the
 * first decode with no hint as to why.
 *
 * The two licence texts are checked for the same reason, one step removed: without them
 * the build still runs perfectly, and ships MPL-2.0 and PSF code with no notice
 * attached. A silent licensing defect is worse than a loud missing file.
 */
function requireRuntimeAssets(): Plugin {
  return {
    name: 'logicweb:runtime-assets',
    apply: 'build',
    buildStart() {
      const required = [
        ['public/pyodide', 'the Pyodide runtime'],
        ['public/decoders', 'the sigrok decoder tree'],
        ['public/pyodide/LICENSE-pyodide-MPL-2.0.txt', "Pyodide's licence"],
        ['public/pyodide/LICENSE-cpython-PSF.txt', "the embedded CPython's licence"],
      ] as const;
      const missing = required
        .filter(([p]) => !existsSync(resolve(__dirname, p)))
        .map(([p, what]) => `  ${p}  (${what})`);
      if (missing.length > 0) {
        this.error(
          `the build would 404 at run time, missing:\n${missing.join('\n')}\n` +
          `Run \`npm run vendor -- <libsigrokdecode/decoders>\`.`);
      }
    },
  };
}

/*
 * Put this project's own GPLv3 text in the published tree.
 *
 * GPLv3 section 6 wants the corresponding source offered to whoever receives the object
 * code, and the banner on each chunk points at the repository - but a deployment that
 * carries the licence itself needs no argument about whether a link is enough. It also
 * covers the bundled decoders, which are GPL and ship their per-file headers inside
 * decoders.zip but not the licence body.
 */
function emitLicense(): Plugin {
  return {
    name: 'logicweb:emit-license',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'LICENSE.txt',
        source: readFileSync(resolve(__dirname, 'LICENSE'), 'utf8'),
      });
      this.emitFile({
        type: 'asset',
        fileName: 'THIRD_PARTY_LICENSES.txt',
        source:
          'Pyodide\n=======\n\n' +
          readFileSync(resolve(__dirname, 'public/pyodide/LICENSE-pyodide-MPL-2.0.txt'), 'utf8') +
          '\n\nCPython embedded by Pyodide\n===========================\n\n' +
          readFileSync(resolve(__dirname, 'public/pyodide/LICENSE-cpython-PSF.txt'), 'utf8'),
      });
      this.emitFile({
        type: 'asset',
        fileName: 'DEPLOY.txt',
        source:
          'Benchtrace\n\n' +
          'Double-click index.html to open it in Chrome or Edge. It needs no installation and no server.\n' +
          'It can also be served unchanged from any HTTPS site.\n' +
          'Keep the licence files with it when you pass it on, and offer the source code too.\n',
      });
    },
  };
}

/**
 * Keep normal hashed assets/source maps, but also inline the entry JS and CSS into
 * dist/index.html. The portable build also bundles the decode worker and all of its
 * runtime data, so the result does not perform a neighbouring file:// import or fetch.
 */
function inlineEntryForFileOpen(): Plugin {
  // The deploy base, captured from the resolved config. On GitHub Pages the build
  // runs with `--base=/logicweb/`, so every asset URL in the emitted HTML carries
  // that prefix (`/logicweb/assets/index-*.js`). The prefix is a deploy path, not
  // a directory under dist/ - the file is really at dist/assets/index-*.js - so
  // stripping only the leading slash resolves to a path that does not exist.
  let base = './';
  /** Map a built asset URL back to its path under dist/, dropping the base prefix. */
  const toDistRel = (url: string): string =>
    base !== './' && base !== '' && url.startsWith(base)
      ? url.slice(base.length)
      : url.replace(/^\.\//, '').replace(/^\//, '');
  return {
    name: 'logicweb:inline-entry-for-file-open',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      base = config.base ?? './';
    },
    closeBundle() {
      const out = resolve(__dirname, 'dist');
      const indexPath = resolve(out, 'index.html');
      let html = readFileSync(indexPath, 'utf8');
      // The logo is both the tab icon and the picture in the header.
      const logo = `data:image/svg+xml;base64,${readFileSync(resolve(out, 'favicon.svg')).toString('base64')}`;
      html = html.replace(/(href|src)="[^"]*favicon\.svg"/g, `$1="${logo}"`);
      html = html.replace(
        /<script\s+type="module"[^>]*\ssrc="([^"]+)"[^>]*><\/script>/,
        (_tag, src: string) => {
          const rel = toDistRel(src);
          let code = readFileSync(resolve(out, rel), 'utf8');
          const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/') + 1) : '';
          // Both the entry and the inline worker carry source map comments. Put the
          // maps in data URLs so moving index.html alone keeps TypeScript debugging.
          code = code.replace(
            /\/\/# sourceMappingURL=([A-Za-z0-9_./-]+\.map)/g,
            (_comment, map: string) => {
              const mapPath = resolve(out, dir, toDistRel(map));
              return `//# sourceMappingURL=data:application/json;base64,${
                readFileSync(mapPath).toString('base64')}`;
            },
          );
          code = code.replace(/<\/script/gi, '<\\/script');
          return `<script type="module">\n${code}\n</script>`;
        },
      );
      html = html.replace(
        /<link\s+rel="stylesheet"[^>]*\shref="([^"]+)"[^>]*>/,
        (_tag, href: string) => {
          const rel = toDistRel(href);
          return `<style>\n${readFileSync(resolve(out, rel), 'utf8')}\n</style>`;
        },
      );
      writeFileSync(indexPath, html);

      if (portable) {
        // All executable/runtime files and source maps are now represented inside
        // index.html. Leave only documentation/licences beside the portable app.
        for (const rel of ['assets', 'pyodide', 'decoders', 'favicon.svg', '.nojekyll']) {
          const generated = resolve(out, rel);
          if (existsSync(generated)) rmSync(generated, { recursive: true });
        }
      }
    },
  };
}

/*
 * Every source file carries an SPDX header, but the minifier strips comments, so the
 * built bundles would otherwise reach users with no licence notice at all - which is
 * the one thing the GPL is actually about. Re-attach it to each emitted chunk.
 */
const BANNER =
  '/*! SPDX-License-Identifier: GPL-3.0-or-later\n' +
  ' * Benchtrace - Copyright (C) 2026 the Benchtrace contributors\n' +
  ' * Based on logicweb - Copyright (C) 2026 Daniel Tralamazza\n' +
  ' * Free software with NO WARRANTY, under GNU GPL v3 or later.\n' +
  ' * Source: https://github.com/oriolSG/pico-bench (app folder)\n' +
  ' * logicweb source: https://github.com/tralamazza/logicweb\n' +
  ' */';

const portable = process.env.LOGICWEB_PORTABLE === '1';
const portableAssets = portable ? {
  pyodideMjs: readFileSync(resolve(__dirname, 'public/pyodide/pyodide.mjs')).toString('base64'),
  pyodideAsmMjs: readFileSync(resolve(__dirname, 'public/pyodide/pyodide.asm.mjs')).toString('base64'),
  pyodideWasm: readFileSync(resolve(__dirname, 'public/pyodide/pyodide.asm.wasm')).toString('base64'),
  stdlibZip: readFileSync(resolve(__dirname, 'public/pyodide/python_stdlib.zip')).toString('base64'),
  lockJson: readFileSync(resolve(__dirname, 'public/pyodide/pyodide-lock.json')).toString('base64'),
  decodersZip: readFileSync(resolve(__dirname, 'public/decoders/decoders.zip')).toString('base64'),
} : null;

export default defineConfig({
  // Asset URLs remain portable when dist/ is hosted below a path. The entry itself is
  // inlined after build so it also works from file://.
  base: './',
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 5174 },

  define: {
    __LOGICWEB_PORTABLE_ASSETS__: JSON.stringify(portableAssets),
  },

  /*
   * Bundle the inline decode worker as one classic script. A file:// document's
   * opaque origin cannot start a module Blob worker in Chromium; a classic Blob
   * worker can. Vite folds the worker's static TypeScript imports into this IIFE,
   * while Pyodide's run-time blob modules continue to use dynamic import().
   */
  worker: {
    format: 'iife',
    rollupOptions: { output: { banner: BANNER } },
  },

  build: {
    // Keep production minification while making the exact TypeScript sources available
    // in DevTools when diagnosing decoder issues on a user's machine.
    sourcemap: true,
    chunkSizeWarningLimit: portable ? 20_000 : 500,
    rollupOptions: { output: { banner: BANNER } },
  },

  plugins: [requireRuntimeAssets(), emitLicense(), inlineEntryForFileOpen()],
});

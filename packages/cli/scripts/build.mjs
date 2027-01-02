// Bundle the CLI into one self-contained module, then make it executable.
//
// `@ganju/utils` is published, so this could declare a dependency on it instead.
// It bundles for two reasons that survive that: a globally installed CLI should
// not drag zod, dayjs and a cipher suite onto someone's machine to read eight
// constants, and three packages released in lockstep should not be able to
// half-resolve against each other on a user's disk.
//
// `esbuild` stays external because it is a real runtime dependency with
// platform-specific binaries: bundling its JS would leave the native binary it
// shells out to unresolvable.
//
// What gets carried in is only `@ganju/utils/cliConstants` — eight values in a
// module that imports nothing — and `@ganju/utils/toolLint`, which imports
// nothing either. Importing the main constants module instead would inline the
// whole object literal here, since a bundler cannot tree-shake one.
//
// SheetJS (`xlsx`, for importing spreadsheets) is bundled too, but into its own
// chunk beside index.js: it is loaded only when a spreadsheet is imported, so
// every other command starts without parsing it. So is `yaml`, for the test files
// of `ganju chat`.
import { build } from 'esbuild';
import { chmod, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const outdir = fileURLToPath(new URL('../dist', import.meta.url));
const out = fileURLToPath(new URL('../dist/index.js', import.meta.url));

// The version `ganju --version` prints, read from the manifest rather than
// written beside it. Two releases went out reporting the version before them,
// because a constant in the source is a second place to remember to bump and
// the only one nothing checks.
const { version } = JSON.parse(
  await readFile(new URL('../package.json', import.meta.url), 'utf8')
);

// What `yaml` gives Node is CommonJS that requires `process`, which an ES module
// bundle can't do. Its browser build is the same parser as ES modules.
const yaml = join(
  createRequire(import.meta.url).resolve('yaml'),
  '../../browser/index.js'
);

const result = await build({
  entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url))],
  outdir,
  entryNames: '[name]',
  chunkNames: 'chunks/[name]-[hash]',
  splitting: true,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  // Node builtins resolve at runtime; esbuild ships its own binary.
  external: ['esbuild'],
  alias: { yaml },
  // tsc has no way to emit a shebang and a shebang in the source is a syntax
  // error to every editor that reads it, so it is prepended here instead.
  banner: { js: '#!/usr/bin/env node' },
  define: { __GANJU_CLI_VERSION__: JSON.stringify(version) },
  legalComments: 'none',
  logLevel: 'info',
  metafile: true
});

await chmod(out, 0o755);

const bytes = Buffer.byteLength(await readFile(out, 'utf8'), 'utf8');
const carried = Object.keys(result.metafile.inputs).filter(
  input => !/(^|\/)src\//.test(input)
);

console.log(`  dist/index.js  ${(bytes / 1024).toFixed(1)}KB`);
for (const [file, output] of Object.entries(result.metafile.outputs)) {
  if (file.includes('/chunks/')) {
    console.log(
      `  ${file.slice(file.indexOf('dist/'))}  ${(output.bytes / 1024).toFixed(1)}KB`
    );
  }
}
console.log(
  `  carried in:    ${carried.length ? carried.join(', ') : 'nothing beyond src/'}`
);

// A workspace specifier reaching the registry is an install that cannot resolve.
// `@ganju/utils` is a devDependency here precisely so this check stays true.
const manifest = JSON.parse(
  await readFile(
    fileURLToPath(new URL('../package.json', import.meta.url)),
    'utf8'
  )
);
const unpublishable = Object.entries(manifest.dependencies ?? {}).filter(
  ([name, range]) =>
    range === '*' ||
    range.startsWith('workspace:') ||
    name.startsWith('@ganju/')
);
if (unpublishable.length > 0) {
  console.error(
    `\n  dependencies that cannot resolve off this machine: ${unpublishable
      .map(([name, range]) => `${name}@${range}`)
      .join(', ')}`
  );
  process.exit(1);
}

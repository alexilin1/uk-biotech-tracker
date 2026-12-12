#!/usr/bin/env node
// Rebuilds vendor/supabase-js.mjs, the one copy of supabase-js the site loads.
// The site has no build step: this is a maintenance script you run by hand when
// you want a newer supabase-js, and the output file is committed.
//
//   node scripts/vendor-supabase.mjs 2.120.0
//
// It installs the given version and esbuild into a temporary folder, bundles
// createClient into one minified ES module and writes it to vendor/.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version || '')) {
  console.error('Usage: node scripts/vendor-supabase.mjs <version>, e.g. 2.120.0');
  process.exit(1);
}
const root = fileURLToPath(new URL('..', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'vendor-supabase-'));
try {
  execFileSync('npm', ['init', '-y'], { cwd: work, stdio: 'ignore' });
  execFileSync('npm', ['install', `@supabase/supabase-js@${version}`, 'esbuild@0'], { cwd: work, stdio: 'inherit' });
  writeFileSync(join(work, 'entry.mjs'), "export { createClient } from '@supabase/supabase-js';\n");
  const out = join(root, 'vendor', 'supabase-js.mjs');
  execFileSync(join(work, 'node_modules', '.bin', 'esbuild'), [
    'entry.mjs', '--bundle', '--format=esm', '--minify', '--target=es2020', '--platform=browser', '--legal-comments=eof', `--outfile=${out}`,
  ], { cwd: work, stdio: 'inherit' });
  const banner = `// @supabase/supabase-js ${version}, bundled by scripts/vendor-supabase.mjs. MIT licence: vendor/LICENSE-supabase.txt\n`;
  writeFileSync(out, banner + readFileSync(out, 'utf8'));
  writeFileSync(join(root, 'vendor', 'LICENSE-supabase.txt'), readFileSync(join(work, 'node_modules', '@supabase', 'supabase-js', 'LICENSE')));
  console.log(`Wrote ${out}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}

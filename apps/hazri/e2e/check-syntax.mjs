// Fails if the built site uses script syntax that Chrome 64 (Android 5 to 8 phones) cannot read.
// node apps/hazri/e2e/check-syntax.mjs <dist folder>
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const eslint = createRequire(require.resolve('eslint'));
const acorn = createRequire(eslint.resolve('espree'))('acorn');
const dir = join(process.argv[2], 'assets');
let bad = 0;
for (const file of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
  try {
    // 2018 syntax plus dynamic import and import.meta (both in Chrome 64).
    const code = readFileSync(join(dir, file), 'utf8').replace(/\bimport\(/g, 'importer(').replace(/import\.meta/g, 'importMeta');
    acorn.parse(code, { ecmaVersion: 2018, sourceType: 'module' });
  } catch (e) {
    bad += 1;
    console.error(`${file}: ${e.message}`);
  }
}
console.log(bad ? `${bad} file(s) too modern` : 'syntax ok for Chrome 64');
process.exitCode = bad ? 1 : 0;

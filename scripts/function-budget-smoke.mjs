import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('api');
const supported = new Set(['.js', '.mjs', '.cjs', '.ts']);

function collect(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) return collect(target);
    return supported.has(path.extname(entry.name)) ? [target] : [];
  });
}

const entrypoints = collect(root).map((file) => path.relative(process.cwd(), file));
console.log(`Vercel direct function entrypoints: ${entrypoints.length}`);
for (const entrypoint of entrypoints) console.log(`- ${entrypoint}`);

if (entrypoints.length > 12) {
  console.error('BLOCK  Hobby plan supports at most 12 direct Vercel Functions per deployment.');
  process.exit(1);
}

console.log('P27 FUNCTION BUDGET SMOKE TEST PASSED');

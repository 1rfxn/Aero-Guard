import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';

const handlers = [
  'getDashboard',
  'subscriptions',
  'simulateSpike',
  'scheduledMonitor',
];

async function main() {
  const outBase = path.resolve(process.cwd(), 'dist', 'lambdas');
  await fs.rm(outBase, { recursive: true, force: true });

  for (const name of handlers) {
    const entry = path.resolve(process.cwd(), 'src', 'handlers', `${name}.ts`);
    const outfile = path.resolve(outBase, name, 'index.mjs');
    await build({
      entryPoints: [entry],
      outfile,
      bundle: true,
      platform: 'node',
      target: 'node22',
      format: 'esm',
      minify: true,
      sourcemap: false,
      // AWS SDK v3 is included in Node.js 22 Lambda runtime, or bundled cleanly if needed.
      // Leaving @aws-sdk/* external keeps bundle tiny (<40KB) on Lambda Node 22.
      external: ['@aws-sdk/*'],
      banner: {
        js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
      },
    });
  }

  console.log(`Bundled ${handlers.length} Lambda handlers into dist/lambdas/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

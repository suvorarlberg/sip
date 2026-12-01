// Führt alle Tests aus: Vite übersetzt sie, der eingebaute Test-Runner von Node startet sie.
// Dafür sind keine zusätzlichen Pakete nötig. Aufruf: npm test
import { spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'node_modules/.sip-tests');
const names = readdirSync(path.join(root, 'tests')).filter((f) => f.endsWith('.test.ts'));
if (names.length === 0) throw new Error('Keine Tests gefunden');

rmSync(outDir, { recursive: true, force: true });
await build({
  root,
  configFile: false,
  publicDir: false,
  logLevel: 'error',
  build: {
    ssr: true,
    outDir,
    emptyOutDir: true,
    target: 'node22',
    rollupOptions: {
      input: Object.fromEntries(
        names.map((f) => [f.replace('.ts', ''), path.join(root, 'tests', f)]),
      ),
      output: { entryFileNames: '[name].mjs' },
    },
  },
});

const files = names.map((f) => path.join(outDir, f.replace('.ts', '.mjs')));
const result = spawnSync(process.execPath, ['--test', '--test-reporter=spec', ...files], { cwd: root, stdio: 'inherit' });
rmSync(outDir, { recursive: true, force: true });
process.exit(result.status ?? 1);

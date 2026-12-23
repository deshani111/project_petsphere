import { cpSync, mkdtempSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

// Never load the workspace .env files into a performance build.
const url = new URL(process.env.PETSPHERE_E2E_DATABASE_URL || 'http://invalid');
assert.ok(['postgres:', 'postgresql:'].includes(url.protocol), 'A disposable PostgreSQL URL is required.');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname), 'Only local isolated databases are allowed.');
const root = process.cwd();
const destination = mkdtempSync(path.join(tmpdir(), 'petsphere-performance-'));
const directories = ['app', 'components', 'lib', 'modules', 'public', 'prisma', 'tests'];
for (const name of readdirSync(root)) {
  if (name.startsWith('.') || name === 'node_modules') continue;
  if (statSync(name).isDirectory() ? !directories.includes(name) : !/\.(json|js|mjs|ts)$/.test(name)) continue;
  cpSync(name, path.join(destination, name), { recursive: true });
}
symlinkSync(path.join(root, 'node_modules'), path.join(destination, 'node_modules'), 'junction');
const env = {};
for (const key of ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'TEMP', 'TMP', 'COMSPEC', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA']) {
  if (process.env[key]) env[key] = process.env[key];
}
Object.assign(env, {
  NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', DATABASE_URL: url.href,
  PETSPHERE_E2E_DATABASE_URL: url.href,
  AUTH_SECRET: 'performance-isolated-only-secret-not-for-production-2026',
});
writeFileSync(path.join(tmpdir(), 'petsphere-performance-workspace.txt'), destination);
const child = spawn(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'build', '--webpack'], { cwd: destination, env, stdio: 'inherit' });
child.on('exit', code => { process.exitCode = code ?? 1; });

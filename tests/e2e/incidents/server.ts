import { spawn } from 'child_process';
import path from 'path';
import { assertTestDatabase, initializeFixtures } from './fixtures';

async function main() {
  assertTestDatabase(process.env.DATABASE_URL);
  if (process.env.DATABASE_URL !== process.env.INCIDENT_E2E_DATABASE_URL)
    throw new Error('Incident server and fixture database URLs must match');
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [path.resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'],
      { stdio: 'inherit', env: process.env }
    );
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`Test schema setup exited with ${code}`))
    );
  });
  await initializeFixtures();
  const url = new URL(process.env.INCIDENT_E2E_BASE_URL!);
  const server = spawn(
    process.execPath,
    [
      path.resolve('node_modules/next/dist/bin/next'),
      'dev',
      '--webpack',
      '--hostname',
      url.hostname,
      '--port',
      url.port,
    ],
    { stdio: 'inherit', env: process.env }
  );
  process.on('SIGTERM', () => server.kill('SIGTERM'));
  process.on('SIGINT', () => server.kill('SIGINT'));
  server.on('error', (error) => {
    console.error(error.message);
    process.exit(1);
  });
  server.on('exit', (code) => process.exit(code ?? 0));
}
main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

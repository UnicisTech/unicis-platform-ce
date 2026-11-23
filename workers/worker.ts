import { run } from 'graphile-worker';
import { Pool } from 'pg';
import { licenseNetworkAllowed } from '@/lib/licensing/config';

import { crontab } from './crontab';
import { taskList } from './tasks';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL is required to run the worker');
}

const concurrency = Number(process.env.WORKER_CONCURRENCY ?? '5');
const pgPool = new Pool({
  connectionString,
  // Ensure consistent timestamps regardless of DB/server timezone.
  options: '-c timezone=UTC',
});

run({
  pgPool,
  taskList,
  crontab,
  concurrency: Number.isFinite(concurrency) ? concurrency : 5,
})
  .then(async (runner) => {
    try {
      if (licenseNetworkAllowed()) {
        await runner.addJob(
          'license-refresh-schedule',
          {},
          {
            jobKey: 'license-refresh-schedule',
            jobKeyMode: 'preserve_run_at',
          }
        );
      }
    } catch {
      console.error('[worker] License startup scheduling failed');
    }
  })
  .catch((error) => {
    // bearer:disable javascript_lang_logger_leak
    console.error(
      '[worker] Fatal error:',
      error instanceof Error ? error.message : 'unknown'
    );
    process.exit(1);
  });

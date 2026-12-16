import { isLive, type Env } from '../env.ts';
import { systemClock, type Clock } from '../clock.ts';
import { createPgliteDatabase, migrate, type Database } from './database.ts';
import { FakeEmail, FakeText } from './messaging.ts';
import { RecordedMediaSummary } from './media-summary.ts';
import { FakePayments } from './payments.ts';
import { FakeStorage } from './storage.ts';

export interface Adapters {
  storage: FakeStorage;
  database: Database;
  payments: FakePayments;
  email: FakeEmail;
  text: FakeText;
  mediaSummary: RecordedMediaSummary;
  clock: Clock;
}

/** The scaffold wires only fakes. Live adapters arrive with the go-live plan, behind the sandbox guard. */
export async function createAdapters(env: Env, overrides: Partial<Adapters> = {}): Promise<Adapters> {
  if (isLive(env)) throw new Error('Live adapters are not built yet; see docs/runbook.md, go-live.');
  const database = overrides.database ?? (await createPgliteDatabase());
  if (!overrides.database) await migrate(database);
  return {
    storage: new FakeStorage(),
    payments: new FakePayments(),
    email: new FakeEmail(),
    text: new FakeText(),
    mediaSummary: new RecordedMediaSummary(),
    clock: systemClock,
    ...overrides,
    database,
  };
}

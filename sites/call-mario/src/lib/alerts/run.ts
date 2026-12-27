import type { BriefContext } from '../brief/context.ts';
import { summarizePending } from '../brief/service.ts';
import { queueReminders, runOutbox, type OutboxRun } from './outbox.ts';

/** The scheduled alert run: reminders first, then summaries, then sending. A failed summary never stops a send. */
export async function runAlerts(ctx: BriefContext): Promise<OutboxRun & { reminders: number; summaries: number }> {
  const reminders = await queueReminders(ctx);
  const summaries = await summarizePending(ctx).catch(() => 0);
  return { ...(await runOutbox(ctx)), reminders, summaries };
}

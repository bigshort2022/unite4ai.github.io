import type { BriefContext } from './brief/context.ts';
import { fail, type Result } from './booking/context.ts';

/** Retention and deletion. Spec: docs/security.md, "Retention and deletion". */

export const INTAKE_RETENTION_DAYS = 30;
export const COMPLETION_RETENTION_DAYS = 120;
const DAY = 86_400_000;

/** Deletes the blobs first and marks a row deleted only after its blob is gone, so a failed delete is retried by the next sweep. */
async function purge(ctx: BriefContext, rows: Array<{ id: string; blob_path: string }>): Promise<number> {
  let count = 0;
  for (const row of rows) {
    try {
      await ctx.storage.delete(row.blob_path);
    } catch {
      continue;
    }
    await ctx.db.query('UPDATE media SET deleted_at = $2 WHERE id = $1 AND deleted_at IS NULL', [row.id, ctx.clock.now().toISOString()]);
    count++;
  }
  return count;
}

const live = (extra: string) => `SELECT md.id, md.blob_path FROM media md JOIN jobs j ON j.id = md.job_id WHERE md.deleted_at IS NULL AND ${extra}`;

export interface SweepResult {
  intakeAtOnce: number;
  intakeAfter30Days: number;
  completionAfter120Days: number;
  requested: number;
}

/** A job with an open dispute keeps its media (the platform needs it for the chargeback) until the dispute flag clears. */
const NO_OPEN_DISPUTE = "NOT ('dispute' = ANY(j.payment_flags))";

export async function runRetention(ctx: BriefContext): Promise<SweepResult> {
  const now = ctx.clock.now();
  const q = async (sql: string, params: unknown[] = []) => (await ctx.db.query<{ id: string; blob_path: string }>(sql, params)).rows;
  // Cancel, decline and expiry: intake media goes at once. A dispute still shields it.
  const intakeAtOnce = await purge(ctx, await q(live(`md.kind <> 'completion' AND j.state IN ('cancelled','declined','expired') AND ${NO_OPEN_DISPUTE}`)));
  const intakeAfter30Days = await purge(ctx, await q(live(`md.kind <> 'completion' AND j.state = 'completed' AND j.completed_at <= $1 AND ${NO_OPEN_DISPUTE}`), [new Date(now.getTime() - INTAKE_RETENTION_DAYS * DAY).toISOString()]));
  const completionAfter120Days = await purge(ctx, await q(live(`md.kind = 'completion' AND md.created_at <= $1 AND ${NO_OPEN_DISPUTE}`), [new Date(now.getTime() - COMPLETION_RETENTION_DAYS * DAY).toISOString()]));
  const requested = await purge(ctx, await q(live(`j.deletion_requested_at IS NOT NULL AND ${NO_OPEN_DISPUTE}`)));
  return { intakeAtOnce, intakeAfter30Days, completionAfter120Days, requested };
}

/** The customer asks for their media to be deleted. A booked job must be cancelled first, because Mario needs the photos to do it. */
export async function requestDeletion(ctx: BriefContext, job: { id: string; state: string }): Promise<Result<{ deleted: boolean }>> {
  if (['held', 'accepted', 'payment_needed'].includes(job.state)) return fail(409, 'Cancel this booking first, then ask for your photos to be deleted.');
  await ctx.db.query('UPDATE jobs SET deletion_requested_at = COALESCE(deletion_requested_at, $2) WHERE id = $1', [job.id, ctx.clock.now().toISOString()]);
  await runRetention(ctx);
  const left = await ctx.db.query('SELECT 1 FROM media WHERE job_id = $1 AND deleted_at IS NULL', [job.id]);
  return { ok: true, deleted: left.rows.length === 0 };
}

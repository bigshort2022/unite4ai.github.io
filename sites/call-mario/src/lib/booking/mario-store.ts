import type { BookingContext } from './context.ts';
import type { MarioRow } from './service.ts';

export async function loadMario(ctx: BookingContext, marioId: string): Promise<MarioRow | undefined> {
  const { rows } = await ctx.db.query<MarioRow>('SELECT id, email, stripe_account_id, payouts_enabled, service_zips, timezone FROM mario_accounts WHERE id = $1', [marioId]);
  return rows[0];
}

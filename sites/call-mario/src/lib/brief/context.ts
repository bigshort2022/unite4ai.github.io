import type { EmailAdapter, TextAdapter } from '../adapters/messaging.ts';
import type { MediaSummaryAdapter } from '../adapters/media-summary.ts';
import type { BookingContext } from '../booking/context.ts';

export interface BriefContext extends BookingContext {
  email: EmailAdapter;
  text: TextAdapter;
  mediaSummary: MediaSummaryAdapter;
  /** Where Mario's texts go. Unset sends his alerts by email only. */
  marioPhone: string | undefined;
}

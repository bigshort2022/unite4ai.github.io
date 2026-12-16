import { createPgliteDatabase, migrate } from '../src/lib/adapters/database.ts';
import { FakeStorage } from '../src/lib/adapters/storage.ts';
import { RecordedMediaSummary } from '../src/lib/adapters/media-summary.ts';
import { FakeClock } from '../src/lib/clock.ts';
import { postJob, postSession, type CaptureContext } from '../src/lib/capture/handlers.ts';
import { issueSessionCookie } from '../src/lib/capture/tokens.ts';

export const SECRET = 'test-secret';

export async function makeContext(): Promise<CaptureContext & { clock: FakeClock; close: () => Promise<void> }> {
  const db = await createPgliteDatabase();
  await migrate(db);
  return { db, storage: new FakeStorage(), clock: new FakeClock(), mediaSummary: new RecordedMediaSummary(), secret: SECRET, live: false, close: () => db.close() };
}

export const cookieFor = (email: string) => `cm_session=${issueSessionCookie(SECRET, email)}`;

export async function newJob(ctx: CaptureContext, email: string): Promise<string> {
  const res = await postJob(ctx, new Request('http://x.test/api/jobs', { method: 'POST', headers: { cookie: cookieFor(email) } }));
  return ((await res.json()) as { id: string }).id;
}

export { postSession };

const u16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];

/** A structurally valid JPEG (SOI, optional APP1 segment, SOS, EOI). The scanner reads segments only, so no pixel data is needed. */
export function jpegBytes(app1?: 'exif-gps' | 'xmp', padTo = 0): Uint8Array<ArrayBuffer> {
  const out: number[] = [0xff, 0xd8, 0xff, 0xe0, ...u16(16), 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  if (app1) {
    const payload = app1 === 'exif-gps' ? [...Buffer.from('Exif\0\0'), ...Buffer.from('MM\0*GPSLatitudeRef N 37.7749')] : [...Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>')];
    out.push(0xff, 0xe1, ...u16(payload.length + 2), ...payload);
  }
  out.push(0xff, 0xda, ...u16(8), 1, 1, 0, 0, 63, 0);
  for (let i = out.length; i < padTo; i++) out.push(0x11);
  out.push(0xff, 0xd9);
  return Uint8Array.from(out);
}

export function mp4Bytes(withLocation = false): Uint8Array<ArrayBuffer> {
  const body = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42\0\0\0\0mp42isom'), withLocation ? Buffer.from([0xa9, 0x78, 0x79, 0x7a]) : Buffer.alloc(0)]);
  return Uint8Array.from(body);
}

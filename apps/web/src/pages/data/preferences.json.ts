import { loadPreferences } from '../../lib/preferences';

export async function GET() {
  const records = await loadPreferences();
  return new Response(JSON.stringify({ schema_version: 1, records }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

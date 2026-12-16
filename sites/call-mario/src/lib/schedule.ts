import type { APIRoute } from 'astro';

/** Vercel sends `Authorization: Bearer $CRON_SECRET` to scheduled routes; anything else is refused. */
export function scheduleStub(name: string): APIRoute {
  return ({ request }) => {
    const secret = process.env.CRON_SECRET;
    if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
      return new Response('Unauthorized', { status: 401, headers: { 'Cache-Control': 'no-store' } });
    }
    return Response.json({ schedule: name, status: 'stub' }, { status: 501, headers: { 'Cache-Control': 'no-store' } });
  };
}

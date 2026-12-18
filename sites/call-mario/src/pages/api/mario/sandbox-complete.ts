import type { APIRoute } from 'astro';
import { getApp } from '../../../lib/app.ts';
import { postSandboxOnboardingComplete } from '../../../lib/booking/http.ts';

export const prerender = false;
export const POST: APIRoute = async ({ request }) => postSandboxOnboardingComplete((await getApp()).ctx, request);

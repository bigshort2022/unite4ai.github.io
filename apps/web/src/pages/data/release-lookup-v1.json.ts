import type { APIRoute } from 'astro';
import tasks from '../../data/release-lookup-v1.json';
import { exportJson } from '../../lib/eval-exports';

export const prerender = true;

export const GET: APIRoute = () => exportJson(tasks);

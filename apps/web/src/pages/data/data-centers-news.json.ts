import type { APIRoute } from 'astro';
import snapshot from '../../data/data-centers-news.json';

export const prerender = true;
export const GET: APIRoute = () => Response.json(snapshot);

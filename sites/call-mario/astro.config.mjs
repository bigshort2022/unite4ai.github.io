// @ts-check
import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';

// Server output: pages and API routes run as Vercel functions. No Vercel project exists yet.
export default defineConfig({
  output: 'server',
  adapter: vercel(),
  trailingSlash: 'ignore',
});

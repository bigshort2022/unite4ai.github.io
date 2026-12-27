// @ts-check
import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';

// Server output: pages and API routes run as Vercel functions. No Vercel project exists yet.
export default defineConfig({
  output: 'server',
  adapter: vercel(),
  trailingSlash: 'ignore',
  // The CSP has no inline scripts; without this Vite inlines small page scripts into the HTML.
  vite: { build: { assetsInlineLimit: 0 } },
});

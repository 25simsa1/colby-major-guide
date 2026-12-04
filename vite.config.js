import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const pages = resolve(import.meta.dirname, 'src/pages');

/* Pages live in src/pages and become the site root, so /plan.html is served
   from src/pages/plan.html. public/ is copied as-is (fonts, images, seat feed, CNAME). */
export default defineConfig({
  root: pages,
  publicDir: resolve(import.meta.dirname, 'public'),
  build: {
    outDir: resolve(import.meta.dirname, 'dist'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: resolve(pages, 'index.html'),
        plan: resolve(pages, 'plan.html'),
        programs: resolve(pages, 'programs.html'),
        requirements: resolve(pages, 'requirements.html'),
      },
    },
  },
});

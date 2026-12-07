import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const pages = resolve(import.meta.dirname, 'src/pages');
const src = resolve(import.meta.dirname, 'src');

/* Pages live in src/pages and become the site root, so /plan.html is served
   from src/pages/plan.html. public/ is copied as-is (fonts, images, seat feed, CNAME). */
export default defineConfig({
  root: pages,
  plugins: [{
    /* dev only: the pages ship connect-src 'none', which also blocks Vite's reload socket */
    name: 'dev-csp', apply: 'serve',
    transformIndexHtml: (html) => html.replace("connect-src 'none'", "connect-src 'self' ws: wss:"),
  }],
  publicDir: resolve(import.meta.dirname, 'public'),
  /* Pages link "../components/x.js". The dev server reads that as a URL from the site
     root, /components/x.js, which is outside src/pages; point those back into src/. */
  resolve: {
    alias: [
      { find: /^\/(components|styles)\//, replacement: src + '/$1/' },
      { find: /^\/data\.js$/, replacement: src + '/data.js' },
    ],
  },
  build: {
    outDir: resolve(import.meta.dirname, 'dist'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: resolve(pages, 'index.html'),
        plan: resolve(pages, 'plan.html'),
        programs: resolve(pages, 'programs.html'),
        requirements: resolve(pages, 'requirements.html'),
        privacy: resolve(pages, 'privacy.html'),
      },
    },
  },
});

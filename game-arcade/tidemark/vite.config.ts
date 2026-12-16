import { defineConfig, type Plugin } from 'vite';

// The arcade opens games straight from disk (file://), where module scripts are blocked.
// So the build is one classic script, and the HTML refers to it without type="module".
const classicScript = (): Plugin => ({
  name: 'tidemark-classic-script',
  enforce: 'post',
  transformIndexHtml: {
    order: 'post',
    handler(html) {
      return html
        .replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/, '')
        .replace(/<link rel="stylesheet" crossorigin href/g, '<link rel="stylesheet" href')
        .replace('</body>', () => `  <script defer src="${html.match(/<script type="module" crossorigin src="([^"]+)"><\/script>/)?.[1] ?? ''}"></script>\n</body>`);
    },
  },
});

export default defineConfig({
  base: './',
  plugins: [classicScript()],
  build: {
    outDir: '../games/tidemark',
    emptyOutDir: true,
    target: 'es2020',
    modulePreload: false,
    cssCodeSplit: false, // one stylesheet <link>, so the page is styled before the script runs
    rollupOptions: { output: { format: 'iife', entryFileNames: 'tidemark-[hash].js', assetFileNames: 'tidemark-[hash][extname]' } },
  },
  server: { port: 5178 },
});

import { readFile } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Connect } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Les routes de LubriStock utilisent le fragment #. Seul l’accueil charge index.html.
function pageIntrouvable(middlewares: Connect.Server, dossier: string) {
  return () => {
    middlewares.use((req, res, next) => {
      const chemin = req.url?.split('?')[0];
      if (chemin === '/' || chemin === '/index.html' || chemin?.startsWith('/api/') ||
          !['GET', 'HEAD'].includes(req.method ?? '')) return next();

      readFile(resolve(dossier, '404.html'), (erreur, page) => {
        if (erreur) return next(erreur);
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(page);
      });
    });
  };
}

export default defineConfig({
  appType: 'mpa',
  resolve: { alias: { '@': resolve(import.meta.dirname, 'src') } },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'page-introuvable',
      configureServer: ({ middlewares, config }) => pageIntrouvable(middlewares, config.publicDir),
      configurePreviewServer: ({ middlewares, config }) =>
        pageIntrouvable(middlewares, resolve(config.root, config.build.outDir)),
    },
  ],
  server: { proxy: { '/api': 'http://localhost:4000' } },
});

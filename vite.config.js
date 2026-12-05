import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function localVercelApiDevPlugin() {
  return {
    name: 'hbarber-local-api-dev',
    configureServer(server) {
      const env = loadEnv('development', process.cwd(), '');
      for (const [k, v] of Object.entries(env)) {
        if (!process.env[k]) process.env[k] = v;
      }

      server.middlewares.use('/api/notify-booking', async (req, res, next) => {
        if (req.method !== 'POST') return next();
        try {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const rawBody = Buffer.concat(chunks).toString('utf8');
          const modUrl = pathToFileURL(path.resolve(process.cwd(), 'api/notify-booking.js')).href;
          const { POST } = await import(/* @vite-ignore */ modUrl);
          const headers = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (typeof value === 'string') headers.set(key, value);
          }
          const webReq = new Request('http://localhost/api/notify-booking', {
            method: 'POST',
            headers,
            body: rawBody || '{}'
          });
          const webRes = await POST(webReq);
          res.statusCode = webRes.status;
          webRes.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(await webRes.text());
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Dev API error' }));
        }
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), localVercelApiDevPlugin()],
  server: {
    port: 5173
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          supabase: ['@supabase/supabase-js'],
          icons: ['lucide-react']
        }
      }
    }
  }
});

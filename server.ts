import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { processSliceAdviceRequest } from './utils/aiAdvisorServer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/ai/slice-advice', async (req: Request, res: Response) => {
    try {
      const result = await processSliceAdviceRequest(req.body);
      res.status(result.status).json(result.payload);
    } catch (err) {
      console.error('Express AI route error:', err);
      res.status(500).json({ error: 'Internal server error while processing AI request.' });
    }
  });

  // Prevent SPA HTML fallback from causing MIME-type errors on non-Vercel hosts
  app.get('/_vercel/{*splat}', (_req: Request, res: Response) => {
    res.type('application/javascript').status(200).send('');
  });

  if (isProduction) {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Slicer Forge server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

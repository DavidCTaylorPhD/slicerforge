import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

let cachedAi: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedAi || cachedApiKey !== apiKey) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedApiKey = apiKey;
  }
  return cachedAi;
}

interface ModelStatsPayload {
  dimensions: { x: number; y: number; z: number };
  volume: number;
  triangleCount: number;
}

interface MaterialPayload {
  width: number;
  length: number;
  thickness: number;
  unit: 'mm' | 'in';
}

interface SliceAdviceBody {
  modelStats?: ModelStatsPayload;
  material?: MaterialPayload;
  imageDataUrl?: string;
  question?: string;
  previousInteractionId?: string;
}

function isValidNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

function parseImageDataUrl(dataUrl: unknown): { mimeType: string; data: string } | null {
  if (typeof dataUrl !== 'string' || dataUrl.length > 4_000_000) return null;
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/ai/slice-advice', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as SliceAdviceBody;
    const question = typeof body.question === 'string' ? body.question.trim() : '';
    const prevId = typeof body.previousInteractionId === 'string' && body.previousInteractionId.length <= 256
      ? body.previousInteractionId
      : undefined;

    try {
      // Branch 1: Follow-up conversational fabrication Q&A
      if (question) {
        if (question.length > 1000) {
          res.status(400).json({ error: 'Question must be under 1000 characters.' });
          return;
        }

        const systemInstruction =
          'You are Slicer 3D CAM Advisor, an expert in 3D-to-2D laser cutting and CNC stacked panel fabrication. ' +
          'Give concise, practical answers (2-4 sentences) about slice axes, kerf compensation, holding tabs, interlocking joints, and sheet nesting.';

        const interaction = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: question,
          previous_interaction_id: prevId,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
          store: true,
        });

        res.json({
          answer: interaction.output_text?.trim() || 'No answer generated.',
          interactionId: interaction.id,
        });
        return;
      }

      // Branch 2: Initial geometry + optional 3D viewport visual analysis
      const stats = body.modelStats;
      if (
        !stats ||
        !stats.dimensions ||
        !isValidNumber(stats.dimensions.x) ||
        !isValidNumber(stats.dimensions.y) ||
        !isValidNumber(stats.dimensions.z) ||
        !isValidNumber(stats.volume) ||
        !isValidNumber(stats.triangleCount)
      ) {
        res.status(400).json({ error: 'Valid modelStats (dimensions, volume, triangleCount) are required.' });
        return;
      }

      const materialText = body.material && isValidNumber(body.material.width) && isValidNumber(body.material.length) && isValidNumber(body.material.thickness)
        ? `Stock sheet: ${body.material.width} x ${body.material.length} ${body.material.unit || 'mm'}, thickness ${body.material.thickness} ${body.material.unit || 'mm'}.`
        : '';

      const promptText = [
        'Analyze this 3D model for 3D-to-2D stacked laser/CNC fabrication:',
        `- Bounding Box: X=${stats.dimensions.x.toFixed(2)}, Y=${stats.dimensions.y.toFixed(2)}, Z=${stats.dimensions.z.toFixed(2)} mm`,
        `- Bounding Volume: ${stats.volume.toFixed(2)} mm³`,
        `- Triangle Count: ${Math.round(stats.triangleCount)}`,
        materialText,
        'Recommend:',
        '1. Best slicing axis ("x", "y", or "z") for structural integrity, layer surface detail, and minimal unsupported islands.',
        '2. Optimal slice count between 5 and 50 (factoring in sheet thickness if provided).',
        '3. A concise explanation.',
        '4. 2-3 short fabrication tips (e.g., kerf compensation, holding tabs for small layers, or interlocking mortise/tenon alignment).',
      ].filter(Boolean).join('\n');

      const parsedImage = parseImageDataUrl(body.imageDataUrl);
      const input = parsedImage
        ? [
            {
              type: 'image' as const,
              mime_type: parsedImage.mimeType,
              data: parsedImage.data,
            },
            {
              type: 'text' as const,
              text: `${promptText}\nAn image of the 3D viewport is attached—inspect overhangs, contours, and proportions visually.`,
            },
          ]
        : promptText;

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input,
        system_instruction:
          'You are Slicer 3D CAM Advisor, a precision laser cutting and CNC panel fabrication engineer. Return structured JSON matching the requested schema.',
        generation_config: { thinking_level: 'medium' },
        store: true,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              recommendedAxis: {
                type: 'string',
                enum: ['x', 'y', 'z'],
                description: 'Optimal slicing axis (x, y, or z).',
              },
              recommendedCount: {
                type: 'integer',
                description: 'Recommended number of slices between 5 and 50.',
              },
              explanation: {
                type: 'string',
                description: 'Clear 2-3 sentence rationale referencing geometry and visual features.',
              },
              fabricationTips: {
                type: 'array',
                items: { type: 'string' },
                description: '2-3 actionable laser/CNC tips (tabs, kerf, interlocking joints).',
              },
            },
            required: ['recommendedAxis', 'recommendedCount', 'explanation', 'fabricationTips'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Empty response from AI model.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        recommendedAxis?: string;
        recommendedCount?: number;
        explanation?: string;
        fabricationTips?: string[];
      };

      const axisLower = String(parsed.recommendedAxis || 'y').toLowerCase();
      const safeAxis = axisLower === 'x' || axisLower === 'y' || axisLower === 'z' ? axisLower : 'y';
      const safeCount = Math.max(5, Math.min(50, Math.round(Number(parsed.recommendedCount) || 20)));

      res.json({
        recommendedAxis: safeAxis,
        recommendedCount: safeCount,
        explanation: String(parsed.explanation || ''),
        fabricationTips: Array.isArray(parsed.fabricationTips) ? parsed.fabricationTips.slice(0, 4).map(String) : [],
        usedVisualContext: Boolean(parsedImage),
        interactionId: interaction.id,
      });
    } catch (err: unknown) {
      const apiErr = err as { status?: number; message?: string };
      const status = typeof apiErr?.status === 'number' ? apiErr.status : 500;
      let message = err instanceof Error ? err.message : 'Failed to analyze model.';
      if (status === 403 || status === 401) {
        message = 'Gemini API access was denied (403). Please check or select your API key in Settings > Secrets.';
      } else if (status === 429) {
        message = 'Gemini API rate limit or quota reached (429). Please retry shortly or check your API key tier in Settings > Secrets.';
      }
      console.error('AI slice advice error:', err);
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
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
    console.log(`Slicer 3D server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

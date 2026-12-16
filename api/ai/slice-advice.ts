import { GoogleGenAI } from '@google/genai';

interface VercelRequestLike {
  method?: string;
  body?: unknown;
  [Symbol.asyncIterator]?: () => AsyncIterator<Uint8Array | string>;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  json: (body: unknown) => void;
  setHeader?: (name: string, value: string) => void;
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

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(Object.assign(new Error('AI advisor request timed out. Please try again.'), { status: 504 }));
    }, ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function parseAdviceJson(rawText: string): {
  recommendedAxis?: string;
  recommendedCount?: number;
  explanation?: string;
  fabricationTips?: string[];
} {
  try {
    return JSON.parse(rawText);
  } catch {
    const match = rawText.match(/```json\s*([\s\S]*?)\s*```/) || rawText.match(/(\{[\s\S]*\})/);
    if (match) {
      return JSON.parse(match[1]);
    }
    throw new Error('AI returned an invalid JSON structure.');
  }
}

async function readBody(req: VercelRequestLike): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return req.body ? JSON.parse(req.body) : {};
    }
    return req.body;
  }
  if (typeof req[Symbol.asyncIterator] === 'function') {
    const chunks: Buffer[] = [];
    for await (const chunk of req as AsyncIterable<Uint8Array | string>) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks).toString('utf8').trim();
    return raw ? JSON.parse(raw) : {};
  }
  return {};
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  res.setHeader?.('Content-Type', 'application/json');

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in your deployment environment variables.',
      });
      return;
    }

    let rawBody: unknown;
    try {
      rawBody = await readBody(req);
    } catch {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }

    const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as SliceAdviceBody;
    const question = typeof body.question === 'string' ? body.question.trim() : '';
    const prevId =
      typeof body.previousInteractionId === 'string' && body.previousInteractionId.length <= 256
        ? body.previousInteractionId
        : undefined;

    const ai = new GoogleGenAI({ apiKey });

    if (question) {
      if (question.length > 1000) {
        res.status(400).json({ error: 'Question must be under 1000 characters.' });
        return;
      }

      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: question,
          previous_interaction_id: prevId,
          system_instruction:
            'You are Slicer Forge CAM Advisor, an expert in 3D-to-2D laser cutting and CNC stacked panel fabrication. ' +
            'Give concise, practical answers (2-4 sentences) about slice axes, kerf compensation, holding tabs, interlocking joints, and sheet nesting.',
          generation_config: { thinking_level: 'low' },
          store: true,
        }),
        25_000
      );

      res.status(200).json({
        answer: interaction.output_text?.trim() || 'No answer generated.',
        interactionId: interaction.id,
      });
      return;
    }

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

    const materialText =
      body.material &&
      isValidNumber(body.material.width) &&
      isValidNumber(body.material.length) &&
      isValidNumber(body.material.thickness)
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
    ]
      .filter(Boolean)
      .join('\n');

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

    const interaction = await withTimeout(
      ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input,
        system_instruction:
          'You are Slicer Forge CAM Advisor, a precision laser cutting and CNC panel fabrication engineer. Return structured JSON matching the requested schema.',
        generation_config: { thinking_level: 'low' },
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
      }),
      25_000
    );

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Empty response from AI model.' });
      return;
    }

    const parsed = parseAdviceJson(rawText);
    const axisLower = String(parsed.recommendedAxis || 'y').toLowerCase();
    const safeAxis = axisLower === 'x' || axisLower === 'y' || axisLower === 'z' ? axisLower : 'y';
    const safeCount = Math.max(5, Math.min(50, Math.round(Number(parsed.recommendedCount) || 20)));

    res.status(200).json({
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
    console.error('Vercel AI slice advice error:', err);
    res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
  }
}

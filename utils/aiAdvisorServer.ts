import { GoogleGenAI } from '@google/genai';

let cachedAi: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedAi || cachedApiKey !== apiKey) {
    cachedAi = new GoogleGenAI({ apiKey });
    cachedApiKey = apiKey;
  }
  return cachedAi;
}

export interface ModelStatsPayload {
  dimensions: { x: number; y: number; z: number };
  volume: number;
  triangleCount: number;
}

export interface MaterialPayload {
  width: number;
  length: number;
  thickness: number;
  unit: 'mm' | 'in';
}

export interface SliceAdviceBody {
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

export async function processSliceAdviceRequest(rawBody: unknown): Promise<{
  status: number;
  payload: Record<string, unknown>;
}> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      status: 503,
      payload: {
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in your environment settings.',
      },
    };
  }

  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as SliceAdviceBody;
  const question = typeof body.question === 'string' ? body.question.trim() : '';
  const prevId =
    typeof body.previousInteractionId === 'string' && body.previousInteractionId.length <= 256
      ? body.previousInteractionId
      : undefined;

  try {
    if (question) {
      if (question.length > 1000) {
        return { status: 400, payload: { error: 'Question must be under 1000 characters.' } };
      }

      const systemInstruction =
        'You are Slicer Forge CAM Advisor, an expert in 3D-to-2D laser cutting and CNC stacked panel fabrication. ' +
        'Give concise, practical answers (2-4 sentences) about slice axes, kerf compensation, holding tabs, interlocking joints, and sheet nesting.';

      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: question,
          previous_interaction_id: prevId,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
          store: true,
        }),
        25_000
      );

      return {
        status: 200,
        payload: {
          answer: interaction.output_text?.trim() || 'No answer generated.',
          interactionId: interaction.id,
        },
      };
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
      return {
        status: 400,
        payload: { error: 'Valid modelStats (dimensions, volume, triangleCount) are required.' },
      };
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
      return { status: 502, payload: { error: 'Empty response from AI model.' } };
    }

    const parsed = parseAdviceJson(rawText);

    const axisLower = String(parsed.recommendedAxis || 'y').toLowerCase();
    const safeAxis = axisLower === 'x' || axisLower === 'y' || axisLower === 'z' ? axisLower : 'y';
    const safeCount = Math.max(5, Math.min(50, Math.round(Number(parsed.recommendedCount) || 20)));

    return {
      status: 200,
      payload: {
        recommendedAxis: safeAxis,
        recommendedCount: safeCount,
        explanation: String(parsed.explanation || ''),
        fabricationTips: Array.isArray(parsed.fabricationTips) ? parsed.fabricationTips.slice(0, 4).map(String) : [],
        usedVisualContext: Boolean(parsedImage),
        interactionId: interaction.id,
      },
    };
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
    return { status: status >= 400 && status < 600 ? status : 500, payload: { error: message } };
  }
}

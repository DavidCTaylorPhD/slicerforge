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

  // --- Google Forms API Routes (Bearer Token Auth from Client) ---
  function extractBearerToken(req: Request): string | null {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string') return null;
    const match = /^Bearer\s+([A-Za-z0-9._~+/=-]{10,4096})$/.exec(authHeader.trim());
    return match ? match[1] : null;
  }

  function sanitizeFormId(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!/^[A-Za-z0-9_-]{5,128}$/.test(trimmed)) return null;
    return encodeURIComponent(trimmed);
  }

  app.post('/api/forms/create', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Missing or invalid Google authorization token.' });
      return;
    }

    const body = (req.body || {}) as {
      title?: unknown;
      description?: unknown;
      includeCamQuestions?: unknown;
    };

    const title =
      typeof body.title === 'string' && body.title.trim().length > 0
        ? body.title.trim().slice(0, 140)
        : 'Slicer 3D — Feedback & Feature Recommendations';
    const description =
      typeof body.description === 'string' && body.description.trim().length > 0
        ? body.description.trim().slice(0, 1000)
        : 'Help shape Slicer 3D! Share how the 3D-to-2D slicer, nesting engine, holding tabs, and interlocking joints worked for your fabrication projects, plus any features you want next.';
    const includeCamQuestions = body.includeCamQuestions !== false;

    try {
      // 1. Create the blank Google Form
      const createRes = await fetch('https://forms.googleapis.com/v1/forms', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          info: {
            title,
            documentTitle: title,
          },
        }),
      });

      const createdData = (await createRes.json().catch(() => ({}))) as {
        formId?: string;
        responderUri?: string;
        error?: { message?: string; status?: string };
      };

      if (!createRes.ok || !createdData.formId) {
        res.status(createRes.status || 500).json({
          error: createdData.error?.message || 'Failed to create Google Form.',
        });
        return;
      }

      const safeFormId = sanitizeFormId(createdData.formId);
      if (!safeFormId) {
        res.status(502).json({ error: 'Received invalid formId from Google Forms API.' });
        return;
      }

      // 2. Populate description and feedback/recommendation questions via batchUpdate
      const requests: unknown[] = [
        {
          updateFormInfo: {
            info: { description },
            updateMask: 'description',
          },
        },
        {
          createItem: {
            item: {
              title: 'How satisfied are you with Slicer 3D overall?',
              questionItem: {
                question: {
                  required: true,
                  scaleQuestion: {
                    low: 1,
                    high: 5,
                    lowLabel: 'Needs work',
                    highLabel: 'Love it',
                  },
                },
              },
            },
            location: { index: 0 },
          },
        },
        {
          createItem: {
            item: {
              title: 'Which Slicer 3D feature did you use most?',
              questionItem: {
                question: {
                  required: false,
                  choiceQuestion: {
                    type: 'CHECKBOX',
                    options: [
                      { value: '3D-to-2D Planar Slicing' },
                      { value: '2D Auto-Nesting Optimizer' },
                      { value: 'Holding Tabs & Bridges' },
                      { value: '3D Interlocking Joints (Mortise / Cross-Lap / Finger)' },
                      { value: 'AI Slice Advisor' },
                      { value: 'SVG / DXF / PDF CAM Export' },
                    ],
                  },
                },
              },
            },
            location: { index: 1 },
          },
        },
      ];

      let nextIndex = 2;
      if (includeCamQuestions) {
        requests.push({
          createItem: {
            item: {
              title: 'What fabrication machine & material did you test? (e.g., Glowforge 3mm Birch, CNC 6mm MDF)',
              questionItem: {
                question: {
                  required: false,
                  textQuestion: { paragraph: false },
                },
              },
            },
            location: { index: nextIndex++ },
          },
        });
      }

      requests.push(
        {
          createItem: {
            item: {
              title: 'What worked well, or did you run into any bugs or fit issues?',
              questionItem: {
                question: {
                  required: false,
                  textQuestion: { paragraph: true },
                },
              },
            },
            location: { index: nextIndex++ },
          },
        },
        {
          createItem: {
            item: {
              title: 'What new features or improvements do you recommend for Slicer 3D?',
              questionItem: {
                question: {
                  required: true,
                  textQuestion: { paragraph: true },
                },
              },
            },
            location: { index: nextIndex++ },
          },
        }
      );

      const batchRes = await fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}:batchUpdate`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          includeFormInResponse: true,
          requests,
        }),
      });

      const batchData = (await batchRes.json().catch(() => ({}))) as {
        form?: { formId?: string; responderUri?: string; info?: { title?: string; description?: string }; items?: unknown[] };
        error?: { message?: string };
      };

      if (!batchRes.ok) {
        res.status(batchRes.status || 500).json({
          error: batchData.error?.message || 'Created form, but failed to add feedback questions.',
        });
        return;
      }

      // 3. Best-effort publish settings so the form immediately accepts responses
      let published = true;
      try {
        const pubRes = await fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}:setPublishSettings`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            publishSettings: {
              publishState: {
                isPublished: true,
                isAcceptingResponses: true,
              },
            },
          }),
        });
        if (!pubRes.ok) {
          published = false;
        }
      } catch {
        published = false;
      }

      const formId = batchData.form?.formId || createdData.formId;
      const responderUri =
        batchData.form?.responderUri ||
        createdData.responderUri ||
        `https://docs.google.com/forms/d/${encodeURIComponent(formId)}/viewform`;

      res.json({
        formId,
        title: batchData.form?.info?.title || title,
        description: batchData.form?.info?.description || description,
        responderUri,
        editUrl: `https://docs.google.com/forms/d/${encodeURIComponent(formId)}/edit`,
        published,
        questionCount: Math.max(0, (batchData.form?.items?.length || requests.length - 1)),
      });
    } catch (err: unknown) {
      console.error('Google Forms create error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to deploy Google Form.' });
    }
  });

  app.get('/api/forms/:formId', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Missing or invalid Google authorization token.' });
      return;
    }

    const safeFormId = sanitizeFormId(req.params.formId);
    if (!safeFormId) {
      res.status(400).json({ error: 'Invalid Google Form ID format.' });
      return;
    }

    try {
      const formRes = await fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const formData = (await formRes.json().catch(() => ({}))) as {
        formId?: string;
        responderUri?: string;
        info?: { title?: string; description?: string };
        items?: Array<{ itemId?: string; title?: string; questionItem?: { question?: { questionId?: string } } }>;
        error?: { message?: string };
      };

      if (!formRes.ok) {
        res.status(formRes.status || 500).json({
          error: formData.error?.message || 'Failed to load Google Form.',
        });
        return;
      }

      const formId = formData.formId || decodeURIComponent(safeFormId);
      res.json({
        formId,
        title: formData.info?.title || 'Untitled Form',
        description: formData.info?.description || '',
        responderUri:
          formData.responderUri || `https://docs.google.com/forms/d/${encodeURIComponent(formId)}/viewform`,
        editUrl: `https://docs.google.com/forms/d/${encodeURIComponent(formId)}/edit`,
        items: formData.items || [],
      });
    } catch (err: unknown) {
      console.error('Google Forms fetch error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch Google Form.' });
    }
  });

  app.get('/api/forms/:formId/responses', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Missing or invalid Google authorization token.' });
      return;
    }

    const safeFormId = sanitizeFormId(req.params.formId);
    if (!safeFormId) {
      res.status(400).json({ error: 'Invalid Google Form ID format.' });
      return;
    }

    try {
      const [formRes, respRes] = await Promise.all([
        fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}/responses`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      const formData = (await formRes.json().catch(() => ({}))) as {
        items?: Array<{ title?: string; questionItem?: { question?: { questionId?: string } } }>;
        error?: { message?: string };
      };
      const respData = (await respRes.json().catch(() => ({}))) as {
        responses?: Array<{
          responseId?: string;
          createTime?: string;
          lastSubmittedTime?: string;
          answers?: Record<
            string,
            {
              questionId?: string;
              textAnswers?: { answers?: Array<{ value?: string }> };
            }
          >;
        }>;
        error?: { message?: string };
      };

      if (!respRes.ok) {
        res.status(respRes.status || 500).json({
          error: respData.error?.message || 'Failed to read Google Form responses.',
        });
        return;
      }

      const questionTitleMap = new Map<string, string>();
      (formData.items || []).forEach((item) => {
        const qId = item.questionItem?.question?.questionId;
        if (qId && item.title) {
          questionTitleMap.set(qId, item.title);
        }
      });

      const formatted = (respData.responses || []).map((r) => {
        const qa = Object.entries(r.answers || {}).map(([qId, ans]) => ({
          questionId: qId,
          question: questionTitleMap.get(qId) || 'Question',
          values: (ans.textAnswers?.answers || []).map((a) => a.value || '').filter(Boolean),
        }));
        return {
          responseId: r.responseId || '',
          submittedAt: r.lastSubmittedTime || r.createTime || '',
          answers: qa,
        };
      });

      res.json({ responses: formatted });
    } catch (err: unknown) {
      console.error('Google Forms responses error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch form responses.' });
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

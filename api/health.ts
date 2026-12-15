interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  json: (body: unknown) => void;
}

export default function handler(_req: unknown, res: VercelResponseLike) {
  res.status(200).json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY) });
}

import React, { useState } from 'react';
import { Loader2, Sparkles, AlertCircle, Send, Eye, CheckCircle2 } from 'lucide-react';
import { ModelStats, Axis, MaterialSettings } from '../types';

interface AIAssistantProps {
  modelStats: ModelStats | null;
  material?: MaterialSettings;
  onSuggestParams: (axis: Axis, count: number) => void;
}

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export const AIAssistant: React.FC<AIAssistantProps> = ({ modelStats, material, onSuggestParams }) => {
  const [loading, setLoading] = useState(false);
  const [advice, setAdvice] = useState<string | null>(null);
  const [tips, setTips] = useState<string[]>([]);
  const [usedVisual, setUsedVisual] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [interactionId, setInteractionId] = useState<string | undefined>(undefined);
  const [followUpInput, setFollowUpInput] = useState('');
  const [followUpLoading, setFollowUpLoading] = useState(false);
  const [chatTurns, setChatTurns] = useState<ChatTurn[]>([]);

  const parseApiResponse = async (res: Response): Promise<Record<string, any>> => {
    const rawText = await res.text();
    let data: Record<string, any> = {};
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        const snippet = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
        throw new Error(
          res.ok
            ? 'Received an unexpected non-JSON response from the AI service.'
            : `AI service error (${res.status}): ${snippet || 'Server error occurred.'}`
        );
      }
    }
    if (!res.ok) {
      throw new Error(typeof data.error === 'string' && data.error ? data.error : `AI request failed (${res.status}).`);
    }
    return data;
  };

  const captureViewportSnapshot = (): string | undefined => {
    try {
      const canvas = document.querySelector('[data-slicer-3d-canvas="true"] canvas') as HTMLCanvasElement | null;
      if (!canvas) return undefined;
      // Keep payload lightweight for fast serverless processing
      const maxDim = 512;
      const scale = Math.min(1, maxDim / Math.max(canvas.width || 1, canvas.height || 1));
      const w = Math.max(1, Math.round(canvas.width * scale));
      const h = Math.max(1, Math.round(canvas.height * scale));
      const offscreen = document.createElement('canvas');
      offscreen.width = w;
      offscreen.height = h;
      const ctx = offscreen.getContext('2d');
      if (!ctx) return undefined;
      ctx.drawImage(canvas, 0, 0, w, h);
      return offscreen.toDataURL('image/jpeg', 0.72);
    } catch {
      return undefined;
    }
  };

  const handleAnalyze = async () => {
    if (!modelStats) return;

    setLoading(true);
    setError(null);
    setChatTurns([]);

    try {
      const imageDataUrl = captureViewportSnapshot();

      const res = await fetch('/api/ai/slice-advice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modelStats,
          material,
          imageDataUrl,
        }),
      });

      const data = await parseApiResponse(res);

      setAdvice(data.explanation || null);
      setTips(Array.isArray(data.fabricationTips) ? data.fabricationTips : []);
      setUsedVisual(Boolean(data.usedVisualContext));
      setInteractionId(data.interactionId);

      if (data.recommendedAxis && data.recommendedCount) {
        onSuggestParams(
          String(data.recommendedAxis).toLowerCase() as Axis,
          Math.round(Number(data.recommendedCount))
        );
      }
    } catch (e: unknown) {
      console.error(e);
      setError(e instanceof Error ? e.message : 'Failed to analyze model. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = followUpInput.trim();
    if (!q || followUpLoading) return;

    setFollowUpLoading(true);
    setError(null);
    setChatTurns((prev) => [...prev, { role: 'user', text: q }]);
    setFollowUpInput('');

    try {
      const res = await fetch('/api/ai/slice-advice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          previousInteractionId: interactionId,
        }),
      });

      const data = await parseApiResponse(res);

      if (data.interactionId) setInteractionId(data.interactionId);
      setChatTurns((prev) => [...prev, { role: 'assistant', text: data.answer || '' }]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not get response.');
    } finally {
      setFollowUpLoading(false);
    }
  };

  return (
    <div className="p-4 bg-slate-800 rounded-lg border border-indigo-500/30 mt-4">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center space-x-2">
          <Sparkles className="w-5 h-5 text-indigo-400" />
          <h3 className="text-md font-semibold text-indigo-100">AI Slice Advisor</h3>
        </div>
        {usedVisual && (
          <span className="flex items-center text-[10px] font-medium text-emerald-300 bg-emerald-950/60 border border-emerald-700/50 px-2 py-0.5 rounded-full">
            <Eye className="w-3 h-3 mr-1" />
            3D Vision
          </span>
        )}
      </div>

      {!modelStats ? (
        <p className="text-sm text-slate-400">Load a model to enable AI geometry & visual analysis.</p>
      ) : (
        <>
          <p className="text-xs text-slate-400 mb-3">
            Optimized slicing & CAM advice powered by Gemini 4 Hydrogen with 3D viewport inspection.
          </p>

          {advice && (
            <div className="mb-3 p-3 bg-indigo-900/20 border border-indigo-500/20 rounded-lg text-xs text-indigo-100 space-y-2">
              <p className="leading-relaxed">{advice}</p>
              {tips.length > 0 && (
                <ul className="space-y-1 pt-2 border-t border-indigo-500/20 text-[11px] text-indigo-200/90">
                  {tips.map((tip, idx) => (
                    <li key={idx} className="flex items-start space-x-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400 flex-shrink-0 mt-0.5" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {chatTurns.length > 0 && (
            <div className="mb-3 space-y-2 max-h-40 overflow-y-auto pr-1">
              {chatTurns.map((turn, idx) => (
                <div
                  key={idx}
                  className={`p-2 rounded text-xs leading-relaxed ${
                    turn.role === 'user'
                      ? 'bg-slate-700/70 text-slate-100 ml-4'
                      : 'bg-indigo-950/50 border border-indigo-500/20 text-indigo-100 mr-2'
                  }`}
                >
                  {turn.text}
                </div>
              ))}
            </div>
          )}

          {error && (
            <div className="mb-3 p-3 bg-red-900/20 border border-red-500/20 rounded text-xs text-red-200 flex items-start">
              <AlertCircle className="w-4 h-4 mr-2 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            onClick={handleAnalyze}
            disabled={loading}
            className="w-full flex items-center justify-center py-2 px-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-md text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Inspecting 3D Geometry...
              </>
            ) : (
              'Analyze & Recommend'
            )}
          </button>

          {advice && (
            <form onSubmit={handleFollowUp} className="mt-2.5 flex items-center space-x-1.5">
              <input
                type="text"
                value={followUpInput}
                onChange={(e) => setFollowUpInput(e.target.value)}
                placeholder="Ask about kerf, tabs, or joints..."
                className="flex-1 bg-slate-900 border border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={followUpLoading || !followUpInput.trim()}
                className="p-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-md transition-colors"
                title="Ask follow-up question"
              >
                {followUpLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
};

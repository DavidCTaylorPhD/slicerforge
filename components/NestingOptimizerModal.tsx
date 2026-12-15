import React from 'react';
import { NestingSettings, NestingMetrics } from '../types';
import { 
  Boxes, 
  RotateCw, 
  Maximize2, 
  Sparkles, 
  Check, 
  Layers, 
  X, 
  TrendingUp, 
  Gauge, 
  Percent, 
  Sliders 
} from 'lucide-react';

interface NestingOptimizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: NestingSettings;
  onChangeSettings: (settings: NestingSettings) => void;
  onReNest: () => void;
  metrics?: NestingMetrics;
  unit?: 'mm' | 'in';
  isProcessing?: boolean;
}

export const NestingOptimizerModal: React.FC<NestingOptimizerModalProps> = ({
  isOpen,
  onClose,
  settings,
  onChangeSettings,
  onReNest,
  metrics,
  unit = 'mm',
  isProcessing = false
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden">
        
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-800/40">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-400">
              <Boxes className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                2D Nesting Engine (SVGNest / Deepnest)
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-950 text-indigo-300 border border-indigo-700">
                  {settings.engine === 'deepnest' ? 'Algorithmic DeepNest' : 'Guillotine'}
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Pack multiple vector parts tightly onto single stock sheets to minimize scrap waste
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          
          {/* Material Utilization & Efficiency Metrics */}
          {metrics && (
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-slate-800/60 border border-slate-700 p-3.5 rounded-xl text-center">
                <div className="flex items-center justify-center text-slate-400 text-xs mb-1">
                  <Percent className="w-3.5 h-3.5 mr-1 text-emerald-400" />
                  <span>Utilization</span>
                </div>
                <div className="text-xl font-bold font-mono text-emerald-400">
                  {metrics.utilizationPercent.toFixed(1)}%
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Sheet stock filled</div>
              </div>

              <div className="bg-slate-800/60 border border-slate-700 p-3.5 rounded-xl text-center">
                <div className="flex items-center justify-center text-slate-400 text-xs mb-1">
                  <Layers className="w-3.5 h-3.5 mr-1 text-indigo-400" />
                  <span>Sheets Needed</span>
                </div>
                <div className="text-xl font-bold font-mono text-white">
                  {metrics.sheetCount}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {metrics.savedSheetsCount > 0 ? `Saved ${metrics.savedSheetsCount} sheet(s)!` : 'Optimal layout'}
                </div>
              </div>

              <div className="bg-slate-800/60 border border-slate-700 p-3.5 rounded-xl text-center">
                <div className="flex items-center justify-center text-slate-400 text-xs mb-1">
                  <Boxes className="w-3.5 h-3.5 mr-1 text-cyan-400" />
                  <span>Total Parts</span>
                </div>
                <div className="text-xl font-bold font-mono text-white">
                  {metrics.placedParts} <span className="text-xs text-slate-400 font-normal">/ {metrics.totalParts}</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">100% nested</div>
              </div>
            </div>
          )}

          {/* Engine Selection */}
          <div className="space-y-3">
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
              Nesting Engine
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onChangeSettings({ ...settings, engine: 'deepnest' })}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  settings.engine === 'deepnest'
                    ? 'bg-indigo-950/50 border-indigo-500 shadow-md text-white'
                    : 'bg-slate-800/40 border-slate-700 text-slate-400 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-sm text-white">SVGNest / Deepnest</span>
                  {settings.engine === 'deepnest' && <Check className="w-4 h-4 text-indigo-400" />}
                </div>
                <p className="text-xs text-slate-400 leading-snug">
                  Multi-angle rotation search, interior cavity part-in-part nesting, and genetic multi-pass optimization.
                </p>
              </button>

              <button
                type="button"
                onClick={() => onChangeSettings({ ...settings, engine: 'guillotine' })}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  settings.engine === 'guillotine'
                    ? 'bg-indigo-950/50 border-indigo-500 shadow-md text-white'
                    : 'bg-slate-800/40 border-slate-700 text-slate-400 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-sm text-white">Standard Guillotine</span>
                  {settings.engine === 'guillotine' && <Check className="w-4 h-4 text-indigo-400" />}
                </div>
                <p className="text-xs text-slate-400 leading-snug">
                  Orthogonal edge-aligned packing for clean table saw or guillotine shearing cuts.
                </p>
              </button>
            </div>
          </div>

          {/* SVGNest Specific Capabilities */}
          <div className="space-y-4 pt-2 border-t border-slate-800">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center">
              <Sliders className="w-3.5 h-3.5 mr-1.5 text-indigo-400" />
              Algorithmic Packing Parameters
            </h3>

            {/* Rotational Granularity */}
            <div className="bg-slate-800/50 p-4 rounded-xl border border-slate-700 space-y-2">
              <div className="flex justify-between items-center text-xs">
                <span className="font-medium text-slate-200">Rotational Freedom</span>
                <span className="font-mono text-indigo-400 font-bold">
                  {settings.rotations === 8 ? '8 Angles (Every 45°)' : settings.rotations === 4 ? '4 Angles (Every 90°)' : '2 Angles (0° & 90°)'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[2, 4, 8].map((rot) => (
                  <button
                    key={rot}
                    type="button"
                    onClick={() => onChangeSettings({ ...settings, rotations: rot })}
                    className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-all ${
                      settings.rotations === rot
                        ? 'bg-indigo-600 text-white border-indigo-500'
                        : 'bg-slate-900/60 text-slate-400 border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    {rot === 2 ? '2-Way (0°/90°)' : rot === 4 ? '4-Way (90°)' : '8-Way (45°)'}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                More angles allow diagonal and irregular parts to nest tighter.
              </p>
            </div>

            {/* Part-in-Part Nesting Toggle */}
            <div className="bg-slate-800/50 p-4 rounded-xl border border-slate-700 flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-white mb-0.5">
                  Part-in-Part Nesting (Interior Cavity Packing)
                </div>
                <p className="text-[11px] text-slate-400 max-w-sm">
                  Packs smaller parts inside the hollow rings and interior cavities of larger parts, saving whole sheets!
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChangeSettings({ ...settings, partInPart: !settings.partInPart })}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                  settings.partInPart ? 'bg-indigo-600' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    settings.partInPart ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Part Spacing & Sheet Margin */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-800/50 p-3.5 rounded-xl border border-slate-700 space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-medium text-slate-300">Part Spacing</span>
                  <span className="font-mono text-indigo-400 font-bold">{settings.partSpacing} {unit}</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="12"
                  step="1"
                  value={settings.partSpacing}
                  onChange={(e) => onChangeSettings({ ...settings, partSpacing: Number(e.target.value) })}
                  className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                />
              </div>

              <div className="bg-slate-800/50 p-3.5 rounded-xl border border-slate-700 space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-medium text-slate-300">Sheet Margin</span>
                  <span className="font-mono text-indigo-400 font-bold">{settings.sheetMargin} {unit}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="20"
                  step="1"
                  value={settings.sheetMargin}
                  onChange={(e) => onChangeSettings({ ...settings, sheetMargin: Number(e.target.value) })}
                  className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                />
              </div>
            </div>

          </div>

        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-slate-800/50 border-t border-slate-800 flex justify-between items-center">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
          >
            Cancel
          </button>
          
          <button
            onClick={() => {
              onReNest();
              onClose();
            }}
            disabled={isProcessing}
            className="flex items-center space-x-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4 text-indigo-200" />
            <span>{isProcessing ? 'Optimizing...' : 'Run Nesting Optimization'}</span>
          </button>
        </div>

      </div>
    </div>
  );
};

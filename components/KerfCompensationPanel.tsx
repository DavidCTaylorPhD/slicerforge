import React from 'react';
import { 
  Scissors, 
  Disc, 
  Eye, 
  EyeOff, 
  Sparkles, 
  Check, 
  Info,
  Sliders,
  HelpCircle,
  X
} from 'lucide-react';
import { ToolCompensationSettings } from '../types';

interface KerfCompensationPanelProps {
  settings: ToolCompensationSettings;
  onChange: (settings: ToolCompensationSettings) => void;
  isOpen: boolean;
  onClose?: () => void;
  unit?: 'mm' | 'in';
}

interface ToolPreset {
  label: string;
  type: 'laser' | 'cnc';
  kerf: number;
  description: string;
}

const PRESETS: ToolPreset[] = [
  { label: 'CO₂ Laser (Fine)', type: 'laser', kerf: 0.15, description: 'Thin beam focus on paper, acrylic, veneer' },
  { label: 'Diode / Fiber Laser', type: 'laser', kerf: 0.20, description: 'Standard beam kerf on 3mm plywood / acrylic' },
  { label: 'CO₂ Laser (Coarse)', type: 'laser', kerf: 0.35, description: 'Thick stock (6mm+ MDF/wood) kerf' },
  { label: '1/16" CNC Bit', type: 'cnc', kerf: 1.588, description: 'Fine detail CNC endmill (1.59mm)' },
  { label: '1/8" CNC Bit', type: 'cnc', kerf: 3.175, description: 'Standard miniature CNC router bit (3.18mm)' },
  { label: '1/4" CNC Bit', type: 'cnc', kerf: 6.35, description: 'Standard heavy CNC router bit (6.35mm)' },
];

export const KerfCompensationPanel: React.FC<KerfCompensationPanelProps> = ({
  settings,
  onChange,
  isOpen,
  onClose,
  unit = 'mm'
}) => {
  if (!isOpen) return null;

  const handleToggleEnabled = (enabled: boolean) => {
    onChange({ ...settings, enabled });
  };

  const handleTypeChange = (toolType: 'laser' | 'cnc') => {
    const defaultKerf = toolType === 'laser' ? 0.20 : 3.175;
    onChange({ ...settings, toolType, kerfWidth: defaultKerf });
  };

  const handleKerfChange = (kerfWidth: number) => {
    onChange({ ...settings, kerfWidth: Math.max(0.01, kerfWidth) });
  };

  const handleModeChange = (offsetMode: 'smart' | 'outside' | 'inside' | 'center') => {
    onChange({ ...settings, offsetMode });
  };

  const handleToggleSwath = (showVisualSwath: boolean) => {
    onChange({ ...settings, showVisualSwath });
  };

  return (
    <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden w-full max-w-lg animate-fade-in flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-slate-800 flex justify-between items-center bg-slate-900/90">
        <div className="flex items-center space-x-2.5">
          <div className="p-2 rounded-lg bg-indigo-600/20 text-indigo-400 border border-indigo-500/30">
            <Disc className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white tracking-tight">Kerf & Bit Diameter Compensation</h3>
            <p className="text-[11px] text-slate-400">
              Offset toolpath to account for beam width or router cutter diameter.
            </p>
          </div>
        </div>

        {/* Master Switch */}
        <div className="flex items-center space-x-2">
          <span className="text-xs text-slate-400 font-medium">
            {settings.enabled ? 'Active' : 'Bypassed'}
          </span>
          <button
            onClick={() => handleToggleEnabled(!settings.enabled)}
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${
              settings.enabled ? 'bg-indigo-600' : 'bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                settings.enabled ? 'translate-x-5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      <div className="p-5 space-y-5 overflow-y-auto max-h-[65vh]">
        {/* Tool Category Selector */}
        <div>
          <label className="text-xs font-semibold text-slate-300 mb-2 block uppercase tracking-wider">
            Subtractive Tool Profile
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => handleTypeChange('laser')}
              className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center space-x-2 transition-all ${
                settings.toolType === 'laser'
                  ? 'bg-indigo-600/20 border-indigo-500 text-white shadow-sm'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-red-400"></span>
              <span>Laser Kerf (Beam Width)</span>
            </button>
            <button
              onClick={() => handleTypeChange('cnc')}
              className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center space-x-2 transition-all ${
                settings.toolType === 'cnc'
                  ? 'bg-indigo-600/20 border-indigo-500 text-white shadow-sm'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-amber-400"></span>
              <span>CNC Endmill (Bit Diameter)</span>
            </button>
          </div>
        </div>

        {/* Quick Presets */}
        <div>
          <div className="flex justify-between items-center mb-2">
            <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Standard Presets
            </label>
            <span className="text-[10px] text-slate-500">Quick selection</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {PRESETS.filter(p => p.type === settings.toolType).map(preset => (
              <button
                key={preset.label}
                onClick={() => handleKerfChange(preset.kerf)}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  Math.abs(settings.kerfWidth - preset.kerf) < 0.005
                    ? 'bg-indigo-950/40 border-indigo-500 text-indigo-100 ring-1 ring-indigo-500'
                    : 'bg-slate-800/80 border-slate-700/80 text-slate-300 hover:border-slate-600'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold">{preset.label}</span>
                  <span className="text-[11px] font-mono text-indigo-400 font-semibold">{preset.kerf} mm</span>
                </div>
                <p className="text-[10px] text-slate-400 mt-0.5 truncate">{preset.description}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Diameter / Kerf Width Slider & Input */}
        <div>
          <div className="flex justify-between items-center mb-2">
            <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              {settings.toolType === 'laser' ? 'Laser Kerf Width' : 'Endmill Cutter Diameter'}
            </label>
            <div className="flex items-center space-x-1 bg-slate-800 border border-slate-700 rounded px-2 py-0.5">
              <input
                type="number"
                step={settings.toolType === 'laser' ? '0.01' : '0.1'}
                min="0.01"
                max="25"
                value={settings.kerfWidth}
                onChange={(e) => handleKerfChange(parseFloat(e.target.value) || 0.1)}
                className="w-16 bg-transparent text-xs font-mono font-bold text-white text-right focus:outline-none"
              />
              <span className="text-[11px] text-slate-400">mm</span>
            </div>
          </div>

          <input
            type="range"
            min={settings.toolType === 'laser' ? '0.05' : '0.5'}
            max={settings.toolType === 'laser' ? '1.0' : '12.7'}
            step={settings.toolType === 'laser' ? '0.01' : '0.1'}
            value={settings.kerfWidth}
            onChange={(e) => handleKerfChange(parseFloat(e.target.value))}
            className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
          />
        </div>

        {/* Offset Compensation Mode */}
        <div>
          <label className="text-xs font-semibold text-slate-300 mb-2 block uppercase tracking-wider">
            Toolpath Offset Direction
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => handleModeChange('smart')}
              className={`p-2.5 rounded-xl border text-left transition-all ${
                settings.offsetMode === 'smart'
                  ? 'bg-indigo-600/20 border-indigo-500 text-white'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
              }`}
            >
              <div className="text-xs font-bold text-indigo-300">Smart CAM (Auto)</div>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Outside for exterior profile, Inside for interior holes.
              </p>
            </button>

            <button
              onClick={() => handleModeChange('outside')}
              className={`p-2.5 rounded-xl border text-left transition-all ${
                settings.offsetMode === 'outside'
                  ? 'bg-indigo-600/20 border-indigo-500 text-white'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
              }`}
            >
              <div className="text-xs font-bold text-slate-200">Outside Only</div>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Offset outward everywhere (prevents undersized outer parts).
              </p>
            </button>

            <button
              onClick={() => handleModeChange('inside')}
              className={`p-2.5 rounded-xl border text-left transition-all ${
                settings.offsetMode === 'inside'
                  ? 'bg-indigo-600/20 border-indigo-500 text-white'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
              }`}
            >
              <div className="text-xs font-bold text-slate-200">Inside Only</div>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Offset inward everywhere (tightens interior slots).
              </p>
            </button>

            <button
              onClick={() => handleModeChange('center')}
              className={`p-2.5 rounded-xl border text-left transition-all ${
                settings.offsetMode === 'center'
                  ? 'bg-indigo-600/20 border-indigo-500 text-white'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
              }`}
            >
              <div className="text-xs font-bold text-slate-200">Center (On Line)</div>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Zero offset compensation (cutter centered on vector).
              </p>
            </button>
          </div>
        </div>

        {/* Visual Swath Outline Toggle */}
        <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700 flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <Eye className="w-4 h-4 text-indigo-400" />
            <div>
              <span className="text-xs font-bold text-slate-200 block">
                Visual Swath & Tool Footprint
              </span>
              <p className="text-[10px] text-slate-400">
                Displays a faint translucent outline on the 2D canvas showing material removed.
              </p>
            </div>
          </div>
          <button
            onClick={() => handleToggleSwath(!settings.showVisualSwath)}
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${
              settings.showVisualSwath ? 'bg-indigo-600' : 'bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                settings.showVisualSwath ? 'translate-x-5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Subtractive Rule Tip */}
        <div className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-800/40 text-xs text-indigo-200 flex items-start space-x-2">
          <Info className="w-4 h-4 text-indigo-400 flex-shrink-0 mt-0.5" />
          <p className="leading-relaxed text-[11px]">
            <strong>Precision Fit Tip:</strong> With Smart CAM offset enabled, 3mm interlocking finger joints and dowel holes will mate tightly without wobble or slop.
          </p>
        </div>
      </div>

      {/* Footer */}
      <div className="p-4 bg-slate-850 border-t border-slate-800 flex justify-end">
        {onClose && (
          <button
            onClick={onClose}
            className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-medium transition-colors"
          >
            Apply Compensation
          </button>
        )}
      </div>
    </div>
  );
};

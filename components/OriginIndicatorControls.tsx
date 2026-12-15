import React from 'react';
import { 
  Crosshair, 
  Shield, 
  MapPin, 
  Check, 
  AlertTriangle,
  Move,
  Info
} from 'lucide-react';
import { MachineOrigin } from '../types';

interface OriginIndicatorControlsProps {
  origin: MachineOrigin;
  onChangeOrigin: (origin: MachineOrigin) => void;
  showOriginCrosshair: boolean;
  onToggleCrosshair: (show: boolean) => void;
  stockMargin: number;
  onChangeMargin: (margin: number) => void;
  showSafeZone: boolean;
  onToggleSafeZone: (show: boolean) => void;
  unit?: 'mm' | 'in';
}

export const ORIGIN_CONFIGS: { id: MachineOrigin; label: string; sub: string; xPos: string; yPos: string }[] = [
  { id: 'top-left', label: 'Top-Left', sub: 'Standard Laser Bed (Glowforge, Ruida, LightBurn)', xPos: 'left', yPos: 'top' },
  { id: 'bottom-left', label: 'Bottom-Left', sub: 'Standard CNC Router / G-code Cartesian (0,0)', xPos: 'left', yPos: 'bottom' },
  { id: 'center', label: 'Center', sub: 'Stock Workpiece Center Zero (Billet / Round stock)', xPos: 'center', yPos: 'center' },
  { id: 'top-right', label: 'Top-Right', sub: 'Reverse Laser / Japanese CNC standard', xPos: 'right', yPos: 'top' },
  { id: 'bottom-right', label: 'Bottom-Right', sub: 'Alternate Corner Datum', xPos: 'right', yPos: 'bottom' },
];

export const OriginIndicatorControls: React.FC<OriginIndicatorControlsProps> = ({
  origin,
  onChangeOrigin,
  showOriginCrosshair,
  onToggleCrosshair,
  stockMargin,
  onChangeMargin,
  showSafeZone,
  onToggleSafeZone,
  unit = 'mm'
}) => {
  return (
    <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl p-5 w-full max-w-md animate-fade-in flex flex-col space-y-4">
      {/* Header */}
      <div className="flex items-center space-x-2.5 pb-3 border-b border-slate-800">
        <div className="p-2 rounded-lg bg-emerald-600/20 text-emerald-400 border border-emerald-500/30">
          <Crosshair className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-white tracking-tight">Material Origin & Machine Zero</h3>
          <p className="text-[11px] text-slate-400">
            Set physical (0, 0) datum point to prevent workpiece collisions.
          </p>
        </div>
      </div>

      {/* Visual Origin Grid Matrix */}
      <div>
        <label className="text-xs font-semibold text-slate-300 mb-2 block uppercase tracking-wider">
          Machine Zero Datum (0, 0)
        </label>
        
        <div className="grid grid-cols-3 gap-2 bg-slate-950 p-2.5 rounded-xl border border-slate-800">
          {/* Top Left */}
          <button
            onClick={() => onChangeOrigin('top-left')}
            className={`p-2.5 rounded-lg border text-left transition-all relative ${
              origin === 'top-left'
                ? 'bg-emerald-950/50 border-emerald-500 text-emerald-200 ring-1 ring-emerald-500'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
            }`}
          >
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 mb-1"></div>
            <div className="text-[11px] font-bold">Top-Left</div>
            <div className="text-[9px] text-slate-500 truncate">Laser Bed</div>
          </button>

          {/* Top Center (Spacer / inactive) */}
          <div className="p-2.5 rounded-lg border border-dashed border-slate-800/60 flex items-center justify-center opacity-30 text-[10px] text-slate-600">
            Top Edge
          </div>

          {/* Top Right */}
          <button
            onClick={() => onChangeOrigin('top-right')}
            className={`p-2.5 rounded-lg border text-left transition-all ${
              origin === 'top-right'
                ? 'bg-emerald-950/50 border-emerald-500 text-emerald-200 ring-1 ring-emerald-500'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
            }`}
          >
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 mb-1 ml-auto"></div>
            <div className="text-[11px] font-bold text-right">Top-Right</div>
            <div className="text-[9px] text-slate-500 truncate text-right">Corner</div>
          </button>

          {/* Center Left (Spacer / inactive) */}
          <div className="p-2.5 rounded-lg border border-dashed border-slate-800/60 flex items-center justify-center opacity-30 text-[10px] text-slate-600">
            Left Edge
          </div>

          {/* Center Zero */}
          <button
            onClick={() => onChangeOrigin('center')}
            className={`p-2.5 rounded-lg border text-center transition-all ${
              origin === 'center'
                ? 'bg-emerald-950/50 border-emerald-500 text-emerald-200 ring-1 ring-emerald-500'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
            }`}
          >
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 mx-auto mb-1"></div>
            <div className="text-[11px] font-bold">Center</div>
            <div className="text-[9px] text-slate-500 truncate">Workpiece 0</div>
          </button>

          {/* Center Right (Spacer / inactive) */}
          <div className="p-2.5 rounded-lg border border-dashed border-slate-800/60 flex items-center justify-center opacity-30 text-[10px] text-slate-600">
            Right Edge
          </div>

          {/* Bottom Left */}
          <button
            onClick={() => onChangeOrigin('bottom-left')}
            className={`p-2.5 rounded-lg border text-left transition-all ${
              origin === 'bottom-left'
                ? 'bg-emerald-950/50 border-emerald-500 text-emerald-200 ring-1 ring-emerald-500'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
            }`}
          >
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 mb-1"></div>
            <div className="text-[11px] font-bold">Bottom-Left</div>
            <div className="text-[9px] text-slate-500 truncate">CNC Router</div>
          </button>

          {/* Bottom Center (Spacer / inactive) */}
          <div className="p-2.5 rounded-lg border border-dashed border-slate-800/60 flex items-center justify-center opacity-30 text-[10px] text-slate-600">
            Bottom Edge
          </div>

          {/* Bottom Right */}
          <button
            onClick={() => onChangeOrigin('bottom-right')}
            className={`p-2.5 rounded-lg border text-left transition-all ${
              origin === 'bottom-right'
                ? 'bg-emerald-950/50 border-emerald-500 text-emerald-200 ring-1 ring-emerald-500'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
            }`}
          >
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 mb-1 ml-auto"></div>
            <div className="text-[11px] font-bold text-right">Bottom-Right</div>
            <div className="text-[9px] text-slate-500 truncate text-right">Corner</div>
          </button>
        </div>
      </div>

      {/* Toggles & Options */}
      <div className="space-y-2.5 pt-1">
        {/* Machine Zero Crosshair Display */}
        <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700 flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <Crosshair className="w-4 h-4 text-emerald-400" />
            <div>
              <span className="text-xs font-bold text-slate-200 block">
                Glowing Machine Zero Crosshair
              </span>
              <p className="text-[10px] text-slate-400">
                Shows unmistakable (0,0) target reticle with +X/+Y axis arrows.
              </p>
            </div>
          </div>
          <button
            onClick={() => onToggleCrosshair(!showOriginCrosshair)}
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${
              showOriginCrosshair ? 'bg-emerald-600' : 'bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                showOriginCrosshair ? 'translate-x-5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Stock Edge Clamp Margin / Safe Zone */}
        <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700 flex flex-col space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2.5">
              <Shield className="w-4 h-4 text-indigo-400" />
              <div>
                <span className="text-xs font-bold text-slate-200 block">
                  Stock Margin & Safe Zone
                </span>
                <p className="text-[10px] text-slate-400">
                  Clamp clearance border on virtual stock bed.
                </p>
              </div>
            </div>
            <button
              onClick={() => onToggleSafeZone(!showSafeZone)}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${
                showSafeZone ? 'bg-indigo-600' : 'bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                  showSafeZone ? 'translate-x-5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {showSafeZone && (
            <div className="flex items-center justify-between pt-1 border-t border-slate-700/60">
              <span className="text-[11px] text-slate-400">Border Margin:</span>
              <div className="flex items-center space-x-1 bg-slate-800 border border-slate-700 rounded px-2 py-0.5">
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="1"
                  value={stockMargin}
                  onChange={(e) => onChangeMargin(Math.max(0, parseFloat(e.target.value) || 0))}
                  className="w-12 bg-transparent text-xs font-mono font-bold text-white text-right focus:outline-none"
                />
                <span className="text-[11px] text-slate-400">{unit}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Safety Notice */}
      <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-800/40 text-xs text-emerald-200 flex items-start space-x-2">
        <Info className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
        <p className="leading-relaxed text-[11px]">
          Always verify that your CNC router or laser cutter controller (GRBL, Mach3, Ruida) matches this datum point before sending cut jobs.
        </p>
      </div>
    </div>
  );
};

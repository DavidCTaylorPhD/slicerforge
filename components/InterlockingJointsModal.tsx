import React from 'react';
import { JointConfig, JointType } from '../types';
import { 
  Puzzle, 
  Sparkles, 
  Check, 
  X, 
  Sliders, 
  Info, 
  ShieldCheck, 
  Boxes 
} from 'lucide-react';

interface InterlockingJointsModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: JointConfig;
  onChangeConfig: (config: JointConfig) => void;
  onApplyJoints: () => void;
  isProcessing?: boolean;
  unit?: 'mm' | 'in';
  materialThickness?: number;
}

export const InterlockingJointsModal: React.FC<InterlockingJointsModalProps> = ({
  isOpen,
  onClose,
  config,
  onChangeConfig,
  onApplyJoints,
  isProcessing = false,
  unit = 'mm',
  materialThickness = 3
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden">
        
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-800/40">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
              <Puzzle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                Automatic 3D Interlocking Joints
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                  config.enabled ? 'bg-amber-950 text-amber-300 border border-amber-700' : 'bg-slate-800 text-slate-400'
                }`}>
                  {config.enabled ? 'Active' : 'Disabled'}
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Mortise & tenon registration keys enable flat cut slices to interlock into sturdy 3D objects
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
          
          {/* Master Toggle */}
          <div className="bg-slate-800/60 p-4 rounded-xl border border-slate-700 flex items-center justify-between">
            <div>
              <div className="text-sm font-bold text-white">
                Enable Interlocking Joint Generation
              </div>
              <p className="text-xs text-slate-400">
                Automatically carves alignment mortises into slices and fabricates interlocking tenon keys.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChangeConfig({ ...config, enabled: !config.enabled })}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                config.enabled ? 'bg-amber-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  config.enabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Joint Architecture Type */}
          <div className="space-y-3">
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
              Joint Architecture
            </label>
            <div className="grid grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, jointType: 'mortise-tenon' })}
                className={`p-3 rounded-xl border text-left transition-all ${
                  config.jointType === 'mortise-tenon'
                    ? 'bg-amber-950/40 border-amber-500 text-white shadow-md'
                    : 'bg-slate-800/40 border-slate-700 text-slate-400 hover:border-slate-600'
                }`}
              >
                <div className="font-bold text-xs mb-1 text-white">Mortise & Tenon</div>
                <div className="text-[10px] text-slate-400 leading-snug">
                  Internal through-slots with precision alignment keys for stacked panels.
                </div>
              </button>

              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, jointType: 'finger-joint' })}
                className={`p-3 rounded-xl border text-left transition-all ${
                  config.jointType === 'finger-joint'
                    ? 'bg-amber-950/40 border-amber-500 text-white shadow-md'
                    : 'bg-slate-800/40 border-slate-700 text-slate-400 hover:border-slate-600'
                }`}
              >
                <div className="font-bold text-xs mb-1 text-white">Edge Finger-Joint</div>
                <div className="text-[10px] text-slate-400 leading-snug">
                  Alternating box combs along edges for 90° panel corner assembly.
                </div>
              </button>

              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, jointType: 'cross-lap' })}
                className={`p-3 rounded-xl border text-left transition-all ${
                  config.jointType === 'cross-lap'
                    ? 'bg-amber-950/40 border-amber-500 text-white shadow-md'
                    : 'bg-slate-800/40 border-slate-700 text-slate-400 hover:border-slate-600'
                }`}
              >
                <div className="font-bold text-xs mb-1 text-white">Half-Lap Waffle</div>
                <div className="text-[10px] text-slate-400 leading-snug">
                  50% deep slots for bi-directional intersecting grid structures.
                </div>
              </button>
            </div>
          </div>

          {/* Joint Parameters */}
          <div className="space-y-4 pt-2 border-t border-slate-800">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center">
              <Sliders className="w-3.5 h-3.5 mr-1.5 text-amber-400" />
              Slot & Tenon Dimensions
            </h3>

            <div className="grid grid-cols-2 gap-4">
              {/* Slot Width (Stock Thickness) */}
              <div className="bg-slate-800/50 p-3.5 rounded-xl border border-slate-700 space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-medium text-slate-300">Slot Width</span>
                  <span className="font-mono text-amber-400 font-bold">{config.tabWidth} {unit}</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="15"
                  step="0.5"
                  value={config.tabWidth}
                  onChange={(e) => onChangeConfig({ ...config, tabWidth: Number(e.target.value) })}
                  className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-500"
                />
                <span className="text-[10px] text-slate-400">
                  Matches stock thickness ({materialThickness} {unit})
                </span>
              </div>

              {/* Slot Length */}
              <div className="bg-slate-800/50 p-3.5 rounded-xl border border-slate-700 space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-medium text-slate-300">Slot Length</span>
                  <span className="font-mono text-amber-400 font-bold">{config.tabLength} {unit}</span>
                </div>
                <input
                  type="range"
                  min="4"
                  max="30"
                  step="1"
                  value={config.tabLength}
                  onChange={(e) => onChangeConfig({ ...config, tabLength: Number(e.target.value) })}
                  className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-500"
                />
                <span className="text-[10px] text-slate-400">Length of interlocking key</span>
              </div>

              {/* Slots Per Slice */}
              <div className="bg-slate-800/50 p-3.5 rounded-xl border border-slate-700 space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-medium text-slate-300">Slots Per Panel</span>
                  <span className="font-mono text-amber-400 font-bold">{config.slotCount} pins</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="4"
                  step="1"
                  value={config.slotCount}
                  onChange={(e) => onChangeConfig({ ...config, slotCount: Number(e.target.value) })}
                  className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-500"
                />
                <span className="text-[10px] text-slate-400">1 to 4 registration points</span>
              </div>

              {/* Fit Clearance (Kerf allowance) */}
              <div className="bg-slate-800/50 p-3.5 rounded-xl border border-slate-700 space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-medium text-slate-300">Fit Clearance</span>
                  <span className="font-mono text-amber-400 font-bold">{config.clearance.toFixed(2)} {unit}</span>
                </div>
                <input
                  type="range"
                  min="0.05"
                  max="0.5"
                  step="0.05"
                  value={config.clearance}
                  onChange={(e) => onChangeConfig({ ...config, clearance: Number(e.target.value) })}
                  className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-500"
                />
                <span className="text-[10px] text-slate-400">Friction press-fit offset</span>
              </div>
            </div>

            {/* Poka-Yoke Asymmetric Keying */}
            <div className="bg-slate-800/50 p-4 rounded-xl border border-slate-700 flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-white mb-0.5 flex items-center">
                  <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-emerald-400" />
                  Poka-Yoke Orientation Keying
                </div>
                <p className="text-[11px] text-slate-400 max-w-sm">
                  Offsets one slot slightly so panels cannot be assembled backwards or upside-down.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, orientationKey: !config.orientationKey })}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                  config.orientationKey ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    config.orientationKey ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Generate Mating Tenons on Cutting Sheet */}
            <div className="bg-slate-800/50 p-4 rounded-xl border border-slate-700 flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-white mb-0.5 flex items-center">
                  <Boxes className="w-3.5 h-3.5 mr-1.5 text-amber-400" />
                  Cut Mating Tenon Keys on Sheet
                </div>
                <p className="text-[11px] text-slate-400 max-w-sm">
                  Automatically nests the interlocking wooden/acrylic dowel pins onto the stock sheet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, generateKeysOnSheet: !config.generateKeysOnSheet })}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                  config.generateKeysOnSheet ? 'bg-amber-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    config.generateKeysOnSheet ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* CNC Dogbone Corner Relief */}
            <div className="bg-slate-800/50 p-4 rounded-xl border border-slate-700 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-white mb-0.5 flex items-center">
                    <Sliders className="w-3.5 h-3.5 mr-1.5 text-cyan-400" />
                    CNC Dogbone Corner Relief
                  </div>
                  <p className="text-[11px] text-slate-400 max-w-sm">
                    Adds corner relief arcs so round CNC router endmills clear square tenon corners cleanly.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeConfig({ ...config, dogboneFillets: !config.dogboneFillets })}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    config.dogboneFillets ? 'bg-cyan-500' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      config.dogboneFillets ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {config.dogboneFillets && (
                <div className="pt-2 border-t border-slate-700/60 space-y-1.5">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-300 font-medium">Router Bit Diameter</span>
                    <span className="font-mono text-cyan-300 font-bold">
                      {(config.toolDiameter || 3.175).toFixed(2)} mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min="1.0"
                    max="6.35"
                    step="0.1"
                    value={config.toolDiameter || 3.175}
                    onChange={(e) => onChangeConfig({ ...config, toolDiameter: Number(e.target.value) })}
                    className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                  />
                </div>
              )}
            </div>

          </div>

        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-slate-800/50 border-t border-slate-800 flex justify-between items-center">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
          >
            Close
          </button>
          
          <button
            onClick={() => {
              onApplyJoints();
              onClose();
            }}
            disabled={isProcessing}
            className="flex items-center space-x-2 px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-xl shadow-lg shadow-amber-500/20 transition-all disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4 text-slate-950" />
            <span>{isProcessing ? 'Generating Joints...' : 'Apply Interlocking Joints'}</span>
          </button>
        </div>

      </div>
    </div>
  );
};

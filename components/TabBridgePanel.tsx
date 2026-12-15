import React from 'react';
import { HoldingTab, TabSettings } from '../types';
import { 
  Scissors, 
  Trash2, 
  Sparkles, 
  Check, 
  ShieldAlert, 
  Info, 
  Sliders, 
  X 
} from 'lucide-react';

interface TabBridgePanelProps {
  settings: TabSettings;
  onChangeSettings: (settings: TabSettings) => void;
  tabs: HoldingTab[];
  onAutoGenerate: () => void;
  onClearAll: () => void;
  isOpen: boolean;
  onClose: () => void;
  isTabToolActive: boolean;
  onToggleTabTool: () => void;
  unit?: 'mm' | 'in';
}

export const TabBridgePanel: React.FC<TabBridgePanelProps> = ({
  settings,
  onChangeSettings,
  tabs,
  onAutoGenerate,
  onClearAll,
  isOpen,
  onClose,
  isTabToolActive,
  onToggleTabTool,
  unit = 'mm'
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden">
        
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-800/40">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
              <Scissors className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                Holding Tabs & Bridge Management
                <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-amber-950/70 text-amber-300 border border-amber-600/40">
                  {tabs.length} Tabs Placed
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Prevent small parts from tipping or flying into the laser/CNC bed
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
          
          {/* Interactive Mode Banner */}
          <div className={`p-4 rounded-xl border transition-all ${
            isTabToolActive 
              ? 'bg-amber-950/40 border-amber-500/50 shadow-lg shadow-amber-950/20' 
              : 'bg-slate-800/50 border-slate-700'
          }`}>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center space-x-2">
                <div className={`w-3 h-3 rounded-full ${isTabToolActive ? 'bg-amber-400 animate-ping' : 'bg-slate-600'}`} />
                <span className="text-sm font-semibold text-white">
                  {isTabToolActive ? 'Interactive Click-to-Place Mode Active' : 'Interactive Tab Placement Tool'}
                </span>
              </div>
              <button
                onClick={onToggleTabTool}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  isTabToolActive
                    ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                    : 'bg-indigo-600 text-white hover:bg-indigo-500'
                }`}
              >
                {isTabToolActive ? 'Done Placing' : 'Activate Click Tool'}
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              When active, <strong>click anywhere on a cut path</strong> in the sheet view to manually add a holding tab. Click an existing tab to remove it.
            </p>
          </div>

          {/* Tab Dimensions & Configuration */}
          <div className="space-y-4">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center">
              <Sliders className="w-3.5 h-3.5 mr-1.5 text-indigo-400" />
              Tab Bridge Parameters
            </h3>

            {/* Tab Width Slider */}
            <div className="bg-slate-800/60 p-4 rounded-xl border border-slate-700 space-y-3">
              <div className="flex justify-between items-center text-xs">
                <span className="font-medium text-slate-300">Bridge Width</span>
                <span className="font-mono text-amber-400 font-bold bg-amber-950/50 px-2 py-0.5 rounded border border-amber-700/40">
                  {settings.tabWidth.toFixed(1)} {unit}
                </span>
              </div>
              <input
                type="range"
                min="0.5"
                max="5.0"
                step="0.1"
                value={settings.tabWidth}
                onChange={(e) => onChangeSettings({ ...settings, tabWidth: parseFloat(e.target.value) })}
                className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-500"
              />
              <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                <span>0.5 {unit} (Delicate)</span>
                <span>1.5 {unit} (Standard)</span>
                <span>5.0 {unit} (Heavy/Plywood)</span>
              </div>
            </div>

            {/* Bridge Mechanism */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onChangeSettings({ ...settings, bridgeType: 'break-gap' })}
                className={`p-3 rounded-xl border text-left transition-all ${
                  settings.bridgeType === 'break-gap'
                    ? 'bg-amber-950/40 border-amber-500 text-white'
                    : 'bg-slate-800/40 border-slate-700/80 text-slate-400 hover:border-slate-600'
                }`}
              >
                <div className="font-bold text-xs mb-1 text-white">Laser Cut Break-Gap</div>
                <div className="text-[11px] text-slate-400 leading-snug">
                  Turns off laser beam along tab width so material remains uncut.
                </div>
              </button>

              <button
                type="button"
                onClick={() => onChangeSettings({ ...settings, bridgeType: 'cnc-ramp' })}
                className={`p-3 rounded-xl border text-left transition-all ${
                  settings.bridgeType === 'cnc-ramp'
                    ? 'bg-amber-950/40 border-amber-500 text-white'
                    : 'bg-slate-800/40 border-slate-700/80 text-slate-400 hover:border-slate-600'
                }`}
              >
                <div className="font-bold text-xs mb-1 text-white">CNC 3D Ramp Tab</div>
                <div className="text-[11px] text-slate-400 leading-snug">
                  Retracts Z-axis to leave a structural triangular tab.
                </div>
              </button>
            </div>
          </div>

          {/* Quick Automation Actions */}
          <div className="pt-2 border-t border-slate-800 space-y-3">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center">
              <Sparkles className="w-3.5 h-3.5 mr-1.5 text-indigo-400" />
              Batch Actions
            </h3>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={onAutoGenerate}
                className="flex-1 flex items-center justify-center space-x-2 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs rounded-xl shadow-lg shadow-indigo-600/20 transition-all"
              >
                <Sparkles className="w-4 h-4 text-indigo-200" />
                <span>Auto-Place Tabs on All Parts</span>
              </button>

              <button
                type="button"
                onClick={onClearAll}
                disabled={tabs.length === 0}
                className="flex items-center space-x-1.5 py-2.5 px-4 bg-slate-800 hover:bg-rose-900/40 text-slate-300 hover:text-rose-200 border border-slate-700 hover:border-rose-500/50 font-semibold text-xs rounded-xl transition-all disabled:opacity-40 disabled:pointer-events-none"
              >
                <Trash2 className="w-4 h-4 text-rose-400" />
                <span>Clear All</span>
              </button>
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-800/50 border-t border-slate-800 flex justify-between items-center text-xs">
          <div className="flex items-center text-slate-400">
            <Info className="w-4 h-4 mr-1.5 text-indigo-400" />
            <span>Exported DXF & SVG will preserve all holding tabs.</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-lg transition-all"
          >
            Done
          </button>
        </div>

      </div>
    </div>
  );
};

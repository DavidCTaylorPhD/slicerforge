import React from 'react';
import { 
  Layers, 
  ArrowUp, 
  ArrowDown, 
  Eye, 
  EyeOff, 
  RotateCcw, 
  Sparkles, 
  ShieldCheck, 
  AlertTriangle,
  GripVertical,
  Check
} from 'lucide-react';
import { SubtractiveOperation, SubtractiveOperationType } from '../types';

interface OperationsPanelProps {
  operations: SubtractiveOperation[];
  onChangeOperations: (operations: SubtractiveOperation[]) => void;
  isOpen: boolean;
  onClose?: () => void;
}

export const RECOMMENDED_OPERATIONS: SubtractiveOperation[] = [
  {
    id: 'score',
    name: 'Layer Alignment Scoring',
    typeLabel: 'Engrave / Score',
    color: '#06b6d4', // Cyan
    enabled: true,
    order: 1,
    description: 'High-speed light vector score to indicate where subsequent slices adhere.',
    speedPowerHint: 'High Speed (300mm/s), Low Power (15%)'
  },
  {
    id: 'label',
    name: 'Part Numbering & Crosshairs',
    typeLabel: 'Etch / Marking',
    color: '#3b82f6', // Electric Blue
    enabled: true,
    order: 2,
    description: 'Decimal part ID & visual alignment crosshairs for assembly reference.',
    speedPowerHint: 'High Speed (250mm/s), Low Power (18%)'
  },
  {
    id: 'inside-cut',
    name: 'Inside Cutouts & Holes',
    typeLabel: 'Inside Cut / Pocket',
    color: '#f59e0b', // Amber / Orange
    enabled: true,
    order: 3,
    description: 'Interior holes, slots, and cavities. MUST cut before outer profile!',
    speedPowerHint: 'Medium Speed (25mm/s), High Power (80%)'
  },
  {
    id: 'outside-cut',
    name: 'Outer Perimeter Profile',
    typeLabel: 'Outside Cut / Profile',
    color: '#ef4444', // Red
    enabled: true,
    order: 4,
    description: 'Exterior contour cut. Separates finished part from raw sheet.',
    speedPowerHint: 'Controlled Speed (20mm/s), Max Power (95%)'
  }
];

export const OperationsPanel: React.FC<OperationsPanelProps> = ({
  operations,
  onChangeOperations,
  isOpen,
  onClose
}) => {
  if (!isOpen) return null;

  // Move operation up or down
  const moveOperation = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= operations.length) return;

    const updated = [...operations];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;

    // Reassign order indices 1, 2, 3, 4
    const reordered = updated.map((op, idx) => ({ ...op, order: idx + 1 }));
    onChangeOperations(reordered);
  };

  const toggleEnabled = (id: SubtractiveOperationType) => {
    const updated = operations.map(op => 
      op.id === id ? { ...op, enabled: !op.enabled } : op
    );
    onChangeOperations(updated);
  };

  const updateColor = (id: SubtractiveOperationType, color: string) => {
    const updated = operations.map(op => 
      op.id === id ? { ...op, color } : op
    );
    onChangeOperations(updated);
  };

  const resetToRecommended = () => {
    onChangeOperations([...RECOMMENDED_OPERATIONS]);
  };

  // Check if inside cuts are properly before outer profile
  const insideIdx = operations.findIndex(op => op.id === 'inside-cut');
  const outsideIdx = operations.findIndex(op => op.id === 'outside-cut');
  const hasSubtractiveOrderWarning = insideIdx !== -1 && outsideIdx !== -1 && insideIdx > outsideIdx;

  const colorPresets = [
    '#ef4444', // Red
    '#f59e0b', // Amber
    '#10b981', // Emerald
    '#06b6d4', // Cyan
    '#3b82f6', // Blue
    '#8b5cf6', // Violet
    '#ec4899', // Pink
    '#ffffff', // White
  ];

  return (
    <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden w-full max-w-xl animate-fade-in flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-slate-800 flex justify-between items-center bg-slate-900/90">
        <div className="flex items-center space-x-2.5">
          <div className="p-2 rounded-lg bg-indigo-600/20 text-indigo-400 border border-indigo-500/30">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white tracking-tight">Operations Hierarchy & Stacking</h3>
            <p className="text-[11px] text-slate-400">
              Execution sequence from top (1st) to bottom (last).
            </p>
          </div>
        </div>

        <button
          onClick={resetToRecommended}
          className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-medium transition-colors border border-slate-700"
          title="Reset to recommended Inside-Out CAM rule"
        >
          <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
          <span>Inside-Out Rule</span>
        </button>
      </div>

      {/* Warning if cut sequence violates subtractive physics */}
      {hasSubtractiveOrderWarning && (
        <div className="p-3 bg-amber-950/40 border-b border-amber-600/50 text-amber-200 text-xs flex items-start space-x-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Subtractive Rule Warning:</span> Outer profile is currently scheduled before inside holes! Parts may drop or shift in the kerf before internal holes are cut.
          </div>
        </div>
      )}

      {/* Operations List */}
      <div className="p-4 space-y-2.5 max-h-[60vh] overflow-y-auto">
        {operations.map((op, idx) => (
          <div 
            key={op.id}
            className={`p-3 rounded-xl border transition-all flex flex-col space-y-2 ${
              op.enabled 
                ? 'bg-slate-800/80 border-slate-700/80 hover:border-slate-600' 
                : 'bg-slate-900/50 border-slate-800 opacity-60'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                {/* Step Order Badge */}
                <div className="w-6 h-6 rounded-full bg-slate-700 text-slate-200 font-mono text-xs font-bold flex items-center justify-center border border-slate-600">
                  {idx + 1}
                </div>

                {/* Color Swatch / Picker */}
                <div className="relative group">
                  <input
                    type="color"
                    value={op.color}
                    onChange={(e) => updateColor(op.id, e.target.value)}
                    className="w-5 h-5 rounded-full border border-white/20 cursor-pointer overflow-hidden opacity-0 absolute inset-0"
                    title="Change Layer Color"
                  />
                  <div 
                    className="w-5 h-5 rounded-full border border-white/40 shadow-sm cursor-pointer"
                    style={{ backgroundColor: op.color }}
                  />
                </div>

                <div>
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-bold text-white">{op.name}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-700 text-slate-300 font-mono uppercase">
                      {op.typeLabel}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">{op.description}</p>
                </div>
              </div>

              {/* Action Buttons: Up, Down, Visibility */}
              <div className="flex items-center space-x-1">
                <button
                  onClick={() => moveOperation(idx, 'up')}
                  disabled={idx === 0}
                  className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-700 disabled:opacity-20 disabled:hover:bg-transparent transition-colors"
                  title="Move Up in Execution Sequence"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  onClick={() => moveOperation(idx, 'down')}
                  disabled={idx === operations.length - 1}
                  className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-700 disabled:opacity-20 disabled:hover:bg-transparent transition-colors"
                  title="Move Down in Execution Sequence"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                <div className="w-px h-4 bg-slate-700 mx-1"></div>
                <button
                  onClick={() => toggleEnabled(op.id)}
                  className={`p-1 rounded transition-colors ${
                    op.enabled 
                      ? 'text-indigo-400 hover:text-indigo-300 hover:bg-slate-700' 
                      : 'text-slate-600 hover:text-slate-400 hover:bg-slate-700'
                  }`}
                  title={op.enabled ? "Disable Layer" : "Enable Layer"}
                >
                  {op.enabled ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Quick Palette Swatches */}
            <div className="flex items-center space-x-1.5 pl-9 pt-1 border-t border-slate-700/40">
              <span className="text-[10px] text-slate-500 mr-1">Layer Color:</span>
              {colorPresets.map(preset => (
                <button
                  key={preset}
                  onClick={() => updateColor(op.id, preset)}
                  className={`w-3.5 h-3.5 rounded-full transition-transform hover:scale-125 ${
                    op.color.toLowerCase() === preset.toLowerCase() ? 'ring-2 ring-white scale-110' : ''
                  }`}
                  style={{ backgroundColor: preset }}
                  title={preset}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Footer Info */}
      <div className="p-3 bg-slate-850 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
        <div className="flex items-center space-x-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Colors & cut orders reflect directly in DXF & SVG export files.</span>
        </div>
        {onClose && (
          <button 
            onClick={onClose}
            className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-xs transition-colors"
          >
            Done
          </button>
        )}
      </div>
    </div>
  );
};

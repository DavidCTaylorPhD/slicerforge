import React from 'react';
import { 
  Activity, 
  CheckCircle2, 
  AlertTriangle, 
  AlertCircle, 
  X, 
  Wrench, 
  Eye, 
  EyeOff, 
  Compass, 
  CornerDownRight, 
  RefreshCw,
  Sparkles,
  Info
} from 'lucide-react';
import { VectorHealthReport } from '../utils/vectorHealth';

interface VectorHealthModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: VectorHealthReport;
  onAutoHeal: () => void;
  showOpenLoops: boolean;
  setShowOpenLoops: (val: boolean) => void;
  showSharpCorners: boolean;
  setShowSharpCorners: (val: boolean) => void;
  showWindingArrows: boolean;
  setShowWindingArrows: (val: boolean) => void;
  onSelectSlice?: (sliceId: number) => void;
}

export const VectorHealthModal: React.FC<VectorHealthModalProps> = ({
  isOpen,
  onClose,
  report,
  onAutoHeal,
  showOpenLoops,
  setShowOpenLoops,
  showSharpCorners,
  setShowSharpCorners,
  showWindingArrows,
  setShowWindingArrows
}) => {
  if (!isOpen) return null;

  const getScoreColor = (score: number) => {
    if (score >= 90) return 'text-emerald-400 border-emerald-500 bg-emerald-950/30';
    if (score >= 70) return 'text-amber-400 border-amber-500 bg-amber-950/30';
    return 'text-rose-400 border-rose-500 bg-rose-950/30';
  };

  const getScoreBadge = (score: number) => {
    if (score >= 90) return 'Optimal for CAM';
    if (score >= 70) return 'Minor Warnings';
    return 'Action Needed Before Cut';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-w-3xl w-full overflow-hidden flex flex-col max-h-[85vh]">
        
        {/* Header */}
        <div className="p-6 border-b border-slate-800 flex justify-between items-center bg-slate-900/90">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-indigo-600/20 text-indigo-400 border border-indigo-500/30">
              <Activity className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-xl font-bold text-white tracking-tight">Vector Health & Inspection Check</h2>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-semibold uppercase tracking-wider">
                  Subtractive CAM Preflight
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Inspect 2D cut vectors for open loops, duplicate edges, sharp corners, and winding directions before laser/CNC job execution.
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          
          {/* Top Score Banner */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className={`p-4 rounded-xl border flex flex-col items-center justify-center text-center ${getScoreColor(report.score)}`}>
              <span className="text-xs uppercase font-bold tracking-wider opacity-80">Health Score</span>
              <div className="text-4xl font-extrabold my-1 font-mono">{report.score}%</div>
              <span className="text-[11px] font-medium">{getScoreBadge(report.score)}</span>
            </div>

            <div className="p-4 rounded-xl bg-slate-800/60 border border-slate-700 flex flex-col justify-between">
              <div className="flex justify-between items-start">
                <span className="text-xs font-semibold text-slate-400 uppercase">Open Loops</span>
                {report.openLoopsCount > 0 ? (
                  <AlertCircle className="w-4 h-4 text-rose-400" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                )}
              </div>
              <div className="text-2xl font-bold text-white font-mono mt-2">{report.openLoopsCount}</div>
              <p className="text-[10px] text-slate-400 mt-1">
                {report.openLoopsCount === 0 ? 'All paths closed' : 'Gaps detected in contours'}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-800/60 border border-slate-700 flex flex-col justify-between">
              <div className="flex justify-between items-start">
                <span className="text-xs font-semibold text-slate-400 uppercase">Sharp Corners (&lt;30°)</span>
                {report.sharpCornersCount > 0 ? (
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                )}
              </div>
              <div className="text-2xl font-bold text-white font-mono mt-2">{report.sharpCornersCount}</div>
              <p className="text-[10px] text-slate-400 mt-1">
                {report.sharpCornersCount === 0 ? 'Smooth geometry' : 'May cause laser charring / bit load'}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-800/60 border border-slate-700 flex flex-col justify-between">
              <div className="flex justify-between items-start">
                <span className="text-xs font-semibold text-slate-400 uppercase">Duplicate Lines</span>
                {report.duplicateLinesCount > 0 ? (
                  <AlertCircle className="w-4 h-4 text-purple-400" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                )}
              </div>
              <div className="text-2xl font-bold text-white font-mono mt-2">{report.duplicateLinesCount}</div>
              <p className="text-[10px] text-slate-400 mt-1">
                {report.duplicateLinesCount === 0 ? 'No double cuts' : 'Overlapping paths found'}
              </p>
            </div>
          </div>

          {/* Inspection View Controls */}
          <div className="bg-slate-800/50 rounded-xl p-4 border border-slate-700/60">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3 flex items-center">
              <Eye className="w-3.5 h-3.5 mr-1.5 text-indigo-400" />
              Canvas Inspection Overlays
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-800 border border-slate-700/80 cursor-pointer hover:bg-slate-750 transition-colors">
                <div className="flex items-center space-x-2">
                  <div className="w-3 h-3 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.6)]"></div>
                  <span className="text-xs text-slate-200 font-medium">Highlight Open Loops</span>
                </div>
                <input 
                  type="checkbox" 
                  checked={showOpenLoops} 
                  onChange={(e) => setShowOpenLoops(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-600 text-rose-600 focus:ring-rose-500 focus:ring-offset-slate-900 cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-800 border border-slate-700/80 cursor-pointer hover:bg-slate-750 transition-colors">
                <div className="flex items-center space-x-2">
                  <div className="w-3 h-3 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.6)]"></div>
                  <span className="text-xs text-slate-200 font-medium">Sharp Corner Badges</span>
                </div>
                <input 
                  type="checkbox" 
                  checked={showSharpCorners} 
                  onChange={(e) => setShowSharpCorners(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-600 text-amber-500 focus:ring-amber-500 focus:ring-offset-slate-900 cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-800 border border-slate-700/80 cursor-pointer hover:bg-slate-750 transition-colors">
                <div className="flex items-center space-x-2">
                  <Compass className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="text-xs text-slate-200 font-medium">Cut Direction Arrows</span>
                </div>
                <input 
                  type="checkbox" 
                  checked={showWindingArrows} 
                  onChange={(e) => setShowWindingArrows(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-600 text-cyan-500 focus:ring-cyan-500 focus:ring-offset-slate-900 cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Detailed Issues Log */}
          <div>
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                Detailed Findings ({report.issues.length})
              </h3>
              <span className="text-[11px] text-slate-500 font-mono">
                {report.totalContours} contours | {report.totalSegments} vectors analyzed
              </span>
            </div>

            {report.issues.length === 0 ? (
              <div className="p-8 rounded-xl bg-emerald-950/20 border border-emerald-500/30 text-center">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-2" />
                <h4 className="text-base font-semibold text-emerald-200">Vectors are 100% Clean & Cut-Ready!</h4>
                <p className="text-xs text-slate-400 max-w-md mx-auto mt-1">
                  All 2D contours are properly closed, with no overlapping duplicate paths or severe acute corners detected.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {report.issues.slice(0, 50).map((issue) => (
                  <div 
                    key={issue.id}
                    className="p-3 rounded-lg bg-slate-800/80 border border-slate-700/70 flex items-start justify-between text-xs"
                  >
                    <div className="flex items-start space-x-2.5">
                      {issue.severity === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />}
                      {issue.severity === 'warning' && <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />}
                      {issue.severity === 'info' && <Info className="w-4 h-4 text-blue-400 flex-shrink-0 mt-0.5" />}
                      <div>
                        <span className="font-semibold text-slate-200 block">{issue.message}</span>
                        {issue.details?.gapDistance && (
                          <span className="text-[11px] text-rose-300 font-mono">
                            Gap distance: {issue.details.gapDistance.toFixed(3)} mm
                          </span>
                        )}
                        {issue.details?.angleDegrees && (
                          <span className="text-[11px] text-amber-300 font-mono">
                            Corner angle: {issue.details.angleDegrees.toFixed(1)}°
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-700 text-slate-300 font-mono text-[10px] uppercase">
                      Slice #{issue.sliceId}
                    </span>
                  </div>
                ))}
                {report.issues.length > 50 && (
                  <div className="p-2 text-center text-xs text-slate-500 italic">
                    +{report.issues.length - 50} more items
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Explanatory Callout */}
          <div className="p-3.5 rounded-xl bg-indigo-950/30 border border-indigo-800/40 flex items-start space-x-3 text-xs text-indigo-200">
            <Sparkles className="w-4 h-4 text-indigo-400 flex-shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-indigo-100">Why Vector Health Matters in Subtractive Tools:</span>
              <p className="text-indigo-200/80 mt-0.5 leading-relaxed">
                Open loops cause laser cutters to stutter and fail to separate parts. Sharp acute corners (&lt;30°) cause beam dwell overheating on wood/acrylic or bit deflection on CNC routers. Normalizing winding ensures inside cutouts fall into scrap before the exterior profile cut.
              </p>
            </div>
          </div>

        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-slate-850 border-t border-slate-800 flex justify-between items-center">
          <button
            onClick={onAutoHeal}
            className="flex items-center space-x-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs shadow-lg shadow-indigo-600/30 transition-all active:scale-95"
            title="Automatically close open loops and remove duplicate vector segments"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Auto-Heal & Close Loops</span>
          </button>

          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-xs transition-colors"
          >
            Close Inspector
          </button>
        </div>

      </div>
    </div>
  );
};

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, 
  Play, 
  Pause, 
  Layers, 
  Box, 
  Zap, 
  Download, 
  Crosshair, 
  Compass, 
  Sparkles, 
  FileUp, 
  ChevronRight, 
  ChevronLeft, 
  Disc, 
  Activity, 
  CheckCircle2, 
  ArrowRight,
  MonitorPlay,
  LogOut
} from 'lucide-react';
import { DEMO_MODELS } from '../utils/demoModels';

// Import generated demonstration images
import demoSlicingImg from '../src/assets/images/demo_slicing_3d_1788965445498.jpg';
import demoNestingImg from '../src/assets/images/demo_nesting_cam_1788965463894.jpg';
import demoAssemblyImg from '../src/assets/images/demo_assembly_stack_1788965477628.jpg';

interface WelcomeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoadDemoModel?: (modelId: string) => void;
  onTriggerFileUpload?: () => void;
  onLeaveDemo?: () => void;
}

interface DemoSlide {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  badgeColor: string;
  image: string;
  description: string;
  highlights: { title: string; desc: string; icon: any }[];
  stats: { label: string; value: string }[];
}

const DEMO_SLIDES: DemoSlide[] = [
  {
    id: 'slicing',
    title: '3D Mesh Slicing Engine',
    subtitle: 'Planar Cross-Section Extraction',
    badge: 'Step 1: 3D Slicing',
    badgeColor: 'bg-indigo-950 text-indigo-300 border-indigo-700/60',
    image: demoSlicingImg,
    description: 'Transform complex 3D STL and OBJ geometries into sequential 2D cross-section contour slices along X, Y, or Z axes with sub-millimeter precision.',
    highlights: [
      { 
        title: 'Arbitrary Slice Axis (X, Y, Z)', 
        desc: 'Slice along any Cartesian orientation to optimize grain direction or strength.',
        icon: Compass 
      },
      { 
        title: 'Adaptive Layer Slicing', 
        desc: 'Specify exact slice counts or match precise sheet stock thicknesses (e.g. 3mm plywood).',
        icon: Layers 
      },
      { 
        title: 'Vector Health Validation', 
        desc: 'Detects and auto-heals open loops, non-manifold edges, and duplicate vertices.',
        icon: Activity 
      }
    ],
    stats: [
      { label: 'Slice Accuracy', value: '0.01 mm' },
      { label: 'Compute Speed', value: '< 150 ms' },
      { label: 'Topology Check', value: 'Auto-Healing' }
    ]
  },
  {
    id: 'nesting',
    title: 'CAM Sheet Nesting & Toolpaths',
    subtitle: 'Subtractive Manufacturing (CNC & Laser)',
    badge: 'Step 2: CAM Nesting',
    badgeColor: 'bg-cyan-950 text-cyan-300 border-cyan-700/60',
    image: demoNestingImg,
    description: 'Pack sliced parts tightly onto stock material sheets with ordered cutting sequences, laser kerf offset compensation, and machine zero datum reticles.',
    highlights: [
      { 
        title: 'Operations Hierarchy', 
        desc: 'Executes alignment scores first, followed by labels, inside holes, and outer perimeter cuts.',
        icon: Layers 
      },
      { 
        title: 'Visual Kerf & Bit Compensation', 
        desc: 'Offsets exterior boundaries outward and interior cavities inward to ensure exact fit.',
        icon: Disc 
      },
      { 
        title: 'Machine Zero (0,0) Reticle', 
        desc: 'Customizable datum origin (bottom-left, top-left, center) with stock safe margins.',
        icon: Crosshair 
      }
    ],
    stats: [
      { label: 'Stock Utilization', value: '85-94%' },
      { label: 'CAM Formats', value: 'DXF + SVG + PDF' },
      { label: 'Layer Hierarchy', value: '4 Strict Steps' }
    ]
  },
  {
    id: 'assembly',
    title: '3D Physical Assembly View',
    subtitle: 'Sequential Stacked Layer Construction',
    badge: 'Step 3: Assembly',
    badgeColor: 'bg-emerald-950 text-emerald-300 border-emerald-700/60',
    image: demoAssemblyImg,
    description: 'Preview the physical fabrication before cutting. Use interactive 3D playback to inspect how layers stack sequentially with etched registration crosshairs.',
    highlights: [
      { 
        title: 'Interactive Layer-by-Layer Playback', 
        desc: 'Play, pause, or scrub through stacked slices to verify assembly order.',
        icon: Play 
      },
      { 
        title: 'Alignment Crosshairs & Part Labels', 
        desc: 'Laser-etched register marks ensure exact positioning during gluing and pinning.',
        icon: Crosshair 
      },
      { 
        title: 'Oversized Part Splitter', 
        desc: 'Automatically splits parts that exceed sheet size using puzzle or stepped joints.',
        icon: Zap 
      }
    ],
    stats: [
      { label: 'Assembly Guide', value: 'Interactive 3D' },
      { label: 'Part Registration', value: 'Etched Crosshairs' },
      { label: 'Physical Fit', value: '100% Guaranteed' }
    ]
  }
];

export const WelcomeModal: React.FC<WelcomeModalProps> = ({ 
  isOpen, 
  onClose, 
  onLoadDemoModel, 
  onTriggerFileUpload,
  onLeaveDemo
}) => {
  const [activeTab, setActiveTab] = useState<'tour' | 'simulation' | 'models'>('tour');
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [selectedDemoId, setSelectedDemoId] = useState<string>('faceted-vase');
  const [isSimPlaying, setIsSimPlaying] = useState(true);
  const [simLevel, setSimLevel] = useState(0.4); // 0 to 1

  const simCanvasRef = useRef<HTMLCanvasElement>(null);
  const simAnimRef = useRef<number | null>(null);

  const handleLeaveDemoAndTour = () => {
    if (onLeaveDemo) {
      onLeaveDemo();
    }
    onClose();
  };

  // Auto-slide feature tour if on tour tab
  useEffect(() => {
    if (!isOpen || activeTab !== 'tour') return;
    const interval = setInterval(() => {
      setCurrentSlideIndex(prev => (prev + 1) % DEMO_SLIDES.length);
    }, 8000);
    return () => clearInterval(interval);
  }, [isOpen, activeTab]);

  // Live Canvas Simulation Animation
  useEffect(() => {
    if (!isOpen || activeTab !== 'simulation') return;
    const canvas = simCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let time = 0;

    const renderSimulation = () => {
      time += 0.02;
      const w = canvas.width;
      const h = canvas.height;

      ctx.clearRect(0, 0, w, h);

      // Dark CAD background
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);

      // Grid lines
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      const step = 20;
      for (let x = 0; x < w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // 1. LEFT PANEL: 3D Wireframe Sculpture with Scanning Laser Plane
      const cx1 = w * 0.28;
      const cy1 = h * 0.52;
      const radius = 70;
      const numLayers = 14;

      // Laser scan position oscillating or controlled by simLevel
      let scanY = cy1 + radius - ((time * 0.6) % 1) * (radius * 2);
      if (!isSimPlaying) {
        scanY = cy1 + radius - simLevel * (radius * 2);
      }

      // Draw wireframe vase profile
      ctx.save();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.2;

      // Draw stacked ellipse rings
      for (let i = 0; i < numLayers; i++) {
        const t = i / (numLayers - 1);
        const ly = cy1 - radius + t * (radius * 2);
        const rw = (radius * 0.55) * (1 + 0.35 * Math.sin(t * Math.PI));
        const rh = rw * 0.32;

        ctx.beginPath();
        ctx.ellipse(cx1, ly, rw, rh, 0, 0, Math.PI * 2);
        
        // If below laser scan plane, highlight sliced layer
        if (ly <= scanY) {
          ctx.strokeStyle = 'rgba(99, 102, 241, 0.4)';
          ctx.lineWidth = 1;
        } else {
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 0.8;
        }
        ctx.stroke();
      }

      // Vertical ribs
      const numRibs = 12;
      for (let j = 0; j < numRibs; j++) {
        const ang = (j / numRibs) * Math.PI * 2 + time * 0.15;
        ctx.beginPath();
        for (let i = 0; i < numLayers; i++) {
          const t = i / (numLayers - 1);
          const ly = cy1 - radius + t * (radius * 2);
          const rw = (radius * 0.55) * (1 + 0.35 * Math.sin(t * Math.PI));
          const rx = cx1 + Math.cos(ang) * rw;
          if (i === 0) ctx.moveTo(rx, ly);
          else ctx.lineTo(rx, ly);
        }
        ctx.strokeStyle = '#334155';
        ctx.stroke();
      }

      // Draw Glowing Slicing Plane
      const planeW = 160;
      ctx.fillStyle = 'rgba(99, 102, 241, 0.2)';
      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx1, scanY, planeW * 0.65, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Laser Intersection Contour (Bright Cyan)
      const curT = Math.max(0, Math.min(1, (scanY - (cy1 - radius)) / (radius * 2)));
      const curW = (radius * 0.55) * (1 + 0.35 * Math.sin(curT * Math.PI));
      const curH = curW * 0.32;

      ctx.beginPath();
      ctx.ellipse(cx1, scanY, curW, curH, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#06b6d4'; // Cyan
      ctx.lineWidth = 2.5;
      ctx.shadowColor = '#06b6d4';
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.shadowBlur = 0; // reset

      // Label on 3D Viewport
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('1. 3D MODEL SLICER', 20, 24);
      ctx.fillStyle = '#6366f1';
      ctx.font = '10px monospace';
      ctx.fillText(`PLANE LEVEL: ${scanY.toFixed(1)}mm`, 20, 38);

      ctx.restore();

      // 2. RIGHT PANEL: 2D Nested CAM Sheet with Kerf & Machine Zero
      const sheetX = w * 0.58;
      const sheetY = 40;
      const sheetW = w * 0.38;
      const sheetH = h - 70;

      ctx.save();
      // Stock Sheet Bed
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(sheetX, sheetY, sheetW, sheetH);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1;
      ctx.strokeRect(sheetX, sheetY, sheetW, sheetH);

      // Safe Margin
      const margin = 10;
      ctx.strokeStyle = '#38bdf8';
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(sheetX + margin, sheetY + margin, sheetW - margin * 2, sheetH - margin * 2);
      ctx.setLineDash([]);

      // Machine Zero Reticle at Bottom-Left
      const ox = sheetX;
      const oy = sheetY + sheetH;
      ctx.beginPath();
      ctx.arc(ox, oy, 8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(34, 197, 94, 0.2)';
      ctx.fill();
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#22c55e';
      ctx.font = 'bold 9px monospace';
      ctx.fillText('(0,0) HOME', ox + 12, oy - 6);

      // Draw Nested Slices on the sheet
      const cols = 2;
      const rows = 3;
      const cellW = (sheetW - margin * 2) / cols;
      const cellH = (sheetH - margin * 2) / rows;

      let itemIndex = 1;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const px = sheetX + margin + c * cellW + cellW / 2;
          const py = sheetY + margin + r * cellH + cellH / 2;
          const pw = cellW * 0.38;
          const ph = cellH * 0.38;

          // Inside Hole
          ctx.beginPath();
          ctx.arc(px, py, 6, 0, Math.PI * 2);
          ctx.strokeStyle = '#f59e0b'; // Amber inside cut
          ctx.lineWidth = 1.2;
          ctx.stroke();

          // Outer Contour
          ctx.beginPath();
          ctx.ellipse(px, py, pw, ph, 0, 0, Math.PI * 2);
          ctx.strokeStyle = '#ef4444'; // Red outer cut
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Visual Kerf ribbon
          ctx.beginPath();
          ctx.ellipse(px, py, pw + 1.5, ph + 1.5, 0, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.25)';
          ctx.lineWidth = 3;
          ctx.stroke();

          // Alignment Score Marks
          ctx.beginPath();
          ctx.ellipse(px, py, pw * 0.7, ph * 0.7, 0, 0, Math.PI * 2);
          ctx.strokeStyle = '#06b6d4'; // Cyan score
          ctx.lineWidth = 0.8;
          ctx.stroke();

          // Part Label
          ctx.fillStyle = '#3b82f6';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`L-${itemIndex++}`, px, py - 12);
        }
      }

      // Sheet title
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('2. NESTED CAM STOCK SHEET', sheetX, 24);

      ctx.restore();

      simAnimRef.current = requestAnimationFrame(renderSimulation);
    };

    simAnimRef.current = requestAnimationFrame(renderSimulation);

    return () => {
      if (simAnimRef.current) cancelAnimationFrame(simAnimRef.current);
    };
  }, [isOpen, activeTab, isSimPlaying, simLevel]);

  const handleNextSlide = () => {
    setCurrentSlideIndex(prev => (prev + 1) % DEMO_SLIDES.length);
  };

  const handlePrevSlide = () => {
    setCurrentSlideIndex(prev => (prev - 1 + DEMO_SLIDES.length) % DEMO_SLIDES.length);
  };

  const handleLaunchDemo = (modelId: string) => {
    if (onLoadDemoModel) {
      onLoadDemoModel(modelId);
    }
    onClose();
  };

  const currentSlide = DEMO_SLIDES[currentSlideIndex];

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5">
          {/* Dark Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-950/90 backdrop-blur-md"
          />

          {/* Modal Container */}
          <motion.div
            initial={{ scale: 0.92, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.92, opacity: 0, y: 20 }}
            className="relative w-full max-w-6xl max-h-[92vh] bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col shadow-indigo-500/10 z-10"
          >
            {/* TOP BAR: Branding & View Switcher */}
            <div className="p-4 px-6 border-b border-slate-800 flex items-center justify-between bg-slate-950/70 flex-shrink-0">
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/30 border border-indigo-400/30">
                  <Layers className="text-white w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h2 className="text-lg font-black text-white tracking-tight">
                      SLICER <span className="text-indigo-400">FORGE</span>
                    </h2>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-700/50">
                      CAM Slicer 4.28
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    SlicerForge bridges 3D mesh slicing, CAM sheet nesting (laser cutting/CNC), and physical stacked assembly right in your browser.
                  </p>
                </div>
              </div>

              {/* View Switcher: Interactive Tour vs Live Simulation */}
              <div className="flex items-center space-x-3">
                <div className="flex items-center bg-slate-800/80 p-1 rounded-xl border border-slate-700">
                  <button
                    onClick={() => setActiveTab('tour')}
                    className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      activeTab === 'tour'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Feature Tour</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('simulation')}
                    className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      activeTab === 'simulation'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <MonitorPlay className="w-3.5 h-3.5" />
                    <span>Live Simulation</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('models')}
                    className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      activeTab === 'models'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Box className="w-3.5 h-3.5" />
                    <span>Demo 3D Models</span>
                  </button>
                </div>

                <button
                  onClick={handleLeaveDemoAndTour}
                  className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700 border border-slate-700 transition-all shadow-sm"
                  title="Leave demo and tour"
                >
                  <LogOut className="w-3.5 h-3.5 text-slate-400" />
                  <span>Leave Demo & Tour</span>
                </button>

                <button 
                  onClick={handleLeaveDemoAndTour}
                  className="p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-full transition-all border border-slate-700/50"
                  aria-label="Close welcome guide"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* TAB CONTENT 1: INTERACTIVE FEATURE TOUR WITH GENERATED IMAGES */}
            {activeTab === 'tour' && (
              <div className="flex-grow overflow-y-auto p-6 flex flex-col lg:flex-row gap-6">
                
                {/* Left: High-Resolution Feature Image with Navigation */}
                <div className="lg:w-7/12 flex flex-col space-y-4">
                  <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 aspect-video shadow-2xl group">
                    <img
                      src={currentSlide.image}
                      alt={currentSlide.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />

                    {/* Gradient Overlay for Text Readability */}
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-black/30 pointer-events-none" />

                    {/* Top Slide Badge */}
                    <div className="absolute top-4 left-4">
                      <span className={`px-3 py-1 rounded-full text-xs font-bold border tracking-wide uppercase font-mono ${currentSlide.badgeColor}`}>
                        {currentSlide.badge}
                      </span>
                    </div>

                    {/* Bottom Image Caption Overlay */}
                    <div className="absolute bottom-4 left-4 right-4">
                      <h3 className="text-xl font-bold text-white tracking-tight drop-shadow-md">{currentSlide.title}</h3>
                      <p className="text-xs text-slate-300 drop-shadow-sm">{currentSlide.subtitle}</p>
                    </div>

                    {/* Left & Right Slide Controls */}
                    <button
                      onClick={handlePrevSlide}
                      className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/80 hover:bg-indigo-600 text-white border border-slate-700 backdrop-blur-sm transition-all"
                      title="Previous feature"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      onClick={handleNextSlide}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/80 hover:bg-indigo-600 text-white border border-slate-700 backdrop-blur-sm transition-all"
                      title="Next feature"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Thumbnail Carousel Selector */}
                  <div className="grid grid-cols-3 gap-3">
                    {DEMO_SLIDES.map((slide, index) => {
                      const isActive = index === currentSlideIndex;
                      return (
                        <button
                          key={slide.id}
                          onClick={() => setCurrentSlideIndex(index)}
                          className={`flex items-center space-x-2.5 p-2 rounded-xl border text-left transition-all ${
                            isActive
                              ? 'bg-indigo-950/70 border-indigo-500 shadow-md ring-1 ring-indigo-500/50'
                              : 'bg-slate-800/50 border-slate-700/60 hover:bg-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <div className="w-10 h-8 rounded-lg overflow-hidden flex-shrink-0 bg-slate-900">
                            <img 
                              src={slide.image} 
                              alt={slide.title} 
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover" 
                            />
                          </div>
                          <div className="overflow-hidden">
                            <p className="text-[11px] font-bold truncate text-white">{slide.title}</p>
                            <p className="text-[10px] text-slate-400 truncate">{slide.subtitle}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right: Technical Capabilities & Highlights */}
                <div className="lg:w-5/12 flex flex-col justify-between space-y-5">
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-2xl font-black text-white tracking-tight mb-2">
                        {currentSlide.title}
                      </h3>
                      <p className="text-sm text-slate-300 leading-relaxed">
                        {currentSlide.description}
                      </p>
                    </div>

                    {/* 3 Key Feature Items */}
                    <div className="space-y-2.5">
                      {currentSlide.highlights.map((h, i) => {
                        const Icon = h.icon;
                        return (
                          <div 
                            key={i} 
                            className="flex items-start space-x-3 p-3 rounded-xl bg-slate-800/50 border border-slate-700/50 hover:bg-slate-800/80 transition-colors"
                          >
                            <div className="p-2 rounded-lg bg-indigo-950/80 text-indigo-400 border border-indigo-800/60 flex-shrink-0 mt-0.5">
                              <Icon className="w-4 h-4" />
                            </div>
                            <div>
                              <h4 className="text-xs font-bold text-white mb-0.5">{h.title}</h4>
                              <p className="text-[11px] text-slate-400 leading-normal">{h.desc}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Stats Grid */}
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800">
                      {currentSlide.stats.map((st, i) => (
                        <div key={i} className="p-2 bg-slate-950/60 rounded-lg border border-slate-800 text-center">
                          <p className="text-[10px] text-slate-500 font-mono">{st.label}</p>
                          <p className="text-xs font-bold text-indigo-300 font-mono">{st.value}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* TAB CONTENT 2: LIVE SLICING & NESTING SIMULATOR CANVAS */}
            {activeTab === 'simulation' && (
              <div className="flex-grow overflow-y-auto p-6 flex flex-col space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-bold text-white flex items-center space-x-2">
                      <Activity className="w-5 h-5 text-indigo-400" />
                      <span>Live Slicing & CAM Simulation</span>
                    </h3>
                    <p className="text-xs text-slate-400">
                      Real-time interactive rendering of the slicing plane scanning through geometry and generating nested laser toolpaths.
                    </p>
                  </div>

                  <div className="flex items-center space-x-3">
                    <button
                      onClick={() => setIsSimPlaying(!isSimPlaying)}
                      className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        isSimPlaying
                          ? 'bg-amber-600 hover:bg-amber-500 text-white'
                          : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                      }`}
                    >
                      {isSimPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isSimPlaying ? 'Pause Scanner' : 'Resume Scan'}</span>
                    </button>
                  </div>
                </div>

                {/* Simulation Canvas */}
                <div className="w-full h-80 rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 shadow-inner relative flex items-center justify-center">
                  <canvas 
                    ref={simCanvasRef} 
                    width={860} 
                    height={320} 
                    className="w-full h-full object-contain" 
                  />

                  {/* Laser Sparkle indicator badge */}
                  <div className="absolute bottom-3 left-4 flex items-center space-x-2 bg-slate-900/90 border border-slate-700 px-3 py-1 rounded-lg text-[11px] font-mono text-cyan-300">
                    <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping"></span>
                    <span>Active CAM Kernel: 2D Slicer + Nesting Grid</span>
                  </div>
                </div>

                {/* Simulation Legend */}
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs bg-slate-800/40 p-3 rounded-xl border border-slate-700/50">
                  <div className="flex items-center space-x-4">
                    <span className="flex items-center space-x-1 text-cyan-400 font-medium">
                      <span className="w-3 h-1 bg-cyan-400 inline-block rounded"></span>
                      <span>Cyan: 01_SCORE</span>
                    </span>
                    <span className="flex items-center space-x-1 text-blue-400 font-medium">
                      <span className="w-3 h-1 bg-blue-400 inline-block rounded"></span>
                      <span>Blue: 02_LABELS</span>
                    </span>
                    <span className="flex items-center space-x-1 text-amber-400 font-medium">
                      <span className="w-3 h-1 bg-amber-400 inline-block rounded"></span>
                      <span>Amber: 03_INSIDE_CUTS</span>
                    </span>
                    <span className="flex items-center space-x-1 text-rose-400 font-medium">
                      <span className="w-3 h-1 bg-rose-400 inline-block rounded"></span>
                      <span>Red: 04_OUTSIDE_PROFILE</span>
                    </span>
                    <span className="flex items-center space-x-1 text-emerald-400 font-medium">
                      <span className="w-2.5 h-2.5 rounded-full border border-emerald-400 inline-block"></span>
                      <span>Green: (0,0) Machine Zero</span>
                    </span>
                  </div>
                  <span className="text-slate-500 font-mono text-[10px]">60 FPS GPU-Accelerated</span>
                </div>
              </div>
            )}

            {/* TAB CONTENT 3: DEMO 3D MODELS CATALOG */}
            {activeTab === 'models' && (
              <div className="flex-grow overflow-y-auto p-6 flex flex-col space-y-5">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center space-x-2">
                    <Box className="w-5 h-5 text-indigo-400" />
                    <span>Sample 3D Models for Tour & Demonstration</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    These pre-configured demo models allow you to test 3D planar slicing, sheet nesting, and laser CAM toolpath generation without uploading your own file.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {DEMO_MODELS.map(demo => {
                    const isSelected = selectedDemoId === demo.id;
                    const isVase = demo.id === 'faceted-vase';
                    return (
                      <div
                        key={demo.id}
                        onClick={() => setSelectedDemoId(demo.id)}
                        className={`p-5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                          isSelected
                            ? 'bg-indigo-950/40 border-indigo-500 shadow-xl shadow-indigo-900/30 ring-1 ring-indigo-500'
                            : 'bg-slate-900/70 hover:bg-slate-900 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between mb-3">
                            <div className="flex items-center space-x-3">
                              <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl ${
                                isVase ? 'bg-amber-950/60 border border-amber-800/60 text-amber-300' : 'bg-cyan-950/60 border border-cyan-800/60 text-cyan-300'
                              }`}>
                                {isVase ? '🏺' : '🧬'}
                              </div>
                              <div>
                                <h4 className="text-sm font-bold text-white">{demo.name}</h4>
                                <span className="text-[11px] font-mono text-indigo-400">
                                  {isVase ? 'Parametric Fluted Shell' : 'Complex Interlocking Knot'}
                                </span>
                              </div>
                            </div>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                              {demo.recommendedSlices} Layers
                            </span>
                          </div>

                          <p className="text-xs text-slate-300 leading-relaxed mb-4">
                            {demo.description}
                          </p>

                          <div className="grid grid-cols-2 gap-2 text-[11px] font-mono mb-4 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
                            <div>
                              <span className="text-slate-500 block text-[10px]">Optimal Slice Axis</span>
                              <span className="text-slate-200 font-bold">Y-Axis (Vertical)</span>
                            </div>
                            <div>
                              <span className="text-slate-500 block text-[10px]">Slice Geometry</span>
                              <span className="text-slate-200 font-bold">{isVase ? 'Hollow Facets' : 'Toroidal Tube'}</span>
                            </div>
                          </div>
                        </div>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleLaunchDemo(demo.id);
                          }}
                          className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center space-x-2 transition-all ${
                            isSelected
                              ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/30'
                              : 'bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white border border-slate-700'
                          }`}
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Load & Slice {isVase ? 'Vase' : 'Torus'} Now</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* BOTTOM ACTION BAR: 1-CLICK DEMO MODEL LAUNCHER */}
            <div className="p-4 px-6 border-t border-slate-800 bg-slate-950 flex flex-col md:flex-row items-center justify-between gap-4 flex-shrink-0">
              
              {/* Left: Quick Choice of Demo Models */}
              <div className="flex items-center flex-wrap gap-2 w-full md:w-auto">
                <span className="text-xs font-bold text-slate-300 mr-1 flex items-center">
                  <Zap className="w-3.5 h-3.5 text-amber-400 mr-1.5" />
                  Try Interactive Demo:
                </span>

                {DEMO_MODELS.map(demo => (
                  <button
                    key={demo.id}
                    onClick={() => setSelectedDemoId(demo.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all flex items-center space-x-1.5 ${
                      selectedDemoId === demo.id
                        ? 'bg-indigo-600 text-white border-indigo-400 shadow-md shadow-indigo-600/30'
                        : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:text-white hover:bg-slate-700'
                    }`}
                  >
                    <span>{demo.name}</span>
                    <span className="text-[10px] opacity-75 font-mono">({demo.recommendedSlices} layers)</span>
                  </button>
                ))}
              </div>

              {/* Right: Primary Call to Action Buttons */}
              <div className="flex items-center space-x-3 w-full md:w-auto justify-end">
                <button
                  onClick={handleLeaveDemoAndTour}
                  className="flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-bold text-slate-300 hover:text-white bg-slate-800/90 hover:bg-slate-700 border border-slate-700 transition-all"
                  title="Leave demo and exit tour"
                >
                  <LogOut className="w-4 h-4 text-slate-400" />
                  <span>Leave Demo & Tour</span>
                </button>

                {onTriggerFileUpload && (
                  <button
                    onClick={() => {
                      handleLeaveDemoAndTour();
                      onTriggerFileUpload();
                    }}
                    className="flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-bold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-all"
                  >
                    <FileUp className="w-4 h-4 text-slate-400" />
                    <span>Upload STL/OBJ</span>
                  </button>
                )}

                <button
                  onClick={() => handleLaunchDemo(selectedDemoId)}
                  className="flex items-center space-x-2 px-6 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xl shadow-indigo-600/40 border border-indigo-400/50 transition-all transform active:scale-95 group"
                >
                  <Sparkles className="w-4 h-4 fill-white group-hover:rotate-12 transition-transform" />
                  <span>Load Demo & Launch Slicer</span>
                  <ArrowRight className="w-4 h-4 ml-1 group-hover:translate-x-1 transition-transform" />
                </button>
              </div>

            </div>

          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

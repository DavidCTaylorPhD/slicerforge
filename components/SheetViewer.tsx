import React, { useEffect, useRef, useState, useMemo } from 'react';
import { 
  Sheet, 
  Slice, 
  Axis, 
  MachineOrigin, 
  SubtractiveConfig, 
  SubtractiveOperation, 
  ToolCompensationSettings,
  HoldingTab,
  TabSettings,
  JointConfig,
  NestingSettings,
  NestingMetrics,
  MaterialSettings
} from '../types';
import { 
  Download, 
  AlertTriangle, 
  ZoomIn, 
  ZoomOut, 
  RotateCcw, 
  Activity, 
  Layers, 
  Disc, 
  Crosshair, 
  Shield, 
  Eye, 
  Compass, 
  Wrench, 
  CheckCircle2, 
  Sparkles,
  Info,
  Scissors,
  Boxes,
  Puzzle,
  MousePointer,
  Archive,
  Terminal,
  RotateCw,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  X
} from 'lucide-react';
import {
  generateSVG,
  generateDXF,
  generatePDF,
  generateGCode,
  generateCAMZipBundle,
  DEFAULT_GCODE_OPTIONS,
  GCodeOptions,
  downloadFile
} from '../utils/exporter';
import { getClippedSegments, getVisualCenter, Point2D, Segment2D } from '../utils/modifier';
import { 
  inspectVectorHealth, 
  autoHealSlices, 
  classifySliceContours, 
  computeOffsetPoly, 
  VectorHealthReport,
  get2DFrom3D
} from '../utils/vectorHealth';
import { 
  DEFAULT_TAB_SETTINGS, 
  findNearestContourPoint, 
  findNearestExistingTab, 
  autoGenerateHoldingTabs, 
  transformLocalToSheet,
  PathHitResult 
} from '../utils/tabManager';
import { DEFAULT_JOINT_CONFIG, generateInterlockingSlices } from '../utils/interlocking';
import { DEFAULT_NESTING_SETTINGS, nestSlices } from '../utils/nester';
import { VectorHealthModal } from './VectorHealthModal';
import { OperationsPanel, RECOMMENDED_OPERATIONS } from './OperationsPanel';
import { KerfCompensationPanel } from './KerfCompensationPanel';
import { OriginIndicatorControls } from './OriginIndicatorControls';
import { TabBridgePanel } from './TabBridgePanel';
import { NestingOptimizerModal } from './NestingOptimizerModal';
import { InterlockingJointsModal } from './InterlockingJointsModal';

interface SheetViewerProps {
  sheets: Sheet[];
  slices: Slice[];
  scale?: number;
  axis: Axis;
  unit?: 'mm' | 'in';
  material?: MaterialSettings;
  onUpdateSlices?: (newSlices: Slice[]) => void;
  onUpdateSheets?: (newSheets: Sheet[]) => void;
  onReNest?: (settings?: Partial<NestingSettings>) => Promise<void>;
  nestingMetrics?: NestingMetrics;
}

interface ItemVisualData {
  contours2D: Point2D[][];
  clippedLines: Segment2D[];
  visualCenter: { x: number; y: number; radius: number };
}

export const SheetViewer: React.FC<SheetViewerProps> = ({ 
  sheets, 
  slices, 
  scale = 1, 
  axis, 
  unit = 'mm',
  material,
  onUpdateSlices,
  onUpdateSheets,
  onReNest,
  nestingMetrics
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [viewScale, setViewScale] = useState(scale);

  // Subtractive Manufacturing Configuration State
  const [machineOrigin, setMachineOrigin] = useState<MachineOrigin>('bottom-left');
  const [stockMargin, setStockMargin] = useState<number>(5);
  const [toolComp, setToolComp] = useState<ToolCompensationSettings>({
    enabled: false,
    toolType: 'laser',
    kerfWidth: 0.20,
    offsetMode: 'smart',
    showVisualSwath: true
  });
  const [operations, setOperations] = useState<SubtractiveOperation[]>([...RECOMMENDED_OPERATIONS]);

  // Visual Overlays toggles
  const [showOriginCrosshair, setShowOriginCrosshair] = useState<boolean>(true);
  const [showSafeZone, setShowSafeZone] = useState<boolean>(true);
  const [showOpenLoops, setShowOpenLoops] = useState<boolean>(true);
  const [showSharpCorners, setShowSharpCorners] = useState<boolean>(true);
  const [showWindingArrows, setShowWindingArrows] = useState<boolean>(false);

  // Holding Tabs & Bridges State
  const [holdingTabs, setHoldingTabs] = useState<HoldingTab[]>([]);
  const [tabSettings, setTabSettings] = useState<TabSettings>(DEFAULT_TAB_SETTINGS);
  const [isTabToolActive, setIsTabToolActive] = useState<boolean>(false);
  const [hoveredTabPoint, setHoveredTabPoint] = useState<PathHitResult | null>(null);
  const [hoveredExistingTab, setHoveredExistingTab] = useState<HoldingTab | null>(null);

  // 2D Nesting Optimizer State
  const [nestingSettings, setNestingSettings] = useState<NestingSettings>(DEFAULT_NESTING_SETTINGS);
  const [localNestingMetrics, setLocalNestingMetrics] = useState<NestingMetrics | undefined>(nestingMetrics);
  const [isNestingProcessing, setIsNestingProcessing] = useState<boolean>(false);

  // 3D Interlocking Joints State
  const [jointConfig, setJointConfig] = useState<JointConfig>(DEFAULT_JOINT_CONFIG);
  const [isJointProcessing, setIsJointProcessing] = useState<boolean>(false);

  // Active Modals
  const [activeModal, setActiveModal] = useState<'health' | 'operations' | 'kerf' | 'origin' | 'tabs' | 'nesting' | 'joints' | 'gcode' | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Interactive Part Selection & Nudging
  const [selectedPart, setSelectedPart] = useState<{ sheetId: number; sliceId: number } | null>(null);
  const [nudgeStep, setNudgeStep] = useState<number>(2);

  // G-Code Export Options
  const [gcodeOptions, setGcodeOptions] = useState<GCodeOptions>(DEFAULT_GCODE_OPTIONS);
  const [isZipExporting, setIsZipExporting] = useState<boolean>(false);

  // Mouse coordinate tracker relative to Machine Zero
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number; sheetIndex: number } | null>(null);

  useEffect(() => {
    if (nestingMetrics) {
      setLocalNestingMetrics(nestingMetrics);
    }
  }, [nestingMetrics]);

  // Compute Vector Health Report
  const healthReport: VectorHealthReport = useMemo(() => {
    return inspectVectorHealth(slices, axis);
  }, [slices, axis]);

  // Combined Subtractive Config passed to CAM exporters & canvas
  const subtractiveConfig: SubtractiveConfig = useMemo(() => ({
    machineOrigin,
    stockMargin,
    toolComp,
    operations,
    showHealthOverlay: activeModal === 'health',
    showOriginCrosshair,
    showSafeZone,
    showWindingArrows,
    showSharpCorners,
    showOpenLoops,
    tabSettings,
    holdingTabs,
    jointConfig
  }), [
    machineOrigin, 
    stockMargin, 
    toolComp, 
    operations, 
    activeModal, 
    showOriginCrosshair, 
    showSafeZone, 
    showWindingArrows, 
    showSharpCorners, 
    showOpenLoops,
    tabSettings,
    holdingTabs,
    jointConfig
  ]);

  // Memoize expensive geometry calculations
  const itemVisualDataMap = useMemo(() => {
    const dataMap = new Map<string | number, ItemVisualData>();

    sheets.forEach(sheet => {
      sheet.items.forEach(item => {
        const contours2D: Point2D[][] = [];
        if (item.contours && item.contours.length > 0) {
          item.contours.forEach(contour => {
            if (contour.length >= 2) {
              contours2D.push(contour.map(v => get2DFrom3D(v, axis)));
            }
          });
        }

        // Clipped Lines for Score / Engrave
        let clippedLines: Segment2D[] = [];
        if (item.segments && item.segments.length > 0) {
          const linesToClip: Segment2D[] = item.segments.map(seg => ({
            start: get2DFrom3D(seg.start, axis),
            end: get2DFrom3D(seg.end, axis)
          }));
          clippedLines = getClippedSegments(linesToClip, contours2D);
        }

        // Calculate Visual Center
        let visualCenter = { 
          x: item.bounds.minX + item.bounds.width / 2, 
          y: item.bounds.minY + item.bounds.height / 2, 
          radius: Math.min(item.bounds.width, item.bounds.height) / 4 
        };
        if (contours2D.length > 0) {
          visualCenter = getVisualCenter(contours2D, item.bounds);
        }

        dataMap.set(item.id, {
          contours2D,
          clippedLines,
          visualCenter
        });
      });
    });
    return dataMap;
  }, [sheets, slices, axis]);

  // Sync internal zoom if scale prop changes
  useEffect(() => {
    setViewScale(scale);
  }, [scale]);

  // Keep existing holding tabs synced to their placed slices after re-nesting or rotation changes
  useEffect(() => {
    if (sheets.length === 0) return;
    setHoldingTabs(prev => {
      if (prev.length === 0) return prev;
      let changed = false;
      const placedMap = new Map<number, { sheetId: number; item: Sheet['items'][number] }>();
      for (const s of sheets) {
        for (const it of s.items) {
          placedMap.set(it.id, { sheetId: s.id, item: it });
        }
      }

      const next = prev
        .map(tab => {
          const placed = placedMap.get(tab.sliceId);
          if (!placed) return null;
          const pt = transformLocalToSheet(tab.localX, tab.localY, placed.item);
          if (
            tab.sheetId !== placed.sheetId ||
            Math.abs(tab.sheetX - pt.x) > 0.01 ||
            Math.abs(tab.sheetY - pt.y) > 0.01
          ) {
            changed = true;
            return { ...tab, sheetId: placed.sheetId, sheetX: pt.x, sheetY: pt.y };
          }
          return tab;
        })
        .filter((t): t is HoldingTab => t !== null);

      if (next.length !== prev.length) changed = true;
      return changed ? next : prev;
    });

    setSelectedPart(prev => {
      if (!prev) return null;
      const stillExists = sheets.some(s => s.id === prev.sheetId && s.items.some(it => it.id === prev.sliceId));
      return stillExists ? prev : null;
    });
  }, [sheets]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleAutoHeal = () => {
    const { healedSlices, fixesCount } = autoHealSlices(slices, axis);
    if (onUpdateSlices) {
      onUpdateSlices(healedSlices);
    }
    showToast(`Vector Health: Repaired ${fixesCount} path gaps and duplicate vertices!`);
  };

  // Tab & Bridge management helpers
  const handleAutoGenerateTabs = () => {
    const generated = autoGenerateHoldingTabs(sheets, axis, tabSettings);
    setHoldingTabs(generated);
    showToast(`Auto-placed ${generated.length} holding tabs on outer cut perimeters!`);
  };

  const handleClearTabs = () => {
    setHoldingTabs([]);
    showToast('Cleared all holding tabs.');
  };

  // 3D Interlocking Joints helper
  const handleApplyJoints = () => {
    if (!jointConfig.enabled) {
      showToast('Interlocking joints are disabled in settings.');
      return;
    }
    setIsJointProcessing(true);
    try {
      const dummyMaterial: MaterialSettings = material || {
        width: sheets[0]?.width || 200,
        length: sheets[0]?.height || 200,
        thickness: 3,
        unit: unit
      };
      const { slices: jointSlices, keys } = generateInterlockingSlices(slices, axis, dummyMaterial, jointConfig);
      const allSlices = jointConfig.generateKeysOnSheet ? [...jointSlices, ...keys] : jointSlices;
      if (onUpdateSlices) {
        onUpdateSlices(allSlices);
      }
      showToast(`Generated interlocking mortises & ${keys.length} mating tenon keys!`);
    } catch (err: any) {
      showToast(`Error generating joints: ${err.message || 'Unknown'}`);
    } finally {
      setIsJointProcessing(false);
    }
  };

  // 2D Nesting Optimizer helper
  const handleReNest = async () => {
    setIsNestingProcessing(true);
    try {
      if (onReNest) {
        await onReNest(nestingSettings);
      } else {
        const dummyMaterial: MaterialSettings = material || {
          width: sheets[0]?.width || 200,
          length: sheets[0]?.height || 200,
          thickness: 3,
          unit: unit
        };
        const res = await nestSlices(slices, dummyMaterial, nestingSettings);
        setLocalNestingMetrics(res.metrics);
        if (onUpdateSlices) {
          onUpdateSlices([...slices]);
        }
      }
      showToast(`2D Nesting optimized via ${nestingSettings.engine.toUpperCase()}!`);
    } catch (err: any) {
      showToast(`Nesting error: ${err.message || 'Failed'}`);
    } finally {
      setIsNestingProcessing(false);
    }
  };

  const unplacedCount = sheets.reduce((acc, s) => acc + (s.unplaced?.length || 0), 0);

  const handleZoomIn = () => setViewScale(prev => Math.min(prev * 1.2, 5.0));
  const handleZoomOut = () => setViewScale(prev => Math.max(prev / 1.2, 0.1));
  const handleZoomReset = () => setViewScale(scale);

  // Mouse movement on canvas to update live coordinates relative to Machine Zero & Tab detection
  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || sheets.length === 0) return;

    const rect = canvas.getBoundingClientRect();
    const clientX = e.clientX - rect.left;
    const clientY = e.clientY - rect.top;

    const margin = 20;
    let accumY = margin;

    for (let i = 0; i < sheets.length; i++) {
      const sheet = sheets[i];
      const sheetW = sheet.width * viewScale;
      const sheetH = sheet.height * viewScale;

      if (clientX >= margin && clientX <= margin + sheetW && clientY >= accumY && clientY <= accumY + sheetH) {
        const localPxX = clientX - margin;
        const localPxY = clientY - accumY;
        const localX = localPxX / viewScale;
        const localY = localPxY / viewScale;

        let relX = localX;
        let relY = sheet.height - localY; // default bottom-left Cartesian

        if (machineOrigin === 'top-left') {
          relX = localX;
          relY = localY;
        } else if (machineOrigin === 'center') {
          relX = localX - sheet.width / 2;
          relY = (sheet.height / 2) - localY;
        } else if (machineOrigin === 'top-right') {
          relX = localX - sheet.width;
          relY = localY;
        } else if (machineOrigin === 'bottom-right') {
          relX = localX - sheet.width;
          relY = sheet.height - localY;
        }

        setCursorPos({ x: relX, y: relY, sheetIndex: i + 1 });

        // If holding tab tool is active, track nearest point or existing tab
        if (isTabToolActive) {
          const nearestTab = findNearestExistingTab(localX, localY, sheet.id, holdingTabs, 6);
          if (nearestTab) {
            setHoveredExistingTab(nearestTab);
            setHoveredTabPoint(null);
          } else {
            setHoveredExistingTab(null);
            const nearestContour = findNearestContourPoint(localX, localY, sheet, axis, 10);
            setHoveredTabPoint(nearestContour);
          }
        }
        return;
      }
      accumY += sheetH + margin;
    }
    setCursorPos(null);
    setHoveredTabPoint(null);
    setHoveredExistingTab(null);
  };

  const handleMouseLeave = () => {
    setCursorPos(null);
    setHoveredTabPoint(null);
    setHoveredExistingTab(null);
  };

  const nudgeSelectedPart = (dx: number, dy: number, rotateDelta: number = 0) => {
    if (!selectedPart || !onUpdateSheets) return;
    const updated = sheets.map(sheet => {
      if (sheet.id !== selectedPart.sheetId) return sheet;
      return {
        ...sheet,
        items: sheet.items.map(item => {
          if (item.id !== selectedPart.sliceId) return item;
          const nextRotation = rotateDelta ? ((item.rotation || 0) + rotateDelta) % (Math.PI * 2) : (item.rotation || 0);
          const angle = nextRotation;
          const rotW = item.bounds.width * Math.abs(Math.cos(angle)) + item.bounds.height * Math.abs(Math.sin(angle));
          const rotH = item.bounds.width * Math.abs(Math.sin(angle)) + item.bounds.height * Math.abs(Math.cos(angle));
          const maxX = Math.max(0, sheet.width - rotW);
          const maxY = Math.max(0, sheet.height - rotH);
          const nextX = Math.max(0, Math.min(maxX, item.x + dx));
          const nextY = Math.max(0, Math.min(maxY, item.y + dy));
          return { ...item, x: nextX, y: nextY, rotation: nextRotation };
        })
      };
    });
    onUpdateSheets(updated);
  };

  useEffect(() => {
    if (!selectedPart || isTabToolActive || activeModal !== null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); nudgeSelectedPart(-nudgeStep, 0); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); nudgeSelectedPart(nudgeStep, 0); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); nudgeSelectedPart(0, -nudgeStep); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); nudgeSelectedPart(0, nudgeStep); }
      else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); nudgeSelectedPart(0, 0, Math.PI / 2); }
      else if (e.key === 'Escape') { setSelectedPart(null); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleCanvasClick = (e: React.MouseEvent<HTMLElement>) => {
    if (isTabToolActive) {
      if (hoveredExistingTab) {
        setHoldingTabs(prev => prev.filter(t => t.id !== hoveredExistingTab.id));
        setHoveredExistingTab(null);
        showToast('Removed holding tab');
        return;
      }

      if (hoveredTabPoint) {
        const newTab: HoldingTab = {
          id: `tab-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          sliceId: hoveredTabPoint.sliceId,
          sheetId: hoveredTabPoint.sheetId,
          sheetX: hoveredTabPoint.sheetX,
          sheetY: hoveredTabPoint.sheetY,
          localX: hoveredTabPoint.localX,
          localY: hoveredTabPoint.localY,
          width: tabSettings.tabWidth,
          contourIndex: hoveredTabPoint.contourIndex,
          segmentIndex: hoveredTabPoint.segmentIndex,
          t: hoveredTabPoint.t
        };
        setHoldingTabs(prev => [...prev, newTab]);
        showToast(`Added holding tab (${tabSettings.tabWidth}mm bridge)`);
      }
      return;
    }

    // Select placed part on sheet for interactive nudging/rotation
    const canvas = canvasRef.current;
    if (!canvas || sheets.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.clientX - rect.left;
    const clientY = e.clientY - rect.top;
    const margin = 20;
    let accumY = margin;

    for (let i = 0; i < sheets.length; i++) {
      const sheet = sheets[i];
      const sheetW = sheet.width * viewScale;
      const sheetH = sheet.height * viewScale;
      if (clientX >= margin && clientX <= margin + sheetW && clientY >= accumY && clientY <= accumY + sheetH) {
        const localX = (clientX - margin) / viewScale;
        const localY = (clientY - accumY) / viewScale;
        // Check parts in reverse draw order (smallest/topmost bounding match)
        const hit = [...sheet.items].reverse().find(item => {
          const angle = item.rotation || 0;
          const rotW = item.bounds.width * Math.abs(Math.cos(angle)) + item.bounds.height * Math.abs(Math.sin(angle));
          const rotH = item.bounds.width * Math.abs(Math.sin(angle)) + item.bounds.height * Math.abs(Math.cos(angle));
          return localX >= item.x && localX <= item.x + rotW && localY >= item.y && localY <= item.y + rotH;
        });
        if (hit) {
          setSelectedPart({ sheetId: sheet.id, sliceId: hit.id });
        } else {
          setSelectedPart(null);
        }
        return;
      }
      accumY += sheetH + margin;
    }
    setSelectedPart(null);
  };

  // Main Canvas Drawing Routine
  const drawSheet = (ctx: CanvasRenderingContext2D, sheet: Sheet) => {
    const sheetW = sheet.width * viewScale;
    const sheetH = sheet.height * viewScale;

    // 1. Draw Stock Bed Background
    ctx.fillStyle = '#0f172a'; // slate-900
    ctx.fillRect(0, 0, sheetW, sheetH);
    ctx.strokeStyle = '#334155'; // slate-700
    ctx.lineWidth = 1;
    ctx.strokeRect(0, 0, sheetW, sheetH);

    // 2. Draw Safe Zone / Stock Margin Border
    if (showSafeZone && stockMargin > 0) {
      const sm = stockMargin * viewScale;
      if (sheetW > sm * 2 && sheetH > sm * 2) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)'; // Sky-400
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(sm, sm, sheetW - sm * 2, sheetH - sm * 2);
        ctx.setLineDash([]);
      }
    }

    // 3. Draw Machine Zero Datum Marker
    if (showOriginCrosshair) {
      let ox = 0;
      let oy = sheetH; // default bottom-left
      if (machineOrigin === 'top-left') {
        ox = 0;
        oy = 0;
      } else if (machineOrigin === 'center') {
        ox = sheetW / 2;
        oy = sheetH / 2;
      } else if (machineOrigin === 'top-right') {
        ox = sheetW;
        oy = 0;
      } else if (machineOrigin === 'bottom-right') {
        ox = sheetW;
        oy = sheetH;
      }

      ctx.save();
      ctx.strokeStyle = '#10b981'; // emerald-500
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ox, oy, 8, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(ox - 12, oy);
      ctx.lineTo(ox + 12, oy);
      ctx.moveTo(ox, oy - 12);
      ctx.lineTo(ox, oy + 12);
      ctx.stroke();

      ctx.fillStyle = '#10b981';
      ctx.font = 'bold 9px monospace';
      const labelOffset = (machineOrigin.includes('right') ? -32 : 12);
      ctx.fillText('(0,0)', ox + labelOffset, oy + (machineOrigin.includes('top') ? 14 : -6));
      ctx.restore();
    }

    // Find enabled operation configs
    const scoreOp = operations.find(o => o.id === 'score');
    const labelOp = operations.find(o => o.id === 'label');
    const insideOp = operations.find(o => o.id === 'inside-cut');
    const outsideOp = operations.find(o => o.id === 'outside-cut');

    // 4. Draw Placed Slice Items
    sheet.items.forEach(item => {
      const visualData = itemVisualDataMap.get(item.id);
      if (!visualData) return;

      const contours2D = visualData.contours2D;
      const classified = classifySliceContours(contours2D);
      const outer = classified.filter(c => !c.isHole).map(c => c.poly);
      const holes = classified.filter(c => c.isHole).map(c => c.poly);

      const isPartSelected = selectedPart?.sheetId === sheet.id && selectedPart?.sliceId === item.id;
      if (isPartSelected) {
        const angle = item.rotation || 0;
        const rotW = item.bounds.width * Math.abs(Math.cos(angle)) + item.bounds.height * Math.abs(Math.sin(angle));
        const rotH = item.bounds.width * Math.abs(Math.sin(angle)) + item.bounds.height * Math.abs(Math.cos(angle));
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.fillRect(item.x * viewScale, item.y * viewScale, rotW * viewScale, rotH * viewScale);
        ctx.strokeRect(item.x * viewScale, item.y * viewScale, rotW * viewScale, rotH * viewScale);
        ctx.restore();
      }

      ctx.save();

      // Position item on sheet
      ctx.translate(item.x * viewScale, item.y * viewScale);

      // Handle arbitrary part rotation
      if (item.rotation) {
        const angle = item.rotation;
        const w = item.bounds.width;
        const h = item.bounds.height;
        const rotW = w * Math.abs(Math.cos(angle)) + h * Math.abs(Math.sin(angle));
        const rotH = w * Math.abs(Math.sin(angle)) + h * Math.abs(Math.cos(angle));
        ctx.translate((rotW * viewScale) / 2, (rotH * viewScale) / 2);
        ctx.rotate(angle);
        ctx.translate(-(w * viewScale) / 2, -(h * viewScale) / 2);
      }

      const offsetX = -item.bounds.minX;
      const offsetY = -item.bounds.minY;

      // Draw Toolpath Kerf Visual Swath Ribbon if enabled
      if (toolComp.enabled && toolComp.showVisualSwath) {
        ctx.save();
        const halfKerf = (toolComp.kerfWidth / 2) * viewScale;
        ctx.strokeStyle = toolComp.toolType === 'laser' ? 'rgba(239, 68, 68, 0.22)' : 'rgba(168, 85, 247, 0.25)';
        ctx.lineWidth = halfKerf * 2;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        // Outer contour toolpath
        outer.forEach(poly => {
          if (poly.length < 2) return;
          ctx.beginPath();
          ctx.moveTo((poly[0].x + offsetX) * viewScale, (poly[0].y + offsetY) * viewScale);
          for (let p = 1; p < poly.length; p++) {
            ctx.lineTo((poly[p].x + offsetX) * viewScale, (poly[p].y + offsetY) * viewScale);
          }
          ctx.closePath();
          ctx.stroke();
        });

        // Inside holes toolpath
        holes.forEach(poly => {
          if (poly.length < 2) return;
          ctx.beginPath();
          ctx.moveTo((poly[0].x + offsetX) * viewScale, (poly[0].y + offsetY) * viewScale);
          for (let p = 1; p < poly.length; p++) {
            ctx.lineTo((poly[p].x + offsetX) * viewScale, (poly[p].y + offsetY) * viewScale);
          }
          ctx.closePath();
          ctx.stroke();
        });
        ctx.restore();
      }

      // 4A. OPERATION 1: SCORE / ENGRAVE LINES
      if (scoreOp && scoreOp.enabled && visualData.clippedLines.length > 0) {
        ctx.save();
        ctx.strokeStyle = scoreOp.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        visualData.clippedLines.forEach(seg => {
          ctx.moveTo((seg.start.x + offsetX) * viewScale, (seg.start.y + offsetY) * viewScale);
          ctx.lineTo((seg.end.x + offsetX) * viewScale, (seg.end.y + offsetY) * viewScale);
        });
        ctx.stroke();
        ctx.restore();
      }

      // 4B. OPERATION 3: INSIDE HOLES (Cut FIRST before outer shell)
      if (insideOp && insideOp.enabled && holes.length > 0) {
        ctx.save();
        ctx.strokeStyle = insideOp.color;
        ctx.lineWidth = 1.5;
        holes.forEach(poly => {
          if (poly.length < 2) return;
          ctx.beginPath();
          ctx.moveTo((poly[0].x + offsetX) * viewScale, (poly[0].y + offsetY) * viewScale);
          for (let p = 1; p < poly.length; p++) {
            ctx.lineTo((poly[p].x + offsetX) * viewScale, (poly[p].y + offsetY) * viewScale);
          }
          ctx.closePath();
          ctx.stroke();
        });
        ctx.restore();
      }

      // 4C. OPERATION 4: OUTSIDE PROFILE (Cut LAST)
      if (outsideOp && outsideOp.enabled && outer.length > 0) {
        ctx.save();
        ctx.strokeStyle = outsideOp.color;
        ctx.lineWidth = 2;
        outer.forEach(poly => {
          if (poly.length < 2) return;
          ctx.beginPath();
          ctx.moveTo((poly[0].x + offsetX) * viewScale, (poly[0].y + offsetY) * viewScale);
          for (let p = 1; p < poly.length; p++) {
            ctx.lineTo((poly[p].x + offsetX) * viewScale, (poly[p].y + offsetY) * viewScale);
          }
          ctx.closePath();
          ctx.stroke();
        });
        ctx.restore();
      }

      // 4D. DRAW 3D INTERLOCKING SLOTS (Mortise through-holes)
      if (item.joints && item.joints.length > 0) {
        item.joints.forEach(joint => {
          const jx = (joint.x + offsetX) * viewScale;
          const jy = (joint.y + offsetY) * viewScale;
          const jw = joint.width * viewScale;
          const jl = joint.length * viewScale;

          ctx.save();
          ctx.translate(jx, jy);
          if (joint.angle) ctx.rotate(joint.angle);

          // Mortise slot highlight
          ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
          ctx.strokeStyle = '#f59e0b'; // Amber-500
          ctx.lineWidth = 1.5;
          ctx.fillRect(-jw / 2, -jl / 2, jw, jl);
          ctx.strokeRect(-jw / 2, -jl / 2, jw, jl);

          // Chamfer lead-in guide
          ctx.strokeStyle = 'rgba(254, 240, 138, 0.6)';
          ctx.lineWidth = 0.8;
          ctx.setLineDash([1, 1]);
          ctx.strokeRect(-jw / 2 + 1, -jl / 2 + 1, Math.max(1, jw - 2), Math.max(1, jl - 2));

          ctx.restore();
        });
      }

      // 4E. CUT DIRECTION WINDING ARROWS
      if (showWindingArrows) {
        contours2D.forEach(poly => {
          if (poly.length < 3) return;
          const step = Math.max(1, Math.floor(poly.length / 4));
          for (let i = 0; i < poly.length; i += step) {
            const pA = poly[i];
            const pB = poly[(i + 1) % poly.length];
            const pAx = (pA.x + offsetX) * viewScale;
            const pAy = (pA.y + offsetY) * viewScale;
            const pBx = (pB.x + offsetX) * viewScale;
            const pBy = (pB.y + offsetY) * viewScale;

            const angle = Math.atan2(pBy - pAy, pBx - pAx);
            ctx.save();
            const mx = (pAx + pBx) / 2;
            const my = (pAy + pBy) / 2;
            ctx.translate(mx, my);
            ctx.rotate(angle);

            ctx.beginPath();
            ctx.moveTo(-5, -4);
            ctx.lineTo(5, 0);
            ctx.lineTo(-5, 4);
            ctx.fillStyle = '#06b6d4'; // Cyan arrow
            ctx.fill();
            ctx.restore();
          }
        });
      }

      ctx.restore(); // Exit rotated slice context

      // 5. DRAW LABELS & CROSSHAIRS (Always on top for readability)
      if (labelOp && labelOp.enabled) {
        const visualCenter = visualData.visualCenter;
        const sheetCenter = transformLocalToSheet(visualCenter.x, visualCenter.y, item);
        const cx = sheetCenter.x * viewScale;
        const cy = sheetCenter.y * viewScale;
        const safeRadius = visualCenter.radius;

        // Alignment Crosshair
        ctx.save();
        ctx.beginPath();
        ctx.strokeStyle = labelOp.color;
        ctx.lineWidth = 1;
        ctx.globalAlpha = 0.5;
        const armLen = Math.min(safeRadius * viewScale, 16);
        ctx.moveTo(cx - armLen, cy);
        ctx.lineTo(cx + armLen, cy);
        ctx.moveTo(cx, cy - armLen);
        ctx.lineTo(cx, cy + armLen);
        ctx.stroke();

        // Layer Label Text (consistent with SVG/DXF/G-code exporters)
        const label = Number.isInteger(item.id)
          ? `${item.id + 1}`
          : parseFloat(item.id.toFixed(2)).toString();
        if (safeRadius * viewScale > 6) {
          const widthConstraint = (safeRadius * 1.5 * viewScale) / (label.length * 0.65);
          const heightConstraint = safeRadius * 1.5 * viewScale;
          let fontSize = Math.min(widthConstraint, heightConstraint);
          fontSize = Math.min(fontSize, 50);

          if (fontSize >= 7) {
            ctx.fillStyle = labelOp.color;
            ctx.globalAlpha = 0.95;
            ctx.font = `bold ${fontSize}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, cx, cy);
          }
        }
        ctx.restore();
      }
    });

    // 6. DRAW HOLDING TABS & BRIDGES PLACED ON THIS SHEET
    const currentSheetTabs = holdingTabs.filter(t => t.sheetId === sheet.id);
    currentSheetTabs.forEach(tab => {
      const tx = tab.sheetX * viewScale;
      const ty = tab.sheetY * viewScale;
      const tw = Math.max(5, tab.width * viewScale);
      const isHovered = hoveredExistingTab?.id === tab.id;

      ctx.save();
      // Outer Glowing Bridge Pill
      ctx.fillStyle = isHovered ? '#ef4444' : '#f59e0b'; // Red if hovered for delete, amber normally
      ctx.strokeStyle = isHovered ? '#ffffff' : '#78350f';
      ctx.lineWidth = 1.5;

      ctx.beginPath();
      ctx.roundRect(tx - tw / 2, ty - 5, tw, 10, 3);
      ctx.fill();
      ctx.stroke();

      // White bridge gap line indicating uncut break
      ctx.beginPath();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.moveTo(tx - tw / 2 + 1, ty);
      ctx.lineTo(tx + tw / 2 - 1, ty);
      ctx.stroke();

      // Text badge tag
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(isHovered ? '× REMOVE' : `TAB ${tab.width}mm`, tx, ty - 8);
      ctx.restore();
    });

    // 7. DRAW HOVERED TAB PREVIEW (When click-to-place tool is active)
    if (isTabToolActive && hoveredTabPoint && hoveredTabPoint.sheetId === sheet.id && !hoveredExistingTab) {
      const hx = hoveredTabPoint.sheetX * viewScale;
      const hy = hoveredTabPoint.sheetY * viewScale;
      const tw = Math.max(6, tabSettings.tabWidth * viewScale);

      ctx.save();
      ctx.fillStyle = 'rgba(245, 158, 11, 0.4)';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.setLineDash([2, 2]);

      ctx.beginPath();
      ctx.roundRect(hx - tw / 2, hy - 6, tw, 12, 4);
      ctx.fill();
      ctx.stroke();

      // Pulsing label
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`+ CLICK TO ADD (${tabSettings.tabWidth}mm)`, hx, hy - 9);
      ctx.restore();
    }
  };

  // Re-draw canvas on any setting or zoom change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || sheets.length === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const margin = 20;
    const totalHeight = sheets.reduce((acc, sheet) => acc + (sheet.height * viewScale) + margin, 0);
    const maxWidth = sheets.reduce((acc, sheet) => Math.max(acc, sheet.width * viewScale), 0);

    const safeWidth = Math.min(maxWidth + margin * 2, 16000);
    const safeHeight = Math.min(totalHeight + margin + 50, 16000);

    canvas.width = Math.max(safeWidth, 400);
    canvas.height = safeHeight;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    let currentY = margin;
    sheets.forEach((sheet, index) => {
      ctx.save();
      ctx.translate(margin, currentY);

      // Sheet Header Title
      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 12px Inter, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(`Sheet #${sheet.id + 1} (${sheet.width.toFixed(1)} × ${sheet.height.toFixed(1)} ${unit}) — ${sheet.items.length} parts`, 0, -6);

      drawSheet(ctx, sheet);
      ctx.restore();
      currentY += (sheet.height * viewScale) + margin;
    });

  }, [
    sheets, 
    slices, 
    viewScale, 
    axis, 
    unplacedCount, 
    subtractiveConfig, 
    toolComp, 
    operations, 
    machineOrigin, 
    stockMargin,
    showOriginCrosshair,
    showSafeZone,
    showOpenLoops,
    showSharpCorners,
    showWindingArrows,
    holdingTabs,
    isTabToolActive,
    hoveredTabPoint,
    hoveredExistingTab,
    tabSettings,
    jointConfig,
    selectedPart
  ]);

  const handleExportSVG = () => {
    const svgContent = generateSVG(sheets, slices, axis, unit, subtractiveConfig);
    downloadFile(svgContent, 'slicer-forge-subtractive-cam.svg', 'image/svg+xml');
    showToast('Exported CAM-Ready SVG with color layers & holding tabs!');
  };

  const handleExportDXF = () => {
    const dxfContent = generateDXF(sheets, slices, axis, subtractiveConfig);
    downloadFile(dxfContent, 'slicer-forge-subtractive-cam.dxf', 'application/dxf');
    showToast('Exported AutoCAD DXF with 05_HOLDING_TABS & inside/outside cut layers!');
  };

  const handleExportPDF = () => {
    generatePDF(sheets, slices, axis, unit);
  };

  const handleExportGCode = () => {
    const gcode = generateGCode(sheets, slices, axis, unit, subtractiveConfig, gcodeOptions);
    downloadFile(gcode, `slicer-forge-${gcodeOptions.machineMode}.nc`, 'text/plain');
    showToast(`Exported ${gcodeOptions.machineMode.toUpperCase()} G-Code (.nc) with ${holdingTabs.length} holding tab breaks!`);
  };

  const handleExportZip = async () => {
    if (isZipExporting) return;
    setIsZipExporting(true);
    try {
      const blob = await generateCAMZipBundle(sheets, slices, axis, unit, subtractiveConfig, gcodeOptions);
      downloadFile(blob, `slicer-forge-cam-bundle-${sheets.length}-sheets.zip`, 'application/zip');
      showToast(`Downloaded ${sheets.length}-sheet CAM ZIP bundle (SVG + DXF + G-Code)!`);
    } catch (err) {
      console.error('ZIP export error:', err);
      showToast('Failed to build CAM ZIP archive.');
    } finally {
      setIsZipExporting(false);
    }
  };

  if (sheets.length === 0) {
    return <div className="flex items-center justify-center h-full text-slate-500">No sheets generated</div>;
  }

  return (
    <div className="relative h-full w-full flex flex-col bg-slate-950 overflow-hidden">
      
      {/* Toast Notification */}
      {toastMessage && (
        <div className="absolute top-4 left-1/2 transform -translate-x-1/2 z-50 bg-indigo-600 text-white text-xs font-semibold px-4 py-2 rounded-xl shadow-2xl border border-indigo-400/30 flex items-center space-x-2 animate-fade-in">
          <Sparkles className="w-4 h-4" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Unplaced Parts Warning */}
      {unplacedCount > 0 && (
        <div className="bg-rose-950/80 border-b border-rose-500/50 text-rose-200 px-4 py-2 text-xs flex items-center justify-center flex-shrink-0 z-20">
          <AlertTriangle className="w-4 h-4 mr-2 text-rose-400 flex-shrink-0" />
          <span>
            <strong>{unplacedCount} part(s)</strong> do not fit on current sheet dimensions. Adjust stock size or run 2D Nesting Optimizer.
          </span>
        </div>
      )}

      {/* Floating Active Tab Bridge Tool Indicator */}
      {isTabToolActive && (
        <div className="bg-amber-950/90 border-b border-amber-500/60 px-4 py-1.5 text-xs text-amber-200 flex items-center justify-between z-20 shadow-md">
          <div className="flex items-center space-x-2">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping"></span>
            <span>
              <strong>Holding Tab Tool Active:</strong> Click any part cut perimeter to add a bridge tab. Click an existing amber tab to remove it.
            </span>
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={() => setActiveModal('tabs')}
              className="px-2.5 py-0.5 bg-amber-900/60 hover:bg-amber-800 border border-amber-600 text-[11px] rounded font-semibold text-white transition-colors"
            >
              Tab Settings
            </button>
            <button
              onClick={() => setIsTabToolActive(false)}
              className="px-2.5 py-0.5 bg-slate-800 hover:bg-slate-700 text-[11px] rounded font-semibold text-slate-300 transition-colors"
            >
              Exit Tool
            </button>
          </div>
        </div>
      )}

      {/* TOP CONTROL TOOLBAR: ADVANCED SUBTRACTIVE SUITE */}
      <div className="bg-slate-900/95 border-b border-slate-800 p-2.5 flex flex-wrap items-center justify-between gap-2 z-20 shadow-lg">
        
        {/* Left: CAM Tool Palette */}
        <div className="flex flex-wrap items-center gap-1.5">
          
          {/* Tool 1: Vector Health */}
          <button
            onClick={() => setActiveModal('health')}
            className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
              healthReport.score >= 90
                ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-300 hover:bg-emerald-900/50'
                : 'bg-amber-950/40 border-amber-500/50 text-amber-300 hover:bg-amber-900/50 animate-pulse'
            }`}
            title="Inspect 2D cut vectors for open loops, duplicate edges, and sharp corners"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Health</span>
            <span className="px-1.5 py-0.2 rounded font-mono text-[10px] bg-slate-900/80 border border-current">
              {healthReport.score}%
            </span>
          </button>

          {/* Tool 2: Operations Hierarchy */}
          <button
            onClick={() => setActiveModal('operations')}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800/90 border border-slate-700 text-slate-200 hover:text-white hover:border-indigo-500 transition-all"
            title="Manage layer cutting sequence: Score -> Label -> Inside Holes -> Outer Profile"
          >
            <Layers className="w-3.5 h-3.5 text-indigo-400" />
            <span>Layers</span>
          </button>

          {/* Tool 3: Toolpath Kerf */}
          <button
            onClick={() => setActiveModal('kerf')}
            className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
              toolComp.enabled
                ? 'bg-indigo-950/60 border-indigo-500 text-indigo-200 shadow-sm'
                : 'bg-slate-800/90 border-slate-700 text-slate-300 hover:text-white'
            }`}
            title="Configure tool diameter or laser beam kerf offset"
          >
            <Disc className="w-3.5 h-3.5 text-cyan-400" />
            <span>Kerf</span>
            <span className="px-1.5 py-0.2 rounded font-mono text-[10px] bg-slate-900 text-slate-300 border border-slate-700">
              {toolComp.enabled ? `${toolComp.kerfWidth}mm` : 'Off'}
            </span>
          </button>

          {/* Tool 4: Machine Zero */}
          <button
            onClick={() => setActiveModal('origin')}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800/90 border border-slate-700 text-slate-200 hover:text-white hover:border-emerald-500 transition-all"
            title="Set Machine Zero (0,0) datum point"
          >
            <Crosshair className="w-3.5 h-3.5 text-emerald-400" />
            <span>Zero: {machineOrigin}</span>
          </button>

          <div className="w-px h-5 bg-slate-700 mx-0.5 hidden sm:block"></div>

          {/* Tool 5: Holding Tabs & Bridges */}
          <div className="flex items-center bg-slate-800/90 rounded-lg border border-slate-700 p-0.5">
            <button
              onClick={() => setIsTabToolActive(!isTabToolActive)}
              className={`flex items-center space-x-1.5 px-2.5 py-1 rounded text-xs font-semibold transition-all ${
                isTabToolActive
                  ? 'bg-amber-500 text-slate-950 font-bold shadow-md'
                  : 'text-amber-400 hover:text-white'
              }`}
              title="Click anywhere on part boundaries to place Holding Tabs (Bridges)"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Tabs</span>
              <span className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
                isTabToolActive ? 'bg-amber-950 text-amber-200' : 'bg-slate-900 text-amber-400 border border-amber-500/40'
              }`}>
                {holdingTabs.length}
              </span>
            </button>

            <button
              onClick={() => setActiveModal('tabs')}
              className="px-1.5 py-1 text-slate-400 hover:text-white rounded transition-colors text-[10px]"
              title="Open Tab Settings & Auto-generation"
            >
              Config
            </button>
          </div>

          {/* Tool 6: 2D Nesting Optimizer (SVGNest / DeepNest) */}
          <button
            onClick={() => setActiveModal('nesting')}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800/90 border border-slate-700 text-slate-200 hover:text-white hover:border-indigo-500 transition-all"
            title="DeepNest multi-angle vector nesting engine with interior cavity packing"
          >
            <Boxes className="w-3.5 h-3.5 text-indigo-400" />
            <span>2D Nesting</span>
            {localNestingMetrics && (
              <span className="px-1.5 py-0.2 rounded font-mono text-[10px] bg-indigo-950 text-indigo-300 border border-indigo-700">
                {localNestingMetrics.utilizationPercent.toFixed(1)}%
              </span>
            )}
          </button>

          {/* Tool 7: 3D Interlocking Joints */}
          <button
            onClick={() => setActiveModal('joints')}
            className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
              jointConfig.enabled
                ? 'bg-amber-950/40 border-amber-500/60 text-amber-300 shadow-sm'
                : 'bg-slate-800/90 border-slate-700 text-slate-300 hover:text-white'
            }`}
            title="Automatic Mortise & Tenon / Finger-Joint generation for 3D stackable assembly"
          >
            <Puzzle className="w-3.5 h-3.5 text-amber-400" />
            <span>3D Joints</span>
            <span className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
              jointConfig.enabled ? 'bg-amber-950 text-amber-300 border border-amber-700' : 'bg-slate-900 text-slate-400'
            }`}>
              {jointConfig.enabled ? 'On' : 'Off'}
            </span>
          </button>

        </div>

        {/* Right: Zoom & Export Controls */}
        <div className="flex items-center space-x-2">
          {/* Zoom Buttons */}
          <div className="flex items-center bg-slate-800 rounded-lg border border-slate-700 p-1">
            <button 
              onClick={handleZoomOut}
              className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-700 transition-colors"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono font-medium text-slate-300 w-12 text-center select-none">
              {Math.round(viewScale * 100)}%
            </span>
            <button 
              onClick={handleZoomIn}
              className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-700 transition-colors"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-3 bg-slate-700 mx-1"></div>
            <button 
              onClick={handleZoomReset}
              className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-700 transition-colors"
              title="Reset Zoom"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* CAM Export Group */}
          <div className="flex items-center bg-slate-800 rounded-lg border border-slate-700 p-1 space-x-1">
            <button 
              onClick={handleExportSVG}
              className="flex items-center px-2.5 py-1 text-slate-200 hover:bg-indigo-600 hover:text-white rounded text-xs font-semibold transition-colors"
              title="Export CAM Layered SVG with inside/outside color coding and toolpath offset"
            >
              <Download className="w-3 h-3 mr-1" />
              SVG
            </button>
            <button 
              onClick={handleExportDXF}
              className="flex items-center px-2.5 py-1 text-slate-200 hover:bg-indigo-600 hover:text-white rounded text-xs font-semibold transition-colors"
              title="Export AutoCAD DXF with 05_HOLDING_TABS & inside/outside cut layers"
            >
              <Download className="w-3 h-3 mr-1" />
              DXF
            </button>
            <button 
              onClick={handleExportPDF}
              className="flex items-center px-2.5 py-1 text-slate-200 hover:bg-indigo-600 hover:text-white rounded text-xs font-semibold transition-colors"
              title="Export 1:1 Printable PDF"
            >
              <Download className="w-3 h-3 mr-1" />
              PDF
            </button>
            <button 
              onClick={() => setActiveModal('gcode')}
              className="flex items-center px-2.5 py-1 text-emerald-300 hover:bg-emerald-600 hover:text-white rounded text-xs font-semibold transition-colors"
              title="Configure & export Laser / CNC Router G-Code (.nc)"
            >
              <Terminal className="w-3 h-3 mr-1" />
              G-Code
            </button>
            <button 
              onClick={handleExportZip}
              disabled={isZipExporting}
              className="flex items-center px-2.5 py-1 bg-indigo-600/80 hover:bg-indigo-500 disabled:opacity-50 text-white rounded text-xs font-semibold transition-colors"
              title="Download per-sheet SVG, DXF, and G-Code files in one ZIP bundle"
            >
              <Archive className="w-3 h-3 mr-1" />
              {isZipExporting ? 'Zipping...' : 'ZIP All'}
            </button>
          </div>
        </div>

      </div>

      {/* MODAL DIALOGS FOR CAM SUITE */}
      
      {/* 1. Vector Health Check Modal */}
      <VectorHealthModal
        isOpen={activeModal === 'health'}
        onClose={() => setActiveModal(null)}
        report={healthReport}
        onAutoHeal={handleAutoHeal}
        showOpenLoops={showOpenLoops}
        setShowOpenLoops={setShowOpenLoops}
        showSharpCorners={showSharpCorners}
        setShowSharpCorners={setShowSharpCorners}
        showWindingArrows={showWindingArrows}
        setShowWindingArrows={setShowWindingArrows}
      />

      {/* 2. Operations Hierarchy Panel Modal */}
      {activeModal === 'operations' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <OperationsPanel
            operations={operations}
            onChangeOperations={setOperations}
            isOpen={true}
            onClose={() => setActiveModal(null)}
          />
        </div>
      )}

      {/* 3. Kerf & Tool Compensation Panel Modal */}
      {activeModal === 'kerf' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <KerfCompensationPanel
            settings={toolComp}
            onChange={setToolComp}
            isOpen={true}
            onClose={() => setActiveModal(null)}
            unit={unit}
          />
        </div>
      )}

      {/* 4. Origin Indicator Controls Modal */}
      {activeModal === 'origin' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="relative">
            <OriginIndicatorControls
              origin={machineOrigin}
              onChangeOrigin={setMachineOrigin}
              showOriginCrosshair={showOriginCrosshair}
              onToggleCrosshair={setShowOriginCrosshair}
              stockMargin={stockMargin}
              onChangeMargin={setStockMargin}
              showSafeZone={showSafeZone}
              onToggleSafeZone={setShowSafeZone}
              unit={unit}
            />
            <button
              onClick={() => setActiveModal(null)}
              className="absolute top-4 right-4 text-xs font-semibold px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* 5. Holding Tabs & Bridges Modal */}
      <TabBridgePanel
        isOpen={activeModal === 'tabs'}
        onClose={() => setActiveModal(null)}
        settings={tabSettings}
        onChangeSettings={setTabSettings}
        tabs={holdingTabs}
        onClearAll={handleClearTabs}
        onAutoGenerate={handleAutoGenerateTabs}
        unit={unit}
        isTabToolActive={isTabToolActive}
        onToggleTabTool={() => setIsTabToolActive(!isTabToolActive)}
      />

      {/* 6. 2D Nesting Optimizer Modal */}
      <NestingOptimizerModal
        isOpen={activeModal === 'nesting'}
        onClose={() => setActiveModal(null)}
        settings={nestingSettings}
        onChangeSettings={setNestingSettings}
        onReNest={handleReNest}
        metrics={localNestingMetrics}
        isProcessing={isNestingProcessing}
        unit={unit}
      />

      {/* 7. Automatic 3D Interlocking Joints Modal */}
      <InterlockingJointsModal
        isOpen={activeModal === 'joints'}
        onClose={() => setActiveModal(null)}
        config={jointConfig}
        onChangeConfig={setJointConfig}
        onApplyJoints={handleApplyJoints}
        isProcessing={isJointProcessing}
        unit={unit}
        materialThickness={material?.thickness || 3}
      />

      {/* 8. Direct G-Code Export Settings Modal */}
      {activeModal === 'gcode' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <Terminal className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="text-sm font-bold text-white">Direct G-Code CAM Export</h3>
                  <p className="text-[11px] text-slate-400">GRBL / LightBurn / Marlin compatible (.nc)</p>
                </div>
              </div>
              <button onClick={() => setActiveModal(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="flex bg-slate-800 p-1 rounded-xl border border-slate-700">
                <button
                  type="button"
                  onClick={() => setGcodeOptions(prev => ({ ...prev, machineMode: 'laser' }))}
                  className={`flex-1 py-1.5 rounded-lg font-semibold transition-colors ${
                    gcodeOptions.machineMode === 'laser' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Laser Cutter (M3/M5)
                </button>
                <button
                  type="button"
                  onClick={() => setGcodeOptions(prev => ({ ...prev, machineMode: 'cnc' }))}
                  className={`flex-1 py-1.5 rounded-lg font-semibold transition-colors ${
                    gcodeOptions.machineMode === 'cnc' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  CNC Router (Z-Plunge)
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Cut Feed ({unit}/min)</label>
                  <input
                    type="number"
                    min="1"
                    value={gcodeOptions.feedRate}
                    onChange={(e) => setGcodeOptions(prev => ({ ...prev, feedRate: Math.max(1, Number(e.target.value) || 1200) }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Rapid Travel ({unit}/min)</label>
                  <input
                    type="number"
                    min="1"
                    value={gcodeOptions.travelSpeed}
                    onChange={(e) => setGcodeOptions(prev => ({ ...prev, travelSpeed: Math.max(1, Number(e.target.value) || 3000) }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  />
                </div>

                {gcodeOptions.machineMode === 'laser' ? (
                  <>
                    <div>
                      <label className="block text-slate-400 mb-1">Cut Power (S0–1000)</label>
                      <input
                        type="number"
                        min="0"
                        max="10000"
                        value={gcodeOptions.laserPower}
                        onChange={(e) => setGcodeOptions(prev => ({ ...prev, laserPower: Math.max(0, Number(e.target.value) || 1000) }))}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Score Power (S)</label>
                      <input
                        type="number"
                        min="0"
                        max="10000"
                        value={gcodeOptions.scorePower}
                        onChange={(e) => setGcodeOptions(prev => ({ ...prev, scorePower: Math.max(0, Number(e.target.value) || 250) }))}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-slate-400 mb-1">Cut Depth ({unit})</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={gcodeOptions.cutDepth}
                        onChange={(e) => setGcodeOptions(prev => ({ ...prev, cutDepth: Math.max(0.1, Number(e.target.value) || 3.2) }))}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Safe Z Height ({unit})</label>
                      <input
                        type="number"
                        step="0.5"
                        min="1"
                        value={gcodeOptions.safeZ}
                        onChange={(e) => setGcodeOptions(prev => ({ ...prev, safeZ: Math.max(1, Number(e.target.value) || 5) }))}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 text-[11px] text-slate-400">
                Origin: <strong className="text-emerald-300">{machineOrigin}</strong> &bull; Kerf Comp:{' '}
                <strong className="text-slate-200">{toolComp.enabled ? `${toolComp.kerfWidth}${unit}` : 'Off'}</strong> &bull; Holding Tabs:{' '}
                <strong className="text-amber-300">{holdingTabs.length}</strong>
              </div>
            </div>
            <div className="p-4 bg-slate-950/60 border-t border-slate-800 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-slate-800"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  handleExportGCode();
                  setActiveModal(null);
                }}
                className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 flex items-center space-x-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .nc G-Code</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MAIN CANVAS SCROLL AREA */}
      <div 
        className={`overflow-auto flex-grow bg-slate-950 p-6 flex justify-center items-start relative select-none ${
          isTabToolActive ? 'cursor-pointer' : 'cursor-crosshair'
        }`}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onClick={handleCanvasClick}
      >
        <canvas 
          ref={canvasRef} 
          className="shadow-2xl rounded border border-slate-800 transition-shadow" 
        />

        {/* Selected Part Interactive Nudge Bar */}
        {selectedPart && !isTabToolActive && onUpdateSheets && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed bottom-14 left-1/2 -translate-x-1/2 z-30 bg-slate-900/95 backdrop-blur border border-sky-500/50 rounded-xl px-3 py-2 shadow-2xl flex items-center space-x-2 text-xs"
          >
            <span className="font-bold text-sky-300 px-1.5">
              Part #{Number.isInteger(selectedPart.sliceId) ? selectedPart.sliceId + 1 : parseFloat(selectedPart.sliceId.toFixed(2))}
            </span>
            <div className="flex items-center bg-slate-800 rounded-lg p-0.5 border border-slate-700">
              {[1, 2, 5, 10].map(step => (
                <button
                  key={step}
                  type="button"
                  onClick={() => setNudgeStep(step)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                    nudgeStep === step ? 'bg-sky-600 text-white font-bold' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {step}{unit}
                </button>
              ))}
            </div>
            <div className="flex items-center space-x-1">
              <button type="button" onClick={() => nudgeSelectedPart(-nudgeStep, 0)} className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-200" title="Nudge Left (←)">
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => nudgeSelectedPart(0, -nudgeStep)} className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-200" title="Nudge Up (↑)">
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => nudgeSelectedPart(0, nudgeStep)} className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-200" title="Nudge Down (↓)">
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => nudgeSelectedPart(nudgeStep, 0)} className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-200" title="Nudge Right (→)">
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => nudgeSelectedPart(0, 0, Math.PI / 2)} className="flex items-center space-x-1 px-2 py-1 bg-slate-800 hover:bg-indigo-600 rounded text-slate-200 font-medium" title="Rotate 90° (R)">
                <RotateCw className="w-3.5 h-3.5" />
                <span>90°</span>
              </button>
            </div>
            <button type="button" onClick={() => setSelectedPart(null)} className="p-1 text-slate-400 hover:text-white" title="Deselect (Esc)">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* FLOATING STATUS BAR & DATUM COORDINATE TRACKER */}
      <div className="bg-slate-900/95 backdrop-blur-md border-t border-slate-800 px-4 py-2 flex flex-wrap items-center justify-between text-xs text-slate-400 z-10">
        
        {/* Left: Real-time Cursor Coordinates relative to Machine Zero */}
        <div className="flex items-center space-x-3 font-mono">
          <div className="flex items-center space-x-1.5 text-emerald-400 font-semibold">
            <Crosshair className="w-3.5 h-3.5" />
            <span>(0,0) Datum: {machineOrigin}</span>
          </div>

          <div className="w-px h-3.5 bg-slate-700"></div>

          {cursorPos ? (
            <div className="flex items-center space-x-2 text-slate-200">
              <span className="text-slate-400">Sheet #{cursorPos.sheetIndex}:</span>
              <span>X: <strong className="text-white">{cursorPos.x.toFixed(2)}</strong> {unit}</span>
              <span>Y: <strong className="text-white">{cursorPos.y.toFixed(2)}</strong> {unit}</span>
            </div>
          ) : (
            <span className="text-slate-500 italic">Hover over sheet to inspect machine coordinates</span>
          )}
        </div>

        {/* Right: Quick Canvas Overlay Toggles */}
        <div className="flex items-center space-x-3 text-[11px]">
          <button 
            onClick={() => setShowOriginCrosshair(!showOriginCrosshair)}
            className={`flex items-center space-x-1 px-2 py-0.5 rounded transition-colors ${
              showOriginCrosshair ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-700/50' : 'text-slate-500 hover:text-slate-300'
            }`}
            title="Toggle Machine Zero Crosshair Reticle"
          >
            <Crosshair className="w-3 h-3" />
            <span>Home Marker</span>
          </button>

          <button 
            onClick={() => setToolComp(prev => ({ ...prev, showVisualSwath: !prev.showVisualSwath }))}
            className={`flex items-center space-x-1 px-2 py-0.5 rounded transition-colors ${
              toolComp.showVisualSwath && toolComp.enabled ? 'bg-indigo-950/60 text-indigo-300 border border-indigo-700/50' : 'text-slate-500 hover:text-slate-300'
            }`}
            title="Toggle Visual Toolpath Kerf Ribbon"
          >
            <Disc className="w-3 h-3" />
            <span>Kerf Swath</span>
          </button>

          <button 
            onClick={() => setShowSafeZone(!showSafeZone)}
            className={`flex items-center space-x-1 px-2 py-0.5 rounded transition-colors ${
              showSafeZone ? 'bg-sky-950/60 text-sky-300 border border-sky-700/50' : 'text-slate-500 hover:text-slate-300'
            }`}
            title="Toggle Stock Margin / Safe Zone Boundary"
          >
            <Shield className="w-3 h-3" />
            <span>Safe Margin</span>
          </button>

          <button 
            onClick={() => setShowWindingArrows(!showWindingArrows)}
            className={`flex items-center space-x-1 px-2 py-0.5 rounded transition-colors ${
              showWindingArrows ? 'bg-cyan-950/60 text-cyan-300 border border-cyan-700/50' : 'text-slate-500 hover:text-slate-300'
            }`}
            title="Toggle Cut Path Direction Arrows"
          >
            <Compass className="w-3 h-3" />
            <span>Cut Direction</span>
          </button>
        </div>

      </div>

    </div>
  );
};

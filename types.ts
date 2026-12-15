import * as THREE from 'three';

export enum Axis {
  X = 'x',
  Y = 'y',
  Z = 'z',
}

export interface MaterialSettings {
  width: number;
  length: number;
  thickness: number;
  unit: 'mm' | 'in';
}

export interface SliceSettings {
  axis: Axis;
  layerHeight: number; // or calculated from count
  mode: 'count' | 'height';
  count: number;
  syncWithMaterial?: boolean;
  nestingOrder?: 'optimized' | 'sequential';
}

export interface LineSegment {
  start: THREE.Vector3;
  end: THREE.Vector3;
}

export interface Slice {
  id: number;
  zHeight: number; // Position along the slice axis
  segments: LineSegment[];
  contours: THREE.Vector3[][]; // Connected paths for fabrication
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
  joints?: InterlockingSlot[];
  holdingTabs?: HoldingTab[];
  baseContourCount?: number;
}

export interface PlacedSlice extends Slice {
  x: number;
  y: number;
  rotation: number; // In radians
  sheetId: number;
}

export interface Sheet {
  id: number;
  width: number;
  height: number;
  items: PlacedSlice[];
  unplaced?: PlacedSlice[];
}

export interface ModelStats {
    dimensions: { x: number, y: number, z: number };
    volume: number;
    triangleCount: number;
}

export type MachineOrigin = 'bottom-left' | 'top-left' | 'center' | 'bottom-right' | 'top-right';

export interface ToolCompensationSettings {
  enabled: boolean;
  toolType: 'laser' | 'cnc';
  kerfWidth: number; // in mm
  offsetMode: 'smart' | 'outside' | 'inside' | 'center';
  showVisualSwath: boolean;
}

export type SubtractiveOperationType = 'score' | 'label' | 'inside-cut' | 'outside-cut';

export interface SubtractiveOperation {
  id: SubtractiveOperationType;
  name: string;
  typeLabel: string;
  color: string;
  enabled: boolean;
  order: number;
  description: string;
  speedPowerHint?: string;
}

// --- Holding Tabs (Bridges) for Laser/CNC ---
export interface HoldingTab {
  id: string;
  sliceId: number;
  sheetId: number;
  // Local coordinate within the placed slice or global sheet space
  sheetX: number; // in sheet mm
  sheetY: number; // in sheet mm
  localX: number; // in slice local mm
  localY: number; // in slice local mm
  width: number; // in mm (e.g. 1.5mm)
  contourIndex: number;
  segmentIndex: number;
  t: number; // 0 to 1 position along segment
}

export interface TabSettings {
  enabled: boolean;
  tabWidth: number; // in mm, e.g. 1.5mm
  autoTabMinParts: boolean;
  autoTabSpacing: number; // e.g. 40mm between tabs
  tabsPerContour: number; // default 2 or 4
  bridgeType: 'break-gap' | 'cnc-ramp';
}

// --- 3D-to-2D Interlocking Joints (Mortise & Tenon / Finger-Joints / Slotted Grid) ---
export type JointType = 'mortise-tenon' | 'cross-lap' | 'finger-joint';

export interface InterlockingSlot {
  id: string;
  type: 'mortise' | 'tenon' | 'lap-slot';
  x: number; // center x in slice coordinates (mm)
  y: number; // center y in slice coordinates (mm)
  width: number; // slot width (matches material thickness + clearance)
  length: number; // slot length (e.g. 10mm - 18mm)
  angle: number; // in radians
  orientationKey?: boolean; // asymmetric key to prevent wrong assembly
}

export interface JointConfig {
  enabled: boolean;
  jointType: JointType;
  slotCount: number; // e.g. 2 or 4 registration slots per piece
  tabWidth: number; // in mm, usually defaults to material thickness
  tabLength: number; // in mm, e.g. 12mm
  clearance: number; // kerf fit clearance, e.g. 0.15mm
  orientationKey: boolean; // asymmetric keying to ensure correct 3D orientation
  generateKeysOnSheet: boolean; // synthesize mating interlocking keys onto sheets
  chamferLeadIn: boolean; // lead-in chamfer on tenons for easy push-fit insertion
  dogboneFillets?: boolean; // CNC corner relief fillets for router endmills
  toolDiameter?: number; // CNC bit diameter in mm (default 3.175mm)
}

export interface MachineProfile {
  id: string;
  name: string;
  material: MaterialSettings;
  builtIn?: boolean;
}

// --- Advanced DeepNest / SVGNest Engine Config ---
export type NestEngineMode = 'deepnest' | 'guillotine';

export interface NestingSettings {
  engine: NestEngineMode;
  rotations: number; // 2 (0, 90), 4 (0, 90, 180, 270), 8 (every 45 deg)
  partInPart: boolean; // Pack smaller parts inside large interior holes/cavities
  partSpacing: number; // in mm, default 3mm - 5mm
  sheetMargin: number; // in mm, default 5mm
  iterations: number; // 1 to 5 optimization passes
  strategy: 'optimized' | 'sequential';
}

export interface NestingMetrics {
  totalParts: number;
  placedParts: number;
  unplacedParts: number;
  sheetCount: number;
  sheetAreaTotal: number;
  partAreaTotal: number;
  utilizationPercent: number; // e.g. 78.4%
  savedSheetsCount: number;
}

export interface SubtractiveConfig {
  machineOrigin: MachineOrigin;
  stockMargin: number; // in mm or in
  toolComp: ToolCompensationSettings;
  operations: SubtractiveOperation[];
  showHealthOverlay: boolean;
  showOriginCrosshair: boolean;
  showSafeZone: boolean;
  showWindingArrows: boolean;
  showSharpCorners: boolean;
  showOpenLoops: boolean;
  tabSettings?: TabSettings;
  holdingTabs?: HoldingTab[];
  jointConfig?: JointConfig;
}

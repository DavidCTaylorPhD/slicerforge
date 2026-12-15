import * as THREE from 'three';
import { Slice, Axis, MaterialSettings, JointConfig, InterlockingSlot } from '../types';
import { isPointInPoly, Point2D } from './modifier';

export const DEFAULT_JOINT_CONFIG: JointConfig = {
  enabled: false,
  jointType: 'mortise-tenon',
  slotCount: 2,
  tabWidth: 3, // default to material thickness
  tabLength: 12, // 12mm length
  clearance: 0.15, // 0.15mm kerf allowance for push-fit
  orientationKey: true, // asymmetric key prevents backwards assembly
  generateKeysOnSheet: true,
  chamferLeadIn: true,
  dogboneFillets: false,
  toolDiameter: 3.175
};

const get2DCoord = (v: THREE.Vector3, axis: Axis): Point2D => {
  if (axis === Axis.Z) return { x: v.x, y: v.y };
  if (axis === Axis.Y) return { x: v.x, y: v.z };
  return { x: v.y, y: v.z };
};

const get3DCoord = (u: number, v: number, zHeight: number, axis: Axis): THREE.Vector3 => {
  if (axis === Axis.Z) return new THREE.Vector3(u, v, zHeight);
  if (axis === Axis.Y) return new THREE.Vector3(u, zHeight, v);
  return new THREE.Vector3(zHeight, u, v);
};

/**
 * Creates a rectangular mortise hole contour in 3D slice space,
 * with optional CNC dogbone corner relief arcs so round router bits clear 90° corners.
 */
const createRectSlotContour = (
  cx: number,
  cy: number,
  width: number,
  length: number,
  angle: number,
  zHeight: number,
  axis: Axis,
  dogboneRadius: number = 0
): THREE.Vector3[] => {
  const halfW = width / 2;
  const halfL = length / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  let localPts: Point2D[];

  if (dogboneRadius > 0.1) {
    const r = Math.min(dogboneRadius, halfW * 0.45, halfL * 0.45);
    const diagOffset = r * Math.SQRT1_2;
    const cornerConfigs = [
      { x: -halfW, y: -halfL, dx: -1, dy: -1, startAngle: Math.PI, endAngle: (3 * Math.PI) / 2 },
      { x: halfW, y: -halfL, dx: 1, dy: -1, startAngle: -Math.PI / 2, endAngle: 0 },
      { x: halfW, y: halfL, dx: 1, dy: 1, startAngle: 0, endAngle: Math.PI / 2 },
      { x: -halfW, y: halfL, dx: -1, dy: 1, startAngle: Math.PI / 2, endAngle: Math.PI }
    ];

    localPts = [];
    for (const c of cornerConfigs) {
      const arcCx = c.x + c.dx * diagOffset * 0.5;
      const arcCy = c.y + c.dy * diagOffset * 0.5;
      const steps = 5;
      for (let s = 0; s <= steps; s++) {
        const a = c.startAngle + ((c.endAngle - c.startAngle) * s) / steps;
        localPts.push({
          x: arcCx + Math.cos(a) * r,
          y: arcCy + Math.sin(a) * r
        });
      }
    }
  } else {
    localPts = [
      { x: -halfW, y: -halfL },
      { x: halfW, y: -halfL },
      { x: halfW, y: halfL },
      { x: -halfW, y: halfL }
    ];
  }

  return localPts.map(corner => {
    const rotX = cx + corner.x * cos - corner.y * sin;
    const rotY = cy + corner.x * sin + corner.y * cos;
    return get3DCoord(rotX, rotY, zHeight, axis);
  });
};

/**
 * Carves rectangular edge notches (for Cross-Lap waffle or Finger-Joint comb tabs) into an outer loop
 * near a specified edge segment/midpoint.
 */
const carveEdgeNotchIntoOuterContour = (
  outer2D: Point2D[],
  centerX: number,
  centerY: number,
  notchWidth: number,
  notchDepth: number,
  inwardDx: number,
  inwardDy: number,
  tangentDx: number,
  tangentDy: number,
  dogboneRadius: number
): Point2D[] => {
  if (outer2D.length < 3) return outer2D;

  // Find the segment closest to (centerX, centerY) along the boundary
  let bestIdx = -1;
  let bestDist = Infinity;
  let bestT = 0.5;

  for (let i = 0; i < outer2D.length; i++) {
    const p1 = outer2D[i];
    const p2 = outer2D[(i + 1) % outer2D.length];
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-6) continue;
    const t = Math.max(0.15, Math.min(0.85, ((centerX - p1.x) * dx + (centerY - p1.y) * dy) / len2));
    const projX = p1.x + t * dx;
    const projY = p1.y + t * dy;
    const d = Math.hypot(centerX - projX, centerY - projY);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
      bestT = t;
    }
  }

  if (bestIdx === -1) return outer2D;

  const p1 = outer2D[bestIdx];
  const p2 = outer2D[(bestIdx + 1) % outer2D.length];
  const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  if (segLen < notchWidth * 1.15) return outer2D;

  const hitX = p1.x + bestT * (p2.x - p1.x);
  const hitY = p1.y + bestT * (p2.y - p1.y);
  const hw = notchWidth / 2;

  // Align tangent with edge direction (p1 -> p2)
  const edgeDirX = (p2.x - p1.x) / segLen;
  const edgeDirY = (p2.y - p1.y) / segLen;
  const dot = edgeDirX * tangentDx + edgeDirY * tangentDy;
  const tDx = dot >= 0 ? edgeDirX : -edgeDirX;
  const tDy = dot >= 0 ? edgeDirY : -edgeDirY;

  const entryPt = { x: hitX - tDx * hw, y: hitY - tDy * hw };
  const exitPt = { x: hitX + tDx * hw, y: hitY + tDy * hw };
  const inner1 = { x: entryPt.x + inwardDx * notchDepth, y: entryPt.y + inwardDy * notchDepth };
  const inner2 = { x: exitPt.x + inwardDx * notchDepth, y: exitPt.y + inwardDy * notchDepth };

  const notchPts: Point2D[] = [entryPt];
  if (dogboneRadius > 0.1) {
    const r = Math.min(dogboneRadius, hw * 0.45, notchDepth * 0.4);
    notchPts.push(
      { x: inner1.x - tDx * r * 0.5 + inwardDx * r * 0.5, y: inner1.y - tDy * r * 0.5 + inwardDy * r * 0.5 },
      inner1,
      inner2,
      { x: inner2.x + tDx * r * 0.5 + inwardDx * r * 0.5, y: inner2.y + tDy * r * 0.5 + inwardDy * r * 0.5 }
    );
  } else {
    notchPts.push(inner1, inner2);
  }
  notchPts.push(exitPt);

  const result: Point2D[] = [];
  for (let i = 0; i < outer2D.length; i++) {
    result.push(outer2D[i]);
    if (i === bestIdx) {
      result.push(...notchPts);
    }
  }
  return result;
};

/**
 * Creates physical interlocking tenon keys/dowels to be laser-cut from the material stock.
 */
export const createInterlockingKeySlice = (
  id: number,
  width: number,
  length: number,
  chamfer: boolean,
  axis: Axis
): Slice => {
  const halfW = width / 2;
  const halfL = length / 2;
  const chamferSize = chamfer ? Math.min(1.2, width * 0.25) : 0;

  // Chamfered key shape for easy push-fit insertion
  const pts: Point2D[] = chamferSize > 0 ? [
    { x: -halfW + chamferSize, y: -halfL },
    { x: halfW - chamferSize, y: -halfL },
    { x: halfW, y: -halfL + chamferSize },
    { x: halfW, y: halfL - chamferSize },
    { x: halfW - chamferSize, y: halfL },
    { x: -halfW + chamferSize, y: halfL },
    { x: -halfW, y: halfL - chamferSize },
    { x: -halfW, y: -halfL + chamferSize }
  ] : [
    { x: -halfW, y: -halfL },
    { x: halfW, y: -halfL },
    { x: halfW, y: halfL },
    { x: -halfW, y: halfL }
  ];

  const contour = pts.map(p => get3DCoord(p.x, p.y, 0, axis));

  return {
    id,
    zHeight: 0,
    segments: [],
    contours: [contour],
    baseContourCount: 1,
    bounds: {
      minX: -halfW,
      minY: -halfL,
      maxX: halfW,
      maxY: halfL,
      width,
      height: length
    }
  };
};

/**
 * Automatically calculates and embeds Mortise & Tenon, Half-Lap Waffle, or Edge Finger-Joint
 * registration geometry into slices, and generates matching interlocking keys for fabrication.
 */
export const generateInterlockingSlices = (
  slices: Slice[],
  axis: Axis,
  material: MaterialSettings,
  config: JointConfig
): { slices: Slice[]; keys: Slice[] } => {
  // Strip any previously generated interlocking keys so operation is idempotent
  const baseSlices = slices.filter(s => s.id < 9000);

  if (!config.enabled || baseSlices.length === 0) {
    return {
      slices: baseSlices.map(s => {
        const baseCount = s.baseContourCount ?? (s.contours?.length || 0);
        return {
          ...s,
          contours: (s.contours || []).slice(0, baseCount),
          baseContourCount: baseCount,
          joints: []
        };
      }),
      keys: []
    };
  }

  const scaleFactor = material.unit === 'in' ? 25.4 : 1;
  const matThickness = material.thickness * scaleFactor;
  const slotWidth = (config.tabWidth || matThickness) + config.clearance;
  const slotLength = config.tabLength || Math.max(10, matThickness * 3);
  const dogboneRadius = config.dogboneFillets
    ? ((config.toolDiameter || 3.175) / 2) + (config.clearance / 2)
    : 0;

  const updatedSlices: Slice[] = [];
  let maxSlotCountAcrossStack = 0;

  for (let sliceIdx = 0; sliceIdx < baseSlices.length; sliceIdx++) {
    const slice = baseSlices[sliceIdx];
    const baseCount = slice.baseContourCount ?? (slice.contours?.length || 0);
    const cleanContours = (slice.contours || []).slice(0, baseCount);

    const contours2D: Point2D[][] = cleanContours.map(loop =>
      loop.map(pt => get2DCoord(pt, axis))
    );

    if (contours2D.length === 0) {
      updatedSlices.push({ ...slice, contours: cleanContours, baseContourCount: baseCount, joints: [] });
      continue;
    }

    const { minX, minY, maxX, maxY, width, height } = slice.bounds;
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    const slots: InterlockingSlot[] = [];
    const newContours = [...cleanContours];
    const isHorizontal = width >= height;
    const majorSpan = isHorizontal ? width : height;
    const minorSpan = isHorizontal ? height : width;

    if (config.jointType === 'cross-lap') {
      // Half-Lap Waffle: cut 50%-span slots from alternating perimeter edges toward center
      const minSafeSize = slotWidth * 3;
      if (majorSpan >= minSafeSize && minorSpan >= slotWidth * 3) {
        const count = Math.min(config.slotCount, Math.max(1, Math.floor(majorSpan / (slotWidth * 4))));
        maxSlotCountAcrossStack = Math.max(maxSlotCountAcrossStack, count);
        let modifiedOuter = [...contours2D[0]];
        const fromTop = sliceIdx % 2 === 0;
        const lapDepth = minorSpan * 0.45;

        for (let i = 0; i < count; i++) {
          const frac = count === 1 ? 0 : -0.3 + (0.6 * i) / (count - 1);
          if (isHorizontal) {
            const sx = centerX + frac * (width * 0.65);
            const edgeY = fromTop ? maxY : minY;
            const inwardY = fromTop ? -1 : 1;
            modifiedOuter = carveEdgeNotchIntoOuterContour(
              modifiedOuter,
              sx,
              edgeY,
              slotWidth,
              lapDepth,
              0,
              inwardY,
              1,
              0,
              dogboneRadius
            );
            slots.push({
              id: `lap-${slice.id}-${i}`,
              type: 'lap-slot',
              x: sx,
              y: edgeY + inwardY * (lapDepth / 2),
              width: slotWidth,
              length: lapDepth,
              angle: 0
            });
          } else {
            const sy = centerY + frac * (height * 0.65);
            const edgeX = fromTop ? maxX : minX;
            const inwardX = fromTop ? -1 : 1;
            modifiedOuter = carveEdgeNotchIntoOuterContour(
              modifiedOuter,
              edgeX,
              sy,
              slotWidth,
              lapDepth,
              inwardX,
              0,
              0,
              1,
              dogboneRadius
            );
            slots.push({
              id: `lap-${slice.id}-${i}`,
              type: 'lap-slot',
              x: edgeX + inwardX * (lapDepth / 2),
              y: sy,
              width: slotWidth,
              length: lapDepth,
              angle: Math.PI / 2
            });
          }
        }
        newContours[0] = modifiedOuter.map(p => get3DCoord(p.x, p.y, slice.zHeight, axis));
      }
    } else if (config.jointType === 'finger-joint') {
      // Edge Finger-Joint: carve perimeter comb notches along top/bottom or left/right edges
      const fingerDepth = Math.max(matThickness, Math.min(minorSpan * 0.2, slotLength * 0.5));
      if (majorSpan >= slotWidth * 4 && minorSpan >= fingerDepth * 3) {
        const count = Math.min(config.slotCount, Math.max(1, Math.floor(majorSpan / (slotWidth * 3.5))));
        maxSlotCountAcrossStack = Math.max(maxSlotCountAcrossStack, count);
        let modifiedOuter = [...contours2D[0]];
        const phaseShift = sliceIdx % 2 === 0 ? 0.04 : -0.04;

        for (let i = 0; i < count; i++) {
          const frac = (count === 1 ? 0 : -0.3 + (0.6 * i) / (count - 1)) + phaseShift;
          if (isHorizontal) {
            const sx = centerX + frac * (width * 0.65);
            modifiedOuter = carveEdgeNotchIntoOuterContour(
              modifiedOuter,
              sx,
              minY,
              slotWidth,
              fingerDepth,
              0,
              1,
              1,
              0,
              dogboneRadius
            );
            slots.push({
              id: `finger-${slice.id}-${i}`,
              type: 'tenon',
              x: sx,
              y: minY + fingerDepth / 2,
              width: slotWidth,
              length: fingerDepth,
              angle: 0
            });
          } else {
            const sy = centerY + frac * (height * 0.65);
            modifiedOuter = carveEdgeNotchIntoOuterContour(
              modifiedOuter,
              minX,
              sy,
              slotWidth,
              fingerDepth,
              1,
              0,
              0,
              1,
              dogboneRadius
            );
            slots.push({
              id: `finger-${slice.id}-${i}`,
              type: 'tenon',
              x: minX + fingerDepth / 2,
              y: sy,
              width: slotWidth,
              length: fingerDepth,
              angle: Math.PI / 2
            });
          }
        }
        newContours[0] = modifiedOuter.map(p => get3DCoord(p.x, p.y, slice.zHeight, axis));
      }
    } else {
      // Default: 'mortise-tenon' internal registration slots
      const minSafeSize = slotLength * 1.5;
      if (majorSpan >= minSafeSize && minorSpan >= slotWidth * 3) {
        const count = Math.min(config.slotCount, Math.max(1, Math.floor(majorSpan / (slotLength * 2))));
        maxSlotCountAcrossStack = Math.max(maxSlotCountAcrossStack, count);

        for (let i = 0; i < count; i++) {
          let offsetFraction = 0;
          if (count > 1) {
            offsetFraction = -0.35 + (0.7 * i) / (count - 1);
          }

          let sx = centerX;
          let sy = centerY;
          let angle = 0;

          if (isHorizontal) {
            sx = centerX + offsetFraction * (width * 0.7);
            if (config.orientationKey && i === 0 && count > 1) {
              sy = centerY + Math.min(height * 0.15, slotWidth * 1.5);
              angle = Math.PI / 12;
            }
          } else {
            sy = centerY + offsetFraction * (height * 0.7);
            if (config.orientationKey && i === 0 && count > 1) {
              sx = centerX + Math.min(width * 0.15, slotWidth * 1.5);
              angle = Math.PI / 12;
            }
          }

          const testPoints: Point2D[] = [
            { x: sx, y: sy },
            { x: sx - slotWidth, y: sy },
            { x: sx + slotWidth, y: sy },
            { x: sx, y: sy - slotLength / 2 },
            { x: sx, y: sy + slotLength / 2 }
          ];

          const allInside = testPoints.every(pt => isPointInPoly(pt, contours2D));

          if (allInside) {
            slots.push({
              id: `joint-${slice.id}-${i}`,
              type: 'mortise',
              x: sx,
              y: sy,
              width: slotWidth,
              length: slotLength,
              angle,
              orientationKey: config.orientationKey && i === 0
            });

            const slotContour = createRectSlotContour(
              sx,
              sy,
              slotWidth,
              slotLength,
              angle,
              slice.zHeight,
              axis,
              dogboneRadius
            );
            newContours.push(slotContour);
          }
        }
      }
    }

    updatedSlices.push({
      ...slice,
      contours: newContours,
      baseContourCount: baseCount,
      joints: slots
    });
  }

  // Generate mating interlocking tenon keys/dowels if requested
  const generatedKeys: Slice[] = [];
  if (config.generateKeysOnSheet && maxSlotCountAcrossStack > 0 && config.jointType === 'mortise-tenon') {
    const keyCount = Math.max(2, maxSlotCountAcrossStack * 2);
    const keyLength = Math.max(matThickness * 4, slotLength);
    const keyWidth = matThickness;

    for (let k = 0; k < keyCount; k++) {
      generatedKeys.push(
        createInterlockingKeySlice(
          9000 + k + 1,
          keyWidth,
          keyLength,
          config.chamferLeadIn,
          axis
        )
      );
    }
  }

  return {
    slices: updatedSlices,
    keys: generatedKeys
  };
};

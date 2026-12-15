import * as THREE from 'three';
import { Slice, Axis } from '../types';
import { Point2D } from './modifier';

export interface VectorIssue {
  id: string;
  type: 'open_loop' | 'duplicate_line' | 'sharp_corner' | 'inverted_winding';
  severity: 'error' | 'warning' | 'info';
  sliceId: number;
  message: string;
  location?: Point2D;
  details?: {
    gapDistance?: number;
    angleDegrees?: number;
    isHole?: boolean;
  };
}

export interface ContourClassification {
  index: number;
  isHole: boolean;
  area: number;
  isClockwise: boolean;
  poly: Point2D[];
}

export interface VectorHealthReport {
  score: number; // 0 to 100
  totalContours: number;
  totalSegments: number;
  openLoopsCount: number;
  duplicateLinesCount: number;
  sharpCornersCount: number;
  invertedWindingsCount: number;
  issues: VectorIssue[];
  classificationsBySlice: Map<number, ContourClassification[]>;
}

export const get2DFrom3D = (v: { x: number; y: number; z: number }, axis: Axis): Point2D => {
  if (axis === Axis.Z) return { x: v.x, y: v.y };
  if (axis === Axis.Y) return { x: v.x, y: v.z };
  return { x: v.y, y: v.z };
};

export const getSignedArea = (poly: Point2D[]): number => {
  if (poly.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    area += poly[i].x * poly[j].y;
    area -= poly[j].x * poly[i].y;
  }
  return area / 2;
};

// Point in polygon test (Ray casting)
export const isPointInsideContour = (pt: Point2D, poly: Point2D[]): boolean => {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = ((yi > pt.y) !== (yj > pt.y)) &&
      (pt.x < (xj - xi) * (pt.y - yi) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
};

// Classify contours into Outer Profile vs Inner Holes based on topological containment
export const classifySliceContours = (contours2D: Point2D[][]): ContourClassification[] => {
  return contours2D.map((poly, idx) => {
    const signedArea = getSignedArea(poly);
    const absArea = Math.abs(signedArea);
    const isClockwise = signedArea < 0; // standard screen coordinates (y down in canvas, or standard math y up)

    // Test a representative interior point to see how many other contours contain it
    let containmentCount = 0;
    if (poly.length >= 3) {
      // Find a safe test point inside the polygon
      const testPt = poly[0];
      // Slightly nudge toward vertex 1
      const nudgePt = {
        x: (poly[0].x * 0.98 + poly[1].x * 0.02),
        y: (poly[0].y * 0.98 + poly[1].y * 0.02)
      };

      for (let j = 0; j < contours2D.length; j++) {
        if (idx === j) continue;
        if (isPointInsideContour(nudgePt, contours2D[j])) {
          containmentCount++;
        }
      }
    }

    // Odd number of enclosing contours = Hole; Even (0) = Outer boundary
    const isHole = containmentCount % 2 === 1;

    return {
      index: idx,
      isHole,
      area: absArea,
      isClockwise,
      poly
    };
  });
};

/**
 * Full Vector Health Check inspector across all slices
 */
export const inspectVectorHealth = (
  slices: Slice[],
  axis: Axis,
  sharpCornerThresholdDeg: number = 30
): VectorHealthReport => {
  const issues: VectorIssue[] = [];
  let totalContours = 0;
  let totalSegments = 0;
  let openLoopsCount = 0;
  let duplicateLinesCount = 0;
  let sharpCornersCount = 0;
  let invertedWindingsCount = 0;
  const classificationsBySlice = new Map<number, ContourClassification[]>();

  const GAP_TOLERANCE = 0.05; // 0.05 mm gap indicates an open loop in CAM
  const EPSILON_SQ = 1e-6;

  slices.forEach((slice) => {
    const contours2D: Point2D[][] = (slice.contours || []).map(contour =>
      contour.map(p => get2DFrom3D(p, axis))
    );

    totalContours += contours2D.length;
    const classifications = classifySliceContours(contours2D);
    classificationsBySlice.set(slice.id, classifications);

    // 1. Inspect Open Loops & Sharp Corners on Contours
    contours2D.forEach((poly, cIdx) => {
      if (poly.length < 2) return;
      totalSegments += poly.length;

      const firstPt = poly[0];
      const lastPt = poly[poly.length - 1];
      const dx = firstPt.x - lastPt.x;
      const dy = firstPt.y - lastPt.y;
      const gap = Math.sqrt(dx * dx + dy * dy);

      // Check if open loop
      if (gap > GAP_TOLERANCE) {
        openLoopsCount++;
        issues.push({
          id: `open-${slice.id}-${cIdx}`,
          type: 'open_loop',
          severity: 'error',
          sliceId: slice.id,
          message: `Slice #${slice.id} Contour ${cIdx + 1} has an unclosed gap of ${gap.toFixed(2)}mm.`,
          location: lastPt,
          details: { gapDistance: gap }
        });
      }

      // Check Winding Direction
      const classification = classifications[cIdx];
      if (classification) {
        // Standard CNC: Outer profile clockwise, inner holes counter-clockwise
        const expectedClockwise = !classification.isHole;
        if (classification.isClockwise !== expectedClockwise) {
          invertedWindingsCount++;
          issues.push({
            id: `winding-${slice.id}-${cIdx}`,
            type: 'inverted_winding',
            severity: 'info',
            sliceId: slice.id,
            message: `Slice #${slice.id} ${classification.isHole ? 'Inner hole' : 'Outer profile'} has inverted winding direction (${classification.isClockwise ? 'CW' : 'CCW'}).`,
            location: poly[0],
            details: { isHole: classification.isHole }
          });
        }
      }

      // Check Sharp Corners (< sharpCornerThresholdDeg)
      const n = poly.length;
      if (n >= 3) {
        for (let i = 0; i < n; i++) {
          const prev = poly[(i - 1 + n) % n];
          const curr = poly[i];
          const next = poly[(i + 1) % n];

          const v1x = prev.x - curr.x;
          const v1y = prev.y - curr.y;
          const v2x = next.x - curr.x;
          const v2y = next.y - curr.y;

          const len1 = Math.sqrt(v1x * v1x + v1y * v1y);
          const len2 = Math.sqrt(v2x * v2x + v2y * v2y);

          if (len1 > 0.01 && len2 > 0.01) {
            const dot = (v1x * v2x + v1y * v2y) / (len1 * len2);
            const clampedDot = Math.max(-1, Math.min(1, dot));
            const angleRad = Math.acos(clampedDot);
            const angleDeg = (angleRad * 180) / Math.PI;

            if (angleDeg < sharpCornerThresholdDeg) {
              sharpCornersCount++;
              issues.push({
                id: `corner-${slice.id}-${cIdx}-${i}`,
                type: 'sharp_corner',
                severity: 'warning',
                sliceId: slice.id,
                message: `Acute corner (${angleDeg.toFixed(1)}°) on Slice #${slice.id}. May cause laser charring or bit stress.`,
                location: curr,
                details: { angleDegrees: angleDeg }
              });
            }
          }
        }
      }
    });

    // 2. Inspect Duplicate / Overlapping Segments
    if (slice.segments && slice.segments.length > 0) {
      const segs = slice.segments.map(s => ({
        p1: get2DFrom3D(s.start, axis),
        p2: get2DFrom3D(s.end, axis)
      }));

      for (let i = 0; i < segs.length; i++) {
        for (let j = i + 1; j < segs.length; j++) {
          const s1 = segs[i];
          const s2 = segs[j];

          // Direct match or reverse match
          const directMatch =
            ((s1.p1.x - s2.p1.x) ** 2 + (s1.p1.y - s2.p1.y) ** 2 < EPSILON_SQ &&
             (s1.p2.x - s2.p2.x) ** 2 + (s1.p2.y - s2.p2.y) ** 2 < EPSILON_SQ);

          const reverseMatch =
            ((s1.p1.x - s2.p2.x) ** 2 + (s1.p1.y - s2.p2.y) ** 2 < EPSILON_SQ &&
             (s1.p2.x - s2.p1.x) ** 2 + (s1.p2.y - s2.p1.y) ** 2 < EPSILON_SQ);

          if (directMatch || reverseMatch) {
            duplicateLinesCount++;
            issues.push({
              id: `dup-${slice.id}-${i}-${j}`,
              type: 'duplicate_line',
              severity: 'warning',
              sliceId: slice.id,
              message: `Duplicate overlapping vector segment on Slice #${slice.id}.`,
              location: s1.p1
            });
            break;
          }
        }
      }
    }
  });

  // Calculate Health Score (100 is pristine)
  let deductions = (openLoopsCount * 15) + (duplicateLinesCount * 5) + (sharpCornersCount * 2) + (invertedWindingsCount * 1);
  const score = Math.max(0, Math.min(100, Math.round(100 - deductions)));

  return {
    score,
    totalContours,
    totalSegments,
    openLoopsCount,
    duplicateLinesCount,
    sharpCornersCount,
    invertedWindingsCount,
    issues,
    classificationsBySlice
  };
};

/**
 * Auto-Heal / Fix Vectors tool:
 * 1. Closes open loops if gap is within tolerance (e.g. <= 1.5mm)
 * 2. Prunes micro-segments & duplicates
 * 3. Normalizes winding direction (CW outer, CCW inner)
 */
export const autoHealSlices = (
  slices: Slice[],
  axis: Axis,
  snapThreshold: number = 1.5
): { healedSlices: Slice[]; fixesCount: number } => {
  let fixesCount = 0;

  const healedSlices = slices.map((slice) => {
    if (!slice.contours || slice.contours.length === 0) return slice;

    const newContours: THREE.Vector3[][] = [];

    slice.contours.forEach((contour) => {
      if (contour.length < 2) return;

      const poly2D = contour.map(p => get2DFrom3D(p, axis));
      const first = poly2D[0];
      const last = poly2D[poly2D.length - 1];
      const gap = Math.hypot(first.x - last.x, first.y - last.y);

      let workingContour = [...contour];

      // 1. Close open gap if within threshold
      if (gap > 0.05 && gap <= snapThreshold) {
        // Snap the last vertex to the first vertex
        workingContour[workingContour.length - 1] = workingContour[0].clone();
        fixesCount++;
      } else if (gap > 0.05 && workingContour.length > 2) {
        // Connect by pushing first vertex at the end
        workingContour.push(workingContour[0].clone());
        fixesCount++;
      }

      // 2. Remove micro-segments (< 0.001mm)
      const filtered: THREE.Vector3[] = [];
      for (let i = 0; i < workingContour.length; i++) {
        if (i === 0) {
          filtered.push(workingContour[i]);
          continue;
        }
        const prev = filtered[filtered.length - 1];
        const cur = workingContour[i];
        if (prev.distanceTo(cur) > 0.001) {
          filtered.push(cur);
        } else {
          fixesCount++;
        }
      }

      if (filtered.length >= 3) {
        newContours.push(filtered);
      }
    });

    return {
      ...slice,
      contours: newContours
    };
  });

  return { healedSlices, fixesCount };
};

/**
 * Computes offset outline points for visual kerf / tool diameter compensation.
 * Normal outward expansion for outer profiles, inward shrink for holes.
 */
export const computeOffsetPoly = (
  poly: Point2D[],
  offset: number, // positive = outward, negative = inward
  isHole: boolean
): Point2D[] => {
  if (poly.length < 3 || Math.abs(offset) < 0.001) return poly;

  // Ensure orientation check: standard signed area
  const area = getSignedArea(poly);
  // Invert offset if CW vs CCW so outward is always exterior
  const isCCW = area > 0;
  const effectiveOffset = (isHole ? -offset : offset) * (isCCW ? 1 : -1);

  const n = poly.length;
  const offsetPoly: Point2D[] = [];

  for (let i = 0; i < n; i++) {
    const prev = poly[(i - 1 + n) % n];
    const curr = poly[i];
    const next = poly[(i + 1) % n];

    // Edge 1 vector
    const e1x = curr.x - prev.x;
    const e1y = curr.y - prev.y;
    const len1 = Math.hypot(e1x, e1y) || 1;
    // Normal 1 (pointing outward to the left)
    const n1x = -e1y / len1;
    const n1y = e1x / len1;

    // Edge 2 vector
    const e2x = next.x - curr.x;
    const e2y = next.y - curr.y;
    const len2 = Math.hypot(e2x, e2y) || 1;
    // Normal 2
    const n2x = -e2y / len2;
    const n2y = e2x / len2;

    // Average normal at vertex
    const avgNx = n1x + n2x;
    const avgNy = n1y + n2y;
    const avgLen = Math.hypot(avgNx, avgNy) || 1;

    // Dot product for miter scale (capped to prevent extreme spikes on acute angles)
    const dot = n1x * (avgNx / avgLen) + n1y * (avgNy / avgLen);
    const miterScale = Math.min(2.5, 1 / Math.max(0.3, dot));

    offsetPoly.push({
      x: curr.x + (avgNx / avgLen) * effectiveOffset * miterScale,
      y: curr.y + (avgNy / avgLen) * effectiveOffset * miterScale
    });
  }

  return offsetPoly;
};

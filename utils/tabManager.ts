import * as THREE from 'three';
import { Axis, PlacedSlice, HoldingTab, TabSettings, Sheet } from '../types';

export const DEFAULT_TAB_SETTINGS: TabSettings = {
  enabled: true,
  tabWidth: 1.5, // 1.5mm default holding bridge
  autoTabMinParts: true,
  autoTabSpacing: 50, // 50mm
  tabsPerContour: 2,
  bridgeType: 'break-gap'
};

const get2DCoord = (v: THREE.Vector3, axis: Axis): { u: number; v: number } => {
  if (axis === Axis.Z) return { u: v.x, v: v.y };
  if (axis === Axis.Y) return { u: v.x, v: v.z };
  return { u: v.y, v: v.z };
};

const rotatePoint = (u: number, v: number, angle: number): { u: number; v: number } => {
  if (angle === 0) return { u, v };
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    u: u * cos - v * sin,
    v: u * sin + v * cos
  };
};

const getRotatedDims = (w: number, h: number, angle: number): { width: number; height: number } => {
  if (!angle) return { width: w, height: h };
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  return {
    width: w * cos + h * sin,
    height: w * sin + h * cos
  };
};

/**
 * Transforms a slice local point (u, v) into sheet space coordinates.
 */
export const transformLocalToSheet = (
  u: number,
  v: number,
  item: PlacedSlice
): { x: number; y: number } => {
  let localU = u - item.bounds.minX;
  let localV = v - item.bounds.minY;

  const w = item.bounds.width;
  const h = item.bounds.height;

  if (item.rotation) {
    const rotDims = getRotatedDims(w, h, item.rotation);
    localU -= w / 2;
    localV -= h / 2;
    const rotated = rotatePoint(localU, localV, item.rotation);
    localU = rotated.u + rotDims.width / 2;
    localV = rotated.v + rotDims.height / 2;
  }

  return { x: localU + item.x, y: localV + item.y };
};

/**
 * Transforms a sheet space point (x, y) into slice local coordinates (u, v).
 */
export const transformSheetToLocal = (
  sx: number,
  sy: number,
  item: PlacedSlice
): { u: number; v: number } => {
  let localU = sx - item.x;
  let localV = sy - item.y;

  const w = item.bounds.width;
  const h = item.bounds.height;

  if (item.rotation) {
    const rotDims = getRotatedDims(w, h, item.rotation);
    localU -= rotDims.width / 2;
    localV -= rotDims.height / 2;
    const unrotated = rotatePoint(localU, localV, -item.rotation);
    localU = unrotated.u + w / 2;
    localV = unrotated.v + h / 2;
  }

  return {
    u: localU + item.bounds.minX,
    v: localV + item.bounds.minY
  };
};

export interface PathHitResult {
  sliceId: number;
  sheetId: number;
  contourIndex: number;
  segmentIndex: number;
  t: number;
  sheetX: number;
  sheetY: number;
  localX: number;
  localY: number;
  distance: number;
}

/**
 * Finds the nearest point on any cut contour on a sheet given mouse coordinates.
 */
export const findNearestContourPoint = (
  sheetX: number,
  sheetY: number,
  sheet: Sheet,
  axis: Axis,
  maxSnapDist: number = 8 // in mm
): PathHitResult | null => {
  let bestHit: PathHitResult | null = null;
  let minDistance = maxSnapDist;

  for (const item of sheet.items) {
    if (!item.contours || item.contours.length === 0) continue;

    for (let cIdx = 0; cIdx < item.contours.length; cIdx++) {
      const loop = item.contours[cIdx];
      if (loop.length < 2) continue;

      for (let sIdx = 0; sIdx < loop.length; sIdx++) {
        const p1Raw = get2DCoord(loop[sIdx], axis);
        const p2Raw = get2DCoord(loop[(sIdx + 1) % loop.length], axis);

        const p1Sheet = transformLocalToSheet(p1Raw.u, p1Raw.v, item);
        const p2Sheet = transformLocalToSheet(p2Raw.u, p2Raw.v, item);

        // Project (sheetX, sheetY) onto segment p1Sheet -> p2Sheet
        const dx = p2Sheet.x - p1Sheet.x;
        const dy = p2Sheet.y - p1Sheet.y;
        const len2 = dx * dx + dy * dy;
        if (len2 === 0) continue;

        let t = ((sheetX - p1Sheet.x) * dx + (sheetY - p1Sheet.y) * dy) / len2;
        t = Math.max(0.05, Math.min(0.95, t)); // keep tab slightly away from vertex corners

        const projX = p1Sheet.x + t * dx;
        const projY = p1Sheet.y + t * dy;
        const dist = Math.hypot(sheetX - projX, sheetY - projY);

        if (dist < minDistance) {
          minDistance = dist;
          const localU = p1Raw.u + t * (p2Raw.u - p1Raw.u);
          const localV = p1Raw.v + t * (p2Raw.v - p1Raw.v);

          bestHit = {
            sliceId: item.id,
            sheetId: sheet.id,
            contourIndex: cIdx,
            segmentIndex: sIdx,
            t,
            sheetX: projX,
            sheetY: projY,
            localX: localU,
            localY: localV,
            distance: dist
          };
        }
      }
    }
  }

  return bestHit;
};

/**
 * Checks if a click is close to an existing holding tab to allow removal.
 */
export const findNearestExistingTab = (
  sheetX: number,
  sheetY: number,
  sheetId: number,
  tabs: HoldingTab[],
  hitRadius: number = 6 // in mm
): HoldingTab | null => {
  let bestTab: HoldingTab | null = null;
  let minD = hitRadius;

  for (const tab of tabs) {
    if (tab.sheetId !== sheetId) continue;
    const d = Math.hypot(sheetX - tab.sheetX, sheetY - tab.sheetY);
    if (d < minD) {
      minD = d;
      bestTab = tab;
    }
  }

  return bestTab;
};

/**
 * Automatically places holding tabs evenly on the outer perimeter of all parts.
 */
export const autoGenerateHoldingTabs = (
  sheets: Sheet[],
  axis: Axis,
  settings: TabSettings
): HoldingTab[] => {
  const newTabs: HoldingTab[] = [];
  let tabCounter = 1;

  for (const sheet of sheets) {
    for (const item of sheet.items) {
      if (!item.contours || item.contours.length === 0) continue;

      // Outer boundary is contour 0
      const outerLoop = item.contours[0];
      if (outerLoop.length < 3) continue;

      // Calculate approximate perimeter
      let totalPerimeter = 0;
      const segLengths: number[] = [];
      for (let i = 0; i < outerLoop.length; i++) {
        const p1 = get2DCoord(outerLoop[i], axis);
        const p2 = get2DCoord(outerLoop[(i + 1) % outerLoop.length], axis);
        const len = Math.hypot(p2.u - p1.u, p2.v - p1.v);
        segLengths.push(len);
        totalPerimeter += len;
      }

      // Small parts (perimeter < 25mm) get 2 tabs; larger parts get 3 or 4 tabs
      let count = settings.tabsPerContour || 2;
      if (totalPerimeter > 200) count = Math.min(4, Math.max(3, Math.floor(totalPerimeter / 70)));
      if (totalPerimeter < 40) count = 2;

      const step = totalPerimeter / count;

      for (let k = 0; k < count; k++) {
        const targetDist = (k + 0.5) * step;
        let accumulated = 0;
        let placedForK = false;

        for (let segIdx = 0; segIdx < outerLoop.length; segIdx++) {
          const segLen = segLengths[segIdx];
          if (accumulated + segLen >= targetDist) {
            const t = Math.max(0.1, Math.min(0.9, (targetDist - accumulated) / (segLen || 1)));
            const p1 = get2DCoord(outerLoop[segIdx], axis);
            const p2 = get2DCoord(outerLoop[(segIdx + 1) % outerLoop.length], axis);

            const localU = p1.u + t * (p2.u - p1.u);
            const localV = p1.v + t * (p2.v - p1.v);
            const sheetPt = transformLocalToSheet(localU, localV, item);

            newTabs.push({
              id: `tab-${sheet.id}-${item.id}-${tabCounter++}`,
              sliceId: item.id,
              sheetId: sheet.id,
              sheetX: sheetPt.x,
              sheetY: sheetPt.y,
              localX: localU,
              localY: localV,
              width: settings.tabWidth,
              contourIndex: 0,
              segmentIndex: segIdx,
              t
            });
            placedForK = true;
            break;
          }
          accumulated += segLen;
        }

        if (!placedForK && outerLoop.length > 0) {
          const segIdx = Math.floor((k / count) * outerLoop.length);
          const p1 = get2DCoord(outerLoop[segIdx], axis);
          const p2 = get2DCoord(outerLoop[(segIdx + 1) % outerLoop.length], axis);
          const localU = (p1.u + p2.u) / 2;
          const localV = (p1.v + p2.v) / 2;
          const sheetPt = transformLocalToSheet(localU, localV, item);

          newTabs.push({
            id: `tab-${sheet.id}-${item.id}-${tabCounter++}`,
            sliceId: item.id,
            sheetId: sheet.id,
            sheetX: sheetPt.x,
            sheetY: sheetPt.y,
            localX: localU,
            localY: localV,
            width: settings.tabWidth,
            contourIndex: 0,
            segmentIndex: segIdx,
            t: 0.5
          });
        }
      }
    }
  }

  return newTabs;
};

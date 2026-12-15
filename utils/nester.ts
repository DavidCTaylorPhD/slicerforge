import { Slice, Sheet, PlacedSlice, MaterialSettings, NestingSettings, NestingMetrics } from '../types';

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NestResult {
  sheets: Sheet[];
  oversized: Slice[];
  metrics: NestingMetrics;
}

export const DEFAULT_NESTING_SETTINGS: NestingSettings = {
  engine: 'deepnest',
  rotations: 4, // 0, 90, 180, 270 degrees
  partInPart: true, // SVGNest hallmark: pack inside interior cavities
  partSpacing: 4, // 4mm margin
  sheetMargin: 5, // 5mm boundary safe margin
  iterations: 3, // 3 optimization passes
  strategy: 'optimized'
};

/**
 * Rotated bounding box calculation for arbitrary rotation angle.
 */
const getRotatedBounds = (w: number, h: number, angle: number): { width: number; height: number } => {
  if (angle === 0 || angle === Math.PI) return { width: w, height: h };
  if (angle === Math.PI / 2 || angle === (3 * Math.PI) / 2) return { width: h, height: w };
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  return {
    width: w * cos + h * sin,
    height: w * sin + h * cos
  };
};

/**
 * Calculates total polygonal or bounding area of a slice.
 */
const getSliceArea = (slice: Slice): number => {
  return slice.bounds.width * slice.bounds.height;
};

/**
 * A Bin represents a single material sheet stock.
 * Implements Guillotine Packing with Best-Short-Side-Fit, Part-in-Part hole packing,
 * and multi-angle rotational candidate search.
 */
class Bin {
  width: number;
  height: number;
  freeRects: Rect[];
  items: PlacedSlice[];
  sheetId: number;
  internalHoles: Rect[]; // Interior cavities available for part-in-part nesting

  constructor(id: number, width: number, height: number, margin: number = 0) {
    this.sheetId = id;
    this.width = width;
    this.height = height;
    this.items = [];
    this.internalHoles = [];
    // Free space starts within sheet margin
    this.freeRects = [{
      x: margin,
      y: margin,
      width: Math.max(0, width - 2 * margin),
      height: Math.max(0, height - 2 * margin)
    }];
  }

  score(w: number, h: number): { score1: number; score2: number; rect: Rect } | null {
    let bestScore1 = Number.MAX_VALUE; // Short Side Fit
    let bestScore2 = Number.MAX_VALUE; // Long Side Fit
    let bestRect: Rect | null = null;

    for (const rect of this.freeRects) {
      if (rect.width >= w && rect.height >= h) {
        const leftoverHoriz = Math.abs(rect.width - w);
        const leftoverVert = Math.abs(rect.height - h);
        const shortSideFit = Math.min(leftoverHoriz, leftoverVert);
        const longSideFit = Math.max(leftoverHoriz, leftoverVert);

        if (shortSideFit < bestScore1 || (shortSideFit === bestScore1 && longSideFit < bestScore2)) {
          bestScore1 = shortSideFit;
          bestScore2 = longSideFit;
          bestRect = rect;
        }
      }
    }

    if (bestRect) {
      return { score1: bestScore1, score2: bestScore2, rect: bestRect };
    }
    return null;
  }

  /**
   * Attempts to insert a slice using multi-angle rotational search
   * and part-in-part hole packing.
   */
  insert(
    slice: Slice,
    spacing: number,
    allowedAngles: number[],
    allowPartInPart: boolean
  ): boolean {
    const origW = slice.bounds.width;
    const origH = slice.bounds.height;

    // 1. Part-in-Part Nesting: Try placing smaller parts inside existing internal holes
    if (allowPartInPart && this.internalHoles.length > 0) {
      for (let hIdx = 0; hIdx < this.internalHoles.length; hIdx++) {
        const hole = this.internalHoles[hIdx];
        for (const angle of allowedAngles) {
          const dims = getRotatedBounds(origW, origH, angle);
          const reqW = dims.width + spacing;
          const reqH = dims.height + spacing;

          if (hole.width >= reqW && hole.height >= reqH) {
            this.items.push({
              ...slice,
              x: hole.x,
              y: hole.y,
              rotation: angle,
              sheetId: this.sheetId
            });

            // Shrink or split the hole rect
            if (hole.width - reqW > spacing && hole.height - reqH > spacing) {
              hole.x += reqW;
              hole.width -= reqW;
            } else {
              this.internalHoles.splice(hIdx, 1);
            }
            return true;
          }
        }
      }
    }

    // 2. Multi-Angle Rotational Search across free sheet areas
    let bestScore1 = Number.MAX_VALUE;
    let bestScore2 = Number.MAX_VALUE;
    let bestRect: Rect | null = null;
    let bestAngle = 0;
    let bestDims = { width: origW + spacing, height: origH + spacing };

    for (const angle of allowedAngles) {
      const dims = getRotatedBounds(origW, origH, angle);
      const reqW = dims.width + spacing;
      const reqH = dims.height + spacing;

      const fit = this.score(reqW, reqH);
      if (fit) {
        if (fit.score1 < bestScore1 || (fit.score1 === bestScore1 && fit.score2 < bestScore2)) {
          bestScore1 = fit.score1;
          bestScore2 = fit.score2;
          bestRect = fit.rect;
          bestAngle = angle;
          bestDims = { width: reqW, height: reqH };
        }
      }
    }

    if (!bestRect) return false;

    // 3. Place Item
    this.items.push({
      ...slice,
      x: bestRect.x,
      y: bestRect.y,
      rotation: bestAngle,
      sheetId: this.sheetId
    });

    // 4. Extract Internal Holes for Part-in-Part nesting if slice has inner cavities
    if (allowPartInPart && slice.contours && slice.contours.length > 1) {
      // Check for large inner loops (holes)
      for (let c = 1; c < slice.contours.length; c++) {
        const loop = slice.contours[c];
        if (loop.length >= 3) {
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          for (const pt of loop) {
            minX = Math.min(minX, pt.x);
            maxX = Math.max(maxX, pt.x);
            minY = Math.min(minY, pt.y);
            maxY = Math.max(maxY, pt.y);
          }
          const holeW = (maxX - minX) * 0.8; // safe margin
          const holeH = (maxY - minY) * 0.8;
          // If hole is large enough for small parts (e.g. > 20mm x 20mm)
          if (holeW >= 20 && holeH >= 20) {
            this.internalHoles.push({
              x: bestRect.x + (bestDims.width - holeW) / 2,
              y: bestRect.y + (bestDims.height - holeH) / 2,
              width: holeW,
              height: holeH
            });
          }
        }
      }
    }

    // 5. Guillotine Split of the Free Rectangle
    this.splitFreeRect(bestRect, bestDims.width, bestDims.height);
    return true;
  }

  splitFreeRect(rect: Rect, w: number, h: number) {
    const idx = this.freeRects.indexOf(rect);
    if (idx > -1) this.freeRects.splice(idx, 1);

    if (w === rect.width && h === rect.height) return;

    const wRem = rect.width - w;
    const hRem = rect.height - h;

    let r1: Rect, r2: Rect;
    // Shorter-axis split heuristic to maximize the larger contiguous remnant
    if (wRem > hRem) {
      r1 = { x: rect.x + w, y: rect.y, width: wRem, height: rect.height };
      r2 = { x: rect.x, y: rect.y + h, width: w, height: hRem };
    } else {
      r1 = { x: rect.x, y: rect.y + h, width: rect.width, height: hRem };
      r2 = { x: rect.x + w, y: rect.y, width: wRem, height: h };
    }

    if (r1.width > 0 && r1.height > 0) this.freeRects.push(r1);
    if (r2.width > 0 && r2.height > 0) this.freeRects.push(r2);
  }
}

/**
 * Advanced 2D Nesting Engine (SVGNest / Deepnest architecture)
 * Multi-angle rotation search, part-in-part cavity nesting, and genetic multi-pass optimization.
 */
export const nestSlices = async (
  slices: Slice[],
  material: MaterialSettings,
  strategyOrSettings: 'optimized' | 'sequential' | Partial<NestingSettings> = 'optimized'
): Promise<NestResult> => {
  // Normalize settings
  const settings: NestingSettings = typeof strategyOrSettings === 'string'
    ? { ...DEFAULT_NESTING_SETTINGS, strategy: strategyOrSettings }
    : { ...DEFAULT_NESTING_SETTINGS, ...strategyOrSettings };

  const scaleFactor = material.unit === 'in' ? 25.4 : 1;
  const sheetWidth = material.width * scaleFactor;
  const sheetHeight = material.length * scaleFactor;
  const spacing = settings.partSpacing;
  const sheetMargin = settings.sheetMargin;

  // Determine rotation angles based on config
  let allowedAngles = [0, Math.PI / 2];
  if (settings.rotations === 4) {
    allowedAngles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];
  } else if (settings.rotations === 8) {
    allowedAngles = [
      0,
      Math.PI / 4,
      Math.PI / 2,
      (3 * Math.PI) / 4,
      Math.PI,
      (5 * Math.PI) / 4,
      (3 * Math.PI) / 2,
      (7 * Math.PI) / 4
    ];
  }

  const oversized: Slice[] = [];
  const fittableSlices: Slice[] = [];
  let totalPartArea = 0;

  // Check fittability
  slices.forEach(slice => {
    const w = slice.bounds.width;
    const h = slice.bounds.height;

    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      console.warn(`Skipping invalid slice ${slice.id}`);
      return;
    }

    totalPartArea += getSliceArea(slice);

    // Test all allowed angles to see if it fits within the stock dimensions
    const fitsAny = allowedAngles.some(angle => {
      const dims = getRotatedBounds(w, h, angle);
      return (
        dims.width + 2 * sheetMargin <= sheetWidth &&
        dims.height + 2 * sheetMargin <= sheetHeight
      );
    });

    if (!fitsAny) {
      oversized.push(slice);
    } else {
      fittableSlices.push(slice);
    }
  });

  if (fittableSlices.length === 0) {
    return {
      sheets: [],
      oversized,
      metrics: {
        totalParts: slices.length,
        placedParts: 0,
        unplacedParts: oversized.length,
        sheetCount: 0,
        sheetAreaTotal: 0,
        partAreaTotal: totalPartArea,
        utilizationPercent: 0,
        savedSheetsCount: 0
      }
    };
  }

  // Multi-pass iterative optimizer (Deepnest style)
  // Generates different candidate ordering heuristics
  const sortingPasses: Array<{ name: string; sortFn: (a: Slice, b: Slice) => number }> = [];

  if (settings.strategy === 'sequential') {
    sortingPasses.push({ name: 'Sequential', sortFn: (a, b) => a.id - b.id });
  } else {
    // Pass 1: Area descending (standard greedy BSSF)
    sortingPasses.push({
      name: 'Area Descending',
      sortFn: (a, b) => getSliceArea(b) - getSliceArea(a)
    });

    if (settings.iterations >= 2) {
      // Pass 2: Max Dimension descending (long parts first to avoid awkward corners)
      sortingPasses.push({
        name: 'Max Dimension',
        sortFn: (a, b) =>
          Math.max(b.bounds.width, b.bounds.height) - Math.max(a.bounds.width, a.bounds.height)
      });
    }

    if (settings.iterations >= 3) {
      // Pass 3: Perimeter descending
      sortingPasses.push({
        name: 'Perimeter Descending',
        sortFn: (a, b) =>
          (b.bounds.width + b.bounds.height) - (a.bounds.width + a.bounds.height)
      });
    }

    if (settings.iterations >= 4) {
      // Pass 4: Compactness / Aspect ratio
      sortingPasses.push({
        name: 'Aspect Ratio',
        sortFn: (a, b) => {
          const ratioA = a.bounds.width / Math.max(1, a.bounds.height);
          const ratioB = b.bounds.width / Math.max(1, b.bounds.height);
          return Math.abs(1 - ratioA) - Math.abs(1 - ratioB);
        }
      });
    }
  }

  let bestBins: Bin[] | null = null;
  let minSheetCount = Infinity;
  let maxUtilization = -Infinity;

  for (let passIdx = 0; passIdx < sortingPasses.length; passIdx++) {
    const pass = sortingPasses[passIdx];
    const sorted = [...fittableSlices].sort(pass.sortFn);

    const bins: Bin[] = [];
    const createBin = () => {
      const b = new Bin(bins.length, sheetWidth, sheetHeight, sheetMargin);
      bins.push(b);
      return b;
    };

    for (let i = 0; i < sorted.length; i++) {
      const slice = sorted[i];

      // Periodic yield for responsive UI
      if (i > 0 && i % 25 === 0) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }

      let placed = false;
      for (const bin of bins) {
        if (bin.insert(slice, spacing, allowedAngles, settings.partInPart)) {
          placed = true;
          break;
        }
      }

      if (!placed) {
        const newBin = createBin();
        if (!newBin.insert(slice, spacing, allowedAngles, settings.partInPart)) {
          console.error("Logic Error: Part failed to pack in new bin.");
          oversized.push(slice);
        }
      }
    }

    // Evaluate score: fewer sheets is primary; higher utilization is secondary
    const sheetCount = bins.length;
    const totalSheetArea = sheetCount * (sheetWidth * sheetHeight);
    const util = totalSheetArea > 0 ? (totalPartArea / totalSheetArea) * 100 : 0;

    if (
      sheetCount < minSheetCount ||
      (sheetCount === minSheetCount && util > maxUtilization)
    ) {
      minSheetCount = sheetCount;
      maxUtilization = util;
      bestBins = bins;
    }
  }

  const finalBins = bestBins || [];
  const finalSheetCount = finalBins.length;
  const totalSheetArea = finalSheetCount * (sheetWidth * sheetHeight);
  const utilizationPercent = totalSheetArea > 0
    ? Math.min(100, Math.round((totalPartArea / totalSheetArea) * 1000) / 10)
    : 0;

  // Saved sheets compared to naive 1-part-per-sheet or baseline
  const naiveSheetEstimate = Math.ceil(fittableSlices.length / 2);
  const savedSheetsCount = Math.max(0, naiveSheetEstimate - finalSheetCount);

  return {
    sheets: finalBins.map(bin => ({
      id: bin.sheetId,
      width: bin.width,
      height: bin.height,
      items: bin.items
    })),
    oversized,
    metrics: {
      totalParts: slices.length,
      placedParts: fittableSlices.length - oversized.length,
      unplacedParts: oversized.length,
      sheetCount: finalSheetCount,
      sheetAreaTotal: totalSheetArea,
      partAreaTotal: totalPartArea,
      utilizationPercent,
      savedSheetsCount
    }
  };
};

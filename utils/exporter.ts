
import { Sheet, Axis, Slice, SubtractiveConfig, HoldingTab, PlacedSlice } from '../types';
import { getClippedSegments, getVisualCenter, Point2D, Segment2D } from './modifier';
import { classifySliceContours, computeOffsetPoly } from './vectorHealth';
import { jsPDF } from "jspdf";
import JSZip from "jszip";

export interface GCodeOptions {
    machineMode: 'laser' | 'cnc';
    feedRate: number;
    plungeRate: number;
    travelSpeed: number;
    laserPower: number;
    scorePower: number;
    safeZ: number;
    cutDepth: number;
}

export const DEFAULT_GCODE_OPTIONS: GCodeOptions = {
    machineMode: 'laser',
    feedRate: 1200,
    plungeRate: 300,
    travelSpeed: 3000,
    laserPower: 1000,
    scorePower: 250,
    safeZ: 5,
    cutDepth: 3.2
};

const formatPartLabel = (id: number): string => {
    return Number.isInteger(id) ? String(id + 1) : parseFloat(id.toFixed(2)).toString();
};

export const downloadFile = (content: string | Blob, filename: string, mimeType: string) => {
    // If content is already a blob (e.g. PDF), use it directly
    const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
};

const get2DCoord = (v: {x:number, y:number, z:number}, axis: Axis) => {
    if (axis === Axis.Z) return { u: v.x, v: v.y };
    if (axis === Axis.Y) return { u: v.x, v: v.z };
    return { u: v.y, v: v.z }; 
};

const rotatePoint = (u: number, v: number, angle: number): {u: number, v: number} => {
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

const transformItemPoint = (u: number, v: number, item: PlacedSlice, offsetY: number = 0): { x: number; y: number } => {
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
    return { x: localU + item.x, y: localV + item.y + offsetY };
};

/**
 * Breaks a closed 2D sheet-space polygon into open polyline paths wherever a HoldingTab sits on an edge.
 * Creates real physical micro-gaps so laser/CNC cutters do not sever holding bridges.
 */
const splitPolygonWithTabs = (
    sheetPts: { x: number; y: number }[],
    tabs: HoldingTab[],
    offsetY: number = 0
): { polylines: { x: number; y: number }[][]; wasSplit: boolean } => {
    if (sheetPts.length < 2 || tabs.length === 0) {
        return { polylines: [sheetPts], wasSplit: false };
    }

    let wasSplit = false;
    const segments: { start: { x: number; y: number }; end: { x: number; y: number } }[] = [];

    for (let i = 0; i < sheetPts.length; i++) {
        const p1 = sheetPts[i];
        const p2 = sheetPts[(i + 1) % sheetPts.length];
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const segLen = Math.hypot(dx, dy);
        if (segLen < 1e-5) continue;

        // Collect tab gap intervals [tStart, tEnd] along [0, 1] on this edge
        const gaps: Array<[number, number]> = [];
        for (const tab of tabs) {
            const tx = tab.sheetX;
            const ty = tab.sheetY + offsetY;
            const projT = ((tx - p1.x) * dx + (ty - p1.y) * dy) / (segLen * segLen);
            if (projT < -0.05 || projT > 1.05) continue;

            const clampedT = Math.max(0, Math.min(1, projT));
            const closestX = p1.x + clampedT * dx;
            const closestY = p1.y + clampedT * dy;
            const perpDist = Math.hypot(tx - closestX, ty - closestY);

            const snapTolerance = Math.max(1.2, (tab.width || 1.5) * 0.75);
            if (perpDist <= snapTolerance) {
                const halfGapT = Math.min(0.45, ((tab.width || 1.5) / 2) / segLen);
                const gStart = Math.max(0, clampedT - halfGapT);
                const gEnd = Math.min(1, clampedT + halfGapT);
                if (gEnd > gStart) {
                    gaps.push([gStart, gEnd]);
                }
            }
        }

        if (gaps.length === 0) {
            segments.push({ start: p1, end: p2 });
            continue;
        }

        wasSplit = true;
        gaps.sort((a, b) => a[0] - b[0]);
        // Merge overlapping intervals
        const merged: Array<[number, number]> = [];
        for (const g of gaps) {
            if (merged.length === 0 || g[0] > merged[merged.length - 1][1]) {
                merged.push([...g]);
            } else {
                merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], g[1]);
            }
        }

        let cursor = 0;
        for (const [gStart, gEnd] of merged) {
            if (gStart > cursor + 1e-4) {
                segments.push({
                    start: { x: p1.x + cursor * dx, y: p1.y + cursor * dy },
                    end: { x: p1.x + gStart * dx, y: p1.y + gStart * dy }
                });
            }
            cursor = Math.max(cursor, gEnd);
        }
        if (cursor < 1 - 1e-4) {
            segments.push({
                start: { x: p1.x + cursor * dx, y: p1.y + cursor * dy },
                end: p2
            });
        }
    }

    if (!wasSplit) {
        return { polylines: [sheetPts], wasSplit: false };
    }

    // Chain contiguous segments into continuous open polylines
    const polylines: { x: number; y: number }[][] = [];
    for (const seg of segments) {
        const lastPoly = polylines[polylines.length - 1];
        if (lastPoly) {
            const lastPt = lastPoly[lastPoly.length - 1];
            if (Math.hypot(lastPt.x - seg.start.x, lastPt.y - seg.start.y) < 1e-3) {
                lastPoly.push(seg.end);
                continue;
            }
        }
        polylines.push([seg.start, seg.end]);
    }

    // If first and last polylines touch at the original loop seam, merge them cleanly
    if (polylines.length > 1) {
        const first = polylines[0];
        const last = polylines[polylines.length - 1];
        const fStart = first[0];
        const lEnd = last[last.length - 1];
        if (Math.hypot(fStart.x - lEnd.x, fStart.y - lEnd.y) < 1e-3) {
            polylines[0] = [...last.slice(0, -1), ...first];
            polylines.pop();
        }
    }

    return { polylines, wasSplit: true };
};

// Helper to calculate scale density (now unused in favor of Visual Center logic but kept for ref if needed)
const calculateFontSizeFromRadius = (radius: number, label: string): number => {
    const safeDiameter = radius * 2 * 0.8; // 80% of diameter
    const aspect = 0.6;
    const widthSize = safeDiameter / (label.length * aspect);
    return Math.min(safeDiameter, widthSize);
};

export const generatePDF = (sheets: Sheet[], slices: Slice[], axis: Axis, unit: 'mm' | 'in') => {
    if (sheets.length === 0) return;

    // Initialize PDF with the size of the first sheet
    // Orientation 'p' (portrait) or 'l' (landscape) depends on dimensions
    const orientation = sheets[0].width > sheets[0].height ? 'l' : 'p';
    
    const doc = new jsPDF({
        orientation: orientation,
        unit: unit,
        format: [sheets[0].width, sheets[0].height]
    });

    sheets.forEach((sheet, index) => {
        // Add new page for subsequent sheets
        if (index > 0) {
            const orient = sheet.width > sheet.height ? 'l' : 'p';
            doc.addPage([sheet.width, sheet.height], orient);
        }

        // 0. Sheet Border (Optional, helpful for visual)
        doc.setDrawColor(200, 200, 200);
        doc.rect(0, 0, sheet.width, sheet.height);

        sheet.items.forEach(item => {
            // Helper: Transform point to sheet space
            const transformPoint = (u: number, v: number) => transformItemPoint(u, v, item, 0);

            // 1. Cut Lines (Red) & Build Contours
            doc.setDrawColor(255, 0, 0); // RGB Red
            doc.setLineWidth(0.1); // Hairline for laser

            const currentContours2D: Point2D[][] = [];
            const loops = item.contours && item.contours.length > 0 
                ? item.contours 
                : []; // We handle segments separately fallback

            loops.forEach(loop => {
                const poly2D: Point2D[] = [];
                const points: {x: number, y: number}[] = [];

                loop.forEach(pt => {
                    const p2d = get2DCoord(pt, axis);
                    poly2D.push({x: p2d.u, y: p2d.v});
                    points.push(transformPoint(p2d.u, p2d.v));
                });
                currentContours2D.push(poly2D);

                // Draw Polygon
                for(let i=0; i<points.length - 1; i++) {
                    doc.line(points[i].x, points[i].y, points[i+1].x, points[i+1].y);
                }
                // Close loop
                if (points.length > 2) {
                    doc.line(points[points.length-1].x, points[points.length-1].y, points[0].x, points[0].y);
                }
            });

            // Segments Fallback
            if (loops.length === 0 && item.segments) {
                item.segments.forEach(seg => {
                    const s = get2DCoord(seg.start, axis);
                    const e = get2DCoord(seg.end, axis);
                    const start = transformPoint(s.u, s.v);
                    const end = transformPoint(e.u, e.v);
                    doc.line(start.x, start.y, end.x, end.y);
                });
            }

            // 2. Alignment Scoring (Black)
            doc.setDrawColor(0, 0, 0);
            const nextSliceId = Math.floor(item.id) + 1;
            const nextSlicesList = slices.filter(s => Math.floor(s.id) === nextSliceId);
            
            if (nextSlicesList.length > 0 && currentContours2D.length > 0) {
                 const linesToClip: Segment2D[] = [];
                 nextSlicesList.forEach(nextSlice => {
                     if (nextSlice.contours) {
                         nextSlice.contours.forEach(loop => {
                             if(loop.length < 2) return;
                             for(let i=0; i<loop.length; i++) {
                                 const p1 = get2DCoord(loop[i], axis);
                                 const p2 = get2DCoord(loop[(i+1)%loop.length], axis);
                                 linesToClip.push({start: {x: p1.u, y: p1.v}, end: {x: p2.u, y: p2.v}});
                             }
                         });
                     }
                 });

                 const clippedLines = getClippedSegments(linesToClip, currentContours2D);
                 
                 clippedLines.forEach(line => {
                     const start = transformPoint(line.start.x, line.start.y);
                     const end = transformPoint(line.end.x, line.end.y);
                     doc.line(start.x, start.y, end.x, end.y);
                 });
            }

            // 3. Visual Center & Label
            let cx = 0, cy = 0, radius = 0;
            if (currentContours2D.length > 0) {
                const vc = getVisualCenter(currentContours2D, item.bounds);
                const pos = transformPoint(vc.x, vc.y);
                cx = pos.x;
                cy = pos.y;
                radius = vc.radius;
            } else {
                const rotDims = getRotatedDims(item.bounds.width, item.bounds.height, item.rotation || 0);
                cx = item.x + rotDims.width / 2;
                cy = item.y + rotDims.height / 2;
                radius = Math.min(rotDims.width, rotDims.height) / 4;
            }

            // Crosshair (Black)
            const mark = Math.min(5, radius * 0.5);
            doc.setDrawColor(0,0,0);
            doc.line(cx - mark, cy, cx + mark, cy);
            doc.line(cx, cy - mark, cx, cy + mark);

            // Text Label (Blue)
            let label = item.id.toString();
            if (!Number.isInteger(item.id)) label = parseFloat(item.id.toFixed(2)).toString();
            
            const fontSizeMm = calculateFontSizeFromRadius(radius, label);
            
            if (fontSizeMm > 0.5) {
                doc.setTextColor(0, 0, 255);
                // Convert mm to points for setFontSize (1 mm = 2.83465 pt)
                const pts = fontSizeMm * 2.83465;
                doc.setFontSize(pts);
                
                // jspdf text alignment
                // We use 'center' and 'baseline' : 'middle' if possible, or just center.
                // jspdf's text() places text at x,y.
                // We can approximate centering.
                doc.text(label, cx, cy, { align: 'center', baseline: 'middle' });
            }
        });

        // Footer info
        doc.setTextColor(150, 150, 150);
        doc.setFontSize(8);
        doc.text(`Sheet ${sheet.id + 1} - ${unit.toUpperCase()}`, 5, 5);
    });

    doc.save('slicer-3d-layout.pdf');
};

export const generateSVG = (sheets: Sheet[], slices: Slice[], axis: Axis, unit: 'mm' | 'in', subtractiveConfig?: SubtractiveConfig): string => {
    const margin = 20;
    let totalHeight = 0;
    let maxWidth = 0;

    sheets.forEach(sheet => {
        totalHeight += sheet.height + margin;
        maxWidth = Math.max(maxWidth, sheet.width);
    });

    if (sheets.length > 0) totalHeight -= margin;

    // Operation colors
    const scoreOp = subtractiveConfig?.operations.find(o => o.id === 'score');
    const labelOp = subtractiveConfig?.operations.find(o => o.id === 'label');
    const insideOp = subtractiveConfig?.operations.find(o => o.id === 'inside-cut');
    const outsideOp = subtractiveConfig?.operations.find(o => o.id === 'outside-cut');

    const scoreColor = scoreOp?.color || '#06b6d4';
    const labelColor = labelOp?.color || '#3b82f6';
    const insideColor = insideOp?.color || '#f59e0b';
    const outsideColor = outsideOp?.color || '#ef4444';

    const toolComp = subtractiveConfig?.toolComp;

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${maxWidth}${unit}" height="${totalHeight}${unit}" viewBox="0 0 ${maxWidth} ${totalHeight}">`;
    svg += `<style>
        .outside-cut { stroke: ${outsideColor}; stroke-width: 1px; fill: none; vector-effect: non-scaling-stroke; } 
        .inside-cut { stroke: ${insideColor}; stroke-width: 1px; fill: none; vector-effect: non-scaling-stroke; } 
        .score { stroke: ${scoreColor}; stroke-width: 1px; fill: none; vector-effect: non-scaling-stroke; }
        .align { stroke: ${labelColor}; stroke-width: 0.5px; fill: none; opacity: 0.4; vector-effect: non-scaling-stroke; }
        .label { font-family: sans-serif; fill: ${labelColor}; text-anchor: middle; dominant-baseline: middle; }
        .sheet-border { stroke: #94a3b8; stroke-dasharray: 4 2; fill: none; }
        .safe-zone { stroke: #64748b; stroke-dasharray: 2 2; fill: none; opacity: 0.7; }
        .origin-crosshair { stroke: #22c55e; stroke-width: 1.5px; fill: none; }
        .holding-tab { stroke: #f59e0b; stroke-width: 1.5px; fill: #f59e0b; fill-opacity: 0.4; }
        .tab-label { font-family: sans-serif; font-size: 3px; fill: #f59e0b; text-anchor: middle; }
    </style>`;

    let currentY = 0;
    
    sheets.forEach((sheet, i) => {
        svg += `<g transform="translate(0, ${currentY})">`;
        svg += `<rect x="0" y="0" width="${sheet.width}" height="${sheet.height}" class="sheet-border" />`;
        
        // Stock margin safe zone
        if (subtractiveConfig?.showSafeZone && subtractiveConfig.stockMargin > 0) {
            const sm = subtractiveConfig.stockMargin;
            if (sheet.width > 2 * sm && sheet.height > 2 * sm) {
                svg += `<rect x="${sm}" y="${sm}" width="${sheet.width - 2 * sm}" height="${sheet.height - 2 * sm}" class="safe-zone" />`;
            }
        }

        // Origin Crosshair Indicator
        if (subtractiveConfig?.showOriginCrosshair) {
            let ox = 0, oy = sheet.height; // default bottom-left
            const mo = subtractiveConfig.machineOrigin;
            if (mo === 'top-left') { ox = 0; oy = 0; }
            else if (mo === 'center') { ox = sheet.width / 2; oy = sheet.height / 2; }
            else if (mo === 'top-right') { ox = sheet.width; oy = 0; }
            else if (mo === 'bottom-right') { ox = sheet.width; oy = sheet.height; }

            const r = 8;
            svg += `<g class="origin-crosshair">
                <circle cx="${ox}" cy="${oy}" r="${r}" />
                <circle cx="${ox}" cy="${oy}" r="${r/2}" />
                <line x1="${ox - r * 1.5}" y1="${oy}" x2="${ox + r * 1.5}" y2="${oy}" />
                <line x1="${ox}" y1="${oy - r * 1.5}" x2="${ox}" y2="${oy + r * 1.5}" />
                <text x="${ox + 10}" y="${oy - 4}" font-size="6" fill="#22c55e" font-family="sans-serif">HOME (0,0)</text>
            </g>`;
        }

        sheet.items.forEach(item => {
            // -- HELPER: Transform point to sheet space --
            const transformPoint = (u: number, v: number) => transformItemPoint(u, v, item, 0);

            // Build 2D Contours
            const currentContours2D: Point2D[][] = [];
            const loops = item.contours && item.contours.length > 0 ? item.contours : []; 

            loops.forEach(loop => {
                const poly2D: Point2D[] = [];
                loop.forEach(pt => {
                    const p2d = get2DCoord(pt, axis);
                    poly2D.push({x: p2d.u, y: p2d.v});
                });
                currentContours2D.push(poly2D);
            });

            const classified = classifySliceContours(currentContours2D);

            // Execute in order of operations
            const sortedOps = subtractiveConfig 
                ? [...subtractiveConfig.operations].sort((a, b) => a.order - b.order)
                : [
                    { id: 'score', enabled: true },
                    { id: 'label', enabled: true },
                    { id: 'inside-cut', enabled: true },
                    { id: 'outside-cut', enabled: true }
                  ];

            sortedOps.forEach(op => {
                if (op.enabled === false) return;

                if (op.id === 'score') {
                    // ALIGNMENT SCORING
                    const nextSliceId = Math.floor(item.id) + 1;
                    const nextSlicesList = slices.filter(s => Math.floor(s.id) === nextSliceId);
                    
                    if (nextSlicesList.length > 0 && currentContours2D.length > 0) {
                         const linesToClip: Segment2D[] = [];
                         nextSlicesList.forEach(nextSlice => {
                             if (nextSlice.contours) {
                                 nextSlice.contours.forEach(loop => {
                                     if(loop.length < 2) return;
                                     for(let i=0; i<loop.length; i++) {
                                         const p1 = get2DCoord(loop[i], axis);
                                         const p2 = get2DCoord(loop[(i+1)%loop.length], axis);
                                         linesToClip.push({start: {x: p1.u, y: p1.v}, end: {x: p2.u, y: p2.v}});
                                     }
                                 });
                             }
                         });

                         const clippedLines = getClippedSegments(linesToClip, currentContours2D);
                         if (clippedLines.length > 0) {
                             let scoreD = "";
                             clippedLines.forEach(line => {
                                 const start = transformPoint(line.start.x, line.start.y);
                                 const end = transformPoint(line.end.x, line.end.y);
                                 scoreD += `M ${start.x} ${start.y} L ${end.x} ${end.y} `;
                             });
                             svg += `<path d="${scoreD}" class="score" />`;
                         }
                    }
                } else if (op.id === 'label') {
                    // LABELS & CROSSHAIRS
                    let cx = 0, cy = 0, radius = 0;
                    if (currentContours2D.length > 0) {
                        const vc = getVisualCenter(currentContours2D, item.bounds);
                        const pos = transformPoint(vc.x, vc.y);
                        cx = pos.x;
                        cy = pos.y;
                        radius = vc.radius;
                    } else {
                        const rotDims = getRotatedDims(item.bounds.width, item.bounds.height, item.rotation || 0);
                        cx = item.x + rotDims.width / 2;
                        cy = item.y + rotDims.height / 2;
                        radius = Math.min(rotDims.width, rotDims.height) / 4;
                    }

                    const mark = Math.min(5, radius * 0.5);
                    const alignPath = `M ${cx-mark} ${cy} L ${cx+mark} ${cy} M ${cx} ${cy-mark} L ${cx} ${cy+mark}`;
                    svg += `<path d="${alignPath}" class="align" />`;

                    const label = formatPartLabel(item.id);
                    const fontSize = calculateFontSizeFromRadius(radius, label);
                    if (fontSize > 0.5) {
                        svg += `<text x="${cx}" y="${cy}" font-size="${fontSize}" class="label">${label}</text>`;
                    }
                } else if (op.id === 'inside-cut' || op.id === 'outside-cut') {
                    const isInsideOp = op.id === 'inside-cut';
                    const targetClassified = classified.filter(c => c.isHole === isInsideOp);
                    const itemTabs = (subtractiveConfig?.holdingTabs || []).filter(
                        t => t.sheetId === sheet.id && t.sliceId === item.id
                    );

                    targetClassified.forEach(c => {
                        let finalPoly = c.poly;

                        // Apply kerf compensation if tool comp active
                        if (toolComp?.enabled && toolComp.kerfWidth > 0 && toolComp.offsetMode !== 'center') {
                            const halfKerf = toolComp.kerfWidth / 2;
                            const isHole = c.isHole;
                            let offset = halfKerf;
                            if (toolComp.offsetMode === 'outside' && isHole) offset = -halfKerf;
                            if (toolComp.offsetMode === 'inside' && !isHole) offset = -halfKerf;
                            finalPoly = computeOffsetPoly(c.poly, offset, isHole);
                        }

                        const sheetPts = finalPoly.map(pt => transformPoint(pt.x, pt.y));
                        const { polylines, wasSplit } = splitPolygonWithTabs(sheetPts, itemTabs, 0);

                        if (!wasSplit) {
                            let pathD = "";
                            sheetPts.forEach((pos, idx) => {
                                pathD += idx === 0 ? `M ${pos.x} ${pos.y} ` : `L ${pos.x} ${pos.y} `;
                            });
                            if (sheetPts.length > 0) pathD += "Z ";
                            svg += `<path d="${pathD}" class="${isInsideOp ? 'inside-cut' : 'outside-cut'}" />`;
                        } else {
                            let pathD = "";
                            polylines.forEach(line => {
                                if (line.length < 2) return;
                                line.forEach((pos, idx) => {
                                    pathD += idx === 0 ? `M ${pos.x} ${pos.y} ` : `L ${pos.x} ${pos.y} `;
                                });
                            });
                            if (pathD) {
                                svg += `<path d="${pathD}" class="${isInsideOp ? 'inside-cut' : 'outside-cut'}" />`;
                            }
                        }
                    });
                }
            });
        });

        // 4. Holding Tabs (Bridges)
        if (subtractiveConfig?.holdingTabs && subtractiveConfig.holdingTabs.length > 0) {
            const sheetTabs = subtractiveConfig.holdingTabs.filter(t => t.sheetId === sheet.id);
            sheetTabs.forEach(t => {
                const r = Math.max(1, (t.width || 1.5) / 2);
                svg += `<g class="holding-tab-group">
                    <circle cx="${t.sheetX}" cy="${t.sheetY}" r="${r}" class="holding-tab" />
                    <text x="${t.sheetX}" y="${t.sheetY - r - 1.5}" class="tab-label">TAB ${t.width}mm</text>
                </g>`;
            });
        }
        
        svg += `</g>`;
        currentY += sheet.height + margin;
    });

    svg += `</svg>`;
    return svg;
};

export const generateDXF = (sheets: Sheet[], slices: Slice[], axis: Axis, subtractiveConfig?: SubtractiveConfig): string => {
    let dxf = "0\nSECTION\n2\nHEADER\n0\nENDSEC\n";
    dxf += "0\nSECTION\n2\nENTITIES\n";

    const margin = 20;
    let currentY = 0;

    sheets.forEach(sheet => {
        // Machine zero marker in DXF
        if (subtractiveConfig?.showOriginCrosshair) {
            let ox = 0, oy = sheet.height;
            const mo = subtractiveConfig.machineOrigin;
            if (mo === 'top-left') { ox = 0; oy = 0; }
            else if (mo === 'center') { ox = sheet.width / 2; oy = sheet.height / 2; }
            else if (mo === 'top-right') { ox = sheet.width; oy = 0; }
            else if (mo === 'bottom-right') { ox = sheet.width; oy = sheet.height; }

            const r = 8;
            dxf += "0\nPOINT\n8\nMACHINE_ZERO\n62\n3\n"; // Green
            dxf += `10\n${ox}\n20\n${oy + currentY}\n`;
            dxf += "0\nCIRCLE\n8\nMACHINE_ZERO\n62\n3\n";
            dxf += `10\n${ox}\n20\n${oy + currentY}\n40\n${r}\n`;
        }

        sheet.items.forEach(item => {
            // Helper for Transform
            const transformPoint = (u: number, v: number) => transformItemPoint(u, v, item, currentY);

            const writeSheetPolyline = (sheetPoints: {x: number, y: number}[], layer: string, color: number, closed: boolean) => {
                 if (sheetPoints.length < 2) return;
                 dxf += "0\nLWPOLYLINE\n";
                 dxf += `8\n${layer}\n`; 
                 dxf += `62\n${color}\n`; 
                 dxf += `90\n${sheetPoints.length}\n`;
                 dxf += `70\n${closed ? 1 : 0}\n`; 
                 sheetPoints.forEach(pos => {
                     dxf += `10\n${pos.x}\n20\n${pos.y}\n`;
                 });
            };

            const writePolyline = (points: {x: number, y: number}[], layer: string, color: number, closed: boolean) => {
                 writeSheetPolyline(points.map(pt => transformPoint(pt.x, pt.y)), layer, color, closed);
            };

            // Build Contours
            const currentContours2D: Point2D[][] = [];
            const loops = item.contours && item.contours.length > 0 ? item.contours : [];
            
            loops.forEach(loop => {
                const poly2D = loop.map(p => {
                    const p2d = get2DCoord(p, axis);
                    return {x: p2d.u, y: p2d.v};
                });
                currentContours2D.push(poly2D);
            });

            const classified = classifySliceContours(currentContours2D);
            const toolComp = subtractiveConfig?.toolComp;

            // Ordered operations
            const sortedOps = subtractiveConfig 
                ? [...subtractiveConfig.operations].sort((a, b) => a.order - b.order)
                : [
                    { id: 'score', enabled: true },
                    { id: 'label', enabled: true },
                    { id: 'inside-cut', enabled: true },
                    { id: 'outside-cut', enabled: true }
                  ];

            sortedOps.forEach(op => {
                if (op.enabled === false) return;

                if (op.id === 'score') {
                    // Alignment Score
                    const nextSliceId = Math.floor(item.id) + 1;
                    const nextSlicesList = slices.filter(s => Math.floor(s.id) === nextSliceId);

                    if (nextSlicesList.length > 0 && currentContours2D.length > 0) {
                         const linesToClip: Segment2D[] = [];
                         nextSlicesList.forEach(nextSlice => {
                             if (nextSlice.contours) {
                                 nextSlice.contours.forEach(loop => {
                                     if(loop.length < 2) return;
                                     for(let i=0; i<loop.length; i++) {
                                         const p1 = get2DCoord(loop[i], axis);
                                         const p2 = get2DCoord(loop[(i+1)%loop.length], axis);
                                         linesToClip.push({start: {x: p1.u, y: p1.v}, end: {x: p2.u, y: p2.v}});
                                     }
                                 });
                             }
                         });

                         const clippedLines = getClippedSegments(linesToClip, currentContours2D);
                         clippedLines.forEach(line => {
                             writePolyline([line.start, line.end], "01_SCORE", 4, false); // Cyan
                         });
                    }
                } else if (op.id === 'label') {
                    // Text Labels (Visual Center)
                    let cx = 0, cy = 0, radius = 0;
                    if (currentContours2D.length > 0) {
                        const vc = getVisualCenter(currentContours2D, item.bounds);
                        const pos = transformPoint(vc.x, vc.y);
                        cx = pos.x;
                        cy = pos.y;
                        radius = vc.radius;
                    } else {
                         const rotDims = getRotatedDims(item.bounds.width, item.bounds.height, item.rotation || 0);
                         cx = item.x + rotDims.width / 2;
                         cy = item.y + rotDims.height / 2 + currentY;
                         radius = Math.min(rotDims.width, rotDims.height) / 4;
                    }

                    const label = formatPartLabel(item.id);
                    
                    const fontSize = calculateFontSizeFromRadius(radius, label);
                    if (fontSize > 0.5) {
                        dxf += "0\nTEXT\n8\n02_LABELS\n62\n5\n"; // Blue
                        dxf += `10\n${cx}\n20\n${cy}\n`; 
                        dxf += `40\n${fontSize}\n`; 
                        dxf += `1\n${label}\n`; 
                        dxf += `72\n1\n73\n2\n`; 
                        dxf += `11\n${cx}\n21\n${cy}\n`;
                    }
                } else if (op.id === 'inside-cut') {
                    // Inside Cutouts / Holes (with break-gap tabs if present)
                    const itemTabs = (subtractiveConfig?.holdingTabs || []).filter(
                        t => t.sheetId === sheet.id && t.sliceId === item.id
                    );
                    const holes = classified.filter(c => c.isHole);
                    holes.forEach(h => {
                        let finalPoly = h.poly;
                        if (toolComp?.enabled && toolComp.kerfWidth > 0 && toolComp.offsetMode !== 'center') {
                            finalPoly = computeOffsetPoly(h.poly, toolComp.kerfWidth / 2, true);
                        }
                        const sheetPts = finalPoly.map(pt => transformPoint(pt.x, pt.y));
                        const { polylines, wasSplit } = splitPolygonWithTabs(sheetPts, itemTabs, currentY);
                        if (!wasSplit) {
                            writeSheetPolyline(sheetPts, "03_INSIDE_CUTS", 2, true); // Yellow
                        } else {
                            polylines.forEach(line => writeSheetPolyline(line, "03_INSIDE_CUTS", 2, false));
                        }
                    });
                } else if (op.id === 'outside-cut') {
                    // Outer Profiles (with break-gap tabs if present)
                    const itemTabs = (subtractiveConfig?.holdingTabs || []).filter(
                        t => t.sheetId === sheet.id && t.sliceId === item.id
                    );
                    const outers = classified.filter(c => !c.isHole);
                    outers.forEach(o => {
                        let finalPoly = o.poly;
                        if (toolComp?.enabled && toolComp.kerfWidth > 0 && toolComp.offsetMode !== 'center') {
                            finalPoly = computeOffsetPoly(o.poly, toolComp.kerfWidth / 2, false);
                        }
                        const sheetPts = finalPoly.map(pt => transformPoint(pt.x, pt.y));
                        const { polylines, wasSplit } = splitPolygonWithTabs(sheetPts, itemTabs, currentY);
                        if (!wasSplit) {
                            writeSheetPolyline(sheetPts, "04_OUTSIDE_PROFILE", 1, true); // Red
                        } else {
                            polylines.forEach(line => writeSheetPolyline(line, "04_OUTSIDE_PROFILE", 1, false));
                        }
                    });
                }
            });
        });

        // 5. Holding Tabs (Bridges)
        if (subtractiveConfig?.holdingTabs && subtractiveConfig.holdingTabs.length > 0) {
            const sheetTabs = subtractiveConfig.holdingTabs.filter(t => t.sheetId === sheet.id);
            sheetTabs.forEach(t => {
                const r = Math.max(1, (t.width || 1.5) / 2);
                dxf += "0\nCIRCLE\n8\n05_HOLDING_TABS\n62\n40\n"; // Orange/Amber
                dxf += `10\n${t.sheetX}\n20\n${t.sheetY + currentY}\n40\n${r}\n`;
                dxf += "0\nTEXT\n8\n05_HOLDING_TABS\n62\n40\n";
                dxf += `10\n${t.sheetX}\n20\n${t.sheetY + currentY + r + 1.5}\n40\n2.5\n1\nTAB\n`;
            });
        }

        currentY += sheet.height + margin;
    });

    dxf += "0\nENDSEC\n0\nEOF\n";
    return dxf;
};

const toMachineXY = (
    sheetX: number,
    sheetY: number,
    sheet: Sheet,
    origin: SubtractiveConfig['machineOrigin'] | undefined
): { x: number; y: number } => {
    const mo = origin || 'bottom-left';
    if (mo === 'top-left') return { x: sheetX, y: sheetY };
    if (mo === 'center') return { x: sheetX - sheet.width / 2, y: sheet.height / 2 - sheetY };
    if (mo === 'top-right') return { x: sheetX - sheet.width, y: sheetY };
    if (mo === 'bottom-right') return { x: sheetX - sheet.width, y: sheet.height - sheetY };
    // bottom-left Cartesian
    return { x: sheetX, y: sheet.height - sheetY };
};

export const generateGCode = (
    sheets: Sheet[],
    slices: Slice[],
    axis: Axis,
    unit: 'mm' | 'in',
    subtractiveConfig?: SubtractiveConfig,
    gcodeOptions: GCodeOptions = DEFAULT_GCODE_OPTIONS
): string => {
    const opts = { ...DEFAULT_GCODE_OPTIONS, ...gcodeOptions };
    const lines: string[] = [];
    const mo = subtractiveConfig?.machineOrigin || 'bottom-left';
    const fmt = (n: number) => n.toFixed(3);

    lines.push(`; Slicer 3D CAM G-Code Export`);
    lines.push(`; Mode: ${opts.machineMode.toUpperCase()} | Origin: ${mo} | Units: ${unit.toUpperCase()}`);
    lines.push(unit === 'in' ? 'G20 ; Inches' : 'G21 ; Millimeters');
    lines.push('G90 ; Absolute positioning');
    if (opts.machineMode === 'cnc') {
        lines.push(`G0 Z${fmt(opts.safeZ)} F${opts.travelSpeed} ; Safe Z`);
    } else {
        lines.push('M5 ; Laser off');
    }

    const toolComp = subtractiveConfig?.toolComp;
    const sortedOps = subtractiveConfig
        ? [...subtractiveConfig.operations].sort((a, b) => a.order - b.order)
        : [
            { id: 'score', enabled: true },
            { id: 'label', enabled: false },
            { id: 'inside-cut', enabled: true },
            { id: 'outside-cut', enabled: true }
          ];

    const emitPath = (pts: { x: number; y: number }[], closed: boolean, sheet: Sheet, isScore: boolean) => {
        if (pts.length < 2) return;
        const startM = toMachineXY(pts[0].x, pts[0].y, sheet, mo);
        if (opts.machineMode === 'cnc') {
            lines.push(`G0 Z${fmt(opts.safeZ)} F${opts.travelSpeed}`);
            lines.push(`G0 X${fmt(startM.x)} Y${fmt(startM.y)}`);
            const zDepth = isScore ? Math.min(0.4, opts.cutDepth * 0.2) : opts.cutDepth;
            lines.push(`G1 Z-${fmt(zDepth)} F${opts.plungeRate}`);
        } else {
            lines.push('M5');
            lines.push(`G0 X${fmt(startM.x)} Y${fmt(startM.y)} F${opts.travelSpeed}`);
            lines.push(`M3 S${isScore ? opts.scorePower : opts.laserPower}`);
        }

        const feed = isScore ? Math.round(opts.feedRate * 1.25) : opts.feedRate;
        for (let i = 1; i < pts.length; i++) {
            const pM = toMachineXY(pts[i].x, pts[i].y, sheet, mo);
            lines.push(`G1 X${fmt(pM.x)} Y${fmt(pM.y)}${i === 1 ? ` F${feed}` : ''}`);
        }
        if (closed) {
            lines.push(`G1 X${fmt(startM.x)} Y${fmt(startM.y)}`);
        }

        if (opts.machineMode === 'cnc') {
            lines.push(`G0 Z${fmt(opts.safeZ)}`);
        } else {
            lines.push('M5');
        }
    };

    sheets.forEach((sheet, sheetIdx) => {
        lines.push('');
        lines.push(`; === SHEET #${sheetIdx + 1} (${sheet.width.toFixed(1)} x ${sheet.height.toFixed(1)} ${unit}) ===`);

        sheet.items.forEach(item => {
            const transformPoint = (u: number, v: number) => transformItemPoint(u, v, item, 0);
            const loops = item.contours && item.contours.length > 0 ? item.contours : [];
            const currentContours2D: Point2D[][] = loops.map(loop =>
                loop.map(p => {
                    const p2d = get2DCoord(p, axis);
                    return { x: p2d.u, y: p2d.v };
                })
            );
            const classified = classifySliceContours(currentContours2D);
            const itemTabs = (subtractiveConfig?.holdingTabs || []).filter(
                t => t.sheetId === sheet.id && t.sliceId === item.id
            );

            lines.push(`; Part #${formatPartLabel(item.id)}`);

            sortedOps.forEach(op => {
                if (op.enabled === false) return;

                if (op.id === 'score') {
                    const nextSliceId = Math.floor(item.id) + 1;
                    const nextSlicesList = slices.filter(s => Math.floor(s.id) === nextSliceId);
                    if (nextSlicesList.length > 0 && currentContours2D.length > 0) {
                        const linesToClip: Segment2D[] = [];
                        nextSlicesList.forEach(nextSlice => {
                            nextSlice.contours?.forEach(loop => {
                                if (loop.length < 2) return;
                                for (let i = 0; i < loop.length; i++) {
                                    const p1 = get2DCoord(loop[i], axis);
                                    const p2 = get2DCoord(loop[(i + 1) % loop.length], axis);
                                    linesToClip.push({ start: { x: p1.u, y: p1.v }, end: { x: p2.u, y: p2.v } });
                                }
                            });
                        });
                        const clippedLines = getClippedSegments(linesToClip, currentContours2D);
                        clippedLines.forEach(seg => {
                            emitPath([transformPoint(seg.start.x, seg.start.y), transformPoint(seg.end.x, seg.end.y)], false, sheet, true);
                        });
                    }
                } else if (op.id === 'inside-cut' || op.id === 'outside-cut') {
                    const isInsideOp = op.id === 'inside-cut';
                    const targetClassified = classified.filter(c => c.isHole === isInsideOp);
                    targetClassified.forEach(c => {
                        let finalPoly = c.poly;
                        if (toolComp?.enabled && toolComp.kerfWidth > 0 && toolComp.offsetMode !== 'center') {
                            const halfKerf = toolComp.kerfWidth / 2;
                            let offset = halfKerf;
                            if (toolComp.offsetMode === 'outside' && c.isHole) offset = -halfKerf;
                            if (toolComp.offsetMode === 'inside' && !c.isHole) offset = -halfKerf;
                            finalPoly = computeOffsetPoly(c.poly, offset, c.isHole);
                        }
                        const sheetPts = finalPoly.map(pt => transformPoint(pt.x, pt.y));
                        const { polylines, wasSplit } = splitPolygonWithTabs(sheetPts, itemTabs, 0);
                        if (!wasSplit) {
                            emitPath(sheetPts, true, sheet, false);
                        } else {
                            polylines.forEach(poly => emitPath(poly, false, sheet, false));
                        }
                    });
                }
            });
        });
    });

    lines.push('');
    lines.push(opts.machineMode === 'cnc' ? `G0 Z${fmt(opts.safeZ)}` : 'M5');
    lines.push('G0 X0 Y0');
    lines.push('M2 ; End program');
    return lines.join('\n');
};

export const generateCAMZipBundle = async (
    sheets: Sheet[],
    slices: Slice[],
    axis: Axis,
    unit: 'mm' | 'in',
    subtractiveConfig?: SubtractiveConfig,
    gcodeOptions: GCodeOptions = DEFAULT_GCODE_OPTIONS
): Promise<Blob> => {
    const zip = new JSZip();

    // Combined multi-sheet files
    zip.file('all-sheets-combined.svg', generateSVG(sheets, slices, axis, unit, subtractiveConfig));
    zip.file('all-sheets-combined.dxf', generateDXF(sheets, slices, axis, subtractiveConfig));

    // Per-sheet files (great for batch multi-sheet laser/CNC runs)
    sheets.forEach((sheet, idx) => {
        const num = String(idx + 1).padStart(2, '0');
        const single = [sheet];
        zip.file(`svg/sheet-${num}.svg`, generateSVG(single, slices, axis, unit, subtractiveConfig));
        zip.file(`dxf/sheet-${num}.dxf`, generateDXF(single, slices, axis, subtractiveConfig));
        zip.file(`gcode/sheet-${num}.nc`, generateGCode(single, slices, axis, unit, subtractiveConfig, gcodeOptions));
    });

    zip.file(
        'manifest.json',
        JSON.stringify(
            {
                app: 'Slicer 3D',
                exportedAt: new Date().toISOString(),
                unit,
                sliceAxis: axis,
                sheetCount: sheets.length,
                machineOrigin: subtractiveConfig?.machineOrigin || 'bottom-left',
                holdingTabCount: subtractiveConfig?.holdingTabs?.length || 0,
                sheets: sheets.map((s, idx) => ({
                    sheetNumber: idx + 1,
                    width: s.width,
                    height: s.height,
                    partCount: s.items.length,
                    partIds: s.items.map(it => formatPartLabel(it.id)),
                })),
            },
            null,
            2
        )
    );

    return zip.generateAsync({ type: 'blob' });
};



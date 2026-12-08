"use strict";

// Older towers stored openings as checkboxes.
function facadeFittings(block) {
  return {
    windows: block.windows === true ? "cross" : block.windows || "none",
    door: block.door === true ? "timber" : block.door || "none",
    vents: !!block.vents,
    lights: !!block.lights
  };
}

const fixtureTiles = new Map();
function fixtureTile(style) {
  if (fixtureTiles.has(style)) return fixtureTiles.get(style);
  const tile = surface(64, 64);
  const ctx = tile.getContext("2d");
  function rect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function disk(x, y, radius, color) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
  }
  const frame = "#d2d8d5", glass = "#31576a", dark = "#202829";
  switch (style) {
    case "cross":
      rect(0, 0, 64, 64, frame);
      rect(4, 4, 56, 56, glass);
      rect(29, 4, 5, 56, frame);
      rect(4, 29, 56, 5, frame);
      break;
    case "ribbon":
      rect(0, 0, 64, 64, dark);
      rect(2, 5, 60, 53, "#7599a1");
      for (const x of [20, 42]) rect(x, 4, 2, 55, frame);
      break;
    case "round":
      disk(32, 32, 31, dark);
      disk(32, 32, 27, "#e1d4b6");
      disk(32, 32, 21, glass);
      disk(26, 23, 5, "#a6cad2");
      break;
    case "timber":
      rect(0, 0, 64, 64, dark);
      rect(5, 4, 54, 60, "#946142");
      for (const x of [17, 31, 45]) rect(x, 5, 2, 59, "#66432f");
      rect(48, 32, 6, 4, "#f6d68b");
      break;
    case "double":
      rect(0, 0, 64, 64, frame);
      for (const x of [3, 34]) rect(x, 4, 27, 55, glass);
      for (const x of [24, 36]) rect(x, 27, 3, 13, "#ffebc6");
      break;
    case "shutter":
      rect(0, 0, 64, 64, dark);
      rect(4, 4, 56, 57, "#939b9a");
      for (let y = 10; y < 60; y += 7) rect(4, y, 56, 2, "#464f52");
      break;
    case "vent":
      rect(0, 0, 64, 64, "#b8beb3");
      rect(4, 5, 56, 54, dark);
      for (let y = 10; y < 56; y += 10) rect(6, y, 52, 4, "#838d8e");
      break;
    case "light":
      rect(13, 0, 38, 64, dark);
      rect(4, 9, 56, 45, "#826642");
      rect(9, 13, 46, 36, "#ffdd8b");
      rect(14, 16, 36, 25, "#fff5cd");
      break;
  }
  fixtureTiles.set(style, tile);
  return tile;
}

const fixturePatterns = new WeakMap();
function fixturePattern(ctx, style) {
  if (!fixturePatterns.has(ctx)) fixturePatterns.set(ctx, new Map());
  const patterns = fixturePatterns.get(ctx);
  if (!patterns.has(style)) patterns.set(style, ctx.createPattern(fixtureTile(style), "no-repeat"));
  return patterns.get(style);
}

// Source coordinates are shared across an elevation. Only the actual wall polygons receive paint.
// A twisted or tapered storey needs two affine triangles to keep all four texture corners attached.
function paintWallPatch(ctx, pattern, quad, x, y, width, height) {
  const [tl, tr, br, bl] = quad;
  function fill(right, down, vertices) {
    const a = right[0] / width, b = right[1] / width;
    const c = down[0] / height, d = down[1] / height;
    if (Math.abs(a * d - b * c) < 1e-14) return;
    pattern.setTransform(new DOMMatrix([a, b, c, d, tl[0] - a*x - c*y, tl[1] - b*x - d*y]));
    ctx.fillStyle = pattern;
    ctx.beginPath();
    ctx.moveTo(...vertices[0]);
    for (let i = 1; i < vertices.length; i++) ctx.lineTo(...vertices[i]);
    ctx.closePath();
    ctx.fill();
  }
  const difference = (end, start) => [end[0] - start[0], end[1] - start[1]];
  const upper = difference(tr, tl), lower = difference(br, bl);
  if (Math.abs(upper[0] - lower[0]) + Math.abs(upper[1] - lower[1]) < 0.02) {
    fill(upper, difference(bl, tl), quad);
  } else {
    fill(upper, difference(br, tr), [tl, tr, br]);
    fill(lower, difference(bl, tl), [tl, br, bl]);
  }
}

function wallPoint(quad, u, v) {
  const [tl, tr, br, bl] = quad;
  const interpolate = axis => (1-v) * ((1-u)*tl[axis] + u*tr[axis]) + v * ((1-u)*bl[axis] + u*br[axis]);
  return [interpolate(0), interpolate(1)];
}

function addFittings(ctx, quad, wall, level, model, options, entrance) {
  const runWidth = (wall.end - wall.start) * model.unit;
  const isEntrance = entrance && level === 1;
  const bayCount = Math.max(1, Math.round(runWidth / 21));
  const entranceBay = Math.floor(bayCount / 2);
  function stamp(style, center, fraction, top, bottom) {
    const left = center - fraction / 2, right = center + fraction / 2;
    const corners = [wallPoint(quad,left,top), wallPoint(quad,right,top),
                     wallPoint(quad,right,bottom), wallPoint(quad,left,bottom)];
    paintWallPatch(ctx, fixturePattern(ctx,style), corners, 0, 0, 64, 64);
  }
  for (let bay = 0; bay < bayCount; bay++) {
    const center = (bay + 0.5) / bayCount;
    if (isEntrance && bay === entranceBay && options.door !== "none") {
      const width = options.door === "timber" ? 0.36 : 0.65;
      stamp(options.door, center, width / bayCount, 0.12, 1);
    } else {
      const hasWindow = options.windows !== "none" && runWidth >= 5;
      if (hasWindow) {
        const ribbon = options.windows === "ribbon", round = options.windows === "round";
        const fraction = round ? Math.min(0.65 / bayCount, 0.55 * options.storeyHeight / runWidth)
                               : (ribbon ? 0.76 : 0.46) / bayCount;
        stamp(options.windows, center, fraction, ribbon ? 0.28 : 0.18, ribbon ? 0.65 : 0.73);
      }
      if (options.vents && (level === model.floors || level % 3 === 1) && bay % 3 === 0 && runWidth >= 7) {
        stamp("vent", center, 0.36 / bayCount, hasWindow ? 0.78 : 0.22, hasWindow ? 0.96 : 0.52);
      }
    }
    if (options.lights && (isEntrance || (level % 3 === 1 && bay % 2 === 0)) && (runWidth >= 5 || isEntrance)) {
      stamp("light", (bay + 0.91) / bayCount, 0.12 / bayCount, 0.18, 0.45);
    }
  }
}

const wallLayouts = new WeakMap();
function wallLayout(model) {
  if (wallLayouts.has(model)) return wallLayouts.get(model);
  const min = [model.w, model.h], max = [0, 0];
  let entrance = null, bestScore = -Infinity;
  const levels = model.slices.map((slice, floor) => {
    const walls = [];
    slice.edges.forEach((runs, side) => {
      const alongX = side < 2, axis = alongX ? 0 : 1;
      for (let i = 0; i < runs.length; i += 3) {
        const line = runs[i], start = runs[i+1], end = runs[i+2], middle = (start+end)/2;
        const wall = {side, line, start, end, x: alongX ? middle : line, y: alongX ? line : middle};
        walls.push(wall);
        min[axis] = Math.min(min[axis], start);
        max[axis] = Math.max(max[axis], end);
        if (floor === 0 && side === 1) {
          const score = (end-start) / model.w + 0.65*line/model.h - 0.2*Math.abs(middle/model.w - 0.5);
          if (score > bestScore) { bestScore = score; entrance = wall; }
        }
      }
    });
    return walls;
  });
  const result = {levels, min, max, entrance};
  wallLayouts.set(model, result);
  return result;
}

// Draw visible runs from far to near, so recessed surfaces and their fittings occlude together.
function drawDetailedWalls(ctx, model, block, level, angle, lower, upper, project, fittings) {
  const layout = wallLayout(model);
  const sin = Math.sin(angle), cos = Math.cos(angle);
  const normals = [-cos, cos, -sin, sin];
  const warped = block.twist !== 0 || block.taper !== 0 || (block.baseWidth ?? 1) !== 1;
  const walls = layout.levels[level-1].filter(wall => warped || normals[wall.side] > 0.0001);
  walls.sort((a,b) => (a.x-b.x)*sin + (a.y-b.y)*cos);
  const material = block.facade || "concrete";
  const source = model.plane;
  const strip = source.height / model.floors;
  const hasFittings = fittings.windows !== "none" || fittings.door !== "none" || fittings.vents || fittings.lights;
  for (const wall of walls) {
    const {side, line, start, end} = wall;
    const axis = side < 2 ? 0 : 1;
    const reverse = side === 0 || side === 3;
    const left = reverse ? end : start, right = reverse ? start : end;
    const at = (matrix, u) => axis === 0 ? project(matrix, u, line) : project(matrix, line, u);
    const quad = [at(upper,left), at(upper,right), at(lower,right), at(lower,left)];
    if (warped) {
      const [tl,tr,br,bl] = quad;
      const area = (br[0]-tl[0])*(bl[1]-tr[1]) - (br[1]-tl[1])*(bl[0]-tr[0]);
      if (area <= 0) continue;
    }
    if (material === "portrait") {
      const pixelsPerCell = source.width / (layout.max[axis] - layout.min[axis]);
      const offset = reverse ? layout.max[axis] - end : start - layout.min[axis];
      paintWallPatch(ctx, portraitFacadePattern(ctx,model), quad, offset*pixelsPerCell,
        (model.floors-level)*strip, (end-start)*pixelsPerCell, strip);
    } else if (material === "photo") {
      paintWallPatch(ctx, photoEdgePattern(ctx,model,side,line), quad, left, 1, right-left, -1);
    } else {
      const texel = material === "brick" ? 0.23 : 0.33;
      const horizontalScale = model.unit / texel, verticalScale = block.spacing / texel;
      paintWallPatch(ctx, facadePattern(ctx,material,block.facadeColor || "#ffffff",side>=2), quad,
        left*horizontalScale, -level*verticalScale, (right-left)*horizontalScale, verticalScale);
    }
    if (hasFittings) addFittings(ctx, quad, wall, level, model, fittings, wall === layout.entrance);
  }
}


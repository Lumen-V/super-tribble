import * as THREE from "./vendor/three.module.min.js";
import * as CANNON from "./vendor/cannon-es.js";

/* ══════════════════════════════════════════════════════════════════
   HELPER: Outward CCW winding + face basis UV computation
   ══════════════════════════════════════════════════════════════════ */
function vecSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vecAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function vecScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function vecDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vecCross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function vecLen(a) { return Math.hypot(a[0], a[1], a[2]); }
function vecNorm(a) {
  const l = vecLen(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
function faceCenter(verts, face) {
  let x = 0, y = 0, z = 0;
  for (const idx of face) {
    x += verts[idx][0];
    y += verts[idx][1];
    z += verts[idx][2];
  }
  const n = face.length;
  return [x / n, y / n, z / n];
}
function ensureOutward(verts, face) {
  const c = faceCenter(verts, face);
  const e1 = vecSub(verts[face[1]], verts[face[0]]);
  const e2 = vecSub(verts[face[2]], verts[face[0]]);
  const n = vecCross(e1, e2);
  return vecDot(n, c) < 0 ? [...face].reverse() : [...face];
}
function normalizeRadius(verts, targetRadius) {
  const maxR = Math.max(...verts.map((v) => vecLen(v)));
  const s = targetRadius / maxR;
  return verts.map((v) => vecScale(v, s));
}

/* ══════════════════════════════════════════════════════════════════
   RAW POLYHEDRA DEFINITIONS (strictly planar convex faces!)
   ══════════════════════════════════════════════════════════════════ */
function makeD4Raw(r = 1.02) {
  const a = 1;
  const verts = normalizeRadius([
    [ a,  a,  a],
    [ a, -a, -a],
    [-a,  a, -a],
    [-a, -a,  a],
  ], r);
  const rawFaces = [
    [0, 2, 1],
    [0, 1, 3],
    [0, 3, 2],
    [1, 2, 3],
  ];
  const faces = rawFaces.map((f) => ensureOutward(verts, f));
  // Vertex values: 1..4; each face displays the values of its 3 vertices at each corner!
  const vertexValues = [1, 2, 3, 4];
  return { verts, faces, vertexValues, kind: "d4" };
}

function makeD6Raw(r = 0.92) {
  const h = 1;
  const verts = normalizeRadius([
    [-h, -h,  h], [ h, -h,  h], [ h,  h,  h], [-h,  h,  h],
    [-h, -h, -h], [ h, -h, -h], [ h,  h, -h], [-h,  h, -h],
  ], r * Math.sqrt(3) * 0.72);
  const rawFaces = [
    [0, 1, 2, 3], // +Z -> 1
    [5, 4, 7, 6], // -Z -> 6
    [1, 5, 6, 2], // +X -> 2
    [4, 0, 3, 7], // -X -> 5
    [3, 2, 6, 7], // +Y -> 3
    [4, 5, 1, 0], // -Y -> 4
  ];
  const faces = rawFaces.map((f) => ensureOutward(verts, f));
  const faceValues = [1, 6, 2, 5, 3, 4];
  const faceLabels = faceValues.map(String);
  return { verts, faces, faceValues, faceLabels, kind: "d6" };
}

function makeD8Raw(r = 1.0) {
  const verts = normalizeRadius([
    [ 1,  0,  0], [-1,  0,  0],
    [ 0,  1,  0], [ 0, -1,  0],
    [ 0,  0,  1], [ 0,  0, -1],
  ], r);
  const rawFaces = [
    [2, 4, 0], [2, 0, 5], [2, 5, 1], [2, 1, 4],
    [3, 0, 4], [3, 5, 0], [3, 1, 5], [3, 4, 1],
  ];
  const faces = rawFaces.map((f) => ensureOutward(verts, f));
  // Opposite faces sum to 9
  const faceValues = [1, 3, 5, 7, 4, 2, 8, 6];
  const faceLabels = faceValues.map(String);
  return { verts, faces, faceValues, faceLabels, kind: "d8" };
}

function makeD10Raw(r = 1.04, isPercentile = false) {
  // Exact strictly-planar pentagonal trapezohedron (kite faces)!
  const R = 1.0;
  const c = Math.cos(Math.PI / 5); // (1 + sqrt(5)) / 4
  const h = 1.02;
  const y = h * ((1 - c) / (1 + c)); // coplanarity condition -> ZERO twist!

  const rawVerts = [[0, h, 0]]; // 0 = top pole
  for (let k = 0; k < 5; k++) {
    const a = (2 * Math.PI * k) / 5;
    rawVerts.push([R * Math.cos(a), y, R * Math.sin(a)]); // 1..5 upper ring
  }
  for (let k = 0; k < 5; k++) {
    const a = (2 * Math.PI * (k + 0.5)) / 5;
    rawVerts.push([R * Math.cos(a), -y, R * Math.sin(a)]); // 6..10 lower ring
  }
  rawVerts.push([0, -h, 0]); // 11 = bottom pole

  const verts = normalizeRadius(rawVerts, r);
  const rawFaces = [];
  for (let k = 0; k < 5; k++) {
    const u0 = 1 + k;
    const u1 = 1 + ((k + 1) % 5);
    const l0 = 6 + k;
    rawFaces.push([0, u1, l0, u0]); // upper kite
  }
  for (let k = 0; k < 5; k++) {
    const l0 = 6 + k;
    const l1 = 6 + ((k + 1) % 5);
    const u1 = 1 + ((k + 1) % 5);
    rawFaces.push([11, l0, u1, l1]); // lower kite
  }
  const faces = rawFaces.map((f) => ensureOutward(verts, f));
  // Standard d10 numbering: upper faces even/odd pairs summing to 9 opposite each other
  const upperNums = [0, 2, 4, 6, 8];
  const lowerNums = [9, 7, 5, 3, 1];
  const rawDigits = [...upperNums, ...lowerNums];
  // For d10 in «Порог Аркана», 0 always reads as 10!
  const faceValues = isPercentile ? rawDigits.map((n) => n * 10) : rawDigits.map((n) => (n === 0 ? 10 : n));
  const faceLabels = isPercentile
    ? rawDigits.map((n) => (n === 0 ? "00" : String(n * 10)))
    : rawDigits.map((n) => String(n));
  return { verts, faces, faceValues, faceLabels, kind: isPercentile ? "d100" : "d10" };
}

function makeD20Raw(r = 1.0) {
  const phi = (1 + Math.sqrt(5)) / 2;
  const verts = normalizeRadius([
    [-1,  phi, 0], [ 1,  phi, 0], [-1, -phi, 0], [ 1, -phi, 0],
    [0, -1,  phi], [0,  1,  phi], [0, -1, -phi], [0,  1, -phi],
    [ phi, 0, -1], [ phi, 0,  1], [-phi, 0, -1], [-phi, 0,  1],
  ], r);
  const rawFaces = [
    [0,11,5], [0,5,1], [0,1,7], [0,7,10], [0,10,11],
    [1,5,9], [5,11,4], [11,10,2], [10,7,6], [7,1,8],
    [3,9,4], [3,4,2], [3,2,6], [3,6,8], [3,8,9],
    [4,9,5], [2,4,11], [6,2,10], [8,6,7], [9,8,1],
  ];
  const faces = rawFaces.map((f) => ensureOutward(verts, f));
  // Distribute 1..20 with opposite faces summing to 21
  const faceValues = [
    20, 2, 18, 8, 14,
    12, 16, 4, 10, 6,
    1, 19, 3, 13, 7,
    11, 5, 17, 9, 15,
  ];
  const faceLabels = faceValues.map(String);
  return { verts, faces, faceValues, faceLabels, kind: "d20" };
}

function makeD12Raw(r = 1.0) {
  // Exact dual of icosahedron -> 12 strictly planar regular pentagons!
  const ico = makeD20Raw(1.0);
  const rawCenters = ico.faces.map((f) => vecNorm(faceCenter(ico.verts, f)));
  const verts = normalizeRadius(rawCenters, r);
  const rawFaces = [];
  for (let vi = 0; vi < ico.verts.length; vi++) {
    const pole = ico.verts[vi];
    // Collect all 5 icosahedron faces touching vertex vi
    const adj = [];
    for (let fi = 0; fi < ico.faces.length; fi++) {
      if (ico.faces[fi].includes(vi)) adj.push(fi);
    }
    // Sort adjacent centers angularly around pole axis
    const up = Math.abs(pole[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const t1 = vecNorm(vecCross(up, pole));
    const t2 = vecCross(pole, t1);
    adj.sort((a, b) => {
      const ca = vecSub(rawCenters[a], vecScale(pole, vecDot(rawCenters[a], pole)));
      const cb = vecSub(rawCenters[b], vecScale(pole, vecDot(rawCenters[b], pole)));
      return Math.atan2(vecDot(ca, t2), vecDot(ca, t1)) - Math.atan2(vecDot(cb, t2), vecDot(cb, t1));
    });
    rawFaces.push(ensureOutward(verts, adj));
  }
  const faceValues = [1, 12, 2, 11, 3, 10, 4, 9, 5, 8, 6, 7];
  const faceLabels = faceValues.map(String);
  return { verts, faces: rawFaces, faceValues, faceLabels, kind: "d12" };
}

export function getRawDie(kind) {
  switch (kind) {
    case "d4":   return makeD4Raw(0.84);
    case "d6":   return makeD6Raw(0.76);
    case "d8":   return makeD8Raw(0.80);
    case "d10":  return makeD10Raw(0.85, false);
    case "d100": return makeD10Raw(0.85, true);
    case "d12":  return makeD12Raw(0.80);
    case "d20":
    default:     return makeD20Raw(0.84);
  }
}

/* ══════════════════════════════════════════════════════════════════
   PROCEDURAL SPECKLED MATTE STONE TEXTURE (1:1 Owlbear Aesthetic!)
   ══════════════════════════════════════════════════════════════════ */
function parseHex(hex) {
  const c = (hex || "#2a2d34").replace("#", "");
  return [
    parseInt(c.slice(0, 2), 16) || 40,
    parseInt(c.slice(2, 4), 16) || 42,
    parseInt(c.slice(4, 6), 16) || 48,
  ];
}
function isLightColor(hex) {
  const [r, g, b] = parseHex(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 152;
}
function seededRng(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function paintSpeckledBase(ctx, size, baseHex, seed) {
  const [r, g, b] = parseHex(baseHex);
  const light = isLightColor(baseHex);
  const rng = seededRng(seed);

  // Matte gradient base
  const grad = ctx.createRadialGradient(size * 0.48, size * 0.42, size * 0.05, size * 0.5, size * 0.5, size * 0.72);
  const lift = light ? 12 : 24;
  const drop = light ? -22 : -18;
  grad.addColorStop(0, `rgb(${Math.min(255, r + lift)},${Math.min(255, g + lift)},${Math.min(255, b + lift)})`);
  grad.addColorStop(1, `rgb(${Math.max(0, r + drop)},${Math.max(0, g + drop)},${Math.max(0, b + drop)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle dark mineral blotches
  for (let i = 0; i < 42; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 2 + rng() * 9;
    ctx.fillStyle = `rgba(0,0,0,${0.05 + rng() * 0.12})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Signature speckled white/mineral stone flecks (matching screenshot!)
  const fleckColor = light ? "40,38,44" : "245,248,255";
  for (let i = 0; i < 120; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 0.6 + rng() * 1.9;
    const alpha = 0.14 + rng() * 0.56;
    ctx.fillStyle = `rgba(${fleckColor},${alpha})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rad, rad * (0.6 + rng() * 0.8), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle dark bevel rim shadow along texture border
  ctx.strokeStyle = light ? "rgba(0,0,0,0.18)" : "rgba(255,255,255,0.08)";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);
}

const textureCache = new Map();

function createFaceMaterial(baseHex, label, kind, faceSeed) {
  const key = `${kind}|${baseHex}|${label}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  paintSpeckledBase(ctx, size, baseHex, faceSeed);

  const light = isLightColor(baseHex);
  const ink = light ? "#15171d" : "#f4f7fc";
  const recess = light ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.75)";

  // Number size per die kind (razor-sharp proportions matching Owlbear official dice!)
  let fontSize = 68;
  if (kind === "d20") fontSize = 52;
  if (kind === "d12") fontSize = 62;
  if (kind === "d10") fontSize = 56;
  if (kind === "d100") fontSize = 46;
  if (kind === "d8") fontSize = 62;
  if (kind === "d6") fontSize = 82;

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${fontSize}px "Segoe UI", system-ui, sans-serif`;

  const display = (label === "6" || label === "9") && (kind !== "d6") ? `${label}.` : label;
  const cy = kind === "d10" || kind === "d100" ? size * 0.60 : size * 0.51;

  ctx.lineWidth = 3;
  ctx.strokeStyle = recess;
  ctx.strokeText(display, size / 2, cy + 1.5);
  ctx.fillStyle = ink;
  ctx.fillText(display, size / 2, cy);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.72,
    metalness: 0.14,
  });
  textureCache.set(key, mat);
  return mat;
}

function createD4FaceMaterial(baseHex, cornerLabels, faceSeed) {
  const key = `d4|${baseHex}|${cornerLabels.join(",")}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  paintSpeckledBase(ctx, size, baseHex, faceSeed);
  const light = isLightColor(baseHex);
  const ink = light ? "#15171d" : "#f4f7fc";
  const recess = light ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.75)";

  // 3 corners of the UV equilateral triangle matching buildDieMesh UVs:
  // v0 -> (0.5, 0.90), v1 -> (0.10, 0.14), v2 -> (0.90, 0.14)  (note canvas y is flipped!)
  const corners = [
    { x: size * 0.50, y: size * 0.24, rot: 0 },
    { x: size * 0.27, y: size * 0.72, rot: -2.0944 },
    { x: size * 0.73, y: size * 0.72, rot:  2.0944 },
  ];

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 58px "Segoe UI", system-ui, sans-serif`;
  cornerLabels.forEach((lbl, i) => {
    const p = corners[i];
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.lineWidth = 4;
    ctx.strokeStyle = recess;
    ctx.strokeText(String(lbl), 0, 1);
    ctx.fillStyle = ink;
    ctx.fillText(String(lbl), 0, 0);
    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.72,
    metalness: 0.14,
  });
  textureCache.set(key, mat);
  return mat;
}

/* ══════════════════════════════════════════════════════════════════
   BUILD MATCHING THREE.JS MESH + CANNON CONVEX POLYHEDRON
   ══════════════════════════════════════════════════════════════════ */
export function buildDieObject(kind, colorHex) {
  const raw = getRawDie(kind);
  const { verts, faces } = raw;

  const positions = [];
  const uvs = [];
  const materials = [];
  const faceNormals = [];

  // Create one material group per logical face so every face gets its crisp upright number!
  const geo = new THREE.BufferGeometry();
  let vertCursor = 0;

  faces.forEach((face, fi) => {
    const c = faceCenter(verts, face);
    const e1 = vecSub(verts[face[1]], verts[face[0]]);
    const e2 = vecSub(verts[face[2]], verts[face[0]]);
    const n = vecNorm(vecCross(e1, e2));
    faceNormals.push(new THREE.Vector3(n[0], n[1], n[2]));

    // Build orthonormal tangent basis on this face
    let upRef;
    if (kind === "d10" || kind === "d100") {
      // Orient kite texture so the pole vertex (0 or 11) points UP on the canvas!
      const poleIdx = face[0]; // pole is always face[0]
      upRef = vecNorm(vecSub(verts[poleIdx], c));
    } else if (kind === "d4") {
      upRef = vecNorm(vecSub(verts[face[0]], c));
    } else {
      upRef = vecNorm(vecSub(verts[face[0]], c));
    }
    const right = vecNorm(vecCross(upRef, n));
    const up = vecNorm(vecCross(n, right));

    // Compute local 2D projections to normalize UVs neatly inside [0.06, 0.94]
    const proj = face.map((vi) => {
      const d = vecSub(verts[vi], c);
      return [vecDot(d, right), vecDot(d, up)];
    });
    const maxAbs = Math.max(
      ...proj.map((p) => Math.max(Math.abs(p[0]), Math.abs(p[1]))),
      0.001
    );
    const scaleUV = kind === "d10" || kind === "d100" ? 0.37 / maxAbs
      : kind === "d4" ? 0.38 / maxAbs
      : kind === "d6" ? 0.48 / maxAbs
      : 0.40 / maxAbs;

    const faceUV = proj.map(([u, v]) => [0.5 + u * scaleUV, 0.5 + v * scaleUV]);

    // Fan-triangulate polygon face
    const triStart = vertCursor;
    for (let i = 1; i < face.length - 1; i++) {
      const idxs = [0, i, i + 1];
      for (const k of idxs) {
        const vtx = verts[face[k]];
        positions.push(vtx[0], vtx[1], vtx[2]);
        uvs.push(faceUV[k][0], faceUV[k][1]);
        vertCursor++;
      }
    }
    geo.addGroup(triStart, vertCursor - triStart, fi);

    const seed = (fi + 1) * 97 + kind.charCodeAt(1) * 31;
    if (kind === "d4") {
      const labels = face.map((vi) => raw.vertexValues[vi]);
      materials.push(createD4FaceMaterial(colorHex, labels, seed));
    } else {
      materials.push(createFaceMaterial(colorHex, raw.faceLabels[fi], kind, seed));
    }
  });

  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  // Exact Cannon ConvexPolyhedron using matching outward-wound vertices & faces
  const cannonVerts = verts.map((v) => new CANNON.Vec3(v[0], v[1], v[2]));
  const shape = new CANNON.ConvexPolyhedron({ vertices: cannonVerts, faces });

  return { mesh, shape, raw, faceNormals };
}

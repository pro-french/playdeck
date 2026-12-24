/**
 * Self-contained WebGL 3D renderer for Buggy Dash.
 * Includes smooth sculpted car bodies, cylindrical wheels, rounded spheres,
 * glossy specular shading, and crisp silhouette outlines.
 * Zero external dependencies: works offline, on localhost, and on GitHub Pages.
 */

import { findSegmentIndex, SEGMENT_LENGTH } from './tracks.js';

const VERT_SRC = `
  attribute vec3 aPos;
  attribute vec3 aNormal;
  attribute vec3 aColor;

  uniform mat4 uProj;
  uniform mat4 uView;
  uniform mat4 uModel;
  uniform vec3 uColorTint;
  uniform float uTintMix;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uOutline;

  varying vec3 vColor;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying float vFog;

  void main() {
    vec3 pos = aPos + aNormal * uOutline;
    vec4 worldPos = uModel * vec4(pos, 1.0);
    vec4 viewPos = uView * worldPos;
    gl_Position = uProj * viewPos;

    vViewPos = viewPos.xyz;
    mat3 normMat = mat3(uModel);
    vNormal = normalize(normMat * aNormal);
    vColor = mix(aColor, uColorTint, uTintMix);

    float dist = length(viewPos.xyz);
    vFog = clamp((dist - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  }
`;

const FRAG_SRC = `
  precision mediump float;

  uniform vec3 uLightDir;
  uniform vec3 uFogColor;
  uniform float uAlpha;
  uniform float uUnlit;
  uniform float uSpec;

  varying vec3 vColor;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying float vFog;

  void main() {
    vec3 col = vColor;
    if (uUnlit < 0.5) {
      vec3 N = normalize(vNormal);
      vec3 L = normalize(uLightDir);
      vec3 V = normalize(-vViewPos);
      vec3 H = normalize(L + V);

      float diff = max(dot(N, L), 0.0);
      // Slight cel-like solidity so curved surfaces read crisply
      float solidDiff = mix(diff, smoothstep(0.08, 0.52, diff), 0.32);
      float hemi = 0.5 + 0.5 * N.y;
      float light = 0.38 + solidDiff * 0.52 + hemi * 0.16;

      float spec = pow(max(dot(N, H), 0.0), 28.0) * uSpec;
      col = vColor * light + vec3(1.0, 0.98, 0.92) * spec;
    }
    vec3 finalCol = mix(col, uFogColor, vFog);
    gl_FragColor = vec4(finalCol, uAlpha);
  }
`;

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function mat4Identity() {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
}

function mat4Perspective(out, fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

function mat4LookAt(out, eye, target, up) {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

function mat4TRS(out, tx, ty, tz, rx, ry, rz, sx, sy, sz) {
  const cx = Math.cos(rx);
  const sx_ = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy_ = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz_ = Math.sin(rz);

  // R = Ry * Rx * Rz
  out[0] = (cy * cz + sy_ * sx_ * sz_) * sx;
  out[1] = cx * sz_ * sx;
  out[2] = (-sy_ * cz + cy * sx_ * sz_) * sx;
  out[3] = 0;

  out[4] = (-cy * sz_ + sy_ * sx_ * cz) * sy;
  out[5] = cx * cz * sy;
  out[6] = (sy_ * sz_ + cy * sx_ * cz) * sy;
  out[7] = 0;

  out[8] = sy_ * cx * sz;
  out[9] = -sx_ * sz;
  out[10] = cy * cx * sz;
  out[11] = 0;

  out[12] = tx;
  out[13] = ty;
  out[14] = tz;
  out[15] = 1;
  return out;
}

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`WebGL shader error: ${log}`);
  }
  return s;
}

function createProgram(gl) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`WebGL link error: ${gl.getProgramInfoLog(prog)}`);
  }
  return prog;
}

function pushTri(arr, v0, n0, v1, n1, v2, n2, col) {
  arr.push(
    v0[0], v0[1], v0[2], n0[0], n0[1], n0[2], col[0], col[1], col[2],
    v1[0], v1[1], v1[2], n1[0], n1[1], n1[2], col[0], col[1], col[2],
    v2[0], v2[1], v2[2], n2[0], n2[1], n2[2], col[0], col[1], col[2]
  );
}

function pushQuad(arr, v0, v1, v2, v3, n, col) {
  pushTri(arr, v0, n, v1, n, v2, n, col);
  pushTri(arr, v0, n, v2, n, v3, n, col);
}

function buildBoxGeometry(w, h, d, col = [1, 1, 1]) {
  const hw = w / 2;
  const hh = h / 2;
  const hd = d / 2;
  const out = [];
  pushQuad(out, [-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd], [0, 1, 0], col);
  pushQuad(out, [-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd], [0, -1, 0], col);
  pushQuad(out, [-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd], [0, 0, 1], col);
  pushQuad(out, [hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd], [0, 0, -1], col);
  pushQuad(out, [hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd], [1, 0, 0], col);
  pushQuad(out, [-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd], [-1, 0, 0], col);
  return new Float32Array(out);
}

/**
 * Smooth cylinder aligned along the X axis (ideal for wheels) or Y axis (trunks/cones).
 */
function buildCylinderGeometry(radiusTop, radiusBottom, height, segs = 16, col = [1, 1, 1]) {
  const out = [];
  const hh = height / 2;
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);

    const p0t = [c0 * radiusTop, hh, s0 * radiusTop];
    const p1t = [c1 * radiusTop, hh, s1 * radiusTop];
    const p0b = [c0 * radiusBottom, -hh, s0 * radiusBottom];
    const p1b = [c1 * radiusBottom, -hh, s1 * radiusBottom];

    const n0 = [c0, 0, s0];
    const n1 = [c1, 0, s1];

    pushTri(out, p0b, n0, p1b, n1, p1t, n1, col);
    pushTri(out, p0b, n0, p1t, n1, p0t, n0, col);

    // Top cap
    pushTri(out, [0, hh, 0], [0, 1, 0], p0t, [0, 1, 0], p1t, [0, 1, 0], col);
    // Bottom cap
    pushTri(out, [0, -hh, 0], [0, -1, 0], p1b, [0, -1, 0], p0b, [0, -1, 0], col);
  }
  return new Float32Array(out);
}

/**
 * Smooth UV sphere for helmets, shield bubbles, coconuts, and rounded accents.
 */
function buildSphereGeometry(radius, latBands = 10, lonBands = 14, col = [1, 1, 1]) {
  const out = [];
  for (let lat = 0; lat < latBands; lat += 1) {
    const t0 = (lat / latBands) * Math.PI;
    const t1 = ((lat + 1) / latBands) * Math.PI;
    const y0 = Math.cos(t0);
    const r0 = Math.sin(t0);
    const y1 = Math.cos(t1);
    const r1 = Math.sin(t1);

    for (let lon = 0; lon < lonBands; lon += 1) {
      const p0 = (lon / lonBands) * Math.PI * 2;
      const p1 = ((lon + 1) / lonBands) * Math.PI * 2;

      const n00 = [Math.cos(p0) * r0, y0, Math.sin(p0) * r0];
      const n10 = [Math.cos(p1) * r0, y0, Math.sin(p1) * r0];
      const n01 = [Math.cos(p0) * r1, y1, Math.sin(p0) * r1];
      const n11 = [Math.cos(p1) * r1, y1, Math.sin(p1) * r1];

      const v00 = [n00[0] * radius, n00[1] * radius, n00[2] * radius];
      const v10 = [n10[0] * radius, n10[1] * radius, n10[2] * radius];
      const v01 = [n01[0] * radius, n01[1] * radius, n01[2] * radius];
      const v11 = [n11[0] * radius, n11[1] * radius, n11[2] * radius];

      pushTri(out, v00, n00, v10, n10, v11, n11, col);
      pushTri(out, v00, n00, v11, n11, v01, n01, col);
    }
  }
  return new Float32Array(out);
}

/**
 * Sculpted, sloped aerodynamic race car / beach buggy body (extruded side profile).
 * Faces -Z (away from chase camera).
 */
function buildSculptedBodyGeometry() {
  // Side profile cross-sections along Z (from rear +Z to front -Z)
  // Each ring: { z, yBottom, yTop, halfWBottom, halfWTop }
  const rings = [
    { z: 1.38, yB: 0.34, yT: 0.86, wB: 0.84, wT: 0.72 },
    { z: 1.15, yB: 0.28, yT: 0.96, wB: 0.94, wT: 0.80 },
    { z: 0.65, yB: 0.26, yT: 1.02, wB: 0.98, wT: 0.82 },
    { z: 0.22, yB: 0.26, yT: 0.98, wB: 0.98, wT: 0.84 },
    { z: -0.45, yB: 0.28, yT: 0.82, wB: 0.95, wT: 0.82 },
    { z: -1.18, yB: 0.32, yT: 0.68, wB: 0.86, wT: 0.72 },
    { z: -1.48, yB: 0.36, yT: 0.56, wB: 0.68, wT: 0.56 },
  ];

  const col = [1, 1, 1];
  const out = [];

  for (let i = 0; i < rings.length - 1; i += 1) {
    const a = rings[i];
    const b = rings[i + 1];

    // Top deck
    pushQuad(
      out,
      [-a.wT, a.yT, a.z],
      [a.wT, a.yT, a.z],
      [b.wT, b.yT, b.z],
      [-b.wT, b.yT, b.z],
      [0, 0.95, (a.yT - b.yT) * 0.8],
      col
    );
    // Bottom pan
    pushQuad(
      out,
      [-b.wB, b.yB, b.z],
      [b.wB, b.yB, b.z],
      [a.wB, a.yB, a.z],
      [-a.wB, a.yB, a.z],
      [0, -1, 0],
      col
    );
    // Right fender side
    pushQuad(
      out,
      [a.wB, a.yB, a.z],
      [b.wB, b.yB, b.z],
      [b.wT, b.yT, b.z],
      [a.wT, a.yT, a.z],
      [0.95, 0.28, 0],
      col
    );
    // Left fender side
    pushQuad(
      out,
      [-b.wB, b.yB, b.z],
      [-a.wB, a.yB, a.z],
      [-a.wT, a.yT, a.z],
      [-b.wT, b.yT, b.z],
      [-0.95, 0.28, 0],
      col
    );
  }

  // Rear bumper face (+Z)
  const r0 = rings[0];
  pushQuad(
    out,
    [-r0.wB, r0.yB, r0.z],
    [r0.wB, r0.yB, r0.z],
    [r0.wT, r0.yT, r0.z],
    [-r0.wT, r0.yT, r0.z],
    [0, 0.15, 0.98],
    col
  );

  // Front nose face (-Z)
  const rn = rings[rings.length - 1];
  pushQuad(
    out,
    [rn.wB, rn.yB, rn.z],
    [-rn.wB, rn.yB, rn.z],
    [-rn.wT, rn.yT, rn.z],
    [rn.wT, rn.yT, rn.z],
    [0, 0.15, -0.98],
    col
  );

  return new Float32Array(out);
}

/**
 * Rounded cabin roof / greenhouse (tapered dome top).
 */
function buildCabinGeometry() {
  const rings = [
    { z: 0.72, yB: 0.94, yT: 1.44, wB: 0.72, wT: 0.56 },
    { z: 0.18, yB: 0.96, yT: 1.56, wB: 0.76, wT: 0.60 },
    { z: -0.32, yB: 0.92, yT: 1.48, wB: 0.74, wT: 0.56 },
    { z: -0.78, yB: 0.80, yT: 1.02, wB: 0.72, wT: 0.62 },
  ];
  const col = [1, 1, 1];
  const out = [];
  for (let i = 0; i < rings.length - 1; i += 1) {
    const a = rings[i];
    const b = rings[i + 1];
    pushQuad(
      out,
      [-a.wT, a.yT, a.z],
      [a.wT, a.yT, a.z],
      [b.wT, b.yT, b.z],
      [-b.wT, b.yT, b.z],
      [0, 0.94, (a.yT - b.yT) * 0.9],
      col
    );
    pushQuad(
      out,
      [a.wB, a.yB, a.z],
      [b.wB, b.yB, b.z],
      [b.wT, b.yT, b.z],
      [a.wT, a.yT, a.z],
      [0.92, 0.35, 0],
      col
    );
    pushQuad(
      out,
      [-b.wB, b.yB, b.z],
      [-a.wB, b.yB, a.z],
      [-a.wT, a.yT, a.z],
      [-b.wT, b.yT, b.z],
      [-0.92, 0.35, 0],
      col
    );
  }
  const r0 = rings[0];
  pushQuad(
    out,
    [-r0.wB, r0.yB, r0.z],
    [r0.wB, r0.yB, r0.z],
    [r0.wT, r0.yT, r0.z],
    [-r0.wT, r0.yT, r0.z],
    [0, 0.2, 0.96],
    col
  );
  return new Float32Array(out);
}

function uploadMesh(gl, data) {
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return { buf, count: data.length / 9 };
}

export function createBuggy3DRenderer(canvas) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
  if (!gl) {
    throw new Error('WebGL not supported in this browser.');
  }

  const prog = createProgram(gl);
  gl.useProgram(prog);

  const locs = {
    aPos: gl.getAttribLocation(prog, 'aPos'),
    aNormal: gl.getAttribLocation(prog, 'aNormal'),
    aColor: gl.getAttribLocation(prog, 'aColor'),
    uProj: gl.getUniformLocation(prog, 'uProj'),
    uView: gl.getUniformLocation(prog, 'uView'),
    uModel: gl.getUniformLocation(prog, 'uModel'),
    uColorTint: gl.getUniformLocation(prog, 'uColorTint'),
    uTintMix: gl.getUniformLocation(prog, 'uTintMix'),
    uFogColor: gl.getUniformLocation(prog, 'uFogColor'),
    uFogNear: gl.getUniformLocation(prog, 'uFogNear'),
    uFogFar: gl.getUniformLocation(prog, 'uFogFar'),
    uLightDir: gl.getUniformLocation(prog, 'uLightDir'),
    uAlpha: gl.getUniformLocation(prog, 'uAlpha'),
    uUnlit: gl.getUniformLocation(prog, 'uUnlit'),
    uSpec: gl.getUniformLocation(prog, 'uSpec'),
    uOutline: gl.getUniformLocation(prog, 'uOutline'),
  };

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  const unitBox = uploadMesh(gl, buildBoxGeometry(1, 1, 1));
  const unitCyl = uploadMesh(gl, buildCylinderGeometry(0.5, 0.5, 1, 16));
  const unitCone = uploadMesh(gl, buildCylinderGeometry(0.08, 0.5, 1, 14));
  const unitSphere = uploadMesh(gl, buildSphereGeometry(0.5, 10, 14));
  const carBody = uploadMesh(gl, buildSculptedBodyGeometry());
  const carCabin = uploadMesh(gl, buildCabinGeometry());

  const roadBuf = gl.createBuffer();
  const roadVerts = [];

  const projMat = mat4Identity();
  const viewMat = mat4Identity();
  const modelMat = mat4Identity();

  const STRIDE = 9 * 4;
  let boundMesh = null;

  function bindMesh(mesh) {
    if (boundMesh === mesh) return;
    boundMesh = mesh;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    gl.enableVertexAttribArray(locs.aPos);
    gl.vertexAttribPointer(locs.aPos, 3, gl.FLOAT, false, STRIDE, 0);
    gl.enableVertexAttribArray(locs.aNormal);
    gl.vertexAttribPointer(locs.aNormal, 3, gl.FLOAT, false, STRIDE, 3 * 4);
    gl.enableVertexAttribArray(locs.aColor);
    gl.vertexAttribPointer(locs.aColor, 3, gl.FLOAT, false, STRIDE, 6 * 4);
  }

  function drawMesh(mesh, tx, ty, tz, rx, ry, rz, sx, sy, sz, colorRgb, opts = {}) {
    bindMesh(mesh);
    mat4TRS(modelMat, tx, ty, tz, rx, ry, rz, sx, sy, sz);
    gl.uniformMatrix4fv(locs.uModel, false, modelMat);
    gl.uniform3fv(locs.uColorTint, colorRgb);
    gl.uniform1f(locs.uTintMix, 1.0);
    gl.uniform1f(locs.uAlpha, opts.alpha ?? 1.0);
    gl.uniform1f(locs.uUnlit, opts.unlit ?? 0.0);
    gl.uniform1f(locs.uSpec, opts.spec ?? 0.18);
    gl.uniform1f(locs.uOutline, 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);

    // Optional bold inverted-hull outline like Cars: The Video Game
    if (opts.outline) {
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT);
      gl.uniform3fv(locs.uColorTint, [0.1, 0.08, 0.07]);
      gl.uniform1f(locs.uUnlit, 1.0);
      gl.uniform1f(locs.uOutline, opts.outline);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      gl.uniform1f(locs.uOutline, 0.0);
      gl.disable(gl.CULL_FACE);
    }
  }

  /**
   * Solid, rounded, glossy race car / buggy with real cylindrical wheels,
   * sculpted sloped fenders, curved roof cabin, spoiler, and crisp dark outline.
   */
  function drawSolidCar3D(x, y, z, heading, steer, bodyHex, stripeHex, opts = {}) {
    const bodyCol = hexToRgb(bodyHex);
    const stripeCol = hexToRgb(stripeHex);
    const dark = [0.12, 0.11, 0.1];
    const tire = [0.09, 0.09, 0.09];
    const rim = [0.88, 0.86, 0.82];
    const windowCol = [0.18, 0.24, 0.30];
    const tail = [1.0, 0.26, 0.18];
    const bounce = opts.bounce || 0;
    const roll = -steer * 0.12;
    const s = opts.scale || 1;
    const c = Math.cos(heading);
    const sn = Math.sin(heading);

    const place = (mesh, lx, ly, lz, rx, rz, sx, sy, sz, col, mOpts = {}) => {
      const wx = x + (lx * c + lz * sn) * s;
      const wz = z + (-lx * sn + lz * c) * s;
      drawMesh(mesh, wx, y + (ly + bounce) * s, wz, rx, heading, roll + rz, sx * s, sy * s, sz * s, col, mOpts);
    };

    // Crisp ground shadow ellipse
    place(unitCyl, 0, 0.02, 0, 0, 0, 2.55, 0.03, 3.25, [0.08, 0.06, 0.05], { alpha: 0.42, unlit: 1, spec: 0 });

    // 4 real cylindrical beach wheels + rims (rotated 90° around Z so axle is X)
    const wheelPositions = [
      [-1.02, 0.44, 0.88, 0.56, 0.90],
      [1.02, 0.44, 0.88, 0.56, 0.90],
      [-0.98, 0.40, -0.92, 0.48, 0.82],
      [0.98, 0.40, -0.92, 0.48, 0.82],
    ];
    const spin = (opts.spin || 0);
    const frontSteer = steer * 0.42;
    for (let i = 0; i < wheelPositions.length; i += 1) {
      const [wx, wy, wz, thick, diam] = wheelPositions[i];
      const isFront = wz < 0;
      const yaw = isFront ? frontSteer : 0;
      const cY = Math.cos(yaw);
      const sY = Math.sin(yaw);
      const drawWheelPart = (mesh, lx, ly, lz, sx, sy, sz, col, mOpts) => {
        const rx = lx * cY + lz * sY;
        const rz = -lx * sY + lz * cY;
        const worldX = x + (rx * c + rz * sn) * s;
        const worldZ = z + (-rx * sn + rz * c) * s;
        drawMesh(
          mesh,
          worldX,
          y + (ly + bounce) * s,
          worldZ,
          spin,
          heading + yaw,
          roll + Math.PI / 2,
          sx * s,
          sy * s,
          sz * s,
          col,
          mOpts
        );
      };
      drawWheelPart(unitCyl, wx, wy, wz, diam, thick, diam, tire, { spec: 0.08, outline: 0.028 });
      const rimOffset = wx > 0 ? thick * 0.48 : -thick * 0.48;
      drawWheelPart(unitCyl, wx + rimOffset, wy, wz, diam * 0.52, 0.08, diam * 0.52, rim, { spec: 0.55 });
    }
    // Steering wheel & driver helmet in open cockpit
    place(unitCyl, 0, 1.05, -0.18, 0.45, 0, 0.54, 0.08, 0.54, dark, { spec: 0.35 });
    place(unitSphere, 0, 1.32, 0.14, 0, 0, 0.62, 0.62, 0.64, stripeCol, { spec: 0.65, outline: 0.025 });

    // Main sculpted car body (glossy painted shell with crisp cartoon outline)
    place(carBody, 0, 0, 0, 0, 0, 1, 1, 1, bodyCol, { spec: 0.55, outline: 0.038 });
    // Smooth rounded cabin roof
    place(carCabin, 0, 0, 0, 0, 0, 1, 1, 1, bodyCol, { spec: 0.62, outline: 0.034 });

    // Center racing stripe running smoothly over rear deck & roof
    place(unitBox, 0, 1.56, 0.16, 0, 0, 0.34, 0.06, 0.88, stripeCol, { spec: 0.4 });
    place(unitBox, 0, 0.99, 0.86, 0.16, 0, 0.34, 0.06, 0.62, stripeCol, { spec: 0.4 });

    // Rear tinted window & dark spoiler
    place(unitBox, 0, 1.24, 0.72, -0.28, 0, 1.06, 0.36, 0.08, windowCol, { spec: 0.75 });
    place(unitBox, -0.60, 1.04, 1.18, 0, 0, 0.10, 0.36, 0.24, dark, { spec: 0.2 });
    place(unitBox, 0.60, 1.04, 1.18, 0, 0, 0.10, 0.36, 0.24, dark, { spec: 0.2 });
    place(unitBox, 0, 1.24, 1.24, -0.14, 0, 1.76, 0.11, 0.42, bodyCol, { spec: 0.5, outline: 0.028 });

    // Glowing round tail lights
    place(unitSphere, -0.58, 0.68, 1.38, 0, 0, 0.28, 0.20, 0.14, tail, { unlit: 1 });
    place(unitSphere, 0.58, 0.68, 1.38, 0, 0, 0.28, 0.20, 0.14, tail, { unlit: 1 });

    // Twin round exhaust pipes
    place(unitCyl, -0.36, 0.42, 1.42, Math.PI / 2, 0, 0.16, 0.32, 0.16, [0.42, 0.40, 0.38], { spec: 0.7 });
    place(unitCyl, 0.36, 0.42, 1.42, Math.PI / 2, 0, 0.16, 0.32, 0.16, [0.42, 0.40, 0.38], { spec: 0.7 });

    // Turbo flames
    if (opts.turbo) {
      const fl = 0.75 + Math.random() * 0.65;
      place(unitCone, -0.36, 0.42, 1.62 + fl * 0.45, Math.PI / 2, 0, 0.28, fl, 0.28, [1.0, 0.90, 0.36], { alpha: 0.92, unlit: 1 });
      place(unitCone, 0.36, 0.42, 1.62 + fl * 0.45, Math.PI / 2, 0, 0.28, fl, 0.28, [1.0, 0.90, 0.36], { alpha: 0.92, unlit: 1 });
    }

    // Translucent rounded shield bubble
    if (opts.shield) {
      place(unitSphere, 0, 0.92, 0, 0, 0, 3.05, 2.35, 3.75, [0.38, 0.78, 1.0], { alpha: 0.26, unlit: 1 });
    }
  }

  function drawProp3D(type, x, y, z, heading, timeSec) {
    if (type === 'palm') {
      const sway = Math.sin(timeSec * 1.8 + x * 0.2) * 0.08;
      drawMesh(unitCyl, x, y + 1.5, z, 0, heading, sway * 0.4, 0.58, 3.0, 0.58, [0.48, 0.33, 0.22], { spec: 0.05 });
      drawMesh(unitCyl, x + sway * 1.3, y + 3.8, z, 0, heading, sway * 0.8, 0.42, 2.6, 0.42, [0.54, 0.38, 0.25], { spec: 0.05 });
      const topX = x + sway * 2.3;
      const topY = y + 5.1;
      for (let i = 0; i < 6; i += 1) {
        const ang = (i / 6) * Math.PI * 2 + timeSec * 0.18;
        drawMesh(
          unitSphere,
          topX + Math.cos(ang) * 1.4,
          topY,
          z + Math.sin(ang) * 1.4,
          0,
          -ang,
          0.32,
          2.6,
          0.36,
          0.9,
          [0.14, 0.44, 0.27],
          { spec: 0.08 }
        );
      }
    } else if (type === 'umbrella') {
      drawMesh(unitCyl, x, y + 1.5, z, 0, heading, 0, 0.18, 3.0, 0.18, [0.48, 0.33, 0.22]);
      drawMesh(unitCone, x, y + 3.0, z, 0, heading, 0, 3.6, 1.0, 3.6, [0.78, 0.24, 0.17], { spec: 0.12 });
    } else if (type === 'tiki') {
      drawMesh(unitCyl, x, y + 1.6, z, 0, heading, 0, 0.95, 3.2, 0.95, [0.36, 0.23, 0.16]);
      drawMesh(unitSphere, x, y + 3.45, z, 0, heading, 0, 0.65, 0.75, 0.65, [1.0, 0.85, 0.45], { unlit: 1 });
    } else if (type === 'rock') {
      drawMesh(unitSphere, x, y + 0.55, z, 0, heading, 0, 1.55, 1.15, 1.45, [0.38, 0.35, 0.33], { spec: 0.08 });
    } else if (type === 'barrel') {
      drawMesh(unitCyl, x, y + 0.68, z, 0, heading, 0, 1.15, 1.36, 1.15, [0.56, 0.36, 0.12], { outline: 0.03 });
    } else if (type === 'crab') {
      drawMesh(unitSphere, x, y + 0.34, z, 0, heading, 0, 1.35, 0.58, 0.98, [0.80, 0.24, 0.17], { spec: 0.35, outline: 0.028 });
      drawMesh(unitSphere, x - 0.74, y + 0.48, z, 0, heading, 0.3, 0.42, 0.34, 0.42, [0.62, 0.16, 0.12]);
      drawMesh(unitSphere, x + 0.74, y + 0.48, z, 0, heading, -0.3, 0.42, 0.34, 0.42, [0.62, 0.16, 0.12]);
    } else if (type === 'sign') {
      drawMesh(unitCyl, x, y + 1.5, z, 0, heading, 0, 0.20, 3.0, 0.20, [0.36, 0.23, 0.16]);
      drawMesh(unitBox, x, y + 2.8, z, 0, heading, 0, 1.85, 0.95, 0.18, [0.95, 0.8, 0.56]);
    } else if (type === 'crate') {
      const bob = Math.sin(timeSec * 4 + z * 0.2) * 0.28;
      const spin = timeSec * 1.6;
      drawMesh(unitBox, x, y + 0.95 + bob, z, 0, spin, 0.12, 1.18, 1.18, 1.18, [1.0, 0.88, 0.42], { spec: 0.45, outline: 0.032 });
      drawMesh(unitBox, x, y + 0.95 + bob, z, 0, spin, 0.12, 1.24, 0.24, 1.24, [0.78, 0.24, 0.17], { spec: 0.25 });
    } else if (type === 'coconut') {
      drawMesh(unitSphere, x, y + 0.48, z, timeSec * 6, timeSec * 8, 0, 0.88, 0.88, 0.88, [0.36, 0.23, 0.16], { outline: 0.028 });
    } else if (type === 'barrier') {
      for (let k = -1; k <= 1; k += 1) {
        const bx = x + Math.cos(heading) * (k * 0.92);
        const bz = z + Math.sin(heading) * (k * 0.92);
        const col = k === 0 ? [0.78, 0.24, 0.17] : [0.14, 0.14, 0.15];
        drawMesh(unitCyl, bx, y + 0.42, bz, 0, heading, 0, 0.88, 0.84, 0.88, col, { spec: 0.2, outline: 0.025 });
      }
    } else if (type === 'flag') {
      const wave = Math.sin(timeSec * 6.5 + z * 0.4) * 0.22;
      drawMesh(unitCyl, x, y + 2.3, z, 0, heading, 0, 0.18, 4.6, 0.18, [0.92, 0.90, 0.86], { spec: 0.3 });
      drawMesh(unitBox, x + 0.85, y + 4.1 + wave, z, 0, heading, wave * 0.35, 1.65, 0.85, 0.08, [0.78, 0.24, 0.17], { unlit: 1 });
    } else if (type === 'arch') {
      const span = 12.2;
      drawMesh(unitCyl, x - span, y + 3.8, z, 0, heading, 0, 0.85, 7.6, 0.85, [0.16, 0.15, 0.14]);
      drawMesh(unitCyl, x + span, y + 3.8, z, 0, heading, 0, 0.85, 7.6, 0.85, [0.16, 0.15, 0.14]);
      const cols = 10;
      const cellW = (span * 2) / cols;
      for (let i = 0; i < cols; i += 1) {
        const cx = x - span + (i + 0.5) * cellW;
        const c1 = i % 2 === 0 ? [0.1, 0.09, 0.08] : [0.98, 0.97, 0.95];
        const c2 = i % 2 === 1 ? [0.1, 0.09, 0.08] : [0.98, 0.97, 0.95];
        drawMesh(unitBox, cx, y + 7.2, z, 0, heading, 0, cellW, 0.75, 0.65, c1, { unlit: 1 });
        drawMesh(unitBox, cx, y + 6.45, z, 0, heading, 0, cellW, 0.75, 0.65, c2, { unlit: 1 });
      }
    }
  }

  function render(state, timeSec, screenShake = 0) {
    const w = canvas.width;
    const h = canvas.height;
    gl.viewport(0, 0, w, h);

    const track = state.track;
    const pal = track.palette;
    const skyCol = hexToRgb(pal.skyBottom);
    const roadL = hexToRgb(pal.roadLight);
    const roadD = hexToRgb(pal.roadDark);
    const sandL = hexToRgb(pal.shoulderLight);
    const sandD = hexToRgb(pal.shoulderDark);
    const rumL = hexToRgb(pal.rumbleLight);
    const rumD = hexToRgb(pal.rumbleDark);
    const stripeCol = hexToRgb(pal.stripe);
    const oceanCol = hexToRgb(pal.ocean);
    const boostCol = [1.0, 0.88, 0.42];

    gl.clearColor(skyCol[0], skyCol[1], skyCol[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const player = state.racers.find((r) => r.isPlayer) || state.racers[0];
    const baseIdx = findSegmentIndex(track, player.z);
    const baseSeg = track.segments[baseIdx];
    const baseFrac = (player.z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
    const playerBaseY =
      baseSeg.p1.world.y + (baseSeg.p2.world.y - baseSeg.p1.world.y) * baseFrac;

    const DRAW_AHEAD = 135;
    const SEG_STEP = 2.6;
    const ROAD_HALF = 10.5;
    const RUMBLE_W = 1.4;
    const SAND_W = 36.0;
    const Y_SCALE = 0.011;

    const frames = [];
    let fx = 0;
    let fz = 0;
    let heading = 0;

    for (let n = 0; n <= DRAW_AHEAD; n += 1) {
      const idx = (baseIdx + n) % track.segments.length;
      const seg = track.segments[idx];
      const fy = (seg.p1.world.y - playerBaseY) * Y_SCALE;
      frames.push({ idx, seg, x: fx, y: fy, z: fz, heading });
      fx += Math.sin(heading) * SEG_STEP;
      fz -= Math.cos(heading) * SEG_STEP;
      heading += seg.curve * 0.0115;
    }

    const fovDeg = player.turboTimer > 0 ? 70 : 58;
    mat4Perspective(projMat, (fovDeg * Math.PI) / 180, w / Math.max(1, h), 0.5, 420);

    const pxWorld = player.x * ROAD_HALF;
    const shakeX = screenShake > 0 ? (Math.random() - 0.5) * screenShake * 0.09 : 0;
    const shakeY = screenShake > 0 ? (Math.random() - 0.5) * screenShake * 0.07 : 0;
    const camX = pxWorld * 0.88 - player.steer * 0.65 + shakeX;
    const camY = 4.4 + shakeY;
    const camZ = 9.0;
    const lookX = pxWorld * 0.62 + Math.sin(frames[Math.min(10, frames.length - 1)].heading) * 6;
    const lookY = 1.35 + frames[Math.min(8, frames.length - 1)].y * 0.45;
    const lookZ = -26;
    mat4LookAt(viewMat, [camX, camY, camZ], [lookX, lookY, lookZ], [0, 1, 0]);

    gl.useProgram(prog);
    gl.uniformMatrix4fv(locs.uProj, false, projMat);
    gl.uniformMatrix4fv(locs.uView, false, viewMat);
    gl.uniform3fv(locs.uFogColor, skyCol);
    gl.uniform1f(locs.uFogNear, 120);
    gl.uniform1f(locs.uFogFar, 340);
    gl.uniform3fv(locs.uLightDir, [0.45, 0.85, 0.35]);

    roadVerts.length = 0;
    const pt = (f, lateral, yOff = 0) => [
      f.x + Math.cos(f.heading) * lateral,
      f.y + yOff,
      f.z + Math.sin(f.heading) * lateral,
    ];
    const UP = [0, 1, 0];

    for (let i = 0; i < frames.length - 1; i += 1) {
      const a = frames[i];
      const b = frames[i + 1];
      const alt = a.seg.colorIndex === 1;

      pushQuad(roadVerts, pt(a, -180, -0.35), pt(a, -SAND_W, -0.35), pt(b, -SAND_W, -0.35), pt(b, -180, -0.35), UP, oceanCol);
      pushQuad(roadVerts, pt(a, SAND_W, -0.35), pt(a, 180, -0.35), pt(b, 180, -0.35), pt(b, SAND_W, -0.35), UP, oceanCol);

      const sCol = alt ? sandD : sandL;
      pushQuad(roadVerts, pt(a, -SAND_W, -0.04), pt(a, -ROAD_HALF - RUMBLE_W, -0.04), pt(b, -ROAD_HALF - RUMBLE_W, -0.04), pt(b, -SAND_W, -0.04), UP, sCol);
      pushQuad(roadVerts, pt(a, ROAD_HALF + RUMBLE_W, -0.04), pt(a, SAND_W, -0.04), pt(b, SAND_W, -0.04), pt(b, ROAD_HALF + RUMBLE_W, -0.04), UP, sCol);

      const rCol = alt ? rumD : rumL;
      pushQuad(roadVerts, pt(a, -ROAD_HALF - RUMBLE_W, 0.01), pt(a, -ROAD_HALF, 0.01), pt(b, -ROAD_HALF, 0.01), pt(b, -ROAD_HALF - RUMBLE_W, 0.01), UP, rCol);
      pushQuad(roadVerts, pt(a, ROAD_HALF, 0.01), pt(a, ROAD_HALF + RUMBLE_W, 0.01), pt(b, ROAD_HALF + RUMBLE_W, 0.01), pt(b, ROAD_HALF, 0.01), UP, rCol);

      const rdCol = a.idx <= 1 ? [0.16, 0.15, 0.14] : alt ? roadD : roadL;
      pushQuad(roadVerts, pt(a, -ROAD_HALF, 0), pt(a, ROAD_HALF, 0), pt(b, ROAD_HALF, 0), pt(b, -ROAD_HALF, 0), UP, rdCol);

      if (alt && a.idx > 1) {
        pushQuad(roadVerts, pt(a, -0.32, 0.03), pt(a, 0.32, 0.03), pt(b, 0.32, 0.03), pt(b, -0.32, 0.03), UP, stripeCol);
      }

      if (a.seg.boostPadLane !== null) {
        const bx = a.seg.boostPadLane * ROAD_HALF;
        pushQuad(roadVerts, pt(a, bx - 2.0, 0.05), pt(a, bx + 2.0, 0.05), pt(b, bx + 2.0, 0.05), pt(b, bx - 2.0, 0.05), UP, boostCol);
      }
    }

    boundMesh = null;
    gl.bindBuffer(gl.ARRAY_BUFFER, roadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(roadVerts), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(locs.aPos);
    gl.vertexAttribPointer(locs.aPos, 3, gl.FLOAT, false, STRIDE, 0);
    gl.enableVertexAttribArray(locs.aNormal);
    gl.vertexAttribPointer(locs.aNormal, 3, gl.FLOAT, false, STRIDE, 3 * 4);
    gl.enableVertexAttribArray(locs.aColor);
    gl.vertexAttribPointer(locs.aColor, 3, gl.FLOAT, false, STRIDE, 6 * 4);

    gl.uniformMatrix4fv(locs.uModel, false, mat4Identity());
    gl.uniform1f(locs.uTintMix, 0.0);
    gl.uniform1f(locs.uAlpha, 1.0);
    gl.uniform1f(locs.uUnlit, 0.0);
    gl.uniform1f(locs.uSpec, 0.0);
    gl.uniform1f(locs.uOutline, 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, roadVerts.length / 9);

    const frameByIdx = new Map();
    for (const f of frames) {
      if (!frameByIdx.has(f.idx)) frameByIdx.set(f.idx, f);
    }

    // Distant mountain ridges along the coast
    for (let i = 28; i < frames.length - 1; i += 14) {
      const f = frames[i];
      const ridgeH = 14 + ((f.idx * 7) % 16);
      const ridgeW = 28 + ((f.idx * 5) % 14);
      const lPos = pt(f, -ROAD_HALF - 44, -1.2);
      const rPos = pt(f, ROAD_HALF + 44, -1.2);
      drawMesh(unitCone, lPos[0], lPos[1] + ridgeH * 0.45, lPos[2], 0, f.heading, 0, ridgeW, ridgeH, ridgeW * 0.85, [0.28, 0.38, 0.44], { spec: 0.04 });
      drawMesh(unitCone, rPos[0], rPos[1] + ridgeH * 0.45, rPos[2], 0, f.heading, 0, ridgeW * 1.1, ridgeH * 1.15, ridgeW * 0.9, [0.26, 0.36, 0.43], { spec: 0.04 });
    }

    // Tire barriers and racing flags along curves and start zone
    for (let i = 4; i < frames.length - 1; i += 10) {
      const f = frames[i];
      if (Math.abs(f.seg.curve) > 0.45 || f.idx < 12) {
        const lp = pt(f, -ROAD_HALF - 2.1, 0);
        const rp = pt(f, ROAD_HALF + 2.1, 0);
        drawProp3D('barrier', lp[0], lp[1], lp[2], f.heading, timeSec);
        drawProp3D('barrier', rp[0], rp[1], rp[2], f.heading, timeSec);
      }
      if (i % 30 === 4) {
        const fp = pt(f, ROAD_HALF + 4.4, 0);
        drawProp3D('flag', fp[0], fp[1], fp[2], f.heading, timeSec);
      }
    }

    for (const f of frames) {
      for (const sp of f.seg.sprites) {
        const pos = pt(f, sp.offset * ROAD_HALF, 0);
        drawProp3D(sp.type, pos[0], pos[1], pos[2], f.heading, timeSec);
      }
    }

    for (const item of track.items) {
      if (item.cooldown > 0) continue;
      const f = frameByIdx.get(findSegmentIndex(track, item.z));
      if (!f) continue;
      const pos = pt(f, item.x * ROAD_HALF, 0);
      drawProp3D('crate', pos[0], pos[1], pos[2], f.heading, timeSec);
    }

    for (const h of track.hazards) {
      const f = frameByIdx.get(findSegmentIndex(track, h.z));
      if (!f) continue;
      const pos = pt(f, h.x * ROAD_HALF, 0);
      drawProp3D(h.type, pos[0], pos[1], pos[2], f.heading, timeSec);
    }

    for (const p of state.projectiles) {
      const f = frameByIdx.get(findSegmentIndex(track, p.z));
      if (!f) continue;
      const pos = pt(f, p.x * ROAD_HALF, 0);
      drawProp3D('coconut', pos[0], pos[1], pos[2], f.heading, timeSec);
    }

    for (const r of state.racers) {
      if (r.isPlayer) continue;
      const f = frameByIdx.get(findSegmentIndex(track, r.z));
      if (!f) continue;
      const pos = pt(f, r.x * ROAD_HALF, 0);
      drawSolidCar3D(pos[0], pos[1], pos[2], f.heading, r.steer, r.color, r.stripe, {
        turbo: r.turboTimer > 0,
        shield: r.shieldTimer > 0,
        bounce: Math.sin(timeSec * 16 + pos[2]) * 0.04,
      });
    }

    drawSolidCar3D(pxWorld, 0, 0, player.steer * 0.14, player.steer, player.color, player.stripe, {
      turbo: player.turboTimer > 0,
      shield: player.shieldTimer > 0,
      bounce: player.speed > 500 ? Math.sin(timeSec * 20) * 0.045 : 0,
    });
  }

  return { render };
}

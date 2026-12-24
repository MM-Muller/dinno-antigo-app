// Embaixo da grama: o corte de terra em camadas (como um aquário de formigas), pedrinhas e fósseis.
import * as THREE from "three";
import { rng, merged } from "./util";
import { EDGE_Z } from "./surface";

export type Rect = [number, number, number, number]; // x0, y0, x1, y1 (o vão dos poços e do túnel)
export type Lamp = [number, number, number];          // x, y, força

const MAX_HOLES = 4, MAX_LAMPS = 16, MAX_TEXT = 10;

const SOIL_VS = `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const SOIL_FS = `
  uniform vec4 uHoles[${MAX_HOLES}];
  uniform int uHoleCount;
  uniform vec3 uLamps[${MAX_LAMPS}];
  uniform int uLampCount;
  uniform float uGoldY, uGold;
  uniform sampler2D uText;
  uniform vec2 uTexel;
  uniform int uTextCount;
  uniform vec4 uTextRect[${MAX_TEXT}];
  uniform vec4 uTextUV[${MAX_TEXT}];
  uniform vec4 uTextCh[${MAX_TEXT}];
  uniform vec4 uTextGoldUV[${MAX_TEXT}];
  uniform vec4 uTextGold[${MAX_TEXT}];
  uniform vec4 uReveal[${MAX_TEXT}];
  varying vec3 vW;
  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
  float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
  vec3 hex(float r, float g, float b){ return vec3(r, g, b) / 255.0; }
  float band(float d, float at){ return smoothstep(at - 0.14, at + 0.14, d); }
  vec3 strata(float d){
    vec3 c = hex(64.0, 88.0, 40.0);                       // raízes da grama
    c = mix(c, hex(92.0, 60.0, 35.0), band(d, 0.16));      // terra preta
    c = mix(c, hex(112.0, 72.0, 41.0), band(d, 0.95));     // terra marrom
    c = mix(c, hex(141.0, 81.0, 47.0), band(d, 2.6));      // argila avermelhada
    c = mix(c, hex(178.0, 124.0, 64.0), band(d, 4.3));     // areia ocre
    c = mix(c, hex(124.0, 86.0, 53.0), band(d, 5.5));
    c = mix(c, hex(112.0, 95.0, 80.0), band(d, 7.4));      // cascalho
    c = mix(c, hex(134.0, 78.0, 50.0), band(d, 9.6));
    c = mix(c, hex(150.0, 104.0, 62.0), band(d, 11.8));
    c = mix(c, hex(93.0, 63.0, 43.0), band(d, 13.3));
    c = mix(c, hex(88.0, 76.0, 72.0), band(d, 15.8));      // rocha
    c = mix(c, hex(110.0, 72.0, 52.0), band(d, 18.6));
    c = mix(c, hex(70.0, 54.0, 48.0), band(d, 21.5));      // fundo
    c = mix(c, hex(58.0, 44.0, 40.0), band(d, 26.0));
    c = mix(c, hex(104.0, 64.0, 44.0), band(d, 29.0));     // argila funda
    c = mix(c, hex(84.0, 78.0, 76.0), band(d, 32.5));      // rocha cinza
    c = mix(c, hex(96.0, 62.0, 42.0), band(d, 36.0));
    c = mix(c, hex(66.0, 54.0, 52.0), band(d, 40.0));
    c = mix(c, hex(52.0, 40.0, 38.0), band(d, 45.0));
    return c;
  }
  float sdBox(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  void main(){
    vec2 p = vW.xy;
    float wob = (fbm(vec2(p.x * 0.16, p.y * 0.09)) - 0.5) * 1.5 + sin(p.x * 0.31) * 0.22;
    float d = -p.y + wob * smoothstep(0.0, 0.6, -p.y);
    vec3 col = strata(d);
    // manchas, listras finas das camadas e pontinhos de areia
    col *= 0.88 + 0.24 * fbm(p * 0.9);
    col *= 0.94 + 0.12 * noise(vec2(p.x * 0.45, p.y * 7.5));
    vec2 cell = floor(p / 0.075); vec2 f = fract(p / 0.075) - 0.5; float h = hash(cell);
    if (h > 0.9) { float r = 0.1 + 0.16 * hash(cell + 7.1); col = mix(col, col * (h > 0.955 ? 1.3 : 0.7), smoothstep(r, r - 0.07, length(f))); }
    // raízes perto da grama
    float root = smoothstep(0.03, 0.0, abs(sin(p.x * 5.0 + fbm(p * 2.5) * 6.0 + p.y * 2.0)) * 0.35) * smoothstep(1.3, 0.2, d) * step(0.1, d);
    col = mix(col, hex(58.0, 38.0, 22.0), root * 0.55);
    // poços e túnel: o vão é mais escuro e fundo, com a borda clara do corte
    float hole = 1e5;
    for (int i = 0; i < ${MAX_HOLES}; i++) {
      if (i >= uHoleCount) break;
      vec4 r = uHoles[i];
      vec2 c = vec2(r.x + r.z, r.y + r.w) * 0.5, b = vec2(r.z - r.x, r.w - r.y) * 0.5;
      hole = min(hole, sdBox(p - c, b, 0.28));
    }
    if (hole < 0.0) {
      float ao = smoothstep(0.0, 0.55, -hole);
      vec3 back = strata(d + 0.6) * 0.42;
      back *= 0.85 + 0.3 * fbm(p * 1.7);
      col = back * mix(0.45, 1.0, ao);
    } else {
      col *= 1.0 + 0.3 * smoothstep(0.07, 0.0, hole);           // borda do corte
      col *= mix(0.78, 1.0, smoothstep(0.0, 0.5, hole));         // sombra perto do vão
    }
    // letras feitas da própria terra: sobem do chão com chanfro, luz de cima à esquerda e sombra
    float goldTxt = 0.0, litG = 0.0;
    for (int i = 0; i < ${MAX_TEXT}; i++) {
      if (i >= uTextCount) break;
      vec4 R = uTextRect[i];
      if (hole < 0.0 || p.x < R.x || p.x > R.z || p.y < R.y || p.y > R.w) continue;
      vec2 q = (p - R.xy) / (R.zw - R.xy);
      vec4 U = uTextUV[i]; vec3 ch = uTextCh[i].rgb;
      vec2 uv = mix(U.xy, U.zw, q);
      float h = dot(texture2D(uText, uv).rgb, ch);
      vec2 e = uTexel * 1.6;
      float hx = dot(texture2D(uText, uv + vec2(e.x, 0.0), 1.0).rgb - texture2D(uText, uv - vec2(e.x, 0.0), 1.0).rgb, ch);
      float hy = dot(texture2D(uText, uv + vec2(0.0, e.y), 1.0).rgb - texture2D(uText, uv - vec2(0.0, e.y), 1.0).rgb, ch);
      float hs = dot(texture2D(uText, uv + vec2(-1.0, 1.0) * uTexel * 3.2, 1.3).rgb, ch);
      // o lampião revela: um círculo de luz cresce a partir da gaiola quando o Dino chega
      vec4 Rv = uReveal[i];
      float dr = length(p - Rv.xy);
      float rv = max(Rv.w, smoothstep(Rv.z, Rv.z - 1.4, dr));
      float face = smoothstep(0.22, 0.7, h);
      float lit = clamp(dot(vec2(-hx, -hy), vec2(-0.6, 0.8)) * 2.4, -1.0, 1.0);
      // a face da letra é a mesma terra, mais clara; em terra escura clareia mais, para continuar legível
      float lum = dot(col, vec3(0.3, 0.59, 0.11));
      vec3 faceCol = col * clamp(0.56 / max(lum, 0.05), 1.45, 2.8) + vec3(0.06, 0.045, 0.03);
      col = mix(col, faceCol, face * rv);
      col *= 1.0 + lit * 0.8 * rv;
      col *= 1.0 - 0.42 * clamp(hs - h, 0.0, 1.0) * rv;
      vec4 G = uTextGoldUV[i];
      if (G.z > G.x) {
        float g = dot(texture2D(uText, mix(G.xy, G.zw, q)).rgb, uTextGold[i].rgb);
        if (g * rv > goldTxt) { goldTxt = g * rv; litG = lit; }
      }
    }
    // a onda de luz do lampião passa pela parede toda (não só onde há letras)
    for (int i = 0; i < ${MAX_TEXT}; i++) {
      if (i >= uTextCount) break;
      vec4 Rv = uReveal[i];
      if (Rv.w > 0.999 || Rv.z < 0.01) continue;
      vec4 R = uTextRect[i];
      vec2 c = (R.xy + R.zw) * 0.5, b = (R.zw - R.xy) * 0.5;
      float near = smoothstep(2.5, 0.0, sdBox(p - c, b, 0.0));
      float dr = length(p - Rv.xy);
      float front = smoothstep(1.3, 0.0, abs(dr - Rv.z + 0.45)) * near * (hole < 0.0 ? 0.4 : 1.0);
      col += vec3(1.0, 0.6, 0.22) * front * 0.2;
    }
    // luz quente dos lampiões
    float glow = 0.0;
    for (int i = 0; i < ${MAX_LAMPS}; i++) {
      if (i >= uLampCount) break;
      vec3 L = uLamps[i];
      vec2 v = p - L.xy; float dd = dot(v, v);
      glow += L.z * (0.42 * exp(-dd / 0.7) + 0.1 * exp(-dd / 3.5));
    }
    glow = min(glow, 1.1);
    col = col * (0.92 + glow * 0.85) + hex(255.0, 150.0, 60.0) * glow * 0.035;
    // veio de ouro perto da parada do preço: fios dourados e pepitas que brilham com a luz
    if (uGold > 0.5 && hole > 0.06) {
      float nearG = smoothstep(4.2, 1.2, abs(p.y - uGoldY));
      float v = abs(fbm(vec2(p.x * 0.2, p.y * 0.55) + 3.7) - 0.5) + (1.0 - fbm(p * 0.7 + 9.1)) * 0.018;
      float vein = smoothstep(0.022, 0.005, v) * nearG;
      vec2 c2 = floor(p / 0.12); vec2 f2 = fract(p / 0.12) - 0.5; float h2 = hash(c2 + 3.3);
      float nug = step(0.955, h2) * smoothstep(0.24, 0.14, length(f2)) * nearG;
      float gv = max(vein * 0.9, nug);
      vec3 gold = hex(245.0, 196.0, 81.0) * (0.7 + glow * 0.9) + vec3(0.25, 0.18, 0.05) * pow(max(h2 - 0.97, 0.0) * 33.0, 2.0);
      col = mix(col, gold, gv);
    }
    // letras de ouro (o preço): brilham com a luz dos lampiões
    if (goldTxt > 0.0) {
      vec3 gold = hex(250.0, 200.0, 86.0) * (0.95 + glow * 0.7) * (1.0 + litG * 0.7);
      col = mix(col, gold, goldTxt);
    }
    // mais fundo, mais escuro; perto da grama, mais claro (luz do dia)
    col *= mix(0.95, 0.6, smoothstep(0.8, 18.0, d));
    col *= 1.0 + 0.18 * smoothstep(1.6, 0.0, d);
    gl_FragColor = vec4(col, 1.0);
  }`;

export function createUnderground(quality = 1) {
  const group = new THREE.Group();
  const holes = Array.from({ length: MAX_HOLES }, () => new THREE.Vector4());
  const lamps = Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3());
  const v4s = () => Array.from({ length: MAX_TEXT }, () => new THREE.Vector4());
  const tRect = v4s(), tUV = v4s(), tCh = v4s(), tGUV = v4s(), tGold = v4s(), tRev = v4s();
  const blankTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  blankTex.needsUpdate = true;
  const soilMat = new THREE.ShaderMaterial({
    vertexShader: SOIL_VS, fragmentShader: SOIL_FS,
    uniforms: {
      uHoles: { value: holes }, uHoleCount: { value: 0 }, uLamps: { value: lamps }, uLampCount: { value: 0 }, uGoldY: { value: 0 }, uGold: { value: 0 },
      uText: { value: blankTex }, uTexel: { value: new THREE.Vector2(1 / 2048, 1 / 2048) }, uTextCount: { value: 0 },
      uTextRect: { value: tRect }, uTextUV: { value: tUV }, uTextCh: { value: tCh }, uTextGoldUV: { value: tGUV }, uTextGold: { value: tGold }, uReveal: { value: tRev },
    },
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), soilMat);
  face.position.z = EDGE_Z;
  group.add(face);

  // pedrinhas (instanciadas) e fósseis
  const rockG = rockGeometry();
  const rockM = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.92, metalness: 0 });
  let rocks: THREE.InstancedMesh | null = null;
  const boneM = new THREE.MeshStandardMaterial({ color: "#ead9b8", roughness: 0.8 });
  const fernM = new THREE.MeshStandardMaterial({ color: "#76624f", roughness: 1 });
  const fossils = new THREE.Group();
  group.add(fossils);
  const fossilGeos = {
    ammonite: ammonite(0.42), skull: dinoSkull(0.95), fish: fishSkeleton(0.95),
    femur: femur(0.62), trilobite: trilobite(0.36), fern: fern(0.7),
  };

  function setLayout(o: { width: number; top: number; bottom: number; holes: Rect[]; lamps: Lamp[]; goldY?: number | null; avoid?: Rect[]; fossils: { kind: keyof typeof fossilGeos; x: number; y: number; rot: number }[] }) {
    face.scale.set(o.width, o.top - o.bottom, 1);
    face.position.set(0, (o.top + o.bottom) / 2, EDGE_Z);
    o.holes.slice(0, MAX_HOLES).forEach((r, i) => holes[i].set(r[0], r[1], r[2], r[3]));
    soilMat.uniforms.uHoleCount.value = Math.min(MAX_HOLES, o.holes.length);
    o.lamps.slice(0, MAX_LAMPS).forEach((l, i) => lamps[i].set(l[0], l[1], l[2]));
    soilMat.uniforms.uLampCount.value = Math.min(MAX_LAMPS, o.lamps.length);
    soilMat.uniforms.uGold.value = o.goldY == null ? 0 : 1;
    soilMat.uniforms.uGoldY.value = o.goldY ?? 0;

    // pedrinhas fora dos vãos
    if (rocks) { group.remove(rocks); rocks.dispose(); }
    const R = rng(11);
    const depth = o.top - o.bottom;
    const n = Math.round((120 + depth * 16) * Math.max(0.4, quality));
    rocks = new THREE.InstancedMesh(rockG, rockM, n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), e = new THREE.Euler();
    const tints = ["#9a9083", "#b3a690", "#7a7068", "#c2a57e", "#a36f4d", "#ddd2bf", "#8a5a3e"].map((h) => new THREE.Color(h));
    const half = Math.min(o.width / 2 - 0.5, 14);
    let placed = 0, tries = 0;
    while (placed < n && tries < n * 6) {
      tries++;
      const r = 0.035 + Math.pow(R(), 3.2) * 0.3;
      const x = (R() * 2 - 1) * half, y = o.top - 0.35 - R() * (depth - 0.6);
      if (o.holes.some((h) => x > h[0] - r - 0.2 && x < h[2] + r + 0.2 && y > h[1] - r - 0.2 && y < h[3] + r + 0.2)) continue;
      if (o.avoid?.some((h) => x > h[0] - r && x < h[2] + r && y > h[1] - r && y < h[3] + r)) continue;   // nada na frente das letras
      pv.set(x, y, EDGE_Z + r * 0.2);
      q.setFromEuler(e.set(R() * 6.3, R() * 6.3, R() * 6.3));
      sv.set(r * (0.9 + R() * 0.5), r * (0.55 + R() * 0.35), r * 0.7);
      m4.compose(pv, q, sv);
      rocks.setMatrixAt(placed, m4);
      rocks.setColorAt(placed, tints[Math.floor(R() * tints.length)].clone().multiplyScalar(0.8 + R() * 0.35));
      placed++;
    }
    rocks.count = placed;
    group.add(rocks);

    fossils.clear();
    for (const f of o.fossils) {
      const m = new THREE.Mesh(fossilGeos[f.kind], f.kind === "fern" ? fernM : boneM);
      m.position.set(f.x, f.y, EDGE_Z + 0.005);
      m.rotation.z = f.rot;
      fossils.add(m);
    }
  }

  function setLamps(l: Lamp[]) {
    const n = Math.min(MAX_LAMPS, l.length);
    for (let i = 0; i < n; i++) lamps[i].set(l[i][0], l[i][1], l[i][2]);
    soilMat.uniforms.uLampCount.value = n;
  }

  const chMask = (slot: number, v: THREE.Vector4) => v.set(slot % 3 === 0 ? 1 : 0, slot % 3 === 1 ? 1 : 0, slot % 3 === 2 ? 1 : 0, 0);
  /** Letras na terra: a imagem de relevo e, para cada painel, onde ele fica no mundo. */
  function setText(tex: THREE.Texture | null, items: { rect: Rect; uv: number[]; ch: number; gold: number; goldUv: number[] }[]) {
    const u = soilMat.uniforms;
    u.uText.value = tex ?? blankTex;
    u.uTextCount.value = tex ? Math.min(MAX_TEXT, items.length) : 0;
    items.slice(0, MAX_TEXT).forEach((it, i) => {
      tRect[i].set(it.rect[0], it.rect[1], it.rect[2], it.rect[3]);
      tUV[i].set(it.uv[0], it.uv[1], it.uv[2], it.uv[3]);
      chMask(it.ch, tCh[i]);
      if (it.gold >= 0) { tGUV[i].set(it.goldUv[0], it.goldUv[1], it.goldUv[2], it.goldUv[3]); chMask(it.gold, tGold[i]); }
      else { tGUV[i].set(0, 0, 0, 0); tGold[i].set(0, 0, 0, 0); }
    });
  }
  function setTextRect(i: number, r: Rect) {
    if (i < MAX_TEXT) tRect[i].set(r[0], r[1], r[2], r[3]);
  }
  /** Luz do lampião revelando as letras: centro (x, y), raio e o quanto já aparece sem a luz. */
  function setReveal(i: number, x: number, y: number, radius: number, base: number) {
    if (i < MAX_TEXT) tRev[i].set(x, y, radius, base);
  }

  return {
    group, setLayout, setLamps, setText, setTextRect, setReveal,
    dispose() {
      face.geometry.dispose(); soilMat.dispose(); blankTex.dispose(); rockG.dispose(); rockM.dispose(); boneM.dispose(); fernM.dispose();
      Object.values(fossilGeos).forEach((g) => g.dispose());
      rocks?.dispose();
    },
  };
}

// ---------------------------------------------------------------- peças
function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  const key = (x: number, y: number, z: number) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
  const jit = new Map<string, number>();
  const R = rng(3);
  for (let i = 0; i < p.count; i++) {
    const k = key(p.getX(i), p.getY(i), p.getZ(i));
    if (!jit.has(k)) jit.set(k, 0.78 + R() * 0.4);
    const s = jit.get(k)!;
    p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s);
  }
  g.computeVertexNormals();
  return g;
}

const EXTRUDE = (depth: number, bevel = 0.012): THREE.ExtrudeGeometryOptions => ({ depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.9, bevelSegments: 2, curveSegments: 10 });

function poly(pts: [number, number][], s = 1, holes: [number, number][][] = []) {
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x * s, y * s)));
  for (const h of holes) sh.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x * s, y * s))));
  return sh;
}
function ellipsePts(cx: number, cy: number, rx: number, ry: number, n = 16): [number, number][] {
  return Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
}
function center(g: THREE.BufferGeometry) {
  g.computeBoundingBox();
  const b = g.boundingBox!;
  g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, 0);
  return g;
}

/** Amonite: a concha em espiral, com as costelinhas. */
function ammonite(R: number) {
  const b = Math.log(2.2) / (2 * Math.PI);
  const a = R / Math.exp(b * 6 * Math.PI);
  const r = (t: number) => a * Math.exp(b * t);
  const outer: [number, number][] = [], inner: [number, number][] = [];
  for (let t = 2 * Math.PI; t <= 6 * Math.PI + 1e-6; t += 0.12) outer.push([Math.cos(t) * r(t), Math.sin(t) * r(t)]);
  for (let t = 6 * Math.PI; t >= 2 * Math.PI - 1e-6; t -= 0.12) inner.push([Math.cos(t) * r(t - 2 * Math.PI) * 1.04, Math.sin(t) * r(t - 2 * Math.PI) * 1.04]);
  const parts: THREE.BufferGeometry[] = [new THREE.ExtrudeGeometry(poly([...outer, ...inner]), EXTRUDE(0.05, 0.02))];
  parts.push(new THREE.CylinderGeometry(r(2 * Math.PI) * 0.95, r(2 * Math.PI) * 0.95, 0.05, 16).rotateX(Math.PI / 2).translate(0, 0, 0.025));
  for (let t = 2.4 * Math.PI; t < 6 * Math.PI; t += 0.32) {
    const r0 = r(t - 2 * Math.PI) * 1.06, r1 = r(t) * 0.97, mid = (r0 + r1) / 2, len = r1 - r0;
    const g = new THREE.BoxGeometry(len, Math.max(0.008, len * 0.14), 0.03);
    g.translate(mid, 0, 0.075).rotateZ(t);
    parts.push(g);
  }
  return merged(parts);
}

/** Crânio de dinossauro (de lado, focinho para a esquerda) com os buracos e os dentes. */
function dinoSkull(s: number) {
  const top: [number, number][] = [[0, 0.17], [0.05, 0.26], [0.25, 0.33], [0.45, 0.4], [0.62, 0.47], [0.75, 0.5], [0.86, 0.48], [0.95, 0.4], [1.0, 0.28], [0.98, 0.15], [0.85, 0.135], [0.65, 0.128], [0.45, 0.12], [0.25, 0.112], [0.08, 0.105], [0.01, 0.125]];
  const holes: [number, number][][] = [
    ellipsePts(0.72, 0.36, 0.058, 0.062),
    [[0.4, 0.29], [0.55, 0.37], [0.61, 0.26], [0.46, 0.215]],
    ellipsePts(0.1, 0.235, 0.038, 0.022, 12),
    [[0.81, 0.33], [0.9, 0.39], [0.93, 0.26], [0.84, 0.21]],
  ];
  const parts: THREE.BufferGeometry[] = [new THREE.ExtrudeGeometry(poly(top, s, holes), EXTRUDE(0.05))];
  const jaw: [number, number][] = [[0.06, 0.06], [0.3, 0.066], [0.6, 0.076], [0.85, 0.1], [0.98, 0.115], [0.97, 0.03], [0.8, -0.02], [0.5, -0.04], [0.25, -0.035], [0.08, -0.01], [0.03, 0.025]];
  parts.push(new THREE.ExtrudeGeometry(poly(jaw, s, [ellipsePts(0.82, 0.05, 0.05, 0.022, 12)]), EXTRUDE(0.045)));
  for (let x = 0.05; x < 0.62; x += 0.058) {
    const yb = 0.122 - x * 0.02;
    parts.push(new THREE.ExtrudeGeometry(poly([[x - 0.016, yb], [x + 0.016, yb], [x + 0.004, yb - 0.05 - (x < 0.3 ? 0.012 : 0)]], s), EXTRUDE(0.03, 0.006)));
  }
  for (let x = 0.09; x < 0.58; x += 0.064) {
    const yb = 0.062 + x * 0.02;
    parts.push(new THREE.ExtrudeGeometry(poly([[x - 0.014, yb], [x + 0.014, yb], [x, yb + 0.04]], s), EXTRUDE(0.03, 0.006)));
  }
  return center(merged(parts));
}

/** Esqueleto de peixe: cabeça, espinha, costelas e o rabo. */
function fishSkeleton(s: number) {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(new THREE.ExtrudeGeometry(poly([[0.0, 0.0], [0.16, 0.12], [0.24, 0.1], [0.26, -0.08], [0.16, -0.1]], s, [ellipsePts(0.15, 0.04, 0.028, 0.028, 12)]), EXTRUDE(0.04)));
  parts.push(new THREE.BoxGeometry(0.66 * s, 0.024 * s, 0.035).translate(0.58 * s, 0.0, 0.02));
  for (let i = 0; i < 11; i++) {
    const x = 0.3 + i * 0.05, h = 0.13 * Math.sin(Math.PI * (0.15 + 0.85 * (1 - i / 11)));
    for (const sg of [1, -1]) {
      const pts: [number, number][] = [];
      for (let k = 0; k <= 6; k++) { const u = k / 6; pts.push([x + 0.03 * u + 0.02 * u * u, sg * (0.012 + h * u)]); }
      for (let k = 6; k >= 0; k--) { const u = k / 6; pts.push([x + 0.012 + 0.03 * u + 0.02 * u * u, sg * (0.012 + h * u)]); }
      parts.push(new THREE.ExtrudeGeometry(poly(pts, s), EXTRUDE(0.022, 0.004)));
    }
  }
  parts.push(new THREE.ExtrudeGeometry(poly([[0.9, 0], [1.02, 0.13], [0.99, 0.02], [1.02, -0.13]], s), EXTRUDE(0.035)));
  for (let i = 0; i < 12; i++) parts.push(new THREE.SphereGeometry(0.019 * s, 8, 6).translate((0.29 + i * 0.05) * s, 0, 0.035));
  return center(merged(parts));
}

function femur(s: number) {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(new THREE.ExtrudeGeometry(poly([[0.08, -0.045], [0.92, -0.04], [0.92, 0.04], [0.08, 0.045]], s), EXTRUDE(0.06)));
  for (const [x, y, r] of [[0.06, 0.06, 0.07], [0.07, -0.05, 0.065], [0.95, 0.05, 0.075], [0.93, -0.06, 0.06]] as const) {
    parts.push(new THREE.ExtrudeGeometry(poly(ellipsePts(x, y, r, r * 0.92, 18), s), EXTRUDE(0.06)));
  }
  return center(merged(parts));
}

function trilobite(s: number) {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(new THREE.ExtrudeGeometry(poly(ellipsePts(0, 0, 0.34, 0.5, 28), s), EXTRUDE(0.035)));
  parts.push(new THREE.ExtrudeGeometry(poly(ellipsePts(0, 0.33, 0.36, 0.2, 24), s), EXTRUDE(0.045)));
  parts.push(new THREE.BoxGeometry(0.12 * s, 0.75 * s, 0.03).translate(0, -0.02 * s, 0.06));
  for (let i = 0; i < 8; i++) {
    const y = 0.15 - i * 0.075, w = 0.62 * Math.sqrt(Math.max(0.05, 1 - Math.pow((y + 0.05) / 0.5, 2)));
    parts.push(new THREE.BoxGeometry(w * s, 0.022 * s, 0.025).translate(0, y * s, 0.05));
  }
  for (const x of [-0.13, 0.13]) parts.push(new THREE.SphereGeometry(0.035 * s, 10, 8).translate(x * s, 0.36 * s, 0.06));
  return center(merged(parts));
}

function fern(s: number) {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(new THREE.BoxGeometry(0.018 * s, 1.0 * s, 0.015).translate(0, 0, 0.008));
  for (let i = 0; i < 13; i++) {
    const y = -0.42 + i * 0.068, len = 0.2 * Math.sin(Math.PI * (0.1 + 0.85 * (i / 13))) + 0.03;
    for (const sg of [1, -1]) {
      const g = new THREE.ExtrudeGeometry(poly(ellipsePts(len / 2, 0, len / 2, 0.022, 12), s), EXTRUDE(0.012, 0.003));
      g.rotateZ(sg > 0 ? 0.55 : Math.PI - 0.55).translate(0, y * s, 0);
      parts.push(g);
    }
  }
  return center(merged(parts));
}

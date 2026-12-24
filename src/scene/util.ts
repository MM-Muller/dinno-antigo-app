import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Números "aleatórios" repetíveis: a cena sai igual em toda visita. */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
export const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);

/** Junta várias peças paradas num desenho só (menos chamadas à placa de vídeo). */
export function merged(parts: THREE.BufferGeometry[]) {
  const clean = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of clean) { for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv" && k !== "color") g.deleteAttribute(k); }
  const m = mergeGeometries(clean, false);
  clean.forEach((g) => g.dispose());
  return m!;
}

/** Caixa já posicionada (para montar madeiras, trilhos…). */
export function boxAt(w: number, h: number, d: number, x: number, y: number, z: number, rz = 0, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rz) g.rotateZ(rz);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

/** Textura redonda que some nas bordas (brilho dos lampiões e do sol). */
export function glowTexture(inner = "rgba(255,220,150,1)", outer = "rgba(255,160,60,0)") {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.25, inner.replace(/[\d.]+\)$/, "0.55)"));
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

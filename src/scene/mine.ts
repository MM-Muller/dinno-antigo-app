// A mina: o poço da esquerda com a torre e a roldana, o túnel com trilho e lampiões,
// o poço da direita e os dois elevadores (gaiolas) em que o Dino desce.
import * as THREE from "three";
import { boxAt, merged, glowTexture, rng } from "./util";
import { EDGE_Z } from "./surface";
import type { Rect, Lamp } from "./underground";

export type MineLayout = {
  xL: number; xR: number;       // centro dos dois poços
  F: number[];                  // altura do chão em cada parada (0 = superfície)
  t: number;                    // índice da parada do túnel
};

const CAGE_H = 1.78;
const WHEEL_R = 0.3;

const wood = new THREE.MeshStandardMaterial({ color: "#9b6b40", roughness: 0.9 });
const woodDark = new THREE.MeshStandardMaterial({ color: "#6f4a2c", roughness: 0.95 });
const iron = new THREE.MeshStandardMaterial({ color: "#5a5049", roughness: 0.55, metalness: 0.45 });
const ironRed = new THREE.MeshStandardMaterial({ color: "#9a3b26", roughness: 0.55, metalness: 0.35 });
const floorMat = new THREE.MeshStandardMaterial({ color: "#5d3f2a", roughness: 1 });
const gold = new THREE.MeshStandardMaterial({ color: "#f5c451", roughness: 0.32, metalness: 0.75, emissive: "#6b4200", emissiveIntensity: 0.35 });
const bulbMat = new THREE.MeshBasicMaterial({ color: "#ffd98a" });
const glowTex = glowTexture();
const glowMat = new THREE.SpriteMaterial({ map: glowTex, color: "#ffb45a", blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5 });

function lantern(scale = 1) {
  const g = new THREE.Group();
  const parts = [
    boxAt(0.012, 0.16, 0.012, -0.055, 0, -0.055), boxAt(0.012, 0.16, 0.012, 0.055, 0, -0.055),
    boxAt(0.012, 0.16, 0.012, -0.055, 0, 0.055), boxAt(0.012, 0.16, 0.012, 0.055, 0, 0.055),
    boxAt(0.14, 0.025, 0.14, 0, 0.09, 0), boxAt(0.12, 0.02, 0.12, 0, -0.085, 0), boxAt(0.01, 0.12, 0.01, 0, 0.16, 0),
  ];
  const frame = new THREE.Mesh(merged(parts), iron);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), bulbMat);
  const glow = new THREE.Sprite(glowMat);
  glow.scale.setScalar(0.6);
  g.add(frame, bulb, glow);
  g.scale.setScalar(scale);
  return g;
}

/** Gaiola do elevador: o piso fica em y = 0 (onde o Dino pisa). */
function makeCage() {
  const g = new THREE.Group();
  const w = 0.62, d = 0.44;
  const floor = new THREE.Mesh(boxAt(1.34, 0.09, 0.98, 0, -0.045, 0), wood);
  const bars: THREE.BufferGeometry[] = [];
  // só as colunas de trás e as laterais: nada passa na frente do Dino
  for (const x of [-w, w]) bars.push(boxAt(0.035, CAGE_H, 0.035, x, CAGE_H / 2, -d));
  for (const x of [-w, w]) bars.push(boxAt(0.03, 0.03, 2 * d, x, CAGE_H, 0), boxAt(0.03, 0.03, 2 * d, x, 0.95, 0), boxAt(0.03, 0.95, 0.03, x, 0.475, d));
  bars.push(boxAt(2 * w, 0.035, 0.035, 0, CAGE_H, -d), boxAt(2 * w, 0.03, 0.03, 0, 0.95, -d));
  bars.push(boxAt(0.03, 0.03, 2 * d, 0, CAGE_H, 0));
  bars.push(boxAt(2 * w, 0.05, 0.05, 0, 0.025, d), boxAt(2 * w, 0.05, 0.05, 0, 0.025, -d));
  const frame = new THREE.Mesh(merged(bars), iron);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.016, 6, 14), iron);
  hook.position.set(0, CAGE_H + 0.07, 0);
  const lamp = lantern(0.9);
  lamp.position.set(-w + 0.06, CAGE_H - 0.2, -d + 0.06);
  g.add(floor, frame, hook, lamp);
  return { group: g, lampOffset: new THREE.Vector3(-w + 0.06, CAGE_H - 0.2, -d + 0.06) };
}

function wheel() {
  const g = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [new THREE.TorusGeometry(WHEEL_R, 0.035, 8, 36)];
  for (let i = 0; i < 6; i++) parts.push(boxAt(0.03, WHEEL_R * 2, 0.025, 0, 0, 0, (i * Math.PI) / 6));
  parts.push(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 12).rotateX(Math.PI / 2));
  g.add(new THREE.Mesh(merged(parts), ironRed));
  return g;
}

/** Cabo entre dois pontos (um cilindro fino esticado). */
function cable() {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1, 6), iron);
  return {
    mesh: m,
    set(a: THREE.Vector3, b: THREE.Vector3) {
      const len = a.distanceTo(b);
      m.visible = len > 0.01;
      m.scale.set(1, Math.max(0.001, len), 1);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    },
  };
}

export function createMine() {
  const group = new THREE.Group();
  const fixed = new THREE.Group();     // o que é refeito quando a tela muda de tamanho
  group.add(fixed);
  const cageL = makeCage(), cageR = makeCage();
  group.add(cageL.group, cageR.group);
  const wheelL = wheel(), wheelR = wheel();
  group.add(wheelL, wheelR);
  const cableL = cable(), cableR = cable(), cableWinch = cable();
  group.add(cableL.mesh, cableR.mesh, cableWinch.mesh);
  let L: MineLayout | null = null;
  let staticLamps: Lamp[] = [];
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();

  function setLayout(layout: MineLayout) {
    L = layout;
    fixed.traverse((o) => { if ((o as THREE.Mesh).geometry && !(o as any).isSprite) (o as THREE.Mesh).geometry.dispose(); });
    fixed.clear();
    const { xL, xR, F, t } = layout;
    const F2 = F[t], F4 = F[F.length - 1];
    const ceil = F2 + 2.45;
    const woodP: THREE.BufferGeometry[] = [], darkP: THREE.BufferGeometry[] = [], ironP: THREE.BufferGeometry[] = [];
    const zb = EDGE_Z + 0.14;
    staticLamps = [];
    const addLamp = (x: number, y: number, z = -0.1, s = 1, power = 1) => {
      const l = lantern(s); l.position.set(x, y, z); fixed.add(l); staticLamps.push([x, y, power]);
    };

    // ---- poço da esquerda (da superfície até o túnel)
    const yTopL = 0.05, yBotL = F2 - 0.3;
    for (const sx of [-1, 1]) {
      woodP.push(boxAt(0.15, yTopL - yBotL, 0.16, xL + sx * 1.03, (yTopL + yBotL) / 2, zb));
      ironP.push(boxAt(0.035, 2.0 - yBotL, 0.035, xL + sx * 0.7, (2.0 + yBotL) / 2, -0.47));
    }
    for (let y = -0.75; y > F2 + 2.7; y -= 1.8) woodP.push(boxAt(2.2, 0.13, 0.13, xL, y, zb - 0.04));

    // ---- torre (cavalete) com a roldana, em cima do poço
    const xc = xL - WHEEL_R;
    const legs: [number, number][] = [[xc - 1.15, xc - 0.28], [xc + 1.05, xc + 0.24]];
    for (const [x0, x1] of legs) {
      const dx = x1 - x0, h = 2.0, len = Math.hypot(dx, h);
      woodP.push(boxAt(0.13, len, 0.13, (x0 + x1) / 2, h / 2, -0.55, -Math.atan2(dx, h)));
      darkP.push(boxAt(0.3, 0.12, 0.3, x0, 0.06, -0.55));
    }
    woodP.push(boxAt(1.55, 0.1, 0.1, xc - 0.05, 0.95, -0.58));          // travessa
    woodP.push(boxAt(0.2, 0.16, 1.15, xc, 2.0, -0.1));                    // viga de cima (segura a roldana)
    woodP.push(boxAt(0.18, 0.5, 0.12, xc, 2.15, -0.55));
    wheelL.position.set(xc, 2.0 + WHEEL_R + 0.02, 0);
    // casinha do guincho, à esquerda
    const xw = xL - 2.7;
    darkP.push(boxAt(0.95, 0.85, 0.85, xw, 0.425, -0.35));
    woodP.push(boxAt(1.1, 0.08, 1.0, xw, 0.9, -0.35, 0.18));
    ironP.push(new THREE.CylinderGeometry(0.16, 0.16, 0.6, 14).rotateX(Math.PI / 2).translate(xw + 0.62, 0.32, -0.2));

    // ---- túnel (nível 2): piso, trilho, esteios e lampiões
    const xa = xL + 0.98, xb = xR - 0.98;
    darkP.push(boxAt(xb - xa, 0.42, 1.55, (xa + xb) / 2, F2 - 0.21, EDGE_Z + 0.775));
    for (const z of [-0.43, -0.17]) ironP.push(boxAt(xb - xa - 0.1, 0.03, 0.035, (xa + xb) / 2, F2 + 0.045, z));
    for (let x = xa + 0.25; x < xb - 0.1; x += 0.5) woodP.push(boxAt(0.11, 0.03, 0.5, x, F2 + 0.015, -0.3));
    const nFrames = Math.max(2, Math.round((xb - xa) / 2.6));
    for (let i = 0; i <= nFrames; i++) {
      const x = xa + 0.3 + ((xb - xa - 0.6) * i) / nFrames;
      woodP.push(boxAt(0.13, ceil - F2, 0.13, x, (ceil + F2) / 2, zb));
      woodP.push(boxAt(0.5, 0.1, 0.12, x, ceil - 0.12, zb + 0.02, 0));
      if (i % 2 === 1) addLamp(x + 0.02, ceil - 0.5, zb + 0.25);
    }
    woodP.push(boxAt(xR - xL + 2.0, 0.16, 0.16, (xL + xR) / 2, ceil + 0.02, zb));    // viga do teto
    // vagonete cheio de ouro, perto do poço da direita
    const cx = xb - 1.6;
    const cart = new THREE.Group();
    cart.add(new THREE.Mesh(merged([boxAt(0.95, 0.42, 0.62, 0, 0.33, 0), boxAt(1.02, 0.06, 0.68, 0, 0.55, 0)]), ironRed));
    const wg: THREE.BufferGeometry[] = [];
    for (const x of [-0.3, 0.3]) for (const z of [-0.33, 0.33]) wg.push(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 12).rotateX(Math.PI / 2).translate(x, 0.1, z));
    cart.add(new THREE.Mesh(merged(wg), iron));
    const R = rng(5);
    const nug = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.07, 0), gold, 26);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let i = 0; i < 26; i++) {
      const a = R() * Math.PI * 2, r = Math.sqrt(R()) * 0.32;
      m4.compose(new THREE.Vector3(Math.cos(a) * r * 1.3, 0.58 + (0.32 - r) * 0.5 + R() * 0.06, Math.sin(a) * r * 0.75),
        q.setFromEuler(e.set(R() * 6, R() * 6, R() * 6)), new THREE.Vector3().setScalar(0.7 + R() * 0.7));
      nug.setMatrixAt(i, m4);
    }
    cart.add(nug);
    cart.position.set(cx, F2 + 0.06, -0.3);
    fixed.add(cart);

    // ---- poço da direita (do túnel até o fundo)
    const yTopR = ceil, yBotR = F4 - 0.4;
    for (const sx of [-1, 1]) {
      woodP.push(boxAt(0.15, yTopR - yBotR, 0.16, xR + sx * 1.03, (yTopR + yBotR) / 2, zb));
      ironP.push(boxAt(0.035, yTopR - yBotR, 0.035, xR + sx * 0.7, (yTopR + yBotR) / 2, -0.47));
    }
    for (let y = F2 - 0.9; y > yBotR + 0.3; y -= 1.8) woodP.push(boxAt(2.2, 0.13, 0.13, xR, y, zb - 0.04));
    const xcR = xR - WHEEL_R;
    wheelR.position.set(xcR, ceil - 0.5, 0);
    woodP.push(boxAt(0.2, 0.5, 0.2, xcR, ceil - 0.2, -0.1));

    // ---- paradas: plataforma de madeira e lampião em cada uma
    F.forEach((y, i) => {
      if (i === 0 || i === t) return;
      const x = i < t ? xL : xR, side = i < t ? -1 : 1;   // patamar do lado de fora: o texto fica livre
      woodP.push(boxAt(0.7, 0.08, 0.7, x + side * 1.4, y - 0.04, -0.2));
      woodP.push(boxAt(0.08, 1.5, 0.08, x + side * 1.66, y + 0.75, -0.45));
      addLamp(x + side * 1.66, y + 1.42, -0.32, 1, 1.1);
    });
    addLamp(xL + 1.25, F[1] * 0.5 + 0.3, zb + 0.2, 1, 0.8);   // entre a superfície e a 1ª parada

    if (woodP.length) fixed.add(new THREE.Mesh(merged(woodP), wood));
    if (darkP.length) fixed.add(new THREE.Mesh(merged(darkP), floorMat));
    if (ironP.length) fixed.add(new THREE.Mesh(merged(ironP), iron));
  }

  /** O vão escuro dos poços e do túnel no corte de terra. */
  function holes(): Rect[] {
    if (!L) return [];
    const { xL, xR, F } = L, F2 = F[L.t], F4 = F[F.length - 1];
    return [
      [xL - 0.95, F2 - 0.3, xL + 0.95, 0.6],
      [xL - 0.95, F2 - 0.3, xR + 0.95, F2 + 2.55],
      [xR - 0.95, F4 - 0.55, xR + 0.95, F2 + 0.5],
    ];
  }

  /** Atualiza as gaiolas, os cabos e as roldanas; devolve a luz dos lampiões (as das gaiolas se movem). */
  function update(yL: number, yR: number): Lamp[] {
    if (!L) return [];
    const { xL, xR } = L;
    cageL.group.position.set(xL, yL, 0);
    cageR.group.position.set(xR, yR, 0);
    // cabos: da roldana até o gancho da gaiola
    tmpA.set(xL, wheelL.position.y, 0); tmpB.set(xL, yL + CAGE_H + 0.12, 0);
    cableL.set(tmpA, tmpB);
    tmpA.set(xR, wheelR.position.y, 0); tmpB.set(xR, yR + CAGE_H + 0.12, 0);
    cableR.set(tmpA, tmpB);
    tmpA.set(wheelL.position.x - WHEEL_R * 0.7, wheelL.position.y + WHEEL_R * 0.7, 0);
    tmpB.set(xL - 2.7 + 0.62, 0.32, -0.2);
    cableWinch.set(tmpA, tmpB);
    wheelL.rotation.z = yL / WHEEL_R;
    wheelR.rotation.z = (yR - L.F[L.t]) / WHEEL_R;
    const lo = cageL.lampOffset, ro = cageR.lampOffset;
    return [[xL + lo.x, yL + lo.y, 0.9], [xR + ro.x, yR + ro.y, 0.9], ...staticLamps];
  }

  return { group, setLayout, holes, update, CAGE_H };
}

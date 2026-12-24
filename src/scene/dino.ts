// O Dino no site: o mesmo personagem do app (Dino.vrm), animado só por código.
// Poses e andar vêm do character.js do app: respira, pisca, acena, pensa, aponta e anda
// (a fase das pernas avança pela distância andada, então os pés não escorregam).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, VRMUtils, type VRM } from "@pixiv/three-vrm";

type V3 = [number, number, number];
type Pose = Record<string, V3>;
const L = "left", R = "right";
function arms(pose: Pose, side: string, upper?: V3, lower?: V3, hand?: V3) {
  const m = side === R ? [1, -1, -1] : [1, 1, 1];
  if (upper) pose[`${side}UpperArm`] = upper.map((v, i) => v * m[i]) as V3;
  if (lower) pose[`${side}LowerArm`] = lower.map((v, i) => v * m[i]) as V3;
  if (hand) pose[`${side}Hand`] = hand.map((v, i) => v * m[i]) as V3;
  return pose;
}
const both = (pose: Pose, u?: V3, l?: V3, h?: V3) => arms(arms(pose, L, u, l, h), R, u, l, h);

// braços para baixo; a cabeça inclinada para a frente (o rosto do Dino fica no alto da cabeça)
const REST = both({ head: [0.3, 0, 0], neck: [0.1, 0, 0] }, [0.05, 0, -1.2], [0, -0.35, 0], [0, 0, -0.1]);
const THINK = arms(arms({ head: [-0.1, -0.22, 0.1], neck: [-0.03, -0.08, 0], spine: [0.02, -0.06, 0] },
  R, [-1.0, -0.2, 0.55], [0, -1.9, 0.2], [0.3, 0, 0.2]), L, [-0.25, 0, 0.12], [0, -0.9, 0]);
const WAVE = arms({ head: [0, 0.12, -0.06], spine: [0, 0.05, 0.03] }, R, [-0.25, 0, 2.55], [0, -0.4, -0.5], [0, 0, 0]);
const WAVE_S = 2.6, PRESENT_S = 2.2, POINT_S = 2.8;

const BONES = ["hips", "spine", "chest", "upperChest", "neck", "head",
  "leftShoulder", "rightShoulder", "leftUpperArm", "rightUpperArm", "leftLowerArm", "rightLowerArm", "leftHand", "rightHand",
  "leftUpperLeg", "rightUpperLeg", "leftLowerLeg", "rightLowerLeg", "leftFoot", "rightFoot"] as const;
const FINGERS = ["Index", "Middle", "Ring"];
const LEG_BONES = new Set(["leftUpperLeg", "rightUpperLeg", "leftLowerLeg", "rightLowerLeg", "leftFoot", "rightFoot"]);

const STEP_A = 0.34, LIFT_WALK = 0.055, LIFT_MARCH = 0.035, WALK_V = 0.42;
const ease = (x: number) => x * x * (3 - 2 * x);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function createDino(url: string, { reduceMotion = false } = {}) {
  const root = new THREE.Group();     // fica na posição do Dino no mundo (x, y do chão, z)
  const pivot = new THREE.Group();    // gira o corpo inteiro
  root.add(pivot);

  let vrm: VRM | null = null, sign = 1;
  const bones: Record<string, THREE.Object3D | null> = {};
  let height = 1.6;
  const current: Record<string, V3> = {};
  const expr: Record<string, number> = {}, exprTarget: Record<string, number> = {};
  let clock = 0;
  let blinkAt = 2.5, blinkT = -1, doubleBlink = false;
  let waveT = -1, presentT = -1, pointT = -1, gestureDir = 1;
  let think = 0, thinkTarget = 0;
  // andar
  let posX = 0, targetX = 0, vel = 0, maxV = 2.6, yaw = 0, facing = 0;
  let phi = 0, gait = 0, march = 0, legLen = 0.27, thigh = 0.19, shin = 0.08, lookK = 0;
  const footRest: Record<string, { x: number; z: number }> = { [L]: { x: 0.14, z: 0.04 }, [R]: { x: -0.14, z: 0.04 } };
  const legs: Record<string, { f: number; lift: number; stance: boolean; liftoff: number }> = {
    [L]: { f: 0, lift: 0, stance: true, liftoff: 0 }, [R]: { f: 0, lift: 0, stance: true, liftoff: 0 },
  };
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const onPointer = (e: PointerEvent) => { pointer.tx = (e.clientX / innerWidth) * 2 - 1; pointer.ty = (e.clientY / innerHeight) * 2 - 1; };
  window.addEventListener("pointermove", onPointer, { passive: true });

  const ready = new Promise<VRM>((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    const onLoad = (gltf: any) => {
      try {
        const v = gltf.userData.vrm as VRM;
        if (!v) throw new Error("o arquivo não é um VRM");
        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        (VRMUtils as any).combineSkeletons?.(gltf.scene);
        if (v.meta?.metaVersion === "0") { VRMUtils.rotateVRM0(v); sign = -1; }
        v.scene.traverse((o) => { o.frustumCulled = false; });
        for (const b of BONES) bones[b] = v.humanoid.getNormalizedBoneNode(b as any);
        for (const side of [L, R]) for (const f of FINGERS) for (const part of ["Proximal", "Intermediate", "Distal"]) {
          bones[`${side}${f}${part}`] = v.humanoid.getNormalizedBoneNode(`${side}${f}${part}` as any);
        }
        pivot.add(v.scene);
        vrm = v;
        pose(1, true);
        v.update(0);
        const box = new THREE.Box3().setFromObject(v.scene);
        height = box.max.y;
        const wp = (b: string) => v.humanoid.getRawBoneNode(b as any)?.getWorldPosition(new THREE.Vector3());
        root.updateMatrixWorld(true);
        const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
        const hj = wp("leftUpperLeg")?.applyMatrix4(inv), kn = wp("leftLowerLeg")?.applyMatrix4(inv), an = wp("leftFoot")?.applyMatrix4(inv);
        if (hj && kn && an) { thigh = hj.distanceTo(kn); shin = kn.distanceTo(an); legLen = thigh + shin; }
        for (const side of [L, R]) { const a = wp(`${side}Foot`)?.applyMatrix4(inv); if (a) footRest[side] = { x: a.x, z: a.z }; }
        (v.springBoneManager as any)?.reset?.();
        resolve(v);
      } catch (e) { reject(e); }
    };
    // o arquivo também pode vir em texto base64 (hospedagens que não servem .vrm)
    if (url.endsWith(".b64.txt")) {
      fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.text(); }).then((t) => {
        const bin = atob(t.trim());
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        loader.parse(bytes.buffer, "", onLoad, reject);
      }).catch(reject);
    } else loader.load(url, onLoad, undefined, (e) => reject(e));
  });

  function addTo(target: Pose, map: Pose, k: number) {
    if (!k) return;
    for (const [bone, v] of Object.entries(map)) {
      const t = target[bone] || (target[bone] = [0, 0, 0]);
      t[0] += v[0] * k; t[1] += v[1] * k; t[2] += v[2] * k;
    }
  }
  function updateLegs(advance: number, fLand: number, liftH: number) {
    for (const [side, off] of [[L, 0], [R, Math.PI]] as const) {
      const leg = legs[side];
      const ps = (((phi + off) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      const stance = ps < Math.PI;
      if (!stance && leg.stance) leg.liftoff = leg.f;
      leg.stance = stance;
      if (stance) { leg.f -= advance; leg.lift = 0; }
      else { const u = (ps - Math.PI) / Math.PI; leg.f = leg.liftoff + (fLand - leg.liftoff) * ease(u); leg.lift = liftH * Math.sin(Math.PI * u); }
      leg.f = Math.max(-0.9 * legLen, Math.min(0.9 * legLen, leg.f));
    }
  }

  /** Anda até targetX; devolve se está andando. */
  function stepWalk(dt: number) {
    const dx = targetX - posX;
    const want = Math.abs(dx) > 0.015 ? Math.sign(dx) * Math.min(maxV, Math.abs(dx) * 2.4 + 0.25) : 0;
    vel += (want - vel) * (1 - Math.exp(-dt * 6));
    let step = vel * dt;
    if (Math.abs(step) > Math.abs(dx)) { step = dx; vel = 0; }
    posX += step;
    const speed = Math.abs(step) / Math.max(dt, 1e-4);
    const moving = speed > 0.04;
    // de perfil quando anda; parado, vira de 3/4 para o lado do conteúdo
    const yawT = moving ? Math.sign(vel) * Math.PI / 2 : facing * 0.42;
    const before = yaw;
    yaw += wrap(yawT - yaw) * (1 - Math.exp(-dt * (moving ? 9 : 4.5)));
    const turn = Math.abs(wrap(yaw - before));
    gait = Math.min(1.35, speed / WALK_V);
    if (moving) {
      const reach = legLen * Math.sin(STEP_A * Math.min(1.2, gait));
      phi += (2 * Math.PI * Math.abs(step)) / Math.max(4 * reach, 0.03);
      march = 0;
      updateLegs(Math.abs(step), reach, LIFT_WALK * (0.35 + 0.65 * Math.min(1, gait)));
    } else if (turn > 0.0015 && !reduceMotion) {
      // virando parado: passinhos no lugar
      phi += turn * 2.6;
      march = Math.min(1, (turn / dt) * 0.45);
      updateLegs(0, 0, LIFT_MARCH * march);
    } else {
      march *= Math.exp(-dt * 8);
      for (const leg of Object.values(legs)) { leg.f *= Math.exp(-dt * 7); leg.lift *= Math.exp(-dt * 12); leg.stance = true; }
      phi = Math.round(phi / Math.PI) * Math.PI + (phi - Math.round(phi / Math.PI) * Math.PI) * Math.exp(-dt * 6);
    }
    return moving;
  }

  function pose(dt: number, instant = false) {
    const t = clock;
    const target: Pose = {};
    addTo(target, REST, 1);
    think += (thinkTarget - think) * (1 - Math.exp(-dt * 3));
    addTo(target, THINK, think);
    const add = (bone: string, x: number, y: number, z: number) => { const v = target[bone] || (target[bone] = [0, 0, 0]); v[0] += x; v[1] += y; v[2] += z; };
    const motion = reduceMotion ? 0.3 : 1;

    // respiração e balanço leve
    const br = Math.sin(t * Math.PI * 2 / 4.0);
    add("chest", br * 0.025, 0, 0); add("upperChest", br * 0.02, 0, 0);
    add("leftShoulder", 0, 0, -br * 0.02); add("rightShoulder", 0, 0, br * 0.02);
    add("hips", 0, Math.sin(t * 0.31) * 0.03 * motion, Math.sin(t * 0.5) * 0.015 * motion);
    add("spine", 0, Math.sin(t * 0.37 + 1) * 0.025 * motion, 0);
    add("head", Math.sin(t * 0.43) * 0.02 * motion, Math.sin(t * 0.29) * 0.04 * motion, Math.sin(t * 0.21) * 0.02 * motion);
    add("head", 0, Math.sin(t * 0.8) * 0.05 * think, 0);

    const walking = !instant && stepWalk(dt);
    lookK += ((walking ? 1 : 0) - lookK) * (1 - Math.exp(-dt * 3));
    let lift = 0;
    {
      const st = legs[L].stance ? legs[L] : legs[R];
      const H = Math.sqrt(Math.max(0, legLen * legLen - st.f * st.f));
      lift += H - legLen;
      for (const side of [L, R]) {
        const leg = legs[side];
        const vy = H - leg.lift, d = Math.min(legLen, Math.hypot(leg.f, vy));
        const c1 = (v: number) => Math.max(-1, Math.min(1, v));
        const knee = Math.acos(c1((d * d - thigh * thigh - shin * shin) / (2 * thigh * shin)));
        const hip = Math.atan2(leg.f, vy) + Math.acos(c1((thigh * thigh + d * d - shin * shin) / (2 * thigh * Math.max(d, 1e-4))));
        add(`${side}UpperLeg`, -hip, 0, 0);
        add(`${side}LowerLeg`, knee, 0, 0);
        add(`${side}Foot`, hip - knee, 0, 0);
      }
      const c = Math.cos(phi), sn = Math.sin(phi), w = Math.min(1, gait) + march;
      for (const side of [L, R]) {
        const m = side === R ? -1 : 1;
        add(`${side}UpperArm`, 0.55 * Math.min(1, gait) * c * m, 0, 0.06 * Math.min(1, gait) * m);
        add(`${side}LowerArm`, 0, -0.25 * Math.min(1, gait) * m, 0);
      }
      add("hips", 0, -0.035 * gait * c, 0);
      add("spine", 0.05 * Math.min(1, gait), 0.02 * gait * c, -0.05 * w * sn);
      add("chest", 0, 0.04 * gait * c, -0.02 * w * sn);
      add("head", -0.03 * gait, -yaw * 0.3 * lookK, 0.05 * w * sn);   // de lado, olha um pouco para você
    }
    root.position.x = posX;
    pivot.rotation.y = instant ? 0 : yaw;
    pivot.position.y += (lift - pivot.position.y) * (walking || gait > 0.01 ? 1 : 1 - Math.exp(-dt * 8));

    // gesto "olha aqui" (palma aberta para o conteúdo)
    const side = gestureDir > 0 ? L : R, m = side === R ? -1 : 1;
    if (presentT >= 0) {
      const u = presentT / PRESENT_S;
      const e = ease(Math.max(0, Math.min(1, u / 0.22, (1 - u) / 0.3)));
      add(`${side}UpperArm`, -0.75 * e, 0.25 * e * m, 0.55 * e * m);
      add(`${side}LowerArm`, 0, 0.25 * e * m, 0);
      add(`${side}Hand`, -0.5 * e, 0, 0.3 * e * m);
      add("chest", 0, 0.08 * e * gestureDir, 0);
      add("head", 0.04 * e, 0.22 * e * gestureDir, 0);
    }
    // apontando: braço esticado na direção do conteúdo, dedo indicador esticado
    let pointE = 0;
    if (pointT >= 0) {
      const u = pointT / POINT_S;
      pointE = ease(Math.max(0, Math.min(1, u / 0.18, (1 - u) / 0.22)));
      const e = pointE;
      add(`${side}UpperArm`, -1.05 * e, 0.3 * e * m, 0.95 * e * m);
      add(`${side}LowerArm`, 0, 0.3 * e * m, 0);
      add(`${side}Hand`, 0, 0, 0.15 * e * m);
      add("chest", 0, 0.1 * e * gestureDir, 0);
      add("head", 0.05 * e, 0.28 * e * gestureDir, 0);
      // um "toque" no ar no meio do gesto
      add(`${side}LowerArm`, 0, 0, Math.sin(Math.max(0, u - 0.25) * Math.PI * 4) * 0.08 * e * (u > 0.25 && u < 0.75 ? 1 : 0));
    }
    // a cabeça acompanha o mouse de leve
    const follow = (1 - lookK) * (1 - think) * motion;
    add("head", pointer.y * 0.1 * follow, pointer.x * 0.25 * follow, 0);
    add("neck", pointer.y * 0.04 * follow, pointer.x * 0.08 * follow, 0);

    // aceno por cima de tudo
    if (waveT >= 0) {
      const p = waveT / WAVE_S;
      const blend = Math.max(0, Math.min(1, p / 0.18, (1 - p) / 0.22));
      for (const [bone, v] of Object.entries(WAVE)) {
        const cur = target[bone] || (target[bone] = [0, 0, 0]);
        const rest = REST[bone] || [0, 0, 0];
        for (let i = 0; i < 3; i++) cur[i] = cur[i] * (1 - blend) + (rest[i] + v[i]) * blend;
      }
      const shake = Math.sin(waveT * Math.PI * 2 * 2.2) * 0.45 * blend;
      add("rightLowerArm", 0, 0, shake); add("rightHand", 0, 0, shake * 0.4);
    }
    // dedos: levemente fechados; apontando, o indicador estica e os outros fecham
    for (const sd of [L, R]) for (const f of FINGERS) {
      const mm = sd === R ? -1 : 1;
      const pt = sd === side && f === "Index" ? pointE : 0, curl = sd === side && f !== "Index" ? pointE : 0;
      target[`${sd}${f}Proximal`] = [0, 0, (-0.25 * (1 - pt) - 0.9 * curl) * mm];
      target[`${sd}${f}Intermediate`] = [0, 0, (-0.35 * (1 - pt) - 1.1 * curl) * mm];
      target[`${sd}${f}Distal`] = [0, 0, (-0.2 * (1 - pt) - 0.6 * curl) * mm];
    }

    const k = instant ? 1 : 1 - Math.pow(0.0025, dt);
    for (const [bone, v] of Object.entries(target)) {
      const node = bones[bone];
      if (!node) continue;
      const c = current[bone] || (current[bone] = [0, 0, 0]);
      const kb = LEG_BONES.has(bone) ? 1 : k;
      for (let i = 0; i < 3; i++) c[i] += (v[i] - c[i]) * kb;
      node.rotation.set(c[0] * sign, c[1], c[2] * sign);
    }
  }

  function face(dt: number) {
    for (const key in exprTarget) exprTarget[key] = 0;
    const cheerful = Math.max(waveT >= 0 ? 0.85 : 0, presentT >= 0 ? 0.55 : 0, pointT >= 0 ? 0.6 : 0);
    exprTarget.happy = Math.max(0.18, cheerful);
    if (think > 0.4) exprTarget.relaxed = 0.35 * think;
    let blink = 0;
    if (blinkT < 0 && clock > blinkAt) { blinkT = 0; doubleBlink = Math.random() < 0.18; }
    if (blinkT >= 0) {
      blinkT += dt;
      const d = 0.16;
      blink = blinkT < d ? Math.sin((blinkT / d) * Math.PI) : 0;
      if (blinkT >= d) {
        if (doubleBlink) { doubleBlink = false; blinkT = -1; blinkAt = clock + 0.12; }
        else { blinkT = -1; blinkAt = clock + 2.2 + Math.random() * 4.2; }
      }
    }
    exprTarget.blink = blink * (1 - Math.min(0.8, exprTarget.happy || 0));
    for (const [name, tgt] of Object.entries(exprTarget)) {
      const fast = name === "blink";
      expr[name] = (expr[name] || 0) + (tgt - (expr[name] || 0)) * (1 - Math.pow(fast ? 1e-6 : 0.05, dt));
      vrm!.expressionManager?.setValue(name, Math.min(1, expr[name]));
    }
  }

  return {
    root, ready,
    get height() { return height; },
    get loaded() { return !!vrm; },
    get x() { return posX; },
    get moving() { return Math.abs(vel) > 0.05; },
    /** posição no mundo: x é o alvo (ele anda até lá), y é o chão onde ele está */
    setTarget(x: number, instant = false) { targetX = x; if (instant) { posX = x; vel = 0; } },
    setY(y: number) { root.position.y = y; },
    setFacing(dir: number) { facing = Math.sign(dir); },
    setMaxSpeed(v: number) { maxV = v; },
    wave() { if (waveT < 0) waveT = 0; },
    present(dir = facing || 1) { if (presentT < 0 && pointT < 0) { gestureDir = dir >= 0 ? 1 : -1; presentT = 0; } },
    point(dir = facing || 1) { if (presentT < 0 && pointT < 0) { gestureDir = dir >= 0 ? 1 : -1; pointT = 0; } },
    setThinking(on: boolean) { thinkTarget = on ? 1 : 0; },
    get busy() { return waveT >= 0 || presentT >= 0 || pointT >= 0; },
    update(dt: number) {
      clock += dt;
      if (waveT >= 0) { waveT += dt; if (waveT > WAVE_S) waveT = -1; }
      if (presentT >= 0) { presentT += dt; if (presentT > PRESENT_S) presentT = -1; }
      if (pointT >= 0) { pointT += dt; if (pointT > POINT_S) pointT = -1; }
      pointer.x += (pointer.tx - pointer.x) * (1 - Math.pow(0.1, dt));
      pointer.y += (pointer.ty - pointer.y) * (1 - Math.pow(0.1, dt));
      if (!vrm) return;
      pose(dt);
      face(dt);
      vrm.update(dt);
    },
    dispose() {
      window.removeEventListener("pointermove", onPointer);
      if (vrm) { pivot.remove(vrm.scene); VRMUtils.deepDispose(vrm.scene); }
    },
  };
}
export type Dino = ReturnType<typeof createDino>;

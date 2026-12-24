// O mundo 3D do site: monta a cena, segue a rolagem e anima o Dino.
import * as THREE from "three";
import { createSurface, HORIZON, EDGE_Z } from "./surface";
import { createUnderground, type Rect } from "./underground";
import { buildAtlas } from "./engrave";
import { createMine } from "./mine";
import { createDino } from "./dino";
import { measure, beat, camCenterY, type Layout } from "./choreo";
import { clamp, damp } from "./util";

export type WorldOptions = {
  canvas: HTMLCanvasElement;
  dinoUrl: string;
  quality: number;
  reduceMotion: boolean;
  /** letras na terra: tudo, só os títulos, ou nenhuma (painéis de vidro) */
  letras?: "tudo" | "titulos" | "nenhuma";
  getScroll: () => number;
  beforeFrame?: (time: number) => void;
  onLoaded?: () => void;
  onError?: (e: unknown) => void;
  onDepth?: (underground: boolean) => void;
};

export function createWorld(o: WorldOptions) {
  const renderer = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, o.quality < 0.8 ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HORIZON, 30, 160);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 600);

  // luz do dia (e, embaixo da terra, luz quente de lampião)
  const hemi = new THREE.HemisphereLight(0xdcefff, 0x6a8f45, 1.9);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
  sun.position.set(4, 7, 6);
  const lamp = new THREE.PointLight(0xffb25a, 0, 5.5, 1.6);
  scene.add(hemi, sun, lamp);
  const hemiSky = new THREE.Color(0xdcefff), hemiCave = new THREE.Color(0xffd6a0);
  const groundDay = new THREE.Color(0x6a8f45), groundCave = new THREE.Color(0x3b2414);

  const surface = createSurface(o.quality);
  const under = createUnderground(o.quality);
  const mine = createMine();
  scene.add(surface.group, under.group, mine.group);

  const dino = createDino(o.dinoUrl, { reduceMotion: o.reduceMotion });
  scene.add(dino.root);
  dino.ready.then(() => { relayout(); o.onLoaded?.(); }).catch((e) => o.onError?.(e));

  let L: Layout | null = null;
  // letras na terra: imagem de relevo (refeita a cada relayout) e a luz do lampião que revela
  const atlasCanvas = document.createElement("canvas");
  let atlasTex: THREE.CanvasTexture | null = null;
  let texts: { sec: number; rect: Rect; doc: { x: number; y: number; w: number; h: number }; ox: number; oy: number; maxR: number }[] = [];
  const reveal = new Map<number, { on: boolean; r: number }>();
  /** Onde o painel está na parede de terra com a página rolada em s. A parede fica um pouco atrás
   *  do Dino (z = EDGE_Z): projeta a posição da página a partir do olho da câmera, para as letras
   *  ficarem exatamente embaixo dos botões em qualquer ponto da rolagem. */
  function rectAt(l: Layout, d: { x: number; y: number; w: number; h: number }, s: number): Rect {
    const f = (l.dist - EDGE_Z) / l.dist;
    const Yc = camCenterY(l, s), eyeY = Yc + (l.shift * l.Vh) / 2;
    const toW = (px: number, py: number) => [(px - l.W / 2) * l.k * f, eyeY + (Yc - (py - s - l.H / 2) * l.k - eyeY) * f];
    const [x0, y1] = toW(d.x, d.y), [x1, y0] = toW(d.x + d.w, d.y + d.h);
    return [x0, y0, x1, y1];
  }
  function buildTexts(l: Layout) {
    let slots: ReturnType<typeof buildAtlas> = [];
    // no celular o poço do elevador passa no meio do texto: lá o texto fica num cartão de terra
    if (!l.mobile && o.letras !== "nenhuma") try { slots = buildAtlas(atlasCanvas, o.letras === "titulos"); } catch (e) { console.warn("letras na terra:", e); }
    if (!slots.length) { texts = []; under.setText(null, []); document.documentElement.classList.remove("terra-3d"); return; }
    if (!atlasTex) {
      atlasTex = new THREE.CanvasTexture(atlasCanvas);
      atlasTex.colorSpace = THREE.NoColorSpace;
      atlasTex.anisotropy = 4;
      atlasTex.minFilter = THREE.LinearMipmapLinearFilter;
    }
    atlasTex.needsUpdate = true;
    texts = slots.map((sl) => {
      const [x0, y0, x1, y1] = rectAt(l, sl.doc, l.anchors[sl.sec] ?? 0);
      const ox = sl.sec < l.t ? l.xL : l.xR, oy = (l.F[sl.sec] ?? 0) + 1.7;
      const maxR = Math.max(...[[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => Math.hypot(x - ox, y - oy))) + 1.6;
      if (!reveal.has(sl.sec)) reveal.set(sl.sec, { on: false, r: 0 });
      return { sec: sl.sec, rect: [x0, y0, x1, y1] as Rect, doc: sl.doc, ox, oy, maxR };
    });
    under.setText(atlasTex, slots.map((sl, i) => ({ rect: texts[i].rect, uv: sl.uv, ch: sl.ch, gold: sl.gold, goldUv: sl.goldUv })));
    document.documentElement.classList.add("terra-3d");
  }
  let cageL = 0, cageR = 0, first = true;
  /** Fósseis entre as paradas: alternam de lado nos dois poços, e um crânio grande no túnel. */
  const FOSSILS = (l: Layout) => {
    const { xL, xR, F, t } = l;
    const kinds = ["ammonite", "fern", "trilobite", "fish", "femur", "ammonite", "trilobite", "fern", "fish", "femur"] as const;
    const out: { kind: "ammonite" | "fern" | "trilobite" | "fish" | "femur" | "skull"; x: number; y: number; rot: number }[] = [];
    let k = 0;
    for (let i = 0; i < F.length - 1; i++) {
      if (i === t - 1 || i === t) continue;   // perto do túnel fica o crânio
      const x = i < t ? xL : xR, side = k % 2 ? 1 : -1;
      out.push({ kind: kinds[k % kinds.length], x: x + side * (1.85 + (k % 3) * 0.15), y: (F[i] + F[i + 1]) / 2 - 0.3, rot: ((k * 1.7) % 3) - 1.2 });
      k++;
    }
    out.push({ kind: "skull", x: (xL + xR) / 2 - 0.6, y: F[t] - 1.7, rot: -0.12 });
    out.push({ kind: "ammonite", x: xR - 2.2, y: F[F.length - 1] - 1.3, rot: 2.1 });
    return out;
  };

  function relayout() {
    const l = measure(dino.loaded ? dino.height : 1.6);
    if (!l) return;
    L = l;
    renderer.setSize(l.W, l.H, false);
    camera.fov = l.fov;
    camera.aspect = l.W / l.H;
    camera.updateProjectionMatrix();
    // projeção deslocada: o olho fica acima do meio da tela (vê o rosto do Dino de cima, como no app)
    // e o plano do Dino continua com a mesma escala da página (1 px rolado = k metros)
    const n = camera.near, t = Math.tan((l.fov * Math.PI) / 360) * n, r = t * camera.aspect;
    camera.projectionMatrix.makePerspective(-r, r, t * (1 - l.shift), -t * (1 + l.shift), n, camera.far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    surface.layout({ eyeY: l.Y0 + (l.shift * l.Vh) / 2, camZ: l.dist, tan: t / n, aspect: camera.aspect, shift: l.shift });
    mine.setLayout({ xL: l.xL, xR: l.xR, F: l.F, t: l.t });
    const bottom = l.F[l.F.length - 1] - 4 - l.Vh;
    const width = Math.max(30, l.Vh * (l.W / l.H) * 1.3 + Math.abs(l.xL) + Math.abs(l.xR) + 10);
    buildTexts(l);
    // fósseis 3D não ficam na frente das letras
    const free = FOSSILS(l).filter((fo) => !texts.some(({ rect: r }) => fo.x > r[0] - 0.9 && fo.x < r[2] + 0.9 && fo.y > r[1] - 0.9 && fo.y < r[3] + 0.9));
    under.setLayout({ width, top: 0, bottom, holes: mine.holes(), lamps: [], fossils: free, goldY: l.goldY, avoid: texts.map((t) => t.rect) });
    first = true;
  }

  // ---------------------------------------------------------------- o que o Dino faz em cada parada
  // Os gestos vêm do HTML (data-gestos): acenar, apontar, apresentar, pensar; "pensando" = fica pensando.
  let zone = -2, nextAct = 0, thinkUntil = 0, waved = false, clock = 0;
  function direct(stop: number, atRight: boolean) {
    if (!L) return;
    const t = L.t;
    const z = dino.moving ? -1 : stop;
    if (z !== zone) {
      zone = z;
      nextAct = clock + (zone === 0 && !waved ? 0.6 : 1.1);
    }
    // vira para o lado do texto: à direita nas paradas do poço da esquerda, e o contrário
    const dir = z < 0 ? 0 : z < t ? 1 : z > t ? -1 : atRight ? -1 : 0;
    dino.setFacing(dir);
    const g = z >= 0 ? L.gestures[z] || [] : [];
    dino.setThinking(g[0] === "pensando" || clock < thinkUntil);
    if (zone < 0 || dino.busy || clock < nextAct || o.reduceMotion) return;
    if (zone === t) {
      if (atRight) dino.present(-1);
      nextAct = clock + 7 + Math.random() * 4;
      return;
    }
    if (zone === 0 && !waved) { dino.wave(); waved = true; nextAct = clock + 4; return; }
    const pool = g.filter((x) => x !== "pensando");
    if (!pool.length) { nextAct = clock + 6; return; }
    // o primeiro gesto da lista é o mais comum
    const pick = Math.random() < 0.5 ? pool[0] : pool[Math.floor(Math.random() * pool.length)];
    const side = dir || 1;
    if (pick === "acenar") dino.wave();
    else if (pick === "apontar") dino.point(side);
    else if (pick === "apresentar") dino.present(side);
    else if (pick === "pensar") thinkUntil = clock + 3.2;
    nextAct = clock + 6 + Math.random() * 4;
  }

  // ---------------------------------------------------------------- quadro a quadro
  const eye = new THREE.Vector3();
  let last = performance.now(), raf = 0, running = true, lastUnder = false;
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    o.beforeFrame?.(now);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    step(dt);
  }
  function step(dt: number) {
    clock += dt;
    if (!L) { renderer.render(scene, camera); return; }
    const s = o.getScroll();
    const b = beat(L, s);
    // gaiolas: seguem a rolagem, mas esperam o Dino entrar ou sair
    if (first) dino.setTarget(b.walkX, true);
    const nearL = Math.abs(dino.x - L.xL) < 0.12, nearR = Math.abs(dino.x - L.xR) < 0.12;
    const FT = L.F[L.t];
    let tL = b.cageL, tR = b.cageR;
    if (!nearL && tL !== FT) tL = FT;
    if (!nearR && tR !== FT) tR = FT;
    if (first) { cageL = tL; cageR = tR; }
    cageL += (tL - cageL) * damp(14, dt);
    cageR += (tR - cageR) * damp(14, dt);
    // andar: só sai da gaiola quando ela está no chão do túnel
    let wx = b.walkX;
    if (nearL && Math.abs(cageL - FT) > 0.03) wx = L.xL;
    if (nearR && Math.abs(cageR - FT) > 0.03) wx = L.xR;
    dino.setTarget(wx, first);
    const dx = dino.x;
    const y = Math.abs(dx - L.xL) < 0.15 ? cageL : Math.abs(dx - L.xR) < 0.15 ? cageR : FT;
    dino.setY(y);
    first = false;
    direct(b.stop, Math.abs(dx - L.xR) < 0.15);

    // câmera
    const camY = b.camY;
    eye.set(0, camY + (L.shift * L.Vh) / 2, L.dist);
    camera.position.copy(eye);
    camera.updateMatrixWorld();

    // luz: dia na superfície, lampião embaixo da terra
    const depth = clamp((-camY + L.Vh * 0.25) / (L.Vh * 0.9));
    hemi.color.copy(hemiSky).lerp(hemiCave, depth);
    hemi.groundColor.copy(groundDay).lerp(groundCave, depth);
    hemi.intensity = 1.9 - depth * 1.15;
    sun.intensity = 2.4 - depth * 1.6;
    lamp.intensity = depth * 2.2;
    lamp.position.set(dx + 0.7, y + 2.1, 1.3);
    const isUnder = camY < -L.Vh * 0.15;
    if (isUnder !== lastUnder) { lastUnder = isUnder; o.onDepth?.(isUnder); }
    surface.setVisible(camY + L.Vh > -0.5);

    under.setLamps(mine.update(cageL, cageR));
    // quando o Dino chega numa parada, a luz do lampião da gaiola espalha e as letras aparecem
    texts.forEach((tx, j) => {
      under.setTextRect(j, rectAt(L!, tx.doc, s));   // acompanha a página quadro a quadro
      const st = reveal.get(tx.sec)!;
      if (!st.on && b.stop === tx.sec && !b.riding && !dino.moving) st.on = true;
      if (st.on && st.r < tx.maxR) st.r = Math.min(tx.maxR, st.r + dt * 8.5);
      const done = o.reduceMotion || st.r >= tx.maxR;
      under.setReveal(j, tx.ox, tx.oy, done ? 99 : st.r, done ? 1 : 0.2);
    });
    surface.update(dt, clock, camera);
    dino.update(dt);
    renderer.render(scene, camera);
  }
  relayout();
  raf = requestAnimationFrame(frame);
  const onVis = () => {
    if (document.hidden) { cancelAnimationFrame(raf); running = false; }
    else if (!running) { running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
  };
  document.addEventListener("visibilitychange", onVis);

  return {
    relayout,
    get layout() { return L; },
    dino, camera, renderer, scene,
    /** testes: para o relógio e avança quadro a quadro */
    freeze() { cancelAnimationFrame(raf); running = false; },
    step(dt = 1 / 30) { o.beforeFrame?.(performance.now()); step(dt); },
    dispose() { cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", onVis); dino.dispose(); under.dispose(); surface.dispose(); renderer.dispose(); },
  };
}

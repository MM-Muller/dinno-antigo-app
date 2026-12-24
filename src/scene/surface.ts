// A superfície: céu de dia bonito, sol, nuvens fofas, morros com árvores e a grama na beira do corte de terra.
import * as THREE from "three";
import { rng, smooth } from "./util";

export const HORIZON = new THREE.Color("#d8eefc");
export const ZENITH = new THREE.Color("#4f9de4");
export const EDGE_Z = -0.8;   // a face do corte de terra (o "aquário de formiga") fica aqui

/** Altura do terreno atrás da beira: plano perto do corte, morros mais longe. */
/** O chão perto da beira é plano; os morros agora são as pinturas em camadas. */
export function terrainH(_x: number, _z: number) {
  return 0;
}

export function createSurface(quality = 1) {
  const group = new THREE.Group();
  const R = rng(7);
  const disposables: { dispose(): void }[] = [];
  const uniforms = { uTime: { value: 0 } };

  // ---------------------------------------------------------------- céu (cúpula que acompanha a câmera)
  const sunDir = new THREE.Vector3(0.42, 0.3, -1).normalize();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uHorizon: { value: HORIZON }, uZenith: { value: ZENITH }, uSun: { value: sunDir } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 uHorizon, uZenith, uSun; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float t = pow(clamp(d.y * 1.3 + 0.03, 0.0, 1.0), 0.6);
        vec3 col = mix(uHorizon, uZenith, t);
        float s = max(dot(d, uSun), 0.0);
        col += vec3(1.0, 0.93, 0.75) * (pow(s, 900.0) * 2.0 + pow(s, 40.0) * 0.35 + pow(s, 6.0) * 0.12);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), skyMat);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  group.add(sky);
  disposables.push(sky.geometry, skyMat);

  // ---------------------------------------------------------------- chão perto da beira (pintado nas mesmas cores do campo)
  const gW = 160, gD = 12;
  const gg = new THREE.PlaneGeometry(gW, gD, 80, 12);
  gg.rotateX(-Math.PI / 2);
  gg.translate(0, 0, EDGE_Z - gD / 2);
  const gp = gg.attributes.position as THREE.BufferAttribute;
  const gc = new Float32Array(gp.count * 3);
  const cA = new THREE.Color("#7cc457"), cB = new THREE.Color("#8fcf64"), cC = new THREE.Color("#6db64e");
  const c = new THREE.Color();
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i);
    const patch = 0.5 + 0.5 * Math.sin(x * 0.31 + Math.sin(z * 0.6) * 2.0) * Math.sin(z * 0.45 + x * 0.07);
    c.copy(cA).lerp(cB, smooth((patch - 0.35) / 0.5)).lerp(cC, 0.35 * smooth((-z - 6) / 6));
    gc[i * 3] = c.r; gc[i * 3 + 1] = c.g; gc[i * 3 + 2] = c.b;
  }
  gg.setAttribute("color", new THREE.BufferAttribute(gc, 3));
  const groundMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const ground = new THREE.Mesh(gg, groundMat);
  group.add(ground);
  disposables.push(gg, groundMat);

  // ---------------------------------------------------------------- paisagem pintada em camadas (de longe para perto)
  // Cada camada é uma placa com uma pintura; quanto mais longe, menos ela se mexe quando a página rola.
  const loader = new THREE.TextureLoader();
  const tex = (name: string, onLoad?: (t: THREE.Texture) => void) => {
    const t = loader.load(`cenario/${name}.webp`, (tt) => onLoad?.(tt));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    disposables.push(t);
    return t;
  };
  type Layer = { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; z: number; uTop: number; uBot: number; ratio: number; ground?: boolean };
  const LAYERS: Omit<Layer, "mesh" | "mat">[] = [
    { z: -150, uTop: 0.06, uBot: 0.52, ratio: 2400 / 560 },   // montanhas
    { z: -90, uTop: 0.17, uBot: 0.6, ratio: 2400 / 560 },     // serra
    { z: -42, uTop: 0.25, uBot: 0.64, ratio: 2800 / 653 },    // floresta (com os pescoçudos)
    { z: EDGE_Z - 10.2, uTop: 0.33, uBot: 0, ratio: 2800 / 653, ground: true }, // campo: desce até o chão
  ];
  const layers: Layer[] = ["montanhas", "serra", "floresta", "campo"].map((name, i) => {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, visible: false });
    mat.map = tex(name, () => { mat.visible = true; mat.needsUpdate = true; });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.renderOrder = -5 + i;
    group.add(mesh);
    disposables.push(mesh.geometry, mat);
    return { ...LAYERS[i], mesh, mat };
  });

  // ---------------------------------------------------------------- nuvens pintadas (passam devagar)
  const clouds: { mesh: THREE.Mesh; speed: number; z: number; u: number; size: number; x: number; W?: number }[] = [];
  const cloudTex = [1, 2, 3, 4].map((i) => tex(`nuvem${i}`));
  const CLOUDS = [ // x (0..1 da largura), altura na tela, tamanho
    [0.1, 0.12, 0.2], [0.38, 0.2, 0.13], [0.62, 0.1, 0.17], [0.86, 0.24, 0.12], [0.98, 0.08, 0.15], [0.25, 0.3, 0.09],
  ];
  for (let i = 0; i < CLOUDS.length; i++) {
    const mat = new THREE.MeshBasicMaterial({ map: cloudTex[i % 4], transparent: true, depthWrite: false, fog: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.renderOrder = -8;
    group.add(mesh);
    disposables.push(mesh.geometry, mat);
    const [x, u, size] = CLOUDS[i];
    clouds.push({ mesh, speed: 0.5 + R() * 0.7, z: -170 - i * 9, u, size, x });
  }

  // ---------------------------------------------------------------- pterossauros planando ao longe
  // as cópias da textura só nascem depois que a imagem chega (antes disso não há o que desenhar)
  const pteroBase = tex("ptero", () => pteros.forEach((p) => {
    p.map = pteroBase.clone();
    p.map.repeat.set(0.5, 1);
    (p.mesh.material as THREE.MeshBasicMaterial).map = p.map;
    (p.mesh.material as THREE.MeshBasicMaterial).needsUpdate = true;
    p.mesh.visible = surfaceVisible;
    disposables.push(p.map);
  }));
  let surfaceVisible = true;
  const pteros: { mesh: THREE.Mesh; map: THREE.Texture; z: number; u: number; x: number; speed: number; ph: number }[] = [];
  for (let i = 0; i < 3; i++) {
    const map = pteroBase;   // trocada por uma cópia quando a imagem chega
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), mat);
    mesh.renderOrder = -7;
    mesh.visible = false;
    group.add(mesh);
    disposables.push(mesh.geometry, mat);
    pteros.push({ mesh, map, z: -60 - i * 18, u: 0.16 + i * 0.045, x: R(), speed: 0.012 + R() * 0.01, ph: R() * 10 });
  }
  // largura visível em cada profundidade (vem do layout da câmera)
  let view = { eyeY: 2, camZ: 9, tan: 0.27, aspect: 1.6, shift: 0.36 };
  const yAt = (u: number, D: number) => view.eyeY + D * view.tan * (1 - view.shift - 2 * u);
  const widthAt = (D: number) => 2 * D * view.tan * view.aspect;

  // ---------------------------------------------------------------- grama na beira (balança com o vento)
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
  const nBlades = Math.round(6500 * quality);
  const bladeG = new THREE.PlaneGeometry(0.026, 1, 1, 4);
  bladeG.translate(0, 0.5, 0);
  {
    const bp = bladeG.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bp.count; i++) { const y = bp.getY(i); bp.setX(i, bp.getX(i) * (1 - y * 0.85)); }
  }
  const bladeM = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  bladeM.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime; varying float vH;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vH = position.y;
        vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sway = sin(uTime * 1.7 + wp.x * 1.4 + wp.z * 0.8) * 0.5 + sin(uTime * 0.9 + wp.x * 0.35) * 0.5;
        transformed.x += sway * 0.22 * vH * vH;
        transformed.z += sway * 0.08 * vH * vH;`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vH;")
      .replace("#include <color_fragment>", "#include <color_fragment>\n diffuseColor.rgb *= mix(0.5, 1.12, vH);");
  };
  const blades = new THREE.InstancedMesh(bladeG, bladeM, nBlades);
  const gCols = ["#5fb043", "#6cc24a", "#7fcf55", "#4e9e3a", "#92d460"].map((h) => new THREE.Color(h));
  for (let i = 0; i < nBlades; i++) {
    const d = Math.pow(R(), 2.2) * 8;            // bem mais grama perto da beira
    const z = EDGE_Z - 0.02 - d;
    const x = (R() * 2 - 1) * (14 + d * 2.2);
    const h = (0.06 + R() * 0.13) * (1 + d * 0.05);
    pv.set(x, terrainH(x, z), z);
    // na beirinha, algumas folhas tombam para a frente, por cima da terra
    const lean = d < 0.25 ? 0.35 + R() * 0.5 : (R() - 0.5) * 0.5;
    q.setFromEuler(new THREE.Euler(lean, R() * Math.PI, (R() - 0.5) * 0.3));
    sv.set(1 + R() * 0.8, h, 1);
    m4.compose(pv, q, sv);
    blades.setMatrixAt(i, m4);
    blades.setColorAt(i, gCols[Math.floor(R() * gCols.length)]);
  }
  group.add(blades);
  disposables.push(bladeG, bladeM);

  // florzinhas
  const nFl = Math.round(140 * quality);
  const flG = new THREE.IcosahedronGeometry(0.03, 0);
  const flM = new THREE.MeshLambertMaterial({ emissive: "#ffffff", emissiveIntensity: 0.15 });
  const flowers = new THREE.InstancedMesh(flG, flM, nFl);
  const flCols = ["#ffffff", "#ffe066", "#c9b6ff", "#ffb3c7", "#fff3a8"].map((h) => new THREE.Color(h));
  for (let i = 0; i < nFl; i++) {
    const d = Math.pow(R(), 1.6) * 7;
    const z = EDGE_Z - 0.1 - d, x = (R() * 2 - 1) * (13 + d * 2);
    pv.set(x, terrainH(x, z) + 0.12 + R() * 0.12, z);
    m4.compose(pv, q.identity(), sv.setScalar(1 + R()));
    flowers.setMatrixAt(i, m4);
    flowers.setColorAt(i, flCols[Math.floor(R() * flCols.length)]);
  }
  group.add(flowers);
  disposables.push(flG, flM);

  return {
    group,
    sky,
    /** Encaixa as pinturas na tela, a partir da câmera na rolagem zero. */
    layout(v: typeof view) {
      view = v;
      for (const L of layers) {
        const D = v.camZ - L.z;
        const top = yAt(L.uTop, D);
        const bot = L.ground ? -0.6 : yAt(L.uBot, D);
        const h = top - bot;
        const w = widthAt(D) * 1.12;
        L.mesh.scale.set(w, h, 1);
        L.mesh.position.set(0, (top + bot) / 2, L.z);
        // mostra o pedaço do meio da pintura sem esticar (em tela muito larga, estica um pouco)
        const map = L.mat.map!;
        const rep = Math.min(1, w / h / L.ratio);
        // em tela larga, em vez de esticar, corta a parte de baixo da pintura (fica escondida mesmo)
        const vrep = Math.min(1, (rep * L.ratio * h) / w);
        map.repeat.set(rep, vrep);
        map.offset.set((1 - rep) / 2, 1 - vrep);
      }
      for (const c of clouds) {
        const D = v.camZ - c.z;
        const W = widthAt(D);
        const h = W * c.size * 0.34;
        c.mesh.scale.set(h * 2.95, h, 1);
        c.mesh.position.set((c.x - 0.5) * W * 1.3, yAt(c.u, D) - h / 2, c.z);
        c.W = W * 1.3;
      }
      for (const p of pteros) {
        const D = v.camZ - p.z;
        const s = widthAt(D) * 0.028;
        p.mesh.scale.set(s, s, 1);
        p.mesh.position.set((p.x - 0.5) * widthAt(D), yAt(p.u, D), p.z);
      }
    },
    update(dt: number, t: number, camera: THREE.Camera) {
      uniforms.uTime.value = t;
      sky.position.copy(camera.position);
      for (const c of clouds) {
        const W = c.W ?? 1;
        c.mesh.position.x += c.speed * dt;
        if (c.mesh.position.x > W / 2 + c.mesh.scale.x / 2) c.mesh.position.x = -W / 2 - c.mesh.scale.x / 2;
        c.x = c.mesh.position.x / W + 0.5;
      }
      for (const p of pteros) {
        const D = view.camZ - p.z, W = widthAt(D);
        p.x += p.speed * dt;
        if (p.x > 1.15) p.x = -0.15;
        const bob = Math.sin(t * 0.6 + p.ph) * 0.012;
        p.mesh.position.x = (p.x - 0.5) * W;
        p.mesh.position.y = yAt(p.u + bob, D);
        // bate as asas de vez em quando, e plana no resto do tempo
        const flap = Math.sin(t * 7 + p.ph) > 0 && Math.sin(t * 0.8 + p.ph) > 0.3;
        if (p.map !== pteroBase) p.map.offset.x = flap ? 0.5 : 0;
      }
    },
    /** some quando a câmera está bem no fundo (economiza a placa de vídeo) */
    setVisible(v: boolean) {
      ground.visible = blades.visible = flowers.visible = v;
      layers.forEach((l) => (l.mesh.visible = v));
      clouds.forEach((c) => (c.mesh.visible = v));
      surfaceVisible = v;
      pteros.forEach((p) => (p.mesh.visible = v && p.map !== pteroBase));
    },
    dispose() { disposables.forEach((d) => d.dispose()); },
  };
}

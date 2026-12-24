// Coreografia: a rolagem da página vira posição da câmera, dos elevadores e do Dino.
// A câmera desce junto com a página (1 px rolado = k metros no plano do Dino), então o mundo 3D
// e o conteúdo andam juntos. Em cada parada o Dino fica no espaço vazio da seção (.lugar-dino).
// As paradas vêm do HTML: data-parada (ordem), data-lado (E = poço da esquerda, T = túnel,
// D = poço da direita) e data-gestos (o que ele faz parado ali).
import { clamp, lerp, smooth } from "./util";

export type Layout = {
  W: number; H: number; mobile: boolean;
  Vh: number; k: number; fov: number; dist: number; shift: number;
  Y0: number;
  anchors: number[];          // rolagem em que cada parada está no lugar
  F: number[];                // chão do Dino em cada parada (metros)
  t: number;                  // índice da parada do túnel
  gestures: string[][];       // gestos de cada parada
  goldY: number | null;       // altura do veio de ouro (seção do preço)
  xL: number; xR: number;     // poços (metros)
  pinStart: number; pinEnd: number;   // seção do túnel presa na tela (desktop); sem prender: pinEnd = pinStart
  walkStart: number; walkEnd: number; // trecho da rolagem em que ele atravessa o túnel
  maxScroll: number;
};

const FOV = 30;

export function measure(dinoH: number): Layout | null {
  const W = innerWidth, H = innerHeight;
  const mobile = W < 861;
  const sy = scrollY;
  const secs = [...document.querySelectorAll<HTMLElement>("[data-parada]")].sort((a, b) => +a.dataset.parada! - +b.dataset.parada!);
  const t = secs.findIndex((s) => s.dataset.lado === "T");
  if (secs.length < 4 || t < 2 || t > secs.length - 2) return null;
  const top = (el: Element) => el.getBoundingClientRect().top + sy;
  const nav = (document.querySelector(".nav") as HTMLElement)?.offsetHeight || 64;
  const navTop = (document.querySelector(".nav") as HTMLElement)?.offsetTop || 12;
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - H);

  // no celular o Dino ocupa no máximo ~86% do espaço vazio reservado para ele
  const spot1 = secs[1].querySelector<HTMLElement>(".lugar-dino")?.offsetHeight || H * 0.3;
  const Vh = dinoH / (mobile ? clamp((spot1 / H) * 0.86, 0.16, 0.26) : 0.34);
  const k = Vh / H;
  const tan = Math.tan((FOV * Math.PI) / 360);
  const dist = Vh / 2 / tan;

  const anchors: number[] = [], feetPx: number[] = [], xPx: number[] = [];
  let pinStart = 0, pinEnd = 0, walkStart = 0, walkEnd = 0;
  secs.forEach((sec, i) => {
    const spot = sec.querySelector<HTMLElement>(".lugar-dino");
    const r = spot?.getBoundingClientRect();
    if (i === 0) {
      anchors.push(0);
      feetPx.push(r ? r.bottom + sy - H * 0.02 : H * 0.8);
      xPx.push(r ? r.left + r.width / 2 : W * 0.25);
      return;
    }
    if (i === t) {
      const st = top(sec);
      if (mobile) {
        // no celular o túnel não prende: o Dino atravessa logo acima dos cartões
        const pad = parseFloat(getComputedStyle(sec.querySelector(".presa")!, "::before").height) || H * 0.42;
        const spotH = secs[t - 1].querySelector<HTMLElement>(".lugar-dino")?.offsetHeight || H * 0.3;
        const feetDoc = st + pad - 12;   // o espaço vazio acima dos cartões termina 12 px antes deles
        const a = clamp(feetDoc - spotH - navTop - nav - 12, 0, maxScroll);
        anchors.push(a);
        feetPx.push(feetDoc - a - H * 0.02);
        pinStart = pinEnd = a;
        walkStart = a + H * 0.05; walkEnd = a + H * 0.55;
      } else {
        anchors.push(st);
        feetPx.push(NaN); // igual à parada de cima
        pinStart = st; pinEnd = st + Math.max(0, sec.offsetHeight - H);
        const len = pinEnd - pinStart;
        walkStart = pinStart + len * 0.14; walkEnd = pinEnd - len * 0.16;
      }
      xPx.push(NaN);
      return;
    }
    const a = mobile ? clamp(top(spot!) - navTop - nav - 12, 0, maxScroll) : clamp(top(sec) + (sec.offsetHeight - H) / 2, 0, maxScroll);
    anchors.push(a);
    feetPx.push(r ? r.bottom + sy - a - H * 0.02 : H * 0.8);
    xPx.push(r ? r.left + r.width / 2 : W * (i < t ? 0.22 : 0.8));
  });
  if (!Number.isFinite(feetPx[t])) feetPx[t] = feetPx[t - 1];
  xPx[t] = xPx[t - 1];

  const pinLen = pinEnd - pinStart;
  const eff = (s: number) => s - clamp(s - pinStart, 0, pinLen);
  const Y0 = (feetPx[0] - H / 2) * k;
  const Yc = (s: number) => Y0 - eff(s) * k;
  const F = anchors.map((a, i) => Yc(a) - (feetPx[i] - H / 2) * k);
  F[0] = 0;
  const xw = (px: number) => (px - W / 2) * k;
  const gestures = secs.map((s) => (s.dataset.gestos || "").split(",").map((g) => g.trim()).filter(Boolean));
  const gi = secs.findIndex((s) => s.hasAttribute("data-ouro"));
  return {
    W, H, mobile, Vh, k, fov: FOV, dist, shift: 0.36, Y0, anchors, F, t, gestures,
    goldY: gi > 0 ? F[gi] : null,
    xL: xw(xPx[1]), xR: xw(xPx[t + 1]),
    pinStart, pinEnd, walkStart, walkEnd, maxScroll,
  };
}

export const effScroll = (L: Layout, s: number) => s - clamp(s - L.pinStart, 0, L.pinEnd - L.pinStart);
export const camCenterY = (L: Layout, s: number) => L.Y0 - effScroll(L, s) * L.k;

/** Elevador: segura um pouco em cada parada e desce no meio do caminho. */
const hold = (p: number) => smooth((p - 0.18) / 0.64);

export type Beat = {
  camY: number;
  cageL: number; cageR: number;   // onde cada gaiola quer estar
  walkX: number;                  // para onde o Dino quer andar
  stop: number;                   // parada mais perto (-1 andando de elevador)
  riding: boolean;
};

export function beat(L: Layout, s: number): Beat {
  const A = L.anchors, F = L.F, t = L.t, n = A.length, e = (x: number) => effScroll(L, x);
  let stop = -1, riding = false;
  /** Um trecho do elevador entre duas paradas. */
  const seg = (a: number, b: number, i0: number, i1: number) => {
    const span = e(b) - e(a);
    const p = span > 1 ? clamp((e(s) - e(a)) / span) : 1;
    const q = hold(p);
    stop = q <= 0.001 ? i0 : q >= 0.999 ? i1 : -1;
    riding = stop < 0;
    return lerp(F[i0], F[i1], q);
  };
  let cageL = F[t], cageR = F[t];
  if (s <= A[t]) {
    let j = 0;
    while (j < t - 1 && s > A[j + 1]) j++;
    cageL = seg(A[j], A[j + 1], j, j + 1);
  } else stop = t;
  const startR = Math.max(L.pinEnd, L.walkEnd);
  if (s > startR) {
    if (s <= A[t + 1]) cageR = seg(startR, A[t + 1], t, t + 1);
    else {
      let j = t + 1;
      while (j < n - 2 && s > A[j + 1]) j++;
      cageR = seg(A[j], A[j + 1], j, j + 1);
    }
  }
  const wp = clamp((s - L.walkStart) / Math.max(1, L.walkEnd - L.walkStart));
  return { camY: camCenterY(L, s), cageL, cageR, walkX: lerp(L.xL, L.xR, wp), stop, riding };
}

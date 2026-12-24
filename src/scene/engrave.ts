// Letras na terra: o texto de cada painel ".terra" é desenhado numa imagem de relevo
// (branco = alto), na mesma posição em que está na página. O shader da terra usa essa
// imagem para levantar as letras da própria terra, com luz, sombra e o ouro do preço.
// O texto de verdade continua na página (transparente), para leitores de tela, busca e cópia.

export const ATLAS = 2048;           // 4 quadrantes de 1024 × 3 canais = 12 vagas
const Q = 1024, PAD = 10, MAX_SCALE = 2.4;

export type Slot = {
  sec: number;                       // data-parada da seção
  doc: { x: number; y: number; w: number; h: number }; // painel na página (px, com a rolagem)
  uv: [number, number, number, number];                 // u0, v0 (embaixo), u1, v1 (em cima)
  ch: number;                        // canal (0, 1, 2) + 3 * quadrante
  gold: number;                      // vaga do ouro (-1 = não tem)
  goldUv: [number, number, number, number];
};

const CH = ["rgb(255,0,0)", "rgb(0,255,0)", "rgb(0,0,255)"];

export function buildAtlas(canvas: HTMLCanvasElement, onlyTitles = false): Slot[] {
  canvas.width = canvas.height = ATLAS;
  const ctx = canvas.getContext("2d")!;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, ATLAS, ATLAS);
  const panels = [...document.querySelectorAll<HTMLElement>("[data-parada] .terra")];
  const slots: Slot[] = [];
  let next = 0;
  const take = () => (next < 12 ? next++ : -1);
  for (const el of panels) {
    const sec = +(el.closest<HTMLElement>("[data-parada]")!.dataset.parada || 0);
    const r = el.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) continue;
    const s = take();
    if (s < 0) break;
    const hasGold = !onlyTitles && !!el.querySelector("[data-ouro-texto], .inclui li");
    const g = hasGold ? take() : -1;
    const w = r.width + PAD * 2, h = r.height + PAD * 2;
    const scale = Math.min(Q / w, Q / h, MAX_SCALE);
    const ox = (Math.floor(s / 3) % 2) * Q, oy = Math.floor(s / 6) * Q;
    const gx = g < 0 ? 0 : (Math.floor(g / 3) % 2) * Q, gy = g < 0 ? 0 : Math.floor(g / 6) * Q;
    const draw = (slot: number, qx: number, qy: number, fn: (c: CanvasRenderingContext2D) => void) => {
      if (slot < 0) return;
      ctx.save();
      ctx.beginPath(); ctx.rect(qx, qy, Q, Q); ctx.clip();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = ctx.strokeStyle = CH[slot % 3];
      ctx.translate(qx, qy);
      ctx.scale(scale, scale);
      ctx.translate(PAD - r.left, PAD - r.top);
      fn(ctx);
      ctx.restore();
    };
    draw(s, ox, oy, (c) => paintPanel(c, el, false, onlyTitles));
    draw(g, gx, gy, (c) => paintPanel(c, el, true));
    const u0 = ox / ATLAS, u1 = (ox + w * scale) / ATLAS;
    const vTop = 1 - oy / ATLAS, vBot = 1 - (oy + h * scale) / ATLAS;
    slots.push({
      sec,
      doc: { x: r.left - PAD, y: r.top + scrollY - PAD, w, h },
      uv: [u0, vBot, u1, vTop],
      ch: s, gold: g,
      goldUv: [gx / ATLAS, 1 - (gy + h * scale) / ATLAS, (gx + w * scale) / ATLAS, 1 - gy / ATLAS],
    });
  }
  return slots;
}

/** Desenha o texto e os enfeites de um painel. gold = só o que é de ouro. */
function paintPanel(c: CanvasRenderingContext2D, el: HTMLElement, gold: boolean, onlyTitles = false) {
  const isGold = (n: Element | null) => !!n?.closest("[data-ouro-texto]");
  // texto, palavra por palavra, exatamente onde a página colocou
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest(".btn, .sr, [hidden], svg")) continue;
    const det = parent.closest("details");
    if (det && !det.open && !parent.closest("summary")) continue;   // resposta fechada não aparece
    if (gold !== isGold(parent)) continue;
    if (onlyTitles && !parent.closest("h2")) continue;
    const cs = getComputedStyle(parent);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    c.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    if ("letterSpacing" in c) (c as any).letterSpacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
    const text = node.textContent || "";
    for (const m of text.matchAll(/\S+/g)) {
      range.setStart(node, m.index!);
      range.setEnd(node, m.index! + m[0].length);
      const rects = range.getClientRects();
      if (!rects.length) continue;
      const rc = rects[0];
      const tm = c.measureText(m[0]);
      const asc = tm.fontBoundingBoxAscent || parseFloat(cs.fontSize) * 0.8;
      c.fillText(m[0], rc.left, rc.top + asc);
    }
  }
  const box = (q: string, fn: (r: DOMRect, e: HTMLElement) => void) =>
    el.querySelectorAll<HTMLElement>(q).forEach((e) => { const r = e.getBoundingClientRect(); if (r.width) fn(r, e); });
  if (onlyTitles) return;
  if (gold) {
    // pepitas no começo de cada item do plano
    box(".inclui li", (r) => nugget(c, r.left + 8, r.top + Math.min(r.height, 24) / 2, 5.5));
    return;
  }
  c.lineJoin = c.lineCap = "round";
  // bordas em relevo: cartão do plano, chips, linhas da tabela, perguntas
  c.lineWidth = 2.5;
  box(".plano-cartao", (r) => { c.beginPath(); c.roundRect(r.left + 1, r.top + 1, r.width - 2, r.height - 2, 18); c.stroke(); });
  c.lineWidth = 1.8;
  box(".chips li", (r) => { c.beginPath(); c.roundRect(r.left + 1, r.top + 1, r.width - 2, r.height - 2, r.height / 2); c.stroke(); });
  box(".faq details", (r) => { c.beginPath(); c.roundRect(r.left + 1, r.top + 1, r.width - 2, r.height - 2, 14); c.stroke(); });
  box(".comparacao tbody tr", (r) => c.fillRect(r.left, r.top - 1, r.width, 2));
  box(".inclui li", (r) => nugget(c, r.left + 8, r.top + Math.min(r.height, 24) / 2, 5.5));
  // os ícones viram fósseis gravados
  box("[data-fossil]", (r, e) => fossil(c, e.dataset.fossil!, r.left + r.width / 2, r.top + r.height / 2, Math.min(r.width, r.height)));
}

function nugget(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
  c.beginPath();
  c.moveTo(x - s, y + s * 0.2); c.lineTo(x - s * 0.4, y - s * 0.9); c.lineTo(x + s * 0.7, y - s * 0.6);
  c.lineTo(x + s, y + s * 0.4); c.lineTo(x + s * 0.1, y + s * 0.95); c.closePath(); c.fill();
}

/** Fósseis desenhados em linhas (viram relevo): concha, folha, trilobita, peixe, osso, crânio. */
export function fossil(c: CanvasRenderingContext2D, kind: string, x: number, y: number, size: number) {
  const s = size / 2;
  c.save();
  c.translate(x, y);
  c.lineWidth = Math.max(1.6, s * 0.11);
  c.lineCap = c.lineJoin = "round";
  c.beginPath();
  if (kind === "concha") {
    // amonite: espiral com costelas
    let first = true;
    for (let a = 0; a <= Math.PI * 5; a += 0.12) {
      const r = s * 0.08 * Math.exp(0.17 * a);
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (first) { c.moveTo(px, py); first = false; } else c.lineTo(px, py);
    }
    c.stroke();
    c.lineWidth *= 0.6;
    for (let a = Math.PI * 2; a <= Math.PI * 5; a += 0.42) {
      const r1 = s * 0.08 * Math.exp(0.17 * (a - Math.PI * 2)), r2 = s * 0.08 * Math.exp(0.17 * a);
      c.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); c.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
    }
    c.stroke();
  } else if (kind === "folha") {
    // samambaia: caule curvo com folhinhas alternadas
    c.moveTo(-s * 0.1, s * 0.95); c.quadraticCurveTo(s * 0.25, 0, -s * 0.05, -s * 0.95); c.stroke();
    for (let i = 0; i < 7; i++) {
      const t = i / 7, py = s * 0.8 - t * s * 1.6, px = s * 0.12 * Math.sin(t * 3) ;
      const len = s * (0.55 - t * 0.4);
      c.beginPath(); c.ellipse(px - len * 0.55, py, len * 0.55, s * 0.09, -0.35, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(px + len * 0.55, py - s * 0.08, len * 0.55, s * 0.09, 0.35, 0, Math.PI * 2); c.fill();
    }
  } else if (kind === "trilobita") {
    c.ellipse(0, 0, s * 0.62, s * 0.92, 0, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(-s * 0.2, -s * 0.7); c.lineTo(-s * 0.2, s * 0.85); c.moveTo(s * 0.2, -s * 0.7); c.lineTo(s * 0.2, s * 0.85); c.stroke();
    c.beginPath(); c.arc(0, -s * 0.52, s * 0.5, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
    c.lineWidth *= 0.6; c.beginPath();
    for (let i = 0; i < 6; i++) { const py = -s * 0.25 + i * s * 0.2, half = Math.sqrt(Math.max(0, 1 - (py / (s * 0.92)) ** 2)) * s * 0.6; c.moveTo(-half, py); c.lineTo(half, py); }
    c.stroke();
  } else if (kind === "peixe") {
    // espinha de peixe: cabeça, coluna, costelas e cauda
    c.moveTo(-s * 0.95, 0); c.lineTo(s * 0.55, 0); c.stroke();
    c.beginPath(); c.moveTo(-s * 0.95, 0); c.quadraticCurveTo(-s * 0.7, -s * 0.42, -s * 0.45, -s * 0.05); c.quadraticCurveTo(-s * 0.7, s * 0.42, -s * 0.95, 0); c.stroke();
    c.beginPath(); c.arc(-s * 0.72, -s * 0.06, s * 0.06, 0, Math.PI * 2); c.fill();
    c.beginPath();
    for (let i = 0; i < 6; i++) { const px = -s * 0.32 + i * s * 0.16, h = s * (0.42 - Math.abs(i - 2) * 0.05); c.moveTo(px + s * 0.08, -h); c.quadraticCurveTo(px, 0, px + s * 0.08, h); }
    c.moveTo(s * 0.55, 0); c.lineTo(s * 0.95, -s * 0.38); c.moveTo(s * 0.55, 0); c.lineTo(s * 0.95, s * 0.38);
    c.stroke();
  } else if (kind === "osso") {
    c.rotate(-0.6);
    c.lineWidth = s * 0.26; c.moveTo(-s * 0.6, 0); c.lineTo(s * 0.6, 0); c.stroke();
    for (const sx of [-1, 1]) { c.beginPath(); c.arc(sx * s * 0.68, -s * 0.16, s * 0.2, 0, Math.PI * 2); c.arc(sx * s * 0.68, s * 0.16, s * 0.2, 0, Math.PI * 2); c.fill(); }
  } else {
    // crânio de dinossauro (de lado): contorno, olho, narina e dentes
    c.moveTo(-s * 0.9, -s * 0.05); c.quadraticCurveTo(-s * 0.85, -s * 0.6, -s * 0.2, -s * 0.62); c.quadraticCurveTo(s * 0.6, -s * 0.55, s * 0.95, -s * 0.12);
    c.lineTo(s * 0.9, s * 0.15); c.lineTo(-s * 0.3, s * 0.3); c.quadraticCurveTo(-s * 0.8, s * 0.35, -s * 0.9, -s * 0.05); c.stroke();
    c.beginPath(); c.arc(-s * 0.38, -s * 0.25, s * 0.16, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(s * 0.62, -s * 0.22, s * 0.07, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.moveTo(s * 0.85, s * 0.17);
    for (let i = 0; i < 6; i++) { const px = s * 0.8 - i * s * 0.18; c.lineTo(px - s * 0.05, s * 0.36); c.lineTo(px - s * 0.1, s * 0.22); }
    c.stroke();
    c.beginPath(); c.moveTo(-s * 0.3, s * 0.3); c.quadraticCurveTo(s * 0.2, s * 0.62, s * 0.7, s * 0.38); c.stroke();
  }
  c.restore();
}

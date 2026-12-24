import "@fontsource/dynapuff/500.css";
import "@fontsource/dynapuff/600.css";
import "@fontsource/figtree/400.css";
import "@fontsource/figtree/600.css";
import "@fontsource/figtree/700.css";
import "./styles.css";
import Lenis from "lenis";
import { initSite } from "./ui/site";
import { createWorld } from "./scene/world";

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const params = new URLSearchParams(location.search);
const quality = Number(params.get("q")) || (innerWidth < 861 ? 0.55 : 1);

// rolagem suave (desligada para quem pediu menos movimento no sistema)
const lenis = reduceMotion ? null : new Lenis({ lerp: 0.11, anchors: { offset: -88 } as any });
const site = initSite();

function hasWebGL() {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}
function semTresD() {
  document.getElementById("cena")!.hidden = true;
  document.getElementById("sem-3d")!.hidden = false;
  if (!lenis) return;
  const loop = (t: number) => { lenis.raf(t); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}

if (!hasWebGL()) semTresD();
else {
  const loading = document.createElement("p");
  loading.className = "carregando";
  loading.textContent = "O Dinno está chegando…";
  document.querySelector("#topo .lugar-dino")?.append(loading);
  // Embaixo da terra o texto fica num cartão de vidro escuro (padrão). Para ver as outras versões
  // que testamos: ?estilo=terra (tudo em relevo na terra) ou ?estilo=misto (só o título na terra).
  const estilo = (["terra", "misto", "vidro"] as const).find((e) => e === new URLSearchParams(location.search).get("estilo")) ?? "vidro";
  document.documentElement.classList.add("estilo-" + estilo);
  try {
    const world = createWorld({
      letras: estilo === "vidro" ? "nenhuma" : estilo === "misto" ? "titulos" : "tudo",
      canvas: document.getElementById("cena") as HTMLCanvasElement,
      dinoUrl: "personagem/Dino.vrm",
      quality, reduceMotion,
      getScroll: () => scrollY,
      beforeFrame: (t) => lenis?.raf(t),
      onLoaded: () => loading.remove(),
      onError: (e) => { console.error(e); loading.remove(); document.getElementById("sem-3d")!.hidden = false; },
      onDepth: (u) => site.setUnderground(u),
    });
    // mudou o tamanho da tela, carregou a fonte ou abriu uma dúvida: mede tudo de novo
    // (no próximo quadro; se o navegador atrasar os quadros, um temporizador garante)
    let pending = 0, timer = 0, dirty = false;
    const run = () => { if (!dirty) return; dirty = false; cancelAnimationFrame(pending); clearTimeout(timer); world.relayout(); };
    const again = () => { dirty = true; cancelAnimationFrame(pending); clearTimeout(timer); pending = requestAnimationFrame(run); timer = window.setTimeout(run, 150); };
    addEventListener("resize", again);
    document.fonts?.ready.then(again);
    const ro = new ResizeObserver(again);
    ro.observe(document.querySelector("main")!);
    // um painel pode mudar de tamanho sem mudar a página (ex.: abrir uma dúvida): refaz as letras na terra
    document.querySelectorAll(".painel").forEach((el) => ro.observe(el));
    document.addEventListener("toggle", again, true);
    (window as any).dinoSite = { world, lenis };
  } catch (e) {
    console.error(e);
    semTresD();
  }
}

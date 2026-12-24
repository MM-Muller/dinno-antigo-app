// A parte da página que não é 3D: configuração (preço, venda ou lista), cadastro e navegação.
import { SITE } from "../config";

export function initSite() {
  const $ = <T extends Element>(sel: string) => document.querySelector<T>(sel);
  const $$ = <T extends Element>(sel: string) => [...document.querySelectorAll<T>(sel)];
  const venda = SITE.modo === "venda" && !!SITE.checkoutUrl;

  // ---------------------------------------------------------------- preço e botões
  const preco = $<HTMLElement>("[data-preco]")!;
  if (SITE.preco) { preco.textContent = SITE.preco; preco.classList.remove("em-breve"); }
  else preco.classList.add("em-breve");
  const nota = $<HTMLElement>("[data-preco-nota]")!;
  if (SITE.preco && SITE.precoNota) { nota.textContent = SITE.precoNota; nota.hidden = false; }
  const atual = $<HTMLElement>("[data-atualizacoes]")!;
  if (SITE.atualizacoes) { atual.textContent = SITE.atualizacoes; atual.hidden = false; }

  const plano = $<HTMLAnchorElement>("[data-cta-plano]")!;
  const principal = $<HTMLAnchorElement>("[data-cta-principal]")!;
  if (venda) {
    plano.textContent = "Comprar o Dinno";
    plano.href = SITE.checkoutUrl;
    plano.rel = "noopener";
    $$<HTMLElement>("[data-so-lista]").forEach((el) => el.remove());
  } else {
    plano.addEventListener("click", (e) => { e.preventDefault(); abrir(); });
  }
  principal.textContent = venda ? "Quero o meu Dinno" : "Quero o meu Dinno";

  // ---------------------------------------------------------------- rodapé
  for (const a of $$<HTMLAnchorElement>("[data-link]")) {
    const url = (SITE as any)[a.dataset.link!];
    if (url) { a.href = url; a.hidden = false; }
  }
  const email = $<HTMLAnchorElement>("[data-email]")!;
  if (SITE.email) { email.href = `mailto:${SITE.email}`; email.hidden = false; }
  $("[data-ano]")!.textContent = String(new Date().getFullYear());

  // ---------------------------------------------------------------- cadastro (lista de espera)
  const dlg = $<HTMLDialogElement>("#registro")!;
  const form = dlg.querySelector("form")!;
  const msg = form.querySelector<HTMLElement>(".registro-msg")!;
  const enviar = form.querySelector<HTMLButtonElement>("[data-enviar]")!;
  function abrir() {
    msg.textContent = ""; msg.classList.remove("erro");
    dlg.showModal();
    form.querySelector<HTMLInputElement>("input[name=email]")?.focus();
  }
  $$("[data-registrar]").forEach((b) => b.addEventListener("click", abrir));
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });   // clicou fora: fecha

  form.addEventListener("submit", async (e) => {
    const sub = (e as SubmitEvent).submitter as HTMLButtonElement | null;
    if (sub?.value === "cancelar") return;           // o × fecha o diálogo
    e.preventDefault();
    const data = new FormData(form);
    const mail = String(data.get("email") || "").trim();
    msg.classList.add("erro");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { msg.textContent = "Confira o e-mail: falta alguma parte."; return; }
    if (!data.get("aceite")) { msg.textContent = "Marque que aceita receber os e-mails do Dinno."; return; }
    if (!SITE.cadastroUrl) {
      msg.textContent = import.meta.env.DEV
        ? "Falta configurar o endereço do cadastro (cadastroUrl em src/config.ts)."
        : "O cadastro abre em breve. Volte daqui a pouco.";
      return;
    }
    msg.classList.remove("erro");
    msg.textContent = "Enviando…";
    enviar.disabled = true;
    try {
      const res = await fetch(SITE.cadastroUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          nome: String(data.get("nome") || "").trim(), email: mail, sistema: data.get("sistema"),
          ia: data.get("ia"), beta: !!data.get("beta"), origem: location.href,
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      form.innerHTML = `<div class="registro-ok"><h2>Você está na lista!</h2>
        <p class="registro-sub">Avisamos no ${mail.replace(/[<>&"]/g, "")} quando o Dinno estiver pronto para baixar.</p>
        <p style="margin-top:18px"><button class="btn" type="submit" value="cancelar">Fechar</button></p></div>`;
    } catch {
      msg.classList.add("erro");
      msg.textContent = "Não deu para enviar agora. Tente de novo em alguns minutos.";
    } finally { enviar.disabled = false; }
  });

  // ---------------------------------------------------------------- barra de cima: clara no céu, escura embaixo da terra
  const nav = $<HTMLElement>(".nav")!;
  const navLogo = nav.querySelector<HTMLImageElement>(".nav-logo img")!;
  return {
    setUnderground(on: boolean) {
      nav.classList.toggle("escura", on);
      navLogo.src = on ? "marca/dinno-logo-escuro.webp" : "marca/dinno-logo-claro.webp";
    },
  };
}

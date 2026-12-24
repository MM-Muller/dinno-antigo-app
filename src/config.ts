// Configuração do site: é aqui que você liga a venda e o cadastro quando estiverem prontos.
// Depois de mudar, rode `npm run build` e publique a pasta dist/.

export const SITE = {
  /** "lista": ainda não vende, o botão leva para a lista de espera.
   *  "venda": mostra o preço e o botão leva para o checkout (checkoutUrl). */
  modo: "lista" as "lista" | "venda",

  /** Preço que aparece no cartão (ex.: "R$ 197"). Vazio = "Preço de lançamento em breve". */
  preco: "",
  /** Linha embaixo do preço (ex.: "pagamento único"). */
  precoNota: "pagamento único",
  /** Item de atualizações no cartão do plano. Vazio = não mostra. */
  atualizacoes: "1 ano de atualizações",

  /** Link do checkout (Hotmart, Kiwify, Paddle, Lemon Squeezy…). Usado no modo "venda". */
  checkoutUrl: "",

  /** Endereço que recebe o cadastro (POST com JSON: nome, email, sistema, ia, beta).
   *  Ex.: um formulário do Formspree, um webhook ou o seu servidor de licenças. */
  cadastroUrl: "",

  /** E-mail de suporte (rodapé). Vazio = não mostra. */
  email: "",

  /** Páginas legais (rodapé). Vazio = não mostra o link. */
  termosUrl: "",
  privacidadeUrl: "",
};

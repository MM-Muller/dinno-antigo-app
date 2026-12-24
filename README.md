# Site do Dinno

Site de venda do Dinno (projeto separado do app). O próprio Dinno (o mesmo `Dino.vrm` do app, copiado em `public/personagem/`) aparece em 3D num dia de sol, em cima da grama,
e desce de elevador de mina pela terra conforme a página rola: passa por camadas de terra com pedrinhas e fósseis,
atravessa o túnel andando por trás do painel de vidro e desce pelo outro poço até as dúvidas.

## Como abrir no seu computador

Precisa do Node.js 20 ou mais novo (https://nodejs.org).

```bash
cd dino-site
npm install      # só na primeira vez
npm run dev      # abre em http://localhost:5173
```

Sem Node: a pasta `dist/` já vem pronta no seu computador. Rode `cd dino-site/dist && python3 -m http.server 5173` e abra http://localhost:5173
(abrir o `index.html` direto com dois cliques não funciona: o navegador bloqueia o arquivo do Dinno).

## O que configurar antes de vender

Tudo fica em `src/config.ts`:

- `modo`: `"lista"` enquanto não vende (os botões levam para a lista de espera) ou `"venda"`.
- `preco` e `precoNota`: o preço que aparece no cartão (vazio mostra "Preço de lançamento em breve").
- `checkoutUrl`: o link do pagamento (Hotmart, Kiwify, Paddle, Lemon Squeezy…), usado no modo `"venda"`.
- `cadastroUrl`: o endereço que recebe o cadastro da lista (um POST com JSON: nome, email, sistema, ia, beta).
  Pode ser um formulário do Formspree, um webhook ou o seu servidor de licenças. Sem ele, o formulário avisa que o cadastro abre em breve.
- `email`, `termosUrl`, `privacidadeUrl`: aparecem no rodapé quando preenchidos.

Os textos ficam no `index.html`.

## Publicar

```bash
npm run build    # gera a pasta dist/
```

Suba a pasta `dist/` em qualquer hospedagem de site estático: Netlify, Vercel, Cloudflare Pages, GitHub Pages ou a
hospedagem do seu domínio. Não precisa de servidor.

Com o repositório no GitHub, a Vercel, a Netlify e a Cloudflare Pages publicam sozinhas a cada push: comando de build
`npm run build`, pasta de saída `dist`. Por isso a `dist/` e a `node_modules/` ficam fora do Git (`.gitignore`).

## Subir no GitHub

```bash
cd dino-site
git init
git add .
git commit -m "Site do Dinno"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/dino-site.git   # crie o repositório vazio no GitHub antes
git push -u origin main
```

## Como é feito

- **Vite + TypeScript**: gera um site estático, leve e rápido de carregar.
- **Three.js**: a cena 3D (céu, grama, o corte de terra, a mina, os elevadores).
- **Paisagem pintada em camadas**: montanhas, serra, floresta (com dois dinossauros pescoçudos ao longe), campo, nuvens e pterossauros são pinturas em `public/cenario/`, colocadas a distâncias diferentes. Quando a página rola, as de longe se mexem menos. As pinturas saem dos scripts em `ferramentas/` (Python), então dá para refazer com outras cores.
- **@pixiv/three-vrm**: carrega o Dinno. As animações (respirar, piscar, acenar, apontar, pensar e andar) vêm do app.
- **Lenis**: rolagem suave. Quem pede "reduzir movimento" no sistema fica com a rolagem normal.
- **Fontes**: DynaPuff (a da logo) nos títulos e Figtree no texto, dentro do próprio site (não depende do Google Fonts).
- São 9 paradas do elevador, e cada seção cabe inteira na tela: 4 no poço da esquerda (início, conversa, o que ele faz, como funciona), o túnel (sem texto: só o Dinno atravessando) e 4 no poço da direita (custo, conexões, preço, dúvidas).
- **Cartões embaixo da terra:** no céu o cartão é de vidro claro; embaixo da terra é de vidro escuro, cor de terra, com borda quente como a luz do lampião. Os ícones são fósseis (concha, folha, trilobita, peixe, osso e crânio) e o preço fica em dourado, perto do veio de ouro.
  - Também ficaram prontas duas versões que testamos, para comparar: `?estilo=terra` no fim do endereço mostra todo o texto em relevo na própria terra (o Dinno passa na frente e a luz do lampião revela as letras) e `?estilo=misto` mostra só o título em relevo, com o resto no cartão. Quem faz o relevo é `src/scene/engrave.ts` junto com o shader da terra.
- Para mudar as paradas, mexa só no `index.html`: cada seção tem `data-parada` (a ordem), `data-lado` (`E` = poço da esquerda, `T` = túnel, `D` = poço da direita) e `data-gestos` (o que o Dinno faz parado ali: `acenar`, `apontar`, `apresentar`, `pensar`, ou `pensando` para ficar pensando). A seção com `data-ouro` ganha o veio de ouro na terra.
- Sem 3D (computador sem WebGL), aparece uma imagem do Dinno no lugar.

Arquivos principais:

| Arquivo | O que tem |
|---|---|
| `index.html` | Os textos e as seções |
| `src/config.ts` | Preço, checkout, cadastro e links |
| `src/styles.css` | O visual (vidro líquido, botões, celular) |
| `src/scene/choreo.ts` | Como a rolagem vira posição da câmera, dos elevadores e do Dinno |
| `src/scene/dino.ts` | O Dinno e as animações |
| `src/scene/surface.ts` | Céu, paisagem pintada, nuvens, pterossauros e grama |
| `src/scene/underground.ts` | As camadas de terra, as letras em relevo, as pedrinhas e os fósseis |
| `src/scene/engrave.ts` | Transforma o texto das seções na imagem de relevo das letras na terra |
| `src/scene/mine.ts` | Poços, torre com roldana, túnel, lampiões e elevadores |
| `public/cenario/` | As pinturas da paisagem (WebP) |
| `ferramentas/` | Scripts que pintam a paisagem, as nuvens e o pterossauro, e `exportar_webp.py` que gera os arquivos de `public/cenario/` (precisam de Python com numpy, Pillow, OpenCV e cairocffi) |

## Licenças

Three.js, three-vrm, Lenis e Vite: MIT. Fontes DynaPuff e Figtree: SIL Open Font License (uso comercial liberado).
O personagem e a logo são do Dinno. Claude, ChatGPT e Grok aparecem só como nomes das IAs compatíveis.

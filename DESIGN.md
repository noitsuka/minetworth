---
name: MiNetworth
description: Finanças pessoais em pt-BR. Saldo, contas a pagar, cartões e a projeção do mês, num painel claro com uma cor de marca.
colors:
  fundo: "light-dark(#f4f6f5, #0e1311)"
  superficie: "light-dark(#ffffff, #151b18)"
  superficie-elevada: "light-dark(#ffffff, #1b2320)"
  superficie-sutil: "light-dark(#eef1ef, #1f2824)"
  borda: "light-dark(#e1e6e3, #27312c)"
  borda-controle: "light-dark(#8a958f, #5a6a63)"
  texto: "light-dark(#131a17, #e7edea)"
  texto-secundario: "light-dark(#4f5b55, #a8b4ae)"
  texto-terciario: "light-dark(#5f6b65, #909c96)"
  marca: "light-dark(#12754e, #3fbf89)"
  marca-forte: "light-dark(#0d5f3f, #5ccb9c)"
  marca-suave: "light-dark(#e3f1ea, #183327)"
  sobre-marca: "light-dark(#ffffff, #062016)"
  entrada: "light-dark(#12754e, #2eb27e)"
  alerta: "light-dark(#b3261e, #ff7a6e)"
  alerta-suave: "light-dark(#fce9e7, #3a1d1a)"
  atencao: "light-dark(#8a5300, #f2b350)"
  atencao-suave: "light-dark(#fff2d9, #33280f)"
  previsto: "light-dark(#5b6b8c, #9aaacb)"
  previsto-suave: "light-dark(#e9edf5, #222a3a)"
  foco: "light-dark(#1d5fd6, #7aa7ff)"
  cat-jade: "light-dark(#216736, #0aa286)"
  cat-azul: "light-dark(#2967e0, #4c7ede)"
  cat-ambar: "light-dark(#986a11, #c68f01)"
  cat-coral: "light-dark(#ed636d, #d65f64)"
  cat-violeta: "light-dark(#8f76f3, #9f86f8)"
  cat-oliva: "light-dark(#719445, #8aab5e)"
  cat-ciano: "light-dark(#158eb1, #2ea6c4)"
  cat-rosa: "light-dark(#d04c80, #ec679f)"
  cat-terracota: "light-dark(#9d3b0d, #b55a25)"
  cat-ardosia: "light-dark(#4a5767, #5f6d7d)"
  ordinal-1: "light-dark(#424a46, #bdc7c2)"
  ordinal-2: "light-dark(#636b67, #929b96)"
  ordinal-3: "light-dark(#868f8a, #67706b)"
  grade: "light-dark(#e9edeb, #212a26)"
  zebra: "light-dark(#f5f7f6, #19201d)"
typography:
  display:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.25rem, 1.6rem + 2.8vw, 3.25rem)"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: "-0.03em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.375rem, 1.2rem + 0.8vw, 1.75rem)"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  title-secao:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 650
    lineHeight: 1.5
  legenda:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 650
    lineHeight: 1.5
  valor-indicador:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 750
    lineHeight: 1.2
    fontFeature: "tnum"
  valor-campo:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 700
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  marca:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 800
  botao:
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 650
rounded:
  pequeno: "8px"
  padrao: "12px"
  grande: "16px"
  pilula: "999px"
spacing:
  "1": "0.25rem"
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  "5": "1.25rem"
  "6": "1.5rem"
  "8": "2rem"
  "10": "2.5rem"
  "12": "3rem"
  alvo-minimo: "44px"
  largura-do-formulario: "40rem"
  largura-conteudo: "1180px"
components:
  botao-primario:
    backgroundColor: "{colors.marca}"
    textColor: "{colors.sobre-marca}"
    typography: "{typography.botao}"
    rounded: "{rounded.pequeno}"
    padding: "0 1rem"
    height: "44px"
  botao-primario-hover:
    backgroundColor: "{colors.marca-forte}"
  botao-secundario:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.texto}"
    typography: "{typography.botao}"
    rounded: "{rounded.pequeno}"
    padding: "0 1rem"
    height: "44px"
  botao-secundario-hover:
    backgroundColor: "{colors.superficie-sutil}"
  botao-fantasma:
    backgroundColor: "transparent"
    textColor: "{colors.texto-secundario}"
    typography: "{typography.botao}"
    rounded: "{rounded.pequeno}"
    padding: "0 1rem"
    height: "44px"
  botao-fantasma-hover:
    backgroundColor: "{colors.superficie-sutil}"
    textColor: "{colors.texto}"
  botao-perigo:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.alerta}"
    typography: "{typography.botao}"
    rounded: "{rounded.pequeno}"
    padding: "0 1rem"
    height: "44px"
  botao-perigo-hover:
    backgroundColor: "{colors.alerta-suave}"
  botao-pequeno:
    typography: "{typography.label}"
    padding: "0 0.75rem"
    height: "36px"
  campo:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.texto}"
    rounded: "{rounded.pequeno}"
    padding: "0 0.75rem"
    height: "44px"
  secao:
    backgroundColor: "{colors.superficie}"
    rounded: "{rounded.grande}"
    padding: "1.25rem"
  secao-desktop:
    padding: "1.5rem"
  dialogo:
    backgroundColor: "{colors.superficie-elevada}"
    textColor: "{colors.texto}"
    rounded: "{rounded.grande}"
    padding: "1.25rem"
    width: "480px"
  aviso-alerta:
    backgroundColor: "{colors.alerta-suave}"
    textColor: "{colors.texto}"
    rounded: "{rounded.padrao}"
    padding: "0.75rem 1rem"
  aviso-atencao:
    backgroundColor: "{colors.atencao-suave}"
    textColor: "{colors.texto}"
    rounded: "{rounded.padrao}"
    padding: "0.75rem 1rem"
  aviso-info:
    backgroundColor: "{colors.previsto-suave}"
    textColor: "{colors.texto}"
    rounded: "{rounded.padrao}"
    padding: "0.75rem 1rem"
  etiqueta:
    backgroundColor: "{colors.borda}"
    textColor: "{colors.texto-secundario}"
    typography: "{typography.legenda}"
    rounded: "{rounded.pilula}"
    padding: "1px 0.5rem"
  etiqueta-alerta:
    backgroundColor: "{colors.alerta-suave}"
    textColor: "{colors.alerta}"
  etiqueta-atencao:
    backgroundColor: "{colors.atencao-suave}"
    textColor: "{colors.atencao}"
  etiqueta-marca:
    backgroundColor: "{colors.marca-suave}"
    textColor: "{colors.marca}"
  etiqueta-previsto:
    backgroundColor: "{colors.previsto-suave}"
    textColor: "{colors.previsto}"
  escolha:
    backgroundColor: "transparent"
    textColor: "{colors.texto-secundario}"
    typography: "{typography.label}"
    rounded: "{rounded.pilula}"
    padding: "0 1rem"
    height: "44px"
  escolha-atual:
    backgroundColor: "{colors.marca-suave}"
    textColor: "{colors.texto}"
  item-de-navegacao:
    backgroundColor: "transparent"
    textColor: "{colors.texto-secundario}"
    rounded: "{rounded.pequeno}"
    padding: "0 0.75rem"
    height: "44px"
  item-de-navegacao-atual:
    backgroundColor: "{colors.marca-suave}"
    textColor: "{colors.texto}"
  barra-inferior:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.texto-terciario}"
    typography: "{typography.legenda}"
    height: "56px"
  botao-lancar:
    backgroundColor: "{colors.marca}"
    textColor: "{colors.sobre-marca}"
    rounded: "{rounded.pilula}"
    size: "52px"
  ponto-de-cor:
    backgroundColor: "{colors.cat-ardosia}"
    rounded: "{rounded.pilula}"
    size: "10px"
  barra-de-progresso:
    backgroundColor: "{colors.superficie-sutil}"
    rounded: "{rounded.pilula}"
    height: "8px"
  menu-de-acoes:
    backgroundColor: "{colors.superficie-elevada}"
    textColor: "{colors.texto}"
    rounded: "{rounded.padrao}"
    padding: "0.25rem"
    width: "200px"
  aviso-da-acao:
    backgroundColor: "{colors.texto}"
    textColor: "{colors.superficie}"
    rounded: "{rounded.padrao}"
    padding: "0.75rem 1rem"
  leitura-do-grafico:
    backgroundColor: "{colors.superficie-elevada}"
    textColor: "{colors.texto-secundario}"
    typography: "{typography.legenda}"
    rounded: "{rounded.pequeno}"
    padding: "0.5rem 10px"
---

# Sistema de design: MiNetworth

## Overview

A MiNetworth segue o padrão consolidado da categoria: painel claro, uma cor de marca, indicadores, gráficos e lista de lançamentos. Quem usa Mobills ou Organizze reconhece o mês no topo, o saldo, as contas a pagar, os cartões e as faturas. A régua de acabamento é a do Copilot Money: alinhamento exato, números tabulares, espaçamento constante, nenhum elemento sem função.

A densidade é média. Cada tela é uma coluna de seções brancas sobre um fundo cinza-esverdeado, com títulos curtos, valores alinhados à direita e ações pequenas junto do item a que pertencem. O valor principal de uma tela aparece grande e sozinho; o resto fica em tamanho de leitura. Os componentes são discretos e precisos: bordas finas, sombra de 1 px nas seções, cantos arredondados sem exagero, verde só onde há ação ou dinheiro entrando.

Os temas claro e escuro seguem o sistema operacional (ou a escolha da pessoa) e saem do mesmo token, declarado com `light-dark()`. Movimento existe só para dar continuidade: a página que chega sobe 8 px, o mês desliza no sentido da seta, diálogos e folhas sobem, o link tocado pulsa enquanto a próxima tela não chega. Com `prefers-reduced-motion` nada se desloca nem muda de escala; ficam os esmaecimentos, em até 150 ms.

Características:
- Uma cor de marca (verde-folha) para ação principal, item atual e dinheiro que entra.
- Números em Manrope com algarismos tabulares e sinal de menos tipográfico (−).
- Receita, despesa e alerta sempre com sinal, texto ou ícone além da cor.
- Seções brancas com borda de 1 px, raio de 16 px e sombra mínima.
- Alvos de toque de 44 px; barra inferior com cinco itens abaixo de 1024 px.
- Datas curtas em português: "3 de dez", "3 de dez de 2027".

## Colors

Neutros levemente esverdeados, um verde de marca e três cores de estado (vermelho, âmbar e cinza-azulado), cada uma com uma versão suave para fundos. Todos os pares foram conferidos para WCAG AA: texto com 4,5:1 sobre a superfície, bordas de controle e cores de gráfico com 3:1.

### Verde da marca
- Verde da marca (`marca`): botão primário, item de navegação atual (ícone), escolha selecionada (borda), links, cursor dos campos, linha do saldo até hoje e o botão redondo de lançar.
- Verde da marca escuro (`marca-forte`): hover do botão primário.
- Verde-claro de seleção (`marca-suave`): fundo do item de navegação atual, da escolha selecionada, da Etiqueta de marca, do Aviso de sucesso, do resultado "Livre para gastar" no painel e da seleção de texto.
- Texto sobre verde (`sobre-marca`): texto e ícones dentro do botão primário.

### Neutros
- Fundo cinza-esverdeado (`fundo`): fundo da página.
- Branco de superfície (`superficie`): seções, campos, botão secundário, barra lateral e barra inferior.
- Superfície elevada (`superficie-elevada`): diálogos, folhas, menus e o rótulo flutuante do gráfico. No claro é igual à superfície; no escuro fica um passo mais clara.
- Cinza de apoio (`superficie-sutil`): hover de botões e itens, trilho da barra de progresso, bloco do usuário na barra lateral, esqueleto de carregamento, faixa atrás das colunas do mês lido nos gráficos (com as barras desse mês contornadas por 2 px da superfície, para manterem o contraste e o vão).
- Borda fina (`borda`): contorno das seções, diálogos e menus, divisórias de lista e de tabela, fundo da Etiqueta neutra (visível tanto sobre a superfície quanto sobre um bloco em `superficie-sutil`).
- Grade do gráfico (`grade`): linhas de grade de 1 px, um passo mais recessivas que a borda, para as marcas falarem mais alto.
- Borda de controle (`borda-controle`): contorno de campos, botão secundário e escolhas; linha de base dos gráficos e linha de hoje no gráfico de saldo.
- Texto principal (`texto`), que também é o fundo do AvisoDaAcao (com texto em `superficie`), texto secundário (`texto-secundario`: rótulos, descrições, botão fantasma) e texto terciário (`texto-terciario`: ajuda, eixos, datas pequenas, placeholder).

### Estados
- Verde de entrada (`entrada`): valores positivos com `colorir`, série "Receitas", queda de gasto no comparativo. No claro coincide com a marca; no escuro é um tom mais baixo, dentro da faixa das séries.
- Vermelho de alerta (`alerta`) e fundo de alerta (`alerta-suave`): erro de campo, Aviso e Etiqueta de alerta, botão de apagar, saldo negativo, linha tracejada do zero e faixa abaixo de zero nos gráficos, trecho da barra de consumo que passou de 100%.
- Âmbar de atenção (`atencao`) e fundo de atenção (`atencao-suave`): Aviso e Etiqueta de atenção, alta de gasto no comparativo, barra de consumo a partir de 80% do limite.
- Cinza-azulado do previsto (`previsto`) e fundo do previsto (`previsto-suave`): linha tracejada do saldo futuro, marcador do dia mais apertado, segmento listrado do que ainda vai sair na barra de progresso, Etiqueta de previsto, Aviso informativo.
- Azul de foco (`foco`): contorno de foco do teclado e anel dos campos. Não aparece em nenhum outro papel.

### Séries de gráfico
- Dez cores de categoria (`cat-jade`, `cat-azul`, `cat-ambar`, `cat-coral`, `cat-violeta`, `cat-oliva`, `cat-ciano`, `cat-rosa`, `cat-terracota`, `cat-ardosia`), escolhidas pela pessoa para cada categoria. Aparecem como ponto de cor, barra de categoria e segmento de gráfico, sempre com o nome ao lado.
- No escuro, as cores de série (`entrada` e `cat-*`) ficam entre L 0,57 e 0,69 em OKLCH para não brilharem sobre o fundo.
- Nos relatórios, o que não é categoria usa neutros. Despesas e dívidas vão em `saida` (o mesmo valor de `ordinal-2`), ao lado de receitas em `entrada`. Contas fixas, parcelas e outros gastos usam a rampa `ordinal-1` a `ordinal-3`, um matiz neutro do mais forte ao mais fraco (OKLCH L 0,40, 0,52 e 0,64 no claro; 0,82, 0,68 e 0,535 no escuro), validada como ordinal nos dois temas. O passo forte não chega ao quase preto, que pesava mais que o resto da página, e a ponta fraca fica a 3,33:1 sobre a superfície no claro e 3,42:1 no escuro. As faturas usam a mesma rampa quando ficam em neutros.
- `contexto` (o mesmo valor de `ordinal-3`) pinta as barras que dão fundo a uma linha, como o que se tem e o que se deve no patrimônio. `zebra` alterna os meses na projeção; o texto terciário fica a 5,17:1 sobre ela no claro e 5,83:1 no escuro.
- O par Receitas e Despesas fica abaixo do croma mínimo de propósito; a posição (acima ou abaixo do zero), a legenda e a tabela dizem qual é qual.

### Regras
**Regra da cor única.** O verde é a única cor de marca. Vermelho e âmbar aparecem só em estados de alerta e atenção, nunca como decoração ou destaque de seção.

**Regra do sinal.** Receita, despesa e alerta nunca dependem só de cor. Valores negativos levam o sinal de menos tipográfico (−), entradas com `sinal="sempre"` levam +, alertas levam ícone e texto. Com os valores ocultos, o sinal continua visível ("−R$ ••••").

**Regra da paleta conferida.** Toda cor nova de série é conferida nos dois temas antes de entrar em `tokens.css`: 3:1 de contraste sobre a superfície e, nas cores de categoria, croma mínimo e distância das vizinhas com visão normal e com daltonismo simulado; as rampas são conferidas como sequência ordinal. Os limites e as reprovações aceitas de propósito ficam no comentário do arquivo.

## Typography

Fonte de destaque: Manrope (com ui-sans-serif, system-ui, sans-serif)
Fonte do texto: Manrope
Fonte dos rótulos e números: Manrope com algarismos tabulares

Uma família só, geométrica e legível, com o peso fazendo a hierarquia. Títulos em 700, valor em destaque em 800 com espaçamento negativo, rótulos em 650. O nome da marca não é digitado: é o logotipo desenhado (ver Marca), com as alturas da Manrope 800 num corpo de 1,375 rem.

### Hierarquia
- Display (800, clamp de 2,25 a 3,25 rem, 1,05): o valor principal da tela, como o saldo de hoje no topo do painel, com `Valor destaque`. Um por tela. Exceção: o h1 da landing usa `clamp(2.25rem, 1.2rem + 3.6vw, 4rem)`, 64 px no desktop em duas linhas, só em `src/app/landing.module.css`.
- Headline (700, clamp de 1,375 a 1,75 rem, 1,2): título da página (CabecalhoDaPagina) e o mês do NavegadorDeMes quando é o título.
- Title (700, 1,25 rem, 1,2): título de diálogo e valores dos indicadores.
- Título de seção (700, 1,0625 rem, 1,2): `h2` da Secao e `h3` do Vazio.
- Body (400, 0,9375 rem, 1,5): texto corrido e controles. Descrições param em 62ch; texto do Vazio em 44ch.
- Label (650, 0,8125 rem): rótulo de campo, botão pequeno, datas das listas. O link de seção fica em 600, na cor `texto-secundario`, com seta, e só ganha sublinhado no hover.
- Legenda (650 a 700, 0,75 rem): Etiqueta, eixos de gráfico, itens da barra inferior, linha auxiliar sob um item.
- Valor no campo (700, 1,375 rem): o campo de valor do formulário de lançamento, com prefixo "R$" em texto terciário.

Campos de formulário usam 1 rem para o iOS não ampliar a página no foco.

### Regras
**Regra do algarismo tabular.** Todo número de dinheiro, data e tabela usa `font-variant-numeric: tabular-nums` (classe `valor`, `time`, `table`). Colunas alinham e nada pula quando o valor muda. A única exceção é o número em destaque da tela (`Valor destaque`), em algarismos proporcionais, porque o "1" tabular abre vãos em corpo grande.

**Regra do formato pt-BR.** Datas curtas das listas são "3 de dez" no ano corrente e "3 de dez de 2027" fora dele (`formatarDataCurta`). Mês por extenso com inicial maiúscula no NavegadorDeMes ("Dezembro de 2026"). Dinheiro sempre por `Valor` ou `textoDoValor`, nunca formatado à mão.

## Layout

A área logada tem uma coluna de conteúdo de até 1180 px (`largura-conteudo`), centralizada. A partir de 1024 px, uma barra lateral fixa de 248 px fica à esquerda, com a marca, o botão "Novo lançamento", oito seções, Configurações separada por uma linha e, no pé, o bloco da pessoa com "Ocultar valores" e "Sair". Abaixo de 1024 px a barra lateral some e entra uma barra inferior fixa com cinco itens: Painel, Lançamentos, o botão redondo de lançar no centro, Projeção e "Mais". "Mais" abre uma folha inferior com as outras seções, Configurações, "Ocultar valores" e "Sair"; quando a seção atual só existe na folha, "Mais" fica marcado como atual. A barra mede 65 px (`altura-da-barra-inferior`: itens de 56 px, 4 px de respiro em cima e embaixo e a borda), mais a área segura do aparelho. A página reserva essa altura e mais 32 px no pé, e usa `scroll-padding-bottom` para o foco do teclado não ficar escondido atrás da barra.

Espaçamento em passos de 4 px (`espaco-1` a `espaco-12`). Conteúdo com respiro de 16 px no celular, 24 px a partir de 640 px e 32 px no desktop. Seções separadas por 16 px, 20 px no desktop largo. Formulários de uma coluna param em 40 rem (`largura-do-formulario`); acima de 640 px, pares de campos dividem a linha em duas colunas.

O painel abre com a folha de extrato na largura toda, na ordem em que se faz a conta no papel: o saldo de hoje nas contas do dia a dia (o número em destaque), o recebido e o gasto do mês até hoje e, no mês atual, o que ainda vem até o fim dele (a pagar, a receber quando há, o que só conta depois do dia mais apertado e o guardado em metas), fechando no "Livre para gastar" sobre `marca-suave`. A folha empilha no celular; a partir de 34 rem de largura, põe o saldo de hoje em cima e o mês ao lado da conta; a partir de 56 rem, as três partes ficam lado a lado. A partir de 1100 px, a grade tem duas colunas (5fr e 7fr): a folha e os próximos passos na largura toda; depois "Próximos vencimentos" ao lado de "Evolução", e gastos por categoria ao lado de "Cartões". Abaixo disso tudo empilha. "Próximos vencimentos" vai até o fim do mês, agrupado por dia, sem total no subtítulo (as somas são as da folha, logo acima), com uns cinco itens à vista e o resto em "Mais". O corte cai entre dois dias, então um dia com muitos itens e o grupo "Em atraso" aparecem inteiros, mesmo passando de cinco; cada item tem "Paguei", "Recebi" ou "Transferi" com texto, ou "Pagar fatura". "Evolução" tem o saldo dia a dia do mês e quanto sobrou nos meses anteriores. "Cartões" só aparece com cartão e mostra todos os cartões ativos, cada um com a situação da primeira fatura com saldo, de qualquer mês ("Sem fatura a pagar" só quando nenhuma tem saldo), e o limite usado, sem valor: a fatura do mês já está nos vencimentos, e o saldo de cada conta, que somado é o número do topo, fica em Contas e cartões. O NavegadorDeMes centralizado é o cabeçalho do painel, com "Ocultar valores" à direita (só o ícone abaixo de 640 px); nas outras telas o cabeçalho é CabecalhoDaPagina, título à esquerda e ações à direita.

### Regras
**Regra dos 44 px.** Todo alvo de toque tem no mínimo 44 px (`alvo-minimo`). Botões pequenos e o gatilho de menu têm 36 px com mouse e voltam a 44 px em `pointer: coarse`.

## Elevation & Depth

O sistema é quase plano. A profundidade vem do contraste entre o fundo cinza-esverdeado e as superfícies brancas, com uma borda de 1 px; a sombra só confirma a camada. Sombras usam uma cor esverdeada translúcida no claro e preto mais denso no escuro.

### Sombras
- Baixa (`box-shadow: 0 1px 2px var(--cor-sombra)`): toda Secao em repouso.
- Média (`box-shadow: 0 4px 12px var(--cor-sombra), 0 1px 3px var(--cor-sombra)`): botão redondo de lançar, caixa de leitura dos gráficos, link de pular para o conteúdo.
- Alta (`box-shadow: 0 16px 40px var(--cor-sombra-forte), 0 4px 12px var(--cor-sombra)`): diálogos, folhas, menus de ação e o AvisoDaAcao. Diálogos e folhas escurecem a página com `fundo-do-modal` (`rgb(0 0 0 / 0.35)`), que entra e sai em fade junto com eles.

### Regras
**Regra das três alturas.** Só existem as três sombras dos tokens: baixa para o que está na página, média para o que flutua sobre um elemento, alta para o que cobre a página. Nada de sombra decorativa em hover.

## Shapes

Cantos arredondados em quatro medidas: 8 px nos controles (botões, campos, itens de navegação e de menu), 12 px nos blocos internos (Aviso, AvisoDaAcao, menu de ações, bloco da pessoa), 16 px nos contêineres (Secao, diálogo, folha, esqueleto de carregamento) e pílula para Etiqueta, escolhas, barras de progresso, pontos de cor e a marcação do item atual na barra inferior. Nos gráficos, a ponta das barras arredonda 4 px só do lado do valor; o lado da base fica reto. No celular, diálogos e folhas encostam no pé da tela e só arredondam os cantos de cima. A marca não tem ladrilho nem cantos arredondados (ver Marca).

Bordas são sempre de 1 px: `borda` para separar, `borda-controle` para o que recebe clique ou digitação. Categorias aparecem como pontos de 10 px; "Outras" usa um anel vazio em texto terciário.

## Components

Cada componente tem uma função e o mesmo visual em todas as telas.

### Botões
- Forma: cantos de 8 px, altura de 44 px, texto em 650.
- Primário: fundo verde da marca, texto sobre verde, padding horizontal de 16 px. Uma ação primária por contexto.
- Secundário: superfície branca com borda de controle. É o padrão de ações dentro de um item, como "Paguei" e "Pagar fatura".
- Fantasma: sem fundo, texto secundário. Setas do NavegadorDeMes e ações de baixo peso.
- Perigo: superfície branca, borda e texto vermelhos. Só para apagar ou desfazer algo sem volta.
- Pequeno: 36 px de altura e texto de 0,8125 rem; 44 px em toque. Só ícone: quadrado, exige `aria-label`.
- Hover e foco: troca de fundo em 150 ms, só com mouse (`@media (hover: hover)`); ao pressionar, o fundo do hover aparece no primeiro quadro, sem transição, e o botão encolhe a 0,97 (`escala-pressao`) em 100 ms. No toque e com movimento reduzido, que tira a escala, o fundo na pressão é a resposta. Desabilitado a 55% de opacidade. Foco com contorno azul de 2 px afastado 2 px.
- Pendente: botão de envio com `pendente` e `rotuloPendente` ("Salvando…"). Os dois rótulos ocupam a mesma célula, então a largura não muda. O botão ganha `aria-busy` e `aria-disabled`, continua focável, com opacidade cheia e cursor de progresso, e um clique repetido não reenvia. Exceção: no filtro de Lançamentos (formulário GET do `next/form`), o pendente mostra `aria-busy` e o anel sem bloquear, porque um envio novo só troca a busca; depois do envio, o foco volta ao campo que enviou. Um anel aberto de 1em aparece depois de 120 ms (`atraso-pendente`) e gira em 800 ms. No botão só com ícone, o anel toma o lugar do ícone e o rótulo pendente fica só para o leitor de tela. Com movimento reduzido não há anel: o conteúdo esmaece para 0,7 (`opacidade-pendente`, ver Movimento). Em cores forçadas o anel continua aberto. Nunca `disabled` junto com `pendente`.
- BotaoDeEnvio: o mesmo pendente nos formulários de um botão só de Server Component ("Ocultar valores" e "Sair" da barra lateral, "Ocultar valores" do painel), lido do próprio formulário com `useFormStatus`. No "Ocultar valores" do painel, o ícone fica também no rótulo pendente, para o botão não ficar vazio abaixo de 640 px. Na barra lateral, as células da pilha alinham ao início: "Saindo…" é mais largo que "Sair", e centralizado o ícone sairia da vertical do "Ocultar valores".

### Etiquetas e escolhas
- Etiqueta: pílula de legenda em 700 nos tons neutro, marca, atenção, alerta e previsto. Alerta e atenção sempre com ícone (CircleAlert e TriangleAlert quando nenhum é passado).
- EscolhaPorLink e opções de rádio: pílulas de 44 px com borda de controle, texto em 600; a escolhida ganha borda verde, fundo verde-claro e, no EscolhaPorLink, um ícone de visto. Trocam a página por link e funcionam sem JavaScript. O visto existe em todas as pílulas, fechado com largura 0, e abre em 150 ms na escolhida; a pílula tocada já aparece escolhida enquanto a página carrega, e a antiga deixa de aparecer. Abaixo de 640 px a fileira não quebra: rola de lado, com a borda direita esmaecida enquanto há mais. Em cores forçadas a escolhida fica em Highlight.

### Seções
- Cantos: 16 px.
- Fundo: superfície branca sobre o fundo cinza-esverdeado.
- Sombra: baixa (ver Elevation & Depth).
- Borda: 1 px em `borda`.
- Respiro interno: 20 px, 24 px a partir de 900 px. Topo com título de seção à esquerda e link ou ação à direita.

### Campos
- Estilo: 44 px de altura, borda de controle, cantos de 8 px, fundo branco, texto de 1 rem. Rótulo acima em label secundário; "(opcional)" em peso 500 e texto terciário; ajuda abaixo em texto terciário.
- Foco: borda azul de foco e anel de 3 px com o azul a 25%, com transição de 150 ms.
- Erro: borda vermelha com `aria-invalid` (2 px em cores forçadas), mensagem em vermelho 600 com ícone, que entra só por opacidade, sem tremer. Depois de um envio recusado, o foco vai para o primeiro campo inválido ou para o aviso geral (`useFocoNoErro`).

### Navegação
- Marca: o logotipo desenhado (ver Marca), com corpo de 22 px, sem encolher; com `href`, é um link de 44 px. Todo layout usa o componente `Marca`.
- Barra lateral: itens de 44 px com ícone e texto secundário em 600; hover em cinza de apoio; o atual ganha fundo verde-claro, texto principal em 700 e ícone verde.
- Barra inferior: itens de 56 px com ícone de 22 px e legenda em texto terciário; o atual fica verde, com o ícone numa pílula verde-clara; ao toque, a pílula fica em cinza de apoio. Botão de lançar redondo de 52 px, verde, com sombra média, que fica verde-escuro e encolhe a 0,94 (`escala-pressao-forte`) ao toque.
- O item tocado ganha a marcação de atual enquanto a página carrega, e o antigo a perde no mesmo quadro; `aria-current` continua na página que está na tela.
- Item que envia um formulário, no MenuDeAcoes e nas ações da folha "Mais" ("Ocultar valores", "Sair"): enquanto o servidor responde, ganha `aria-busy`, `aria-disabled` e cursor de progresso, e um anel de 1em aparece depois de 120 ms, sem mudar o tamanho do item: no fim da linha no MenuDeAcoes, no lugar do ícone na folha "Mais", onde o anel no fim quebraria "Ocultar valores" em duas linhas a 390 px. Um toque repetido não reenvia: dois toques em "Ocultar valores" alternariam duas vezes. Com movimento reduzido, o item esmaece para 0,7 no lugar do anel.
- Link de seção (o link no topo de uma Secao, como "Calendário" ou "Ver todas"): texto secundário em 600, com seta, e sublinhado só no hover; em toque, o alvo cresce para 44 px sem mudar a altura do topo.
- Durante a navegação, o conteúdo do link (IconeDoLink) pulsa em 900 ms, só depois de 120 ms, para a navegação rápida não piscar; com movimento reduzido, só esmaece a 70%.
- NavegadorDeMes: setas de botão fantasma pequeno e o mês com a largura do mais longo, para as setas não mudarem de lugar entre um mês e outro; "Voltar para hoje" fica fora dessa largura.
- LinkDeVolta: seta e nome da tela de cima, em label secundário, no topo de toda tela de detalhe.

### Link do código
O ícone do GitHub (`LinkDoRepositorio`) leva ao repositório e é o último item dos rodapés públicos: na landing, à direita dos links legais, e desce com eles para a segunda linha no celular; nos termos e na privacidade, vem depois da assinatura. É a marca do GitHub como o Octicons a desenha para 16 px (`mark-github-16`), sem mudar o traço, num alvo de 44 px. Nesse tamanho ela pesa como o texto de 13 px do rodapé. A cor é `texto-secundario`, a dos links do rodapé, e passa a `texto` no hover em 150 ms; fica de 6,5:1 a 8,8:1 sobre o fundo e a superfície nos dois temas. O GitHub só admite a marca em preto, branco e, em poucos casos, cinza ou verde; aqui ela fica nos neutros, porque o verde é da MiNetworth. Na landing, uma margem negativa leva a borda do desenho até a borda do filete, alinhada com o "Entrar" do topo. O nome acessível é "Código da MiNetworth no GitHub", e o link abre na mesma aba, como o do perfil do autor. Só aparece com `REPOSITORIO_PUBLICO=sim` (`.env.exemplo`); sem a variável, o componente não renderiza nada, nem o espaço. A área logada não tem rodapé e não leva o ícone.

### Movimento
Tokens em `tokens.css`; nenhuma duração, curva ou distância fora deles.
- Durações: `duracao-rapida` 100 ms (pressão, troca de mês), `duracao-curta` 150 ms (hover, saídas, troca de filtro, entrada da página), `duracao-media` 250 ms (entradas de diálogo, `details`), `duracao-longa` 350 ms (folha que sobe a própria altura), `duracao-laco` 800 ms (anel do botão pendente) e `duracao-pulso` 900 ms (IconeDoLink).
- Curvas: `curva` (`cubic-bezier(0.22, 1, 0.36, 1)`) para o que entra ou muda de estado; `curva-saida` (`cubic-bezier(0.5, 0, 0.75, 0)`) para o que sai; linear só no giro do anel pendente e `ease-in-out` só no pulso alternado do IconeDoLink, os dois laços. Abre mais devagar do que fecha.
- Distâncias e escalas: `deslocamento-curto` 4 px, `deslocamento` 8 px, `deslocamento-longo` 16 px, `deslocamento-folha` 100%; `escala-pressao` 0,97, `escala-pressao-forte` 0,94 (só o botão de lançar), `escala-entrada` 0,98 (menu e a primeira tela da landing, a pergunta do livre para gastar, que assenta ao carregar acima de 480 px).
- Atrasos: `atraso-pendente` 120 ms e `atraso-esqueleto` 450 ms. Atrasos não são movimento e valem também com movimento reduzido.
- Movimento reduzido: deslocamentos vão a 0, escalas a 1, `duracao-media` e `duracao-longa` caem para 150 ms. Opacidade e cor continuam.
- `details` abre com altura e opacidade em 250 ms e fecha em 150 ms; com movimento reduzido, só a opacidade.
- Pendente com movimento reduzido: o Botao, o item de menu e o link que carrega esmaecem para 0,7 (`opacidade-pendente`) no lugar do anel, que parado parece quebrado. O texto esmaecido fica entre 3,7:1 e 4:1 no botão verde e acima de 6:1 nos outros, e ainda se distingue do estado parado.
- Troca de tema sem transição: `data-trocando-tema` no `<html>` desliga toda transição por dois quadros (`tema.tsx`, `base.css`), e as cores novas valem todas no mesmo quadro. Sem isso, cada controle com transição de cor levaria 150 ms saindo da cor do tema antigo.

### Transições de página
`<ViewTransition>` do React, com as classes em `base.css`. Só o conteúdo anima: a barra lateral e o fundo trocam de uma vez, e a barra inferior e o AvisoDaAcao ficam parados por cima.
- Troca de página: a que sai some em 100 ms e a que chega aparece subindo 8 px em 150 ms, sem esperar a saída.
- Troca de mês: o conteúdo sai para um lado e o novo entra do outro, 16 px, no sentido da seta, em 100 ms; as setas ficam paradas e só o nome do mês troca.
- Troca de filtro (EscolhaPorLink): troca cruzada em 150 ms, no lugar. Nos gráficos, o plano antigo esmaece a 60% depois de 120 ms enquanto o período novo não chega.
- Pela folha "Mais" nada anima: a folha desce por cima da troca. Voltar e avançar do navegador e atualizações sem tipo (salvar, ocultar valores) também não animam.
- Com movimento reduzido os grupos não mudam de lugar nem de tamanho; ficam os fades.

### Diálogos
- Dialogo e Folha usam `<dialog>` nativo com `showModal`: 480 px de largura no desktop, folha inferior abaixo de 640 px. Título em Title, botão de fechar de 44 px no canto, descrição em texto secundário lida junto com o título. ConfirmacaoComErro é a confirmação de um botão só que mostra, dentro do diálogo, o motivo quando a regra recusa.
- Foco ao abrir: o diálogo com formulário abre no primeiro campo, como no padrão de diálogo da APG; a confirmação, sem campo, abre no Fechar.
- No desktop, abrem em 250 ms subindo 8 px com opacidade e fecham em 150 ms acelerando. No celular, sobem a própria altura sem esmaecer, em 350 ms, e descem em 250 ms; com movimento reduzido, só opacidade. O fundo `fundo-do-modal` entra e sai em fade junto.
- A Folha marca a saída e só fecha (e desmonta) depois dela, com o foco ainda dentro. Fechar um Dialogo por qualquer caminho descarta o que foi digitado: reabrir mostra os valores salvos.
- Ações alinhadas à direita, Cancelar antes da ação. Cancelar é sempre um botão comum que chama `fechar`, nunca um submit com `formMethod="dialog"`. Vermelho (variante perigo) só na ação de apagar. O botão que abre o Dialogo é secundário pequeno por padrão.
- MenuDeAcoes: botão de reticências de 36 px (44 px em toque) que abre um popover nativo de 200 px de largura mínima, raio de 12 px e sombra alta, com itens de 44 px em 600; ações perigosas em vermelho. Abre do canto do gatilho, de 0,98 para 1 com opacidade, em 150 ms, e fecha em 100 ms. Os rótulos são "Editar" e "Excluir".

### Avisos, vazios e carregamento
- Aviso: bloco de 12 px de raio em fundo suave (info, atenção, alerta, sucesso), texto principal e ícone na cor do tom. Erros que precisam ser anunciados usam `papel="alert"`.
- AvisoDaAcao: confirmação depois de uma ação ("Lançamento salvo"), fixa no pé da tela, acima da barra inferior, em texto principal invertido (fundo `texto`, texto `superficie`), peso 650, raio de 12 px e sombra alta, com ícone em verde-claro. Sem ação, fica 4 s na tela, com o tempo em pausa sob o foco, o ponteiro e a aba oculta. Com "Desfazer" (depois de marcar como pago, recebido ou feito) não tem prazo (WCAG 2.2.1): traz um X "Fechar aviso" e fica até ser fechado, desfeito, trocado por outro aviso ou até a pessoa ir para outra página; enquanto ele está na tela, a rolagem pelo teclado deixa livre a faixa dele (WCAG 2.4.11). Pelo teclado, o foco vai ao "Desfazer". Pelo teclado, Esc ou o X fecham o aviso e devolvem o foco ao item, ao botão do menu de onde ele foi marcado ou, se o item saiu da lista, ao que ficou no lugar dele; se não ficou nenhum, ao título da seção. Pelo mouse, o X fecha sem mover o foco. Entra subindo 8 px em 250 ms e sai descendo 4 px em 150 ms. A região `role="status"` fica sempre montada.
- Vazio: alinhado à esquerda, ícone de 28 px em texto terciário, título de seção, uma frase de até 44ch e no máximo uma ação, que vira botão secundário pequeno. Todo estado vazio usa este componente.
- Carregamento: o `loading.tsx` mostra o cabeçalho da página que vai chegar (título, mês ou descrição reservados, no mesmo lugar e na mesma largura), e os blocos cinza de 16 px de raio só surgem depois de 450 ms (`atraso-esqueleto`), também com movimento reduzido, para telas rápidas não piscarem. O fallback é opaco e some em 100 ms por cima da página que chegou. A mensagem vai para leitores de tela em `role="status"`.

### Listas e tabelas
- Lista e Linha: linhas de no mínimo 44 px com início (ponto de cor ou ícone), título em 600, detalhes em legenda terciária, valor em 700 à direita e ações. O link do título cobre a linha inteira; hover e foco aparecem na linha (fundo cinza de apoio, contorno azul por dentro). As linhas avançam 8 px sobre o respiro da seção, e a divisória de 1 px fica recuada como o texto.
- TabelaDeValores: onde o mesmo rótulo se repetiria em cada linha (faturas do cartão, contas fixas, planejamento, valores dos gráficos). Texto de 0,8125 rem, cabeçalho em legenda secundária 650, valores à direita, divisórias em `borda`, total opcional em 700 no rodapé. A primeira coluna fica parada e a tabela rola de lado, com a borda direita esmaecida enquanto há mais e uma divisa de 1 px que só aparece depois de rolar.

### Barra de progresso
Trilho de 8 px em pílula, `superficie-sutil`. Neutra por padrão (texto terciário); `tom="marca"` para dinheiro guardado (metas); `tom="consumo"` para orçamentos, limite do cartão e renda comprometida, que fica âmbar a partir de 80% e, acima de 100%, estende a escala até o valor, marca os 100% com um tique de 2 px em `texto`, mantém âmbar até o tique e pinta o excesso em alerta, sempre com ícone ao lado. O que ainda vai sair entra como segmento listrado em `previsto`; o planejado pode ter um tique. Os segmentos se separam por 2 px da superfície. Valor e total ficam escritos ao lado; `aria-valuenow` fica entre 0 e 100 e o texto acessível diz o percentual real. Sem `rotulo`, a barra é só desenho (categorias). Em cores forçadas: trilho contornado, preenchimento em CanvasText e excesso em Highlight.

### Valor
Componente de todo número de dinheiro. Algarismos tabulares, sem quebra de linha, sinal de menos tipográfico. `colorir` pinta só entradas positivas em verde de entrada; saídas ficam na cor do texto com o sinal. `oculto` troca o número por "R$ ••••", mantém o sinal e avisa o leitor de tela ("valor oculto" ou "valor negativo oculto"). `destaque`, só no número principal da tela: algarismos proporcionais e "R$" a 0,55em, peso 600, em texto secundário; o sinal vem antes do símbolo ("−R$ 6.110,28", "−R$ ••••"). O tamanho e o peso 800 vêm da página. `proporcional` dá algarismos proporcionais a um número solto, que não forma coluna com outros (o recebido e o gasto da folha do painel).

### Gráficos
SVG próprio desenhado no servidor, com a leitura (`LeituraDoGrafico`) por cima, no cliente. Medidas nos tokens: `grafico-traco` 2 px, `grafico-traco-principal` 2,5 px, `grafico-raio-marca` 4 px, `grafico-vao` 2 px, `grafico-barra` 24 px, `grafico-faixa` 96 px, `grafico-calha` 3,25 rem, `grafico-halo` 3 px e `grafico-parcial` 25%; cores em `saida`, `contexto`, `zebra` e `grade`.
- Plano de 180 px de altura (220 px a partir de 900 px), com o eixo do tempo embaixo, em legenda terciária tabular. As trocas de forma dependem da largura do gráfico (container query), não da tela.
- Valores do eixo: nas linhas, três intervalos escritos dentro do plano, sobre a grade, com um halo de 3 px da superfície por trás das letras; nas colunas, numa calha de 3,25 rem à esquerda, para os planos da mesma tela começarem na mesma vertical.
- Grade de 1 px em `grade`; base das barras em `borda-controle`; zero como limiar, tracejado (2 3) em alerta, com a faixa abaixo dele em `alerta-suave` a 60%. Barras sempre partem do zero.
- Marcas: nenhuma área sob as linhas e nenhuma pílula com sombra. Linha de 2,5 px na série que é o assunto (o saldo até hoje, a projeção sozinha, o cenário do simulador) e de 2 px nas outras, tracejado (4 3) só onde duas séries dividem o plano. Colunas de até 24 px numa faixa de até 96 px por mês, com 2 px entre as séries e ponta de 4 px.
- Receitas e despesas espelhadas: receitas acima do zero, despesas abaixo, e embaixo do eixo dos meses a linha de resultado com a soma de cada mês em reais inteiros ("Sobrou", "Total", "Líquido"). Na tabela, as despesas levam sinal. Num mês em que os estornos passam dos gastos, a despesa líquida sobe sobre as receitas, com "+" na leitura, no resumo e na tabela, e a descrição da seção explica; o topo da coluna fica no que sobrou. No patrimônio, as duas séries têm a mesma cor e uma entrada só na legenda ("O que você tem e o que deve"); a descrição diz o lado de cada uma.
- O mês que não terminou fica claro (25% da cor da série) e contornado por 1,5 px na cor cheia. No patrimônio, o mês atual é a posição de hoje, com ponto vazado. A fatura aberta é marcada por cartão: só o segmento dele fica claro e contornado, a legenda ganha um item com o nome do cartão e a célula da tabela diz "(aberta)", sem nota no eixo.
- Notas: até duas por gráfico, presas ao ponto, com o valor em negrito (800) e o contexto embaixo, que pode ocupar mais de uma linha para a nota estreitar perto da borda ou da linha de hoje. O servidor não sabe a largura da tela, então cada nota é posta uma vez para cada uma das quatro faixas de largura do plano (236, 300, 480 e 800 px), e o CSS escolhe. A nota que não cabe ou cruza outra coisa (linha, ponto, rótulo do eixo, outra nota e, com saldo negativo, o zero tracejado) não aparece e nunca é empurrada para longe do ponto (a do dia mais apertado tem versões, tentadas em ordem em cada faixa, uma delas presa à quina do degrau do próprio dia, e, onde nenhuma cabe, o nome dele vai para a legenda; ver "Gráfico de saldo"); o valor continua na leitura, no resumo e na tabela. A nota "fica negativo" do simulador fica presa ao zero no dia em que a linha o cruza, de preferência acima dele. As linhas passam sob os valores do eixo, que ficam legíveis pelo halo. Com os valores ocultos, fica só o contexto.
- Eixo do tempo: dentro de um mês, o primeiro dia, 8, 15, 22 e o último; em vários meses, o nome no meio de cada faixa, com o ano em janeiro ("jan 27"). "hoje" é uma palavra no eixo, sem pílula, e o rótulo que encostaria nele sai. Quando janeiro sai, por estar perto do "hoje" ou no eixo estreito, o ano passa ao primeiro mês que fica no estreito. Se janeiro só sai no estreito, o eixo largo mostra os dois com o ano ("jan 27", "fev 27").
- Cores: categorias com as cores escolhidas; o que não é categoria em neutros (ver Colors). A legenda desenha a chave com borda (bloco, linha, tracejado, parcial ou o círculo do dia mais apertado), para continuar visível em cores forçadas, e toda série tem nome.
- Leitura: o gráfico é focável (`role="group"`, com "Use as setas para ler cada dia" ou "cada mês" no nome). Ponteiro, arrasto no toque e teclado (setas, PageUp e PageDown, Home, End, Esc) movem um cursor de 1 px em texto terciário até o ponto mais próximo, com marcador de 10 px e uma caixa flutuante (superfície elevada, sombra média, 10 a 16 rem) com o título, o valor de cada série primeiro e os detalhes. Nas colunas, os outros meses esmaecem a 45%, e uma faixa em `superficie-sutil` fica atrás das barras do mês lido, que ganham um contorno de 2 px da superfície para manter o contraste e o vão. Abaixo de 480 px de largura, a caixa vira uma faixa acima do plano, onde o dedo não cobre o valor. O ponto lido é anunciado por uma região `aria-live` educada.
- Todo gráfico tem legenda, um resumo para o leitor de tela com o que as notas dizem (as notas são `aria-hidden`) e "Ver os valores em tabela", que é a alternativa completa. Nos relatórios, patrimônio, contas fixas, faturas, renda comprometida e a troca de regime ficam em "Mais análises", fechado por padrão.
- Cores forçadas: linhas, base e zero em CanvasText, grade em GrayText, faixas somem, séries alternam cheio, vazado e hachurado na ordem da legenda, o halo vira Canvas e a caixa da leitura ganha contorno.

### Gráfico de saldo
Linha do saldo dia a dia, em degraus: "Até hoje" em verde da marca, sólido, 2,5 px; "Previsto" em cinza-azulado, tracejado (4 3), 2 px; pontas e junções arredondadas. Num mês fechado, a série se chama "Saldo", porque "até hoje" diria que o valor é parcial. Hoje é uma linha contínua de 1 px em `borda-controle` e a palavra "hoje" no eixo. O dia mais apertado leva um círculo de 10 px e uma nota em três linhas curtas ("dia mais", "apertado", "28 de dez"), de preferência do lado do ponto com mais espaço: até a linha de hoje, quando ela vem antes do ponto, ou até a borda. Em cada faixa de largura, onde ela não cabe, tenta o outro lado; depois, a quina do degrau do dia, meio dia antes ou depois do ponto, que no plano largo fica fora da descida até ele e da subida seguinte (no fundo do plano, com o saldo perto do zero, embaixo não há lugar); depois, as mesmas posições com duas linhas ("dia mais apertado", "28 de dez"), mais largas e mais baixas; e, por último, só a data. A linha de hoje nunca fica entre a nota e o ponto. A nota vem antes da maior queda, que fica com o lugar que sobra. Com hoje no dia mais apertado, a linha de hoje passa pelo próprio ponto e não tira lugar de nenhum lado. A nota só sai do plano quando nem a data cabe ao lado do ponto, porque ela precisa de uns 66 px entre a linha de hoje e o ponto ou entre o ponto e a borda, sem a linha do saldo no caminho. Isso acontece sobretudo no celular: no fim do mês, com hoje poucos dias antes do dia mais apertado, e com o saldo perto do zero, quando o ponto fica no fundo do plano, entre a descida até ele e uma subida logo depois, como a do salário. Nessa faixa de largura, e só nela, a legenda ganha o item "Dia mais apertado, 28 de dez", com o círculo como chave, e o ponto nunca fica sem nome. A nota não leva o valor, que é a conta da folha antes do guardado. A maior queda prevista vira nota ("−R$ 3.575,91" e "10 de dez · 2 contas e 1 fatura"), com faturas e transferências contadas à parte, como na folha do painel.

Faixa vermelha suave abaixo de zero. Sempre acompanhado de legenda e de "Ver os valores em tabela".

## Marca

O logotipo é a palavra "MiNetworth" desenhada, sem ladrilho. A peça "Mi" é um contorno só mais o pingo: a perna direita do M é a haste do i, a diagonal direita chega nela a dois terços da altura, e acima da junção sobra um toco livre com o pingo em cima. A peça vai em `marca`; "Networth" segue as alturas e os cortes da Manrope 800 e vai em `texto`. A forma curta (símbolo, favicon, ícone de app) é a peça sozinha.

### Construção
Milésimos de eme, linha de base em 0.
- M de 724 × 720 (a maiúscula da Manrope 800), com hastes de 136, as mesmas das minúsculas de "Networth".
- Diagonais de 126 na perpendicular, a 26,2° (esquerda) e 44,2° (direita) da vertical. O vértice fica centrado em 372, achatado em 44 na linha de base.
- Haste do i até 570, 30 acima da altura de x. A diagonal chega nela em 380, dois terços dessa altura; o toco livre é o terço de cima, com 190.
- Pingo redondo de 142, centrado na haste do i, com topo em 790 (70 acima da maiúscula) e folga de 78 até o toco.
- A peça mede 727 × 790. "Networth" começa 112 depois dela, e o logotipo inteiro mede 5267 × 804, contando a sobra ótica de 14 do o e do e abaixo da base.

### Cores
- Peça em `marca`: #12754e no claro (5,71:1 sobre o branco) e #3fbf89 no escuro (7,51:1 sobre #151b18). "Networth" em `texto`.
- Em uma cor só, a palavra inteira vai em preto ou em branco (`logotipo-mono-*`). Em cores forçadas, o logotipo inteiro fica na cor do link.
- O favicon em SVG no sistema claro, os PNG e o ICO usam #1a9161: pelo menos 3:1 nas abas claras e escuras do Chrome (3,99, 3,04, 3,03 e 4,04 sobre #ffffff, #dee1e6, #35363a e #202124). O #12754e não serve na aba, porque o esquema do sistema nem sempre é o das abas: na janela anônima com o sistema claro, ele cai para 2,11:1. No sistema escuro, o favicon vai em #3fbf89 (5,19 e 6,92 sobre #35363a e #202124). O favicon só fica abaixo de 3:1 com o sistema escuro e o navegador forçado no claro.

### Tamanhos e onde vai cada versão
- Logotipo (componente `Marca`): corpo de 22 px, com a maiúscula de 15,8 px e 116 × 18 px de tinta. Aparece na barra lateral, nas telas de entrar e criar conta, no layout público, nas boas-vindas, no 404, na tela de erro e na landing. O mínimo é o corpo de 18 px (maiúscula de 13 px); abaixo disso, o toco e o pingo do i somem em tela 1× e a palavra lê "MNetworth".
- Símbolo (a peça sozinha, na entrada de 48 px do `favicon.ico`): ocupa 40 de 48 na altura. O meio da maiúscula (360) vai no meio do quadrado; o pingo, que pesa pouco, sobra para cima. Centrada pela caixa, com o pingo, a peça ficava baixa. Serve de 24 px para cima; abaixo disso, vale o favicon.
- Favicon (`src/app/icon.svg`): desenhado à parte na grade de 16 px. Hastes de 2 px, maiúscula de 15 px, haste do i de 12, toco de 4 e pingo de 2 px, acima da maiúscula como no desenho grande. Troca de verde (#1a9161 ou #3fbf89) com `prefers-color-scheme`, que é o tema do sistema; a escolha de tema em Configurações não chega à aba. O Chrome o usa a 16 px em tela 1× e a 32 px em 2×.
- `src/app/favicon.ico`: 16 e 32 px do desenho da grade e 48 px do símbolo, para navegadores sem favicon em SVG.
- Ícone de app (`src/app/apple-icon.png`): 180 px, opaco, papel branco com a peça em #12754e a 116 px de altura e o meio da maiúscula no meio do quadrado, como no símbolo (tinta de 27 a 143 px). O iOS arredonda os cantos.
- O Next gera os `<link rel="icon">` e o `apple-touch-icon` a partir desses três arquivos de `src/app`; o layout raiz não declara ícones.

### Área de proteção
Uma altura de x em volta da tinta do logotipo: 540 u, ou 11,9 px no corpo de 22 px. No símbolo, a moldura de 48 deixa 2,2 quadrados da grade acima do pingo e 5,8 abaixo da base (44 u e 114 u). Nas telas do app, o alvo de 44 px e o respiro das páginas cumprem essa área.

### Acessibilidade
O `svg` do logotipo tem `role="img"` e `aria-label="MiNetworth"`, que vira o nome do link da marca. O símbolo sozinho é desenho e leva `aria-hidden`.

### Regras
**Regra do papel.** A peça nunca vai em branco sobre um ladrilho colorido. Ela fica sobre papel: o branco, a superfície ou o fundo do tema. Ladrilho colorido com as letras em branco é o desenho do "mi" da Xiaomi, que esta marca evita pelo que tem de próprio: M maiúsculo com vértice na base, o i que é a perna do M, alturas em degrau, pingo redondo, nenhum ladrilho e o verde.

**Regra do desenho.** O logotipo é sempre o desenho inteiro, peça e palavra juntas. Não se monta a peça ao lado de "Networth" digitado, não se estica nem se troca a cor entre as duas partes.

## Do's and Don'ts

### Faça
- Use `Valor` para todo dinheiro, com algarismos tabulares e o sinal de menos tipográfico (−).
- Acompanhe receita, despesa e alerta de sinal, texto ou ícone; mantenha o sinal com os valores ocultos.
- Use Etiqueta de alerta ou atenção sempre com ícone.
- Use "Pagar fatura" como botão secundário pequeno, com ícone, em todas as telas onde aparece.
- Chame as ações de linha de "Editar" e "Excluir".
- Coloque as ações de diálogo à direita, Cancelar primeiro, como botão comum que chama `fechar`.
- Use Vazio para estados vazios, CarregandoPagina para carregamento e LinkDeVolta para voltar.
- Leve o foco ao primeiro campo inválido depois de um envio recusado.
- Garanta 44 px em todo alvo de toque.
- Use as durações dos tokens (`duracao-rapida` a `duracao-longa`) com `curva`, para que `prefers-reduced-motion` as zere.
- Mostre categorias com o ponto de cor e o nome ao lado; confira as cores novas de série nos dois temas (Regra da paleta conferida).
- Escreva datas como "3 de dez" e "3 de dez de 2027".

### Não faça
- Não use vermelho fora de alerta, erro e da ação de apagar; não use a variante perigo para Cancelar.
- Não use cor como único sinal de entrada, saída, alerta ou categoria.
- Não use submit com `formMethod="dialog"` para fechar um diálogo: no React, ele dispara a Server Action.
- Não crie sombras, raios ou durações fora dos tokens.
- Não use cores de categoria para séries que não são categorias; nos relatórios, use neutros.
- Não use gradientes decorativos, glassmorphism ou animações chamativas.
- Não use sobretítulos em caixa alta, nem a fileira de quatro cartões iguais, nem o gráfico de rosca decorativo.
- Não apresente dados de exemplo como reais.

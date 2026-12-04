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
  cat-jade: "light-dark(#1f8a5b, #1aa56e)"
  cat-azul: "light-dark(#2d6cdf, #5d8bed)"
  cat-ambar: "light-dark(#a8760a, #c89000)"
  cat-coral: "light-dark(#e0583f, #e4725c)"
  cat-violeta: "light-dark(#7b5cd6, #9f85f7)"
  cat-oliva: "light-dark(#6e8b2a, #8da83f)"
  cat-ciano: "light-dark(#018a9f, #1aa4b7)"
  cat-rosa: "light-dark(#d14c8b, #da5c95)"
  cat-terracota: "light-dark(#b4532a, #ba5b31)"
  cat-ardosia: "light-dark(#5f6b7a, #8893a2)"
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
    typography: "{typography.body}"
    rounded: "{rounded.pequeno}"
    padding: "0 1rem"
    height: "44px"
  botao-primario-hover:
    backgroundColor: "{colors.marca-forte}"
  botao-secundario:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.texto}"
    rounded: "{rounded.pequeno}"
    padding: "0 1rem"
    height: "44px"
  botao-secundario-hover:
    backgroundColor: "{colors.superficie-sutil}"
  botao-fantasma:
    backgroundColor: "transparent"
    textColor: "{colors.texto-secundario}"
    rounded: "{rounded.pequeno}"
    padding: "0 1rem"
    height: "44px"
  botao-fantasma-hover:
    backgroundColor: "{colors.superficie-sutil}"
    textColor: "{colors.texto}"
  botao-perigo:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.alerta}"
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
    backgroundColor: "{colors.superficie-sutil}"
    textColor: "{colors.texto-secundario}"
    typography: "{typography.legenda}"
    rounded: "{rounded.pilula}"
    padding: "2px 0.5rem"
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
---

# Design System: MiNetworth

## Overview

**Creative North Star: "O extrato bem cuidado"**

A MiNetworth segue o padrão consolidado da categoria: painel claro, uma cor de marca, indicadores, gráficos e lista de lançamentos. Quem usa Mobills ou Organizze reconhece o mês no topo, o saldo, as contas a pagar, os cartões e as faturas. A régua de acabamento é a do Copilot Money: alinhamento exato, números tabulares, espaçamento constante, nenhum elemento sem função. O sistema é executado sem ironia e sem enfeite; a personalidade está no cuidado com o detalhe, como num extrato que alguém revisou linha por linha.

A densidade é média. Cada tela é uma coluna de seções brancas sobre um fundo cinza-esverdeado, com títulos curtos, valores alinhados à direita e ações pequenas junto do item a que pertencem. O valor principal de uma tela aparece grande e sozinho; o resto fica em tamanho de leitura. Os componentes são discretos e precisos: bordas finas, sombra de 1 px nas seções, cantos arredondados sem exagero, verde só onde há ação ou dinheiro entrando.

Os temas claro e escuro seguem o sistema operacional (ou a escolha da pessoa) e saem do mesmo token, declarado com `light-dark()`. Movimento existe só para dar continuidade (diálogos que sobem, ícones que pulsam durante a navegação) e desaparece com `prefers-reduced-motion`.

Key Characteristics:
- Uma cor de marca (verde-folha) para ação principal, item atual e dinheiro que entra.
- Números em Manrope com algarismos tabulares e sinal de menos tipográfico (−).
- Receita, despesa e alerta sempre com sinal, texto ou ícone além da cor.
- Seções brancas com borda de 1 px, raio de 16 px e sombra mínima.
- Alvos de toque de 44 px; barra inferior com cinco itens abaixo de 1024 px.
- Datas curtas em português: "3 de dez", "3 de dez de 2027".

## Colors

Neutros levemente esverdeados, um verde de marca e três cores de estado (vermelho, âmbar e cinza-azulado), cada uma com uma versão suave para fundos. Todos os pares foram conferidos para WCAG AA: texto com 4,5:1 sobre a superfície, bordas de controle e cores de gráfico com 3:1.

### Primary
- Verde da marca (`marca`): botão primário, item de navegação atual (ícone), escolha selecionada (borda), links, cursor dos campos, linha do saldo realizado e o botão redondo de lançar.
- Verde da marca escuro (`marca-forte`): hover do botão primário.
- Verde-claro de seleção (`marca-suave`): fundo do item de navegação atual, da escolha selecionada, da Etiqueta de marca, do Aviso de sucesso e da seleção de texto.
- Texto sobre verde (`sobre-marca`): texto e ícones dentro do botão primário e do símbolo da marca.

### Neutral
- Fundo cinza-esverdeado (`fundo`): fundo da página.
- Branco de superfície (`superficie`): seções, campos, botão secundário, barra lateral e barra inferior.
- Superfície elevada (`superficie-elevada`): diálogos, folhas, menus e o rótulo flutuante do gráfico. No claro é igual à superfície; no escuro fica um passo mais clara.
- Cinza de apoio (`superficie-sutil`): hover de botões e itens, trilho da barra de progresso, Etiqueta neutra, bloco do usuário na barra lateral, esqueleto de carregamento.
- Borda fina (`borda`): contorno das seções e diálogos, divisórias de lista, linhas de grade do gráfico.
- Borda de controle (`borda-controle`): contorno de campos, botão secundário e escolhas; série "Despesas" nos relatórios.
- Texto principal (`texto`), texto secundário (`texto-secundario`: rótulos, descrições, botão fantasma) e texto terciário (`texto-terciario`: ajuda, eixos, datas pequenas, placeholder).

### Estados
- Verde de entrada (`entrada`): valores positivos com `colorir`, série "Receitas", queda de gasto no comparativo. No claro coincide com a marca; no escuro é um tom mais baixo, dentro da faixa das séries.
- Vermelho de alerta (`alerta`) e fundo de alerta (`alerta-suave`): erro de campo, Aviso e Etiqueta de alerta, botão de apagar, saldo negativo, linha do zero no gráfico.
- Âmbar de atenção (`atencao`) e fundo de atenção (`atencao-suave`): Aviso e Etiqueta de atenção, alta de gasto no comparativo.
- Cinza-azulado do previsto (`previsto`) e fundo do previsto (`previsto-suave`): linha tracejada do saldo futuro, marcador do dia mais apertado, Etiqueta de previsto, Aviso informativo.
- Azul de foco (`foco`): contorno de foco do teclado e anel dos campos. Não aparece em nenhum outro papel.

### Séries de gráfico
- Dez cores de categoria (`cat-jade`, `cat-azul`, `cat-ambar`, `cat-coral`, `cat-violeta`, `cat-oliva`, `cat-ciano`, `cat-rosa`, `cat-terracota`, `cat-ardosia`), escolhidas pela pessoa para cada categoria. Aparecem como ponto de cor, barra de categoria e segmento de gráfico, sempre com o nome ao lado.
- No escuro, as cores de série (`entrada` e `cat-*`) ficam entre L 0,57 e 0,69 em OKLCH para não brilharem sobre o fundo.
- Nos relatórios, o que não é categoria usa neutros: Despesas em `borda-controle` ao lado de Receitas em `entrada`; contas fixas, parcelas e gastos avulsos na rampa de `texto-terciario` até `borda-controle`, validada como ordinal. O par Receitas e Despesas reprova de propósito no piso de croma do validador de paleta; legenda, total e tabela dão a identidade.

### Named Rules
**Regra da cor única.** O verde é a única cor de marca. Vermelho e âmbar aparecem só em estados de alerta e atenção, nunca como decoração ou destaque de seção.

**Regra do sinal.** Receita, despesa e alerta nunca dependem só de cor. Valores negativos levam o sinal de menos tipográfico (−), entradas com `sinal="sempre"` levam +, alertas levam ícone e texto. Com os valores ocultos, o sinal continua visível ("−R$ ••••").

**Regra do validador.** Toda cor nova de série passa pelo validador de paleta (`validate_palette.js`, em modo categórico ou ordinal) nos dois temas antes de entrar em `tokens.css`; reprovações aceitas de propósito ficam registradas no comentário do arquivo.

## Typography

Display Font: Manrope (com ui-sans-serif, system-ui, sans-serif)
Body Font: Manrope
Label/Mono Font: Manrope com algarismos tabulares

Character: Uma família só, geométrica e legível, com o peso fazendo a hierarquia. Títulos em 700, valor em destaque em 800 com espaçamento negativo, rótulos em 650.

### Hierarchy
- Display (800, clamp de 2,25 a 3,25 rem, 1,05): o valor principal da tela, como o "Livre para gastar" do painel. Um por tela.
- Headline (700, clamp de 1,375 a 1,75 rem, 1,2): título da página (CabecalhoDaPagina) e o mês do NavegadorDeMes quando é o título.
- Title (700, 1,25 rem, 1,2): título de diálogo e valores dos indicadores.
- Título de seção (700, 1,0625 rem, 1,2): `h2` da Secao e `h3` do Vazio.
- Body (400, 0,9375 rem, 1,5): texto corrido e controles. Descrições param em 62ch; texto do Vazio em 44ch.
- Label (650, 0,8125 rem): rótulo de campo, link de seção, botão pequeno, datas das listas.
- Legenda (650 a 700, 0,75 rem): Etiqueta, eixos de gráfico, itens da barra inferior, linha auxiliar sob um item.
- Valor no campo (700, 1,375 rem): o campo de valor do formulário de lançamento, com prefixo "R$" em texto terciário.

Campos de formulário usam 1 rem para o iOS não ampliar a página no foco.

### Named Rules
**Regra do algarismo tabular.** Todo número de dinheiro, data e tabela usa `font-variant-numeric: tabular-nums` (classe `valor`, `time`, `table`). Colunas alinham e nada pula quando o valor muda.

**Regra do formato pt-BR.** Datas curtas das listas são "3 de dez" no ano corrente e "3 de dez de 2027" fora dele (`formatarDataCurta`). Mês por extenso com inicial maiúscula no NavegadorDeMes ("Dezembro de 2026"). Dinheiro sempre por `Valor` ou `textoDoValor`, nunca formatado à mão.

## Layout

A área logada tem uma coluna de conteúdo de até 1180 px (`largura-conteudo`), centralizada. A partir de 1024 px, uma barra lateral fixa de 248 px fica à esquerda, com a marca, o botão "Novo lançamento", oito seções, Configurações separada por uma linha e, no pé, o bloco da pessoa com "Ocultar valores" e "Sair". Abaixo de 1024 px a barra lateral some e entra uma barra inferior fixa com cinco itens: Painel, Lançamentos, o botão redondo de lançar no centro, Projeção e "Mais". "Mais" abre uma folha inferior com as outras seções, Configurações, "Ocultar valores" e "Sair"; quando a seção atual só existe na folha, "Mais" fica marcado como atual. A página reserva 96 px no pé para a barra e usa `scroll-padding-bottom` para o foco do teclado não ficar escondido atrás dela.

Espaçamento em passos de 4 px (`espaco-1` a `espaco-12`). Conteúdo com respiro de 16 px no celular, 24 px a partir de 640 px e 32 px no desktop. Seções separadas por 16 px, 20 px no desktop largo. Formulários de uma coluna param em 40 rem (`largura-do-formulario`); acima de 640 px, pares de campos dividem a linha em duas colunas.

O painel usa uma grade de duas colunas a partir de 1100 px (1,7fr e 1fr): bloco principal e "Vence em breve" no alto, "números do mês" em largura total, gastos por categoria e contas e cartões embaixo. Abaixo disso tudo empilha. O NavegadorDeMes centralizado é o cabeçalho do painel; nas outras telas o cabeçalho é CabecalhoDaPagina, título à esquerda e ações à direita.

### Named Rules
**Regra dos 44 px.** Todo alvo de toque tem no mínimo 44 px (`alvo-minimo`). Botões pequenos e o gatilho de menu têm 36 px com mouse e voltam a 44 px em `pointer: coarse`.

## Elevation & Depth

O sistema é quase plano. A profundidade vem do contraste entre o fundo cinza-esverdeado e as superfícies brancas, com uma borda de 1 px; a sombra só confirma a camada. Sombras usam uma cor esverdeada translúcida no claro e preto mais denso no escuro.

### Shadow Vocabulary
- Baixa (`box-shadow: 0 1px 2px var(--cor-sombra)`): toda Secao em repouso.
- Média (`box-shadow: 0 4px 12px var(--cor-sombra), 0 1px 3px var(--cor-sombra)`): botão redondo de lançar, rótulo flutuante do gráfico, link de pular para o conteúdo.
- Alta (`box-shadow: 0 16px 40px var(--cor-sombra-forte), 0 4px 12px var(--cor-sombra)`): diálogos, folhas e menus de ação, sobre um fundo `rgb(0 0 0 / 0.35)`.

### Named Rules
**Regra das três alturas.** Só existem as três sombras dos tokens: baixa para o que está na página, média para o que flutua sobre um elemento, alta para o que cobre a página. Nada de sombra decorativa em hover.

## Shapes

Cantos arredondados em quatro medidas: 8 px nos controles (botões, campos, itens de navegação e de menu), 12 px nos blocos internos (Aviso, menu de ações, bloco da pessoa), 16 px nos contêineres (Secao, diálogo, folha, esqueleto de carregamento) e pílula para Etiqueta, escolhas, barras de progresso e pontos de cor. No celular, diálogos e folhas encostam no pé da tela e só arredondam os cantos de cima. O símbolo da marca é um quadrado de raio 7 em 24 com um traço em degraus, o saldo subindo.

Bordas são sempre de 1 px: `borda` para separar, `borda-controle` para o que recebe clique ou digitação. Categorias aparecem como pontos de 10 px; "Outras" usa um anel vazio em texto terciário.

## Components

Discretos e precisos: cada componente faz uma coisa, com o mesmo visual em todas as telas.

### Buttons
- Shape: cantos de 8 px, altura de 44 px, texto em 650.
- Primário: fundo verde da marca, texto sobre verde, padding horizontal de 16 px. Uma ação primária por contexto.
- Secundário: superfície branca com borda de controle. É o padrão de ações dentro de um item, como "Marcar como pago" e "Pagar fatura".
- Fantasma: sem fundo, texto secundário. Setas do NavegadorDeMes e ações de baixo peso.
- Perigo: superfície branca, borda e texto vermelhos. Só para apagar ou desfazer algo sem volta.
- Pequeno: 36 px de altura e texto de 0,8125 rem; 44 px em toque. Só ícone: quadrado, exige `aria-label`.
- Hover / Focus: troca de fundo em 150 ms; ao pressionar, escala 0,97 em 100 ms; desabilitado a 55% de opacidade. Foco com contorno azul de 2 px afastado 2 px.

### Chips
- Etiqueta: pílula de legenda em 700 nos tons neutro, marca, atenção, alerta e previsto. Alerta e atenção sempre com ícone (CircleAlert e TriangleAlert quando nenhum é passado).
- EscolhaPorLink e opções de rádio: pílulas de 44 px com borda de controle; a escolhida ganha borda verde, fundo verde-claro e, no EscolhaPorLink, um ícone de visto. Trocam a página por link e funcionam sem JavaScript.

### Cards / Containers
- Corner Style: 16 px.
- Background: superfície branca sobre o fundo cinza-esverdeado.
- Shadow Strategy: sombra baixa (ver Elevation & Depth).
- Border: 1 px em `borda`.
- Internal Padding: 20 px, 24 px a partir de 900 px. Topo com título de seção à esquerda e link ou ação à direita.

### Inputs / Fields
- Style: 44 px de altura, borda de controle, cantos de 8 px, fundo branco, texto de 1 rem. Rótulo acima em label secundário; "(opcional)" em peso 500 e texto terciário; ajuda abaixo em texto terciário.
- Focus: borda azul de foco e anel de 3 px com o azul a 25%.
- Error / Disabled: borda vermelha com `aria-invalid`, mensagem em vermelho 600 com ícone. Depois de um envio recusado, o foco vai para o primeiro campo inválido ou para o aviso geral (`useFocoNoErro`).

### Navigation
- Barra lateral: itens de 44 px com ícone e texto secundário em 600; hover em cinza de apoio; o atual ganha fundo verde-claro, texto principal e ícone verde.
- Barra inferior: itens de 56 px com ícone de 22 px e legenda em texto terciário; o atual fica verde. Botão de lançar redondo de 52 px, verde, com sombra média.
- Durante a navegação, o ícone do link pulsa (IconeDoLink); com movimento reduzido, só esmaece.
- LinkDeVolta: seta e nome da tela de cima, em label secundário, no topo de toda tela de detalhe.

### Dialogs
- Dialogo, Folha e ConfirmarAcao usam `<dialog>` nativo com `showModal`: 480 px de largura no desktop, folha inferior abaixo de 640 px. Título em Title, botão de fechar de 44 px no canto, descrição em texto secundário lida junto com o título.
- Abrem em 250 ms e fecham em 150 ms, subindo 8 px (ou a altura toda no celular).
- Ações alinhadas à direita, Cancelar antes da ação. Cancelar é sempre um botão comum que chama `fechar`, nunca um submit com `formMethod="dialog"`. Vermelho (variante perigo) só na ação de apagar.
- MenuDeAcoes: botão de reticências que abre um popover nativo com sombra alta e itens de 44 px; ações perigosas em vermelho. Os rótulos são "Editar" e "Excluir".

### Avisos, vazios e carregamento
- Aviso: bloco de 12 px de raio em fundo suave (info, atenção, alerta, sucesso), texto principal e ícone na cor do tom. Erros que precisam ser anunciados usam `papel="alert"`.
- Vazio: ícone de 28 px em texto terciário, título de seção, uma frase de até 44ch e, se houver, uma ação. Todo estado vazio usa este componente.
- CarregandoPagina: o título já aparece, dois blocos cinza ocupam o lugar do conteúdo e só surgem depois de 350 ms, para telas rápidas não piscarem. A mensagem vai para leitores de tela em `role="status"`.

### Valor
Componente de todo número de dinheiro. Algarismos tabulares, sem quebra de linha, sinal de menos tipográfico. `colorir` pinta só entradas positivas em verde de entrada; saídas ficam na cor do texto com o sinal. `oculto` troca o número por "R$ ••••", mantém o sinal e avisa o leitor de tela ("valor oculto" ou "valor negativo oculto").

### Gráfico de saldo
Linha do saldo dia a dia: realizado em verde da marca, sólido, 2,5 px; previsto em cinza-azulado, tracejado (5 4), 2 px; linha pontilhada e rótulo "Hoje"; dia mais apertado marcado com um círculo e rótulo flutuante; faixa vermelha suave abaixo de zero. Sempre acompanhado de legenda e de "Ver os valores em tabela".

## Do's and Don'ts

### Do:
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
- Mostre categorias com o ponto de cor e o nome ao lado; passe cores novas de série pelo validador de paleta nos dois temas.
- Escreva datas como "3 de dez" e "3 de dez de 2027".

### Don't:
- Não use vermelho fora de alerta, erro e da ação de apagar; não use a variante perigo para Cancelar.
- Não use cor como único sinal de entrada, saída, alerta ou categoria.
- Não use submit com `formMethod="dialog"` para fechar um diálogo: no React, ele dispara a Server Action.
- Não crie sombras, raios ou durações fora dos tokens.
- Não use cores de categoria para séries que não são categorias; nos relatórios, use neutros.
- Não use gradientes decorativos, glassmorphism ou animações chamativas.
- Não use sobretítulos em caixa alta, nem a fileira de quatro cartões iguais, nem o gráfico de rosca decorativo.
- Não apresente dados de exemplo como reais.

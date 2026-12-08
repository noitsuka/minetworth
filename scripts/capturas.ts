// Gera os recortes da landing a partir do app rodando com a conta de exemplo. Cada recorte mostra
// só o trecho da tela que responde uma pergunta da landing, em tamanho real, sem os controles que
// numa imagem pareceriam clicáveis, e a página diz que os dados são de exemplo.
//
//   npm run banco          (outro terminal; banco local)
//   npm run exemplo        (antes de cada rodada: as datas da conta exemplo contam a partir de hoje,
//                           e com dados de outro dia as contas vencidas saem como atrasadas)
//   npm run dev            (outro terminal)
//   npm run capturas -- http://localhost:3000
//
// Requer o Chromium do Playwright (npx playwright install chromium) e o ffmpeg no PATH, que converte
// para WebP. Para cada recorte saem, nos temas claro e escuro, a versão de desktop em 1x e 2x e a de
// celular (janela de 390 px) em 2x e 3x. As medidas e os números que cada tela mostra (para o alt) vão para
// public/capturas/recortes.json, que a landing lê: depois de mudar uma tela, basta rodar de novo. Um
// recorte que falhar mantém os arquivos antigos.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { chromium, type Locator, type Page } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:3000';
const pasta = 'public/capturas';
const manifesto = `${pasta}/recortes.json`;
// Menor que o vão de 12 px entre cartões menos os 3 px da sombra baixa: borda e sombra do vizinho ficam
// fora. Na lista do calendário entram só os filetes entre os dias, um em cima e um embaixo.
const margem = 8;
// Largura dos recortes de desktop por dentro do cartão, igual nos três para as molduras da landing
// alinharem na coluna (a landing usa o mesmo número em --largura-da-tela). Veio da superfície do
// formulário de lançamento (--largura-do-formulario + 2 × --espaco-6 − 2 px de borda = 686), menos
// 1 px de cada lado: no calendário, os filetes entre os dias chegam à moldura em vez de parar a 1 px dela.
const larguraPorDentro = 684;
mkdirSync(pasta, { recursive: true });

type Variante = 'desktop' | 'celular';
type Medidas = Record<string, Partial<Record<Variante, [number, number]>> & { resposta?: string }>;

// O desktop abre em 1024 px: a coluna de conteúdo cabe inteira, sem redução, ao lado do texto da
// landing. O celular tem a largura da tela, com o respiro do próprio app, e sai em 3x: muitos celulares
// têm essa densidade, e em 2x o texto da imagem ficaria mais mole que o da página ao lado.
const JANELAS = {
  desktop: { viewport: { width: 1024, height: 900 }, deviceScaleFactor: 2 },
  celular: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};

interface Recorte {
  nome: string;
  preparar: (p: Page) => Promise<unknown>;
  /** Controles que numa imagem pareceriam clicáveis: saem da tela antes da medida. */
  tirar?: (p: Page) => Locator[];
  /** Roda depois de tirar: esconde trechos que não respondem à pergunta e fecha o buraco que deixam. */
  ajustar?: (p: Page) => Promise<unknown>;
  /**
   * A moldura é o cartão do app. No desktop, o recorte fica por dentro da borda dela; no celular,
   * vai de borda a borda da janela. O topo vem do primeiro de `de`; o pé, do último de `ate`.
   */
  caixa: (p: Page) => { moldura: Locator[]; de: Locator[]; ate: Locator[] };
  /** Os números que a imagem mostra, lidos da tela: vão para o alt, que assim nunca diverge da imagem. */
  resposta: (p: Page) => Promise<string>;
}

const secaoCom = (p: Page, texto: string | RegExp) => p.locator('main section').filter({ hasText: texto }).first();
const simulador = (p: Page) => p.locator('section:has(#titulo-do-simulador)');
const ajudaDasParcelas = (l: Page | Locator) => l.getByText(/^\d+x de /).first();
const diaDaFatura = (p: Page) => p.locator('main ol > li').filter({ hasText: 'Saem' }).filter({ hasText: 'Fatura' }).first();

const RECORTES: Recorte[] = [
  {
    // "Quanto está livre até o fim do mês?": o cartão do livre para gastar, sem os trechos que abrem e
    // fecham (details). O botão de ocultar valores fica no cabeçalho da página, fora do recorte.
    nome: 'painel',
    preparar: (p) => p.goto(`${base}/painel`),
    tirar: (p) => [secaoCom(p, 'Livre para gastar').locator('details')],
    // Fica só a conta: o saldo de hoje, o que falta pagar e receber e o livre. O bloco do mês (recebido e
    // gasto até hoje) não entra nela e sai; o que falta pagar e receber passa a ocupar a largura toda. A nota
    // sob o saldo (em que contas, quanto investido) também sai: todo número da imagem entra na conta, e o
    // livre sobe na primeira tela da landing.
    ajustar: async (p) => {
      const livre = secaoCom(p, 'Livre para gastar');
      await livre.getByRole('heading', { name: 'Nas suas contas hoje' }).locator('xpath=following-sibling::p[last()]').evaluate((nota) => (nota.style.display = 'none'));
      await livre.getByRole('heading', { name: /, até hoje$/ }).locator('xpath=..').evaluate((mes) => (mes.style.display = 'none'));
      await livre.getByRole('heading', { name: /^Até / }).locator('xpath=..').evaluate((ate) => Object.assign(ate.style, { gridColumn: '1 / -1', borderLeft: '0' }));
    },
    caixa: (p) => {
      const livre = secaoCom(p, 'Livre para gastar');
      return { moldura: [livre], de: [livre], ate: [livre] };
    },
    resposta: async (p) => {
      const livre = secaoCom(p, 'Livre para gastar').getByRole('heading', { name: /^Livre para gastar/ });
      return `${await livre.innerText()}: ${await livre.locator('xpath=following-sibling::p[1]').innerText()}.`;
    },
  },
  {
    // "E se eu comprar algo parcelado?": a compra de 3.600 em 6x e o resultado.
    nome: 'projecao',
    preparar: async (p) => {
      await p.goto(`${base}/projecao?horizonte=3`);
      await p.getByRole('button', { name: 'Compra parcelada' }).click();
      await p.getByLabel('Valor total').fill('3.600,00');
      await p.getByLabel('Parcelas').fill('6');
    },
    // Da hipótese ficam o título, o texto ("6x de R$ 600,00 no Cartão da loja"), as próximas faturas com e
    // sem a compra e quantas parcelas caem no período, que explicam a diferença no resultado. Saem os botões
    // de adicionar, o remover, os campos (valor, cartão com seta, data com ícone, descrição), o controle
    // deslizante com o rótulo e o botão de registrar de verdade.
    tirar: (p) => {
      const secao = simulador(p);
      const adicionar = secao.getByRole('heading', { name: 'Adicionar hipótese' });
      const faixa = secao.locator('input[type="range"]');
      // Os botões antes do título: escondido, o título some do getByRole e o irmão dele não é achado.
      return [
        secao.locator('details'),
        adicionar.locator('xpath=following-sibling::*[1]'),
        adicionar,
        secao.getByRole('button', { name: /^Remover/ }),
        faixa.locator('xpath=../preceding-sibling::*'),
        faixa.locator('xpath=preceding-sibling::*'),
        faixa,
        faixa.locator('xpath=../following-sibling::*'),
        secao.getByRole('link', { name: 'Registrar de verdade' }).locator('xpath=..'),
      ];
    },
    // No desktop o resultado passa para baixo da hipótese, como o app faz abaixo de 900 px: lado a lado, no
    // cartão de 1024 px, cada coluna teria uns 330 px, e a tabela e as datas do resultado quebrariam. No
    // celular sai o resumo que acompanha a rolagem, que repete o resultado.
    ajustar: async (p) => {
      const secao = simulador(p);
      await secao.getByRole('list', { name: 'Hipóteses da simulação' }).locator('xpath=preceding-sibling::*[1]').evaluate((resumo) => (resumo.style.display = 'none'));
      await secao.getByRole('heading', { name: 'Resultado da simulação' }).locator('xpath=../..').evaluate((colunas) => (colunas.style.gridTemplateColumns = 'minmax(0, 1fr)'));
    },
    // O cartão inteiro, nas duas versões: o título, a compra e o resultado.
    caixa: (p) => {
      const secao = simulador(p);
      return { moldura: [secao], de: [secao], ate: [secao] };
    },
    resposta: async (p) => {
      const secao = simulador(p);
      const [valor, dia] = await secao.getByText('Dia mais apertado', { exact: true }).locator('xpath=following-sibling::dd').allInnerTexts();
      return `${await ajudaDasParcelas(secao).innerText()}. Dia mais apertado: ${valor}, ${dia}.`;
    },
  },
  {
    // "Quanto sai da conta no dia em que a fatura vence?": o dia da fatura, que também tem contas fixas
    // e por isso mostra o total "Saem", e o dia seguinte com algo marcado.
    nome: 'calendario',
    preparar: (p) => p.goto(`${base}/calendario`),
    caixa: (p) => {
      const dia = diaDaFatura(p);
      return { moldura: [dia.locator('xpath=..')], de: [dia], ate: [dia, dia.locator('xpath=following-sibling::li[.//ul][1]')] };
    },
    resposta: async (p) => {
      const dia = diaDaFatura(p);
      // Sem o sinal: "Saem" já diz que é saída, e "Saem menos R$" no leitor de tela soaria como "menos de".
      return `${await dia.locator('h2 > span').nth(1).innerText()}. ${(await dia.getByText(/^Saem /).first().innerText()).replace('−', '')}.`;
    },
  },
];

async function caixaDe(locais: Locator[]) {
  const caixas = await Promise.all(locais.map((l) => l.boundingBox({ timeout: 5000 }).catch(() => null)));
  const achadas = caixas.filter((c) => c !== null);
  if (achadas.length === 0) throw new Error('elemento não encontrado');
  return {
    esquerda: Math.min(...achadas.map((c) => c.x)),
    direita: Math.max(...achadas.map((c) => c.x + c.width)),
    topo: Math.min(...achadas.map((c) => c.y)),
    pe: Math.max(...achadas.map((c) => c.y + c.height)),
  };
}

// No alt, o mês abreviado da tela vai por extenso: o leitor de tela lê o "dez" de "31 de dez" como o número 10.
const MESES: Record<string, string> = {
  jan: 'janeiro', fev: 'fevereiro', mar: 'março', abr: 'abril', mai: 'maio', jun: 'junho',
  jul: 'julho', ago: 'agosto', set: 'setembro', out: 'outubro', nov: 'novembro', dez: 'dezembro',
};
const porExtenso = (texto: string) => texto.replace(/\bde (jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)(?!\p{L})/gu, (_, mes: string) => `de ${MESES[mes]}`);

/** fator: '1/2' ou '2/3', da foto na densidade maior para a menor. */
function webp(origem: string, destino: string, fator?: string) {
  const escala = fator ? ['-vf', `scale=iw*${fator}:ih*${fator}:flags=lanczos`] : [];
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', origem, ...escala, '-c:v', 'libwebp', '-preset', 'text', '-quality', '85', destino]);
}

async function recortar(p: Page, recorte: Recorte, variante: Variante, tema: 'claro' | 'escuro', medidas: Medidas) {
  await recorte.preparar(p);
  await p.waitForLoadState('networkidle');
  if ((await p.title()).startsWith('404')) throw new Error('tela não encontrada');
  // Ocultar valores é preferência da conta, não da janela: ligada em outra sessão, a imagem sairia com "••••".
  if (await p.getByText(/valor (negativo )?oculto/).count()) throw new Error('valores ocultos na conta de exemplo');
  // Sem as barras presas ao pé da janela (navegação e botão de enviar), sem foco nem hover do último
  // toque, e medido do topo da página.
  await p.mouse.move(0, 0);
  await p.evaluate(async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const { position, bottom } = getComputedStyle(el);
      if (position === 'fixed' || (position === 'sticky' && bottom !== 'auto')) el.style.visibility = 'hidden';
    }
    window.scrollTo(0, 0);
    await document.fonts.ready;
  });
  for (const controle of recorte.tirar?.(p) ?? []) await controle.evaluateAll((els) => els.forEach((el) => ((el as HTMLElement).style.display = 'none')));
  await recorte.ajustar?.(p);
  await p.waitForTimeout(400);

  const { moldura, de, ate } = recorte.caixa(p);
  // Antes da foto: se a leitura falhar, o recorte é pulado e os arquivos antigos ficam.
  const resposta = variante === 'desktop' ? porExtenso((await recorte.resposta(p)).replace(/\s+/g, ' ')) : undefined;
  const lados = await caixaDe(moldura);
  let topo = Math.floor((await caixaDe(de)).topo - margem);
  let pe = (await caixaDe(ate)).pe + margem;
  const janela = p.viewportSize()!;
  let x: number;
  let largura: number;
  if (variante === 'desktop') {
    // Só a superfície do cartão, por dentro da borda: na landing, o quadro da página faz o papel do
    // cartão, e a tela não aparece com dois quadros, um dentro do outro.
    if (lados.direita - lados.esquerda - 2 < larguraPorDentro) throw new Error('cartão mais estreito que o recorte');
    largura = larguraPorDentro;
    x = Math.round((lados.esquerda + lados.direita - largura) / 2);
    topo = Math.max(topo, Math.ceil(lados.topo + 1));
    pe = Math.min(pe, Math.floor(lados.pe - 1));
  } else {
    x = 0;
    largura = janela.width;
  }
  const clip = { x, y: Math.max(0, topo), width: largura, height: Math.ceil(pe - Math.max(0, topo)) };
  // O retângulo pode pegar o começo de uma seção que não faz parte do recorte (no painel, a seguinte da
  // coluna mais curta): ela some, em vez de aparecer cortada.
  const escolhidos = await Promise.all([...moldura, ...de, ...ate].map((l) => l.elementHandle({ timeout: 5000 }).catch(() => null)));
  await p.evaluate(
    ({ clip, escolhidos }) => {
      for (const secao of document.querySelectorAll<HTMLElement>('main section')) {
        if (escolhidos.some((e) => e && (secao.contains(e) || e.contains(secao)))) continue;
        const r = secao.getBoundingClientRect();
        if (r.bottom > clip.y && r.top < clip.y + clip.height && r.right > clip.x && r.left < clip.x + clip.width) secao.style.visibility = 'hidden';
      }
    },
    { clip, escolhidos },
  );

  const arquivo = `${pasta}/${recorte.nome}-${variante}-${tema}`;
  const png = `${arquivo}.png`;
  await p.screenshot({ path: png, clip, fullPage: true, animations: 'disabled' });
  if (variante === 'desktop') {
    webp(png, `${arquivo}-2x.webp`);
    webp(png, `${arquivo}.webp`, '1/2');
  } else {
    webp(png, `${arquivo}-3x.webp`);
    webp(png, `${arquivo}-2x.webp`, '2/3');
  }
  rmSync(png);
  (medidas[recorte.nome] ??= {})[variante] = [clip.width, clip.height];
  if (resposta) medidas[recorte.nome]!.resposta = resposta;
}

const medidas: Medidas = existsSync(manifesto) ? JSON.parse(readFileSync(manifesto, 'utf8')) : {};
const ipDeTeste = () => `10.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 254)}`;
// O campo de data segue o idioma do navegador, não o da página: sem isto sai 12/04/2026.
const navegador = await chromium.launch({ args: ['--lang=pt-BR'] });
// O app limita tentativas de entrada por IP: cada contexto se apresenta com um IP de teste.
const comum = () => ({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', extraHTTPHeaders: { 'x-forwarded-for': ipDeTeste() } });

const entrada = await navegador.newContext(comum());
const login = await entrada.newPage();
await login.goto(`${base}/entrar`);
await login.getByLabel('Nome de usuário').fill('exemplo');
await login.getByLabel('Senha', { exact: true }).fill(process.env.SENHA_DO_EXEMPLO ?? 'exemplo local do minetworth');
await login.getByRole('button', { name: 'Entrar' }).click();
await login.waitForURL('**/painel');
const sessao = await entrada.storageState();
await entrada.close();

let falhas = 0;
for (const variante of ['desktop', 'celular'] as const) {
  for (const tema of ['claro', 'escuro'] as const) {
    const janela = JANELAS[variante];
    for (const recorte of RECORTES) {
      const contexto = await navegador.newContext({ ...comum(), ...janela, storageState: sessao, colorScheme: tema === 'claro' ? 'light' : 'dark' });
      const pagina = await contexto.newPage();
      try {
        await recortar(pagina, recorte, variante, tema, medidas);
        console.info(`Recorte ${recorte.nome} (${variante}, ${tema}) pronto.`);
      } catch (erro) {
        falhas++;
        console.error(`Recorte ${recorte.nome} (${variante}, ${tema}) pulado: ${(erro as Error).message.split('\n')[0]}`);
      }
      await contexto.close();
    }
  }
}
await navegador.close();
// Recorte que saiu da lista: some do manifesto (e do tipo que a landing lê) e de public/capturas.
for (const nome of Object.keys(medidas)) {
  if (RECORTES.some((r) => r.nome === nome)) continue;
  delete medidas[nome];
  for (const arquivo of readdirSync(pasta)) if (arquivo.startsWith(`${nome}-desktop-`) || arquivo.startsWith(`${nome}-celular-`)) rmSync(`${pasta}/${arquivo}`);
}
writeFileSync(manifesto, `${JSON.stringify(medidas, null, 2)}\n`);
if (falhas > 0) process.exitCode = 1;

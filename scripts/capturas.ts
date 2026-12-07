// Gera os recortes da landing a partir do app rodando com a conta de exemplo. Cada recorte mostra
// só o trecho da tela que prova uma frase da landing, em tamanho real, e a página diz que os dados
// são de exemplo.
//
//   npm run banco          (outro terminal; banco local)
//   npm run exemplo        (uma vez: cria a conta exemplo@minetworth.test)
//   npm run dev            (outro terminal)
//   npm run capturas -- http://localhost:3000
//
// Requer o Chromium do Playwright (npx playwright install chromium) e o ffmpeg no PATH, que converte
// para WebP. Para cada recorte saem, nos temas claro e escuro, a versão de desktop em 1x e 2x e a de
// celular (janela de 390 px) em 2x. As medidas vão para public/capturas/recortes.json, que a landing
// lê: depois de mudar uma tela, basta rodar de novo. Um recorte que falhar mantém os arquivos antigos.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { chromium, type Locator, type Page } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:3000';
const pasta = 'public/capturas';
const manifesto = `${pasta}/recortes.json`;
// Menor que o vão de 12 px entre cartões menos os 3 px da sombra baixa: borda e sombra do vizinho ficam
// fora. Na lista do calendário entram só os filetes entre os dias, um em cima e um embaixo.
const margem = 8;
// Largura dos recortes de desktop por dentro do cartão, igual nos três para as molduras da landing
// alinharem na coluna. Parte da superfície do mais estreito, o do formulário de lançamento
// (--largura-do-formulario + 2 × --espaco-6 − 2 px de borda = 686), menos 1 px de cada lado: no
// calendário, os filetes entre os dias chegam à moldura em vez de parar a 1 px dela.
const larguraPorDentro = 684;
mkdirSync(pasta, { recursive: true });

type Variante = 'desktop' | 'celular';
type Medidas = Record<string, Partial<Record<Variante, [number, number]>>>;

// O desktop abre em 1024 px: a coluna de conteúdo cabe inteira, sem redução, ao lado do texto da
// landing. O celular tem a largura da tela, com o respiro do próprio app.
const JANELAS = {
  desktop: { viewport: { width: 1024, height: 900 }, deviceScaleFactor: 2 },
  celular: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

interface Recorte {
  nome: string;
  /** Janela própria no desktop, para a imagem da abertura, que ocupa a coluna inteira da landing. */
  janelaDoDesktop?: number;
  preparar: (p: Page) => Promise<unknown>;
  /**
   * A moldura é o cartão do app. No desktop, o recorte fica por dentro da borda dela; com janela
   * própria, justo nas laterais dela. No celular, vai de borda a borda da janela. O topo vem do
   * primeiro de `de`; o pé, do último de `ate`.
   */
  caixa: (p: Page, variante: Variante) => { moldura: Locator[]; de: Locator[]; ate: Locator[] };
}

const secaoCom = (p: Page, texto: string | RegExp) => p.locator('main section').filter({ hasText: texto }).first();
const simulador = (p: Page) => p.locator('section:has(#titulo-do-simulador)');
const ajudaDasParcelas = (l: Page | Locator) => l.getByText(/^\d+x de /).first();

const RECORTES: Recorte[] = [
  {
    // A abertura: no desktop, as duas seções do alto do painel, que juntas têm a largura do conteúdo do
    // app (1180 − 2 × 32 = 1116 a 1440 px), a mesma da coluna da landing; no celular, só o livre para gastar.
    nome: 'painel',
    janelaDoDesktop: 1440,
    preparar: (p) => p.goto(`${base}/painel`),
    caixa: (p, variante) => {
      const livre = secaoCom(p, 'Livre para gastar');
      const lado = variante === 'desktop' ? [livre, p.locator('main section').filter({ has: p.getByRole('heading', { name: 'Vence em breve' }) }).first()] : [livre];
      return { moldura: lado, de: lado, ate: lado };
    },
  },
  {
    nome: 'lancamento',
    preparar: async (p) => {
      await p.goto(`${base}/lancamentos/novo`);
      await p.getByLabel('Valor').fill('2.399,00');
      await p.getByLabel('Descrição').fill('Celular novo');
      await p.getByLabel('Pago com').selectOption({ label: 'Cartão principal' });
      await p.getByLabel('Categoria').selectOption({ label: 'Compras' });
      await p.getByText('Parcelar, repetir e observações').click();
      await p.getByLabel('Parcelas').fill('6');
    },
    // Da data às parcelas: cartão, fatura em que a compra entra e o valor de cada parcela.
    caixa: (p) => ({
      moldura: [p.locator('main section').filter({ has: p.locator('form') }).first()],
      de: [p.locator('main label').filter({ hasText: /^Data$/ }).first()],
      ate: [ajudaDasParcelas(p)],
    }),
  },
  {
    // A landing pergunta "E se eu parcelar em seis vezes?": o recorte mostra 6x.
    nome: 'projecao',
    preparar: async (p) => {
      await p.goto(`${base}/projecao?horizonte=3`);
      await p.getByRole('button', { name: 'Compra parcelada' }).click();
      await p.getByLabel('Valor total').fill('3.600,00');
      await p.getByLabel('Descrição').fill('Notebook');
      await p.getByLabel('Parcelas').fill('6');
    },
    // No desktop, do título do simulador às parcelas, com o resultado ao lado; no celular o resultado
    // fica depois do formulário, e o recorte começa no resumo que o app mostra acima da hipótese.
    caixa: (p, variante) => {
      const secao = simulador(p);
      const de = variante === 'desktop' ? secao : secao.locator('p').filter({ hasText: /^Saldo em .+:/ }).first();
      return { moldura: [secao], de: [de], ate: [ajudaDasParcelas(secao)] };
    },
  },
  {
    // O dia com mais de uma conta (o único que mostra "Saem") e o dia seguinte com algo marcado.
    nome: 'calendario',
    preparar: (p) => p.goto(`${base}/calendario`),
    caixa: (p) => {
      const dia = p.locator('main ol > li').filter({ hasText: 'Saem' }).first();
      return { moldura: [dia.locator('xpath=..')], de: [dia], ate: [dia, dia.locator('xpath=following-sibling::li[.//ul][1]')] };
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

function webp(origem: string, destino: string, metade: boolean) {
  const escala = metade ? ['-vf', 'scale=iw/2:-1:flags=lanczos'] : [];
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', origem, ...escala, '-c:v', 'libwebp', '-preset', 'text', '-quality', '85', destino]);
}

async function recortar(p: Page, recorte: Recorte, variante: Variante, tema: 'claro' | 'escuro', medidas: Medidas) {
  await recorte.preparar(p);
  await p.waitForLoadState('networkidle');
  if ((await p.title()).startsWith('404')) throw new Error('tela não encontrada');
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
  await p.waitForTimeout(400);

  const { moldura, de, ate } = recorte.caixa(p, variante);
  const lados = await caixaDe(moldura);
  let topo = Math.floor((await caixaDe(de)).topo - margem);
  let pe = (await caixaDe(ate)).pe + margem;
  const janela = p.viewportSize()!;
  let x: number;
  let largura: number;
  if (variante === 'desktop' && !recorte.janelaDoDesktop) {
    // Só a superfície do cartão, por dentro da borda: na landing, o quadro da página faz o papel do
    // cartão, e a tela não aparece com dois quadros, um dentro do outro.
    if (lados.direita - lados.esquerda - 2 < larguraPorDentro) throw new Error('cartão mais estreito que o recorte');
    largura = larguraPorDentro;
    x = Math.round((lados.esquerda + lados.direita - largura) / 2);
    topo = Math.max(topo, Math.ceil(lados.topo + 1));
    pe = Math.min(pe, Math.floor(lados.pe - 1));
  } else if (variante === 'desktop') {
    // Justo nas bordas dos cartões, sem margem: na landing, elas ficam no alinhamento do texto.
    x = Math.round(lados.esquerda);
    largura = Math.round(lados.direita) - x;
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
  webp(png, `${arquivo}-2x.webp`, false);
  if (variante === 'desktop') webp(png, `${arquivo}.webp`, true);
  rmSync(png);
  (medidas[recorte.nome] ??= {})[variante] = [clip.width, clip.height];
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
await login.getByLabel('E-mail').fill('exemplo@minetworth.test');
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
      const viewport = variante === 'desktop' && recorte.janelaDoDesktop ? { ...janela.viewport, width: recorte.janelaDoDesktop } : janela.viewport;
      const contexto = await navegador.newContext({ ...comum(), ...janela, viewport, storageState: sessao, colorScheme: tema === 'claro' ? 'light' : 'dark' });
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
writeFileSync(manifesto, `${JSON.stringify(medidas, null, 2)}\n`);
if (falhas > 0) process.exitCode = 1;

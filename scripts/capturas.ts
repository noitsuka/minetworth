// Gera as capturas da landing a partir do app rodando com a conta de exemplo
// (npm run exemplo). As imagens mostram dados fictícios e a legenda diz isso.
//
//   npm run capturas -- http://localhost:3100
//
// Requer o Chromium do Playwright e o ffmpeg no PATH para converter em WebP. Cada tela sai
// em 1600, 1200 e 800 px de largura, para a landing servir o tamanho certo a cada tela.

import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:3000';
const pasta = 'public/capturas';
const largura = 1600;
const altura = 1000;
const LARGURAS = [1600, 1200, 800] as const;
mkdirSync(pasta, { recursive: true });

async function entrar(pagina: Page) {
  await pagina.goto(`${base}/entrar`);
  await pagina.getByLabel('E-mail').fill('exemplo@minetworth.test');
  await pagina.getByLabel('Senha', { exact: true }).fill(process.env.SENHA_DO_EXEMPLO ?? 'exemplo local do minetworth');
  await pagina.getByRole('button', { name: 'Entrar' }).click();
  await pagina.waitForURL('**/painel');
}

const telas: { nome: string; preparar: (p: Page) => Promise<void> }[] = [
  { nome: 'painel', preparar: (p) => p.goto(`${base}/painel`).then(() => undefined) },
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
      await p.getByLabel('Descrição').focus();
    },
  },
  {
    // A legenda da landing fala do simulador com uma compra parcelada: a captura mostra isso.
    nome: 'projecao',
    preparar: async (p) => {
      await p.goto(`${base}/projecao?horizonte=3`);
      await p.getByRole('button', { name: 'Compra parcelada' }).click();
      await p.getByLabel('Valor total').fill('3.600,00');
      await p.getByLabel('Descrição').fill('Notebook');
      // O simulador no topo da imagem, sem pedaço do gráfico de cima.
      await p.evaluate(() => {
        const secao = document.getElementById('titulo-do-simulador')?.closest('section');
        if (secao) window.scrollTo(0, secao.getBoundingClientRect().top + window.scrollY - 24);
      });
    },
  },
  { nome: 'calendario', preparar: (p) => p.goto(`${base}/calendario`).then(() => undefined) },
];

// O campo de data segue o idioma do navegador, não o da página: sem isto sai 12/04/2026.
const navegador = await chromium.launch({ args: ['--lang=pt-BR'] });
for (const tema of ['claro', 'escuro'] as const) {
  const contexto = await navegador.newContext({ viewport: { width: largura, height: altura }, colorScheme: tema === 'claro' ? 'light' : 'dark', locale: 'pt-BR' });
  const pagina = await contexto.newPage();
  await entrar(pagina);
  for (const tela of telas) {
    const resposta = await tela.preparar(pagina).then(() => true).catch(() => false);
    if (!resposta || (await pagina.title()).startsWith('404')) {
      console.info(`Tela ${tela.nome} indisponível; captura pulada.`);
      continue;
    }
    await pagina.waitForLoadState('networkidle');
    const png = `${pasta}/${tela.nome}-${tema}.png`;
    await pagina.screenshot({ path: png });
    for (const largura of LARGURAS) {
      const sufixo = largura === 1600 ? '' : `-${largura}`;
      execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', png, '-vf', `scale=${largura}:-1:flags=lanczos`, '-c:v', 'libwebp', '-quality', '82', `${pasta}/${tela.nome}-${tema}${sufixo}.webp`]);
    }
    rmSync(png);
    console.info(`Captura ${tela.nome} (${tema}) pronta.`);
  }
  await contexto.close();
}
await navegador.close();

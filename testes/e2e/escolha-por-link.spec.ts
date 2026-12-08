import { cadastrarEEntrar, expect, novoNomeDeUsuario, test } from './apoio';

// Abaixo de 640 px a fileira de escolhas rola de lado, e o foco do navegador só rola quando a
// pílula está toda fora da vista: a que estava pela metade ficava cortada, com o anel aberto.
test.use({ viewport: { width: 390, height: 844 } });

test('no celular, a pílula focada pelo teclado aparece inteira, com o anel de foco', async ({ page }) => {
  await cadastrarEEntrar(page, novoNomeDeUsuario('pilula'));
  await page.goto('/projecao');
  const fileira = page.getByRole('navigation', { name: 'Período da projeção' });
  await fileira.getByRole('link', { name: '6 meses' }).focus();
  await page.keyboard.press('Tab');
  const ultima = fileira.getByRole('link', { name: '12 meses' });
  await expect(ultima).toBeFocused();

  const { pilula, recorte } = await ultima.evaluate((a) => ({
    pilula: a.getBoundingClientRect().toJSON() as DOMRect,
    recorte: a.closest('ul')!.getBoundingClientRect().toJSON() as DOMRect,
  }));
  // O anel tem 2 px, a 2 px da borda; meio pixel de folga para o arredondamento da rolagem.
  expect(pilula.left - 4).toBeGreaterThanOrEqual(recorte.left - 0.5);
  expect(pilula.right + 4).toBeLessThanOrEqual(recorte.right + 0.5);
});

// Tocar a escolhida refazia a página e a transição sem mudar nada.
test('a pílula escolhida não navega de novo e continua no Tab, anunciada como a atual', async ({ page }) => {
  await cadastrarEEntrar(page, novoNomeDeUsuario('pilula-atual'));
  await page.goto('/projecao');
  const fileira = page.getByRole('navigation', { name: 'Período da projeção' });
  const atual = fileira.getByRole('link', { name: 'Fim do mês' });
  await expect(atual).toHaveAttribute('aria-current', 'page');

  const navegacoes: string[] = [];
  page.on('request', (r) => {
    const cabecalhos = r.headers();
    if (cabecalhos.rsc && !cabecalhos['next-router-prefetch']) navegacoes.push(r.url());
  });
  await atual.click();
  await atual.press('Enter');
  await page.waitForTimeout(500);
  expect(navegacoes).toEqual([]);
  await expect(atual).toBeFocused();
  await expect(atual).toHaveAttribute('aria-current', 'page');

  // As outras continuam navegando.
  await fileira.getByRole('link', { name: '3 meses' }).click();
  await expect(fileira.getByRole('link', { name: '3 meses' })).toHaveAttribute('aria-current', 'page');
});

// A escolhida ignorava o toque mesmo com outra carregando: quem mudava de ideia acabava na outra.
test('tocar outra pílula e voltar à escolhida antes da resposta fica na escolhida', async ({ page }) => {
  await cadastrarEEntrar(page, novoNomeDeUsuario('pilula-volta'));
  let liberar = () => {};
  const liberado = new Promise<void>((r) => (liberar = r));
  await page.route(
    (url) => url.searchParams.get('horizonte') === '3',
    async (rota) => {
      if (rota.request().headers().rsc) await liberado;
      await rota.continue();
    },
  );
  await page.goto('/projecao');
  const fileira = page.getByRole('navigation', { name: 'Período da projeção' });
  const tres = fileira.getByRole('link', { name: '3 meses' });
  const atual = fileira.getByRole('link', { name: 'Fim do mês' });

  await tres.click();
  await expect(tres.locator('[data-pendente]')).toBeAttached();
  await atual.click();
  await expect(tres.locator('[data-pendente]')).not.toBeAttached();
  liberar();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/projecao$/);
  await expect(atual).toHaveAttribute('aria-current', 'page');
});

test.describe('no toque', () => {
  test.use({ isMobile: true, hasTouch: true });

  // Rolar a pílula no foco que o toque dá tirava o link de baixo do dedo antes de ele subir.
  test('a pílula meio escondida troca o período tocada na borda', async ({ page }) => {
    await cadastrarEEntrar(page, novoNomeDeUsuario('pilula-toque'));
    await page.goto('/projecao?horizonte=12');
    // Numa carga completa, o esqueleto do loading.tsx fica por cima até o React revelar a página (em lotes
    // de até 300 ms) e a transição de saída dele acabar. O toque por coordenada não espera isso como o click.
    await page.waitForFunction(() => !document.querySelector('[class*="carregamento"]') && !document.documentElement.matches(':active-view-transition'));
    const fileira = page.getByRole('navigation', { name: 'Período da projeção' });
    const primeira = fileira.getByRole('link', { name: 'Fim do mês' });
    const { x, y } = await primeira.evaluate((a) => {
      const ul = a.closest('ul')!;
      ul.scrollLeft = ul.scrollWidth;
      const recorte = ul.getBoundingClientRect();
      const pilula = a.getBoundingClientRect();
      return { x: recorte.left + 2, y: pilula.top + pilula.height / 2 };
    });
    await page.touchscreen.tap(x, y);
    await expect(primeira).toHaveAttribute('aria-current', 'page');
  });
});

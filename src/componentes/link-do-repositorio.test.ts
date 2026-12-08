import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LinkDoRepositorio } from './link-do-repositorio';

const html = () => renderToStaticMarkup(createElement(LinkDoRepositorio));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('LinkDoRepositorio', () => {
  it('não deixa nada no HTML enquanto o repositório não for público', () => {
    vi.stubEnv('REPOSITORIO_PUBLICO', undefined);
    expect(html()).toBe('');
    for (const valor of ['', 'nao', 'true', '1', 'SIM']) {
      vi.stubEnv('REPOSITORIO_PUBLICO', valor);
      expect(html(), valor).toBe('');
    }
  });

  it('com REPOSITORIO_PUBLICO=sim, é um link para o repositório com nome acessível e o desenho escondido', () => {
    vi.stubEnv('REPOSITORIO_PUBLICO', 'sim');
    const link = html();
    expect(link).toMatch(/^<a href="https:\/\/github\.com\/noitsuka\/minetworth" class="[^"]+" aria-label="Código da MiNetworth no GitHub"><svg /);
    expect(link).toContain('aria-hidden="true"');
    expect(link).toContain('fill="currentColor"');
    // Abre na mesma aba, como o outro link externo do rodapé (o perfil do autor).
    expect(link).not.toContain('target=');
  });

  it('aceita o valor com espaços em volta, como pode vir colado no painel da hospedagem', () => {
    vi.stubEnv('REPOSITORIO_PUBLICO', ' sim\n');
    expect(html()).toContain('href="https://github.com/noitsuka/minetworth"');
  });
});

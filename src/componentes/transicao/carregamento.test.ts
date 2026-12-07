import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

// O fallback repete o título e a descrição fixa da página; se a página mudar o texto, o título pularia na chegada.
const AREA_LOGADA = join(process.cwd(), 'src/app/(app)');
const carregamentos = readdirSync(AREA_LOGADA, { recursive: true, encoding: 'utf8' }).filter((arquivo) => arquivo.endsWith('loading.tsx'));

describe('loading.tsx da área logada', () => {
  it.each(carregamentos)('%s repete os textos fixos do cabeçalho da página', (arquivo) => {
    const textos = [...readFileSync(join(AREA_LOGADA, arquivo), 'utf8').matchAll(/(?:titulo|descricao)="([^"]+)"/g)].map((m) => m[1]);
    const pagina = readFileSync(join(AREA_LOGADA, dirname(arquivo), 'page.tsx'), 'utf8');
    for (const texto of textos) expect(pagina).toContain(`"${texto}"`);
  });
});

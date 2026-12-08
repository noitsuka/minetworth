import { describe, expect, it, vi } from 'vitest';
import { CORES } from '@/dominio/categorias';
import { corLivre } from './contas-do-usuario';

// A sessão devolve direto as contas do teste: só a escolha da cor importa aqui.
const contas = vi.hoisted(() => ({ lista: [] as { cor: string; arquivada: boolean }[] }));
vi.mock('@/servidor/sessao', () => ({ noEscopoDoUsuario: async () => contas.lista }));

describe('corLivre', () => {
  it('escolhe a primeira cor que nenhuma conta ativa usa; a arquivada não ocupa cor', async () => {
    contas.lista = [
      { cor: CORES[0], arquivada: false },
      { cor: CORES[1], arquivada: true },
      { cor: CORES[2], arquivada: false },
    ];
    expect(await corLivre()).toBe(CORES[1]);
  });

  it('com todas as cores em uso, reparte pelo número de contas ativas', async () => {
    contas.lista = [...CORES, CORES[0], CORES[1]].map((cor) => ({ cor, arquivada: false }));
    expect(await corLivre()).toBe(CORES[(CORES.length + 2) % CORES.length]);
  });
});

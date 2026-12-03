import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoDeTeste, criarUsuarioDeTeste } from './banco/banco-de-teste';
import { session } from './banco/esquema';
import type { Banco } from './banco/transacao';
import { listarSessoes, tokenDaSessao } from './sessoes-abertas';

let banco: Banco;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
}, 60_000);
afterAll(async () => encerrar());

const DIA = 24 * 60 * 60 * 1000;

async function abrirSessao(usuarioId: string, id: string, expiraEmDias: number) {
  await banco.insert(session).values({ id, token: `token-${id}`, userId: usuarioId, expiresAt: new Date(Date.now() + expiraEmDias * DIA), userAgent: 'Firefox' });
}

describe('sessões abertas', () => {
  it('lista só as válidas do próprio usuário, sem o token', async () => {
    const ana = await criarUsuarioDeTeste(banco, 'ana');
    const bruno = await criarUsuarioDeTeste(banco, 'bruno');
    await abrirSessao(ana, 'ana-celular', 10);
    await abrirSessao(ana, 'ana-vencida', -1);
    await abrirSessao(bruno, 'bruno-notebook', 10);

    const sessoes = await listarSessoes(ana, banco);
    expect(sessoes.map((s) => s.id)).toEqual(['ana-celular']);
    expect(Object.keys(sessoes[0]!)).not.toContain('token');
  });

  it('o token só sai para o dono da sessão', async () => {
    const carla = await criarUsuarioDeTeste(banco, 'carla');
    const davi = await criarUsuarioDeTeste(banco, 'davi');
    await abrirSessao(carla, 'carla-tablet', 10);

    expect(await tokenDaSessao(carla, 'carla-tablet', banco)).toBe('token-carla-tablet');
    expect(await tokenDaSessao(davi, 'carla-tablet', banco)).toBeNull();
  });
});

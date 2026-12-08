import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { criarBancoDeTeste, criarUsuarioDeTeste } from './banco/banco-de-teste';
import { codigoDeRecuperacao, user } from './banco/esquema';
import type { Banco } from './banco/transacao';
import {
  codigoDisponivel,
  contarCodigosRestantes,
  gastarCodigo,
  gerarCodigos,
  normalizarCodigo,
  QUANTIDADE_DE_CODIGOS,
  substituirCodigos,
  verificadorDoCodigo,
} from './codigos-de-recuperacao';

const bd = vi.hoisted(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://teste@127.0.0.1:1/teste');
  vi.stubEnv('BETTER_AUTH_SECRET', 'segredo-dos-testes-de-unidade-0123456789');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
  return { atual: undefined as unknown };
});
vi.mock('./banco/cliente', () => ({ banco: () => bd.atual }));

let banco: Banco;
let encerrar: () => Promise<void>;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
  bd.atual = banco;
}, 60_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await encerrar();
});

const verificadorDe = (usuarioId: string, codigo: string) => verificadorDoCodigo(usuarioId, normalizarCodigo(codigo)!);

describe('geração', () => {
  it('10 códigos de 16 símbolos do Crockford, em grupos de 4, todos diferentes', () => {
    const codigos = gerarCodigos();
    expect(codigos).toHaveLength(QUANTIDADE_DE_CODIGOS);
    for (const c of codigos) expect(c).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
    expect(new Set(codigos).size).toBe(QUANTIDADE_DE_CODIGOS);
  });

  it('usa os 32 símbolos com frequência parecida (sem viés grosseiro do gerador)', () => {
    const contagem = new Map<string, number>();
    for (let i = 0; i < 200; i++) for (const s of gerarCodigos().join('').replace(/-/g, '')) contagem.set(s, (contagem.get(s) ?? 0) + 1);
    expect(contagem.size).toBe(32);
    // 32.000 símbolos: 1.000 por símbolo em média; ±25% é folga larga para o acaso.
    for (const vezes of contagem.values()) {
      expect(vezes).toBeGreaterThan(750);
      expect(vezes).toBeLessThan(1250);
    }
  });
});

describe('normalização do código digitado', () => {
  it('aceita minúsculas, espaços e hífens, e lê I, L e O como 1, 1 e 0', () => {
    expect(normalizarCodigo('7kq2-m9xd-4tpa-hc3b')).toBe('7KQ2M9XD4TPAHC3B');
    expect(normalizarCodigo(' 7KQ2 M9XD  4TPA HC3B ')).toBe('7KQ2M9XD4TPAHC3B');
    expect(normalizarCodigo('IL0O-0000-0000-0000')).toBe('1100000000000000');
  });

  it('aceita a linha inteira do arquivo baixado, com a numeração', () => {
    expect(normalizarCodigo(' 1. 7KQ2-M9XD-4TPA-HC3B')).toBe('7KQ2M9XD4TPAHC3B');
    expect(normalizarCodigo('10. 7KQ2-M9XD-4TPA-HC3B\n')).toBe('7KQ2M9XD4TPAHC3B');
    expect(normalizarCodigo('3) 7kq2m9xd4tpahc3b')).toBe('7KQ2M9XD4TPAHC3B');
    // Sem o ponto ou o parêntese, o número é parte do código, e sobra um símbolo.
    expect(normalizarCodigo('1 7KQ2-M9XD-4TPA-HC3B')).toBeNull();
  });

  it.each(['', 'abc', '7KQ2-M9XD-4TPA-HC3', '7KQ2-M9XD-4TPA-HC3BX', '7KQ2-M9XD-4TPA-HC3U', '7KQ2_M9XD_4TPA_HC3B'])('recusa "%s"', (texto) => {
    expect(normalizarCodigo(texto)).toBeNull();
  });
});

describe('verificador', () => {
  it('é determinístico, depende do usuário e do código, e não contém o código', () => {
    const codigo = 'ABCDEFGHJKMNPQRS';
    const a = verificadorDoCodigo('usuario-a', codigo);
    expect(verificadorDoCodigo('usuario-a', codigo)).toBe(a);
    expect(verificadorDoCodigo('usuario-b', codigo)).not.toBe(a);
    expect(verificadorDoCodigo('usuario-a', 'ABCDEFGHJKMNPQRT')).not.toBe(a);
    expect(a).not.toContain(codigo);
    expect(a).toMatch(/^[\w-]{43}$/);
  });

  it('a rotação do segredo (BETTER_AUTH_SECRETS) não muda o verificador: os códigos já entregues continuam valendo', async () => {
    const codigo = 'ABCDEFGHJKMNPQRS';
    const antes = verificadorDoCodigo('usuario-a', codigo);
    vi.stubEnv('BETTER_AUTH_SECRETS', '2:segredo-novo-da-rotacao-com-mais-de-32-caracteres,1:segredo-dos-testes-de-unidade-0123456789');
    try {
      vi.resetModules();
      const depois = await import('./codigos-de-recuperacao');
      expect(depois.verificadorDoCodigo('usuario-a', codigo)).toBe(antes);
    } finally {
      delete process.env.BETTER_AUTH_SECRETS;
    }
  });
});

describe('no banco', () => {
  it('substituir apaga os antigos; o banco guarda só verificadores', async () => {
    const usuarioId = await criarUsuarioDeTeste(banco, 'codigos');
    const antigos = await substituirCodigos(usuarioId);
    const novos = await substituirCodigos(usuarioId);
    expect(await contarCodigosRestantes(usuarioId)).toBe(10);
    expect(await codigoDisponivel(usuarioId, verificadorDe(usuarioId, antigos[0]!))).toBe(false);
    expect(await codigoDisponivel(usuarioId, verificadorDe(usuarioId, novos[0]!))).toBe(true);
    const guardados = JSON.stringify(await banco.select().from(codigoDeRecuperacao).where(eq(codigoDeRecuperacao.usuarioId, usuarioId)));
    for (const c of novos) expect(guardados).not.toContain(c.replace(/-/g, ''));
  });

  it('cada código é gasto uma vez; conferir não gasta', async () => {
    const usuarioId = await criarUsuarioDeTeste(banco, 'uso-unico');
    const [codigo] = await substituirCodigos(usuarioId);
    const verificador = verificadorDe(usuarioId, codigo!);
    expect(await codigoDisponivel(usuarioId, verificador)).toBe(true);
    expect(await codigoDisponivel(usuarioId, verificador)).toBe(true);
    expect(await banco.transaction((tx) => gastarCodigo(tx, usuarioId, verificador))).toBe(true);
    expect(await banco.transaction((tx) => gastarCodigo(tx, usuarioId, verificador))).toBe(false);
    expect(await codigoDisponivel(usuarioId, verificador)).toBe(false);
    expect(await contarCodigosRestantes(usuarioId)).toBe(9);
  });

  it('dois gastos simultâneos do mesmo código: um só recebe a linha', async () => {
    const usuarioId = await criarUsuarioDeTeste(banco, 'simultaneo');
    const [codigo] = await substituirCodigos(usuarioId);
    const verificador = verificadorDe(usuarioId, codigo!);
    const resultados = await Promise.all([1, 2, 3].map(() => banco.transaction((tx) => gastarCodigo(tx, usuarioId, verificador))));
    expect(resultados.filter(Boolean)).toHaveLength(1);
  });

  it('o código de um usuário não é gasto na conta de outro', async () => {
    const ana = await criarUsuarioDeTeste(banco, 'ana');
    const bruno = await criarUsuarioDeTeste(banco, 'bruno');
    const [codigo] = await substituirCodigos(ana);
    await substituirCodigos(bruno);
    const naContaDoBruno = verificadorDe(bruno, codigo!);
    expect(await codigoDisponivel(bruno, naContaDoBruno)).toBe(false);
    expect(await banco.transaction((tx) => gastarCodigo(tx, bruno, naContaDoBruno))).toBe(false);
    // Nem com o verificador certo da Ana apontado para o Bruno.
    expect(await banco.transaction((tx) => gastarCodigo(tx, bruno, verificadorDe(ana, codigo!)))).toBe(false);
    expect(await contarCodigosRestantes(ana)).toBe(10);
  });

  it('excluir o usuário apaga os códigos em cascata', async () => {
    const usuarioId = await criarUsuarioDeTeste(banco, 'cascata');
    await substituirCodigos(usuarioId);
    await banco.delete(user).where(eq(user.id, usuarioId));
    expect(await banco.select().from(codigoDeRecuperacao).where(eq(codigoDeRecuperacao.usuarioId, usuarioId))).toHaveLength(0);
  });
});

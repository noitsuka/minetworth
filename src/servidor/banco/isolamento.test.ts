import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoDeTeste, criarUsuarioDeTeste } from './banco-de-teste';
import { categoria, conta, lancamento } from './esquema';
import { type Banco, emTransacaoDoUsuario } from './transacao';

let banco: Banco;
let encerrar: () => Promise<void>;
let ana: string;
let bruno: string;
let contaDaAna: string;
let categoriaDaAna: string;

beforeAll(async () => {
  ({ banco, encerrar } = await criarBancoDeTeste());
  ana = await criarUsuarioDeTeste(banco, 'ana');
  bruno = await criarUsuarioDeTeste(banco, 'bruno');
  await emTransacaoDoUsuario(banco, ana, async (tx) => {
    [{ id: contaDaAna }] = (await tx
      .insert(conta)
      .values({ usuarioId: ana, nome: 'Conta da Ana', tipo: 'corrente', cor: 'azul' })
      .returning({ id: conta.id })) as [{ id: string }];
    [{ id: categoriaDaAna }] = (await tx
      .insert(categoria)
      .values({ usuarioId: ana, nome: 'Mercado', tipo: 'despesa', cor: 'verde' })
      .returning({ id: categoria.id })) as [{ id: string }];
    await tx.insert(lancamento).values({
      usuarioId: ana,
      contaId: contaDaAna,
      tipo: 'despesa',
      descricao: 'Feira',
      valor: -8000,
      data: '2026-12-01',
      efetivado: true,
      categoriaId: categoriaDaAna,
    });
  });
}, 60_000);

afterAll(async () => encerrar());

describe('isolamento entre usuários', () => {
  it('RLS esconde as linhas de outro usuário mesmo sem filtro na consulta', async () => {
    const vistasPeloBruno = await emTransacaoDoUsuario(banco, bruno, (tx) => tx.select().from(lancamento));
    const vistasPelaAna = await emTransacaoDoUsuario(banco, ana, (tx) => tx.select().from(lancamento));
    expect(vistasPeloBruno).toHaveLength(0);
    expect(vistasPelaAna).toHaveLength(1);
  });

  it('não deixa alterar nem apagar registro alheio pelo id', async () => {
    const alterados = await emTransacaoDoUsuario(banco, bruno, (tx) =>
      tx.update(conta).set({ nome: 'Invadida' }).where(eq(conta.id, contaDaAna)).returning(),
    );
    const apagados = await emTransacaoDoUsuario(banco, bruno, (tx) =>
      tx.delete(lancamento).where(eq(lancamento.contaId, contaDaAna)).returning(),
    );
    expect(alterados).toHaveLength(0);
    expect(apagados).toHaveLength(0);
  });

  it('recusa gravar linha em nome de outro usuário', async () => {
    await expect(
      emTransacaoDoUsuario(banco, bruno, (tx) =>
        tx.insert(conta).values({ usuarioId: ana, nome: 'Falsa', tipo: 'corrente', cor: 'azul' }),
      ),
    ).rejects.toThrow();
  });

  it('chave composta impede lançar na conta de outra pessoa conhecendo o UUID', async () => {
    const categoriaDoBruno = await emTransacaoDoUsuario(banco, bruno, async (tx) => {
      const [c] = await tx
        .insert(categoria)
        .values({ usuarioId: bruno, nome: 'Qualquer', tipo: 'despesa', cor: 'roxo' })
        .returning({ id: categoria.id });
      return c!.id;
    });
    await expect(
      emTransacaoDoUsuario(banco, bruno, (tx) =>
        tx.insert(lancamento).values({
          usuarioId: bruno,
          contaId: contaDaAna,
          tipo: 'despesa',
          descricao: 'Tentativa',
          valor: -1,
          data: '2026-12-01',
          efetivado: true,
          categoriaId: categoriaDoBruno,
        }),
      ),
    ).rejects.toThrow();
  });

  it('sem usuário definido na transação, o papel da aplicação não vê nada', async () => {
    const linhas = await banco.transaction(async (tx) => {
      await tx.execute(sql`select set_config('role', 'minetworth_app', true)`);
      return tx.select().from(lancamento);
    });
    expect(linhas).toHaveLength(0);
  });

  it('o papel da aplicação não lê tabelas de autenticação', async () => {
    await expect(
      emTransacaoDoUsuario(banco, ana, (tx) => tx.execute(sql`select * from "session"`)),
    ).rejects.toThrow();
  });

  it('o papel da aplicação não lê nem grava os códigos de recuperação de senha', async () => {
    // O Drizzle embrulha o erro do Postgres: a recusa de permissão fica na causa.
    const negado = { cause: { message: expect.stringMatching(/permission denied for table codigo_de_recuperacao/) } };
    await expect(emTransacaoDoUsuario(banco, ana, (tx) => tx.execute(sql`select * from codigo_de_recuperacao`))).rejects.toMatchObject(negado);
    await expect(
      emTransacaoDoUsuario(banco, ana, (tx) => tx.execute(sql`insert into codigo_de_recuperacao (usuario_id, verificador) values (${ana}, 'x')`)),
    ).rejects.toMatchObject(negado);
  });
});

describe('integridade no banco', () => {
  it('transferência precisa de duas pernas que somam zero', async () => {
    const contaDestino = await emTransacaoDoUsuario(banco, ana, async (tx) => {
      const [c] = await tx
        .insert(conta)
        .values({ usuarioId: ana, nome: 'Poupança', tipo: 'poupanca', cor: 'verde' })
        .returning({ id: conta.id });
      return c!.id;
    });
    const perna = (contaId: string, valor: number, transferenciaId: string) => ({
      usuarioId: ana,
      contaId,
      tipo: 'transferencia' as const,
      descricao: 'Guardar',
      valor,
      data: '2026-12-02',
      efetivado: true,
      transferenciaId,
    });

    const desequilibrada = crypto.randomUUID();
    await expect(
      emTransacaoDoUsuario(banco, ana, (tx) =>
        tx.insert(lancamento).values([perna(contaDaAna, -5000, desequilibrada), perna(contaDestino, 4000, desequilibrada)]),
      ),
    ).rejects.toThrow(/inconsistente/);

    const certa = crypto.randomUUID();
    await emTransacaoDoUsuario(banco, ana, (tx) =>
      tx.insert(lancamento).values([perna(contaDaAna, -5000, certa), perna(contaDestino, 5000, certa)]),
    );

    // Apagar só uma perna deixaria dinheiro sumindo.
    await expect(
      emTransacaoDoUsuario(banco, ana, (tx) =>
        tx.delete(lancamento).where(sql`${lancamento.transferenciaId} = ${certa} and ${lancamento.valor} > 0`),
      ),
    ).rejects.toThrow(/inconsistente/);
  });

  it('despesa precisa ser saída e ter categoria', async () => {
    const base = { usuarioId: ana, contaId: contaDaAna, descricao: 'x', data: '2026-12-01', efetivado: true };
    await expect(
      emTransacaoDoUsuario(banco, ana, (tx) =>
        tx.insert(lancamento).values({ ...base, tipo: 'despesa', valor: 100, categoriaId: categoriaDaAna }),
      ),
    ).rejects.toThrow();
    await expect(
      emTransacaoDoUsuario(banco, ana, (tx) => tx.insert(lancamento).values({ ...base, tipo: 'despesa', valor: -100 })),
    ).rejects.toThrow();
  });
});

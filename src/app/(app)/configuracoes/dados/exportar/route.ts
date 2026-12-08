import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { bytesDaExportacao, exportarDados, exportarLancamentosCsv } from '@/servidor/casos-de-uso/dados';
import { LEITURAS_DO_APP_ESGOTADAS, limitarLeitura } from '@/servidor/limite-de-taxa';
import { noEscopoDoUsuario, obterSessao } from '@/servidor/sessao';
import { zData } from '@/servidor/validacao';

const zPedido = z.discriminatedUnion('formato', [
  z.object({ formato: z.literal('json') }),
  z.object({ formato: z.literal('csv'), de: zData, ate: zData }),
]);

const SEM_CACHE = { 'Cache-Control': 'no-store' };

function mensagem(texto: string, status: number): Response {
  return new Response(texto, { status, headers: { ...SEM_CACHE, 'Content-Type': 'text/plain; charset=utf-8' } });
}

function arquivo(conteudo: string, nome: string, tipo: string): Response {
  return new Response(conteudo, {
    headers: { ...SEM_CACHE, 'Content-Type': `${tipo}; charset=utf-8`, 'Content-Disposition': `attachment; filename="${nome}"` },
  });
}

/**
 * Download dos dados de quem está na sessão. A sessão é conferida aqui, e não só no proxy,
 * porque o cookie pode existir e estar expirado ou revogado.
 */
export async function GET(pedido: NextRequest): Promise<Response> {
  const sessao = await obterSessao();
  if (!sessao) return mensagem('Entre na sua conta para baixar os seus dados.', 401);
  const lido = zPedido.safeParse(Object.fromEntries(pedido.nextUrl.searchParams));
  if (!lido.success) return mensagem('Pedido de exportação inválido.', 400);
  // Período invertido vira o mesmo período na ordem certa, em vez de uma página de erro.
  const [de, ate] = lido.data.formato === 'csv' ? [lido.data.de, lido.data.ate].sort() : [];
  const periodo = de && ate ? { de, ate } : undefined;
  // Cada arquivo lê os dados da conta inteira ou os lançamentos do período: 10 por dia, JSON e CSV juntos, e o teto
  // de bytes lidos do app.
  const recusa = await limitarLeitura('exportacao', sessao.user.id, 10, () => noEscopoDoUsuario((escopo) => bytesDaExportacao(escopo, periodo)));
  if (recusa === 'usuario') return mensagem('Você já baixou 10 arquivos hoje. Tente de novo depois da meia-noite, no horário de Brasília.', 429);
  if (recusa === 'app') return mensagem(LEITURAS_DO_APP_ESGOTADAS, 429);

  if (!periodo) {
    const { dados, hoje } = await noEscopoDoUsuario(async (escopo) => ({ dados: await exportarDados(escopo), hoje: escopo.hoje }));
    return arquivo(JSON.stringify(dados, null, 2), `minetworth-dados-${hoje}.json`, 'application/json');
  }
  const csv = await noEscopoDoUsuario((escopo) => exportarLancamentosCsv(escopo, periodo));
  return arquivo(csv, `minetworth-lancamentos-${periodo.de}-a-${periodo.ate}.csv`, 'text/csv');
}

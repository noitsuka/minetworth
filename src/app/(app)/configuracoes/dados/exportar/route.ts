import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { exportarDados, exportarLancamentosCsv } from '@/servidor/casos-de-uso/dados';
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
  if (!(await obterSessao())) return mensagem('Entre na sua conta para baixar os seus dados.', 401);
  const lido = zPedido.safeParse(Object.fromEntries(pedido.nextUrl.searchParams));
  if (!lido.success) return mensagem('Pedido de exportação inválido.', 400);

  if (lido.data.formato === 'json') {
    const { dados, hoje } = await noEscopoDoUsuario(async (escopo) => ({ dados: await exportarDados(escopo), hoje: escopo.hoje }));
    return arquivo(JSON.stringify(dados, null, 2), `minetworth-dados-${hoje}.json`, 'application/json');
  }

  // Período invertido vira o mesmo período na ordem certa, em vez de uma página de erro.
  const [de, ate] = [lido.data.de, lido.data.ate].sort() as [string, string];
  const csv = await noEscopoDoUsuario((escopo) => exportarLancamentosCsv(escopo, { de, ate }));
  return arquivo(csv, `minetworth-lancamentos-${de}-a-${ate}.csv`, 'text/csv');
}

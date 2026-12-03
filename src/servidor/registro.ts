import 'server-only';

/**
 * Registra uma falha inesperada sem dados do usuário. O erro do Drizzle traz a consulta
 * e os parâmetros (descrições, valores, ids); no log ficam só o código do Postgres, a
 * restrição e a tabela, que bastam para investigar.
 */
export function registrarFalha(onde: string, erro: unknown): void {
  const causa = (erro as { cause?: unknown } | null)?.cause ?? erro;
  const campo = (objeto: unknown, chave: string) =>
    objeto && typeof objeto === 'object' && chave in objeto ? String((objeto as Record<string, unknown>)[chave]) : undefined;

  if (erro && typeof erro === 'object' && 'query' in erro) {
    console.error(`[${onde}] falha no banco`, {
      codigo: campo(causa, 'code'),
      restricao: campo(causa, 'constraint'),
      tabela: campo(causa, 'table'),
    });
    return;
  }
  const nome = erro instanceof Error ? erro.name : typeof erro;
  const mensagem = erro instanceof Error ? erro.message : undefined;
  console.error(`[${onde}] ${nome}${mensagem ? `: ${mensagem}` : ''}`);
}

import { Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import { z } from 'zod';
import { CabecalhoDaPagina, LinkDeVolta, Secao, Vazio } from '@/componentes/basicos';
import { LinkDeBotao } from '@/componentes/botao';
import { ehDataValida } from '@/dominio/datas';
import { listarCategorias } from '@/servidor/casos-de-uso/categorias';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { noEscopoDoUsuario } from '@/servidor/sessao';
import { FormularioDeLancamento } from '../formulario-de-lancamento';
import estilos from '../lancamentos.module.css';

export const metadata: Metadata = { title: 'Novo lançamento' };

/** Campos que outras telas (como o simulador) podem pré-preencher pela URL. Valores inválidos são ignorados. */
const zSugestao = z.object({
  tipo: z.enum(['despesa', 'receita', 'transferencia']).optional().catch(undefined),
  valor: z.coerce.number().int().positive().max(99_999_999_999).optional().catch(undefined),
  descricao: z.string().trim().max(120).optional().catch(undefined),
  data: z.string().refine(ehDataValida).optional().catch(undefined),
  contaId: z.uuid().optional().catch(undefined),
  parcelas: z.coerce.number().int().min(1).max(480).optional().catch(undefined),
  voltar: z.string().regex(/^\/(?!\/)[\w\-/?=&%.]*$/).optional().catch(undefined),
});

export default async function PaginaDeNovoLancamento({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { voltar, ...sugestao } = zSugestao.parse(await searchParams);
  const { contas, categorias, hoje } = await noEscopoDoUsuario(async (escopo) => ({
    contas: await listarContas(escopo),
    categorias: await listarCategorias(escopo),
    hoje: escopo.hoje,
  }));

  return (
    <>
      <LinkDeVolta href={voltar ?? '/lancamentos'}>{voltar ? 'Voltar' : 'Lançamentos'}</LinkDeVolta>
      <CabecalhoDaPagina titulo="Novo lançamento" />
      <Secao className={estilos.cartaoDoFormulario}>
        {contas.length === 0 ? (
          <Vazio icone={Wallet} titulo="Cadastre uma conta primeiro" acao={<LinkDeBotao href="/contas/nova">Adicionar conta</LinkDeBotao>}>
            Todo lançamento sai de uma conta ou de um cartão.
          </Vazio>
        ) : (
          <FormularioDeLancamento
            contas={contas.map((c) => ({ id: c.id, nome: c.nome, ciclo: c.cartao }))}
            categorias={categorias.map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo }))}
            hoje={hoje}
            sugestao={sugestao}
            voltar={voltar}
          />
        )}
      </Secao>
    </>
  );
}

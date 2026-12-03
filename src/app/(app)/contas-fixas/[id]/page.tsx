import { and, eq } from 'drizzle-orm';
import { ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CabecalhoDaPagina, Etiqueta, Secao } from '@/componentes/basicos';
import { LinkDeBotao } from '@/componentes/botao';
import { FREQUENCIAS } from '@/dominio/recorrencia';
import { recorrencia } from '@/servidor/banco/esquema';
import { listarCategorias } from '@/servidor/casos-de-uso/categorias';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { listarRecorrencias } from '@/servidor/casos-de-uso/recorrencias';
import { noEscopoDoUsuario } from '@/servidor/sessao';
import { AcoesDaContaFixa } from '../acoes-da-conta-fixa';
import estilos from '../contas-fixas.module.css';
import { FormularioDeContaFixa } from '../formulario-de-conta-fixa';
import { dataCurta, SITUACOES, situacaoEfetiva } from '../regras';

export const metadata: Metadata = { title: 'Editar conta fixa' };

export default async function PaginaDaContaFixa({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const dados = await noEscopoDoUsuario(async (escopo) => {
    const serie = (await listarRecorrencias(escopo)).find((s) => s.id === id);
    if (!serie) return null;
    // ResumoDaRecorrencia não traz as observações; sem lê-las aqui, salvar a edição apagaria o que a pessoa escreveu.
    const [extra] = await escopo.tx
      .select({ observacoes: recorrencia.observacoes })
      .from(recorrencia)
      .where(and(eq(recorrencia.id, serie.id), eq(recorrencia.usuarioId, escopo.usuarioId)));
    return {
      serie,
      observacoes: extra?.observacoes ?? null,
      contas: await listarContas(escopo, { incluirArquivadas: true }),
      categorias: await listarCategorias(escopo, { incluirArquivadas: true }),
      hoje: escopo.hoje,
    };
  });
  if (!dados) notFound();

  const { serie: s, observacoes, contas, categorias, hoje } = dados;
  const despesa = s.tipo === 'despesa';
  const situacao = situacaoEfetiva(s, hoje);
  const dataFinal = s.fim ? `Data final: ${dataCurta(s.fim, hoje)}.` : '';
  const proxima = s.proximaData ? `Próximo ${despesa ? 'vencimento' : 'recebimento'} em ${dataCurta(s.proximaData, hoje)}.` : 'Nada previsto pela frente.';
  const explicacao = {
    ativa: [proxima, dataFinal],
    pausada: ['Nada é previsto enquanto estiver pausada.'],
    encerrada: [dataFinal, 'Para voltar a prever, crie uma nova conta fixa.'],
  }[situacao]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <LinkDeBotao href="/contas-fixas" variante="fantasma" pequeno className={estilos.voltar}>
        <ChevronLeft aria-hidden />
        Contas fixas
      </LinkDeBotao>
      <CabecalhoDaPagina titulo={s.descricao} descricao={`${despesa ? 'Despesa' : 'Receita'} fixa, ${FREQUENCIAS[s.frequencia].rotulo.toLowerCase()}.`} />
      <div className={estilos.grade}>
        <Secao titulo="Dados" rotuloId="dados-da-conta-fixa">
          <FormularioDeContaFixa
            contas={contas
              .filter((c) => !c.arquivada || c.id === s.conta.id)
              .map((c) => ({ id: c.id, nome: c.nome, ehCartao: c.cartao !== null, arquivada: c.arquivada }))}
            categorias={categorias.filter((c) => !c.arquivada || c.id === s.categoria.id)}
            hoje={hoje}
            edicao={{
              id: s.id,
              tipo: s.tipo,
              descricao: s.descricao,
              valor: s.valor,
              contaId: s.conta.id,
              categoriaId: s.categoria.id,
              formaDePagamento: s.formaDePagamento,
              frequencia: s.frequencia,
              inicio: s.inicio,
              fim: s.fim,
              observacoes,
            }}
          />
        </Secao>
        <Secao titulo="Situação" rotuloId="situacao-da-conta-fixa">
          <p className={estilos.situacaoAtual}>
            <Etiqueta tom={SITUACOES[situacao].tom}>{SITUACOES[situacao].rotulo}</Etiqueta>
            {explicacao}
          </p>
          <AcoesDaContaFixa id={s.id} descricao={s.descricao} tipo={s.tipo} situacao={situacao} inicio={s.inicio} hoje={hoje} />
        </Secao>
      </div>
    </>
  );
}

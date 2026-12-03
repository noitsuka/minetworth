import { ChevronLeft, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import { CabecalhoDaPagina, Secao, Vazio } from '@/componentes/basicos';
import { LinkDeBotao } from '@/componentes/botao';
import { listarCategorias } from '@/servidor/casos-de-uso/categorias';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { noEscopoDoUsuario } from '@/servidor/sessao';
import estilos from '../contas-fixas.module.css';
import { FormularioDeContaFixa } from '../formulario-de-conta-fixa';

export const metadata: Metadata = { title: 'Nova conta fixa' };

export default async function PaginaDeNovaContaFixa({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const { tipo } = await searchParams;
  const { contas, categorias, hoje } = await noEscopoDoUsuario(async (escopo) => ({
    contas: await listarContas(escopo),
    categorias: await listarCategorias(escopo),
    hoje: escopo.hoje,
  }));

  return (
    <>
      <LinkDeBotao href="/contas-fixas" variante="fantasma" pequeno className={estilos.voltar}>
        <ChevronLeft aria-hidden />
        Contas fixas
      </LinkDeBotao>
      <CabecalhoDaPagina titulo="Nova conta fixa" descricao="O que se repete, como aluguel, energia, uma assinatura ou o salário." />
      <Secao className={estilos.larguraDoFormulario}>
        {contas.length === 0 ? (
          <Vazio icone={Wallet} titulo="Cadastre uma conta primeiro" acao={<LinkDeBotao href="/contas/nova">Adicionar conta</LinkDeBotao>}>
            Toda conta fixa sai de uma conta ou de um cartão.
          </Vazio>
        ) : (
          <FormularioDeContaFixa
            contas={contas.map((c) => ({ id: c.id, nome: c.nome, ehCartao: c.cartao !== null, arquivada: c.arquivada }))}
            categorias={categorias}
            hoje={hoje}
            tipoInicial={tipo === 'receita' ? 'receita' : 'despesa'}
          />
        )}
      </Secao>
    </>
  );
}

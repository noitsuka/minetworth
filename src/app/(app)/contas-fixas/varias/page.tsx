import { Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CabecalhoDaPagina, LinkDeVolta, Secao, Vazio } from '@/componentes/basicos';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { listarRecorrencias } from '@/servidor/casos-de-uso/recorrencias';
import { noEscopoDoUsuario } from '@/servidor/sessao';
import { GradeDeContasFixas } from '../../../boas-vindas/passos';
import { GRADE_DO_APP } from '../../../boas-vindas/sugestoes';
import { adicionarVarias } from '../acoes';
import estilos from '../contas-fixas.module.css';

export const metadata: Metadata = { title: 'Adicionar várias contas fixas' };

export default async function PaginaDeVariasContasFixas() {
  const { doDiaADia, series } = await noEscopoDoUsuario(async (escopo) => ({
    doDiaADia: (await listarContas(escopo)).filter((c) => ehContaDoDiaADia(c.tipo)),
    series: await listarRecorrencias(escopo),
  }));
  // A conta que mais paga e recebe contas fixas abre a escolha, e não a primeira do alfabeto ("Carteira
  // digital" antes de "Conta corrente"). Empate, a ordem alfabética.
  const usos = (id: string) => series.filter((s) => s.conta.id === id).length;
  const contas = doDiaADia.toSorted((a, b) => usos(b.id) - usos(a.id)).map(({ id, nome }) => ({ id, nome }));
  return (
    <>
      <LinkDeVolta href="/contas-fixas">Contas fixas</LinkDeVolta>
      <CabecalhoDaPagina
        titulo="Adicionar várias contas fixas"
        descricao="Valor e dia de cada uma. As outras, como escola ou academia, entram por Nova conta fixa."
      />
      <Secao className={estilos.larguraDoFormulario}>
        {contas.length === 0 ? (
          <Vazio icone={Wallet} titulo="Cadastre uma conta primeiro" link={{ href: '/contas/nova', rotulo: 'Nova conta' }}>
            Estas contas fixas saem de uma conta do dia a dia, como a corrente. Para uma paga no cartão, use <Link href="/contas-fixas/nova">Nova conta fixa</Link>.
          </Vazio>
        ) : (
          <GradeDeContasFixas contas={contas} itens={GRADE_DO_APP} acao={adicionarVarias} rotulo="Adicionar contas fixas" noApp />
        )}
      </Secao>
    </>
  );
}

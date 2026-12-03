import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { BarraDeProgresso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { SimboloDaMarca } from '@/componentes/marca';
import { Valor } from '@/componentes/valor';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { listarRecorrencias } from '@/servidor/casos-de-uso/recorrencias';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { concluir } from './acoes';
import estilos from './boas-vindas.module.css';
import { PassoDaConta, PassoDaRenda, PassoDasContasFixas, PassoDoCartao } from './passos';

export const metadata: Metadata = { title: 'Boas-vindas' };

const TITULOS = [
  { titulo: 'Onde seu dinheiro fica', texto: 'Comece pela conta que você mais usa. As outras podem entrar depois.' },
  { titulo: 'Quanto você recebe', texto: 'Com a renda prevista, o painel calcula quanto sobra até o fim do mês.' },
  { titulo: 'Contas de todo mês', texto: 'Aluguel, luz, internet: o que vence todo mês entra na projeção sozinho.' },
  { titulo: 'Cartão de crédito', texto: 'As compras do cartão chegam ao saldo pela fatura, no dia do vencimento.' },
  { titulo: 'Tudo pronto', texto: 'Confira o que foi cadastrado. Tudo pode ser editado depois.' },
];

export default async function PaginaDeBoasVindas({ searchParams }: { searchParams: Promise<{ passo?: string }> }) {
  const contexto = await obterContexto();
  if (contexto.concluiuBoasVindas) redirect('/painel');
  const { contas, series } = await noEscopoDoUsuario(async (escopo) => ({
    contas: await listarContas(escopo),
    series: await listarRecorrencias(escopo),
  }));
  const doDiaADia = contas.filter((c) => ehContaDoDiaADia(c.tipo));

  // Sem conta, o único passo possível é o primeiro.
  const pedido = Number((await searchParams).passo) || 1;
  const passo = doDiaADia.length === 0 ? 1 : Math.min(Math.max(pedido, 2), 5);
  const { titulo, texto } = TITULOS[passo - 1]!;
  const contasSimples = doDiaADia.map((c) => ({ id: c.id, nome: c.nome }));

  return (
    <main className={estilos.pagina}>
      <p className={estilos.marca}>
        <SimboloDaMarca />
        MiNetworth
      </p>
      <section className={estilos.cartao} aria-labelledby="titulo">
        <div className={estilos.progresso}>
          <span>{passo < 5 ? `Passo ${passo} de 4` : 'Resumo'}</span>
          <BarraDeProgresso proporcao={passo / 5} rotulo="Progresso das boas-vindas" />
        </div>
        <header>
          <h1 id="titulo">{passo === 1 ? `Olá, ${contexto.nome}. ${titulo}` : titulo}</h1>
          <p>{texto}</p>
        </header>
        {passo === 1 && <PassoDaConta />}
        {passo === 2 && <PassoDaRenda contas={contasSimples} />}
        {passo === 3 && <PassoDasContasFixas contas={contasSimples} />}
        {passo === 4 && <PassoDoCartao />}
        {passo === 5 && (
          <form action={concluir} className={estilos.formulario}>
            <ul className={estilos.resumo}>
              {contas.map((c) => (
                <li key={c.id}>
                  <span>{c.nome}</span>
                  {c.cartao ? <span>limite <Valor centavos={c.cartao.limite} /></span> : <Valor centavos={c.saldo} />}
                </li>
              ))}
              {series.map((s) => (
                <li key={s.id}>
                  <span>
                    {s.descricao}, todo dia {Number(s.inicio.slice(8))}
                  </span>
                  <Valor centavos={s.tipo === 'despesa' ? -s.valor : s.valor} sinal="sempre" colorir />
                </li>
              ))}
            </ul>
            <Botao type="submit">Ir para o painel</Botao>
          </form>
        )}
      </section>
    </main>
  );
}

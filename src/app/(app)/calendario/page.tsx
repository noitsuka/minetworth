import { CalendarDays, CircleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CabecalhoDaPagina, Etiqueta, NavegadorDeMes, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { LinkDeBotao } from '@/componentes/botao';
import { Valor } from '@/componentes/valor';
import { diaDaSemana, diasNoMes, ehMesValido, formatarData, formatarMes, mesDaData, montarData, primeiroDiaDoMes, separarData } from '@/dominio/datas';
import { type EventoDoCalendario, eventosDoMes } from '@/servidor/casos-de-uso/calendario';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import estilos from './calendario.module.css';
import { detalheDoEvento, estaAtrasado, totaisDoDia } from './eventos';

export const metadata: Metadata = { title: 'Calendário' };

const DIAS_DA_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function Evento({ evento, hoje, oculto, voltar }: { evento: EventoDoCalendario; hoje: string; oculto: boolean; voltar: string }) {
  const atrasado = estaAtrasado(evento, hoje);
  const detalhe = detalheDoEvento(evento, hoje);
  const href =
    evento.tipo === 'fatura' && evento.cartaoId
      ? `/cartoes/${evento.cartaoId}?fatura=${evento.fatura}`
      : evento.lancamentoId && `/lancamentos/${evento.lancamentoId}?voltar=${voltar}`;
  // Os espaços entre as partes não aparecem na grade, mas separam as palavras no leitor de tela.
  const conteudo = (
    <>
      <PontoDeCor cor={evento.cor ?? 'ardosia'} />
      <span className={estilos.descricao}>{evento.descricao}</span>{' '}
      {evento.valor !== 0 && (
        <Valor
          centavos={evento.interna ? Math.abs(evento.valor) : evento.valor}
          sinal={evento.interna ? 'nenhum' : 'sempre'}
          colorir={!evento.interna}
          oculto={oculto}
          className={estilos.valorDoEvento}
        />
      )}{' '}
      {(detalhe || atrasado) && (
        <span className={estilos.detalhe}>
          {detalhe}{' '}
          {atrasado && (
            <Etiqueta tom="alerta" icone={CircleAlert}>
              Em atraso
            </Etiqueta>
          )}
        </span>
      )}
    </>
  );
  const classes = [estilos.evento, evento.efetivado && estilos.efetivado].filter(Boolean).join(' ');
  return (
    <li>
      {href ? (
        <Link href={href as never} className={classes}>
          {conteudo}
        </Link>
      ) : (
        <div className={classes}>{conteudo}</div>
      )}
    </li>
  );
}

function Dia({ data, eventos, hoje, oculto, voltar }: { data: string; eventos: EventoDoCalendario[]; hoje: string; oculto: boolean; voltar: string }) {
  const ehHoje = data === hoje;
  const vazio = eventos.length === 0;
  const extenso = formatarData(data, 'semana');
  const { entradas, saidas } = totaisDoDia(eventos);
  // Dia sem nada só desenha a grade: o leitor de tela ouve os dias com eventos e o de hoje.
  const soDaGrade = vazio && !ehHoje;
  return (
    <li
      className={[estilos.dia, ehHoje && estilos.hoje, soDaGrade && estilos.semEventos].filter(Boolean).join(' ')}
      aria-current={ehHoje ? 'date' : undefined}
      aria-hidden={soDaGrade || undefined}
    >
      <h2 className={estilos.data}>
        <span className={estilos.numero} aria-hidden>
          {separarData(data).dia}
        </span>
        <span className={estilos.extenso}>{extenso.charAt(0).toUpperCase() + extenso.slice(1)}</span>{' '}
        {ehHoje && <Etiqueta tom="marca">Hoje</Etiqueta>}
      </h2>
      {vazio ? (
        ehHoje && <p className={estilos.nada}>Nada para hoje.</p>
      ) : (
        <ul className={estilos.eventos}>
          {eventos.map((e) => (
            <Evento key={e.lancamentoId ?? `${e.cartaoId}-${e.fatura}`} evento={e} hoje={hoje} oculto={oculto} voltar={voltar} />
          ))}
        </ul>
      )}
      {/* Total só quando soma mais de um valor: transferência entre contas e fatura quitada não contam. */}
      {eventos.filter((e) => e.valor !== 0 && !e.interna).length > 1 && (
        <p className={estilos.totais}>
          {entradas > 0 && (
            <span>
              Entram <Valor centavos={entradas} sinal="sempre" colorir oculto={oculto} />
            </span>
          )}
          {saidas < 0 && (
            <span>
              Saem <Valor centavos={saidas} oculto={oculto} />
            </span>
          )}
        </p>
      )}
    </li>
  );
}

export default async function PaginaDoCalendario({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const contexto = await obterContexto();
  const pedido = (await searchParams).mes;
  const mesAtual = mesDaData(contexto.hoje);
  const mes = pedido && ehMesValido(pedido) ? pedido : mesAtual;
  const eventos = await noEscopoDoUsuario((escopo) => eventosDoMes(escopo, mes));

  const { ano, mes: numeroDoMes } = separarData(primeiroDiaDoMes(mes));
  const dias = Array.from({ length: diasNoMes(ano, numeroDoMes) }, (_, i) => montarData(ano, numeroDoMes, i + 1));
  const porDia = Map.groupBy(eventos, (e) => e.data);
  const antes = diaDaSemana(dias[0]!);
  const depois = (7 - ((antes + dias.length) % 7)) % 7;
  const voltar = encodeURIComponent(mes === mesAtual ? '/calendario' : `/calendario?mes=${mes}`);
  const foraDoMes = (quantidade: number, lado: string) =>
    Array.from({ length: quantidade }, (_, i) => <li key={`${lado}-${i}`} className={estilos.foraDoMes} aria-hidden />);

  return (
    <>
      <CabecalhoDaPagina
        titulo={<NavegadorDeMes mes={mes} mesAtual={mesAtual} caminho="/calendario" titulo />}
        descricao="Receitas, despesas, transferências e faturas das contas do dia a dia. Compras no cartão aparecem no vencimento da fatura."
      />
      {eventos.length === 0 ? (
        <Secao>
          <Vazio
            icone={CalendarDays}
            titulo={`Nada registrado em ${formatarMes(mes, 'nomeDoMes')}`}
            acao={<LinkDeBotao href={`/lancamentos/novo?voltar=${voltar}` as never}>Registrar um lançamento</LinkDeBotao>}
          >
            Receitas, despesas e vencimentos de fatura aparecem aqui no dia em que acontecem.
          </Vazio>
        </Secao>
      ) : (
        <div className={estilos.calendario}>
          <div className={estilos.semana} aria-hidden>
            {DIAS_DA_SEMANA.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <ol className={estilos.dias}>
            {foraDoMes(antes, 'antes')}
            {dias.map((data) => (
              <Dia key={data} data={data} eventos={porDia.get(data) ?? []} hoje={contexto.hoje} oculto={contexto.ocultarValores} voltar={voltar} />
            ))}
            {foraDoMes(depois, 'depois')}
          </ol>
        </div>
      )}
    </>
  );
}

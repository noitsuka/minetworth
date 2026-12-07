import { Archive, ArchiveRestore, CircleCheck, Minus, Plus, Target, Trash2, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import { BarraDeProgresso, Etiqueta, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { textoDoValor, Valor } from '@/componentes/valor';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { formatarDataCurta, formatarMes, mesDaData } from '@/dominio/datas';
import { formatarPercentual } from '@/dominio/dinheiro';
import { percentualParaBaixo } from '@/dominio/planejamento';
import { type ContaComSaldo, listarContas } from '@/servidor/casos-de-uso/contas';
import { type MetaResumida, listarMetas } from '@/servidor/casos-de-uso/metas';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { ConfirmacaoComErro } from '../../contas/confirmacao-com-erro';
import { excluirMeta } from '../acoes';
import { AcoesDaMeta, DialogoDeMovimento, DialogoDeNovaMeta, SituacaoDaMeta } from '../formularios';
import estilos from '../planejamento.module.css';

export const metadata: Metadata = { title: 'Metas' };

const percentual = (proporcao: number) => formatarPercentual(percentualParaBaixo(proporcao));

interface Opcao {
  id: string;
  nome: string;
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export default async function PaginaDeMetas() {
  const { hoje, ocultarValores: oculto } = await obterContexto();
  const { metas, todasAsContas } = await noEscopoDoUsuario(async (escopo) => ({
    metas: await listarMetas(escopo),
    todasAsContas: await listarContas(escopo, { incluirArquivadas: true }),
  }));
  // Conta arquivada só aparece se alguma meta já estiver nela.
  const contas = todasAsContas.filter((c) => !c.cartao && (!c.arquivada || metas.some((m) => m.contaId === c.id)));
  const opcoes = contas.map(({ id, nome }) => ({ id, nome }));
  const ativas = metas.filter((m) => m.situacao === 'ativa');
  const encerradas = metas.filter((m) => m.situacao !== 'ativa');
  // Mesma regra do painel: uma meta com saldo negativo não desconta das outras.
  const reservado = ativas.reduce((total, m) => total + Math.max(m.acumulado, 0), 0);
  const nova = (
    <DialogoDeNovaMeta
      hoje={hoje}
      contas={opcoes}
      variante="primario"
      pequeno={false}
      rotulo={
        <>
          <Plus aria-hidden />
          Nova meta
        </>
      }
    />
  );

  if (metas.length === 0) {
    return (
      <Secao>
        <Vazio icone={Target} titulo="Nenhuma meta ainda" nivel={2} acao={nova}>
          Separe dinheiro para um objetivo, como uma viagem ou a reserva de emergência. O valor continua na conta e só deixa de contar no
          livre para gastar.
        </Vazio>
      </Secao>
    );
  }

  return (
    <>
      <div className={estilos.barra}>
        <div>
          <p className={estilos.destaqueDaBarra}>
            {ativas.length > 0 ? (
              <>
                <Valor centavos={reservado} oculto={oculto} /> reservados em {plural(ativas.length, 'meta ativa', 'metas ativas')}
              </>
            ) : (
              'Nenhuma meta ativa'
            )}
          </p>
          <p className={estilos.nota}>
            O dinheiro reservado continua nas contas. O que está nas contas do dia a dia deixa de contar no livre para gastar do painel.
          </p>
        </div>
        {nova}
      </div>

      {ativas.length > 0 && (
        <Secao titulo="Em andamento" rotuloId="metas-ativas" className={estilos.bloco}>
          <ul className={estilos.itens}>
            {ativas.map((m) => (
              <LinhaDaMeta key={m.id} meta={m} contas={contas} opcoes={opcoes} hoje={hoje} oculto={oculto} />
            ))}
          </ul>
        </Secao>
      )}

      {encerradas.length > 0 && (
        <Secao
          titulo="Concluídas e arquivadas"
          rotuloId="metas-encerradas"
          descricao="Não contam como reservado nem recebem aportes. Reative uma meta para voltar a usá-la."
          className={estilos.bloco}
        >
          <ul className={estilos.itens}>
            {encerradas.map((m) => (
              <LinhaDaMeta key={m.id} meta={m} contas={contas} opcoes={opcoes} hoje={hoje} oculto={oculto} />
            ))}
          </ul>
        </Secao>
      )}
    </>
  );
}

function LinhaDaMeta({
  meta: m,
  contas,
  opcoes,
  hoje,
  oculto,
}: {
  meta: MetaResumida;
  contas: ContaComSaldo[];
  opcoes: Opcao[];
  hoje: string;
  oculto: boolean;
}) {
  const ativa = m.situacao === 'ativa';
  const guardadaEm = contas.find((c) => c.id === m.contaId);
  const investida = guardadaEm !== undefined && !ehContaDoDiaADia(guardadaEm.tipo);
  const vencida = ativa && !m.avaliacao.concluida && m.dataAlvo !== null && m.dataAlvo < hoje;
  const opcao = { id: m.id, nome: m.nome };
  return (
    <li className={estilos.item}>
      <div className={estilos.cabecaDoItem}>
        <h3 className={estilos.nome}>
          <PontoDeCor cor={m.cor} />
          {m.nome}
        </h3>
        {m.situacao === 'concluida' && (
          <Etiqueta tom="marca" icone={CircleCheck}>
            Concluída
          </Etiqueta>
        )}
        {m.situacao === 'arquivada' && <Etiqueta icone={Archive}>Arquivada</Etiqueta>}
        {vencida && (
          <Etiqueta tom="atencao" icone={TriangleAlert}>
            Prazo vencido
          </Etiqueta>
        )}
      </div>
      <p className={estilos.quanto}>
        <strong>
          <Valor centavos={m.acumulado} oculto={oculto} />
        </strong>{' '}
        de <Valor centavos={m.valorAlvo} oculto={oculto} />
        <span className={estilos.percentual}>{percentual(m.avaliacao.progresso)}</span>
      </p>
      <div className={estilos.barraDoItem}>
        {/* Verde de dinheiro guardado; com o prazo vencido, âmbar. A cor escolhida fica no ponto ao lado do nome. */}
        <BarraDeProgresso
          tom="marca"
          proporcao={m.avaliacao.progresso}
          rotulo={`Progresso de ${m.nome}`}
          texto={oculto ? undefined : `${textoDoValor(m.acumulado)} de ${textoDoValor(m.valorAlvo)}`}
          cor={vencida ? 'var(--atencao)' : undefined}
        />
      </div>
      <div className={estilos.detalheDoItem}>
        {guardadaEm && (
          <p>
            Guardada em {guardadaEm.nome}
            {investida ? ', fora do livre para gastar.' : '.'}
          </p>
        )}
        {ativa && <Andamento meta={m} vencida={vencida} hoje={hoje} oculto={oculto} />}
      </div>
      <div className={estilos.acoesDoItem}>
        {ativa ? (
          <>
            <DialogoDeMovimento
              meta={opcao}
              tipo="aporte"
              hoje={hoje}
              investida={investida}
              rotulo={
                <>
                  <Plus aria-hidden />
                  Aportar<span className="so-leitor"> em {m.nome}</span>
                </>
              }
            />
            {m.acumulado > 0 && (
              <DialogoDeMovimento
                meta={opcao}
                tipo="retirada"
                hoje={hoje}
                investida={investida}
                variante="fantasma"
                rotulo={
                  <>
                    <Minus aria-hidden />
                    Retirar<span className="so-leitor"> de {m.nome}</span>
                  </>
                }
              />
            )}
            <AcoesDaMeta
              meta={{ id: m.id, nome: m.nome, valorAlvo: m.valorAlvo, dataAlvo: m.dataAlvo, cor: m.cor, contaId: m.contaId }}
              contas={opcoes}
              hoje={hoje}
            />
          </>
        ) : (
          <>
            <SituacaoDaMeta metaId={m.id}>
              <Botao type="submit" name="situacao" value="ativa" variante="secundario" pequeno>
                <ArchiveRestore aria-hidden />
                Reativar<span className="so-leitor"> {m.nome}</span>
              </Botao>
            </SituacaoDaMeta>
            <ConfirmacaoComErro
              acao={excluirMeta}
              campos={{ metaId: m.id }}
              rotulo={
                <>
                  <Trash2 aria-hidden />
                  Excluir<span className="so-leitor"> {m.nome}</span>
                </>
              }
              titulo={`Excluir a meta ${m.nome}?`}
              descricao="Os aportes e retiradas registrados saem junto. O dinheiro nas contas não muda."
              confirmar="Excluir meta"
            />
          </>
        )}
      </div>
    </li>
  );
}

function Andamento({ meta: m, vencida, hoje, oculto }: { meta: MetaResumida; vencida: boolean; hoje: string; oculto: boolean }) {
  const a = m.avaliacao;
  if (a.concluida) {
    return (
      <>
        <p>Você chegou ao valor da meta. Ao concluir, o valor guardado deixa de contar como reservado.</p>
        <SituacaoDaMeta metaId={m.id}>
          <Botao type="submit" name="situacao" value="concluida" variante="secundario" pequeno>
            <CircleCheck aria-hidden />
            Marcar como concluída
          </Botao>
        </SituacaoDaMeta>
      </>
    );
  }
  const depoisDoPrazo = a.previsaoDeConclusao !== null && m.dataAlvo !== null && !vencida && a.previsaoDeConclusao > mesDaData(m.dataAlvo);
  return (
    <>
      <p>
        Faltam <Valor centavos={a.faltam} oculto={oculto} />
        {m.dataAlvo && (vencida ? `. A data-alvo era ${formatarDataCurta(m.dataAlvo, hoje)}; edite a meta para escolher outra.` : ` até ${formatarDataCurta(m.dataAlvo, hoje)}.`)}
        {!m.dataAlvo && '.'}
      </p>
      {a.aporteMensalNecessario !== null && a.mesesRestantes !== null && (
        <p>
          Para chegar lá, guarde <Valor centavos={a.aporteMensalNecessario} oculto={oculto} /> por mês durante{' '}
          {plural(a.mesesRestantes, 'mês', 'meses')}, contando este.
        </p>
      )}
      <p>
        {a.previsaoDeConclusao ? (
          <>
            No ritmo dos últimos 3 meses (<Valor centavos={m.aporteMedioMensal} oculto={oculto} /> por mês), chega lá em{' '}
            {formatarMes(a.previsaoDeConclusao)}
            {depoisDoPrazo ? ', depois da data-alvo.' : '.'}
          </>
        ) : (
          'Ainda sem previsão de conclusão, porque o valor guardado não aumentou nos últimos 3 meses.'
        )}
      </p>
    </>
  );
}

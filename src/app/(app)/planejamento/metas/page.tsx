import { Archive, ArchiveRestore, CircleCheck, Minus, Plus, Target, Trash2, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import { BarraDeProgresso, Etiqueta, PontoDeCor, Secao, Vazio } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { MenuDeAcoes } from '@/componentes/dialogo';
import { Valor } from '@/componentes/valor';
import { ehContaDoDiaADia } from '@/dominio/contas';
import { formatarMes, mesDaData } from '@/dominio/datas';
import { formatarPercentual } from '@/dominio/dinheiro';
import { percentualParaBaixo } from '@/dominio/planejamento';
import { type ContaComSaldo, listarContas } from '@/servidor/casos-de-uso/contas';
import { type MetaResumida, listarMetas } from '@/servidor/casos-de-uso/metas';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { ConfirmacaoComErro } from '../../contas/confirmacao-com-erro';
import { excluirMeta } from '../acoes';
import { dataNoAno } from '../datas';
import { DialogoDeMeta, DialogoDeMovimento, SituacaoDaMeta } from '../formularios';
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
  const nova = (rotulo: string) => (
    <DialogoDeMeta
      hoje={hoje}
      contas={opcoes}
      variante="primario"
      pequeno={false}
      rotulo={
        <>
          <Plus aria-hidden />
          {rotulo}
        </>
      }
    />
  );

  if (metas.length === 0) {
    return (
      <Secao>
        <Vazio icone={Target} titulo="Nenhuma meta ainda" acao={nova('Criar meta')}>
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
        {nova('Nova meta')}
      </div>

      {ativas.length > 0 && (
        <section aria-labelledby="metas-ativas" className={estilos.bloco}>
          <h2 id="metas-ativas" className={estilos.tituloDoBloco}>
            Em andamento
          </h2>
          <ul className={estilos.cartoes}>
            {ativas.map((m) => (
              <CartaoDeMeta key={m.id} meta={m} contas={contas} opcoes={opcoes} hoje={hoje} oculto={oculto} />
            ))}
          </ul>
        </section>
      )}

      {encerradas.length > 0 && (
        <section aria-labelledby="metas-encerradas" className={estilos.bloco}>
          <h2 id="metas-encerradas" className={estilos.tituloDoBloco}>
            Concluídas e arquivadas
          </h2>
          <p className={estilos.nota}>Não contam como reservado nem recebem aportes. Reative uma meta para voltar a usá-la.</p>
          <ul className={estilos.cartoes}>
            {encerradas.map((m) => (
              <CartaoDeMeta key={m.id} meta={m} contas={contas} opcoes={opcoes} hoje={hoje} oculto={oculto} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function CartaoDeMeta({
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
    <li className={estilos.cartao}>
      <div className={estilos.topoDoCartao}>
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
      <p className={estilos.valores}>
        <span>
          <strong>
            <Valor centavos={m.acumulado} oculto={oculto} />
          </strong>{' '}
          de <Valor centavos={m.valorAlvo} oculto={oculto} />
        </span>
        <span>{percentual(m.avaliacao.progresso)}</span>
      </p>
      {/* A cor da barra é estado, como nos orçamentos; a cor escolhida fica no ponto ao lado do nome. */}
      <BarraDeProgresso proporcao={m.avaliacao.progresso} rotulo={`Progresso de ${m.nome}`} cor={vencida ? 'var(--atencao)' : 'var(--marca)'} />
      {guardadaEm && (
        <p className={estilos.detalhe}>
          Guardada em {guardadaEm.nome}
          {investida ? ', fora do livre para gastar.' : '.'}
        </p>
      )}
      {ativa && <Andamento meta={m} vencida={vencida} hoje={hoje} oculto={oculto} />}
      <div className={estilos.acoesDoCartao}>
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
            <DialogoDeMeta
              meta={{ id: m.id, nome: m.nome, valorAlvo: m.valorAlvo, dataAlvo: m.dataAlvo, cor: m.cor, contaId: m.contaId }}
              contas={opcoes}
              hoje={hoje}
              variante="fantasma"
              rotulo={
                <>
                  Editar<span className="so-leitor"> {m.nome}</span>
                </>
              }
            />
          </>
        ) : (
          <SituacaoDaMeta metaId={m.id}>
            <Botao type="submit" name="situacao" value="ativa" variante="secundario" pequeno>
              <ArchiveRestore aria-hidden />
              Reativar<span className="so-leitor"> {m.nome}</span>
            </Botao>
          </SituacaoDaMeta>
        )}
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
        {ativa && (
          <MenuDeAcoes rotulo={`Mais ações de ${m.nome}`}>
            <SituacaoDaMeta metaId={m.id}>
              <button type="submit" name="situacao" value="concluida">
                <CircleCheck aria-hidden />
                Marcar como concluída
              </button>
              <button type="submit" name="situacao" value="arquivada">
                <Archive aria-hidden />
                Arquivar
              </button>
            </SituacaoDaMeta>
          </MenuDeAcoes>
        )}
      </div>
    </li>
  );
}

function Andamento({ meta: m, vencida, hoje, oculto }: { meta: MetaResumida; vencida: boolean; hoje: string; oculto: boolean }) {
  const a = m.avaliacao;
  if (a.concluida) {
    return (
      <div className={estilos.linhas}>
        <p className={estilos.detalhe}>Você chegou ao valor da meta. Ao concluir, o valor guardado deixa de contar como reservado.</p>
        <SituacaoDaMeta metaId={m.id}>
          <Botao type="submit" name="situacao" value="concluida" variante="secundario" pequeno>
            <CircleCheck aria-hidden />
            Marcar como concluída
          </Botao>
        </SituacaoDaMeta>
      </div>
    );
  }
  const depoisDoPrazo = a.previsaoDeConclusao !== null && m.dataAlvo !== null && !vencida && a.previsaoDeConclusao > mesDaData(m.dataAlvo);
  return (
    <div className={estilos.linhas}>
      <p className={estilos.detalhe}>
        Faltam <Valor centavos={a.faltam} oculto={oculto} />
        {m.dataAlvo && (vencida ? `. A data-alvo era ${dataNoAno(m.dataAlvo, hoje)}; edite a meta para escolher outra.` : ` até ${dataNoAno(m.dataAlvo, hoje)}.`)}
        {!m.dataAlvo && '.'}
      </p>
      {a.aporteMensalNecessario !== null && a.mesesRestantes !== null && (
        <p className={estilos.detalhe}>
          Para chegar lá, guarde <Valor centavos={a.aporteMensalNecessario} oculto={oculto} /> por mês durante{' '}
          {plural(a.mesesRestantes, 'mês', 'meses')}, contando este.
        </p>
      )}
      <p className={estilos.detalhe}>
        {a.previsaoDeConclusao ? (
          <>
            No ritmo dos últimos 3 meses (<Valor centavos={m.aporteMedioMensal} oculto={oculto} /> por mês), chega lá em{' '}
            {formatarMes(a.previsaoDeConclusao)}
            {depoisDoPrazo ? ', depois da data-alvo.' : '.'}
          </>
        ) : (
          'Ainda sem previsão de conclusão: o valor guardado não aumentou nos últimos 3 meses.'
        )}
      </p>
    </div>
  );
}

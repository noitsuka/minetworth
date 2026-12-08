import { BadgeCheck, Calculator, Check, ChevronDown, CircleAlert, CircleCheck, HandCoins, Plus, Trash2 } from 'lucide-react';
import type { Metadata } from 'next';
import { BarraDeProgresso, Etiqueta, Secao, Vazio } from '@/componentes/basicos';
import { textoDoValor, Valor } from '@/componentes/valor';
import { formatarDataCurta } from '@/dominio/datas';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { type DividaResumida, listarDividas } from '@/servidor/casos-de-uso/dividas';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { ConfirmacaoComErro } from '../../contas/confirmacao-com-erro';
import { AcaoComErro } from '../../lancamentos/acao-com-erro';
import { alternarEfetivado } from '../../lancamentos/acoes-rapidas';
import { plural } from '../../texto';
import { excluirDivida } from '../acoes';
import { AcoesDaDivida, DialogoDeNovaDivida, DialogoDePagamento, DialogoDeSaldo } from '../formularios';
import estilos from '../planejamento.module.css';

export const metadata: Metadata = { title: 'Dívidas' };

/** Valor informado e estimativa nunca se confundem: etiqueta e texto dizem de onde veio o saldo. */
const ORIGEM = {
  quitada: { tom: 'marca', icone: CircleCheck, rotulo: 'Quitada' },
  informado: { tom: 'marca', icone: BadgeCheck, rotulo: 'Informado pelo credor' },
  parcelas: { tom: 'previsto', icone: Calculator, rotulo: 'Estimativa' },
  'valor-original': { tom: 'previsto', icone: Calculator, rotulo: 'Estimativa' },
} as const;

interface Conta {
  id: string;
  nome: string;
}

export default async function PaginaDeDividas() {
  const { hoje, ocultarValores: oculto } = await obterContexto();
  const { dividas, contas } = await noEscopoDoUsuario(async (escopo) => ({
    dividas: await listarDividas(escopo),
    // Dívida se paga com conta: no cartão, o pagamento viraria outra dívida.
    contas: (await listarContas(escopo)).filter((c) => !c.cartao).map(({ id, nome }) => ({ id, nome })),
  }));
  const abertas = dividas.filter((d) => !d.quitadaEm);
  const quitadas = dividas.filter((d) => d.quitadaEm);
  const devido = abertas.reduce((total, d) => total + d.resumo.saldoDevedor, 0);
  const estimadas = abertas.filter((d) => d.resumo.origemDoSaldo !== 'informado').length;
  const unica = abertas.length === 1 ? abertas[0]! : null;
  const nova = (
    <DialogoDeNovaDivida
      contas={contas}
      hoje={hoje}
      variante="primario"
      pequeno={false}
      rotulo={
        <>
          <Plus aria-hidden />
          Nova dívida
        </>
      }
    />
  );

  if (dividas.length === 0) {
    return (
      <Secao>
        <Vazio icone={HandCoins} titulo="Nenhuma dívida cadastrada" nivel={2} acao={nova}>
          Empréstimos, financiamentos, carnês ou dinheiro que você deve a alguém. Com parcelas, a dívida entra nas contas a pagar e na
          projeção do saldo.
        </Vazio>
      </Secao>
    );
  }

  return (
    <>
      <div className={estilos.barra}>
        <div>
          {/* Com uma dívida só, o saldo já está na linha dela: o resumo diz quando ela acaba. */}
          <p className={estilos.destaqueDaBarra}>
            {unica ? (
              <>
                1 dívida em aberto
                {unica.resumo.previsaoDeQuitacao && `, quitação prevista em ${formatarDataCurta(unica.resumo.previsaoDeQuitacao, hoje)}`}
              </>
            ) : abertas.length > 0 ? (
              <>
                <Valor centavos={devido} oculto={oculto} /> em aberto em {plural(abertas.length, 'dívida', 'dívidas')}
              </>
            ) : (
              'Nenhuma dívida em aberto'
            )}
          </p>
          {estimadas > 0 && (
            <p className={estilos.nota}>
              {estimadas === abertas.length ? `${unica ? 'O saldo' : 'O total'} é uma estimativa.` : `O total inclui ${plural(estimadas, 'estimativa', 'estimativas')}.`}{' '}
              Peça o saldo ao credor e use Informar saldo para ter o valor exato.
            </p>
          )}
        </div>
        {nova}
      </div>

      {abertas.length > 0 && (
        <Secao titulo="Em aberto" rotuloId="dividas-abertas" className={estilos.bloco}>
          <ul className={estilos.itens}>
            {abertas.map((d) => (
              <LinhaDaDivida key={d.id} divida={d} contas={contas} hoje={hoje} oculto={oculto} />
            ))}
          </ul>
        </Secao>
      )}

      {quitadas.length > 0 && (
        <Secao titulo="Quitadas" rotuloId="dividas-quitadas" className={estilos.bloco}>
          <ul className={estilos.itens}>
            {quitadas.map((d) => (
              <LinhaDaDivida key={d.id} divida={d} contas={contas} hoje={hoje} oculto={oculto} />
            ))}
          </ul>
        </Secao>
      )}
    </>
  );
}

function LinhaDaDivida({ divida: d, contas, hoje, oculto }: { divida: DividaResumida; contas: Conta[]; hoje: string; oculto: boolean }) {
  const r = d.resumo;
  const quitada = r.origemDoSaldo === 'quitada';
  const origem = ORIGEM[r.origemDoSaldo];
  const proxima = d.proximaParcela;
  const opcao = { id: d.id, nome: d.credor };
  // O que já foi pago sobre o pago mais o que falta: com o saldo informado pelo credor, o total inclui juros.
  const total = r.pago + r.saldoDevedor;
  return (
    <li className={estilos.item}>
      <div className={estilos.cabecaDoItem}>
        <div>
          <h3 className={estilos.nome}>{d.credor}</h3>
          {d.descricao && <p className={estilos.detalhe}>{d.descricao}</p>}
        </div>
        <Etiqueta tom={origem.tom} icone={origem.icone}>
          {origem.rotulo}
        </Etiqueta>
      </div>

      <p className={`${estilos.quanto} ${estilos.saldo}`}>
        <span>{quitada ? 'Total pago' : 'Saldo devedor'}</span>
        <strong>
          <Valor centavos={quitada ? r.pago : r.saldoDevedor} oculto={oculto} />
        </strong>
      </p>

      {!quitada && total > 0 && (
        <div className={estilos.barraDoItem}>
          <BarraDeProgresso
            proporcao={r.pago / total}
            rotulo={`Pago da dívida com ${d.credor}`}
            texto={oculto ? undefined : `${textoDoValor(r.pago)} pagos de ${textoDoValor(total)}`}
          />
        </div>
      )}

      <div className={estilos.detalheDoItem}>
        {!quitada && total > 0 && (
          <p>
            <Valor centavos={r.pago} oculto={oculto} /> pagos de <Valor centavos={total} oculto={oculto} />
            {d.pagoAntesDoCadastro > 0 &&
              (d.pagoAntesDoCadastro >= r.pago ? (
                ', todos antes do cadastro'
              ) : (
                <>
                  , <Valor centavos={d.pagoAntesDoCadastro} oculto={oculto} /> deles antes do cadastro
                </>
              ))}
            .
          </p>
        )}
        <p>
          <OrigemDoSaldo divida={d} hoje={hoje} oculto={oculto} />
        </p>
        {proxima && (
          <div className={estilos.proxima}>
            <p>
              Próxima parcela: <strong>
                <Valor centavos={proxima.valor} oculto={oculto} />
              </strong>{' '}
              em {formatarDataCurta(proxima.data, hoje)}
            </p>
            {proxima.data < hoje && (
              <Etiqueta tom="alerta" icone={CircleAlert}>
                Em atraso
              </Etiqueta>
            )}
            <AcaoComErro acao={alternarEfetivado} campos={{ id: proxima.id, efetivado: 'sim' }} botao={{ variante: 'secundario', pequeno: true }}>
              <Check aria-hidden />
              {/* Com a data: depois de pagar, o mesmo botão passa a pagar a parcela seguinte, e o nome anunciado muda junto. */}
              Paguei<span className="so-leitor"> a parcela de {formatarDataCurta(proxima.data, hoje)} para {d.credor}</span>
            </AcaoComErro>
          </div>
        )}
        <details className={estilos.detalhes}>
          <summary>
            Detalhes<span className="so-leitor"> da dívida com {d.credor}</span>
            <ChevronDown aria-hidden />
          </summary>
          <dl className={estilos.fatos}>
            {quitada && (
              <div>
                <dt>Pago</dt>
                <dd>
                  <Valor centavos={r.pago} oculto={oculto} />
                </dd>
              </div>
            )}
            {r.parcelasPagas + r.parcelasRestantes > 0 && (
              <div>
                <dt>Parcelas</dt>
                {/* "0 pagas" ao lado do total pago pareceria que nada foi pago. */}
                <dd>
                  {r.parcelasPagas > 0 && `${plural(r.parcelasPagas, 'paga', 'pagas')}, `}
                  {r.parcelasRestantes} a pagar
                  {r.parcelasPagas > 0 && d.pagoAntesDoCadastro > 0 && <small>fora as pagas antes do cadastro</small>}
                </dd>
              </div>
            )}
            {r.previsaoDeQuitacao && (
              <div>
                <dt>Quitação prevista</dt>
                <dd>
                  {formatarDataCurta(r.previsaoDeQuitacao, hoje)}
                  <small>na última parcela</small>
                </dd>
              </div>
            )}
            <div>
              <dt>Valor original</dt>
              <dd>
                <Valor centavos={d.valorOriginal} oculto={oculto} />
              </dd>
            </div>
            {d.encargos && (
              <div>
                <dt>Encargos informados</dt>
                <dd>
                  {d.encargos}
                  <small>só para consulta</small>
                </dd>
              </div>
            )}
          </dl>
        </details>
      </div>

      <div className={estilos.acoesDoItem}>
        {!quitada && (
          <>
            <DialogoDeSaldo
              divida={opcao}
              hoje={hoje}
              rotulo={
                <>
                  Informar saldo<span className="so-leitor"> da dívida com {d.credor}</span>
                </>
              }
            />
            {r.parcelasRestantes === 0 && (
              <DialogoDePagamento
                divida={opcao}
                contas={contas}
                hoje={hoje}
                rotulo={
                  <>
                    Registrar pagamento<span className="so-leitor"> para {d.credor}</span>
                  </>
                }
              />
            )}
            <AcoesDaDivida divida={opcao} contas={contas} hoje={hoje} />
          </>
        )}
        {quitada && (
          <ConfirmacaoComErro
            acao={excluirDivida}
            campos={{ dividaId: d.id }}
            rotulo={
              <>
                <Trash2 aria-hidden />
                Excluir<span className="so-leitor"> a dívida com {d.credor}</span>
              </>
            }
            titulo={`Excluir a dívida com ${d.credor}?`}
            descricao="Os pagamentos feitos continuam no extrato, sem a ligação com a dívida."
            confirmar="Excluir dívida"
          />
        )}
      </div>
    </li>
  );
}

function OrigemDoSaldo({ divida: d, hoje, oculto }: { divida: DividaResumida; hoje: string; oculto: boolean }) {
  const r = d.resumo;
  switch (r.origemDoSaldo) {
    case 'quitada':
      return <>Quitada em {d.quitadaEm && formatarDataCurta(d.quitadaEm, hoje)}.</>;
    case 'informado': {
      const quando = d.saldoInformadoEm && formatarDataCurta(d.saldoInformadoEm, hoje);
      const pagosDepois = (d.saldoInformado ?? 0) - r.saldoDevedor;
      if (r.saldoDevedor === 0) return <>O credor informou um saldo em {quando}, já coberto pelos pagamentos feitos depois.</>;
      return (
        <>
          Informado pelo credor em {quando}
          {pagosDepois > 0 ? (
            <>
              , menos <Valor centavos={pagosDepois} oculto={oculto} /> pagos depois.
            </>
          ) : (
            '.'
          )}
        </>
      );
    }
    case 'parcelas':
      return (
        <>
          Estimativa: soma {r.parcelasRestantes === 1 ? 'da parcela' : `das ${r.parcelasRestantes} parcelas`} a pagar. Para quitar antes, o
          valor pode ser outro.
        </>
      );
    case 'valor-original':
      return <>Estimativa: valor original menos o que já foi pago, sem juros nem encargos.</>;
  }
}

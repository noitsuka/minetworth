import { BadgeCheck, Calculator, Check, CircleAlert, CircleCheck, HandCoins, Plus, Trash2 } from 'lucide-react';
import type { Metadata } from 'next';
import { Etiqueta, Secao, Vazio } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { Valor } from '@/componentes/valor';
import { formatarDataCurta } from '@/dominio/datas';
import { listarContas } from '@/servidor/casos-de-uso/contas';
import { type DividaResumida, listarDividas } from '@/servidor/casos-de-uso/dividas';
import { noEscopoDoUsuario, obterContexto } from '@/servidor/sessao';
import { ConfirmacaoComErro } from '../../contas/confirmacao-com-erro';
import { AcaoComErro } from '../../lancamentos/acao-com-erro';
import { alternarEfetivado } from '../../lancamentos/acoes-rapidas';
import { excluirDivida } from '../acoes';
import { DialogoDeNovaDivida, DialogoDePagamento, DialogoDeQuitacao, DialogoDeSaldo } from '../formularios';
import estilos from '../planejamento.module.css';

export const metadata: Metadata = { title: 'Dívidas' };

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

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
        <Vazio icone={HandCoins} titulo="Nenhuma dívida cadastrada" acao={nova}>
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
          <p className={estilos.destaqueDaBarra}>
            {abertas.length > 0 ? (
              <>
                <Valor centavos={devido} oculto={oculto} /> em aberto em {plural(abertas.length, 'dívida', 'dívidas')}
              </>
            ) : (
              'Nenhuma dívida em aberto'
            )}
          </p>
          {estimadas > 0 && (
            <p className={estilos.nota}>
              {estimadas === abertas.length ? 'O total é uma estimativa.' : `O total inclui ${plural(estimadas, 'estimativa', 'estimativas')}.`} Peça o
              saldo ao credor e use Informar saldo para ter o valor exato.
            </p>
          )}
        </div>
        {nova}
      </div>

      {abertas.length > 0 && (
        <section aria-labelledby="dividas-abertas" className={estilos.bloco}>
          <h2 id="dividas-abertas" className={estilos.tituloDoBloco}>
            Em aberto
          </h2>
          <ul className={estilos.cartoes}>
            {abertas.map((d) => (
              <CartaoDeDivida key={d.id} divida={d} contas={contas} hoje={hoje} oculto={oculto} />
            ))}
          </ul>
        </section>
      )}

      {quitadas.length > 0 && (
        <section aria-labelledby="dividas-quitadas" className={estilos.bloco}>
          <h2 id="dividas-quitadas" className={estilos.tituloDoBloco}>
            Quitadas
          </h2>
          <ul className={estilos.cartoes}>
            {quitadas.map((d) => (
              <CartaoDeDivida key={d.id} divida={d} contas={contas} hoje={hoje} oculto={oculto} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function CartaoDeDivida({ divida: d, contas, hoje, oculto }: { divida: DividaResumida; contas: Conta[]; hoje: string; oculto: boolean }) {
  const r = d.resumo;
  const quitada = r.origemDoSaldo === 'quitada';
  const origem = ORIGEM[r.origemDoSaldo];
  const proxima = d.proximaParcela;
  const opcao = { id: d.id, nome: d.credor };
  return (
    <li className={estilos.cartao}>
      <div className={estilos.topoDoCartao}>
        <div>
          <h3 className={estilos.nome}>{d.credor}</h3>
          {d.descricao && <p className={estilos.detalhe}>{d.descricao}</p>}
        </div>
        <Etiqueta tom={origem.tom} icone={origem.icone}>
          {origem.rotulo}
        </Etiqueta>
      </div>

      <div>
        <p className={estilos.legenda}>{quitada ? 'Total pago' : 'Saldo devedor'}</p>
        <p className={estilos.numeroDoCartao}>
          <Valor centavos={quitada ? r.pago : r.saldoDevedor} oculto={oculto} />
        </p>
        <p className={estilos.detalhe}>
          <OrigemDoSaldo divida={d} hoje={hoje} oculto={oculto} />
        </p>
      </div>

      <dl className={estilos.fatos}>
        {!quitada && (
          <div>
            <dt>Pago</dt>
            <dd>
              <Valor centavos={r.pago} oculto={oculto} />
            </dd>
            {d.pagoAntesDoCadastro > 0 && (
              <dd className={estilos.detalhe}>
                inclui <Valor centavos={d.pagoAntesDoCadastro} oculto={oculto} /> de antes do cadastro
              </dd>
            )}
          </div>
        )}
        {r.parcelasPagas + r.parcelasRestantes > 0 && (
          <div>
            <dt>Parcelas</dt>
            {/* "0 pagas" ao lado do total pago pareceria que nada foi pago. */}
            <dd>
              {r.parcelasPagas > 0 && `${plural(r.parcelasPagas, 'paga', 'pagas')}, `}
              {r.parcelasRestantes} a pagar
            </dd>
            {r.parcelasPagas > 0 && d.pagoAntesDoCadastro > 0 && <dd className={estilos.detalhe}>fora as pagas antes do cadastro</dd>}
          </div>
        )}
        {proxima && (
          <div>
            <dt>Próxima parcela</dt>
            <dd>
              <Valor centavos={proxima.valor} oculto={oculto} /> em {formatarDataCurta(proxima.data, hoje)}
            </dd>
            {proxima.data < hoje && (
              <dd>
                <Etiqueta tom="alerta" icone={CircleAlert}>
                  Atrasada
                </Etiqueta>
              </dd>
            )}
            <dd>
              <AcaoComErro acao={alternarEfetivado} campos={{ id: proxima.id, efetivado: 'sim' }}>
                <Botao type="submit" variante="secundario" pequeno>
                  <Check aria-hidden />
                  Paguei<span className="so-leitor"> a parcela de {d.credor}</span>
                </Botao>
              </AcaoComErro>
            </dd>
          </div>
        )}
        {r.previsaoDeQuitacao && (
          <div>
            <dt>Quitação prevista</dt>
            <dd>{formatarDataCurta(r.previsaoDeQuitacao, hoje)}</dd>
            <dd className={estilos.detalhe}>na última parcela</dd>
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
            <dd>{d.encargos}</dd>
            <dd className={estilos.detalhe}>só para consulta</dd>
          </div>
        )}
      </dl>

      <div className={estilos.acoesDoCartao}>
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
            <DialogoDeQuitacao
              divida={opcao}
              contas={contas}
              hoje={hoje}
              variante="fantasma"
              rotulo={
                <>
                  <CircleCheck aria-hidden />
                  Quitar<span className="so-leitor"> a dívida com {d.credor}</span>
                </>
              }
            />
          </>
        )}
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
          descricao="As parcelas ainda não pagas são apagadas. Os pagamentos já feitos continuam no extrato, sem a ligação com a dívida."
          confirmar="Excluir dívida"
        />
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

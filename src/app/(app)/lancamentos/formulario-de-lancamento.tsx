'use client';

import { ChevronDown } from 'lucide-react';
import { useActionState, useState } from 'react';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CaixaDeMarcacao, CampoAreaDeTexto, CampoSelecao, CampoTexto, CampoValor, GrupoDeOpcoes } from '@/componentes/campos';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { textoDoValor } from '@/componentes/valor';
import { type CicloDoCartao, datasDaFatura, faturaDaCompra } from '@/dominio/cartao';
import { FORMAS_DE_PAGAMENTO, ROTULOS_DAS_FORMAS } from '@/dominio/contas';
import { adicionarDias, adicionarMeses, formatarDataCurta, formatarMes, mesDaData } from '@/dominio/datas';
import { distribuirParcelas } from '@/dominio/dinheiro';
import { FREQUENCIAS, LISTA_DE_FREQUENCIAS } from '@/dominio/recorrencia';
import type { EstadoDoFormulario } from '../resultado';
import { registrar, salvar } from './acoes';
import estilos from './lancamentos.module.css';

export interface ContaDoFormulario {
  id: string;
  nome: string;
  ciclo: CicloDoCartao | null;
}

export interface CategoriaDoFormulario {
  id: string;
  nome: string;
  tipo: 'receita' | 'despesa';
}

export interface LancamentoEmEdicao {
  id: string;
  tipo: 'receita' | 'despesa' | 'transferencia' | 'ajuste';
  valor: number;
  descricao: string;
  data: string;
  contaId: string;
  categoriaId: string | null;
  efetivado: boolean;
  formaDePagamento: string | null;
  fatura: string | null;
  observacoes: string | null;
  etiquetas: string[];
  parcela: number | null;
  totalDeParcelas: number | null;
  ehEstorno: boolean;
  /** As contas dos dois lados; com fatura, é o pagamento dela, e o cartão não muda. */
  transferencia: { origemId: string; destinoId: string; fatura: string | null } | null;
}

type Tipo = 'despesa' | 'receita' | 'transferencia';

const nomeDoMes = (fatura: string) => formatarMes(mesDaData(fatura), 'nomeDoMes');

const opcao = (c: ContaDoFormulario) => (
  <option key={c.id} value={c.id}>
    {c.nome}
  </option>
);

export function FormularioDeLancamento({
  contas,
  categorias,
  hoje,
  edicao,
  sugestao,
  voltar,
}: {
  contas: ContaDoFormulario[];
  categorias: CategoriaDoFormulario[];
  hoje: string;
  edicao?: LancamentoEmEdicao;
  /** Valores vindos da URL, como os do simulador. */
  sugestao?: { tipo?: Tipo; valor?: number; descricao?: string; data?: string; contaId?: string; parcelas?: number };
  voltar?: string;
}) {
  const [estado, acao, pendente] = useActionState<EstadoDoFormulario, FormData>(edicao ? salvar : registrar, null);
  const recusado = estado && !estado.ok ? estado : null;
  const anterior = recusado?.valores;
  const erro = (campo: string) => recusado?.campos?.[campo];
  // O React limpa o formulário depois de cada envio, e um select volta ao valor com que foi montado.
  // A chave com o valor enviado faz o select remontar já com ele quando o servidor devolve um erro.
  const chave = (campo: string) => `${campo}:${anterior?.[campo] ?? ''}`;
  const formulario = useFocoNoErro(estado, Boolean(recusado));

  const tipoInicial: Tipo = edicao ? (edicao.tipo === 'ajuste' ? 'despesa' : edicao.tipo) : (sugestao?.tipo ?? 'despesa');
  const [tipo, setTipo] = useState<Tipo>(tipoInicial);
  const [contaId, setContaId] = useState(edicao?.contaId ?? sugestao?.contaId ?? '');
  const [data, setData] = useState(edicao?.data ?? sugestao?.data ?? hoje);
  const [parcelas, setParcelas] = useState(sugestao?.parcelas ?? 1);
  const [repetir, setRepetir] = useState('');
  const [valorDigitado, setValorDigitado] = useState<number | null>(edicao ? Math.abs(edicao.valor) : (sugestao?.valor ?? null));

  // Receita e transferência não saem de cartão: sem cartões na lista, a escolha cai na primeira conta.
  const contasDoTipo = tipo === 'despesa' ? contas : contas.filter((c) => !c.ciclo);
  const conta = contasDoTipo.find((c) => c.id === contaId) ?? contasDoTipo.find((c) => !c.ciclo) ?? contasDoTipo[0];
  const cartoes = contasDoTipo.filter((c) => c.ciclo);
  const ehCartao = Boolean(conta?.ciclo);
  // A compra parcelada antiga, informada ao cadastrar o cartão, é ajuste, mas se edita como compra: valor da parcela, sem sinal.
  const ehParceladaAntiga = edicao?.tipo === 'ajuste' && edicao.totalDeParcelas !== null;
  const ehAjuste = edicao?.tipo === 'ajuste' && !ehParceladaAntiga;
  const ehTransferencia = tipo === 'transferencia';
  // No pagamento de fatura, a data decide se já foi feito, e o cartão fica: só a origem muda.
  const pagamentoEmEdicao = edicao?.transferencia?.fatura ? edicao.transferencia : null;
  const categoriasDoTipo = categorias.filter((c) => c.tipo === (tipo === 'receita' ? 'receita' : 'despesa'));
  const faturaCalculada = conta?.ciclo ? faturaDaCompra(conta.ciclo, data) : null;
  const opcoesDeFatura = faturaCalculada ? [-1, 0, 1, 2].map((d) => adicionarMeses(faturaCalculada, d)) : [];
  // A fatura escolhida antes (a gravada ou a do envio recusado) só vale para a mesma data e o mesmo cartão.
  const daMesmaCompra = (v: { data?: string; contaId?: string } | undefined) => Boolean(v && v.data === data && v.contaId === conta?.id);
  const faturaPadrao = (daMesmaCompra(anterior) && anterior?.fatura) || (daMesmaCompra(edicao) && edicao?.fatura) || faturaCalculada;
  const origemPadrao = contas.find((c) => !c.ciclo)?.id;
  const efetivadoPadrao = (padrao: boolean) => (anterior && anterior.data === data ? anterior.efetivado === 'on' : padrao);
  const valorDasParcelas = valorDigitado && parcelas > 1 ? distribuirParcelas(valorDigitado, parcelas) : null;
  const vencimento = (fatura: string) => formatarDataCurta(datasDaFatura(conta!.ciclo!, fatura).vencimento, hoje);

  const rotuloDoBotao = edicao
    ? 'Salvar alterações'
    : ehTransferencia
      ? 'Registrar transferência'
      : repetir
        ? 'Criar conta fixa'
        : tipo === 'despesa'
          ? 'Registrar despesa'
          : 'Registrar receita';

  return (
    <form ref={formulario} action={acao} className={estilos.formulario} noValidate onInput={(e) => {
      const alvo = e.target as HTMLInputElement;
      if (alvo.name === 'valor') setValorDigitado(Number(alvo.value.replace(/\D/g, '')) || null);
    }}>
      {recusado && (
        <Aviso tom="alerta" papel="alert">
          {recusado.erro ?? recusado.campos?.formulario ?? 'Corrija os campos indicados abaixo.'}
        </Aviso>
      )}
      {edicao && <input type="hidden" name="id" value={edicao.id} />}
      {edicao && (ehTransferencia || ehAjuste || ehParceladaAntiga || edicao.ehEstorno) && <input type="hidden" name="contaId" value={edicao.contaId} />}
      {ehAjuste && <input type="hidden" name="ajuste" value="on" />}
      {voltar && <input type="hidden" name="voltar" value={voltar} />}
      <input type="hidden" name="tipo" value={tipo} />

      {!edicao && (
        <GrupoDeOpcoes<Tipo>
          key={chave('tipo')}
          legenda="Tipo de lançamento"
          name="tipo-escolhido"
          valor={tipo}
          aoMudar={setTipo}
          opcoes={[
            { valor: 'despesa', rotulo: 'Despesa' },
            { valor: 'receita', rotulo: 'Receita' },
            { valor: 'transferencia', rotulo: 'Transferência' },
          ]}
        />
      )}

      <CampoValor
        rotulo={ehAjuste ? 'Valor do ajuste' : ehParceladaAntiga ? 'Valor da parcela' : parcelas > 1 ? 'Valor total' : 'Valor'}
        name="valor"
        valorInicial={edicao ? (ehAjuste ? edicao.valor : Math.abs(edicao.valor)) : (sugestao?.valor ?? null)}
        permitirNegativo={ehAjuste}
        ajuda={ehAjuste && edicao?.fatura ? 'Com o sinal de menos, é valor a pagar na fatura; sem ele, é crédito.' : undefined}
        erro={erro('valor')}
        autoFocus={!edicao}
      />

      <CampoTexto
        rotulo="Descrição"
        name="descricao"
        maxLength={120}
        defaultValue={anterior?.descricao ?? edicao?.descricao ?? sugestao?.descricao ?? (ehTransferencia ? 'Transferência' : '')}
        placeholder={tipo === 'receita' ? 'Ex.: Salário' : 'Ex.: Mercado'}
        erro={erro('descricao')}
        key={`descricao-${tipo}`}
      />

      <div className={estilos.duplo}>
        <div className={estilos.campoComAtalhos}>
          <CampoTexto rotulo="Data" name="data" type="date" value={data} onChange={(e) => setData(e.target.value)} erro={erro('data')} />
          <div className={estilos.atalhos}>
            <button type="button" onClick={() => setData(hoje)} aria-pressed={data === hoje}>
              Hoje
            </button>
            <button type="button" onClick={() => setData(adicionarDias(hoje, -1))} aria-pressed={data === adicionarDias(hoje, -1)}>
              Ontem
            </button>
          </div>
        </div>

        {/* O estorno fica na conta da compra. */}
        {ehAjuste || ehParceladaAntiga || edicao?.ehEstorno ? null : ehTransferencia ? (
          <CampoSelecao
            key={chave('origemId')}
            rotulo="De"
            name="origemId"
            defaultValue={anterior?.origemId ?? edicao?.transferencia?.origemId ?? origemPadrao}
            erro={erro('origemId')}
          >
            {contas.filter((c) => !c.ciclo).map(opcao)}
          </CampoSelecao>
        ) : (
          <CampoSelecao
            key={`${chave('contaId')}:${tipo}`}
            rotulo={tipo === 'receita' ? 'Em qual conta' : 'Pago com'}
            name="contaId"
            defaultValue={conta?.id}
            onChange={(e) => setContaId(e.target.value)}
            erro={erro('contaId')}
          >
            <optgroup label="Contas">{contasDoTipo.filter((c) => !c.ciclo).map(opcao)}</optgroup>
            {cartoes.length > 0 && <optgroup label="Cartões de crédito">{cartoes.map(opcao)}</optgroup>}
          </CampoSelecao>
        )}
      </div>

      {pagamentoEmEdicao ? (
        <>
          <input type="hidden" name="destinoId" value={pagamentoEmEdicao.destinoId} />
          <p className={estilos.nota}>O cartão e a fatura deste pagamento não mudam. Para pagar outro cartão, exclua e registre de novo.</p>
        </>
      ) : ehTransferencia ? (
        <>
          <CampoSelecao
            key={chave('destinoId')}
            rotulo="Para"
            name="destinoId"
            defaultValue={anterior?.destinoId ?? edicao?.transferencia?.destinoId ?? contas.find((c) => c.id !== origemPadrao)?.id}
            erro={erro('destinoId')}
            ajuda={edicao ? undefined : 'Escolher um cartão registra o pagamento da fatura em aberto mais antiga.'}
          >
            {/* Na edição, transferência comum não vira pagamento de fatura. */}
            {(edicao ? contas.filter((c) => !c.ciclo) : contas).map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
                {c.ciclo ? ' (pagar fatura)' : ''}
              </option>
            ))}
          </CampoSelecao>
          <CaixaDeMarcacao
            name="efetivado"
            rotulo="Já foi feita"
            defaultChecked={efetivadoPadrao(edicao ? edicao.efetivado : data <= hoje)}
            key={`transferencia-${data <= hoje}`}
          />
        </>
      ) : (
        !ehAjuste && !ehParceladaAntiga && (
          <>
            <CampoSelecao
              key={`${chave('categoriaId')}:${tipo}`}
              rotulo="Categoria"
              name="categoriaId"
              defaultValue={anterior?.categoriaId ?? edicao?.categoriaId ?? ''}
              erro={erro('categoriaId')}
            >
              <option value="">Escolha uma categoria</option>
              {categoriasDoTipo.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </CampoSelecao>

            {ehCartao && faturaCalculada ? (
              <CampoSelecao
                key={`fatura:${conta?.id}:${faturaCalculada}:${faturaPadrao}`}
                rotulo="Fatura"
                name="fatura"
                defaultValue={faturaPadrao ?? undefined}
                erro={erro('fatura')}
                ajuda={`Pela data, a compra entra na fatura de ${nomeDoMes(faturaCalculada)}, que vence em ${vencimento(faturaCalculada)}.`}
              >
                {opcoesDeFatura.map((f) => (
                  <option key={f} value={f}>
                    Fatura de {nomeDoMes(f)} (vence {vencimento(f)})
                  </option>
                ))}
              </CampoSelecao>
            ) : (
              <div className={estilos.duplo}>
                <CaixaDeMarcacao
                  name="efetivado"
                  rotulo={tipo === 'receita' ? 'Já recebi' : 'Já foi paga'}
                  defaultChecked={efetivadoPadrao(edicao ? edicao.efetivado : data <= hoje)}
                  key={`efetivado-${data <= hoje}`}
                />
                {tipo === 'despesa' && (
                  <CampoSelecao
                    key={chave('formaDePagamento')}
                    rotulo="Forma de pagamento"
                    name="formaDePagamento"
                    opcional
                    defaultValue={anterior?.formaDePagamento ?? edicao?.formaDePagamento ?? ''}
                  >
                    <option value="">Não informar</option>
                    {FORMAS_DE_PAGAMENTO.map((f) => (
                      <option key={f} value={f}>
                        {ROTULOS_DAS_FORMAS[f]}
                      </option>
                    ))}
                  </CampoSelecao>
                )}
              </div>
            )}
          </>
        )
      )}

      {edicao?.totalDeParcelas && (
        <CaixaDeMarcacao
          name="aplicarAsProximas"
          rotulo={`Aplicar descrição, categoria e valor também às parcelas seguintes (esta é a ${edicao.parcela}/${edicao.totalDeParcelas})`}
          defaultChecked={anterior?.aplicarAsProximas === 'on'}
        />
      )}

      {!edicao && !ehTransferencia && (
        <details className={estilos.maisOpcoes} open={parcelas > 1 || Boolean(repetir)}>
          <summary>
            Parcelar, repetir e observações
            <ChevronDown aria-hidden />
          </summary>
          <div className={estilos.conteudoDasOpcoes}>
            <div className={estilos.duplo}>
              <CampoTexto
                rotulo="Parcelas"
                name="parcelas"
                type="number"
                min={1}
                max={ehCartao ? 48 : 480}
                inputMode="numeric"
                value={parcelas}
                onChange={(e) => setParcelas(Math.max(1, Number(e.target.value) || 1))}
                disabled={Boolean(repetir)}
                erro={erro('parcelas')}
                ajuda={
                  valorDasParcelas
                    ? `${parcelas}x de ${textoDoValor(valorDasParcelas[1] ?? 0)}${valorDasParcelas[0] !== valorDasParcelas[1] ? `; a primeira com ${textoDoValor(valorDasParcelas[0] ?? 0)}` : ''}.`
                    : ehCartao
                      ? 'Cada parcela cai numa fatura seguida.'
                      : `As parcelas seguintes ficam ${tipo === 'receita' ? 'a receber' : 'a pagar'}, uma por mês.`
                }
              />
              <CampoSelecao
                key={chave('repetir')}
                rotulo="Repetir"
                name="repetir"
                defaultValue={repetir}
                onChange={(e) => setRepetir(e.target.value)}
                disabled={parcelas > 1}
                opcional
                erro={erro('repetir')}
              >
                <option value="">Não repete</option>
                {LISTA_DE_FREQUENCIAS.map((f) => (
                  <option key={f} value={f}>
                    {FREQUENCIAS[f].rotulo}
                  </option>
                ))}
              </CampoSelecao>
            </div>
            {repetir && (
              <p className={estilos.nota}>Vira uma conta fixa: as próximas aparecem como {tipo === 'receita' ? 'a receber' : 'a pagar'} nas datas seguintes.</p>
            )}
            <CampoAreaDeTexto rotulo="Observações" name="observacoes" opcional maxLength={500} defaultValue={anterior?.observacoes} erro={erro('observacoes')} />
          </div>
        </details>
      )}

      {edicao && !ehTransferencia && (
        <>
          <CampoAreaDeTexto
            rotulo="Observações"
            name="observacoes"
            opcional
            maxLength={500}
            defaultValue={anterior?.observacoes ?? edicao.observacoes ?? ''}
            erro={erro('observacoes')}
          />
          {/* Etiquetas não têm mais campo, mas as gravadas quando ele existia continuam no lançamento. */}
          <input type="hidden" name="etiquetas" value={edicao.etiquetas.join(', ')} />
        </>
      )}

      <div className={estilos.enviar}>
        <Botao type="submit" pendente={pendente} rotuloPendente="Salvando…">
          {rotuloDoBotao}
        </Botao>
      </div>
    </form>
  );
}

'use client';

import { useActionState, useState } from 'react';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CaixaDeMarcacao, CampoAreaDeTexto, CampoSelecao, CampoTexto, CampoValor, GrupoDeOpcoes } from '@/componentes/campos';
import { textoDoValor } from '@/componentes/valor';
import { type CicloDoCartao, datasDaFatura, faturaDaCompra } from '@/dominio/cartao';
import { FORMAS_DE_PAGAMENTO, ROTULOS_DAS_FORMAS } from '@/dominio/contas';
import { adicionarDias, adicionarMeses, formatarData, formatarMes, mesDaData } from '@/dominio/datas';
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
}

type Tipo = 'despesa' | 'receita' | 'transferencia';

const nomeDoMes = (fatura: string) => formatarMes(mesDaData(fatura), 'nomeDoMes');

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
  const anterior = estado && !estado.ok ? estado.valores : undefined;
  const erro = (campo: string) => (estado && !estado.ok ? estado.campos?.[campo] : undefined);

  const tipoInicial: Tipo = edicao ? (edicao.tipo === 'ajuste' ? 'despesa' : edicao.tipo) : ((anterior?.tipo as Tipo) ?? sugestao?.tipo ?? 'despesa');
  const [tipo, setTipo] = useState<Tipo>(tipoInicial);
  const [contaId, setContaId] = useState(edicao?.contaId ?? anterior?.contaId ?? sugestao?.contaId ?? contas.find((c) => !c.ciclo)?.id ?? contas[0]?.id ?? '');
  const [data, setData] = useState(edicao?.data ?? anterior?.data ?? sugestao?.data ?? hoje);
  const [parcelas, setParcelas] = useState(Number(anterior?.parcelas ?? sugestao?.parcelas ?? 1));
  const [repetir, setRepetir] = useState(anterior?.repetir ?? '');
  const [valorDigitado, setValorDigitado] = useState<number | null>(edicao ? Math.abs(edicao.valor) : (sugestao?.valor ?? null));

  const conta = contas.find((c) => c.id === contaId);
  const ehCartao = Boolean(conta?.ciclo);
  const ehAjuste = edicao?.tipo === 'ajuste';
  const ehTransferencia = tipo === 'transferencia';
  const categoriasDoTipo = categorias.filter((c) => c.tipo === (tipo === 'receita' ? 'receita' : 'despesa'));
  const faturaCalculada = conta?.ciclo ? faturaDaCompra(conta.ciclo, data) : null;
  const opcoesDeFatura = faturaCalculada ? [-1, 0, 1, 2].map((d) => adicionarMeses(faturaCalculada, d)) : [];
  const valorDasParcelas = valorDigitado && parcelas > 1 ? distribuirParcelas(valorDigitado, parcelas) : null;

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
    <form action={acao} className={estilos.formulario} noValidate onInput={(e) => {
      const alvo = e.target as HTMLInputElement;
      if (alvo.name === 'valor') setValorDigitado(Number(alvo.value.replace(/\D/g, '')) || null);
    }}>
      {estado && !estado.ok && estado.erro && (
        <Aviso tom="alerta" papel="alert">
          {estado.erro}
        </Aviso>
      )}
      {edicao && <input type="hidden" name="id" value={edicao.id} />}
      {ehAjuste && <input type="hidden" name="ajuste" value="on" />}
      {voltar && <input type="hidden" name="voltar" value={voltar} />}
      <input type="hidden" name="tipo" value={tipo} />

      {!edicao && (
        <GrupoDeOpcoes<Tipo>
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
        rotulo={ehAjuste ? 'Valor do ajuste' : parcelas > 1 ? 'Valor total' : 'Valor'}
        name="valor"
        valorInicial={edicao ? (ehAjuste ? edicao.valor : Math.abs(edicao.valor)) : (sugestao?.valor ?? null)}
        permitirNegativo={ehAjuste}
        erro={erro('valor')}
        autoFocus={!edicao}
      />

      <CampoTexto
        rotulo="Descrição"
        name="descricao"
        maxLength={120}
        defaultValue={edicao?.descricao ?? anterior?.descricao ?? sugestao?.descricao ?? (ehTransferencia ? 'Transferência' : '')}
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

        {edicao && (ehTransferencia || ehAjuste) ? (
          <input type="hidden" name="contaId" value={edicao.contaId} />
        ) : ehTransferencia ? (
          <CampoSelecao rotulo="De" name="origemId" defaultValue={anterior?.origemId ?? contas.find((c) => !c.ciclo)?.id} erro={erro('origemId')}>
            {contas
              .filter((c) => !c.ciclo)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
          </CampoSelecao>
        ) : (
          <CampoSelecao rotulo={tipo === 'receita' ? 'Em qual conta' : 'Pago com'} name="contaId" value={contaId} onChange={(e) => setContaId(e.target.value)} erro={erro('contaId')}>
            <optgroup label="Contas">
              {contas
                .filter((c) => !c.ciclo)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
            </optgroup>
            {tipo === 'despesa' && contas.some((c) => c.ciclo) && (
              <optgroup label="Cartões de crédito">
                {contas
                  .filter((c) => c.ciclo)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
              </optgroup>
            )}
          </CampoSelecao>
        )}
      </div>

      {ehTransferencia && edicao ? (
        <>
          <p className={estilos.nota}>Para trocar as contas de uma transferência, exclua e registre de novo.</p>
          <CaixaDeMarcacao name="efetivado" rotulo="Já foi feita" defaultChecked={edicao.efetivado} />
        </>
      ) : ehTransferencia ? (
        <>
          <CampoSelecao rotulo="Para" name="destinoId" defaultValue={anterior?.destinoId} erro={erro('destinoId')} ajuda="Escolher um cartão registra o pagamento da fatura em aberto mais antiga.">
            {contas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
                {c.ciclo ? ' (pagar fatura)' : ''}
              </option>
            ))}
          </CampoSelecao>
          <CaixaDeMarcacao name="efetivado" rotulo="Já foi feita" defaultChecked={data <= hoje} key={`transferencia-${data <= hoje}`} />
        </>
      ) : (
        !ehAjuste && (
          <>
            <CampoSelecao rotulo="Categoria" name="categoriaId" defaultValue={edicao?.categoriaId ?? anterior?.categoriaId} erro={erro('categoriaId')} key={`categoria-${tipo}`}>
              <option value="">Escolha…</option>
              {categoriasDoTipo.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </CampoSelecao>

            {ehCartao && faturaCalculada ? (
              <CampoSelecao
                rotulo="Fatura"
                name="fatura"
                defaultValue={edicao?.fatura ?? faturaCalculada}
                key={`fatura-${contaId}-${faturaCalculada}`}
                ajuda={`Pela data, a compra entra na fatura de ${nomeDoMes(faturaCalculada)}, que vence em ${formatarData(datasDaFatura(conta!.ciclo!, faturaCalculada).vencimento)}.`}
              >
                {opcoesDeFatura.map((f) => (
                  <option key={f} value={f}>
                    Fatura de {nomeDoMes(f)} (vence {formatarData(datasDaFatura(conta!.ciclo!, f).vencimento, 'diaMes')})
                  </option>
                ))}
              </CampoSelecao>
            ) : (
              <div className={estilos.duplo}>
                <CaixaDeMarcacao
                  name="efetivado"
                  rotulo={tipo === 'receita' ? 'Já recebi' : 'Já foi paga'}
                  defaultChecked={edicao ? edicao.efetivado : data <= hoje}
                  key={`efetivado-${data <= hoje}`}
                />
                {tipo === 'despesa' && (
                  <CampoSelecao rotulo="Forma de pagamento" name="formaDePagamento" opcional defaultValue={edicao?.formaDePagamento ?? ''}>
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
        />
      )}

      {!edicao && !ehTransferencia && (
        <details className={estilos.maisOpcoes} open={parcelas > 1 || Boolean(repetir)}>
          <summary>Parcelar, repetir e observações</summary>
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
                    : 'As parcelas seguintes ficam pendentes, uma por mês.'
              }
            />
            <CampoSelecao rotulo="Repetir" name="repetir" value={repetir} onChange={(e) => setRepetir(e.target.value)} disabled={parcelas > 1} opcional>
              <option value="">Não repete</option>
              {LISTA_DE_FREQUENCIAS.map((f) => (
                <option key={f} value={f}>
                  {FREQUENCIAS[f].rotulo}
                </option>
              ))}
            </CampoSelecao>
          </div>
          {repetir && <p className={estilos.nota}>Vira uma conta fixa: as próximas ocorrências aparecem como pendentes nos meses seguintes.</p>}
          <CampoAreaDeTexto rotulo="Observações" name="observacoes" opcional maxLength={500} defaultValue={anterior?.observacoes} />
          <CampoTexto rotulo="Etiquetas" name="etiquetas" opcional defaultValue={anterior?.etiquetas} ajuda="Separe por vírgulas, como: viagem, trabalho." />
        </details>
      )}

      {edicao && !ehTransferencia && (
        <>
          <CampoAreaDeTexto rotulo="Observações" name="observacoes" opcional maxLength={500} defaultValue={edicao.observacoes ?? ''} />
          <CampoTexto rotulo="Etiquetas" name="etiquetas" opcional defaultValue={edicao.etiquetas.join(', ')} ajuda="Separe por vírgulas." />
        </>
      )}

      <div className={estilos.enviar}>
        <Botao type="submit" disabled={pendente}>
          {pendente ? 'Salvando…' : rotuloDoBotao}
        </Botao>
      </div>
    </form>
  );
}

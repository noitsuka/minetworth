'use client';

import { ChevronDown } from 'lucide-react';
import { useActionState, useState } from 'react';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CaixaDeMarcacao, CampoAreaDeTexto, CampoSelecao, CampoTexto, CampoValor, GrupoDeOpcoes } from '@/componentes/campos';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { FORMAS_DE_PAGAMENTO, ROTULOS_DAS_FORMAS } from '@/dominio/contas';
import { ehDataValida } from '@/dominio/datas';
import { FREQUENCIAS, type Frequencia, LISTA_DE_FREQUENCIAS } from '@/dominio/recorrencia';
import type { EstadoDoFormulario } from '../resultado';
import { criarContaFixa, salvarContaFixa } from './acoes';
import estilos from './contas-fixas.module.css';
import { venceuNesteMes } from './regras';

type Tipo = 'despesa' | 'receita';

export interface ContaDoFormulario {
  id: string;
  nome: string;
  ehCartao: boolean;
  arquivada: boolean;
}

export interface CategoriaDoFormulario {
  id: string;
  nome: string;
  tipo: Tipo;
  arquivada: boolean;
}

export interface ContaFixaEmEdicao {
  id: string;
  tipo: Tipo;
  descricao: string;
  valor: number;
  contaId: string;
  categoriaId: string;
  formaDePagamento: string | null;
  frequencia: Frequencia;
  inicio: string;
  fim: string | null;
  observacoes: string | null;
}

// Cartão de débito e débito automático são formas de pagar, não de receber.
const ehFormaDeReceber = (forma: string) => forma !== 'debito' && forma !== 'debito_automatico';

const opcao = (item: { id: string; nome: string; arquivada: boolean }) => (
  <option key={item.id} value={item.id}>
    {item.arquivada ? `${item.nome} (arquivada)` : item.nome}
  </option>
);

export function FormularioDeContaFixa({
  contas,
  categorias,
  hoje,
  edicao,
  tipoInicial = 'despesa',
}: {
  contas: ContaDoFormulario[];
  categorias: CategoriaDoFormulario[];
  hoje: string;
  edicao?: ContaFixaEmEdicao;
  tipoInicial?: Tipo;
}) {
  const [estado, acao, pendente] = useActionState<EstadoDoFormulario, FormData>(edicao ? salvarContaFixa : criarContaFixa, null);
  const anterior = estado && !estado.ok ? estado.valores : undefined;
  const formulario = useFocoNoErro(estado, Boolean(estado && !estado.ok));
  const erro = (campo: string) => (estado && !estado.ok ? estado.campos?.[campo] : undefined);
  // O React limpa o formulário depois de cada envio, e um select volta ao valor com que foi montado.
  // A chave com o valor enviado faz o select remontar já com ele quando o servidor devolve um erro.
  const chave = (campo: string) => `${campo}:${anterior?.[campo] ?? ''}`;

  const [tipo, setTipo] = useState<Tipo>(edicao?.tipo ?? tipoInicial);
  const [contaId, setContaId] = useState(edicao?.contaId ?? '');
  const [frequencia, setFrequencia] = useState<Frequencia>(edicao?.frequencia ?? 'mensal');
  const [inicio, setInicio] = useState(edicao?.inicio ?? hoje);
  const [fim, setFim] = useState(edicao?.fim ?? '');
  const [forma, setForma] = useState(anterior?.formaDePagamento ?? edicao?.formaDePagamento ?? '');

  const despesa = tipo === 'despesa';
  // Receita não entra em cartão: sem cartões na lista, a escolha cai na primeira conta.
  const contasDoTipo = despesa ? contas : contas.filter((c) => !c.ehCartao);
  const conta = contasDoTipo.find((c) => c.id === contaId) ?? contasDoTipo.find((c) => !c.ehCartao) ?? contasDoTipo[0];
  const cartoes = contasDoTipo.filter((c) => c.ehCartao);
  const mostrarJaPaguei = !edicao && !conta?.ehCartao && venceuNesteMes({ inicio, frequencia, fim: ehDataValida(fim) ? fim : null }, hoje);
  // Fica recolhido o que é mensal, sem prazo e sem observação. Abre com erro dentro ou com valor nele, o enviado ou o
  // gravado: um erro geral como "A data final precisa ser depois do início" não pode apontar para um campo escondido.
  // Da forma de pagamento, só o débito automático abre, porque muda o que o app faz; boleto e transferência a grade das
  // boas-vindas grava sem a pessoa escolher.
  const OPCOES = ['frequencia', 'formaDePagamento', 'fim', 'observacoes'];
  const preenchido = anterior ?? edicao;
  const abrirOpcoes =
    OPCOES.some((campo) => erro(campo)) ||
    Boolean(
      preenchido &&
        ((preenchido.frequencia && preenchido.frequencia !== 'mensal') ||
          preenchido.formaDePagamento === 'debito_automatico' ||
          preenchido.fim ||
          preenchido.observacoes),
    );

  return (
    <form ref={formulario} action={acao} className={estilos.formulario} noValidate>
      {estado && !estado.ok && (
        <Aviso tom="alerta" papel="alert">
          {estado.erro ?? estado.campos?.formulario ?? 'Corrija os campos indicados abaixo.'}
        </Aviso>
      )}

      {edicao ? (
        <>
          <input type="hidden" name="id" value={edicao.id} />
          <input type="hidden" name="tipo" value={edicao.tipo} />
          <Aviso>As alterações valem de hoje em diante. O que já foi {despesa ? 'pago' : 'recebido'} continua como está.</Aviso>
        </>
      ) : (
        <div className={estilos.tipo}>
          <GrupoDeOpcoes<Tipo>
            key={chave('tipo')}
            legenda="Tipo"
            name="tipo"
            valor={tipo}
            aoMudar={setTipo}
            opcoes={[
              { valor: 'despesa', rotulo: 'Despesa' },
              { valor: 'receita', rotulo: 'Receita' },
            ]}
          />
        </div>
      )}

      <CampoTexto
        rotulo="Descrição"
        name="descricao"
        maxLength={120}
        defaultValue={anterior?.descricao ?? edicao?.descricao}
        placeholder={despesa ? 'Ex.: Aluguel' : 'Ex.: Salário'}
        erro={erro('descricao')}
      />

      <div className={estilos.duplo}>
        <CampoValor
          rotulo="Valor"
          name="valor"
          valorInicial={edicao?.valor}
          erro={erro('valor')}
          ajuda={
            despesa
              ? 'Se o valor muda todo mês, como na conta de energia, use uma estimativa. O valor real você confirma ao pagar.'
              : 'Se o valor muda todo mês, use uma estimativa. O valor real você confirma ao receber.'
          }
        />
        <CampoTexto
          rotulo={despesa ? 'Primeiro vencimento' : 'Primeiro recebimento'}
          name="inicio"
          type="date"
          defaultValue={anterior?.inicio ?? edicao?.inicio ?? hoje}
          onChange={(e) => setInicio(e.target.value)}
          erro={erro('inicio')}
          ajuda={frequencia === 'mensal' ? 'Depois, todo mês no mesmo dia.' : 'As próximas datas seguem a frequência a partir desta.'}
        />
      </div>

      <div className={estilos.duplo}>
        <CampoSelecao
          key={`${chave('contaId')}:${tipo}`}
          rotulo={despesa ? 'Conta ou cartão' : 'Conta'}
          name="contaId"
          defaultValue={conta?.id}
          onChange={(e) => setContaId(e.target.value)}
          erro={erro('contaId')}
          ajuda={conta?.ehCartao ? 'No cartão, cada cobrança entra na fatura sozinha, na data prevista.' : undefined}
        >
          <optgroup label="Contas">{contasDoTipo.filter((c) => !c.ehCartao).map(opcao)}</optgroup>
          {cartoes.length > 0 && <optgroup label="Cartões de crédito">{cartoes.map(opcao)}</optgroup>}
        </CampoSelecao>
        <CampoSelecao
          key={`${chave('categoriaId')}:${tipo}`}
          rotulo="Categoria"
          name="categoriaId"
          defaultValue={anterior?.categoriaId ?? edicao?.categoriaId ?? ''}
          erro={erro('categoriaId')}
        >
          <option value="">Escolha uma categoria</option>
          {categorias.filter((c) => c.tipo === tipo).map(opcao)}
        </CampoSelecao>
      </div>

      {mostrarJaPaguei && (
        <CaixaDeMarcacao name="jaPaguei" rotulo={despesa ? 'Já paguei a deste mês' : 'Já recebi a deste mês'} defaultChecked={anterior?.jaPaguei === 'on'} />
      )}

      <details className={estilos.maisOpcoes} open={abrirOpcoes}>
        <summary>
          <span>
            Mais opções
            {/* Como o campo lá dentro: no cartão, a forma de pagamento não aparece. */}
            <small>{conta && !conta.ehCartao ? `frequência, forma de ${despesa ? 'pagamento' : 'recebimento'}, data final e observações` : 'frequência, data final e observações'}</small>
          </span>
          <ChevronDown aria-hidden />
        </summary>
        <div className={estilos.conteudoDasOpcoes}>
          <div className={estilos.duplo}>
            <CampoSelecao
              key={chave('frequencia')}
              rotulo="Frequência"
              name="frequencia"
              defaultValue={frequencia}
              onChange={(e) => setFrequencia(e.target.value as Frequencia)}
              erro={erro('frequencia')}
              ajuda={
                frequencia === 'quinzenal'
                  ? 'Soma 15 dias à data anterior, então o dia muda de um mês para outro. Para dois dias fixos no mês, como 5 e 20, crie duas contas fixas mensais.'
                  : undefined
              }
            >
              {LISTA_DE_FREQUENCIAS.map((f) => (
                <option key={f} value={f}>
                  {FREQUENCIAS[f].rotulo}
                </option>
              ))}
            </CampoSelecao>
            {conta && !conta.ehCartao && (
              <CampoSelecao
                key={`${chave('formaDePagamento')}:${tipo}`}
                rotulo={despesa ? 'Forma de pagamento' : 'Forma de recebimento'}
                name="formaDePagamento"
                opcional
                defaultValue={forma}
                onChange={(e) => setForma(e.target.value)}
                erro={erro('formaDePagamento')}
                ajuda={despesa && forma === 'debito_automatico' ? 'Em débito automático, a conta é marcada como paga sozinha no dia do vencimento.' : undefined}
              >
                <option value="">Não informar</option>
                {/* Receita gravada antes com uma forma de pagar não a perde calada ao ser editada. */}
                {FORMAS_DE_PAGAMENTO.filter((f) => despesa || ehFormaDeReceber(f) || f === edicao?.formaDePagamento).map((f) => (
                  <option key={f} value={f}>
                    {ROTULOS_DAS_FORMAS[f]}
                  </option>
                ))}
              </CampoSelecao>
            )}
          </div>

          <CampoTexto
            rotulo="Data final"
            name="fim"
            type="date"
            opcional
            min={ehDataValida(inicio) ? inicio : undefined}
            defaultValue={anterior?.fim ?? edicao?.fim ?? ''}
            onChange={(e) => setFim(e.target.value)}
            erro={erro('fim')}
            ajuda="Deixe em branco se não tem prazo para acabar."
          />

          <CampoAreaDeTexto
            rotulo="Observações"
            name="observacoes"
            opcional
            maxLength={500}
            defaultValue={anterior?.observacoes ?? edicao?.observacoes ?? ''}
            erro={erro('observacoes')}
          />
        </div>
      </details>

      <div className={estilos.enviar}>
        <Botao type="submit" pendente={pendente} rotuloPendente="Salvando…">
          {edicao ? 'Salvar alterações' : 'Criar conta fixa'}
        </Botao>
      </div>
    </form>
  );
}

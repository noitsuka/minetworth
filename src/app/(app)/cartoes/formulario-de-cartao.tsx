'use client';

import { Pencil } from 'lucide-react';
import { useActionState, useState } from 'react';
import { Botao } from '@/componentes/botao';
import { CampoTexto, CampoValor } from '@/componentes/campos';
import { Dialogo } from '@/componentes/dialogo';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { cicloEhValido, datasDaFatura, faturaAtual, faturaDoSaldoInicial } from '@/dominio/cartao';
import { formatarDataCurta, formatarMes, mesDaData } from '@/dominio/datas';
import estilos from '../contas/contas.module.css';
import { CampoDeCor } from '../contas/formulario-de-conta';
import { BotoesDoFormulario, lerRetorno } from '../retorno-do-formulario';
import type { EstadoDoFormulario } from '../resultado';
import { salvarCartao } from './acoes';

interface CartaoEmEdicao {
  id: string;
  nome: string;
  cor: string;
  limite: number;
  diaFechamento: number;
  diaVencimento: number;
}

const DIA = { type: 'number', min: 1, max: 31, inputMode: 'numeric' } as const;

/** Rótulo e ajuda do valor inicial: entre o fechamento e o vencimento, ele vai para a fatura fechada. */
export function textosDoValorInicial(diaFechamento: string, diaVencimento: string, hoje: string) {
  const ciclo = { diaFechamento: Number(diaFechamento), diaVencimento: Number(diaVencimento) };
  if (!cicloEhValido(ciclo)) {
    return {
      rotulo: 'Valor que falta pagar na fatura',
      ajuda: 'Compras de antes do cadastro que ainda vão ser cobradas. Preencha os dias acima para ver de qual fatura é.',
    };
  }
  const fatura = faturaDoSaldoInicial(ciclo, hoje);
  const mes = formatarMes(mesDaData(fatura), 'nomeDoMes');
  return {
    rotulo: `Valor que falta pagar na fatura de ${mes}`,
    ajuda:
      fatura === faturaAtual(ciclo, hoje)
        ? `Compras de antes do cadastro que estão na fatura de ${mes}, ainda aberta. Entram no saldo da fatura sem contar como gasto deste mês.`
        : `A fatura de ${mes} já fechou e vence em ${formatarDataCurta(datasDaFatura(ciclo, fatura).vencimento, hoje)}. Lance como compras as que você fez depois do fechamento.`,
  };
}

export function FormularioDeCartao({
  cartao,
  hoje,
  corSugerida = 'violeta',
  aoCancelar,
}: {
  cartao?: CartaoEmEdicao;
  hoje: string;
  /** No cadastro, uma cor que nenhuma conta ativa usa. */
  corSugerida?: string;
  aoCancelar?: () => void;
}) {
  const [estado, acao, pendente] = useActionState<EstadoDoFormulario, FormData>(salvarCartao, null);
  const { erroGeral, erro, anterior, recusado } = lerRetorno(estado);
  const formulario = useFocoNoErro(estado, recusado);
  const [diaFechamento, setDiaFechamento] = useState(String(cartao?.diaFechamento ?? ''));
  const [diaVencimento, setDiaVencimento] = useState(String(cartao?.diaVencimento ?? ''));
  const valorInicial = textosDoValorInicial(diaFechamento, diaVencimento, hoje);
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      {erroGeral}
      {cartao && <input type="hidden" name="id" value={cartao.id} />}
      <CampoTexto
        rotulo="Nome do cartão"
        name="nome"
        maxLength={40}
        placeholder="Ex.: Cartão do banco"
        defaultValue={anterior('nome') ?? cartao?.nome}
        erro={erro('nome')}
      />
      <CampoValor rotulo="Limite total" name="limite" valorInicial={cartao?.limite} erro={erro('limite')} />
      <div className={estilos.dias}>
        <CampoTexto
          rotulo="Melhor dia de compra"
          name="diaFechamento"
          {...DIA}
          defaultValue={anterior('diaFechamento') ?? cartao?.diaFechamento}
          onChange={(e) => setDiaFechamento(e.target.value)}
          erro={erro('diaFechamento')}
          ajuda={`É o dia que o app do banco mostra como melhor dia de compra. Compras feitas nesse dia ou depois entram na fatura seguinte.${
            cartao ? ' Mudar o dia vale para compras novas; as já lançadas continuam na fatura em que estão.' : ''
          }`}
        />
        <CampoTexto
          rotulo="Dia do vencimento"
          name="diaVencimento"
          {...DIA}
          defaultValue={anterior('diaVencimento') ?? cartao?.diaVencimento}
          onChange={(e) => setDiaVencimento(e.target.value)}
          erro={erro('diaVencimento')}
        />
      </div>
      {!cartao && (
        <CampoValor rotulo={valorInicial.rotulo} name="faturaAtual" opcional erro={erro('faturaAtual')} ajuda={valorInicial.ajuda} />
      )}
      <CampoDeCor valor={anterior('cor') ?? cartao?.cor ?? corSugerida} recolhido />
      <BotoesDoFormulario aoCancelar={aoCancelar}>
        <Botao type="submit" pendente={pendente} rotuloPendente="Salvando…">
          {cartao ? 'Salvar alterações' : 'Adicionar cartão'}
        </Botao>
      </BotoesDoFormulario>
    </form>
  );
}

export function EditarCartao({ cartao, hoje }: { cartao: CartaoEmEdicao; hoje: string }) {
  return (
    <Dialogo
      rotuloDoBotao={
        <>
          <Pencil aria-hidden />
          Editar
        </>
      }
      titulo="Editar cartão"
    >
      {(fechar) => <FormularioDeCartao cartao={cartao} hoje={hoje} aoCancelar={fechar} />}
    </Dialogo>
  );
}

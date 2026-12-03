'use client';

import { useActionState } from 'react';
import { Botao } from '@/componentes/botao';
import { CampoTexto, CampoValor } from '@/componentes/campos';
import estilos from '../contas/contas.module.css';
import { CampoDeCor, lerRetorno } from '../contas/formulario-de-conta';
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

export function FormularioDeCartao({ cartao }: { cartao?: CartaoEmEdicao }) {
  const [estado, acao, pendente] = useActionState<EstadoDoFormulario, FormData>(salvarCartao, null);
  const { erroGeral, erro, anterior } = lerRetorno(estado);
  return (
    <form action={acao} className={estilos.formulario}>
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
      <CampoTexto
        rotulo="Melhor dia de compra"
        name="diaFechamento"
        {...DIA}
        defaultValue={anterior('diaFechamento') ?? cartao?.diaFechamento}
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
        erro={erro('diaVencimento')}
      />
      {!cartao && (
        <CampoValor
          rotulo="Valor já na fatura aberta"
          name="faturaAtual"
          opcional
          erro={erro('faturaAtual')}
          ajuda="Compras de antes do cadastro que já estão na fatura atual. Entram no saldo da fatura sem contar como gasto deste mês."
        />
      )}
      <CampoDeCor valor={anterior('cor') ?? cartao?.cor ?? 'violeta'} />
      <Botao type="submit" disabled={pendente}>
        {pendente ? 'Salvando…' : cartao ? 'Salvar alterações' : 'Adicionar cartão'}
      </Botao>
    </form>
  );
}

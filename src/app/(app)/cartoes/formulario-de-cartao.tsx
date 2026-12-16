'use client';

import { Pencil } from 'lucide-react';
import { useActionState, useState } from 'react';
import { Botao } from '@/componentes/botao';
import { CampoTexto, CampoValor } from '@/componentes/campos';
import { Dialogo } from '@/componentes/dialogo';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import estilos from '../contas/contas.module.css';
import { CampoDeCor } from '../contas/formulario-de-conta';
import { BotoesDoFormulario, lerRetorno } from '../retorno-do-formulario';
import type { EstadoDoFormulario } from '../resultado';
import { salvarCartao } from './acoes';
import { SituacaoDoCartao } from './situacao-do-cartao';

interface CartaoEmEdicao {
  id: string;
  nome: string;
  cor: string;
  limite: number;
  diaFechamento: number;
  diaVencimento: number;
}

const DIA = { type: 'number', min: 1, max: 31, inputMode: 'numeric' } as const;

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
  const [limite, setLimite] = useState<number | null>(cartao?.limite ?? null);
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
      <CampoValor rotulo="Limite total" name="limite" valorInicial={cartao?.limite} erro={erro('limite')} aoMudar={setLimite} />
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
        <SituacaoDoCartao diaFechamento={diaFechamento} diaVencimento={diaVencimento} limite={limite} hoje={hoje} anterior={anterior} erro={erro} />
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

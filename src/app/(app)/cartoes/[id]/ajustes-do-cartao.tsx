'use client';

import { CalendarPlus, PencilLine } from 'lucide-react';
import { useActionState } from 'react';
import { Botao } from '@/componentes/botao';
import { CampoValor } from '@/componentes/campos';
import { Dialogo } from '@/componentes/dialogo';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import type { CicloDoCartao } from '@/dominio/cartao';
import { formatarMes, mesDaData } from '@/dominio/datas';
import estilos from '../../contas/contas.module.css';
import { BotoesDoFormulario, lerRetorno } from '../../retorno-do-formulario';
import type { EstadoDoFormulario } from '../../resultado';
import { adicionarParceladaAntiga, corrigir } from '../acoes';
import { CamposDaCompraParcelada } from '../situacao-do-cartao';

/**
 * O que falta pagar numa fatura, com o valor do banco. Para quem informou errado a situação da fatura
 * ao cadastrar o cartão: a diferença entra como ajuste, sem pagamento e sem mexer no saldo das contas.
 */
export function CorrigirFatura({ cartaoId, fatura, saldo }: { cartaoId: string; fatura: string; saldo: number | null }) {
  return (
    <Dialogo
      rotuloDoBotao={
        <>
          <PencilLine aria-hidden />
          Corrigir valor
        </>
      }
      varianteDoBotao="fantasma"
      titulo={`Corrigir a fatura de ${formatarMes(mesDaData(fatura), 'nomeDoMes')}`}
      descricao="O valor a pagar não bate com o app do banco? Informe o certo. A diferença entra como ajuste nesta fatura e não mexe no saldo das contas. Se você pagou depois de começar a usar a MiNetworth, use Pagar fatura: o dinheiro precisa sair da conta."
    >
      {(fechar) => <FormularioDeCorrecao cartaoId={cartaoId} fatura={fatura} saldo={saldo} aoCancelar={fechar} />}
    </Dialogo>
  );
}

function FormularioDeCorrecao({ cartaoId, fatura, saldo, aoCancelar }: { cartaoId: string; fatura: string; saldo: number | null; aoCancelar: () => void }) {
  const [estado, acao, pendente] = useActionState<EstadoDoFormulario, FormData>(corrigir, null);
  const { erroGeral, erro, recusado } = lerRetorno(estado);
  const formulario = useFocoNoErro(estado, recusado);
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      {erroGeral}
      <input type="hidden" name="cartaoId" value={cartaoId} />
      <input type="hidden" name="fatura" value={fatura} />
      <CampoValor
        rotulo="Quanto falta pagar"
        name="faltaPagar"
        valorInicial={saldo !== null && saldo > 0 ? saldo : null}
        opcional
        erro={erro('faltaPagar')}
        ajuda="O valor do app do banco. Se a fatura já está paga, deixe em branco."
      />
      <BotoesDoFormulario aoCancelar={aoCancelar}>
        <Botao type="submit" pendente={pendente} rotuloPendente="Salvando…">
          Corrigir
        </Botao>
      </BotoesDoFormulario>
    </form>
  );
}

/** Compra parcelada de antes do app: entram as parcelas que faltam, da fatura atual em diante. */
export function AdicionarParceladaAntiga({ cartaoId, ciclo, hoje }: { cartaoId: string; ciclo: CicloDoCartao; hoje: string }) {
  return (
    <Dialogo
      rotuloDoBotao={
        <>
          <CalendarPlus aria-hidden />
          Compra parcelada antiga
        </>
      }
      titulo="Adicionar compra parcelada antiga"
      descricao="Para uma compra feita antes de usar a MiNetworth que ainda tem parcelas a vencer. Entram só as que faltam, uma por fatura, sem contar como gasto deste mês. Compra nova se lança em Novo lançamento."
    >
      {(fechar) => <FormularioDaParcelada cartaoId={cartaoId} ciclo={ciclo} hoje={hoje} aoCancelar={fechar} />}
    </Dialogo>
  );
}

function FormularioDaParcelada({ cartaoId, ciclo, hoje, aoCancelar }: { cartaoId: string; ciclo: CicloDoCartao; hoje: string; aoCancelar: () => void }) {
  const [estado, acao, pendente] = useActionState<EstadoDoFormulario, FormData>(adicionarParceladaAntiga, null);
  const { erroGeral, erro, anterior, recusado } = lerRetorno(estado);
  const formulario = useFocoNoErro(estado, recusado);
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      {erroGeral}
      <input type="hidden" name="cartaoId" value={cartaoId} />
      <CamposDaCompraParcelada ciclo={ciclo} hoje={hoje} anterior={anterior} erro={erro} />
      <BotoesDoFormulario aoCancelar={aoCancelar}>
        <Botao type="submit" pendente={pendente} rotuloPendente="Salvando…">
          Adicionar
        </Botao>
      </BotoesDoFormulario>
    </form>
  );
}

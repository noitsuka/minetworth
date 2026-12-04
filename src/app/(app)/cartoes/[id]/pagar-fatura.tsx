'use client';

import { Banknote } from 'lucide-react';
import Link from 'next/link';
import { useActionState } from 'react';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CampoSelecao, CampoTexto, CampoValor } from '@/componentes/campos';
import { Dialogo } from '@/componentes/dialogo';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { formatarDataCurta, formatarMes, mesDaData } from '@/dominio/datas';
import estilos from '../../contas/contas.module.css';
import { BotoesDoFormulario, lerRetorno } from '../../contas/formulario-de-conta';
import type { EstadoDoFormulario } from '../../resultado';
import { pagar } from '../acoes';

/**
 * Pagamento total ou parcial. O valor já vem com o saldo da fatura. É o mesmo controle na
 * lista de contas e na página do cartão; `contas` vem de contasParaPagar, com a sugerida primeiro.
 */
export function PagarFatura({
  cartaoId,
  cartaoNome,
  fatura,
  vencimento,
  saldo,
  contas,
  hoje,
}: {
  cartaoId: string;
  cartaoNome: string;
  fatura: string;
  vencimento: string;
  saldo: number;
  contas: { id: string; nome: string }[];
  hoje: string;
}) {
  const mes = formatarMes(mesDaData(fatura), 'nomeDoMes');
  return (
    <Dialogo
      rotuloDoBotao={
        <>
          <Banknote aria-hidden />
          Pagar fatura
          {/* Na lista de contas há um botão destes por cartão. */}
          <span className="so-leitor">
            {' '}
            de {mes} do {cartaoNome}
          </span>
        </>
      }
      titulo={`Pagar a fatura de ${mes}`}
      descricao={`${cartaoNome}, ${hoje > vencimento ? 'venceu' : 'vence'} em ${formatarDataCurta(vencimento, hoje)}.`}
    >
      {(fechar) =>
        contas.length === 0 ? (
          <Aviso titulo="Nenhuma conta para o pagamento">
            <p>
              O pagamento sai de uma conta do dia a dia. <Link href="/contas/nova">Adicionar conta</Link>
            </p>
          </Aviso>
        ) : (
          <FormularioDePagamento cartaoId={cartaoId} fatura={fatura} saldo={saldo} contas={contas} hoje={hoje} aoCancelar={fechar} />
        )
      }
    </Dialogo>
  );
}

/** Dentro do diálogo, e não em PagarFatura, para o erro do último envio sair junto com o conteúdo descartado ao fechar. */
function FormularioDePagamento({
  cartaoId,
  fatura,
  saldo,
  contas,
  hoje,
  aoCancelar,
}: {
  cartaoId: string;
  fatura: string;
  saldo: number;
  contas: { id: string; nome: string }[];
  hoje: string;
  aoCancelar: () => void;
}) {
  const [estado, acao, pendente] = useActionState<EstadoDoFormulario, FormData>(pagar, null);
  const { erroGeral, erro, anterior, recusado } = lerRetorno(estado);
  const formulario = useFocoNoErro(estado, recusado);
  return (
    <form ref={formulario} action={acao} className={estilos.formulario}>
      {erroGeral}
      <input type="hidden" name="cartaoId" value={cartaoId} />
      <input type="hidden" name="fatura" value={fatura} />
      {/* O select só lê defaultValue ao montar: a chave mantém a conta escolhida depois de um erro. */}
      <CampoSelecao
        key={`contaId:${anterior('contaId') ?? ''}`}
        rotulo="Pagar com a conta"
        name="contaId"
        defaultValue={anterior('contaId')}
        erro={erro('contaId')}
      >
        {contas.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </CampoSelecao>
      <CampoValor
        rotulo="Valor pago"
        name="valor"
        valorInicial={saldo > 0 ? saldo : null}
        erro={erro('valor')}
        ajuda="Já vem com o saldo da fatura. Pode ser menos: o restante continua na fatura, e o banco cobra juros sobre ele."
      />
      <CampoTexto rotulo="Data do pagamento" name="data" type="date" defaultValue={anterior('data') ?? hoje} erro={erro('data')} />
      <BotoesDoFormulario aoCancelar={aoCancelar}>
        <Botao type="submit" disabled={pendente}>
          {pendente ? 'Registrando…' : 'Registrar pagamento'}
        </Botao>
      </BotoesDoFormulario>
    </form>
  );
}

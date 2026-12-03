'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CaixaDeMarcacao, CampoSelecao, CampoTexto, CampoValor } from '@/componentes/campos';
import type { EstadoDoFormulario } from '../(app)/resultado';
import { salvarCartao, salvarContaPrincipal, salvarContasFixas, salvarRenda } from './acoes';
import estilos from './boas-vindas.module.css';
import { CONTAS_SUGERIDAS } from './sugestoes';

interface ContaSimples {
  id: string;
  nome: string;
}

function Erro({ estado }: { estado: EstadoDoFormulario }) {
  if (!estado || estado.ok || !estado.erro) return null;
  return (
    <Aviso tom="alerta" papel="alert">
      {estado.erro}
    </Aviso>
  );
}

const campo = (estado: EstadoDoFormulario, nome: string) => (estado && !estado.ok ? estado.campos?.[nome] : undefined);
const valor = (estado: EstadoDoFormulario, nome: string) => (estado && !estado.ok ? estado.valores?.[nome] : undefined);

function Rodape({ pular, pendente, rotulo }: { pular?: string; pendente: boolean; rotulo: string }) {
  return (
    <div className={estilos.rodape}>
      {pular ? (
        <Link href={pular as never} className={estilos.pular}>
          Pular este passo
        </Link>
      ) : (
        <span />
      )}
      <Botao type="submit" disabled={pendente}>
        {pendente ? 'Salvando…' : rotulo}
      </Botao>
    </div>
  );
}

export function PassoDaConta() {
  const [estado, acao, pendente] = useActionState(salvarContaPrincipal, null);
  return (
    <form action={acao} className={estilos.formulario}>
      <Erro estado={estado} />
      <CampoTexto rotulo="Nome da conta" name="nome" defaultValue={valor(estado, 'nome') ?? 'Conta corrente'} maxLength={40} erro={campo(estado, 'nome')} />
      <CampoSelecao rotulo="Tipo" name="tipo" defaultValue={valor(estado, 'tipo') ?? 'corrente'} erro={campo(estado, 'tipo')}>
        <option value="corrente">Conta corrente</option>
        <option value="carteira_digital">Carteira digital</option>
        <option value="pagamento">Conta de pagamento</option>
        <option value="poupanca">Poupança</option>
        <option value="dinheiro">Dinheiro em espécie</option>
      </CampoSelecao>
      <CampoValor
        rotulo="Saldo de hoje"
        name="saldo"
        permitirNegativo
        erro={campo(estado, 'saldo')}
        ajuda="O valor que aparece no app do banco agora. Se estiver no cheque especial, digite o sinal de menos."
      />
      <Rodape pendente={pendente} rotulo="Continuar" />
    </form>
  );
}

export function PassoDaRenda({ contas }: { contas: ContaSimples[] }) {
  const [estado, acao, pendente] = useActionState(salvarRenda, null);
  return (
    <form action={acao} className={estilos.formulario}>
      <Erro estado={estado} />
      <CampoTexto rotulo="Descrição" name="descricao" defaultValue={valor(estado, 'descricao') ?? 'Salário'} maxLength={120} erro={campo(estado, 'descricao')} />
      <div className={estilos.dupla}>
        <CampoValor rotulo="Valor líquido" name="valor" erro={campo(estado, 'valor')} />
        <CampoTexto rotulo="Dia em que cai" name="dia" type="number" min={1} max={31} inputMode="numeric" defaultValue={valor(estado, 'dia') ?? '5'} erro={campo(estado, 'dia')} />
      </div>
      <CampoSelecao rotulo="Em qual conta" name="contaId" erro={campo(estado, 'contaId')}>
        {contas.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </CampoSelecao>
      <CaixaDeMarcacao name="jaRecebi" rotulo="Já recebi o deste mês" />
      <p className={estilos.nota}>O valor entra como receita prevista todo mês. Quando o dinheiro cair, é só marcar como recebido.</p>
      <Rodape pular="/boas-vindas?passo=3" pendente={pendente} rotulo="Continuar" />
    </form>
  );
}

export function PassoDasContasFixas({ contas }: { contas: ContaSimples[] }) {
  const [estado, acao, pendente] = useActionState(salvarContasFixas, null);
  return (
    <form action={acao} className={estilos.formulario}>
      <Erro estado={estado} />
      <p className={estilos.nota}>Preencha só as que você tem. Dá para editar e acrescentar outras depois.</p>
      <div className={estilos.tabelaDeContas} role="group" aria-label="Contas fixas">
        {CONTAS_SUGERIDAS.map((c) => (
          <fieldset key={c.chave} className={estilos.linhaDaConta}>
            <legend>{c.descricao}</legend>
            <CampoValor rotulo="Valor" name={`${c.chave}-valor`} opcional erro={campo(estado, `${c.chave}-valor`)} />
            <CampoTexto rotulo="Dia" name={`${c.chave}-dia`} type="number" min={1} max={31} inputMode="numeric" defaultValue="10" erro={campo(estado, `${c.chave}-dia`)} />
          </fieldset>
        ))}
      </div>
      <CampoSelecao rotulo="Pagas com a conta" name="contaId" erro={campo(estado, 'contaId')}>
        {contas.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </CampoSelecao>
      <Rodape pular="/boas-vindas?passo=4" pendente={pendente} rotulo="Continuar" />
    </form>
  );
}

export function PassoDoCartao() {
  const [estado, acao, pendente] = useActionState(salvarCartao, null);
  return (
    <form action={acao} className={estilos.formulario}>
      <Erro estado={estado} />
      <CampoTexto rotulo="Nome do cartão" name="nome" defaultValue={valor(estado, 'nome')} placeholder="Ex.: Cartão do banco" maxLength={40} erro={campo(estado, 'nome')} />
      <CampoValor rotulo="Limite total" name="limite" erro={campo(estado, 'limite')} />
      <div className={estilos.dupla}>
        <CampoTexto
          rotulo="Melhor dia de compra"
          name="diaFechamento"
          type="number"
          min={1}
          max={31}
          inputMode="numeric"
          erro={campo(estado, 'diaFechamento')}
          ajuda="Aparece no app do banco. Compras a partir dele vão para a fatura seguinte."
        />
        <CampoTexto rotulo="Dia do vencimento" name="diaVencimento" type="number" min={1} max={31} inputMode="numeric" erro={campo(estado, 'diaVencimento')} />
      </div>
      <CampoValor rotulo="Valor já na fatura aberta" name="faturaAtual" opcional erro={campo(estado, 'faturaAtual')} />
      <Rodape pular="/boas-vindas?passo=5" pendente={pendente} rotulo="Adicionar cartão" />
    </form>
  );
}

'use client';

import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { Aviso } from '@/componentes/basicos';
import { Botao } from '@/componentes/botao';
import { CaixaDeMarcacao, CampoSelecao, CampoTexto, CampoValor } from '@/componentes/campos';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { textosDoValorInicial } from '../(app)/cartoes/formulario-de-cartao';
import type { EstadoDoFormulario } from '../(app)/resultado';
import { salvarCartao, salvarContaPrincipal, salvarContasFixas, salvarRenda } from './acoes';
import estilos from './boas-vindas.module.css';
import { CONTAS_SUGERIDAS } from './sugestoes';

interface ContaSimples {
  id: string;
  nome: string;
}

type Acao = (estado: EstadoDoFormulario, dados: FormData) => Promise<EstadoDoFormulario>;

/**
 * Estado de um passo. O React limpa o formulário depois de cada envio: os campos voltam com
 * o valor enviado (`valor`), e o select remonta com ele pela chave (`chave`), senão volta ao
 * valor com que foi montado.
 */
function usePasso(acao: Acao) {
  const [estado, enviar, pendente] = useActionState(acao, null);
  const recusado = estado !== null && !estado.ok;
  const ref = useFocoNoErro(estado, recusado);
  const valor = (nome: string) => (recusado ? estado.valores?.[nome] : undefined);
  return {
    estado,
    enviar,
    pendente,
    ref,
    valor,
    erro: (nome: string) => (recusado ? estado.campos?.[nome] : undefined),
    chave: (nome: string) => `${nome}:${valor(nome) ?? ''}`,
  };
}

function Erro({ estado }: { estado: EstadoDoFormulario }) {
  if (!estado || estado.ok) return null;
  return (
    <Aviso tom="alerta" papel="alert">
      {estado.erro ?? estado.campos?.formulario ?? 'Corrija os campos indicados abaixo.'}
    </Aviso>
  );
}

/** Volta ao passo anterior. O passo 1 não tem volta: a conta principal já foi criada nele. */
export function Voltar({ passo }: { passo: number }) {
  return (
    <Link href={`/boas-vindas?passo=${passo}` as never} className={estilos.voltar}>
      <ChevronLeft aria-hidden />
      Voltar
    </Link>
  );
}

function Rodape({ voltar, pular, pendente, rotulo }: { voltar?: number; pular?: string; pendente: boolean; rotulo: string }) {
  return (
    <div className={estilos.rodape}>
      {voltar && <Voltar passo={voltar} />}
      <div className={estilos.avancar}>
        {pular && (
          <Link href={pular as never} className={estilos.pular}>
            Pular este passo
          </Link>
        )}
        <Botao type="submit" pendente={pendente} rotuloPendente="Salvando…">
          {rotulo}
        </Botao>
      </div>
    </div>
  );
}

export function PassoDaConta() {
  const { estado, enviar, pendente, ref, valor, erro, chave } = usePasso(salvarContaPrincipal);
  return (
    <form ref={ref} action={enviar} className={estilos.formulario} noValidate>
      <Erro estado={estado} />
      <CampoTexto
        rotulo="Nome da conta"
        name="nome"
        opcional
        defaultValue={valor('nome')}
        placeholder="Ex.: Nubank, Itaú"
        maxLength={40}
        erro={erro('nome')}
        ajuda="Sem nome, a conta fica com o do tipo."
      />
      <CampoSelecao key={chave('tipo')} rotulo="Tipo" name="tipo" defaultValue={valor('tipo') ?? 'corrente'} erro={erro('tipo')}>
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
        erro={erro('saldo')}
        ajuda="O valor que aparece no app do banco agora. Se estiver no cheque especial, digite o sinal de menos."
      />
      <Rodape pendente={pendente} rotulo="Continuar" />
    </form>
  );
}

export function PassoDaRenda({ contas }: { contas: ContaSimples[] }) {
  const { estado, enviar, pendente, ref, valor, erro, chave } = usePasso(salvarRenda);
  return (
    <form ref={ref} action={enviar} className={estilos.formulario} noValidate>
      <Erro estado={estado} />
      <CampoTexto rotulo="Descrição" name="descricao" defaultValue={valor('descricao') ?? 'Salário'} maxLength={120} erro={erro('descricao')} />
      <div className={estilos.dupla}>
        <CampoValor rotulo="Valor líquido" name="valor" erro={erro('valor')} />
        <CampoTexto rotulo="Dia em que cai" name="dia" type="number" min={1} max={31} inputMode="numeric" defaultValue={valor('dia') ?? '5'} erro={erro('dia')} />
      </div>
      <CampoSelecao key={chave('contaId')} rotulo="Em qual conta" name="contaId" defaultValue={valor('contaId')} erro={erro('contaId')}>
        {contas.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </CampoSelecao>
      <CaixaDeMarcacao name="jaRecebi" rotulo="Já recebi o deste mês" defaultChecked={valor('jaRecebi') === 'on'} />
      <p className={estilos.nota}>
        O valor entra como receita prevista todo mês. Quando o dinheiro cair, é só marcar como recebido. Se o deste mês já caiu, ele já está no saldo e a
        previsão começa no mês que vem.
      </p>
      <Rodape pular="/boas-vindas?passo=3" pendente={pendente} rotulo="Continuar" />
    </form>
  );
}

export function PassoDasContasFixas({ contas }: { contas: ContaSimples[] }) {
  const { estado, enviar, pendente, ref, valor, erro, chave } = usePasso(salvarContasFixas);
  return (
    <form ref={ref} action={enviar} className={estilos.formulario} noValidate>
      <Erro estado={estado} />
      <p className={estilos.nota}>
        Preencha só as que você tem. Dá para editar e acrescentar outras depois. Se o vencimento deste mês já passou, a conta já saiu do saldo e entra a
        partir do mês que vem.
      </p>
      <div className={estilos.tabelaDeContas} role="group" aria-label="Contas fixas">
        {CONTAS_SUGERIDAS.map((c) => (
          <fieldset key={c.chave} className={estilos.linhaDaConta}>
            <legend>{c.descricao}</legend>
            <CampoValor rotulo="Valor" name={`${c.chave}-valor`} opcional erro={erro(`${c.chave}-valor`)} />
            <CampoTexto
              rotulo="Dia"
              name={`${c.chave}-dia`}
              type="number"
              min={1}
              max={31}
              inputMode="numeric"
              defaultValue={valor(`${c.chave}-dia`) ?? '10'}
              erro={erro(`${c.chave}-dia`)}
            />
          </fieldset>
        ))}
      </div>
      <CampoSelecao key={chave('contaId')} rotulo="Pagas com a conta" name="contaId" defaultValue={valor('contaId')} erro={erro('contaId')}>
        {contas.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </CampoSelecao>
      <Rodape voltar={2} pular="/boas-vindas?passo=4" pendente={pendente} rotulo="Continuar" />
    </form>
  );
}

export function PassoDoCartao({ hoje }: { hoje: string }) {
  const { estado, enviar, pendente, ref, valor, erro } = usePasso(salvarCartao);
  const [diaFechamento, setDiaFechamento] = useState('');
  const [diaVencimento, setDiaVencimento] = useState('');
  const valorInicial = textosDoValorInicial(diaFechamento, diaVencimento, hoje);
  return (
    <form ref={ref} action={enviar} className={estilos.formulario} noValidate>
      <Erro estado={estado} />
      <CampoTexto rotulo="Nome do cartão" name="nome" defaultValue={valor('nome')} placeholder="Ex.: Cartão do banco" maxLength={40} erro={erro('nome')} />
      <CampoValor rotulo="Limite total" name="limite" erro={erro('limite')} />
      <div className={estilos.dupla}>
        <CampoTexto
          rotulo="Melhor dia de compra"
          name="diaFechamento"
          type="number"
          min={1}
          max={31}
          inputMode="numeric"
          defaultValue={valor('diaFechamento')}
          onChange={(e) => setDiaFechamento(e.target.value)}
          erro={erro('diaFechamento')}
          ajuda="Aparece no app do banco. Compras a partir dele vão para a fatura seguinte."
        />
        <CampoTexto
          rotulo="Dia do vencimento"
          name="diaVencimento"
          type="number"
          min={1}
          max={31}
          inputMode="numeric"
          defaultValue={valor('diaVencimento')}
          onChange={(e) => setDiaVencimento(e.target.value)}
          erro={erro('diaVencimento')}
        />
      </div>
      <CampoValor rotulo={valorInicial.rotulo} name="faturaAtual" opcional erro={erro('faturaAtual')} ajuda={valorInicial.ajuda} />
      <Rodape voltar={3} pular="/boas-vindas?passo=5" pendente={pendente} rotulo="Adicionar cartão" />
    </form>
  );
}

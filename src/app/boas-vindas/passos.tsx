'use client';

import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Aviso } from '@/componentes/basicos';
import { Botao, classesDeBotao } from '@/componentes/botao';
import { CaixaDeMarcacao, CampoSelecao, CampoTexto, CampoValor } from '@/componentes/campos';
import { useFocoNoErro } from '@/componentes/foco-no-erro';
import { SituacaoDoCartao } from '../(app)/cartoes/situacao-do-cartao';
import type { EstadoDoFormulario } from '../(app)/resultado';
import { salvarCartao, salvarContaPrincipal, salvarContasFixas, salvarRenda } from './acoes';
import estilos from './boas-vindas.module.css';
import { inicioDaRenda } from './regras';
import { CONTAS_SUGERIDAS, type ContaSugerida } from './sugestoes';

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

function Rodape({ voltar, pular, pendente, rotulo }: { voltar?: number | undefined; pular?: string | undefined; pendente: boolean; rotulo: string }) {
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

export function PassoDaRenda({ contas, hoje }: { contas: ContaSimples[]; hoje: string }) {
  const { estado, enviar, pendente, ref, valor, erro, chave } = usePasso(salvarRenda);
  const [jaRecebi, setJaRecebi] = useState(valor('jaRecebi') === 'on');
  const [dia, setDia] = useState(Number(valor('dia')));
  // Sem a caixa, um dia que já passou cria o salário deste mês em atraso (inicioDaRenda): a pessoa precisa saber.
  const diaJaPassou = Number.isInteger(dia) && dia >= 1 && dia <= 31 && inicioDaRenda(hoje, dia, false) < hoje;
  return (
    <form ref={ref} action={enviar} className={estilos.formulario} noValidate>
      <Erro estado={estado} />
      <CampoTexto rotulo="Descrição" name="descricao" defaultValue={valor('descricao') ?? 'Salário'} maxLength={120} erro={erro('descricao')} />
      <div className={estilos.dupla}>
        <CampoValor rotulo="Quanto cai na conta" name="valor" erro={erro('valor')} />
        <CampoTexto
          rotulo="Dia em que cai"
          name="dia"
          type="number"
          min={1}
          max={31}
          inputMode="numeric"
          defaultValue={valor('dia')}
          onChange={(e) => setDia(Number(e.target.value))}
          erro={erro('dia')}
        />
      </div>
      <CampoSelecao key={chave('contaId')} rotulo="Em qual conta" name="contaId" defaultValue={valor('contaId')} erro={erro('contaId')}>
        {contas.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </CampoSelecao>
      {/* Não controlada: depois de um erro o React limpa o formulário e a caixa volta ao defaultChecked, que é o valor enviado. */}
      <CaixaDeMarcacao name="jaRecebi" rotulo="Já recebi o deste mês" defaultChecked={valor('jaRecebi') === 'on'} onChange={(e) => setJaRecebi(e.target.checked)} />
      {jaRecebi ? (
        <p className={estilos.nota}>O salário deste mês já está no saldo de hoje, então ele entra na projeção a partir do mês que vem.</p>
      ) : (
        diaJaPassou && <p className={estilos.nota}>O dia {dia} já passou. Sem a caixa marcada, o salário deste mês fica em atraso até você marcar como recebido.</p>
      )}
      <Rodape pular="/boas-vindas?passo=3" pendente={pendente} rotulo="Continuar" />
    </form>
  );
}

/**
 * Grade das contas de todo mês: valor e dia por linha, categoria automática. Também mora em Contas fixas, com o salário.
 * Nas boas-vindas o saldo acabou de ser digitado e já inclui o que venceu este mês; no app, não dá para supor isso.
 */
export function GradeDeContasFixas({
  contas,
  itens,
  acao,
  rotulo,
  voltar,
  pular,
  noApp = false,
}: {
  contas: ContaSimples[];
  itens: readonly ContaSugerida[];
  acao: Acao;
  rotulo: string;
  voltar?: number;
  pular?: string;
  noApp?: boolean;
}) {
  const { estado, enviar, pendente, ref, valor, erro, chave } = usePasso(acao);
  const comRenda = itens.some((c) => c.tipo === 'receita');
  return (
    <form ref={ref} action={enviar} className={estilos.formulario} noValidate>
      <Erro estado={estado} />
      <p className={estilos.nota}>
        Preencha só as que você tem. A categoria vem escolhida, e tudo pode ser editado depois.{' '}
        {noApp ? (
          <>
            Se o dia deste mês já passou, a conta entra a partir do mês que vem. Se ainda falta pagar ou receber a deste mês, registre em{' '}
            <Link href="/lancamentos/novo">Novo lançamento</Link>.
          </>
        ) : (
          'Se o dia deste mês já passou, a conta entra a partir do mês que vem, porque a deste mês já está no saldo de hoje. Se você pagou antes do dia, marque Já paga.'
        )}
      </p>
      {/* Antes das linhas: no fim, quem preenche tudo e não repara grava as contas na conta errada. */}
      <CampoSelecao key={chave('contaId')} rotulo={comRenda ? 'Em qual conta' : 'Pagas com a conta'} name="contaId" defaultValue={valor('contaId')} erro={erro('contaId')}>
        {contas.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </CampoSelecao>
      <div className={estilos.tabelaDeContas} role="group" aria-label="Contas fixas">
        {itens.map((c) => (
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
              defaultValue={valor(`${c.chave}-dia`)}
              erro={erro(`${c.chave}-dia`)}
            />
            {/* Só nas boas-vindas: o saldo acabou de ser digitado e já inclui o que foi pago antes do vencimento. */}
            {!noApp && (
              <label className={estilos.paga}>
                <span>Já paga</span>
                <input type="checkbox" name={`${c.chave}-paga`} defaultChecked={valor(`${c.chave}-paga`) === 'on'} />
              </label>
            )}
          </fieldset>
        ))}
      </div>
      <Rodape voltar={voltar} pular={pular} pendente={pendente} rotulo={rotulo} />
    </form>
  );
}

export function PassoDasContasFixas({ contas }: { contas: ContaSimples[] }) {
  return <GradeDeContasFixas contas={contas} itens={CONTAS_SUGERIDAS} acao={salvarContasFixas} rotulo="Continuar" voltar={2} pular="/boas-vindas?passo=4" />;
}

/** Primeiro a pergunta; o formulário só para quem usa cartão. Quem já cadastrou um vê o formulário para outro. */
export function PassoDoCartao({ hoje, temCartao }: { hoje: string; temCartao: boolean }) {
  const { estado, enviar, pendente, ref, valor, erro } = usePasso(salvarCartao);
  const [diaFechamento, setDiaFechamento] = useState('');
  const [diaVencimento, setDiaVencimento] = useState('');
  const [usaCartao, setUsaCartao] = useState(temCartao);
  const [limite, setLimite] = useState<number | null>(null);
  const nome = useRef<HTMLInputElement>(null);
  if (!usaCartao) {
    return (
      <div className={estilos.formulario}>
        <fieldset className={estilos.pergunta}>
          <legend>Você usa cartão de crédito?</legend>
          <div className={estilos.respostas}>
            <Botao
              variante="secundario"
              onClick={() => {
                // O botão some: o foco vai para o primeiro campo, e não para o começo da página.
                flushSync(() => setUsaCartao(true));
                nome.current?.focus();
              }}
            >
              Sim
            </Botao>
            <Link href="/boas-vindas?passo=5" className={classesDeBotao({ variante: 'secundario' })}>
              Não uso
            </Link>
          </div>
        </fieldset>
        <div className={estilos.rodape}>
          <Voltar passo={3} />
        </div>
      </div>
    );
  }
  return (
    <form ref={ref} action={enviar} className={estilos.formulario} noValidate>
      <Erro estado={estado} />
      <CampoTexto ref={nome} rotulo="Nome do cartão" name="nome" defaultValue={valor('nome')} placeholder="Ex.: Cartão do banco" maxLength={40} erro={erro('nome')} />
      <CampoValor rotulo="Limite total" name="limite" erro={erro('limite')} aoMudar={setLimite} />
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
      <SituacaoDoCartao diaFechamento={diaFechamento} diaVencimento={diaVencimento} limite={limite} hoje={hoje} anterior={valor} erro={erro} />
      <Rodape voltar={3} pular="/boas-vindas?passo=5" pendente={pendente} rotulo="Adicionar cartão" />
    </form>
  );
}

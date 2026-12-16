'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Botao } from '@/componentes/botao';
import { CampoTexto, CampoValor, GrupoDeOpcoes } from '@/componentes/campos';
import estilosDosCampos from '@/componentes/campos.module.css';
import { Valor } from '@/componentes/valor';
import { type CicloDoCartao, cicloEhValido, datasDaFatura, faturaAtual, parcelasQueFaltam, ultimaFaturaFechada } from '@/dominio/cartao';
import { formatarDataCurta, formatarMes, mesDaData } from '@/dominio/datas';
import estilos from './situacao-do-cartao.module.css';

type Fechada = 'paga' | 'parte' | 'aberta';
type Leitura = (campo: string) => string | undefined;

const NUMERO = { type: 'number', min: 1, max: 480, inputMode: 'numeric' } as const;

/** Parcelas que faltam numa linha: da atual ao total, contando as duas. Zero enquanto os números não fecham. */
function quantasFaltam(parcela: number, total: number): number {
  return Number.isInteger(parcela) && Number.isInteger(total) && parcela >= 1 && parcela <= total ? total - parcela + 1 : 0;
}

/**
 * Campos de uma compra parcelada antiga, iguais no cadastro do cartão e no cartão já cadastrado. A
 * parcela é a que o banco mostra na fatura atual ("5 de 10"), copiada como está. `aoMudar` recebe o
 * que a compra ainda ocupa do limite, para o resumo do cadastro.
 */
export function CamposDaCompraParcelada({
  prefixo = '',
  ciclo,
  hoje,
  anterior,
  erro,
  aoMudar,
}: {
  prefixo?: string;
  ciclo: CicloDoCartao;
  hoje: string;
  anterior: Leitura;
  erro: Leitura;
  aoMudar?: (restante: number) => void;
}) {
  const [valor, setValor] = useState<number | null>(null);
  const [parcela, setParcela] = useState(Number(anterior(`${prefixo}parcela`)));
  const [total, setTotal] = useState(Number(anterior(`${prefixo}total`)));
  const faltam = quantasFaltam(parcela, total);
  const avisar = (v: number | null, p: number, t: number) => aoMudar?.((v ?? 0) * quantasFaltam(p, t));
  const vencimentoDaAtual = formatarDataCurta(datasDaFatura(ciclo, faturaAtual(ciclo, hoje)).vencimento, hoje);
  const ultima = faltam > 0 ? parcelasQueFaltam(ciclo, hoje, { parcela, totalDeParcelas: total }).at(-1)!.fatura : null;
  return (
    <>
      <CampoTexto
        rotulo="Descrição"
        name={`${prefixo}descricao`}
        maxLength={120}
        placeholder="Ex.: Geladeira"
        defaultValue={anterior(`${prefixo}descricao`)}
        erro={erro(`${prefixo}descricao`)}
      />
      <CampoValor
        rotulo="Valor da parcela"
        name={`${prefixo}valor`}
        erro={erro(`${prefixo}valor`)}
        aoMudar={(v) => {
          setValor(v);
          avisar(v, parcela, total);
        }}
      />
      <div className={estilos.dupla}>
        <CampoTexto
          rotulo="Parcela atual"
          name={`${prefixo}parcela`}
          {...NUMERO}
          defaultValue={anterior(`${prefixo}parcela`)}
          onChange={(e) => {
            setParcela(Number(e.target.value));
            avisar(valor, Number(e.target.value), total);
          }}
          erro={erro(`${prefixo}parcela`)}
        />
        <CampoTexto
          rotulo="Total de parcelas"
          name={`${prefixo}total`}
          {...NUMERO}
          defaultValue={anterior(`${prefixo}total`)}
          onChange={(e) => {
            setTotal(Number(e.target.value));
            avisar(valor, parcela, Number(e.target.value));
          }}
          erro={erro(`${prefixo}total`)}
        />
      </div>
      <p className={estilos.nota}>
        {ultima
          ? `${faltam === 1 ? 'Falta 1 parcela, na fatura' : `Faltam ${faltam} parcelas, da fatura`} que vence em ${vencimentoDaAtual}${
              faltam === 1 ? '' : ` até a de ${formatarMes(mesDaData(ultima))}`
            }.`
          : `Como o banco mostra na fatura que vence em ${vencimentoDaAtual}: na parcela 5 de 10, faltam 6.`}
      </p>
    </>
  );
}

/**
 * Como o cartão está hoje, no cadastro (página Novo cartão e boas-vindas): a última fatura fechada, os
 * gastos da que está aberta e as compras parceladas antigas. Quem já pagou a fechada não informa nada:
 * o pagamento já saiu do saldo da conta. No fim, o limite disponível que resulta, para conferir com o banco.
 */
export function SituacaoDoCartao({
  diaFechamento,
  diaVencimento,
  ...resto
}: {
  diaFechamento: string;
  diaVencimento: string;
  limite: number | null;
  hoje: string;
  anterior: Leitura;
  erro: Leitura;
}) {
  const ciclo = { diaFechamento: Number(diaFechamento), diaVencimento: Number(diaVencimento) };
  // Sem os dois dias não há datas para perguntar. Ao apagar um dia, as perguntas saem e voltam vazias, com o resumo junto.
  if (!cicloEhValido(ciclo)) {
    return <p className={estilos.nota}>Com os dois dias preenchidos, aparecem as perguntas sobre a fatura de agora.</p>;
  }
  return <Perguntas ciclo={ciclo} {...resto} />;
}

function Perguntas({ ciclo, limite, hoje, anterior, erro }: { ciclo: CicloDoCartao; limite: number | null; hoje: string; anterior: Leitura; erro: Leitura }) {
  const [fechada, setFechada] = useState<Fechada>((anterior('faturaFechada') as Fechada | undefined) ?? 'paga');
  const [faltaPagar, setFaltaPagar] = useState<number | null>(null);
  const [gastos, setGastos] = useState<number | null>(null);
  // Cada linha guarda a chave do nome dos campos (não muda ao remover outra) e o que ocupa do limite.
  const [parceladas, setParceladas] = useState<{ chave: number; restante: number }[]>([]);
  const grupo = useRef<HTMLDivElement>(null);
  const data = (d: string) => formatarDataCurta(d, hoje);
  const datasDaFechada = datasDaFatura(ciclo, ultimaFaturaFechada(ciclo, hoje));
  const vencimentoDaAtual = datasDaFatura(ciclo, faturaAtual(ciclo, hoje)).vencimento;
  const venceu = datasDaFechada.vencimento < hoje;
  const pergunta = `Fatura que fechou em ${data(datasDaFechada.fechamento)} e ${venceu ? 'venceu' : 'vence'} em ${data(datasDaFechada.vencimento)}`;
  const aPagar = (fechada === 'paga' ? 0 : (faltaPagar ?? 0)) + (gastos ?? 0) + parceladas.reduce((total, p) => total + p.restante, 0);
  const proximaChave = Math.max(-1, ...parceladas.map((p) => p.chave)) + 1;
  // Ao adicionar, o foco vai para a descrição da linha nova; ao remover, para o botão de adicionar.
  const adicionar = () => {
    flushSync(() => setParceladas((atuais) => [...atuais, { chave: proximaChave, restante: 0 }]));
    grupo.current?.querySelector<HTMLInputElement>(`[name="parcelada-${proximaChave}-descricao"]`)?.focus();
  };
  const remover = (chave: number) => {
    flushSync(() => setParceladas((atuais) => atuais.filter((p) => p.chave !== chave)));
    grupo.current?.querySelector<HTMLButtonElement>('[data-adicionar]')?.focus();
  };

  return (
    <>
      <div className={estilosDosCampos.campo}>
        {/* O leitor de tela ouve a legenda do grupo; este rótulo é para quem vê. */}
        <span className={estilosDosCampos.rotulo} aria-hidden>
          {pergunta}
        </span>
        <GrupoDeOpcoes<Fechada>
          legenda={pergunta}
          name="faturaFechada"
          valor={fechada}
          aoMudar={(escolha) => {
            setFechada(escolha);
            // O campo some em "Já paguei" e volta vazio: o resumo não pode guardar o valor antigo.
            if (escolha === 'paga') setFaltaPagar(null);
          }}
          opcoes={[
            { valor: 'paga', rotulo: 'Já paguei' },
            { valor: 'parte', rotulo: 'Paguei uma parte' },
            { valor: 'aberta', rotulo: 'Ainda não paguei' },
          ]}
        />
        {fechada === 'paga' && <p className={estilosDosCampos.ajuda}>O pagamento já saiu do saldo da sua conta, então nada é lançado.</p>}
      </div>
      {fechada !== 'paga' && (
        <CampoValor
          // Trocar entre "uma parte" e "não paguei" muda o rótulo, mas o valor digitado fica.
          rotulo={fechada === 'parte' ? 'Quanto falta pagar' : 'Valor da fatura'}
          name="faltaPagar"
          erro={erro('faltaPagar')}
          ajuda={venceu ? 'Entra como fatura vencida, a pagar.' : `Entra como fatura a pagar em ${data(datasDaFechada.vencimento)}.`}
          aoMudar={setFaltaPagar}
        />
      )}
      <CampoValor
        rotulo={`Gastos desde ${data(datasDaFechada.fechamento)}`}
        name="gastosDaAtual"
        opcional
        erro={erro('gastosDaAtual')}
        ajuda={`Compras que vão para a fatura que vence em ${data(vencimentoDaAtual)}, a que está aberta no app do banco. Não conte as parcelas de compras antigas: elas vão logo abaixo.`}
        aoMudar={setGastos}
      />

      <div ref={grupo} className={estilos.parceladas}>
        <p className={estilosDosCampos.rotulo}>
          Compras parceladas que ainda estão sendo pagas<span className={estilosDosCampos.opcional}> (opcional)</span>
        </p>
        {parceladas.map(({ chave }, i) => (
          <fieldset key={chave} className={estilos.parcelada}>
            <legend className="so-leitor">Compra parcelada {i + 1}</legend>
            <CamposDaCompraParcelada
              prefixo={`parcelada-${chave}-`}
              ciclo={ciclo}
              hoje={hoje}
              anterior={anterior}
              erro={erro}
              aoMudar={(restante) => setParceladas((atuais) => atuais.map((p) => (p.chave === chave ? { chave, restante } : p)))}
            />
            <Botao variante="fantasma" pequeno onClick={() => remover(chave)}>
              <Trash2 aria-hidden />
              Remover<span className="so-leitor"> compra parcelada {i + 1}</span>
            </Botao>
          </fieldset>
        ))}
        <Botao variante="secundario" pequeno onClick={adicionar} data-adicionar>
          <Plus aria-hidden />
          Adicionar compra parcelada
        </Botao>
      </div>

      {limite !== null && limite > 0 && (
        <div className={estilos.resumo}>
          <p>
            Limite disponível:{' '}
            <strong>
              <Valor centavos={limite - aPagar} />
            </strong>
          </p>
          <p className={estilos.nota}>O limite total menos o que falta pagar. Confira com o app do banco.</p>
        </div>
      )}
    </>
  );
}

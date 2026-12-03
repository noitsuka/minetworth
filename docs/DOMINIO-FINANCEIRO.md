# Domínio financeiro

Regras de cálculo da MiNetworth e onde cada uma é garantida. As fontes das regras brasileiras (cartão, 13º, OFX, LGPD) estão em [PESQUISA-DOMINIO.md](PESQUISA-DOMINIO.md).

## Dinheiro

- Valores são inteiros em centavos (`bigint` no banco, `number` no TypeScript). Nenhum cálculo monetário passa por ponto flutuante; a formatação usa o texto decimal exato (`"1234.56"`), que o `Intl.NumberFormat` aceita sem converter para float.
- Maior valor de um lançamento: R$ 999.999.999,99 (CHECK no banco e validação na entrada).
- Divisão em parcelas: a sobra de centavos vai para a primeira parcela (R$ 100,00 em 3x = 33,34 + 33,33 + 33,33), como fazem as adquirentes. Teste de propriedade garante que as parcelas somam exatamente o total.

Código: `src/dominio/dinheiro.ts`.

## Datas

- Vencimentos, faturas e séries usam datas civis (`AAAA-MM-DD`), sem hora nem fuso. O servidor roda em UTC; "hoje" é calculado no fuso do usuário (padrão America/Sao_Paulo), para uma conta não virar "vencida" às 21h por causa do UTC.
- Somar meses mantém o dia e usa o último dia do mês quando ele não existe (31/01 + 1 mês = 28/02 ou 29/02). Séries guardam o dia âncora: uma conta do dia 31 volta ao 31 em março.

Código: `src/dominio/datas.ts`, testado com anos bissextos, viradas de ano e propriedades (somar e subtrair dias são inversas; somar n meses avança exatamente n meses).

## Livro de lançamentos

O saldo de uma conta é a soma dos lançamentos efetivados até hoje. Não há coluna de saldo; corrigir ou excluir um lançamento corrige o saldo, e o saldo sempre pode ser reconciliado somando o livro.

| Tipo | Sinal | Categoria | Conta como receita/despesa |
| --- | --- | --- | --- |
| Receita | positivo | obrigatória | sim |
| Despesa | negativo (estorno: positivo, ligado à original) | obrigatória | sim |
| Transferência | uma perna negativa e outra positiva | não tem | não |
| Ajuste | qualquer | não tem | não |

Invariantes garantidas no banco (CHECK e gatilho), além da validação na aplicação:

1. Receita é sempre positiva; despesa é negativa, exceto o estorno, que aponta para a despesa original.
2. Receita e despesa têm categoria; transferência e ajuste não.
3. Toda transferência tem exatamente duas linhas, em contas diferentes, somando zero. Um gatilho adiado (`verificar_transferencia`) recusa a transação inteira se isso não valer, inclusive ao apagar só uma perna.
4. Parcela k de n: `1 ≤ k ≤ n ≤ 480`, e os três campos andam juntos.
5. Uma ocorrência de série existe uma vez por data prevista (`UNIQUE (recorrencia_id, data_prevista)`).
6. Nenhum lançamento aponta para conta, categoria, série ou dívida de outro usuário (chaves estrangeiras compostas com `usuario_id`).

**Ajuste** existe para duas situações: o saldo inicial de uma conta e acertar o saldo com o extrato. Nenhum dos dois é receita ou despesa.

**Efetivado** separa o que já aconteceu do que está previsto. Só efetivados entram no saldo; pendentes entram na projeção.

## Cartão de crédito

- O cartão é uma conta. Compra é despesa nessa conta; o saldo negativo do cartão é a dívida com o emissor.
- Cada compra no cartão é marcada com a **fatura**, identificada pelo mês do vencimento (guardado como o dia 1 desse mês).
- O cartão guarda o **melhor dia de compra** (o dia mostrado no app do banco) e o dia do vencimento. Compra feita no melhor dia de compra ou depois entra na fatura seguinte. Quando o mês não tem o dia (31 em abril), vale o último dia do mês. Entre fechamento e vencimento é preciso haver ao menos 4 dias, para as datas nunca coincidirem em fevereiro.
- A pessoa pode mover uma compra para a fatura anterior ou para as duas seguintes, como o banco às vezes faz.
- **Parcelas** caem em faturas seguidas, calculadas a partir da fatura da primeira parcela (e não da data de cada parcela), para o ajuste de dia em meses curtos não pular uma fatura. Todas ocupam o limite desde a compra.
- **Pagar a fatura** é uma transferência da conta para o cartão. Por isso o gasto não conta duas vezes: a despesa é a compra (pela data da compra); o pagamento só move dinheiro.
- **Pagamento parcial** deixa saldo na fatura, que fica "vencida" depois do vencimento. "Levar o saldo para a próxima fatura" cria dois ajustes que se anulam na dívida total. Juros e encargos o usuário lança como despesa, com o valor que o banco cobrou; o app não inventa juros.
- **Estorno** é uma despesa positiva na mesma categoria, ligada à compra original, que continua no histórico. A soma dos estornos não passa do valor da compra.
- **Cancelar parcelas futuras** remove só as parcelas de faturas ainda abertas; as de faturas fechadas pedem estorno.
- Limite usado = dívida total efetivada (inclui parcelas futuras de compras já feitas). Limite disponível = limite − usado.

Situação da fatura: aberta (antes do fechamento), fechada (depois do fechamento, com saldo, antes do vencimento), vencida (depois do vencimento, com saldo) ou paga (saldo zero ou negativo).

Código: `src/dominio/cartao.ts` (propriedade testada: toda compra fica entre o fechamento anterior e o fechamento da sua fatura) e `src/servidor/casos-de-uso/cartoes.ts`.

## Séries recorrentes (contas fixas)

- A regra fica na tabela `recorrencia`; as ocorrências existem como lançamentos pendentes até 12 meses à frente.
- Na criação, só nascem ocorrências do mês atual em diante: o passado vem dos lançamentos reais.
- Uma rotina diária (no primeiro acesso de cada dia) estende o horizonte, efetiva cobranças de cartão cuja data chegou (assinaturas) e débitos automáticos vencidos. É idempotente.
- `gerada_ate` marca até onde a série foi gerada: excluir uma ocorrência ("pular este mês") não faz ela voltar.
- Editar a série vale de hoje em diante. Pagos não mudam. Mudança de regra (frequência, início, fim, conta) recria as pendentes futuras; mudança de valor ou descrição as atualiza no lugar.
- Pausar remove as pendentes futuras (as atrasadas continuam devidas); encerrar define a data final; excluir mantém o que foi pago, desligado da série.
- Custo mensal e anual equivalentes: séries mensais e maiores são exatas; semanais e quinzenais usam ano de 365 dias e são marcadas como aproximadas.

## Projeção e "livre para gastar"

A projeção parte do saldo de hoje nas **contas do dia a dia** (todas exceto investimentos e cartões) e aplica, em ordem de data:

- lançamentos pendentes dessas contas (atrasados entram como hoje);
- lançamentos efetivados com data futura;
- o saldo em aberto de cada fatura, no dia do vencimento;
- transferências para fora das contas do dia a dia (para investimento ou para pagar cartão). Transferência entre duas contas do dia a dia não muda o total e fica de fora.

Compras no cartão nunca entram uma a uma: chegam ao caixa pela fatura.

O saldo considerado é o do **fim de cada dia**: salário e boleto no mesmo dia não geram alerta de saldo negativo.

**Livre para gastar até o fim do mês** = menor saldo projetado entre hoje e o último dia do mês − valor reservado em metas. Um gasto de hoje baixa todos os saldos futuros pelo mesmo valor, então o limite é o dia mais apertado. Subtrair todas as contas do mês do saldo de hoje daria negativo todo início de mês, antes do salário, mesmo quando o salário cai antes dos vencimentos.

Certeza de cada movimento: **confirmado** (já aconteceu ou já foi cobrado), **previsto** (cadastrado para o futuro) e **simulado** (hipótese do simulador). Uma fatura com assinaturas ainda não cobradas é marcada como prevista.

Código: `src/dominio/projecao.ts`, `src/servidor/casos-de-uso/projecao.ts` e `painel.ts`.

## Simulador "E se…?"

Cada hipótese transforma a lista de movimentos e a projeção é refeita no navegador, com as mesmas funções do servidor. Nada é gravado. Hipóteses: gasto ou receita numa data; compra parcelada num cartão (cada parcela no vencimento da sua fatura); cancelar uma conta fixa (no cartão, o valor volta à fatura de cada mês); adiar um movimento previsto. O resultado compara saldo final, menor saldo e primeiro dia negativo. Para registrar de verdade, o simulador abre o formulário normal já preenchido.

## Metas, orçamentos e dívidas

- **Metas** separam dinheiro sem tirá-lo das contas. Aporte e retirada não são receita nem despesa; o total reservado sai do "livre para gastar". Aporte mensal necessário = o que falta ÷ meses até a data-alvo, contando o atual.
- **Orçamento** por categoria vale do mês de início em diante até outra definição; "só este mês" grava também o mês seguinte com o valor anterior. Gasto = despesas efetivadas da categoria no mês, em qualquer conta ou cartão, líquidas de estornos. Atenção a partir de 80%; ritmo projeta o gasto do mês corrente pela média diária.
- **Dívidas** podem ter cronograma (parcelas como despesas pendentes ligadas à dívida) ou não. O saldo devedor mostra de onde veio: quitada, informado pelo credor (menos os pagamentos depois da informação), soma das parcelas em aberto, ou valor original menos pagamentos. Encargos são texto informado, sem cálculo de juros.

## Relatórios: competência e caixa

- **Pela data da compra (competência):** despesas na data de cada lançamento, inclusive no cartão, cada parcela no seu mês, estornos abatendo na data deles.
- **Pelo que saiu da conta (caixa):** o que deixou as contas do dia a dia, isto é, despesas pagas em conta e pagamentos de fatura.

Cada tela diz qual dos dois está mostrando. Os dois nunca são somados.

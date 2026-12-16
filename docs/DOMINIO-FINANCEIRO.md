# Domínio financeiro

Regras de cálculo da MiNetworth e onde cada uma é garantida.

## Dinheiro

- Valores são inteiros em centavos (`bigint` no banco, `number` no TypeScript). Nenhum cálculo monetário passa por ponto flutuante; a formatação usa o texto decimal exato (`"1234.56"`), que o `Intl.NumberFormat` aceita sem converter para float.
- Maior valor de um lançamento: R$ 999.999.999,99 (CHECK no banco e validação na entrada).
- Divisão em parcelas: a sobra de centavos vai para a primeira parcela (R$ 100,00 em 3x = 33,34 + 33,33 + 33,33), como fazem as adquirentes. Teste de propriedade garante que as parcelas somam exatamente o total.

Código: `src/dominio/dinheiro.ts`.

## Datas

- Vencimentos, faturas e séries usam datas civis (`AAAA-MM-DD`), sem hora nem fuso. O servidor roda em UTC; "hoje" é calculado no fuso do usuário (padrão America/Sao_Paulo), para uma conta não virar "vencida" às 21h por causa do UTC.
- Somar meses mantém o dia e usa o último dia do mês quando ele não existe (31/01 + 1 mês = 28/02 ou 29/02). Séries calculam cada data a partir do início e do dia da série, nunca da ocorrência anterior: uma conta do dia 31 cai em 28/02 e volta ao 31 em março.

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

O ajuste mexe no saldo sem ser receita nem despesa. Serve para o saldo inicial de uma conta, a situação do cartão no cadastro (fatura fechada, gastos da aberta e compras parceladas antigas), a correção do valor de uma fatura, o acerto com o extrato e o saldo levado de uma fatura para a seguinte.

Efetivado separa o que já aconteceu do que está previsto. Só efetivados com data até hoje entram no saldo; pendentes entram na projeção. Na lista de lançamentos, pendente é o que não foi efetivado e não está numa fatura: compra no cartão é paga pela fatura, não uma a uma.

## Arquivar e excluir contas

- Arquivada, a conta sai da projeção, do painel e dos formulários, e não recebe lançamentos novos. Por isso só se arquiva conta com saldo zero, cartão sem nada a pagar (parcelas futuras incluídas) e sem crédito (de pagamento a mais ou de estorno), sem conta fixa ativa e sem lançamento pendente. A recusa diz qual dessas condições falta e o que fazer, sem mostrar valores, porque aparece mesmo com os valores ocultos. O crédito do cartão se usa em compras ou se devolve para uma conta em "Devolver crédito", na página do cartão. No cartão, o pendente é compra ou pagamento com data futura: espera-se a data, exclui-se ou muda-se a data, porque compra no cartão não é marcada como paga.
- Na conta, o saldo conferido é o de hoje, o mesmo da tela; um lançamento efetivado com data futura conta como pendente, porque ainda entra na projeção. No cartão, a conferência soma todos os efetivados, porque as parcelas futuras nascem efetivadas com data futura e são dívida.
- Excluir apaga a conta e todos os lançamentos dela, com os estornos. Transferências com outras contas impedem a exclusão, porque apagar uma perna mudaria o saldo da outra conta; nesse caso, o caminho é arquivar. Um estorno de compra desta conta lançado em outra conta também impede.
- Uma meta guardada na conta, ativa ou não, também impede a exclusão: sem conta, a meta passaria a contar como guardada no dia a dia e a descontar do livre para gastar. A recusa nomeia a meta.
- As contas fixas da conta excluída saem junto. Se uma delas mudou de conta antes, as ocorrências que ficaram na conta anterior continuam lá, desligadas da série.

Código: `src/servidor/casos-de-uso/contas.ts`.

## Cartão de crédito

- O cartão é uma conta. Compra é despesa nessa conta; o saldo negativo do cartão é a dívida com o emissor. Receita não entra no cartão: crédito na fatura é estorno de uma compra.
- Cada compra no cartão é marcada com a **fatura**, identificada pelo mês do vencimento (guardado como o dia 1 desse mês).
- O cartão guarda o **melhor dia de compra** (o dia mostrado no app do banco) e o dia do vencimento. Compra feita no melhor dia de compra ou depois entra na fatura seguinte. Quando o mês não tem o dia (31 em abril), vale o último dia do mês. Entre fechamento e vencimento é preciso haver ao menos 4 dias, para as datas nunca coincidirem em fevereiro.
- A pessoa pode mover uma compra para a fatura anterior ou para as duas seguintes, como o banco às vezes faz. A fatura escolhida vale enquanto a data e o cartão da compra ficam os mesmos: mudar um dos dois recalcula a fatura pela nova data, mesmo que o formulário reenvie a antiga. Compra parcelada não muda de cartão.
- Parcelas caem em faturas seguidas, calculadas a partir da fatura da primeira parcela (e não da data de cada parcela), para o ajuste de dia em meses curtos não pular uma fatura. Todas ocupam o limite desde a compra: nascem efetivadas, cada uma com a data do seu mês. Compra com data futura nasce pendente, e a rotina diária a efetiva, com todas as parcelas, quando a data chega.
- O cadastro do cartão registra a situação de hoje, sem reconstruir histórico. Tudo entra como ajuste com data de hoje (compras de antes do app, que ocupam o limite e chegam às faturas, mas não são gasto de mês nenhum nos relatórios):
  - Última fatura fechada (a anterior à atual): "Já paguei" (padrão) não grava nada, porque o pagamento já saiu do saldo informado da conta; registrá-lo tiraria o dinheiro duas vezes. "Paguei uma parte" e "Ainda não paguei" gravam o que falta nessa fatura, que fica fechada ou vencida conforme o vencimento. Pagamento feito depois, no app, é transferência, como qualquer pagamento de fatura.
  - Gastos desde o fechamento: um ajuste na fatura atual.
  - Compra parcelada antiga ("parcela 5 de 10", como o banco mostra na fatura atual): as parcelas 5 a 10 entram uma por fatura, a partir da atual, ligadas por um parcelamento, com a data de hoje mais um mês a cada uma. As já cobradas não entram. "Cancelar parcelas futuras" e "Excluir todas as parcelas" valem para elas, e a edição trata o valor como o de uma parcela. Num cartão já cadastrado, entram por "Compra parcelada antiga", na página do cartão.
- A lista de faturas sempre traz a atual e a última fechada, mesmo vazias. "Corrigir valor", na página do cartão, acerta o que falta pagar numa delas (ou numa anterior) com o valor do banco: a diferença entra como ajuste na fatura, sem pagamento e sem mexer no saldo das contas. A fatura futura não se corrige.
- Pagar a fatura é uma transferência da conta para o cartão. Por isso o gasto não conta duas vezes: a despesa é a compra (pela data da compra); o pagamento só move dinheiro. Pagamento com data futura fica agendado e é efetivado quando a data chega. Transferir para um cartão pelo formulário de lançamento paga a fatura mais antiga que já fechou e tem saldo (fechada ou vencida) ou, se não houver, a atual.
- Só a fatura atual (a que recebe as compras de hoje) e as anteriores com saldo podem ser pagas. As seguintes ficam como futuras, sem "Pagar fatura" nem "Levar saldo"; quem quer adiantar paga a mais na atual, e o crédito passa adiante.
- O crédito de uma fatura (pagamento a mais ou estorno maior que o total) abate a fatura seguinte, como no banco. A fatura que passou o crédito fica com saldo zero; só a última fatura fica negativa, com o crédito que sobrou (a atual, se nenhuma fatura seguinte tem lançamentos).
- Quando o banco devolve o crédito que sobrou (ao cancelar o cartão, por exemplo), a pessoa registra em "Devolver crédito", na página do cartão. É uma transferência do cartão para uma conta ativa que não é cartão, com data até hoje. A perna do cartão entra na fatura atual, e o valor vai até o crédito que chegou a ela, sem passar do crédito do cartão (a soma de todos os efetivados, como no arquivamento). Assim a devolução não deixa a fatura atual devida. O crédito de um estorno lançado numa fatura futura só pode ser devolvido quando ela abrir. Na fatura, a devolução aparece como "Crédito devolvido", separada do que foi pago. É a única transferência que sai de um cartão. Não é editada, porque o formulário de transferência só oferece contas como origem e moveria a perna do cartão: para corrigir, exclui-se e registra-se de novo.
- Pagamento parcial deixa saldo na fatura, que fica "vencida" depois do vencimento. "Levar o saldo para a próxima fatura", só em fatura fechada ou vencida, cria dois ajustes que se anulam na dívida total. Juros e encargos o usuário lança como despesa, com o valor que o banco cobrou; o app não inventa juros.
- Estorno de compra no cartão entra na fatura da data do estorno. As regras gerais estão em [Estorno](#estorno).
- Cancelar parcelas futuras remove as parcelas da fatura atual e das futuras, com os estornos delas; as de faturas já fechadas ficam e pedem estorno. Num parcelamento em conta, saem as parcelas pendentes de hoje em diante.
- Limite usado = dívida total efetivada (inclui parcelas futuras de compras já feitas). Limite disponível = limite − usado. O limite usado é também o "Total a pagar" do cartão na tela de contas. Com limite usado zero e saldo positivo, a tela de contas mostra o crédito no cartão.

Situação da fatura: futura (depois da atual), aberta (a atual), fechada (anterior à atual, com saldo, antes do vencimento), vencida (anterior, com saldo, depois do vencimento) ou paga (anterior, com saldo zero ou negativo).

Código: `src/dominio/cartao.ts` (propriedade testada: toda compra fica entre o fechamento anterior e o fechamento da sua fatura) e `src/servidor/casos-de-uso/cartoes.ts`.

## Estorno

- Estorno é uma despesa com valor positivo, na mesma categoria e na mesma conta da compra, ligada a ela. A compra continua no histórico; relatórios e orçamentos mostram o gasto líquido.
- Só recebe estorno despesa já paga ou compra no cartão já feita, inclusive a parcela de uma fatura futura. Despesa em conta ainda pendente não recebe, nem compra com data futura, mesmo efetivada (a compra no cartão editada para uma data futura continua efetivada): o estorno entraria no saldo na hora e criaria dinheiro que não existe. Nesse caso, corrige-se o valor ou exclui-se a despesa.
- Fora de um parcelamento, o estorno não tem data anterior à da compra. A parcela de um parcelamento tem a data do seu mês e pode ser estornada antes dela; o estorno entra na fatura da data dele.
- A edição segue as mesmas datas: fora de um parcelamento, a compra com estorno não vai para depois de hoje nem para depois do primeiro estorno, e o estorno não vai para antes da compra. Para isso, exclui-se o estorno antes.
- A soma dos estornos não passa do valor da compra. Editar um estorno respeita esse teto, e editar a compra não deixa o valor dela abaixo dos estornos já lançados (com "esta e as próximas", vale para cada parcela).
- Despesa paga com estorno não volta a pendente, porque o estorno continuaria no saldo. É preciso excluir o estorno antes.
- Compra com estorno não muda de conta, e o estorno também não: separados, o crédito ficaria onde a compra não está.
- Excluir a compra exclui os estornos dela. O mesmo vale para as parcelas canceladas e para as ocorrências que saem ao pausar, encerrar, mudar a regra ou excluir uma conta fixa.
- Estorno não pode ser duplicado: a cópia seria uma despesa negativa solta. Para outro estorno, usa-se "Estornar" na compra.

## Edição de lançamentos

- A data muda só a linha editada. Em compra parcelada, "esta e as próximas" leva descrição, categoria, valor, observações e etiquetas às parcelas seguintes; as anteriores ficam como estavam. Parcelas não mudam de conta.
- Na transferência, as duas pernas mudam juntas. Origem e destino podem mudar, desde que sejam contas diferentes, a origem não seja cartão e a conta nova esteja ativa.
- No pagamento de fatura, o cartão e a fatura ficam. Mudam a conta de origem, o valor, a data e a descrição; a data decide se o pagamento já foi feito ou está agendado. Por isso o pagamento feito não é marcado como pendente: para agendar, muda-se a data.
- Uma transferência comum não vira pagamento de fatura pela edição: o destino não pode passar a ser um cartão. Para isso, exclui-se a transferência e registra-se o pagamento.

Código: `src/servidor/casos-de-uso/lancamentos.ts`.

## Séries recorrentes (contas fixas)

- A regra fica na tabela `recorrencia`; as ocorrências existem como lançamentos pendentes até 12 meses à frente.
- O dia das séries mensais e maiores é o do início. Quando o início cai num mês curto, a série guarda o dia preferido: um salário do dia 31 que começa em 30/04 cai em 31/05, 30/06 e 31/07, em vez de ficar preso no dia 30. As boas-vindas guardam o dia digitado; nos outros formulários, vale o dia do início. A edição mantém o dia guardado enquanto o início não muda.
- Nas boas-vindas, a conta fixa cujo dia já passou neste mês, ou marcada como "Já paga" antes do dia, começa no mês seguinte, porque já saiu do saldo informado.
- Nas boas-vindas, o salário com "Já recebi o deste mês" começa no mês seguinte, porque já está no saldo informado. Reenviar o passo com a mesma renda não cria outra série; se a caixa mudou, a série existente muda de início (como numa edição de regra), e a ocorrência deste mês sai da conta ou volta a ela. Série com ocorrência paga fica como está.
- Na criação, só nascem ocorrências do mês atual em diante: o passado vem dos lançamentos reais. "Repetir" no formulário de lançamento cria a série a partir do lançamento; com data de mês anterior, o lançamento informado é gravado à parte, já ligado à série, para não sumir do saldo e do histórico.
- Uma rotina diária (no primeiro acesso de cada dia) estende as séries ativas até o horizonte; efetiva os pagamentos de fatura agendados cuja data chegou, nas duas pernas (efetivar só a do cartão quitaria a dívida sem tirar o dinheiro da conta); efetiva as cobranças no cartão cuja data chegou (assinaturas e compras com data futura); e efetiva os débitos automáticos vencidos. É idempotente.
- `gerada_ate` marca até onde a série foi gerada: excluir uma ocorrência ("pular este mês") não faz ela voltar.
- As próximas datas que a tela da conta fixa mostra vêm das ocorrências pendentes reais, mesmo movidas ou puladas; só depois de `gerada_ate` entram as datas da regra.
- Editar a série vale de hoje em diante, e o que foi pago não muda. Mudar valor, descrição, categoria, forma de pagamento ou observações atualiza no lugar as pendentes de hoje em diante. Mudar a regra (frequência, início, fim ou conta) recria as pendentes desde o início do mês atual: a cobrança do mês continua devida (atrasada, se a nova data já passou), e o mês que já tem ocorrência paga não ganha outra. Numa série pausada ou encerrada, a mudança de regra só remove as pendentes de hoje em diante, sem gerar outras. Nas séries semanais e quinzenais, o que conta é o intervalo que começa na ocorrência paga.
- Pausar remove as pendentes de hoje em diante (as atrasadas continuam devidas); retomar volta a gerar a partir de hoje, e o mês que já tem ocorrência, paga ou atrasada, não ganha outra, mesmo que a regra tenha mudado durante a pausa. Série cuja conta foi arquivada não é retomada: antes, reativa-se a conta ou troca-se a conta da série.
- Encerrar define a data final e remove o que estava previsto depois dela. Com data final antes de hoje, a série fica encerrada; de hoje em diante, mantém a situação até essa data (ativa, a rotina diária segue gerando as ocorrências que faltam; pausada, continua pausada). Encerrar não estende uma data final já definida; a edição da série faz isso.
- Excluir mantém o que foi pago, desligado da série.
- Custo mensal e anual equivalentes: séries mensais e maiores são exatas; semanais e quinzenais usam ano de 365 dias e são marcadas como aproximadas.

Código: `src/dominio/recorrencia.ts` e `src/servidor/casos-de-uso/recorrencias.ts`.

## Projeção e "livre para gastar"

A projeção parte do saldo de hoje nas **contas do dia a dia** (todas exceto investimentos e cartões) e aplica, em ordem de data:

- lançamentos pendentes dessas contas (atrasados entram como hoje);
- lançamentos efetivados com data futura;
- o saldo em aberto de cada fatura, no dia do vencimento;
- transferências para fora das contas do dia a dia (para investimento ou para pagar cartão). Transferência entre duas contas do dia a dia não muda o total e fica de fora.

Compras no cartão nunca entram uma a uma: chegam ao caixa pela fatura.

O saldo considerado é o do **fim de cada dia**: salário e boleto no mesmo dia não geram alerta de saldo negativo.

Livre para gastar até o fim do mês = menor saldo projetado entre hoje e o último dia do mês − reservado em metas. Um gasto de hoje baixa todos os saldos futuros pelo mesmo valor, então o limite é o dia mais apertado. Subtrair todas as contas do mês do saldo de hoje daria negativo todo início de mês, antes do salário, mesmo quando o salário cai antes dos vencimentos.

O reservado soma o que está guardado nas metas ativas sem conta ou guardadas numa conta do dia a dia. Meta guardada em investimento não entra: esse dinheiro já está fora do saldo projetado e seria descontado duas vezes.

No painel do mês atual, "Gasto" soma as despesas efetivadas do dia 1º até hoje, pela data da compra, inclusive no cartão. O corte em hoje existe porque as parcelas do cartão já nascem efetivadas com a data de cada mês e contariam antes de acontecer. A comparação com o mês anterior usa o mesmo dia, e os gastos por categoria também param em hoje. "A pagar" soma as despesas pendentes do mês fora das faturas: compras e cobranças no cartão chegam pela fatura.

Certeza de cada movimento: **confirmado** (já aconteceu ou já foi cobrado), **previsto** (cadastrado para o futuro) e **simulado** (hipótese do simulador). Uma fatura com assinaturas ainda não cobradas é marcada como prevista.

Código: `src/dominio/projecao.ts`, `src/servidor/casos-de-uso/projecao.ts` e `painel.ts`.

## Simulador "E se…?"

Cada hipótese transforma a lista de movimentos e a projeção é refeita no navegador, com as mesmas funções do servidor. Nada é gravado. Hipóteses: gasto ou receita numa data; compra parcelada num cartão (cada parcela no vencimento da sua fatura); cancelar uma conta fixa (no cartão, o valor é devolvido na fatura de cada mês); atrasar um recebimento previsto. O resultado compara saldo final, menor saldo e primeiro dia negativo. Para registrar de verdade, o simulador abre o formulário normal já preenchido.

## Metas, orçamentos e dívidas

- Metas separam dinheiro sem tirá-lo das contas. Aporte e retirada não são receita nem despesa; nenhum dos dois tem data futura, e a retirada não passa do que está guardado. O guardado em metas sem conta ou em conta do dia a dia sai do "livre para gastar". Aporte mensal necessário = o que falta ÷ meses até a data-alvo, contando o atual. O "Já guardado" de Nova meta vira um aporte de hoje, sem lançamento em conta nenhuma; ele não conta no ritmo dos últimos 3 meses, porque é dinheiro separado antes da meta.
- Orçamento por categoria vale do mês de início em diante até outra definição. Um valor permanente substitui as definições dos meses seguintes, inclusive a volta gravada por um "só este mês" anterior. "Só este mês" grava também o mês seguinte com o valor anterior, a não ser que ele já tenha definição própria.
- Gasto do orçamento = despesas efetivadas da categoria no mês, em qualquer conta ou cartão, líquidas de estornos, inclusive as parcelas do cartão com data mais adiante no mês. Atenção a partir de 80%.
- O ritmo projeta o fim do mês corrente pela média diária do que foi lançado até hoje e soma uma vez só o que já está lançado depois de hoje, como a parcela do cartão. Sem essa separação, R$ 300 de uma parcela do dia 20 virariam R$ 9.300 no dia 1º. O ritmo aparece a partir do dia 7: antes disso, uma compra isolada vira um múltiplo dela no fim do mês.
- Dívidas podem ter cronograma (parcelas como despesas pendentes ligadas à dívida) ou não. O saldo devedor mostra de onde veio: quitada, informado pelo credor (menos os pagamentos depois da informação), soma das parcelas em aberto, ou valor original menos pagamentos. Encargos são texto informado, sem cálculo de juros. Quitar marca a data e apaga as parcelas pendentes; um pagamento final, se houver, substitui as que faltavam.

## Relatórios: competência e caixa

- Pela data da compra (competência): receitas e despesas na data de cada lançamento, inclusive no cartão, cada parcela no seu mês, estornos abatendo na data deles.
- Pelo que saiu da conta (caixa): o que entrou e saiu das contas do dia a dia, isto é, receitas, despesas pagas em conta e pagamentos de fatura.

Cada tela diz qual dos dois está mostrando. Os dois nunca são somados.

Receitas e despesas, gastos por categoria e fixos × variáveis contam só o que foi efetivado até hoje. O mês atual para em hoje, porque a parcela do cartão com data futura já está efetivada mas ainda não aconteceu. A renda comprometida olha o mês atual inteiro, pago ou pendente, contra as receitas recebidas ou previstas. As faturas por mês de vencimento incluem as cobranças previstas.

Patrimônio líquido = contas do dia a dia + investimentos − cartões − dívidas, no fim de cada mês, reconstruído do livro com o que foi efetivado até essa data (no mês atual, até hoje). Cada parcelamento no cartão conta inteiro desde a data da compra, como no limite usado. A dívida de cada mês segue o saldo devedor da tela de dívidas com o que se sabia naquele dia, a partir do cadastro; sem cronograma nem saldo informado, é o valor original menos o que foi pago.

Código: `src/servidor/casos-de-uso/relatorios.ts`.

## Calendário

O calendário mostra o que acontece em cada dia do mês nas contas do dia a dia, pago ou pendente. Compras no cartão não aparecem uma a uma: a fatura aparece no vencimento, com o valor em aberto. Transferência sem perna numa conta do dia a dia (entre investimentos, ou de investimento para cartão) não aparece, como na projeção. Entre duas contas do dia a dia, a transferência aparece sem sinal e fica fora dos totais de entrada e saída do dia.

Código: `src/servidor/casos-de-uso/calendario.ts`.

## Importação e exportação

- A importação de OFX ou CSV mostra uma prévia antes de gravar. Cada transação é comparada com os lançamentos da conta, e cada lançamento absorve no máximo uma transação: duas compras iguais no mesmo dia continuam sendo duas. Primeiro casa o FITID; depois data, valor e descrição. Transferência, como um pagamento de fatura já registrado, casa por data e valor, porque a descrição gravada pelo app não bate com a do banco, e só com linha que tenha cara de transferência (PIX, TED, DOC, transferência, pagamento, fatura, boleto, aplicação, resgate, saque, depósito). O pagamento de fatura pede mais: a linha precisa falar de fatura ou cartão ("PAGTO FATURA", "PAG FAT", "PAGTO CARTAO"). Uma compra no débito ou por PIX com a data e o valor de um pagamento agendado entra como despesa e não efetiva o pagamento (o "PAG*" das maquininhas do PagSeguro não conta como pagamento). No extrato do cartão, a devolução de crédito já registrada casa com a linha negativa de mesma data e valor que fala de devolução ou saldo credor, e não volta como compra. Com uma linha da fatura e um PIX comum do mesmo valor no mesmo dia, o pagamento fica com a linha da fatura, em qualquer ordem no arquivo. Transferência entre contas próprias continua casando com qualquer linha com cara de transferência, e a devolução de crédito do cartão também: ela sai do cartão, não paga fatura, e o banco a mostra como um PIX recebido. Pagamento de fatura por boleto, que o banco descreve só como boleto, não casa e entra como despesa.
- Transação que casa com um lançamento efetivado é duplicada e não entra. Se casa com um pendente (uma conta fixa, por exemplo), a importação efetiva o pendente, nas duas pernas se for transferência, em vez de criar outro lançamento.
- FITID repetido dentro do arquivo é duplicada. O lançamento importado guarda a data e o valor que vieram no arquivo, e a pessoa não os edita. FITID igual ao de um lançamento existente é a mesma transação quando a data e o valor do arquivo batem com esses originais, mesmo que a pessoa tenha renomeado o lançamento e corrigido a data ou o valor. Fora disso é outra transação (há banco que numera o FITID por arquivo, e a cobrança do mês seguinte pode repetir o FITID e a descrição) e entra sem o FITID. O lançamento importado antes de guardar os originais segue a regra antiga: mesma transação quando a data e o valor atuais batem, ou quando a descrição bate e as datas ficam a até 7 dias uma da outra; renomeado e corrigido ao mesmo tempo, ele volta a entrar.
- No cartão, crédito (pagamento da fatura ou estorno) fica de fora: o pagamento se registra como transferência da conta que pagou, e o estorno pela própria compra. As compras importadas recebem a fatura pela data.
- No CSV, a pessoa escolhe as colunas: valor com sinal, ou débito e crédito separados. A opção de inverter o sinal serve para arquivo que traz a saída positiva, como a fatura de cartão de alguns bancos.
- As transações novas entram efetivadas e num mesmo lote. Desfazer a importação apaga o lote e os estornos ligados a ele; os pendentes que a importação efetivou continuam efetivados.
- A exportação em JSON traz tudo o que a pessoa cadastrou, sem as tabelas de autenticação. O CSV usa ";" entre colunas, data dd/mm/aaaa e vírgula decimal, para abrir no Excel em português. Na coluna Situação, lançamento no cartão sai como "Fatura de <mês de ano>", já que quem paga é a fatura; os demais saem como pago, recebido, a pagar ou a receber.

Código: `src/servidor/casos-de-uso/dados.ts` e `src/dominio/importacao/`.

## Limites conhecidos

- Quitar uma dívida com cronograma apaga as parcelas pendentes. O patrimônio dos meses anteriores à quitação reconstrói a dívida a partir dessas parcelas e, sem elas, em geral mostra uma dívida menor do que a da época.

# Produto

Estratégia, público e princípios ficam em [PRODUCT.md](../PRODUCT.md). Aqui estão os módulos, o comportamento de cada um e as decisões que vieram da pesquisa ([PESQUISA.md](PESQUISA.md)).

## Prioridades da primeira versão

Todos os módulos abaixo estão na primeira versão. A prioridade definiu a profundidade de cada um.

| Módulo | Prioridade | Decisão principal |
| --- | --- | --- |
| Contas e saldos | P0 | Saldo é a soma do livro; ajuste de saldo para bater com o extrato. |
| Despesas e receitas | P0 | Valor primeiro, data de hoje, última conta usada; "esta e as próximas" na edição de parcelas. |
| Transferências | P0 | Nunca contam como receita ou despesa. |
| Cartões e faturas | P0 | Melhor dia de compra, fatura pelo mês do vencimento, pagamento como transferência, pagamento parcial e saldo levado à fatura seguinte. Nenhum concorrente internacional estudado modela a fatura brasileira. |
| Parcelamentos | P0 | Sobra de centavos na primeira parcela; cancelar parcelas futuras; estorno ligado à compra. |
| Painel e projeção | P0 | "Livre para gastar" pelo dia mais apertado do mês. A projeção diária com cenários é uma lacuna entre os apps brasileiros estudados (Organizze e Minhas Economias mostram a previsão do mês corrente; em Mobills e Meu Dinheiro a pesquisa não registrou o horizonte). |
| Contas fixas e assinaturas | P0 | Ocorrências pendentes até 12 meses à frente; assinatura no cartão cobrada sozinha. |
| Simulador "E se…?" | P1 | Calculado no navegador com as funções do domínio; nada é salvo. |
| Orçamentos | P1 | Vale do mês em diante; "só este mês" opcional; ritmo de gasto. |
| Metas | P1 | Reserva sem tirar o dinheiro da conta; reduz o "livre para gastar". |
| Dívidas | P1 | Saldo devedor com a origem explicada; encargos como texto informado. |
| Relatórios | P1 | Cada relatório diz se é pela data da compra ou pelo que saiu da conta (o Organizze faz isso e a pesquisa apontou a confusão nos outros). |
| Calendário | P1 | Compras no cartão aparecem pelo vencimento da fatura. |
| Importação e exportação | P1 | OFX e CSV com prévia e duplicatas, desfazer importação; exportação completa. Nenhuma conexão com bancos (Open Finance fica fora). |
| Configurações e segurança | P0 | Sessões, 2FA, troca de senha, códigos de recuperação novos, exclusão da conta. A conta é só nome de usuário e senha, sem e-mail. |
| Modo que oculta valores | P2 | Troca os números por "R$ ••••" sem borrar a tela. |

## Fora da primeira versão

- Open Finance e conexão automática com bancos: custo e regulação; a pesquisa mostrou que é a principal fonte de reclamações dos concorrentes.
- Várias moedas com conversão: a moeda é só de exibição.
- Contas compartilhadas entre pessoas.
- Juros calculados de dívidas e do rotativo: o app registra o que o banco cobra.
- Transferência ou pagamento de fatura que aparece no extrato importado sem estar registrado no app: entra como despesa. Os já registrados ou agendados casam com a linha do extrato (DOMINIO-FINANCEIRO.md, importação).

## Estados de cada tela

Toda tela tem: vazio com o próximo passo, carregamento (`loading.tsx`), erro de validação junto do campo, erro de regra em texto, falha inesperada com mensagem genérica, sessão expirada (volta para a entrada mantendo o destino) e registro de outra pessoa (página não encontrada).

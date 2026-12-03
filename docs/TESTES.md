# Testes

## Camadas

| Camada | Ferramenta | O que cobre | Onde |
| --- | --- | --- | --- |
| Domínio | Vitest + fast-check | centavos, datas, faturas, parcelas, séries, projeção, simulador, orçamento, metas, dívidas, importação OFX/CSV, exportação | `src/dominio/**/*.test.ts` |
| Integração | Vitest + PGlite | casos de uso contra Postgres real com as migrações de produção: RLS, chaves compostas, gatilho de transferência, fluxos de cartão, séries, planejamento, relatórios, calendário, importação | `src/servidor/**/*.test.ts` |
| Ponta a ponta | Playwright | cadastro com confirmação por e-mail, entrada, recuperação de senha, enumeração, boas-vindas, lançamentos, parcelas, edição, exclusão, isolamento entre duas contas, exclusão da conta, navegação no celular | `testes/e2e/*.spec.ts` |
| Acessibilidade | axe-core no Playwright | regras WCAG 2.2 A e AA nas páginas públicas e da área logada, nos temas claro e escuro | `testes/e2e/acessibilidade.spec.ts` |

## Testes de propriedade

Em vez de alguns exemplos, o fast-check gera milhares de entradas e confere uma regra que precisa valer sempre:

- as parcelas somam exatamente o total, e só a primeira pode ser maior;
- ler de volta um valor formatado devolve os mesmos centavos;
- somar e subtrair dias são operações inversas; somar n meses avança exatamente n meses e nunca gera data inválida;
- toda compra fica entre o fechamento da fatura anterior (inclusive) e o fechamento da sua fatura;
- cortar o período de uma série em dois pedaços não repete nem pula ocorrência;
- o saldo final da projeção é o saldo inicial mais a soma dos movimentos do período;
- o eixo dos gráficos sempre cobre os dados.

## Banco nos testes

Cada arquivo de integração cria um PGlite em memória e aplica as migrações de `drizzle/`, as mesmas de produção. Os testes rodam com o papel `minetworth_app` e `app.usuario_id` definidos por transação, como a aplicação. O PGlite fica fixado na versão do Postgres usada pelo Neon (18).

O PGlite tem uma conexão só: dentro de uma transação de teste, não abra outra (`como(...)` dentro de `como(...)`), ou a chamada interna espera para sempre.

## Testes E2E

`npm run test:e2e` faz o build de produção, sobe um PGlite em memória na porta 5499 e o app na 3200. O app grava os e-mails em `.dados/emails/` (variável `EMAIL_EM_ARQUIVO_SO_PARA_TESTES`, que só funciona com ela explícita) e os testes leem o link de confirmação e o de recuperação de senha de lá. A checagem de senha vazada fica desligada para os testes não dependerem da internet.

## Rodando

```bash
npm test               # unidade e integração
npm run test:e2e       # ponta a ponta (instale antes: npx playwright install chromium)
```

## Resultados

Atualizados a cada rodada; veja a última entrada em `docs/CONTINUIDADE.md`.

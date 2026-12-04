# Testes

## Camadas

| Camada | Ferramenta | O que cobre | Onde |
| --- | --- | --- | --- |
| Domínio | Vitest + fast-check | centavos, datas, faturas, parcelas, séries, projeção, simulador, orçamento, metas, dívidas, importação OFX/CSV, exportação | `src/dominio/**/*.test.ts` |
| Integração | Vitest + PGlite | casos de uso contra Postgres real com as migrações de produção: RLS, chaves compostas, gatilho de transferência, fluxos de cartão, séries, planejamento, relatórios, calendário, importação | `src/servidor/**/*.test.ts` |
| Ponta a ponta | Playwright | cadastro com confirmação por e-mail, entrada, recuperação de senha, enumeração, POST recusado nas rotas do Better Auth, bloqueio por outro IP, configurações com sessão antiga, boas-vindas, lançamentos, parcelas, edição, Cancelar que não exclui, exclusão, isolamento entre duas contas, exclusão da conta, navegação no celular | `testes/e2e/*.spec.ts` |
| Acessibilidade | axe-core no Playwright | regras WCAG 2.2 A e AA nas páginas públicas e da área logada, vazias e com dados de exemplo, nos temas claro e escuro; falha com violação séria ou crítica | `testes/e2e/acessibilidade.spec.ts` |

## Testes de propriedade

Em vez de alguns exemplos, o fast-check gera entradas aleatórias e confere uma regra que precisa valer sempre. Cada propriedade roda 100 vezes (o padrão do fast-check), e a do OFX roda 200:

- as parcelas somam exatamente o total, e só a primeira pode ser maior;
- ler de volta um valor formatado devolve os mesmos centavos;
- o valor do OFX vira centavos sem passar por ponto flutuante, com ponto ou vírgula decimal;
- somar e subtrair dias são operações inversas; somar n meses avança exatamente n meses e nunca gera data inválida;
- toda compra fica entre o fechamento da fatura anterior (inclusive) e o fechamento da sua fatura;
- só a fatura atual está aberta: a seguinte é futura, e a anterior não é nenhuma das duas;
- cortar o período de uma série em dois pedaços não repete nem pula ocorrência, inclusive com dia preferido 31;
- o saldo final da projeção é o saldo inicial mais a soma dos movimentos do período;
- o eixo dos gráficos sempre cobre os dados.

## Banco nos testes

Cada arquivo de integração cria um PGlite em memória e aplica as migrações de `drizzle/`, as mesmas de produção. Os testes rodam com o papel `minetworth_app` e `app.usuario_id` definidos por transação, como a aplicação. O PGlite fica fixado na versão do Postgres usada pelo Neon (18).

O PGlite tem uma conexão só: dentro de uma transação de teste, não abra outra (`como(...)` dentro de `como(...)`), ou a chamada interna espera para sempre.

## Testes E2E

`npm run test:e2e` faz o build de produção, sobe um PGlite em memória na porta 5499 e o app na 3200. O app grava os e-mails em `.dados/emails/` (variável `EMAIL_EM_ARQUIVO_SO_PARA_TESTES`, que precisa ser definida explicitamente) e os testes leem o link de confirmação e o de recuperação de senha de lá. Como o e-mail sai depois da resposta, a leitura tenta de novo por alguns segundos. A checagem de senha vazada fica desligada para os testes não dependerem da internet.

Cada teste faz o papel de um cliente com IP próprio: o contexto do navegador manda um `x-forwarded-for` aleatório da faixa 10.0.0.0/8. No mesmo IP, os testes somariam tentativas e esbarrariam nos limites (o cadastro aceita 5 por IP por hora).

Testes que guardam regressões já corrigidas:

- POST em `/api/auth/sign-in/email`, `sign-up/email`, `delete-user`, `change-password` e `request-password-reset` recebe 405;
- depois de oito senhas erradas vindas de outro IP, a nona tentativa desse IP é recusada, e o dono da conta continua entrando do dele;
- `/configuracoes` abre com uma sessão criada há uma hora (a lista de sessões já dependeu de uma API que exige sessão de menos de 15 minutos);
- Cancelar no diálogo de exclusão fecha o diálogo e não exclui o lançamento;
- uma pessoa não abre o lançamento de outra pelo endereço (404) nem o encontra pela busca;
- acessibilidade com três meses de dados de exemplo (`scripts/dados-de-exemplo.ts`) em 18 telas, inclusive uma página de detalhe de cada lista, nos temas claro e escuro.

## Rodando

```bash
npm test               # unidade e integração
npm run test:e2e       # ponta a ponta (instale antes: npx playwright install chromium)
```

## Resultados

Atualizados a cada rodada; veja a última entrada em `docs/CONTINUIDADE.md`.

Em 04/12/2026, depois da última rodada de correções (commit b699e9c): `npx vitest run` passou com 38 arquivos e 334 testes; `npx tsc --noEmit` e `npx eslint .` sem erros nem avisos; `npm run test:e2e` passou com 34 execuções em 4 arquivos (21 testes, parte deles repetida nos projetos desktop-escuro, celular e celular-escuro), com o build de produção. Nenhum arquivo servido ao navegador (`.next/static`) contém `DATABASE_URL`, `BETTER_AUTH_SECRET`, `RESEND_API_KEY`, endereço `postgres://` ou o valor do segredo local.

### Desempenho

Medição de laboratório, sem dados de campo, em 04/12/2026: build de produção servido por `next start` na própria máquina (HTTP/1.1, sem CDN), cache desligado, rede 4G lenta do Chrome e CPU 4x mais lenta. O painel foi medido com a conta de exemplo.

| Métrica | Celular 412 px, densidade 1,75 (o do Lighthouse) | Celular 390 px, densidade 3 |
| --- | --- | --- |
| LCP da landing | 2,16 s | 2,30 s |
| LCP do painel | 2,15 s | não medido |
| CLS (landing e painel) | 0 | 0 |
| INP do simulador com 12 meses | cerca de 95 ms (medição anterior) | não medido |

Na tela de densidade 3, a landing baixava a captura de 1.200 px e o LCP ficava em 2,7 s; até 480 px de largura ela agora usa a de 800 px. Parte do tempo é fila de conexão do HTTP/1.1 local (até 600 ms antes de a imagem começar a baixar); em produção, com HTTP/2 e CDN, a medição precisa ser refeita.

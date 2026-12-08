# Testes

## Camadas

| Camada | Ferramenta | O que cobre | Onde |
| --- | --- | --- | --- |
| Domínio | Vitest + fast-check | centavos, datas, faturas, parcelas, séries, projeção, simulador, orçamento, metas, dívidas, importação OFX/CSV, exportação | `src/dominio/**/*.test.ts` |
| Integração | Vitest + PGlite | casos de uso contra Postgres real com as migrações de produção: RLS, chaves compostas, gatilho de transferência, fluxos de cartão, séries, planejamento, relatórios, calendário, importação | `src/servidor/**/*.test.ts` |
| Ponta a ponta | Playwright | cadastro com confirmação por e-mail, entrada, recuperação de senha, enumeração, POST recusado nas rotas do Better Auth e GET com 404 nas que não são links de e-mail, tetos de envio de e-mail, verificação em duas etapas, bloqueio por outro IP, configurações com sessão antiga, boas-vindas, lançamentos, parcelas, edição, Cancelar que não exclui, exclusão, isolamento entre duas contas, exclusão da conta, navegação no celular | `testes/e2e/*.spec.ts` |
| Desenho dos gráficos | Vitest (renderização estática) | eixos e posições dentro do plano em casos extremos (um dia, tudo zero, negativo, centavos, valores altos, 12 meses, duas séries), notas que não cruzam nenhuma linha nem outra nota nas quatro faixas de largura e nas duas alturas do plano, contagem de contas e faturas na nota da maior queda, ano do eixo do tempo na virada do ano, barras negativas abaixo do zero, valores ocultos fora do HTML e da leitura | `src/componentes/graficos/*.test.ts`, `src/app/(app)/relatorios/geometria.test.ts` |
| Ações e servidor | Vitest, com sessão, Better Auth e casos de uso simulados onde o teste é da ação | textos e limites das ações de entrar, criar conta, nova senha e 2FA (com sessão aberta, o código nem é conferido), horário em que a cota diária de e-mails volta, Desfazer do marcar como pago (a data de antes só volta para o que estava pago), nome obrigatório na edição da conta, validação das variáveis de ambiente, envio de e-mail e seus tetos, configuração do Better Auth, regras das boas-vindas, situação dos lançamentos, frase do livre para gastar negativo no painel, tema | `src/app/**/*.test.ts`, `src/servidor/ambiente.test.ts`, `src/servidor/email.test.ts`, `src/servidor/autenticacao.test.ts` |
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

Cada teste faz o papel de um cliente com IP próprio: o contexto do navegador manda um `x-forwarded-for` aleatório da faixa 10.0.0.0/8. No mesmo IP, os testes somariam tentativas e esbarrariam nos limites (o cadastro aceita 3 por IP por hora e 10 por dia).

Testes que guardam regressões já corrigidas:

- POST em `/api/auth/sign-in/email`, `sign-up/email`, `delete-user`, `change-password` e `request-password-reset` recebe 405;
- com sessão aberta, `get-session`, `list-sessions` e `list-accounts` respondem 404 em `/api/auth`, e só os links de confirmação e de nova senha chegam ao Better Auth;
- a tela do cadastro diz para onde o e-mail foi e deixa trocar o endereço; entrar sem confirmar manda no máximo um link a cada 5 minutos; o mesmo endereço recebe no máximo 5 e-mails de cadastro por dia, mesmo com um IP novo a cada tentativa;
- na verificação em duas etapas, a chave vale 10 minutos, fechar o diálogo não a troca e a entrada pede o código;
- marcar como pago no painel avisa sem sair do lugar, leva o foco ao Desfazer e devolve o item;
- depois de oito senhas erradas vindas de outro IP, a nona tentativa desse IP é recusada, e o dono da conta continua entrando do dele;
- `/configuracoes` abre com uma sessão criada há uma hora (a lista de sessões já dependeu de uma API que exige sessão de menos de 15 minutos);
- Cancelar no diálogo de exclusão fecha o diálogo e não exclui o lançamento;
- uma pessoa não abre o lançamento de outra pelo endereço (404) nem o encontra pela busca;
- no celular, a pílula de escolha focada pelo teclado aparece inteira, com o anel de foco, e a pílula meio escondida troca o período quando tocada na borda (`escolha-por-link.spec.ts`);
- acessibilidade com três meses de dados de exemplo (`scripts/dados-de-exemplo.ts`) em 18 telas, inclusive uma página de detalhe de cada lista, nos temas claro e escuro.

## Rodando

```bash
npm test               # unidade e integração
npm run test:e2e       # ponta a ponta (instale antes: npx playwright install chromium)
```

## Resultados

Atualizados a cada rodada; veja a última entrada em `docs/CONTINUIDADE.md`.

Em 07/12/2026, depois da etapa visual e das correções da revisão final: `npx vitest run` passou com 42 arquivos e 509 testes; `npx tsc --noEmit` e `npx eslint .` sem erros nem avisos; `npm run test:e2e` passou com 35 execuções no build de produção, e o teste de toque de `escolha-por-link.spec.ts`, ajustado depois para esperar a página ficar interativa, passou à parte 6 vezes contra o mesmo build. Nenhum arquivo servido ao navegador (`.next/static`) contém `DATABASE_URL`, `BETTER_AUTH_SECRET`, `RESEND_API_KEY`, endereço `postgres://` ou `npg_`.

Em 07/12/2026, na rodada de produto (sem commit): `npx vitest run` passou com 55 arquivos e 605 testes (os quatro arquivos de unidade da frente de e-mails, `ambiente`, `email`, `autenticacao` e `(autenticacao)/acoes`, somam 63); `npx tsc --noEmit` sem erros, depois de `npx next typegen` regerar `.next/types` com a rota `/contas-fixas/varias`; ESLint sem erros nos arquivos alterados. O build e o `npm run test:e2e` não rodaram nesta rodada: os specs foram ajustados (`apoio.ts` passa as boas-vindas por "Terminar depois"; `acessibilidade.spec.ts` abre "Mais análises" e não confunde "Adicionar várias" com uma página de detalhe) e precisam rodar antes de publicar.

### Desempenho

Medição de laboratório, sem dados de campo: build de produção servido por `next start` na própria máquina (HTTP/1.1, sem CDN), cache desligado, rede 4G lenta do Chrome e CPU 4x mais lenta, celular de 412 px com densidade 1,75. O painel e os relatórios foram medidos com a conta de exemplo. A medição de 04/12 usou o rastro do DevTools; a de 07/12, Playwright com CDP (`.dados/visual/medir-lcp.mjs`), então a comparação é aproximada.

| Métrica | 04/12/2026 | 07/12/2026 |
| --- | --- | --- |
| LCP da landing | 2,16 s | 1,96 s |
| LCP do painel | 2,15 s | 2,22 s |
| LCP dos relatórios | não medido | 2,20 s |
| CLS (landing e telas logadas medidas) | 0 | 0 |
| JS comprimido por tela | 160 a 172 KB | 173 a 195 KB |

O JS cresceu com a troca de página animada, os estados de carregamento e a leitura interativa dos gráficos (detalhes em `.dados/visual/desempenho-depois.md`). Numa carga completa de uma tela com `loading.tsx`, a página só aceita toque cerca de 435 ms depois do `load`: o React revela o conteúdo em lotes de até 300 ms, e o esqueleto sai numa transição de cerca de 100 ms. Parte do tempo é fila de conexão do HTTP/1.1 local; em produção, com HTTP/2 e CDN, a medição precisa ser refeita.

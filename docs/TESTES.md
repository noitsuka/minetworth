# Testes

## Camadas

| Camada | Ferramenta | O que cobre | Onde |
| --- | --- | --- | --- |
| Domínio | Vitest + fast-check | centavos, datas, faturas, parcelas, séries, projeção, simulador, orçamento, metas, dívidas, importação OFX/CSV, exportação | `src/dominio/**/*.test.ts` |
| Integração | Vitest + PGlite | casos de uso contra Postgres real com as migrações de produção: RLS, chaves compostas, gatilho de transferência, fluxos de cartão, séries, planejamento, relatórios, calendário, importação; o Better Auth de verdade no cadastro por nome, na recuperação por código (com e sem 2FA, corrida pelo mesmo código) e nas rotas que ele usa com e-mail nulo; as migrações aplicadas sobre um banco antigo, sem mudar os dados | `src/servidor/**/*.test.ts` |
| Ponta a ponta | Playwright | cadastro por nome de usuário com os códigos mostrados uma vez, entrada, saída, senha errada sem enumeração, nome repetido e reservado, recuperação por código (reuso, código inválido, sessões encerradas, código inventado que não trava o dono), 2FA (ativação, entrada, recuperação que exige o código do app), códigos novos em Configurações, sessão vencida, `/api/auth` com 404, espera por senhas erradas vindas de outro IP, configurações com sessão antiga, boas-vindas, lançamentos, parcelas, edição, Cancelar que não exclui, exclusão, isolamento entre duas contas, exclusão da conta, verificação contra robôs (o widget entrega o token sem aparecer e, com a parte aberta do orçamento de hashes esgotada, só quem passa por ela entra), navegação no celular | `testes/e2e/*.spec.ts` |
| Desenho dos gráficos | Vitest (renderização estática) | eixos e posições dentro do plano em casos extremos (um dia, tudo zero, negativo, centavos, valores altos, 12 meses, duas séries), notas que não cruzam nenhuma linha nem outra nota nas quatro faixas de largura e nas duas alturas do plano, contagem de contas e faturas na nota da maior queda, ano do eixo do tempo na virada do ano, barras negativas abaixo do zero, valores ocultos fora do HTML e da leitura | `src/componentes/graficos/*.test.ts`, `src/app/(app)/relatorios/geometria.test.ts` |
| Ações e servidor | Vitest, com sessão, Better Auth e casos de uso simulados onde o teste é da ação | textos e limites das ações de entrar, criar conta, recuperar a conta e 2FA (com sessão aberta, o código nem é conferido), formato e listas de nomes de usuário, formato e verificador dos códigos de recuperação, senha vazada só no cadastro e na recuperação, conferência do token da verificação contra robôs (chaves de teste, endereço e ação, token vencido ou repetido, Cloudflare fora do ar) e as três faixas do orçamento de hashes, ícone do GitHub só com `REPOSITORIO_PUBLICO=sim`, Desfazer do marcar como pago (a data de antes só volta para o que estava pago), nome obrigatório na edição da conta, validação das variáveis de ambiente, configuração do Better Auth, regras das boas-vindas, situação dos lançamentos, frase do livre para gastar negativo no painel, tema | `src/app/**/*.test.ts`, `src/servidor/ambiente.test.ts`, `src/servidor/autenticacao.test.ts`, `src/servidor/nome-de-usuario.test.ts`, `src/servidor/codigos-de-recuperacao.test.ts`, `src/servidor/senha-vazada.test.ts`, `src/servidor/desafio.test.ts`, `src/componentes/link-do-repositorio.test.ts` |
| Acessibilidade | axe-core no Playwright | regras WCAG 2.2 A e AA nas páginas públicas (com a recuperação mostrando erros), na tela dos códigos de recuperação e na área logada, vazias e com dados de exemplo, nos temas claro e escuro, e o ícone do GitHub nos rodapés públicos a 1440 e 390 px, com 44 px de área de toque; falha com violação séria ou crítica. No celular, as telas de acesso e a dos códigos não rolam para os lados | `testes/e2e/acessibilidade.spec.ts` |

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

`npm run test:e2e` faz o build de produção, sobe um PGlite em memória na porta 5499 e o app na 3200. A checagem de senha vazada fica desligada. A verificação contra robôs usa as chaves de teste da Cloudflare, que aprovam sempre, mas o widget carrega de `challenges.cloudflare.com` e o servidor confere o token no Siteverify: o E2E precisa de internet. O app sobe com `REPOSITORIO_PUBLICO=sim`, para os testes das páginas públicas cobrirem o ícone do GitHub; sem a variável, o ícone some, e isso fica no teste de unidade. Os testes que leem o aceite dos termos ou vencem e envelhecem sessões e a chave do 2FA vão direto ao banco (`noBanco` em `apoio.ts`): o PGlite atende uma sessão só, então a consulta espera a página parar de pedir e vai sem parâmetros, numa mensagem só.

Cada teste faz o papel de um cliente com IP próprio: o contexto do navegador manda um `x-forwarded-for` aleatório da faixa 10.0.0.0/8. No mesmo IP, os testes somariam tentativas e esbarrariam nos limites (o cadastro aceita 3 por IP por hora e 10 por dia).

Testes que guardam regressões já corrigidas:

- GET e POST em `/api/auth/*` (entrada, cadastro, os endpoints do plugin próprio, `get-session`, `change-password`) respondem 404;
- depois do cadastro, a tela continua em `/criar-conta` com os códigos e o foco no título; recarregar leva às boas-vindas sem nenhum código no HTML;
- a recuperação sem o código do app, numa conta com 2FA, não gasta o código de recuperação (a seguinte, com o código do app, diz que restam 9);
- fechar o diálogo de códigos novos descarta os códigos da tela, e reabrir pede a senha;
- na verificação em duas etapas, a chave vale 10 minutos, fechar o diálogo não a troca e a entrada pede o código;
- marcar como pago no painel avisa sem sair do lugar, leva o foco ao Desfazer e devolve o item;
- cinco senhas erradas vindas de outro IP põem o nome em espera para navegadores desconhecidos, mesmo com a senha certa; o dono entra pelo navegador onde já entrou, e um código de recuperação acaba com a espera num navegador novo;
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

| Data | Unidade e integração (`npx vitest run`) | Ponta a ponta (`npm run test:e2e`, build de produção) |
| --- | --- | --- |
| 07/12/2026 | 42 arquivos, 509 testes | 35 execuções |
| 08/12/2026 | 66 arquivos, 832 testes | 71 execuções (desktop e celular, claro e escuro) |

Nas duas datas, `npx tsc --noEmit` e `npx eslint .` passaram sem erros nem avisos. Em 07/12, nenhum arquivo servido ao navegador (`.next/static`) continha `DATABASE_URL`, `BETTER_AUTH_SECRET`, endereço `postgres://` ou `npg_`; em 08/12, nenhum continha o zod.

### Desempenho

Medição de laboratório, sem dados de campo: build de produção servido por `next start` na própria máquina (HTTP/1.1, sem CDN), cache desligado, rede 4G lenta do Chrome e CPU 4x mais lenta, celular de 412 px com densidade 1,75. O painel e os relatórios foram medidos com a conta de exemplo. A medição de 04/12 usou o rastro do DevTools; a de 07/12, um script de Playwright com CDP, então a comparação é aproximada.

| Métrica | 04/12/2026 | 07/12/2026 | 08/12/2026 |
| --- | --- | --- | --- |
| LCP da landing | 2,16 s | 1,96 s | 1,91 s |
| LCP do painel | 2,15 s | 2,22 s | 2,23 s |
| LCP dos relatórios | não medido | 2,20 s | 2,16 s |
| CLS (landing e telas logadas medidas) | 0 | 0 | 0 |
| JS comprimido por tela | 160 a 172 KB | 173 a 195 KB | 177 a 206 KB |

Em 08/12, o zod inteiro (114 KB sem compressão) chegava ao navegador, porque a tela das boas-vindas importava uma função pura de `boas-vindas/regras.ts`, que também definia o `zDia`. Com o `zDia` em `src/servidor/validacao.ts`, o JS das telas logadas caiu de 219 a 237 KB para 190 a 206 KB. O que sobra acima de 07/12 são os formulários de contas e cartões e a importação, que a área logada carrega junto.

O JS cresceu com a troca de página animada, os estados de carregamento e a leitura interativa dos gráficos. Numa carga completa de uma tela com `loading.tsx`, a página só aceita toque cerca de 435 ms depois do `load`: o React revela o conteúdo em lotes de até 300 ms, e o esqueleto sai numa transição de cerca de 100 ms. Parte do tempo é fila de conexão do HTTP/1.1 local; em produção, com HTTP/2 e CDN, a medição precisa ser refeita.

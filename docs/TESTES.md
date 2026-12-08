# Testes

## Camadas

| Camada | Ferramenta | O que cobre | Onde |
| --- | --- | --- | --- |
| Domínio | Vitest + fast-check | centavos, datas, faturas, parcelas, séries, projeção, simulador, orçamento, metas, dívidas, importação OFX/CSV, exportação | `src/dominio/**/*.test.ts` |
| Integração | Vitest + PGlite | casos de uso contra Postgres real com as migrações de produção: RLS, chaves compostas, gatilho de transferência, fluxos de cartão, séries, planejamento, relatórios, calendário, importação; o Better Auth de verdade no cadastro por nome, na recuperação por código (com e sem 2FA, corrida pelo mesmo código), na conta antiga e nas rotas que ele usa com e-mail nulo | `src/servidor/**/*.test.ts` |
| Ponta a ponta | Playwright | cadastro por nome de usuário com os códigos mostrados uma vez, entrada, saída, senha errada sem enumeração, nome repetido e reservado, recuperação por código (reuso, código inválido, sessões encerradas, código inventado que não trava o dono), 2FA (ativação, entrada, recuperação que exige o código do app), códigos novos em Configurações, conta antiga que entra por e-mail e escolhe o nome, sessão vencida, `/api/auth` com 404, bloqueio por outro IP, configurações com sessão antiga, boas-vindas, lançamentos, parcelas, edição, Cancelar que não exclui, exclusão, isolamento entre duas contas, exclusão da conta, navegação no celular | `testes/e2e/*.spec.ts` |
| Desenho dos gráficos | Vitest (renderização estática) | eixos e posições dentro do plano em casos extremos (um dia, tudo zero, negativo, centavos, valores altos, 12 meses, duas séries), notas que não cruzam nenhuma linha nem outra nota nas quatro faixas de largura e nas duas alturas do plano, contagem de contas e faturas na nota da maior queda, ano do eixo do tempo na virada do ano, barras negativas abaixo do zero, valores ocultos fora do HTML e da leitura | `src/componentes/graficos/*.test.ts`, `src/app/(app)/relatorios/geometria.test.ts` |
| Ações e servidor | Vitest, com sessão, Better Auth e casos de uso simulados onde o teste é da ação | textos e limites das ações de entrar, criar conta, recuperar a conta, escolher o nome e 2FA (com sessão aberta, o código nem é conferido), formato e listas de nomes de usuário, formato e verificador dos códigos de recuperação, senha vazada só no cadastro e na recuperação, Desfazer do marcar como pago (a data de antes só volta para o que estava pago), nome obrigatório na edição da conta, validação das variáveis de ambiente, configuração do Better Auth, regras das boas-vindas, situação dos lançamentos, frase do livre para gastar negativo no painel, tema | `src/app/**/*.test.ts`, `src/servidor/ambiente.test.ts`, `src/servidor/autenticacao.test.ts`, `src/servidor/nome-de-usuario.test.ts`, `src/servidor/codigos-de-recuperacao.test.ts`, `src/servidor/senha-vazada.test.ts` |
| Acessibilidade | axe-core no Playwright | regras WCAG 2.2 A e AA nas páginas públicas (com a recuperação mostrando erros), na tela dos códigos de recuperação e na área logada, vazias e com dados de exemplo, nos temas claro e escuro; falha com violação séria ou crítica. No celular, as telas de acesso e a dos códigos não rolam para os lados | `testes/e2e/acessibilidade.spec.ts` |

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

`npm run test:e2e` faz o build de produção, sobe um PGlite em memória na porta 5499 e o app na 3200. A checagem de senha vazada fica desligada para os testes não dependerem da internet. Os testes que vencem sessões, vencem a chave do 2FA ou criam uma conta antiga de e-mail escrevem direto no banco (`noBanco` em `apoio.ts`): o PGlite atende uma sessão só, então a consulta espera a página parar de pedir e vai sem parâmetros, numa mensagem só.

Cada teste faz o papel de um cliente com IP próprio: o contexto do navegador manda um `x-forwarded-for` aleatório da faixa 10.0.0.0/8. No mesmo IP, os testes somariam tentativas e esbarrariam nos limites (o cadastro aceita 3 por IP por hora e 10 por dia).

Testes que guardam regressões já corrigidas:

- GET e POST em `/api/auth/*` (entrada, cadastro, os endpoints do plugin próprio, `get-session`, `change-password`) respondem 404;
- depois do cadastro, a tela continua em `/criar-conta` com os códigos e o foco no título; recarregar leva às boas-vindas sem nenhum código no HTML;
- a recuperação sem o código do app, numa conta com 2FA, não gasta o código de recuperação (a seguinte, com o código do app, diz que restam 9);
- fechar o diálogo de códigos novos descarta os códigos da tela, e reabrir pede a senha;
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

Em 08/12/2026, na troca do e-mail pelo nome de usuário (sem commit): `npx vitest run` passou com 58 arquivos e 700 testes; `npx tsc --noEmit` e `npx eslint .` sem erros nem avisos. Saíram, com o recurso de e-mail, `email.test.ts` inteiro e os testes de envio, cotas e links de redefinição em `autenticacao.test.ts`, `(autenticacao)/acoes.test.ts` e `ambiente.test.ts`. O E2E foi reescrito (`apoio.ts`, `autenticacao.spec.ts`, as entradas de `acessibilidade.spec.ts`, um teste novo em `navegacao-movel.spec.ts`) e não rodou: o build e o `npm run test:e2e` ficam para antes de publicar. Fora do E2E, scripts de Playwright contra o `next dev` conferiram as telas novas a 390 e 1440 px, nos dois temas, com axe sem violações e sem rolagem lateral.

Em 08/12/2026, depois das revisões adversárias da autenticação (sem commit): `npx vitest run` passou com 61 arquivos e 744 testes; `npx tsc --noEmit` e `npx eslint .` sem erros nem avisos. Arquivos novos: `limite-de-taxa.test.ts` (chave do IP, com IPv6 pelo /64), `configuracoes/acoes.test.ts` (limites de senha das configurações e a cota de hashes, contra o Better Auth real) e `banco/migracao-0006.test.ts` (a 0006 aplicada sobre um banco com contas antigas, sem mudar contas, credenciais, sessões, 2FA nem dados financeiros). Em `(autenticacao)/acoes.test.ts`, o teste "5 tentativas por nome por hora, de qualquer IP" foi trocado: código inventado não trava mais a recuperação do dono, e o teto por nome vale para as falhas do segundo fator. Nenhum teste foi apagado. O E2E ganhou o Esc no diálogo de códigos novos, o axe nesse diálogo e na escolha de nome, e o seletor do campo da escolha de nome que violava o modo estrito; não rodou.

Em 08/12/2026, depois da segunda revisão adversária (sem commit): `npx vitest run` passou com 61 arquivos e 747 testes; `npx tsc --noEmit` e `npx eslint .` sem erros nem avisos. Testes novos: ação reenviada pelo Next com chave única (`limite-de-taxa.test.ts`), 20 tentativas de cadastro por hora com senha vazada e o hash de quem perde a corrida da recuperação, que fica na cota (`(autenticacao)/acoes.test.ts`). Mudados, sem enfraquecer: o teto por nome da recuperação agora espera a recusa genérica no lugar de "Muitas tentativas de recuperação" (o código e o 2FA certos continuam barrados, e os 10 códigos intactos); a corrida em `conta-por-usuario.test.ts` agora exige o código `RECUSADA_DEPOIS_DO_HASH`. Nenhum teste foi apagado. No `next dev`, a ação de entrar mandada a `/termos`, `/` e `/privacidade` (inclusive com `next-router-prefetch`) contou na chave `encaminhado`, e não no IP de quem mandou; o POST direto em `/entrar` segue contado pelo IP.

Em 08/12/2026, na conclusão (sem commit): `npx vitest run` passou com 61 arquivos e 775 testes; `npx tsc --noEmit` e `npx eslint .` sem erros nem avisos. Testes novos: janela fixa, chaves em HMAC e espera crescente, também com pedidos simultâneos (`limite-de-taxa.test.ts`); 5 senhas erradas livres por nome e espera que dobra até 1 hora e para em 100 erros, nome inexistente com a mesma espera, navegador reconhecido (nasce só depois do código do 2FA e deixa de valer quando a senha muda), muita gente atrás do mesmo IP, 10 entradas certas por nome por dia, a conta dos 351 hashes por dia e o que para quando a parte aberta acaba, 30 códigos do 2FA por IP com o acerto devolvendo a vaga (`(autenticacao)/acoes.test.ts`); tetos diários das ações com senha nas configurações, por usuário e por IP, e o orçamento reservado de quem tem sessão aberta (`configuracoes/acoes.test.ts`); registro do aceite dos termos e cadastro que falha sem deixar conta sem aceite (`conta-por-usuario.test.ts`); segredo em uso com e sem rotação (`ambiente.test.ts`) e códigos de recuperação que continuam valendo depois da rotação (`codigos-de-recuperacao.test.ts`); migração das contas antigas com dados em todas as tabelas do usuário, sem mudar contagem, soma nem conteúdo de nenhuma (`banco/migracao-0006.test.ts`); mês em que os estornos passam dos gastos, nos gráficos (`desenho.test.ts`). Saíram com a regra que testavam: o teto de 8 tentativas por nome no mesmo IP e o de 100 hashes por IP por dia, trocados pela espera por nome e pelo orçamento do app. Mudaram com o comportamento: o teto de contas novas por dia no app, de 300 para 100; a nota do dia mais apertado, que diz só o dia; os dois hashes da troca de senha, agora conferidos no teste dos 20 por usuário por dia. O E2E, com mudanças em `acessibilidade.spec.ts`, `autenticacao.spec.ts` e `lancamentos.spec.ts`, e o build não rodaram nesta fase.

Em 08/12/2026, fechamento da conclusão (commit desta etapa): `npx vitest run` passou com 66 arquivos e 832 testes; `npx tsc --noEmit` e `npx eslint .` sem erros nem avisos; `npx next build` sem erro; `npx playwright test` passou com 71 execuções no build de produção (desktop e celular, claro e escuro), e `lancamentos.spec.ts` passou de novo duas vezes seguidas (16 execuções) depois do último ajuste. Desde a entrada anterior entraram os testes das correções das auditorias: teto de leitura em bytes da exportação, da conferência e da importação (`configuracoes/dados/acoes.test.ts`, `dados.test.ts`), tetos de gravação por linhas (`cartoes`, `contas-fixas`, `lancamentos` e `planejamento/acoes.test.ts`), a nota do dia mais apertado varrendo todos os dias do mês e as quatro larguras (`desenho.test.ts`), a data do "Só conta a partir de" e as faturas de qualquer mês na seção Cartões do painel, e as variáveis de responsável e contato de privacidade exigidas em produção publicada (`ambiente.test.ts`). Um seletor do E2E (`getByText('Passo 1 de 4')`) passou a exigir o texto exato, porque o anúncio de rota do Next repete o título e o modo estrito acusava dois elementos de vez em quando. `npm audit`: 4 moderadas, todas do esbuild antigo trazido pelo `drizzle-kit` (ferramenta de migração, fora do app servido); a única correção oferecida volta o `drizzle-kit` para a 0.18.1. Varredura de segredos por regex no histórico inteiro e na árvore: só os exemplos com `...` e `SENHA`, que o `.gitleaks.toml` permite. Nenhum arquivo de `.next/static` contém o zod.

### Desempenho

Medição de laboratório, sem dados de campo: build de produção servido por `next start` na própria máquina (HTTP/1.1, sem CDN), cache desligado, rede 4G lenta do Chrome e CPU 4x mais lenta, celular de 412 px com densidade 1,75. O painel e os relatórios foram medidos com a conta de exemplo. A medição de 04/12 usou o rastro do DevTools; a de 07/12, Playwright com CDP (`.dados/visual/medir-lcp.mjs`), então a comparação é aproximada.

| Métrica | 04/12/2026 | 07/12/2026 | 08/12/2026 |
| --- | --- | --- | --- |
| LCP da landing | 2,16 s | 1,96 s | 1,91 s |
| LCP do painel | 2,15 s | 2,22 s | 2,23 s |
| LCP dos relatórios | não medido | 2,20 s | 2,16 s |
| CLS (landing e telas logadas medidas) | 0 | 0 | 0 |
| JS comprimido por tela | 160 a 172 KB | 173 a 195 KB | 177 a 206 KB |

Em 08/12, a primeira medição achou o zod inteiro (114 KB sem compressão) no navegador: a tela das boas-vindas importava uma função pura de `boas-vindas/regras.ts`, que também definia o `zDia`. O `zDia` foi para `src/servidor/validacao.ts`, e o JS das telas logadas caiu de 219 a 237 KB para 190 a 206 KB. O que sobra acima de 07/12 são os formulários de contas e cartões e a importação, que a área logada carrega junto.

O JS cresceu com a troca de página animada, os estados de carregamento e a leitura interativa dos gráficos (detalhes em `.dados/visual/desempenho-depois.md`). Numa carga completa de uma tela com `loading.tsx`, a página só aceita toque cerca de 435 ms depois do `load`: o React revela o conteúdo em lotes de até 300 ms, e o esqueleto sai numa transição de cerca de 100 ms. Parte do tempo é fila de conexão do HTTP/1.1 local; em produção, com HTTP/2 e CDN, a medição precisa ser refeita.

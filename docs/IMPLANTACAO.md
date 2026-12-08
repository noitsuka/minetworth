# Implantação

Como colocar a MiNetworth no ar com GitHub, Neon e Vercel sem misturar ambientes. Nada disto foi executado ainda: publicar depende de autorização do responsável pelo projeto.

## Ambientes

| Ambiente | Banco | Dados | Quem acessa |
| --- | --- | --- | --- |
| Desenvolvimento | PGlite local (`npm run banco`) | fictícios (`npm run exemplo`) | quem roda o projeto |
| Testes automatizados | PGlite em memória, criado a cada execução | fictícios, descartados | CI |
| Preview (Vercel) | projeto Neon **separado** do de produção | fictícios | equipe, com Deployment Protection |
| Produção | projeto Neon de produção | reais | usuários |

Preview nunca recebe a URL de produção. A integração Vercel–Neon sem branching injeta a URL de produção também no Preview, e um branch criado a partir de produção carrega os dados reais e herda a senha do papel. Por isso o banco de Preview é outro projeto Neon, com papéis e senhas próprios.

## 1. Banco (Neon)

1. Crie dois projetos: `minetworth-producao` e `minetworth-testes`. Região: AWS São Paulo (`aws-sa-east-1`), para os dados ficarem no Brasil. PostgreSQL 18. Fixe o compute em 0,25 CU, no mínimo e no máximo (ver "Custos e cotas").
2. Em cada projeto, o papel dono criado pelo Neon roda só as migrações. Guarde a URL **direta** (sem `-pooler`) dele como `DATABASE_URL_MIGRACAO`, fora da Vercel.
3. Rode as migrações a partir da sua máquina ou de um job manual, nunca no build da Vercel:

   ```bash
   DATABASE_URL_MIGRACAO="postgres://dono:...@ep-...sa-east-1.aws.neon.tech/neondb?sslmode=require" npm run db:migrar
   ```

   Num banco que já exista, rode `npm run db:migrar` antes de publicar uma versão que traga migração nova, porque o código já lê as colunas novas. As últimas são a 0003 (conta onde o dinheiro da meta fica guardado, `meta.conta_id`), a 0004 (dia preferido da série, `recorrencia.dia_preferido`), a 0005 (data e valor de cada transação como vieram no arquivo importado, `lancamento.importado_data` e `lancamento.importado_valor`) e a 0006 (nome de usuário, e-mail opcional, tabela `codigo_de_recuperacao` e a saída da `rate_limit`, que ficou sem uso). Num banco em que o papel `minetworth_web` (passo 4) foi criado antes da 0006, dê a ele a tabela nova logo depois do `db:migrar`, senão o cadastro, a escolha de nome, a recuperação e a geração de códigos falham com `permission denied`:

   ```sql
   GRANT SELECT, INSERT, UPDATE, DELETE ON codigo_de_recuperacao TO minetworth_web;
   ```

   O GRANT da `rate_limit` sai junto com a tabela. Use só `db:migrar`, nunca `drizzle-kit push`: a 0003 foi ajustada à mão para `ON DELETE SET NULL ("conta_id")`, e o `push` gera a chave estrangeira a partir do esquema, sem a lista de colunas, de modo que excluir uma conta ligada a uma meta tentaria anular `usuario_id` e falharia.

4. Crie o papel de login da aplicação, com senha gerada, e dê a ele só o necessário:

   ```sql
   CREATE ROLE minetworth_web LOGIN PASSWORD 'gere-uma-senha-longa-e-aleatoria';
   GRANT USAGE ON SCHEMA public TO minetworth_web;
   GRANT SELECT, INSERT, UPDATE, DELETE
     ON "user", session, account, verification, two_factor, codigo_de_recuperacao, limite_de_taxa
     TO minetworth_web;
   -- As tabelas financeiras só são acessadas pelo papel com RLS:
   GRANT minetworth_app TO minetworth_web;
   ```

   A URL **pooled** (com `-pooler`) desse papel é a `DATABASE_URL` da aplicação, com `sslmode=require`.
5. Confira que o papel não contorna RLS:

   ```sql
   SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = 'minetworth_web';  -- false, false
   SELECT pg_has_role('minetworth_web', 'neon_superuser', 'member');                -- false
   ```

   A segunda consulta importa no Neon: papéis criados pelo Console ou pela API entram em `neon_superuser`, que tem `BYPASSRLS` (https://neon.com/docs/manage/roles, acesso em 07/12/2026). Crie o papel pelo SQL do passo 4.
6. Backups sem custo: o plano gratuito guarda 6 horas de histórico para restauração e 1 snapshot manual. Tire o snapshot antes de cada migração. Para ter uma cópia mais antiga que 6 horas, faça um `pg_dump` periódico na sua máquina, cifrado (por exemplo com `age` ou `gpg`) e guardado fora do GitHub. Nunca guarde o dump como artifact do GitHub Actions: num repositório público, qualquer usuário logado baixa os artifacts. Antes do lançamento, faça um teste de restauração: crie um branch a partir de um ponto no tempo e confira as contas de um usuário de teste.

## 2. Domínio e e-mail: não precisam

O app não manda e-mail. A conta é só nome de usuário e senha, e a senha esquecida volta pelos códigos de recuperação que a pessoa guarda ao criar a conta. O endereço que a Vercel dá ao projeto (`https://<projeto>.vercel.app`) já tem HTTPS e serve como `BETTER_AUTH_URL`. Um domínio próprio é opcional e não muda nada no código.

O que a validação do ambiente (`servidor/ambiente.ts`) recusa em produção: `BETTER_AUTH_URL` sem `https://`, salvo `localhost`, `127.0.0.1` e `[::1]`, porque o cookie de sessão é `Secure` e não volta por HTTP. Uma linha vazia, copiada do `.env.exemplo`, conta como variável ausente. O ambiente é validado na primeira leitura; com um problema, toda página ou ação que usa o banco ou a autenticação falha, e o log do servidor mostra a variável e o motivo.

O `BETTER_AUTH_SECRET` assina as sessões e também é a chave dos verificadores dos códigos de recuperação (derivada por HKDF, com rótulo próprio). Trocar o valor encerra todas as sessões e invalida todos os códigos já entregues: quem esquecer a senha depois disso não recupera a conta. Troque só se o segredo vazar, e avise no app para todos gerarem códigos novos em Configurações.

Para rodar o build de produção na sua máquina (`npm run build` e `npx next start -p <porta>`), basta o `.env.local` com `BETTER_AUTH_URL=http://localhost:<porta>`.

## 3. Aplicação (Vercel)

1. Importe o repositório, que precisa estar na sua conta pessoal do GitHub: no Hobby, a Vercel não conecta projeto a repositório de organização. Framework: Next.js. Região das funções: São Paulo (`gru1`), perto do banco.
2. Variáveis de ambiente, todas marcadas como **Sensitive**, separadas por ambiente:

   | Variável | Production | Preview | Development |
   | --- | --- | --- | --- |
   | `DATABASE_URL` | pooled, papel `minetworth_web`, projeto de produção | pooled, projeto de testes | não usar (local usa `.env.local`) |
   | `BETTER_AUTH_SECRET` | 32 bytes aleatórios | outro valor | outro valor |
   | `BETTER_AUTH_URL` | endereço de produção, com `https://` (o `*.vercel.app` serve) | URL fixa do preview, com `https://`, se houver | — |
   | `RESPONSAVEL_PELOS_DADOS` | nome do controlador | idem | — |
   | `EMAIL_DE_PRIVACIDADE` | contato para titulares | idem | — |

   Gere segredos com `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`. Nenhuma variável usa o prefixo `NEXT_PUBLIC_`.
3. Ative a Deployment Protection (Vercel Authentication) para os Preview Deployments. Ela existe em todos os planos; a Password Protection não existe no Hobby (https://vercel.com/docs/deployment-protection, acesso em 07/12/2026).
4. Em PRs de forks, mantenha ativa a exigência de autorização para deploys (Git Fork Protection). Previews de forks nunca recebem variáveis de produção.
5. Não use `vercel env pull` com variáveis de produção numa máquina compartilhada.
6. O `.npmrc` do repositório (`ignore-scripts=true`) vale também na instalação de dependências da Vercel: nenhum pacote roda script de instalação no build. O build não depende desses scripts, porque o esbuild acha o binário pelo pacote opcional da plataforma.

## 4. GitHub

1. Ative Secret Scanning e Push Protection (gratuitos em repositório público).
2. Ative Dependabot alerts e security updates. Os PRs de versão vêm de `.github/dependabot.yml`.
3. Proteja o branch `main`: PR obrigatório, CI (`verificar`, `e2e`, `segredos`) e CodeQL passando.
4. Em Settings → Actions, deixe o `GITHUB_TOKEN` padrão como somente leitura; os workflows pedem só o que precisam.
5. Habilite "Private vulnerability reporting" para receber relatos de segurança.

## 5. Custos e cotas

Levantamento de 07/12/2026 (`.dados/produto/custos.md`, com as fontes), revisto em 08/12/2026 depois da saída do e-mail. O app usa só os planos gratuitos da Vercel (Hobby) e do Neon (Free): sem domínio e sem provedor de e-mail. Esses planos não cobram excedente, e nenhum deles cobra sem cartão cadastrado. Isso não garante o app no ar: quando uma cota acaba, uma parte do serviço para.

| Serviço | Cota gratuita | Quando acaba | Fonte |
| --- | --- | --- | --- |
| Vercel Hobby | 4 h de CPU ativa, 1 milhão de invocações e 360 GB-h de memória por mês; logs por 1 hora; Firewall com 1 regra de rate limit | a Vercel pode pausar a conta inteira, todos os projetos dela, com `503 DEPLOYMENT_PAUSED`, e a pausa não volta sozinha. Ninguém entra, nem a landing abre; os dados continuam no Neon | https://vercel.com/docs/plans/hobby, https://vercel.com/docs/limits/fair-use-guidelines |
| Neon Free | 100 CU-h por projeto por mês (400 h com 0,25 CU), 1 GB por projeto, 6 h de histórico | o compute fica suspenso até o mês seguinte: toda tela que lê o banco, inclusive entrar e criar conta, mostra a página de erro; a landing, que não toca o banco, continua no ar. Os dados continuam lá | https://neon.com/docs/introduction/plans, https://neon.com/faqs/free-plan-limits-and-quotas |

Onde o app gasta cada cota:

- CPU da Vercel: o maior custo é o hash da senha (scrypt com 128 MiB), cerca de 0,34 s por hash numa máquina de desenvolvimento (medido em 08/12/2026; a Vercel pode ser mais lenta). As 4 h do mês dão para algo como 40 mil hashes. Fazem um hash: cada entrada, mesmo com nome inexistente (para não revelar quem tem conta), cada cadastro, cada recuperação de senha cujo código confere, e nas configurações gerar códigos, ativar ou desativar o 2FA e excluir a conta, mesmo com a senha errada. Trocar a senha faz dois, porque o Better Auth calcula o hash da nova antes de conferir a atual. O resto das telas custa pouco perto disso.
- CU-h do Neon: o banco fica acordado por 5 minutos depois de cada acesso, e é o tempo acordado que gasta. Uma requisição a cada 4 ou 5 minutos, o mês todo, basta para esgotar as 400 h por volta do 17º dia.
- Armazenamento do Neon: cada conta nova grava poucas linhas (usuário, conta, sessão, preferências, categorias padrão e 10 códigos); o que pesa são os lançamentos de quem usa.

Os limites do próprio app (números em `docs/SEGURANCA.md`):

- Hashes de senha: 100 por IP por dia, somando todas as telas acima, contados antes do hash (trocar a senha conta dois). No teto, a tela diz que houve tentativas demais com senha naquela conexão e pede para tentar daqui a algumas horas. IPv6 conta pelo prefixo /64, que um provedor comum entrega inteiro a cada cliente. A delegação residencial recomendada no Brasil é /56, ou 256 prefixos /64 por casa, o que esgotaria as 4 h do mês em menos de 2 dias; a borda da Vercel atendia só por IPv4 na revisão de 08/12/2026 (nenhum registro AAAA), então isso não pesa hoje. Numa hospedagem com IPv6, agrupe a cota de hashes por /56 ou /48 e mantenha os limites de entrada e recuperação em /64.
- Cadastro: 3 contas por IP por hora e 10 por dia, e 300 contas novas por dia no app inteiro, pela data de Brasília. No teto, a tela diz que as contas novas do dia acabaram e pede para tentar amanhã. Isso segura o armazenamento e a CPU dos cadastros em uns 100 s de CPU por dia, no pior caso. Além disso, 20 tentativas de cadastro por IP por hora que não voltam, nem com senha recusada por vazamento (cada uma consulta o Have I Been Pwned).
- Entrada: 30 tentativas por IP a cada 15 minutos, 8 por nome no mesmo IP e 50 por nome no total.
- Recuperação: 10 por IP por hora e 30 por dia. Por nome, 5 por hora e 10 por dia, contando só as falhas do segundo fator com o código de recuperação certo; no teto por nome, a tela dá a mesma recusa genérica de sempre. O hash só acontece depois de o código e o segundo fator conferirem; quem perde a corrida para outro pedido com o mesmo código já fez o hash e não devolve a vaga.
- Ações reenviadas: quando um POST chega a uma página que não tem a ação, o Next o reenvia por fetch à página que tem (`next/dist/server/app-render/action-handler.js`, `createForwardedActionResponse`), pelo endereço público. Na Vercel esse segundo pedido passa de novo pela borda e chegaria com o IP da função, e não o de quem mandou. Por isso todos os pedidos reenviados (cabeçalho `x-action-forwarded`) contam numa chave só, `encaminhado`, em todos os limites por IP acima (`ipDaRequisicao`). O app não reenvia ações no uso normal; o comportamento da borda nesse reenvio não foi testado num deploy, e o app não depende dele.
- Ações com senha nas configurações: 5 por usuário e 20 por IP a cada 15 minutos; gravações: 60 por minuto por usuário.

O que esses limites não seguram: no teto de hashes, um IP gasta perto de 34 s de CPU por dia, uns 17 minutos por mês, 7% da cota. Sem esse teto, somando a entrada (30 a cada 15 minutos) e as quatro ações de senha das configurações (20 por IP a cada 15 minutos cada uma, e a troca de senha com dois hashes), um IP com algumas contas próprias chegava a 130 hashes a cada 15 minutos e esgotava as 4 h em uns 3 dias. Com o teto, são precisos uns 15 IPs (ou prefixos /64) no limite o mês todo, ou mais IPs por menos tempo; muitos IPs também mantêm o Neon acordado. Contra isso, o que existe sem custo é a regra de rate limit do Firewall da Vercel (item 4 abaixo) e o acompanhamento semanal. O teto tem um preço: quem divide o IP com um atacante (rede de empresa, operadora com CGNAT) fica sem entrar até a janela de 24 horas acabar. O número está em `cotaDeHashes`, em `src/servidor/limite-de-taxa.ts`; atrito contra robôs fecharia mais, e é decisão do responsável pelo projeto.

Configuração que protege as cotas:

1. Não cadastre cartão na Vercel, no Neon nem no GitHub deste projeto. Não inicie o teste do Pro.
2. No Neon, compute fixo em 0,25 CU (mínimo e máximo iguais).
3. Monitor de disponibilidade, se houver, só na landing (`/`), que não toca o banco. Uma requisição a cada 5 minutos numa página com banco gasta 180 CU-h no mês, e a cota acaba no 17º dia.
4. Uma regra de rate limit no Firewall da Vercel (a única do Hobby), por IP, para todo POST, em qualquer caminho: 60 por minuto, o mesmo teto de gravações de um usuário (`limitarEscritas`). Todo POST do app é uma Server Action (a única rota própria, a exportação de dados, só aceita GET), então a regra não precisa de condição de cabeçalho. Não use um número menor: "Paguei", salvar e duplicar lançamentos também são Server Actions, e quem marca várias contas como pagas em seguida, ou uma casa atrás do mesmo IP, levaria 429 da borda, que o Next mostra como erro genérico. A regra segura invocações e CPU de pedidos em massa; a CPU dos hashes de senha fica com o teto de 100 por IP por dia do app. Não filtre por caminho: o Next escolhe a ação pelo cabeçalho `next-action`, não pelo caminho, e reenvia à página certa (ver "Ações reenviadas" acima). `/api/auth` não existe.
5. A região das funções é `gru1`, perto do banco.

Toda semana, cerca de 5 minutos: Usage da Vercel (CPU, invocações, memória) e Usage do Neon (CU-h dos dois projetos, armazenamento). Sinal de alerta: metade de qualquer cota gasta antes do dia 15.

## 6. Antes de tornar o repositório público

- [ ] `gitleaks git --redact` sem achados no histórico completo, inclusive branches e tags.
- [ ] Nenhum `.env*` versionado além de `.env.exemplo`; nenhum dump de banco, captura com dados reais ou log.
- [ ] Se qualquer credencial já tiver sido commitada, troque-a no provedor. Reescrever o histórico não torna uma credencial exposta segura de novo.
- [ ] Revisar `docs/` e o README em busca de caminhos locais, nomes e e-mails pessoais.
- [ ] Next.js na versão de segurança mais recente da linha 16.5. A release de segurança anunciada para 15/12/2026 corrige oito falhas altas na linha 16.5.x (https://nextjs.org/blog/upcoming-nextjs-security-release-december-2026, acesso em 07/12/2026): não publique antes de atualizar `next` e `eslint-config-next` e rodar tsc, eslint, vitest e E2E.
- [ ] `npm audit` sem vulnerabilidades altas ou críticas.

## 7. Checklist de publicação

1. Código e histórico revisados (item 6), com o Next.js da release de segurança de 15/12/2026 ou posterior.
2. Migrações aplicadas no banco de produção pelo papel dono, até a última de `drizzle/`, antes do deploy, com snapshot tirado antes. Se o papel `minetworth_web` já existia antes da 0006, o GRANT da `codigo_de_recuperacao` (item 3 da seção 1).
3. Papel `minetworth_web` sem `BYPASSRLS`, fora de `neon_superuser` e membro de `minetworth_app`.
4. Variáveis de produção conferidas; Preview apontando para o projeto de testes.
5. Endereço de produção com HTTPS (o `*.vercel.app` ou um domínio próprio) igual ao `BETTER_AUTH_URL`.
6. Compute do Neon fixo em 0,25 CU e regra de rate limit do Firewall ativa (item 5).
7. Teste manual em produção com uma conta nova: cadastro (a tela mostra os 10 códigos de recuperação), lançamento, saída, recuperação da senha com um código, geração de códigos novos em Configurações, exclusão da conta.
8. Teste de restauração de backup feito.
9. Política de privacidade com responsável e contato preenchidos.
10. Riscos pendentes registrados em `docs/CONTINUIDADE.md`.

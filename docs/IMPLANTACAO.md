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

   Num banco que já exista, rode `npm run db:migrar` antes de publicar uma versão que traga migração nova, porque o código já lê as colunas novas. As últimas são a 0003 (conta onde o dinheiro da meta fica guardado, `meta.conta_id`), a 0004 (dia preferido da série, `recorrencia.dia_preferido`) e a 0005 (data e valor de cada transação como vieram no arquivo importado, `lancamento.importado_data` e `lancamento.importado_valor`). Use só `db:migrar`, nunca `drizzle-kit push`: a 0003 foi ajustada à mão para `ON DELETE SET NULL ("conta_id")`, e o `push` gera a chave estrangeira a partir do esquema, sem a lista de colunas, de modo que excluir uma conta ligada a uma meta tentaria anular `usuario_id` e falharia.

4. Crie o papel de login da aplicação, com senha gerada, e dê a ele só o necessário:

   ```sql
   CREATE ROLE minetworth_web LOGIN PASSWORD 'gere-uma-senha-longa-e-aleatoria';
   GRANT USAGE ON SCHEMA public TO minetworth_web;
   GRANT SELECT, INSERT, UPDATE, DELETE
     ON "user", session, account, verification, two_factor, rate_limit, limite_de_taxa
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

## 2. E-mail (Resend)

Sem domínio próprio, o remetente é `onboarding@resend.dev`, e a Resend só entrega no e-mail do dono da conta da Resend; para qualquer outro endereço responde 403 (https://resend.com/docs/knowledge-base/403-error-resend-dev-domain, acesso em 07/12/2026). O `*.vercel.app` não serve de remetente, porque a zona DNS é da Vercel e não aceita os registros SPF e DKIM do projeto. A validação do ambiente recusa os dois remetentes em produção, e o Preview também roda com `NODE_ENV=production`: sem um domínio próprio verificado na Resend, nenhum deploy na Vercel sobe, nem Production nem Preview. Publicar exige, portanto, comprar um domínio (ver "Custos e cotas").

1. Verifique na Resend um subdomínio de envio do domínio próprio, por exemplo `avisos.seu-dominio.com.br` (registros SPF, DKIM e DMARC no DNS). Comece o DMARC com `p=none` e um endereço em `rua=` para receber os relatórios.
2. Crie uma chave de envio restrita a esse domínio.
3. `EMAIL_REMETENTE` no formato `MiNetworth <nao-responda@avisos.seu-dominio.com.br>`.

O que a validação do ambiente (`servidor/ambiente.ts`) recusa em produção. O ambiente é validado na primeira leitura; com um problema, toda página ou ação que usa o banco ou a autenticação falha, e o log do servidor mostra a variável e o motivo.

- Sem `RESEND_API_KEY`: sem a chave, nenhum e-mail sairia.
- Com `RESEND_API_KEY` e sem `EMAIL_REMETENTE`, ou com remetente em `.localhost`, `.test`, `.invalid`, `.example`, `example.com`, `vercel.app` ou o `seu-dominio` do `.env.exemplo`: a Resend recusaria todos os envios.
- Remetente em `resend.dev`: a Resend só entregaria ao dono da conta dela, e o cadastro de qualquer outra pessoa ficaria sem confirmação.
- `BETTER_AUTH_URL` sem `https://`, salvo `localhost`, `127.0.0.1` e `[::1]`: os links dos e-mails levam tokens.

Uma linha vazia, como `RESEND_API_KEY=` copiada do `.env.exemplo`, conta como variável ausente.

O que o app sabe de cada e-mail. Quando a Resend responde 2xx, o log registra `email_aceito` com o tipo e o id da Resend; numa recusa, `email_recusado` com o tipo, o status HTTP e o `name` da Resend (`validation_error`, `daily_quota_exceeded`…). O endereço e o link nunca vão para o log. Aceito quer dizer que a Resend recebeu a mensagem, não que ela chegou à caixa de entrada; a entrega só aparece no painel da Resend. No cadastro e no reenvio feito pela entrada, a tela mostra o resultado: aceito, não enviado ou, sem chave, gravado em arquivo. No pedido de nova senha, o envio continua em segundo plano, porque esperar o provedor só quando a conta existe revelaria quem tem conta; a tela não afirma que o e-mail saiu.

Para rodar o build de produção na sua máquina sem a Resend (`npm run build` e `npx next start`), defina `EMAIL_EM_ARQUIVO_SO_PARA_TESTES=sim`: os e-mails vão para `.dados/emails`, como nos testes E2E. Nunca defina essa variável na Vercel.

Para ver um e-mail de verdade antes de ter domínio, crie uma conta gratuita na Resend e ponha no `.env.local` a chave e `EMAIL_REMETENTE=MiNetworth <onboarding@resend.dev>`. Só o e-mail do dono da conta da Resend recebe; os outros dão 403, e a tela de cadastro diz que o e-mail não saiu. Isso vale só no `npm run dev`: em produção, inclusive no Preview, a validação recusa esse remetente. O `npm run test:e2e` roda em modo de produção, mas passa a chave vazia ao app e grava os e-mails em arquivo.

O e-mail do titular e o texto das mensagens saem do Brasil para a Resend (EUA); o nome não vai nos e-mails. A política de privacidade apoia essa transferência no art. 33, IX da LGPD, o que é uma interpretação; adotar as cláusulas-padrão contratuais da ANPD (Resolução CD/ANPD nº 19/2024) com o provedor é o caminho mais seguro, e cabe ao responsável decidir antes de publicar.

## 3. Aplicação (Vercel)

1. Importe o repositório, que precisa estar na sua conta pessoal do GitHub: no Hobby, a Vercel não conecta projeto a repositório de organização. Framework: Next.js. Região das funções: São Paulo (`gru1`), perto do banco.
2. Variáveis de ambiente, todas marcadas como **Sensitive**, separadas por ambiente:

   | Variável | Production | Preview | Development |
   | --- | --- | --- | --- |
   | `DATABASE_URL` | pooled, papel `minetworth_web`, projeto de produção | pooled, projeto de testes | não usar (local usa `.env.local`) |
   | `BETTER_AUTH_SECRET` | 32 bytes aleatórios | outro valor | outro valor |
   | `BETTER_AUTH_URL` | domínio de produção, com `https://` | URL fixa do preview, com `https://`, se houver | — |
   | `RESEND_API_KEY` | chave restrita ao domínio | chave da mesma conta (obrigatória: o Preview também roda com `NODE_ENV=production`). A Resend não tem chave de teste: o Preview gasta a mesma cota diária da produção | — |
   | `EMAIL_REMETENTE` | remetente do domínio verificado (obrigatório com a chave) | idem | — |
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

Levantamento de 07/12/2026 (`.dados/produto/custos.md`, com as fontes). Os planos gratuitos da Vercel (Hobby), do Neon (Free) e da Resend (Free) não cobram excedente, e nenhum deles cobra sem cartão cadastrado. Isso não garante o app no ar: quando uma cota acaba, uma parte do serviço para. O único custo previsto é o domínio, e sem ele o app não sobe na Vercel.

| Serviço | Cota gratuita | Quando acaba | Fonte |
| --- | --- | --- | --- |
| Domínio `.br` | não há; cerca de R$ 40 por ano no Registro.br (confira o preço lá antes de comprar) | sem domínio verificado na Resend, nenhum deploy sobe: a validação recusa o remetente `resend.dev`, que só entrega ao dono da conta da Resend | https://registro.br/ajuda/precos/ |
| Resend Free | 100 e-mails por dia e 3.000 por mês, divididos entre Production e Preview; a cota diária zera à meia-noite UTC (21h em Brasília) | a API responde 429 e não guarda o e-mail para depois | https://resend.com/docs/knowledge-base/account-quotas-and-limits |
| Vercel Hobby | 4 h de CPU ativa, 1 milhão de invocações e 360 GB-h de memória por mês; logs por 1 hora; Firewall com 1 regra de rate limit | a Vercel pode pausar a conta inteira, todos os projetos dela, com `503 DEPLOYMENT_PAUSED`, e a pausa não volta sozinha | https://vercel.com/docs/plans/hobby, https://vercel.com/docs/limits/fair-use-guidelines |
| Neon Free | 100 CU-h por projeto por mês (400 h com 0,25 CU), 1 GB por projeto, 6 h de histórico | o compute fica suspenso até o mês seguinte; os dados continuam lá | https://neon.com/docs/introduction/plans, https://neon.com/faqs/free-plan-limits-and-quotas |

Configuração que protege as cotas:

1. Não cadastre cartão na Vercel, no Neon, na Resend nem no GitHub deste projeto, e não compre o domínio pela Vercel. Não inicie o teste do Pro.
2. No Neon, compute fixo em 0,25 CU (mínimo e máximo iguais). Cada acesso mantém o banco acordado por mais 5 minutos, e é o tempo acordado que gasta CU-h.
3. Monitor de disponibilidade, se houver, só na landing (`/`), que não toca o banco. Uma requisição a cada 5 minutos numa página com banco gasta 180 CU-h no mês, e a cota acaba no 17º dia.
4. Uma regra de rate limit no Firewall da Vercel (a única do Hobby), por IP, para POST em `/entrar`, `/criar-conta`, `/recuperar-senha` e `/redefinir-senha`. As Server Actions fazem POST no caminho da página; `/api/auth` só recebe GET.
5. A região das funções é `gru1`, perto do banco.

Os limites do próprio app (`docs/SEGURANCA.md`): no máximo 5 e-mails por dia para o mesmo endereço em cada tipo, um reenvio da confirmação a cada 5 minutos por endereço e, por IP, 10 cadastros, 10 reenvios e 10 pedidos de nova senha por dia. Um IP sozinho dispara no máximo 30 e-mails por dia, um terço do teto de 90 envios pela Resend. Atingido esse teto, o cadastro e o pedido de nova senha avisam que os e-mails do dia acabaram, em vez de dizer que o link saiu. Três IPs com contas próprias, ou mais IPs com endereços de outras pessoas, ainda esgotam a cota do dia; fechar isso pede atrito contra robôs no cadastro ou um plano pago de e-mail.

O teto de 90 é contado no banco de cada ambiente. Production e Preview têm 90 cada um, e os dois somados passam dos 100 por dia da conta da Resend: cada e-mail mandado pelo Preview tira folga da produção. O app também não conta o mês. Só a produção, no teto todos os dias, chega a 2.700 e-mails em 30 dias, e o que o Preview mandar se soma a isso até os 3.000. Quando a Resend recusa antes do teto do app, o cadastro mostra "O e-mail não saiu", e o pedido de nova senha, que corre em segundo plano, não mostra nada.

Toda semana, cerca de 5 minutos: Usage da Vercel (CPU, invocações, memória), Usage do Neon (CU-h dos dois projetos, armazenamento) e a Resend (envios do dia, devoluções e reclamações). Sinal de alerta: metade de qualquer cota gasta antes do dia 15.

## 6. Antes de tornar o repositório público

- [ ] `gitleaks git --redact` sem achados no histórico completo, inclusive branches e tags.
- [ ] Nenhum `.env*` versionado além de `.env.exemplo`; nenhum dump de banco, captura com dados reais ou log.
- [ ] Se qualquer credencial já tiver sido commitada, troque-a no provedor. Reescrever o histórico não torna uma credencial exposta segura de novo.
- [ ] Revisar `docs/` e o README em busca de caminhos locais, nomes e e-mails pessoais.
- [ ] Next.js na versão de segurança mais recente da linha 16.5. A release de segurança anunciada para 15/12/2026 corrige oito falhas altas na linha 16.5.x (https://nextjs.org/blog/upcoming-nextjs-security-release-december-2026, acesso em 07/12/2026): não publique antes de atualizar `next` e `eslint-config-next` e rodar tsc, eslint, vitest e E2E.
- [ ] `npm audit` sem vulnerabilidades altas ou críticas.

## 7. Checklist de publicação

1. Código e histórico revisados (item 6), com o Next.js da release de segurança de 15/12/2026 ou posterior.
2. Migrações aplicadas no banco de produção pelo papel dono, até a última de `drizzle/`, antes do deploy, com snapshot tirado antes.
3. Papel `minetworth_web` sem `BYPASSRLS`, fora de `neon_superuser` e membro de `minetworth_app`.
4. Variáveis de produção conferidas; Preview apontando para o projeto de testes.
5. Domínio com HTTPS e DNS do e-mail validados na Resend.
6. Compute do Neon fixo em 0,25 CU e regra de rate limit do Firewall ativa (item 5).
7. Teste manual em produção com uma conta nova: cadastro (a tela deve dizer que o serviço de e-mail aceitou a mensagem), confirmação, lançamento, exclusão da conta.
8. Teste de restauração de backup feito.
9. Política de privacidade com responsável e contato preenchidos.
10. Riscos pendentes registrados em `docs/CONTINUIDADE.md`.

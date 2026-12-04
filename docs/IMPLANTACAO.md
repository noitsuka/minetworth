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

1. Crie dois projetos: `minetworth-producao` e `minetworth-testes`. Região: AWS São Paulo (`aws-sa-east-1`), para os dados ficarem no Brasil. PostgreSQL 18.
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
5. Confira que o papel não contorna RLS: `SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = 'minetworth_web';` deve devolver `false, false`.
6. Backups: o plano gratuito do Neon guarda histórico para restauração por poucas horas (6 h quando esta documentação foi escrita). Para dados reais, avalie um plano com janela maior e faça um teste de restauração antes do lançamento, criando um branch a partir de um ponto no tempo e conferindo as contas de um usuário de teste.

## 2. E-mail (Resend)

1. Verifique um domínio próprio na Resend (registros SPF, DKIM e DMARC no DNS).
2. Crie uma chave de envio restrita a esse domínio.
3. `EMAIL_REMETENTE` no formato `MiNetworth <nao-responda@seu-dominio>`.

`RESEND_API_KEY` é obrigatória em produção. Os e-mails saem em segundo plano, depois da resposta, então sem a chave o cadastro pareceria funcionar e nenhum e-mail sairia. Por isso a validação do ambiente (`servidor/ambiente.ts`) recusa a configuração sem ela: o ambiente é validado na primeira leitura, e daí em diante toda página ou ação que usa o banco ou a autenticação falha, com "RESEND_API_KEY é obrigatória em produção" no log do servidor.

Para rodar o build de produção na sua máquina sem a Resend (`npm run build` e `npx next start`), defina `EMAIL_EM_ARQUIVO_SO_PARA_TESTES=sim`: os e-mails vão para `.dados/emails`, como nos testes E2E. Nunca defina essa variável na Vercel.

O nome e o e-mail do titular saem do Brasil para a Resend (EUA). A política de privacidade apoia essa transferência no art. 33, IX da LGPD, o que é uma interpretação; adotar as cláusulas-padrão contratuais da ANPD (Resolução CD/ANPD nº 19/2024) com o provedor é o caminho mais seguro, e cabe ao responsável decidir antes de publicar.

## 3. Aplicação (Vercel)

1. Importe o repositório. Framework: Next.js. Região das funções: São Paulo (`gru1`), perto do banco.
2. Variáveis de ambiente, todas marcadas como **Sensitive**, separadas por ambiente:

   | Variável | Production | Preview | Development |
   | --- | --- | --- | --- |
   | `DATABASE_URL` | pooled, papel `minetworth_web`, projeto de produção | pooled, projeto de testes | não usar (local usa `.env.local`) |
   | `BETTER_AUTH_SECRET` | 32 bytes aleatórios | outro valor | outro valor |
   | `BETTER_AUTH_URL` | domínio de produção | URL fixa do preview, se houver | — |
   | `RESEND_API_KEY` | chave de produção | chave de teste (obrigatória: o Preview também roda com `NODE_ENV=production`) | — |
   | `EMAIL_REMETENTE` | remetente do domínio | idem | — |
   | `RESPONSAVEL_PELOS_DADOS` | nome do controlador | idem | — |
   | `EMAIL_DE_PRIVACIDADE` | contato para titulares | idem | — |

   Gere segredos com `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`. Nenhuma variável usa o prefixo `NEXT_PUBLIC_`.
3. Ative a Deployment Protection (Vercel Authentication) para os Preview Deployments.
4. Em PRs de forks, mantenha ativa a exigência de autorização para deploys (Git Fork Protection). Previews de forks nunca recebem variáveis de produção.
5. Não use `vercel env pull` com variáveis de produção numa máquina compartilhada.
6. O `.npmrc` do repositório (`ignore-scripts=true`) vale também na instalação de dependências da Vercel: nenhum pacote roda script de instalação no build. O build não depende desses scripts, porque o esbuild acha o binário pelo pacote opcional da plataforma.

## 4. GitHub

1. Ative Secret Scanning e Push Protection (gratuitos em repositório público).
2. Ative Dependabot alerts e security updates. Os PRs de versão vêm de `.github/dependabot.yml`.
3. Proteja o branch `main`: PR obrigatório, CI (`verificar`, `e2e`, `segredos`) e CodeQL passando.
4. Em Settings → Actions, deixe o `GITHUB_TOKEN` padrão como somente leitura; os workflows pedem só o que precisam.
5. Habilite "Private vulnerability reporting" para receber relatos de segurança.

## 5. Antes de tornar o repositório público

- [ ] `gitleaks git --redact` sem achados no histórico completo, inclusive branches e tags.
- [ ] Nenhum `.env*` versionado além de `.env.exemplo`; nenhum dump de banco, captura com dados reais ou log.
- [ ] Se qualquer credencial já tiver sido commitada, troque-a no provedor. Reescrever o histórico não torna uma credencial exposta segura de novo.
- [ ] Revisar `docs/` e o README em busca de caminhos locais, nomes e e-mails pessoais.
- [ ] Next.js na versão de segurança mais recente da linha 16.5 (a próxima release de segurança sairá em 15/12/2026, anunciada pelo programa de releases de segurança do Next.js; fonte em `docs/PESQUISA-TECNICA.md`).
- [ ] `npm audit` sem vulnerabilidades altas ou críticas.

## 6. Checklist de publicação

1. Código e histórico revisados (item 5).
2. Migrações aplicadas no banco de produção pelo papel dono, até a última de `drizzle/`, antes do deploy.
3. Papel `minetworth_web` sem `BYPASSRLS` e membro de `minetworth_app`.
4. Variáveis de produção conferidas; Preview apontando para o projeto de testes.
5. Domínio com HTTPS e DNS do e-mail validados.
6. Teste manual em produção com uma conta nova: cadastro, confirmação, lançamento, exclusão da conta.
7. Teste de restauração de backup feito.
8. Política de privacidade com responsável e contato preenchidos.
9. Riscos pendentes registrados em `docs/CONTINUIDADE.md`.

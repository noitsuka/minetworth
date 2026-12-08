# Implantação

Como colocar a MiNetworth no ar com GitHub, Neon (plano Free), Vercel (plano Hobby) e o Turnstile da Cloudflare (plano Free), sem custo mensal.

Do zero ao primeiro acesso, siga as seções 1 a 4 nessa ordem. A seção 5 diz o que cada plano gratuito dá e o que acontece quando uma cota acaba; a 6 e a 7 são as listas de conferência antes de publicar; da 8 em diante ficam migrações, backup e logs depois do lançamento.

Limites e regras dos provedores vêm das páginas oficiais, acessadas em 08/12/2026 (fontes em cada seção). Eles mudam: confira antes de publicar. Cada conferência diz se foi feita aqui (conferido localmente, em 08/12/2026) ou se só pode ser feita depois do deploy (só na hospedagem). O resumo está na seção 11.

## Ambientes

| Ambiente | Banco | Dados | Quem acessa |
| --- | --- | --- | --- |
| Desenvolvimento | PGlite local (`npm run banco`) | fictícios (`npm run exemplo`) | quem roda o projeto |
| Testes automatizados | PGlite em memória, criado a cada execução | fictícios, descartados | CI |
| Preview (Vercel) | projeto Neon **separado** do de produção | fictícios | o responsável, com Deployment Protection |
| Produção | projeto Neon de produção | reais | usuários |

Preview nunca recebe a URL de produção. A integração Vercel–Neon sem branching injeta a URL de produção também no Preview, e um branch criado a partir de produção carrega os dados reais e herda a senha do papel. Por isso o banco de Preview é outro projeto Neon, com papéis e senhas próprios, e nunca recebe cópia de dados de produção.

## 1. Repositório no GitHub

Com o `gh` autenticado na conta `noitsuka` e tudo commitado, na raiz do projeto:

```bash
git status                      # nada pendente
gh repo create noitsuka/minetworth --private --source=. --remote=origin \
  --description "Controle financeiro pessoal: saldo projetado dia a dia, cartão de crédito com fatura e parcelas, e quanto dá para gastar até o fim do mês. Next.js e PostgreSQL."
git push -u origin main
```

O repositório precisa ficar na conta pessoal: no Hobby, a Vercel não conecta projeto a repositório de organização (https://vercel.com/docs/limits).

Configurações recomendadas e o que depende da visibilidade. A tabela supõe GitHub Free (fontes: docs.github.com, páginas de protected branches, rulesets, secret scanning, push protection, code scanning, Dependabot e cobrança do Actions):

| Configuração | Privado, conta pessoal no GitHub Free | Público |
| --- | --- | --- |
| Proteção da `main` (branch protection ou ruleset) | não existe; exige GitHub Pro | exigir os checks "Lint, tipos, testes e auditoria", "Testes de ponta a ponta", "Procura de segredos no histórico" e "Análise estática de segurança"; force push e exclusão da branch ficam bloqueados por padrão |
| Secret scanning e push protection do repositório | não existe para repositório privado de conta pessoal | o secret scanning roda sozinho e de graça; a push protection para usuários vem ligada em repositórios públicos |
| CodeQL (code scanning) | não existe; o job do `codeql.yml` é pulado enquanto o repositório for privado | roda a cada push, PR e toda segunda-feira |
| Dependabot alerts e security updates | disponíveis: ligar em Settings → Advanced Security | idem |
| Atualizações de versão (`.github/dependabot.yml`) | funcionam | idem |
| Private vulnerability reporting | só em repositório público | ligar em Settings → Advanced Security |
| Minutos do GitHub Actions | US$ 12 de uso incluído por mês, perto de 2.000 minutos de Linux (conta nossa, a US$ 0,006 por minuto). Sem forma de pagamento cadastrada, o Actions para quando o incluído acaba, sem cobrança | grátis nos runners padrão |

Enquanto o repositório for privado, a única varredura automática de segredos é o job "Procura de segredos no histórico" (Gitleaks) do CI. Cada push na `main` roda o CI inteiro; quantos minutos isso gasta ainda não foi medido.

Em qualquer visibilidade, em Settings → Actions → General: "Workflow permissions" em somente leitura (os workflows pedem só o que precisam) e "Allow GitHub Actions to create and approve pull requests" desligado.

## 2. Banco (Neon)

1. Crie a conta no Neon (o Free não pede cartão: https://neon.com/pricing) e dois projetos, `minetworth-producao` e `minetworth-testes`, na região AWS São Paulo (`aws-sa-east-1`), PostgreSQL 18. A região não muda depois (https://neon.com/docs/introduction/regions).
2. Em cada projeto, fixe o compute em 0,25 CU, mínimo e máximo iguais (ver seção 5).
3. O papel dono criado pelo Neon (por exemplo `neondb_owner`) roda só as migrações. Copie a URL **direta** dele (sem `-pooler`) para um arquivo `.env.migracao` na raiz do projeto, que o `.gitignore` já ignora, trocando `sslmode=require` por `sslmode=verify-full`:

   ```
   DATABASE_URL_MIGRACAO=postgresql://neondb_owner:SENHA@ep-....sa-east-1.aws.neon.tech/neondb?sslmode=verify-full
   ```

   Essa URL nunca vai para a Vercel.
4. Aplique as migrações a partir da sua máquina:

   ```bash
   npm run db:migrar:producao
   ```

   O script lê só o `.env.migracao` e falha se ele não existir. Conferido localmente: o mesmo comando aplicou as migrações 0000 a 0007 num Postgres vazio (PGlite) e, rodado de novo, não fez nada. Use só `db:migrar:producao`, nunca `drizzle-kit push`: a 0003 foi ajustada à mão para `ON DELETE SET NULL ("conta_id")`, e o `push` gera a chave estrangeira a partir do esquema, sem a lista de colunas, de modo que excluir uma conta ligada a uma meta tentaria anular `usuario_id` e falharia.
5. Crie o papel de login da aplicação no SQL Editor do Neon, conectado como dono. Gere a senha com `node -e "console.log(require('node:crypto').randomBytes(24).toString('base64url'))"` (o Neon exige 60 bits de entropia em senha criada por SQL):

   ```sql
   CREATE ROLE minetworth_web LOGIN PASSWORD 'senha-gerada';
   -- Limite de 10 s por consulta, no papel: o pooler do Neon recusa statement_timeout na abertura da conexão.
   ALTER ROLE minetworth_web SET statement_timeout = '10s';
   GRANT USAGE ON SCHEMA public TO minetworth_web;
   GRANT SELECT, INSERT, UPDATE, DELETE
     ON "user", session, account, verification, two_factor, codigo_de_recuperacao, limite_de_taxa
     TO minetworth_web;
   -- As tabelas financeiras só são acessadas pelo papel com RLS:
   GRANT minetworth_app TO minetworth_web;
   ```

   Crie o papel pelo SQL. Papéis criados pelo Console ou pela API entram em `neon_superuser`, que tem `BYPASSRLS`; os criados por SQL recebem só o básico do esquema `public` (https://neon.com/docs/manage/roles).
6. Confira o papel:

   ```sql
   SELECT rolbypassrls, rolsuper, rolconfig FROM pg_roles WHERE rolname = 'minetworth_web';
   -- false | false | {statement_timeout=10s}
   SELECT pg_has_role('minetworth_web', 'neon_superuser', 'member');
   -- false
   -- Tabelas em que o papel não tem as quatro permissões. Resultado esperado: nenhuma linha.
   SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND NOT (has_table_privilege('minetworth_web', c.oid, 'SELECT') AND has_table_privilege('minetworth_web', c.oid, 'INSERT')
           AND has_table_privilege('minetworth_web', c.oid, 'UPDATE') AND has_table_privilege('minetworth_web', c.oid, 'DELETE'));
   ```

   Conferido localmente, num PGlite com as migrações 0000 a 0007 e o SQL do passo 5: a última consulta volta vazia; o papel grava nas tabelas de autenticação e de limites; fora da transação do usuário não enxerga nenhuma linha financeira; dentro dela (papel `minetworth_app` e `app.usuario_id`, como faz `emTransacaoDoUsuario`) vê só as próprias linhas e não grava em nome de outro usuário; excluir o usuário apaga os dados dele em cascata. A participação em `neon_superuser` só pode ser conferida no Neon.
7. A `DATABASE_URL` da aplicação é a URL **pooled** desse papel: em Connect, escolha `minetworth_web` com "Connection pooling" ligado (o host tem `-pooler`) e troque `sslmode=require` por `sslmode=verify-full`. O `pg` 8.23 já trata `require` como `verify-full` e imprime um aviso de segurança a cada processo; escrever `verify-full` tira o aviso e mantém a verificação do certificado. O `channel_binding=require` que o Neon põe na URL é ignorado pelo `pg`. Isso foi lido no código do `pg` e do `pg-connection-string` instalados; a conexão real ao Neon não foi testada.
8. Repita os passos 3 a 7 no projeto `minetworth-testes`, com outra senha.

### Conexão pelo pooler

O pooler do Neon é um PgBouncer em modo de transação. Na abertura da conexão ele só aceita `client_encoding`, `datestyle`, `timezone`, `standard_conforming_strings` e `application_name`; qualquer outro parâmetro, como `statement_timeout`, derruba a conexão com "unsupported startup parameter" (https://neon.com/docs/connect/connection-errors). Por isso o limite de 10 s das consultas fica no papel (passo 5) e não nas opções do `Pool`. `SET` de sessão e `PREPARE` em SQL também não funcionam no pooler (https://neon.com/docs/connect/connection-pooling). O app não usa nenhum dos dois: o papel e o usuário de cada transação vão com `set_config(..., true)`, que vale só até o fim da transação. O pool abre até 5 conexões por instância, fecha as ociosas em 10 s e desiste de conectar em 5 s (`src/servidor/banco/cliente.ts`).

## 3. Aplicação (Vercel)

1. Crie a conta Hobby com o GitHub `noitsuka` e importe o repositório. Framework: Next.js, detectado. Node.js: 26.x, o padrão da Vercel e o mesmo do `engines` do `package.json` (https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).
2. Região das funções: o `vercel.json` fixa `gru1` (São Paulo), perto do banco em `sa-east-1`. O Hobby permite uma região só, e sem essa configuração as funções rodam em `iad1`, Washington (https://vercel.com/docs/functions/configuring-functions/region). A região usada aparece nos logs (seção 4, item 6).
3. Variáveis de ambiente, todas do tipo **Secret** (o antigo Sensitive: o valor não pode ser lido depois de salvo), separadas por ambiente (https://vercel.com/docs/environment-variables/sensitive-environment-variables):

   | Variável | Production | Preview | Development |
   | --- | --- | --- | --- |
   | `DATABASE_URL` | pooled, papel `minetworth_web`, projeto de produção, `sslmode=verify-full` | pooled, projeto de testes | não usar (local usa `.env.local`) |
   | `BETTER_AUTH_SECRET` | 32 bytes aleatórios | outro valor | outro valor |
   | `BETTER_AUTH_URL` | endereço de produção, com `https://` (o `*.vercel.app` serve) | URL fixa do preview, com `https://`, se houver | — |
   | `RESPONSAVEL_PELOS_DADOS` | nome do controlador (obrigatória: sem ela a aplicação não sobe com endereço público) | idem | — |
   | `EMAIL_DE_PRIVACIDADE` | contato para titulares (obrigatória, como a anterior; é só exibido, o app não envia e-mail) | idem | — |
   | `TURNSTILE_SITE_KEY` | chave do site do widget de produção da Cloudflare (obrigatória com endereço público; ver abaixo) | a do widget de preview | — |
   | `TURNSTILE_SECRET_KEY` | chave secreta do mesmo widget (obrigatória, como a anterior) | a do widget de preview | — |
   | `REPOSITORIO_PUBLICO` | `sim` só depois de o repositório ficar público; vazia até lá | — | — |

   Gere segredos com `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`. Nenhuma variável usa o prefixo `NEXT_PUBLIC_`, e `DATABASE_URL_MIGRACAO` nunca entra aqui. Se a política "Separate Production Secret Values" aparecer em Settings → Security da conta, ligue "Require Separate Values": a Vercel passa a recusar o mesmo segredo em Production e nos outros ambientes.
4. Ative a Deployment Protection (Vercel Authentication) para os Preview Deployments. Ela existe no Hobby; a Password Protection não (https://vercel.com/docs/plans/hobby).
5. Em PRs de forks, mantenha ativa a exigência de autorização para deploys (Git Fork Protection). Previews de forks nunca recebem variáveis de produção.
6. Não use `vercel env pull` com variáveis de produção numa máquina compartilhada.
7. O `.npmrc` do repositório (`ignore-scripts=true`) vale também na instalação de dependências da Vercel: nenhum pacote roda script de instalação no build. O build não depende desses scripts, porque o esbuild acha o binário pelo pacote opcional da plataforma.

Domínio e e-mail não são necessários. O app não manda e-mail: a conta é nome de usuário e senha, e a senha esquecida volta pelos códigos de recuperação que a pessoa guarda ao criar a conta. O endereço `https://<projeto>.vercel.app` já tem HTTPS e serve como `BETTER_AUTH_URL`. Um domínio próprio é opcional e não muda nada no código.

### Chaves da verificação contra robôs (Cloudflare Turnstile)

Entrar, criar conta e recuperar a conta passam pelo Turnstile, que quase sempre não aparece para a pessoa. Sem as chaves, o app não sobe com endereço público. O motivo está em `docs/SEGURANCA.md`, "Verificação contra robôs".

1. Crie uma conta gratuita na Cloudflare (https://dash.cloudflare.com/sign-up) e não cadastre cartão. O Turnstile é gratuito no plano Free, sem limite de verificações, com até 20 widgets e 10 endereços por widget (https://developers.cloudflare.com/turnstile/plans/). O site não precisa passar pela Cloudflare: o widget funciona na Vercel como em qualquer hospedagem.
2. No painel, abra **Turnstile** e clique em **Add widget** (https://developers.cloudflare.com/turnstile/get-started/widget-management/dashboard/):
   - **Widget name**: `minetworth`.
   - **Region**: Rest of World. Não muda depois de criado.
   - **Hostname management**: o endereço de produção, como `<projeto>.vercel.app`, ou o domínio próprio. Cada endereço vale também para os subdomínios dele, então nunca ponha `vercel.app` inteiro.
   - **Widget mode**: Managed. O app pede que o widget só apareça quando a Cloudflare exigir a caixa de marcar.
   - **Pre-clearance**: desligado.
3. Clique em **Create** e copie a Site Key para `TURNSTILE_SITE_KEY` e a Secret Key para `TURNSTILE_SECRET_KEY`, nas variáveis de Production da Vercel, do tipo Secret como as outras. A site key é pública e chega ao navegador pela página; a secreta fica só no servidor.
4. Para o Preview, crie um segundo widget, `minetworth-preview`, com o endereço fixo do preview, e ponha as chaves dele nas variáveis de Preview. As chaves de teste da Cloudflare não servem ali: com endereço público, o app as recusa, porque aprovam qualquer um.
5. No computador, o `.env.local` usa as chaves de teste do `.env.exemplo`, que funcionam em `localhost`.
6. Se a chave secreta vazar, gere outra no widget, troque a variável na Vercel e faça um deploy. Até o deploy, os tokens novos são recusados e todo pedido conta como quem não passou pela verificação.

O que a validação do ambiente (`src/servidor/ambiente.ts`) recusa em produção: as chaves do Turnstile ausentes ou de teste, salvo em `localhost`, `127.0.0.1` e `[::1]`; `BETTER_AUTH_URL` sem `https://`, com as mesmas exceções, porque o cookie de sessão é `Secure` e não volta por HTTP; `BETTER_AUTH_SECRET` com menos de 32 caracteres, e também `BETTER_AUTH_SECRETS` fora do formato "versão:segredo" ou com algum segredo de menos de 32 (essas duas valem em qualquer ambiente); `DATABASE_URL` que não seja `postgres://` ou `postgresql://`. Uma linha vazia conta como variável ausente. O ambiente é validado na primeira leitura; com um problema, toda página ou ação que usa o banco ou a autenticação falha, e o log do servidor mostra a variável e o motivo.

O `BETTER_AUTH_SECRET` assina as sessões e também é a chave dos verificadores dos códigos de recuperação (derivada por HKDF, com rótulo próprio). Trocar o valor dele direto encerra todas as sessões, invalida todos os códigos já entregues (quem esquecer a senha depois disso não recupera a conta) e torna ilegível o segredo do 2FA de quem o ativou, que fica sem entrar. Se o segredo vazar, siga `docs/SEGURANCA.md`, "Troca do segredo", que usa a variável opcional `BETTER_AUTH_SECRETS`.

## 4. Primeiro deploy e conferências na hospedagem

Antes do primeiro deploy: migrações aplicadas (seção 2, passo 4), papel conferido (passo 6) e variáveis de Production preenchidas. O deploy sai a cada push na `main`, ou pelo botão Deploy no painel. Depois dele, crie a regra do Firewall (seção 5, item 4 de "Configuração que protege as cotas") e faça as conferências abaixo, todas só na hospedagem:

1. A landing abre em `https://<projeto>.vercel.app`.
2. Cabeçalhos: `curl -sI https://<projeto>.vercel.app/` mostra `Strict-Transport-Security`, `Content-Security-Policy` com `nonce-` e sem `'unsafe-eval'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` e nenhum `X-Powered-By`. Conferido localmente no `next dev`, onde a CSP ainda traz `'unsafe-eval'`, que só existe em desenvolvimento.
3. Fluxo completo com uma conta nova: cadastro (a tela mostra os 10 códigos de recuperação), um lançamento, sair, recuperar a senha com um código, gerar códigos novos em Configurações e excluir a conta.
4. Cookie de sessão: no DevTools, em Application → Cookies, `__Secure-minetworth.session_token` com Secure, HttpOnly e SameSite=Lax. Pelo código do Better Auth 1.7.29, com `useSecureCookies` ligado em produção o nome ganha o prefixo `__Secure-` e o cookie sai com esses três atributos; o `src/proxy.ts` procura o nome com e sem o prefixo.
5. IP real do cliente: em Configurações → Sessões abertas, a sessão atual mostra "IP …". Compare com o seu IP público. A Vercel reescreve o `x-forwarded-for` e não repassa valor vindo do cliente (https://vercel.com/docs/headers/request-headers), e os limites por IP do app leem esse cabeçalho. Se aparecer um IP da Vercel ou da AWS, os limites estão contando a coisa errada: não abra o cadastro antes de revisar `ipDaRequisicao` em `src/servidor/limite-de-taxa.ts`.
6. Região: em Logs, abra um pedido de página; em Function, a localização deve ser `gru1`.
7. Tempo do hash de senha: em Logs, a duração da função num POST de entrada, que inclui as consultas e por isso é um teto para o tempo do hash. Aqui o scrypt gastou de 0,27 a 0,33 s de CPU por hash (20 medições de 08/12/2026 num Ryzen 5 5500 com Node 26.13.1), e o orçamento diário de hashes supõe 0,66 s. Se na Vercel passar disso, o orçamento gasta mais que a metade da CPU do mês: refaça a conta de `docs/SEGURANCA.md`, "Limites de tentativa".
8. Regra do Firewall: crie com a ação Log, use o app normalmente por alguns dias e confira no painel do Firewall que o uso normal não chega a 60 POSTs por minuto; depois troque para 429. Para ver o bloqueio: `for i in $(seq 65); do curl -s -o /dev/null -w "%{http_code}\n" -X POST https://<projeto>.vercel.app/; done | sort | uniq -c` deve terminar com alguns 429.
9. Ação reenviada entre páginas: um POST de Server Action mandado à página errada é reenviado pelo Next à página certa com o cabeçalho `x-action-forwarded`, e as ações de senha recusam todo pedido com esse cabeçalho (seção 5, "Ações reenviadas"). Para conferir, copie do DevTools um POST real de entrada (cabeçalho `next-action` e corpo) e mande-o para `/termos`: a resposta deve ser um erro, e nenhuma tentativa conta. O app não reenvia ações no uso normal e não depende desse comportamento.
10. A política de privacidade (`/privacidade`) mostra o responsável e o contato.
11. Verificação contra robôs, que localmente só rodou com as chaves de teste, as quais respondem sempre `example.com` e nenhuma ação. Em `/entrar`, o console do DevTools não mostra erro de CSP, e o campo escondido `desafio` recebe um token em poucos segundos; a entrada funciona. Nos logs da função, nenhuma linha `[desafio]`: `invalid-input-secret` é chave secreta errada, e um token aprovado que ainda assim não vale indica endereço ou ação diferentes dos esperados (`BETTER_AUTH_URL` e Hostname management). Num navegador com um bloqueador que barre `challenges.cloudflare.com`, a entrada continua, pela parte do orçamento de quem não passa pela verificação. O painel do Turnstile mostra as verificações dos últimos 7 dias.
12. No dia seguinte, Usage da Vercel e do Neon, para ter uma base de consumo.

## 5. Custos e cotas

O app usa só os planos gratuitos da Vercel (Hobby), do Neon (Free) e do Turnstile da Cloudflare (Free), sem domínio e sem provedor de e-mail. Custo esperado: R$ 0 por mês, desde que nenhum cartão seja cadastrado na Vercel, no Neon, na Cloudflare ou no GitHub e nenhum teste do Pro seja iniciado. Nenhum deles cobra sozinho nessa situação: o Hobby não tem ciclo de cobrança e a Vercel só pede cartão para passar ao Pro (https://vercel.com/docs/plans/hobby); o Neon Free não pede cartão e não tem excedente (https://neon.com/pricing); o Turnstile Free não limita as verificações (https://developers.cloudflare.com/turnstile/plans/); o Actions de um repositório privado para quando o uso incluído acaba, se a conta não tem forma de pagamento. Isso não garante o app no ar: quando uma cota acaba, uma parte do serviço para.

O Hobby é só para uso pessoal ou não comercial (termos da Vercel, seção 4, https://vercel.com/legal/terms; os termos não definem "comercial"). Um app gratuito, sem anúncios e sem cobrança, publicado como projeto de portfólio, parece caber nisso; na dúvida, a Vercel manda perguntar ao suporte. Cobrar dos usuários, pôr anúncios ou operar o app para uma empresa exige o Pro.

### Vercel Hobby

| Recurso | Cota |
| --- | --- |
| CPU ativa | 4 h por mês (só conta enquanto o código roda, não enquanto espera o banco) |
| Memória provisionada | 360 GB-h por mês (conta enquanto a instância atende, inclusive esperando o banco) |
| Invocações | 1 milhão por mês |
| Fast Data Transfer / Fast Origin Transfer | 100 GB / 10 GB por mês |
| Requisições na CDN | 1 milhão por mês |
| Função | até 300 s, 2 GB e 1 vCPU; uma região |
| Firewall | 3 regras próprias, das quais 1 pode ser de rate limit (janela fixa de 10 s a 10 min, contada por IP ou JA4, com 1 milhão de pedidos permitidos incluídos); até 10 bloqueios de IP; Attack Mode |
| Logs de execução | 1 hora |
| Deploys | 100 por dia |

Fontes: https://vercel.com/docs/plans/hobby, https://vercel.com/docs/limits, https://vercel.com/docs/functions/usage-and-pricing, https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting, https://vercel.com/docs/logs/runtime.

Quando uma cota acaba, a Vercel pode pausar a conta Hobby inteira: todos os projetos e deploys dela param e quem visita vê `503 DEPLOYMENT_PAUSED`. Na maioria dos casos é preciso esperar 30 dias, e a conta pausada não volta sozinha depois disso: é preciso falar com o suporte ou passar os projetos para uma conta Pro, com cartão (https://vercel.com/docs/limits/fair-use-guidelines). Ninguém entra, nem a landing abre; os dados continuam no Neon.

### Neon Free

| Recurso | Cota, por projeto |
| --- | --- |
| Computação | 100 CU-h por mês (400 h com o compute fixo em 0,25 CU) |
| Suspensão | depois de 5 minutos sem uso; no Free não dá para mudar nem desligar. A próxima consulta acorda o banco em algumas centenas de milissegundos |
| Armazenamento | 1 GB (20 GB somando todos os projetos da conta) |
| Transferência de saída | 5 GB por mês |
| Branches | 10 |
| Histórico para restauração | 6 horas, limitado a 1 GB de alterações |
| Snapshots | 1 manual; backup agendado só nos planos pagos |
| Métricas | 1 dia, sem exportação |

Fontes: https://neon.com/docs/introduction/plans, https://neon.com/pricing, https://neon.com/docs/introduction/scale-to-zero.

### Cloudflare Turnstile Free

Verificações sem limite, até 20 widgets, 10 endereços por widget e estatísticas dos últimos 7 dias, sem cartão (https://developers.cloudflare.com/turnstile/plans/, consultado em 08/12/2026). A conferência do token no servidor é uma chamada HTTP que espera a resposta, e a espera não conta como CPU ativa na Vercel.

Quando acaba a computação ou a transferência, o compute do projeto fica suspenso até o mês seguinte, e toda conexão falha (SQLSTATE `53000`, inclusive o `pg_dump`): toda tela que lê o banco, inclusive entrar e criar conta, mostra a página de erro; a landing, que não toca o banco, continua no ar. Quando acaba o armazenamento, só as gravações falham: entrar também deixa de funcionar, porque a entrada grava a sessão e o contador de tentativas. Nos dois casos os dados continuam lá, e o outro projeto não é afetado.

### Onde o app gasta cada cota

- CPU da Vercel: o maior custo é o hash da senha (scrypt com 128 MiB), de 0,27 a 0,33 s de CPU por hash numa máquina de desenvolvimento (medições de 08/12/2026; a Vercel pode ser mais lenta). As 4 h do mês dão para uns 40 mil hashes. Fazem um hash: cada entrada, mesmo com nome inexistente (para não revelar quem tem conta), cada cadastro, cada recuperação de senha cujo código confere, e nas configurações gerar códigos, ativar ou desativar o 2FA e excluir a conta, mesmo com a senha errada. Trocar a senha faz dois, porque o Better Auth calcula o hash da nova antes de conferir a atual. O resto das telas custa pouco perto disso.
- CU-h do Neon: o banco fica acordado por 5 minutos depois de cada acesso, e é o tempo acordado que gasta. Uma requisição a cada 4 ou 5 minutos, o mês todo, basta para esgotar as 400 h por volta do 17º dia.
- Armazenamento do Neon: cada conta nova grava poucas linhas (usuário, conta, sessão, preferências, categorias padrão e 10 códigos); o que pesa são os lançamentos. Uma linha de lançamento ocupa, com os índices, menos de 1 KB com texto curto ou que comprime, e uns 6,3 KB no pior caso que a validação aceita: todo texto no tamanho máximo, em caracteres de 3 e 4 bytes que não comprimem (medido no PGlite, `limite-de-taxa.test.ts`). Parcelas, contas fixas e importações gravam muitas linhas de uma vez, e por isso o teto diário conta linhas, e não pedidos.
- Transferência do Neon: o que sai do banco para as funções. As telas leem poucas linhas por vez. A exportação em JSON lê todos os dados da conta: pelo protocolo do Postgres, uns 430 bytes por lançamento comum e uns 4,1 KB pelo maior que a validação aceita (medido no PGlite, `casos-de-uso/dados.test.ts`). A conferência e a importação do extrato leem os lançamentos da conta no período do arquivo, o que pode ser a conta inteira quando o arquivo tem datas distantes.

### Os limites do próprio app

Os limites de tentativa (entrada, cadastro, recuperação, ações com senha nas configurações) e a conta de CPU de cada um ficam em `docs/SEGURANCA.md`, "Limites de tentativa", e no código, em `src/servidor/limite-de-taxa.ts`. Para as cotas, valem estes: os hashes de senha têm um orçamento diário no app inteiro, contado antes do hash e calculado para caber na metade das 4 h de CPU do mês (`orcamentoDeHashes`); cada usuário grava no máximo 60 vezes por minuto e, por dia, 10 mil linhas, com 15 mil linhas por dia no app inteiro, o que leva mais de 10 dias para encher o 1 GB do Neon (`limitarEscritas`); cada usuário faz até 10 exportações e 30 conferências de extrato por dia (`limitarLeitura`); e exportações, conferências e importações leem no máximo uns 80 MB por dia no app inteiro, medidos em bytes antes de ler, o que as deixa gastar no máximo metade da transferência do mês (`limitarBytesLidos`). A conta de cada número está em `docs/SEGURANCA.md`, "Por operação".

Ações reenviadas: quando um POST chega a uma página que não tem a ação, o Next o reenvia por fetch à página que tem (`next/dist/server/app-render/action-handler.js`, `createForwardedActionResponse`), pelo endereço público e com o cabeçalho `x-action-forwarded`. Na Vercel esse segundo pedido passa de novo pela borda e chegaria com o IP da função, e não o de quem mandou. O Next também aceita o cabeçalho vindo do cliente. Por isso toda ação que conta tentativas por IP recusa o pedido com `x-action-forwarded` antes de qualquer contagem (`ipDaRequisicao`). O app não reenvia ações no uso normal e não depende desse reenvio.

O que esses limites não seguram: pedidos em massa que não chegam a um hash de senha (páginas, POSTs sem senha) ainda gastam invocações, memória da Vercel, horas e transferência do Neon, e muitos IPs mantêm o banco acordado. Muitas contas preparadas ao longo de dias ainda gastam o armazenamento do Neon, mais devagar. Os tetos de linhas gravadas e de bytes lidos podem ser esgotados por um IP só com contas próprias, e aí aquela parte do app para até a meia-noite de Brasília; o de hashes, sem a verificação contra robôs, só até dois terços (`docs/SEGURANCA.md`, "O que não está coberto"). Contra isso, o que existe sem custo é a regra de rate limit do Firewall da Vercel (item 4 abaixo), o Attack Mode e o acompanhamento semanal.

### Configuração que protege as cotas

1. Não cadastre cartão na Vercel, no Neon, na Cloudflare nem no GitHub deste projeto. Não inicie o teste do Pro.
2. No Neon, compute fixo em 0,25 CU (mínimo e máximo iguais).
3. Monitor de disponibilidade, se houver, só na landing (`/`), que não toca o banco. Uma requisição a cada 5 minutos numa página com banco gasta 180 CU-h no mês, e a cota acaba no 17º dia.
4. Uma regra de rate limit no Firewall da Vercel (a única do Hobby), por IP, para todo POST, em qualquer caminho: se o método é POST, Rate Limit em janela fixa de 60 s, 60 pedidos, chave IP, ação 429. Comece com a ação Log (seção 4, item 8). 60 por minuto é o mesmo teto de gravações de um usuário (`limitarEscritas`). Todo POST do app é uma Server Action (a única rota própria, a exportação de dados, só aceita GET), então a regra não precisa de condição de cabeçalho. Não use um número menor: "Paguei", salvar e duplicar lançamentos também são Server Actions, e quem marca várias contas como pagas em seguida, ou uma casa atrás do mesmo IP, levaria 429 da borda, que o Next mostra como erro genérico. A regra segura invocações e CPU de pedidos em massa; a CPU dos hashes de senha fica com o orçamento diário do app. Não filtre por caminho: o Next escolhe a ação pelo cabeçalho `next-action`, não pelo caminho, e reenvia à página certa (ver "Ações reenviadas" acima). `/api/auth` não existe. Os contadores do Firewall são por região da borda, então quem chega por duas regiões pode passar um pouco do número.
5. A região das funções é `gru1`, perto do banco (`vercel.json`).
6. Sob ataque, ligue o Attack Mode no Firewall (existe no Hobby) até o tráfego normalizar.

Toda semana, cerca de 5 minutos: Usage da Vercel (CPU, invocações, memória) e Usage do Neon (CU-h e transferência dos dois projetos, armazenamento). Sinal de alerta: metade de qualquer cota gasta antes do dia 15. O teto de gravações do app deixa o armazenamento crescer no máximo uns 94 MB por dia, então o 1 GB leva mais de 10 dias para encher e a conferência semanal chega antes. O teto de leituras deixa exportações, conferências e importações gastarem no máximo uns 80 MB de transferência por dia, contados pelo protocolo do Postgres. Se o gasto vier de um IP só, ou se a tela avisar que um limite do dia acabou, um bloqueio de IP no Firewall (o Hobby permite 10) corta o resto.

## 6. Antes de tornar o repositório público

- Varredura do histórico inteiro da `main` em 08/12/2026 (sem tags), antes do primeiro push, com expressões regulares locais e uma aproximação da regra genérica do Gitleaks: nenhuma URL do Postgres com senha (só exemplos com `...` ou `SENHA` no lugar dela, como o `postgresql://neondb_owner:SENHA@...` da seção 2), nenhum `BETTER_AUTH_SECRET` real (só os segredos fixos dos testes, que o `.gitleaks.toml` libera), nenhuma chave da Resend (só valores de testes antigos: `re_chave_de_teste`, `re_chave_falsa` e `re_x`), nenhum token do GitHub (`gho_`, `ghp_`, `github_pat_`), `sk-`, `AKIA`, senha do Neon (`npg_`) ou chave privada; nenhum `.env` além do `.env.exemplo`; nenhum dump, OFX, CSV ou captura com dados reais; nenhum caminho local. Os e-mails são de domínios de exemplo e de teste (`exemplo.test`, `example.com`, `resend.dev`, `seu-dominio.com.br` e parecidos), o `noreply` do GitHub do autor e o `noreply@anthropic.com` do trailer `Co-Authored-By: Claude Opus 5.5`, presente em todos os commits. Todos têm o mesmo autor e committer, "Gabriel Barreto <127374084+noitsuka@users.noreply.github.com>". Commits feitos depois disso precisam da mesma conferência.
- O Gitleaks em si roda no CI (job "Procura de segredos no histórico"): confira que ele passa no primeiro push.
- [ ] Nenhum `.env*` versionado além de `.env.exemplo`; nenhum dump de banco, captura com dados reais ou log.
- [ ] Se qualquer credencial já tiver sido commitada, troque-a no provedor. Reescrever o histórico não torna uma credencial exposta segura de novo.
- [ ] Revisar `docs/` e o README em busca de caminhos locais, nomes e e-mails pessoais.
- [ ] Next.js na versão de segurança mais recente da linha 16.5. A release de segurança anunciada para 15/12/2026 corrige oito falhas altas na linha 16.5.x (https://nextjs.org/blog/upcoming-nextjs-security-release-december-2026, acesso em 07/12/2026): não publique antes de atualizar `next` e `eslint-config-next` e rodar tsc, eslint, vitest e E2E.
- [ ] `npm audit` sem vulnerabilidades altas ou críticas. Em 08/12/2026, num clone limpo: nenhuma alta ou crítica e 4 moderadas, todas do esbuild 0.18 que o `drizzle-kit` traz por `@esbuild-kit/core-utils` (GHSA-67mh-4wv8-2f99). O aviso é sobre o servidor de desenvolvimento do esbuild (`serve`), que nada aqui roda, e o `drizzle-kit` 0.31.11, a versão mais nova, nem carrega esse pacote. A única correção do npm é voltar o `drizzle-kit` para a 0.18.1. O Dependabot vai mostrar o alerta; ele pode ser dispensado como código vulnerável não usado.

Depois de tornar o repositório público, ligue Private vulnerability reporting em Settings → Advanced Security: é o canal citado em `docs/SEGURANCA.md`, "Como relatar uma vulnerabilidade". Defina também `REPOSITORIO_PUBLICO=sim` nas variáveis de Production e faça um redeploy. A página lê a variável a cada requisição, mas a Vercel só aplica uma variável alterada nos deploys seguintes (https://vercel.com/docs/environment-variables). Enquanto ela estiver vazia, o rodapé fica sem o ícone do GitHub, e ninguém sem acesso ao repositório privado cai num 404.

## 7. Checklist de publicação

1. Código e histórico revisados (seção 6), com o Next.js da release de segurança de 15/12/2026 ou posterior.
2. Migrações aplicadas no banco de produção pelo papel dono, até a última de `drizzle/`, antes do deploy, com snapshot tirado antes.
3. Papel `minetworth_web` sem `BYPASSRLS`, fora de `neon_superuser`, membro de `minetworth_app`, com `statement_timeout` de 10 s e a consulta de permissões vazia (seção 2, passo 6).
4. Variáveis de produção conferidas, com `sslmode=verify-full`; Preview apontando para o projeto de testes.
5. Endereço de produção com HTTPS (o `*.vercel.app` ou um domínio próprio) igual ao `BETTER_AUTH_URL`.
6. Compute do Neon fixo em 0,25 CU e regra de rate limit do Firewall ativa (seção 5).
7. Chaves de produção do Turnstile nas variáveis da Vercel, com o endereço de produção no widget (seção 3).
8. Conferências da seção 4 feitas.
9. Teste de restauração de backup feito (seção 9).
10. Política de privacidade com responsável e contato preenchidos.
11. Riscos pendentes conferidos em `docs/SEGURANCA.md`, "O que não está coberto".

## 8. Migrações depois do lançamento

1. Tire o snapshot manual do projeto de produção (o Free tem um).
2. Rode `npm run db:migrar:producao` antes do deploy do código que usa as colunas ou tabelas novas: o código novo falha num banco antigo. Entre a migração e o fim do deploy, o código antigo continua no ar com o banco novo, então a migração precisa ser compatível com ele (acrescentar antes de remover).
3. Tabela nova sem dados financeiros (como as do Better Auth): `GRANT SELECT, INSERT, UPDATE, DELETE` ao `minetworth_web`. Tabela financeira nova: `GRANT` ao `minetworth_app` e política de RLS na própria migração, como na 0000 e na 0001. Depois, a consulta de permissões da seção 2, passo 6, deve voltar vazia.
4. Num banco em que o papel `minetworth_web` foi criado antes da 0006, dê a ele a tabela nova logo depois de migrar, senão o cadastro, a recuperação e a geração de códigos falham com `permission denied`: `GRANT SELECT, INSERT, UPDATE, DELETE ON codigo_de_recuperacao TO minetworth_web;`. O GRANT da `rate_limit` sai junto com a tabela.

As migrações não rodam no build da Vercel. Lá, a credencial do dono do esquema ficaria disponível para todo código que roda no build, dependências incluídas, e para os Previews; e uma migração que falhasse no meio deixaria banco e código em versões diferentes. Rodando da máquina do responsável, a credencial do dono nunca sai dela.

## 9. Backup e restauração

O que o Neon Free oferece: restauração para qualquer ponto das últimas 6 horas, limitada a 1 GB de alterações, sem custo; 1 snapshot manual; nenhum backup agendado (https://neon.com/docs/introduction/plans). A restauração sobrescreve o branch inteiro, derruba as conexões por um instante e cria sozinha um branch de backup com o estado anterior, que conta no limite de 10 branches e no armazenamento. Antes de escolher o ponto, o Time Travel Assist consulta o passado só para leitura (https://neon.com/docs/introduction/branch-restore). Para ter uma cópia mais antiga que 6 horas, só o `pg_dump`.

Cópia manual, toda semana e antes de qualquer mudança arriscada:

1. Instale o `pg_dump` 18 (ferramentas de linha de comando do PostgreSQL 18; no Windows, o instalador da EDB com só "Command Line Tools"). O procedimento ainda não foi testado.
2. Gere a cópia com a URL direta do dono, a do `.env.migracao`: o papel da aplicação não lê as linhas financeiras fora da transação do usuário, e o pooler não serve para dump. Grave fora da pasta do projeto:

   ```bash
   pg_dump --format=custom --file ~/backups/minetworth-2026-12-08.dump "postgresql://neondb_owner:SENHA@ep-....sa-east-1.aws.neon.tech/neondb?sslmode=verify-full"
   ```

3. A cópia tem todos os dados financeiros em claro. Cifre na hora e apague o original: `gpg --symmetric --cipher-algo AES256 minetworth-2026-12-08.dump` (o `gpg` vem com o Git for Windows), depois apague o `.dump`. Guarde o `.gpg` fora do GitHub, e a senha em outro lugar.
4. Nunca guarde o dump no repositório (o `.gitignore` recusa `*.dump`) nem como artifact do GitHub Actions: num repositório público, qualquer usuário logado baixa os artifacts.

Restaurar uma cópia num banco novo: crie o banco (outro branch ou outro projeto) e, nele, o papel `minetworth_app` (`CREATE ROLE minetworth_app NOLOGIN;`) e o `minetworth_web` (só o `CREATE ROLE` e o `ALTER ROLE` do passo 5 da seção 2), porque as políticas de RLS e os GRANTs da cópia apontam para os dois. Depois rode `pg_restore --no-owner --dbname "<URL direta do destino>" arquivo.dump` e confira com o passo 6 da seção 2.

Teste antes do lançamento, só com dados fictícios: no projeto de testes, cadastre um usuário de teste com alguns lançamentos, faça um dump desse projeto e restaure num branch novo do mesmo projeto; confira as contas do usuário. Faça também uma restauração para um ponto no tempo no projeto de testes, para conhecer o fluxo. Nunca restaure dados de produção no projeto de testes: ele alimenta o Preview.

## 10. Logs

- Vercel Hobby: logs de execução por 1 hora, até 256 linhas por pedido e 256 KB por linha, sem exportação (drains só no Pro); logs de build ficam para sempre (https://vercel.com/docs/logs/runtime). Neon Free: métricas por 1 dia.
- O que o app escreve: só `console.error`, em três lugares. `src/servidor/registro.ts` registra falhas de banco com o código do Postgres, a restrição e a tabela, e as demais com nome e mensagem; o logger do Better Auth em `src/servidor/autenticacao.ts` corta os parâmetros de consulta. Nenhum deles leva valores de lançamento, senhas, códigos de recuperação, tokens ou segredos (conferido localmente com grep por `console.` em `src/`).
- Limite conhecido: um erro de banco que escapa sem passar por `registrarFalha` é impresso pelo Next no log com a mensagem do Drizzle, que inclui a consulta e os parâmetros (`Failed query: … params: …`). Isso pode expor ids, valores e descrições daquele pedido no log do projeto, que só a conta da Vercel vê e que some em 1 hora.

## 11. O que foi conferido localmente e o que não foi

| Item | Situação em 08/12/2026 |
| --- | --- |
| Passos do job "Lint, tipos, testes e auditoria" num clone limpo (`npm ci`, lint, tipos, testes de unidade e integração, `npm audit --audit-level=high`), Node 26.13.1 | conferido localmente num clone limpo em 08/12/2026, tudo passou; os números atuais dos testes estão em `docs/TESTES.md`, "Resultados" |
| Actions fixadas por SHA (checkout v7.0.1, setup-node v7.2.0, upload-artifact v7.0.2, codeql-action v4.39.5) e Gitleaks 8.30.1, as versões mais novas | conferido na API do GitHub |
| `npm run db:migrar:producao` (drizzle-kit com `--env-file`) num Postgres vazio, duas vezes | conferido localmente (PGlite) |
| SQL de papéis e GRANTs contra as migrações 0000 a 0007 | conferido localmente (PGlite) |
| Cabeçalhos de segurança e CSP | conferido no `next dev` |
| Cookies `__Secure-`, Secure, HttpOnly, SameSite=Lax | lido no código do Better Auth; só na hospedagem |
| Varredura de segredos no histórico | conferido localmente com regex; o Gitleaks só roda no CI |
| CI, CodeQL e Gitleaks no GitHub | só no GitHub, a partir do primeiro push |
| E2E (`npm run test:e2e`) no build de produção | conferido localmente; execuções em `docs/TESTES.md`, "Resultados" |
| Conexão pelo pooler do Neon com `verify-full`, `neon_superuser`, `statement_timeout` no papel | só na hospedagem |
| Região `gru1`, tempo do scrypt, IP do `x-forwarded-for`, ação reenviada, regra do Firewall | só na hospedagem |
| Verificação contra robôs: widget, CSP, token esperado antes do envio, Siteverify, tema, teclado, 390 e 1440 px, falha da Cloudflare | conferido no `next dev` com as chaves de teste (a que aprova, a que força a caixa de marcar e a que falha) e com `challenges.cloudflare.com` bloqueado |
| Verificação contra robôs com as chaves reais: endereço e ação conferidos no Siteverify, decisão do modo Managed, tempo do Siteverify a partir de `gru1` | só na hospedagem |
| Backup com `pg_dump` e restauração | não testado |

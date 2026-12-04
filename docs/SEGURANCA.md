# Segurança

O repositório é público: qualquer pessoa conhece as rotas, as tabelas e o código. Nada aqui depende de segredo de implementação; os segredos são só as variáveis de ambiente, que nunca entram no repositório.

## O que protegemos

Lançamentos, saldos, contas, cartões, dívidas, metas e preferências de cada pessoa, e as credenciais de acesso (senha, sessão, 2FA).

## Ameaças e controles

| Ameaça | Controle | Onde |
| --- | --- | --- |
| Usuário A lê ou altera dados de B (IDOR/BOLA) | id do usuário vem só da sessão; toda consulta filtra por `usuario_id`; chaves estrangeiras compostas `(usuario_id, id)`; RLS no papel `minetworth_app` | `servidor/sessao.ts`, `banco/esquema.ts`, migração 0001; testes `isolamento.test.ts`, `fluxos.test.ts`, E2E `lancamentos.spec.ts` |
| Campo extra no formulário (mass assignment) | Zod descarta chaves desconhecidas; casos de uso recebem tipos fechados | `servidor/validacao.ts` |
| SQL injection | Drizzle com consultas parametrizadas; nenhum SQL montado com texto do usuário; busca com `ILIKE` escapando `%`, `_` e `\` | `casos-de-uso/lancamentos.ts` |
| XSS | React escapa a saída; nenhum `dangerouslySetInnerHTML`; CSP com nonce por requisição e `strict-dynamic` | `src/proxy.ts` |
| CSRF | Server Actions só aceitam POST da mesma origem (checagem de `Origin` do Next.js); cookies `SameSite=Lax`; Better Auth valida origem e Fetch Metadata | Next.js, `servidor/autenticacao.ts` |
| Clickjacking | `frame-ancestors 'none'` e `X-Frame-Options: DENY` | `proxy.ts`, `next.config.ts` |
| Rotas HTTP do Better Auth usadas para pular as exigências dos formulários | A rota `/api/auth` só aceita GET, que é o que os links dos e-mails (confirmação e redefinição de senha) precisam; POST recebe 405. Todo formulário passa por uma Server Action, que valida com Zod, aplica os limites de tentativa e pede as confirmações (senha, EXCLUIR) antes de chamar a API do Better Auth | `app/api/auth/[...all]/route.ts`; E2E `autenticacao.spec.ts` |
| Força bruta e credential stuffing | Limites em janela fixa no Postgres, com chaves em HMAC (o banco guarda contagens, não IPs nem e-mails). Entrar: 30 por IP, 8 por e-mail no mesmo IP e 50 por e-mail no total a cada 15 min. Pedir nova senha: 10 por IP, 3 por e-mail no mesmo IP e 10 por e-mail no total por hora. Redefinir a senha pelo link: 10 por IP por hora. Código de 2FA na entrada: 10 por IP a cada 15 min. Cadastro: 5 por IP por hora. Senha pedida nas configurações (trocar senha, 2FA, excluir conta): 5 por usuário e 20 por IP a cada 15 min. Senhas com scrypt, N=2^17 | `servidor/limite-de-taxa.ts`, `(autenticacao)/acoes.ts`, `configuracoes/acoes.ts`, `servidor/senha.ts`; E2E `autenticacao.spec.ts` |
| Enumeração de contas | Mesma mensagem para senha errada e e-mail inexistente; cadastro com e-mail já usado responde igual e avisa o dono por e-mail; recuperação de senha sempre responde "se existir". Os e-mails saem em segundo plano, depois da resposta (`backgroundTasks` com `waitUntil`), então o envio não pesa no tempo de resposta, e o pedido de nova senha não revela pela demora se a conta existe. Como uma falha de envio só aparece no log, `RESEND_API_KEY` é obrigatória em produção | `(autenticacao)/acoes.ts`, `servidor/autenticacao.ts`, `servidor/ambiente.ts` |
| Pré-sequestro de conta (alguém cadastra o e-mail de outra pessoa com uma senha própria) | O link de confirmação não abre sessão (`autoSignInAfterVerification: false`): confirma o e-mail e leva para a entrada, que pede a senha. A vítima não passa a usar, sem saber, uma conta cuja senha outra pessoa conhece | `servidor/autenticacao.ts`, `(autenticacao)/acoes.ts` |
| Senha fraca ou vazada | Mínimo de 10 caracteres; checagem na API de k-anonimato do Have I Been Pwned (só 5 caracteres do hash saem) | `servidor/autenticacao.ts` |
| Sequestro de sessão | Cookie `HttpOnly`, `Secure` em produção, `SameSite=Lax`; sessão no banco, revogável; trocar ou redefinir a senha encerra as outras sessões; o token nunca vai para o HTML: a lista de sessões é lida da tabela `session` sem a coluna do token, e encerrar uma sessão acha o token pelo id só entre as sessões do próprio usuário | `servidor/sessoes-abertas.ts`, `configuracoes/acoes.ts`; teste `sessoes-abertas.test.ts` |
| Fixação de sessão | Sessão nova a cada entrada (Better Auth) | Better Auth |
| Ação sensível com sessão roubada | Trocar senha, ativar ou desativar 2FA e excluir a conta pedem a senha; exclusão pede também digitar EXCLUIR | `configuracoes/acoes.ts` |
| Redirecionamento aberto | `para`/`voltar` só aceitam caminhos internos (`/` seguido de não `/`) | `(autenticacao)/acoes.ts`, `lancamentos/acoes.ts` |
| Arquivo de importação malicioso | Até 2 MB e 5.000 linhas; OFX com `DOCTYPE` ou `ENTITY` recusado (XXE); parser próprio sem resolver entidades; transações validadas de novo no servidor | `dominio/importacao/` |
| Injeção de fórmula no CSV exportado | Campos de texto que começam com `=`, `+`, `-`, `@`, tab, CR ou LF, inclusive `=`, `+`, `-` e `@` em largura total, ganham `'` | `dominio/importacao/exportacao.ts` |
| Script com sessão válida enchendo o banco | Teto de 60 gravações por minuto por usuário (`limitarEscritas`) nas Server Actions que gravam; a importação conta uma gravação a cada 500 transações ou fração. As ações que conferem senha usam o limite de senha da linha de força bruta. "Ocultar valores", que só inverte um campo das preferências, fica fora do teto | `servidor/limite-de-taxa.ts`, `acoes.ts` de cada área |
| Exposição de segredos | Variáveis validadas só no servidor (`server-only`); nada com prefixo `NEXT_PUBLIC_`; sem source maps de produção no navegador; Gitleaks no CI com regras próprias para URL do Postgres, segredo do Better Auth e chave da Resend. Nas duas primeiras, o secret scanning do GitHub não alerta nem bloqueia (a URI do Neon só gera notificação ao parceiro, e os padrões genéricos só existem com Secret Protection pago em repositório de organização) | `servidor/ambiente.ts`, `.gitleaks.toml`, `ci.yml` |
| Cache de dados privados | Páginas da área logada são dinâmicas (sessão e cookies); exportações com `Cache-Control: no-store` | Next.js |
| Preview escrevendo em produção | Banco separado por ambiente; Preview sem acesso ao banco de produção (ver IMPLANTACAO.md) | Vercel e Neon |
| Dependência comprometida | Lockfile, `npm ci`, scripts de instalação desligados no `.npmrc` (`ignore-scripts=true`; as únicas dependências que declaram script são o esbuild, que encontra o binário pelo pacote opcional da plataforma, e o fsevents, opcional e só para macOS), `npm audit` no CI, Dependabot, CodeQL, actions fixadas por SHA | `.npmrc`, `.github/` |
| Consulta presa ou abusiva | `statement_timeout` de 10 s; listas com limite; período de relatórios limitado | `banco/cliente.ts` |
| Dados em log | Erros inesperados do banco vão para o log do servidor só com o código do Postgres, a restrição e a tabela, sem a consulta e os parâmetros; os demais, só com nome e mensagem; o logger do Better Auth corta os parâmetros de consulta (token de redefinição, e-mail, nome); mensagens ao usuário são genéricas; nenhum log com valores de lançamento | `servidor/registro.ts`, `servidor/autenticacao.ts`, `app/(app)/resultado.ts` |

## Papéis do banco

- Dono do esquema (`DATABASE_URL_MIGRACAO`): só roda migrações, fora do build.
- Papel de login da aplicação (`DATABASE_URL`): lê e escreve as tabelas de autenticação e é membro de `minetworth_app`.
- `minetworth_app` (sem login): DML só nas tabelas financeiras, com RLS. Cada transação da aplicação troca para ele e grava `app.usuario_id`. Sem esse valor, a política não devolve linha alguma.

## O que não está coberto

- Não há proteção contra quem já controla o aparelho desbloqueado da pessoa.
- Os limites por IP e por e-mail no mesmo IP são contornáveis com muitos IPs. O teto total por e-mail continua valendo, e quem o esgota bloqueia também a entrada do dono da conta até a janela acabar (15 min).
- Depois que a vítima confirma um e-mail cadastrado por outra pessoa, quem fez o cadastro consegue entrar com a senha que escolheu até a vítima redefinir a senha, o que encerra as outras sessões. Nessa janela, quem fez o cadastro também poderia ativar a verificação em duas etapas e deixar a vítima sem acesso depois da redefinição: não leria os dados, mas bloquearia a conta.
- No cadastro, o tempo de resposta ainda pode diferir entre um e-mail novo (grava o usuário e prepara as categorias) e um já cadastrado. A resposta e o texto são iguais; o tempo não foi medido nem igualado.
- Não há WAF próprio; o da Vercel cobre o básico do plano usado.
- Os backups dependem do provedor do banco (ver IMPLANTACAO.md).

## Auditorias

Registro das verificações feitas e dos achados, em ordem.

| Data | Verificação | Resultado |
| --- | --- | --- |
| 2026-12-03 | Testes de isolamento (RLS, chaves compostas, casos de uso, E2E) | ver TESTES.md |
| 2026-12-04 | Revisão da autenticação | Corrigidos: POST nas rotas do Better Auth sem os limites e as confirmações das Server Actions (excluir a conta sem senha nos primeiros 15 min de sessão, senhas sem o teto por e-mail); link de confirmação que abria sessão; bloqueio do dono da conta por senhas erradas vindas de outro IP; tempo de resposta do pedido de nova senha que revelava a conta; parâmetros de consulta no log do Better Auth. E2E novos em `autenticacao.spec.ts` |
| 2026-12-04 | Revisão de código e de telas (quatro rodadas, cada correção conferida por um verificador independente) | Corrigidos: teto de gravações só no registro de lançamento (agora em toda ação que grava, com peso por lote na importação); 2FA que nunca ativava (expressão do código de 6 números); `?aviso=__proto__` que derrubava a área logada; saldo exato na mensagem de recusa ao arquivar com "Ocultar valores" ligado; pagamento de fatura futura aceito no servidor (a regra existia só na tela) |

## Como relatar uma vulnerabilidade

Abra um aviso de segurança privado no repositório (Security → Report a vulnerability). Não abra issue pública com detalhes de exploração.

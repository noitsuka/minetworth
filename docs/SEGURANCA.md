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
| Força bruta e credential stuffing | Limites por IP e por e-mail no Postgres (entrar: 8 por e-mail e 30 por IP a cada 15 min; cadastro: 5 por IP por hora); limite próprio do Better Auth nas rotas `/api/auth/*`; scrypt com N=2^17 | `servidor/limite-de-taxa.ts`, `servidor/senha.ts` |
| Enumeração de contas | Mesma mensagem para senha errada e e-mail inexistente; cadastro com e-mail já usado responde igual e avisa o dono por e-mail; recuperação de senha sempre responde "se existir" | `(autenticacao)/acoes.ts`, Better Auth |
| Senha fraca ou vazada | Mínimo de 10 caracteres; checagem na API de k-anonimato do Have I Been Pwned (só 5 caracteres do hash saem) | `servidor/autenticacao.ts` |
| Sequestro de sessão | Cookie `HttpOnly`, `Secure` em produção, `SameSite=Lax`; sessão no banco, revogável; trocar ou redefinir a senha encerra as outras sessões; o token nunca vai para o HTML (a tela de sessões usa o id) | `configuracoes/acoes.ts` |
| Fixação de sessão | Sessão nova a cada entrada (Better Auth) | Better Auth |
| Ação sensível com sessão roubada | Trocar senha, ativar ou desativar 2FA e excluir a conta pedem a senha; exclusão pede também digitar EXCLUIR | `configuracoes/acoes.ts` |
| Redirecionamento aberto | `para`/`voltar` só aceitam caminhos internos (`/` seguido de não `/`) | `(autenticacao)/acoes.ts`, `lancamentos/acoes.ts` |
| Arquivo de importação malicioso | Até 2 MB e 5.000 linhas; OFX com `DOCTYPE` ou `ENTITY` recusado (XXE); parser próprio sem resolver entidades; transações validadas de novo no servidor | `dominio/importacao/` |
| Injeção de fórmula no CSV exportado | Campos de texto que começam com `=`, `+`, `-`, `@`, tab ou CR ganham `'` | `dominio/importacao/exportacao.ts` |
| Exposição de segredos | Variáveis validadas só no servidor (`server-only`); nada com prefixo `NEXT_PUBLIC_`; sem source maps de produção no navegador; Gitleaks no CI com regras para URL do Postgres e segredo do Better Auth, que o secret scanning do GitHub não detecta | `servidor/ambiente.ts`, `.gitleaks.toml`, `ci.yml` |
| Cache de dados privados | Páginas da área logada são dinâmicas (sessão e cookies); exportações com `Cache-Control: no-store` | Next.js |
| Preview escrevendo em produção | Banco separado por ambiente; Preview sem acesso ao banco de produção (ver IMPLANTACAO.md) | Vercel e Neon |
| Dependência comprometida | Lockfile, `npm ci`, scripts de instalação bloqueados por padrão no npm 11, `npm audit` no CI, Dependabot, CodeQL, actions fixadas por SHA | `.github/` |
| Consulta presa ou abusiva | `statement_timeout` de 10 s; listas com limite; período de relatórios limitado | `banco/cliente.ts` |
| Dados em log | Erros inesperados vão para o log do servidor; mensagens ao usuário são genéricas; nenhum log com valores de lançamento | `app/(app)/resultado.ts` |

## Papéis do banco

- **Dono do esquema** (`DATABASE_URL_MIGRACAO`): só roda migrações, fora do build.
- **Papel de login da aplicação** (`DATABASE_URL`): lê e escreve as tabelas de autenticação e é membro de `minetworth_app`.
- **`minetworth_app`** (sem login): DML só nas tabelas financeiras, com RLS. Cada transação da aplicação troca para ele e grava `app.usuario_id`. Sem esse valor, a política não devolve linha alguma.

## O que não está coberto

- Não há proteção contra quem já controla o aparelho desbloqueado da pessoa.
- O limite de tentativas por IP é contornável com muitos IPs; o limite por e-mail continua valendo.
- Não há WAF próprio; o da Vercel cobre o básico do plano usado.
- Os backups dependem do provedor do banco (ver IMPLANTACAO.md).

## Auditorias

Registro das verificações feitas e dos achados, em ordem.

| Data | Verificação | Resultado |
| --- | --- | --- |
| 2026-12-03 | Testes de isolamento (RLS, chaves compostas, casos de uso, E2E) | ver TESTES.md |

## Como relatar uma vulnerabilidade

Abra um aviso de segurança privado no repositório (Security → Report a vulnerability). Não abra issue pública com detalhes de exploração.

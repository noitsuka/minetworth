# MiNetworth

Controle financeiro pessoal para quem paga contas todo mês, usa cartão de crédito e parcela compras. A tela inicial mostra quanto dá para gastar até o fim do mês sem o saldo ficar negativo em nenhum dia.

![Painel da MiNetworth com dados de exemplo](public/capturas/painel-desktop-claro.webp)

![Simulador "E se…?" com uma compra parcelada de exemplo](public/capturas/projecao-desktop-claro.webp)

*Capturas do app com dados fictícios: o painel do mês e o simulador "E se…?".*

## Como o livre para gastar é calculado

O número principal da MiNetworth é o "livre para gastar": o menor saldo projetado dia a dia até o fim do mês, menos o que está guardado em metas. Como um gasto de hoje reduz o saldo de todos os dias seguintes, o limite é o dia mais apertado. A projeção junta saldo, contas a pagar, faturas e receitas previstas, e o painel mostra a conta que leva ao valor. O simulador "E se…?" testa hipóteses sem alterar os dados. As regras estão em [docs/DOMINIO-FINANCEIRO.md](docs/DOMINIO-FINANCEIRO.md).

## O que faz

- Painel do mês: o livre para gastar e a conta que leva a ele, vencimentos até o fim do mês que podem ser marcados como pagos ou recebidos ali mesmo, saldo dia a dia, quanto sobrou nos meses anteriores, gastos por categoria e, de cada cartão, a situação da fatura e o limite usado.
- Lançamentos: despesas, receitas e transferências; parcelado em conta ou no cartão; repetição; edição de "esta e as próximas" parcelas; estorno; busca e filtros.
- Cartões de crédito: fatura certa pelo melhor dia de compra, parcelas em faturas seguidas, pagamento total ou parcial, saldo levado para a próxima fatura, cancelamento de parcelas futuras, devolução de crédito, limite usado e disponível.
- Contas fixas e assinaturas: custo mensal e anual equivalente, próximo vencimento, último pagamento, pausar, retomar, encerrar e excluir.
- Planejamento: orçamentos por categoria com ritmo de gasto, metas com quanto guardar por mês, dívidas com saldo devedor explicado.
- Projeção e simulador "E se…?": saldo dia a dia por até 12 meses, contando o atual, e hipóteses (gasto ou receita extra, compra parcelada, cancelar uma conta fixa, atrasar um recebimento previsto, como o salário) calculadas sem gravar nada.
- Relatórios e calendário: receitas × despesas pela data da compra ou pelo que saiu da conta, categorias, patrimônio, fixos × variáveis, comprometimento da renda, faturas por mês de vencimento; calendário com o que entra e sai em cada dia do mês.
- Seus dados: importação de extratos OFX e CSV com prévia, detecção de duplicatas e opção de desfazer, exportação em JSON e CSV, exclusão da conta pelo app.
- Conta: só nome de usuário e senha, sem e-mail; recuperação da senha por 10 códigos de uso único; verificação em duas etapas opcional, com app autenticador; sessões abertas; modo que oculta os valores da tela; tema claro e escuro.

## Como funciona por dentro

- Next.js 16 (App Router): páginas renderizadas no servidor e formulários com Server Actions, que funcionam mesmo antes de o JavaScript carregar.
- PostgreSQL 18 com Drizzle ORM. Em produção, Neon; no desenvolvimento e nos testes, PGlite (o próprio Postgres em WebAssembly), sem Docker.
- Livro de lançamentos: não existe coluna de saldo. O saldo é a soma dos lançamentos efetivados, em centavos inteiros. Transferências são duas linhas que somam zero, garantidas por um gatilho no banco.
- Isolamento entre usuários em três camadas: filtro por usuário em toda consulta, chaves estrangeiras compostas e Row-Level Security.
- Better Auth para autenticação, com um plugin próprio para o cadastro por nome de usuário e a recuperação por códigos, que o Better Auth não tem.
- Regras financeiras puras em `src/dominio`, sem banco nem React, com testes de propriedade (fast-check). O simulador usa no navegador as mesmas funções que o servidor.
- Interface em CSS Modules com tokens; gráficos em SVG desenhados no servidor, sem biblioteca de gráficos no navegador.

Detalhes em [docs/ARQUITETURA.md](docs/ARQUITETURA.md) e [docs/DOMINIO-FINANCEIRO.md](docs/DOMINIO-FINANCEIRO.md).

## Segurança

- Cada usuário só vê os próprios dados: o id vem da sessão, toda consulta filtra por ele, as chaves estrangeiras incluem o usuário e o banco aplica Row-Level Security num papel sem permissão de alterar tabelas. Testes de integração e de ponta a ponta tentam ler e alterar dados de outra conta.
- Senhas com scrypt (N = 2^17, 128 MiB), mínimo de 10 caracteres e consulta ao Have I Been Pwned por k-anonimato no cadastro, na troca e na recuperação.
- Os códigos de recuperação aparecem uma vez; o banco guarda só o HMAC de cada um. Com a verificação em duas etapas ligada, recuperar a senha pede também o código do app.
- Limites de tentativas guardados no Postgres, com as chaves em HMAC, e um orçamento diário de verificações de senha, que também protege a cota gratuita de CPU da Vercel.
- Verificação contra robôs (Cloudflare Turnstile) ao entrar, criar conta e recuperar a conta, quase sempre invisível. Um terço do orçamento de verificações de senha e metade das contas novas do dia ficam reservados a quem passa por ela, para que robôs com muitos IPs não fechem a entrada e o cadastro de todo mundo até a meia-noite.
- Content-Security-Policy com nonce por requisição, cookies de sessão `HttpOnly`, `Secure` e `SameSite=Lax`, cabeçalhos contra clickjacking e sniffing de tipo.
- No CI: Gitleaks no histórico inteiro, CodeQL, `npm audit` e Dependabot, com as actions fixadas por SHA. Scripts de instalação de pacotes desligados no `.npmrc`.

As revisões de segurança foram feitas durante o desenvolvimento; não houve auditoria externa. Modelo de ameaças, o que não está coberto e como relatar uma vulnerabilidade em [docs/SEGURANCA.md](docs/SEGURANCA.md).

## Rodando na sua máquina

Requisitos: Node.js 26 e npm 11. Não precisa de Docker nem de Postgres instalado.

1. Instale as dependências:

   ```bash
   npm ci
   ```

2. Crie o `.env.local` a partir do exemplo (no PowerShell, `Copy-Item .env.exemplo .env.local`) e preencha `BETTER_AUTH_SECRET` com o valor gerado pelo comando que está no arquivo:

   ```bash
   cp .env.exemplo .env.local
   ```

3. Num terminal, suba o banco local. Ele aplica as migrações ao iniciar e guarda os dados em `.dados/pglite`; deixe-o rodando:

   ```bash
   npm run banco
   ```

4. Em outro terminal, crie as contas de exemplo e suba o app em http://localhost:3000:

   ```bash
   npm run exemplo   # conta "exemplo" com três meses de dados fictícios e conta "vazia", sem dados
   npm run dev
   ```

As senhas das duas contas estão no começo de `scripts/dados-de-exemplo.ts`. O script se recusa a rodar contra um banco que não seja local. Se o `npm run dev` usar outra porta, ajuste `BETTER_AUTH_URL` no `.env.local`.

### Variáveis de ambiente

| Variável | Para que serve |
| --- | --- |
| `DATABASE_URL` | Conexão da aplicação (em produção, um papel sem permissão de alterar tabelas). |
| `BETTER_AUTH_SECRET` | Assina sessões e tokens e deriva a chave dos códigos de recuperação. 32 bytes aleatórios. Trocar o valor invalida os códigos já entregues e torna ilegível o segredo do 2FA de quem o ativou, que fica sem entrar. |
| `BETTER_AUTH_SECRETS` | Opcional, só durante a troca do segredo ([docs/SEGURANCA.md](docs/SEGURANCA.md)). |
| `BETTER_AUTH_URL` | Endereço público da aplicação. |
| `RESPONSAVEL_PELOS_DADOS`, `EMAIL_DE_PRIVACIDADE` | Responsável pelos dados e contato mostrados na política de privacidade. |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Chaves do widget do Cloudflare Turnstile, a verificação contra robôs. O `.env.exemplo` traz as chaves de teste da Cloudflare, que aprovam qualquer um; com endereço público, o app exige as de um widget próprio. |
| `REPOSITORIO_PUBLICO` | Com `sim`, o rodapé da landing e das páginas públicas mostra o ícone do GitHub com o link para o código. Fica vazia enquanto o repositório for privado. |
| `DATABASE_URL_MIGRACAO` | Só no `.env.migracao`, para migrar o banco de produção com o papel dono do esquema. Nunca na Vercel. |

Nenhum valor real fica no repositório.

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento. |
| `npm run banco` | Postgres local (PGlite) na porta 5433, com as migrações aplicadas. |
| `npm run exemplo` | Contas de exemplo com dados fictícios. |
| `npm test` | Testes de unidade e de integração (Postgres real em memória). |
| `npm run test:e2e` | Testes de ponta a ponta com Playwright no build de produção. |
| `npm run lint` / `npm run typecheck` | ESLint e TypeScript. |
| `npm run db:gerar` / `npm run db:migrar` | Gerar migrações a partir do esquema e aplicá-las no banco do `.env.local` (Drizzle Kit). |
| `npm run db:migrar:producao` | Aplicar as migrações no banco do `.env.migracao` (ver [docs/IMPLANTACAO.md](docs/IMPLANTACAO.md)). |
| `npm run capturas` | Refaz as capturas da landing a partir da conta de exemplo. |

## Testes

Regras financeiras com casos de borda e testes de propriedade; casos de uso contra Postgres real (PGlite), incluindo RLS, chaves compostas e o gatilho de transferência; fluxos completos no navegador, inclusive isolamento entre duas contas; verificação automática de acessibilidade com axe-core, nos temas claro e escuro.

```bash
npm test                              # não precisa do banco local
npx playwright install chromium       # só na primeira vez
npm run test:e2e                      # faz o build e usa as portas 5499 e 3200
```

O E2E sobe um banco em memória e o build de produção sozinho, sem tocar no banco local, e precisa de internet para carregar o widget da verificação contra robôs. Estratégia e resultados em [docs/TESTES.md](docs/TESTES.md).

## Publicação

O app foi preparado para rodar nos planos gratuitos da Vercel (Hobby), do Neon (Free) e do Turnstile da Cloudflare (Free), sem domínio próprio e sem serviço de e-mail. Sem cartão cadastrado nesses serviços, o custo é R$ 0; quando uma cota gratuita acaba, parte do serviço para até o mês seguinte. Passo a passo, cotas e o que acontece quando cada uma acaba em [docs/IMPLANTACAO.md](docs/IMPLANTACAO.md).

## Estrutura

```
src/dominio        regras financeiras puras
src/servidor       banco, autenticação e casos de uso (só no servidor)
src/app            páginas e Server Actions
src/componentes    componentes de interface
src/estilos        tokens e estilos globais
drizzle            migrações SQL
testes/e2e         testes de ponta a ponta
scripts            banco local, dados de exemplo e capturas
docs               arquitetura, domínio, produto, segurança, implantação, testes
```

## Licença

[MIT](LICENSE), © 2026 Gabriel Barreto.

As licenças das dependências não impedem a MIT: quase todas são permissivas (MIT, Apache-2.0, ISC, BSD). As exceções ficam fora do repositório: os binários LGPL do sharp são dependências opcionais do Next que o npm instala, e as ferramentas MPL (lightningcss, no build de CSS, e axe-core, nos testes) não são copiadas para cá.

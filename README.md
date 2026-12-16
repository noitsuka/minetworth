<p align="center">
  <img src="src/app/icon.svg" width="56" alt="">
</p>

<h1 align="center">MiNetworth</h1>

<p align="center">
  Controle financeiro pessoal que mostra quanto dá para gastar até o fim do mês sem o saldo ficar negativo em nenhum dia.
</p>

<p align="center">
  <a href="https://minetworth.vercel.app">Abrir o site</a> ·
  <a href="docs/ARQUITETURA.md">Arquitetura</a> ·
  <a href="docs/DOMINIO-FINANCEIRO.md">Regras financeiras</a>
</p>

<p align="center">
  <a href="https://github.com/noitsuka/minetworth/actions/workflows/ci.yml"><img src="https://github.com/noitsuka/minetworth/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
</p>

![Painel do mês com dados de exemplo](public/capturas/painel-desktop-claro.webp)

## Visão geral

Saldo em conta não diz quanto dá para gastar. A fatura do cartão vence daqui a dez dias, o aluguel no dia 5, o salário só cai no dia 20, e uma compra parcelada de meses atrás ainda tem quatro parcelas pela frente. Um gasto de hoje reduz o saldo de todos os dias seguintes, então o limite real é o dia mais apertado do mês.

A MiNetworth faz essa conta. Ela projeta o saldo dia a dia com contas, faturas, parcelas e receitas previstas, e o número principal do painel é o "livre para gastar": o menor saldo até o fim do mês, menos o que está guardado em metas. O painel mostra a conta que leva ao valor, e o simulador "E se…?" testa uma compra ou um atraso de salário sem gravar nada.

Dá para começar em qualquer dia do mês. O cadastro pergunta o que já aconteceu (salário recebido, contas pagas, fatura paga ou paga em parte, parcelas que ainda faltam) e não pede o histórico.

Para testar, abra o [site](https://minetworth.vercel.app) e crie uma conta com um nome de usuário e uma senha. Não há e-mail nem dados pessoais no cadastro; use valores fictícios.

## Telas

| Simulador "E se…?" | Calendário do mês |
| --- | --- |
| ![Simulador com uma compra parcelada de exemplo](public/capturas/projecao-desktop-claro.webp) | ![Calendário com entradas e saídas de cada dia](public/capturas/calendario-desktop-claro.webp) |

| Painel no celular | Painel no tema escuro |
| --- | --- |
| ![Painel no celular](public/capturas/painel-celular-claro-2x.webp) | ![Painel no tema escuro](public/capturas/painel-desktop-escuro.webp) |

## Funcionalidades

### Para quem usa

- Painel do mês com o livre para gastar e a conta que leva a ele, os vencimentos até o fim do mês (marcados como pagos ou recebidos ali mesmo), o saldo dia a dia, quanto sobrou nos meses anteriores, gastos por categoria e a situação de cada cartão
- Lançamentos de despesa, receita e transferência, parcelados em conta ou no cartão, com repetição, edição de "esta e as próximas", estorno, busca e filtros
- Cartões com a fatura certa pelo melhor dia de compra, parcelas em faturas seguidas, pagamento total ou parcial, saldo levado para a fatura seguinte, cancelamento de parcelas futuras, devolução de crédito e limite usado e disponível
- Cadastro do cartão pela situação de hoje: a última fatura já paga, paga em parte ou em aberto, os gastos desde o fechamento e as compras parceladas que ainda estão sendo pagas
- Contas fixas e assinaturas com custo mensal e anual, próximo vencimento, pausa e encerramento
- Orçamentos por categoria com ritmo de gasto, metas com quanto guardar por mês e dívidas com o saldo devedor explicado
- Projeção do saldo por até 12 meses e simulador de gasto extra, compra parcelada, conta fixa cancelada ou recebimento atrasado
- Relatórios de receitas e despesas pela data da compra ou pelo que saiu da conta, patrimônio, fixos e variáveis, comprometimento da renda e calendário do mês
- Importação de extratos OFX e CSV com prévia e detecção de duplicatas, exportação em JSON e CSV e exclusão da conta pelo app
- Modo que esconde os valores da tela, tema claro e escuro, interface pensada para o celular

### Por baixo

- Não existe coluna de saldo: o saldo é a soma dos lançamentos efetivados, em centavos inteiros, e uma transferência são duas linhas que somam zero, garantidas por um gatilho no banco
- O que aconteceu antes de usar o app entra como ajuste, sem virar gasto do mês nem pagamento repetido
- Cada usuário só enxerga os próprios dados, com filtro em toda consulta, chaves estrangeiras que incluem o usuário e Row-Level Security no PostgreSQL
- Regras financeiras puras em `src/dominio`, sem banco nem React, usadas igualmente pelo servidor e pelo simulador no navegador
- Formulários com Server Actions, que funcionam antes de o JavaScript carregar
- Gráficos em SVG desenhados no servidor, sem biblioteca de gráficos no navegador

## Stack

| Camada | Tecnologias |
| --- | --- |
| Aplicação | Next.js 16 (App Router, Server Actions), React 19, TypeScript, CSS Modules |
| Banco | PostgreSQL 18 no Neon, PGlite (Postgres em WebAssembly) no desenvolvimento e nos testes, Drizzle ORM |
| Autenticação | Better Auth com um plugin próprio para conta por nome de usuário e códigos de recuperação, 2FA por app autenticador, Cloudflare Turnstile |
| Qualidade | Vitest, fast-check, Playwright, axe-core, ESLint, GitHub Actions, CodeQL, Gitleaks |
| Infra | Vercel, Neon, Cloudflare Turnstile, nos planos gratuitos |

## Arquitetura

```mermaid
flowchart LR
    pessoa([Pessoa]) --> app[Next.js na Vercel]
    app -->|Server Actions| auth[Better Auth]
    app -->|papel sem permissão de DDL, com RLS| banco[(PostgreSQL no Neon)]
    app -->|confere o token do formulário| turnstile[Cloudflare Turnstile]
```

Toda leitura ou gravação financeira roda numa transação que assume um papel sujeito a Row-Level Security, com o id do usuário tirado da sessão. As telas são renderizadas no servidor; o navegador recebe HTML e só o JavaScript das partes interativas.

```
src/dominio       datas, centavos, faturas, parcelas, recorrências, projeção e simulador (funções puras)
src/servidor      banco, autenticação, limites de tentativa e casos de uso
src/app           páginas e Server Actions
src/componentes   componentes de interface e gráficos
drizzle           migrações SQL
testes/e2e        testes de ponta a ponta
docs              arquitetura, domínio, segurança, implantação e testes
```

## Decisões técnicas

1. [O saldo é a soma do livro](docs/ARQUITETURA.md). Sem coluna de saldo para desatualizar; ajustes e saldo inicial também são lançamentos.
2. [Livre para gastar pelo dia mais apertado](docs/DOMINIO-FINANCEIRO.md). O saldo de hoje não basta quando uma conta grande vence antes do salário.
3. [Fatura pelo melhor dia de compra](docs/DOMINIO-FINANCEIRO.md). É o dia que o app do banco mostra, e o dia 31 vira o último dia de meses mais curtos.
4. [Conta sem e-mail](docs/SEGURANCA.md). Nome de usuário e senha, com 10 códigos de recuperação de uso único guardados como HMAC; nenhum provedor de e-mail.
5. [Isolamento em três camadas](docs/ARQUITETURA.md). Filtro por usuário, chaves estrangeiras compostas e Row-Level Security.
6. [Orçamento de verificações de senha](docs/SEGURANCA.md). O hash de senha é a parte cara; um teto diário protege a cota de CPU gratuita, e parte dele fica reservada a quem passa pelo Turnstile.
7. [Postgres de verdade nos testes](docs/TESTES.md). PGlite em memória com as mesmas migrações de produção, sem Docker.

## Segurança

| Cenário | Resposta |
| --- | --- |
| Usuário tenta abrir, editar ou apagar um registro de outra conta pelo id | não encontrado; a consulta filtra pelo usuário e a Row-Level Security barra o resto |
| Senhas erradas seguidas no mesmo nome de usuário | 5 livres, depois uma espera que dobra até 1 hora; o dono continua entrando no navegador que já usou |
| Nome de usuário inexistente | a mesma mensagem e o mesmo tempo de resposta de uma senha errada |
| Robôs com muitos IPs tentando esgotar a cota de verificações de senha | um terço do orçamento diário e metade das contas novas ficam para quem passa pelo Turnstile |
| Código de recuperação usado de novo | recusado; o gasto do código é atômico, e com 2FA ligado a recuperação pede também o código do app |
| Senha trocada pela recuperação | todas as sessões da conta são encerradas |
| Formulário enviado de outro site | recusado pela conferência de origem das Server Actions |
| Script na descrição de um lançamento ou no nome de uma categoria | exibido como texto; a Content-Security-Policy usa nonce por requisição |
| Exportação ou importação gigante para esgotar a cota do banco | tetos diários de leitura em bytes e de gravação em linhas |

Senhas com scrypt e consulta ao Have I Been Pwned por k-anonimato. Cookies de sessão `HttpOnly`, `Secure` e `SameSite=Lax`. O modelo de ameaças e o que não está coberto ficam em [docs/SEGURANCA.md](docs/SEGURANCA.md).

## Testes

```bash
npm test                              # unidade e integração, com PostgreSQL em memória
npx playwright install chromium       # só na primeira vez
npm run test:e2e                      # build de produção e fluxos no navegador
```

863 testes de unidade e integração: regras financeiras com casos de borda e testes de propriedade (fast-check), casos de uso contra PostgreSQL em memória com as migrações de produção, Row-Level Security e autenticação. Mais 75 execuções de ponta a ponta no build de produção, no desktop e no celular, nos temas claro e escuro, com verificação de acessibilidade pelo axe. A CI roda tudo a cada push, além de CodeQL, Gitleaks no histórico inteiro e `npm audit`.

## Executando localmente

Requisitos: Node.js 26. Não precisa de Docker nem de PostgreSQL instalado.

```bash
npm ci
cp .env.exemplo .env.local   # preencha BETTER_AUTH_SECRET com o comando que está no arquivo
npm run banco                # PostgreSQL local na porta 5433; deixe rodando
npm run exemplo              # em outro terminal: contas "exemplo" e "vazia" com dados fictícios
npm run dev
```

Site em `http://localhost:3000`. As senhas das contas de exemplo estão no começo de `scripts/dados-de-exemplo.ts`.

## Deploy

A aplicação roda na Vercel com as funções em São Paulo (`gru1`). O banco é um PostgreSQL no Neon na mesma região. Migrações rodam da máquina de quem publica, com o papel dono do esquema; a aplicação usa outro papel, sem permissão de alterar tabelas.

| Variável | Descrição |
| --- | --- |
| `DATABASE_URL` | conexão pelo pooler, com o papel da aplicação |
| `BETTER_AUTH_SECRET` | 32 bytes aleatórios; assina sessões e deriva a chave dos códigos de recuperação |
| `BETTER_AUTH_URL` | endereço público, com `https://` |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | chaves do widget do Turnstile; com endereço público o app não sobe sem elas |
| `RESPONSAVEL_PELOS_DADOS`, `EMAIL_DE_PRIVACIDADE` | quem responde pelos dados e o contato mostrado na política de privacidade |
| `REPOSITORIO_PUBLICO` | `sim` mostra o ícone do GitHub no rodapé |

Migrações: `npm run db:migrar:producao`, que lê a conexão do dono no `.env.migracao`. O passo a passo, as cotas gratuitas e o que acontece quando cada uma acaba estão em [docs/IMPLANTACAO.md](docs/IMPLANTACAO.md).

## Limitações e próximos passos

- Sem conexão automática com bancos: os dados entram à mão ou por arquivo OFX ou CSV.
- Sem e-mail: quem perde a senha e os códigos de recuperação perde a conta.
- Só reais (BRL) e fusos horários do Brasil.
- Os planos gratuitos têm cotas mensais; se uma acabar, o site pode ficar fora do ar até o mês seguinte.

## Licença

[MIT](LICENSE)

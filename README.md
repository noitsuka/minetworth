# MiNetworth

Controle financeiro pessoal para quem paga contas todo mês, usa cartão de crédito e parcela compras. A tela inicial mostra quanto dá para gastar até o fim do mês sem o saldo ficar negativo em nenhum dia.

![Painel da MiNetworth com dados de exemplo](public/capturas/painel-desktop-claro.webp)

*Captura do app com dados fictícios.*

## O que a MiNetworth faz de diferente

Os apps brasileiros estudados na [pesquisa de produto](docs/PESQUISA.md) já modelam fatura e parcelas e mostram algum saldo previsto. Na MiNetworth, o número principal é o "livre para gastar": o menor saldo projetado dia a dia até o fim do mês, menos o que está reservado em metas. Como um gasto de hoje reduz o saldo de todos os dias seguintes, o limite é o dia mais apertado. A projeção junta saldo, contas a pagar, faturas e receitas previstas e explica de onde vem cada número. O simulador "E se…?" testa hipóteses sem alterar os dados, e o código é aberto.

## O que faz

- Painel do mês: livre para gastar até o fim do mês (o dia mais apertado da projeção, menos o que está reservado em metas), saldo dia a dia realizado e previsto, vencimentos dos próximos 10 dias que podem ser marcados como pagos ou recebidos ali mesmo, gasto e contas a pagar do mês, gastos por categoria, faturas a pagar.
- Lançamentos: despesas, receitas e transferências; parcelado em conta ou no cartão; repetição; edição de "esta e as próximas" parcelas; estorno; busca e filtros.
- Cartões de crédito: fatura certa pelo melhor dia de compra, parcelas em faturas seguidas, pagamento total ou parcial, saldo levado para a próxima fatura, cancelamento de parcelas futuras, limite usado e disponível.
- Contas fixas e assinaturas: custo mensal e anual equivalente, próximo vencimento, último pagamento, pausar, retomar, encerrar e excluir.
- Planejamento: orçamentos por categoria com ritmo de gasto, metas com aporte mensal necessário, dívidas com saldo devedor explicado.
- Projeção e simulador "E se…?": saldo dia a dia por até 12 meses, contando o atual, e hipóteses (gasto ou receita extra, compra parcelada, cancelar uma conta fixa, atrasar um recebimento previsto, como o salário) calculadas sem gravar nada.
- Relatórios e calendário: receitas × despesas pela data da compra ou pelo que saiu da conta, categorias, patrimônio, fixos × variáveis, comprometimento da renda, faturas por mês de vencimento; calendário com o que entra e sai em cada dia do mês.
- Seus dados: importação de extratos OFX e CSV com prévia, detecção de duplicatas e opção de desfazer, exportação em JSON e CSV, exclusão da conta pelo app.
- Conta: confirmação de e-mail, verificação em duas etapas, sessões abertas, modo que oculta os valores da tela, tema claro e escuro.

## Como funciona por dentro

- Next.js 16 (App Router): páginas renderizadas no servidor e formulários com Server Actions, que funcionam mesmo antes de o JavaScript carregar.
- PostgreSQL 18 com Drizzle ORM. Em produção, Neon; no desenvolvimento e nos testes, PGlite (o próprio Postgres em WebAssembly), sem Docker.
- Livro de lançamentos: não existe coluna de saldo. O saldo é a soma dos lançamentos efetivados, em centavos inteiros. Transferências são duas linhas que somam zero, garantidas por um gatilho no banco.
- Isolamento entre usuários em três camadas: filtro por usuário em toda consulta, chaves estrangeiras compostas e Row-Level Security.
- Better Auth para autenticação, com hash scrypt nos parâmetros mínimos da OWASP.
- Regras financeiras puras em `src/dominio`, sem banco nem React, com testes de propriedade (fast-check). O simulador usa no navegador as mesmas funções que o servidor.
- Interface em CSS Modules com tokens; gráficos em SVG desenhados no servidor, sem biblioteca de gráficos no navegador.

Detalhes em [docs/ARQUITETURA.md](docs/ARQUITETURA.md) e [docs/DOMINIO-FINANCEIRO.md](docs/DOMINIO-FINANCEIRO.md).

## Rodando na sua máquina

Requisitos: Node.js 26 e npm 11.

```bash
npm ci
cp .env.exemplo .env.local      # preencha BETTER_AUTH_SECRET (o arquivo explica como gerar)
npm run banco                   # Postgres local na porta 5433, deixe rodando
npm run dev                     # em outro terminal: http://localhost:3000
```

Sem chave da Resend, os e-mails de confirmação ficam em `.dados/emails/`; abra o arquivo mais recente e copie o link.

Para conhecer o app com dados prontos:

```bash
npm run exemplo   # cria exemplo@minetworth.test com três meses de dados fictícios
```

A senha da conta de exemplo está no começo de `scripts/dados-de-exemplo.ts`. O script se recusa a rodar contra um banco que não seja local.

### Variáveis de ambiente

| Variável | Para que serve |
| --- | --- |
| `DATABASE_URL` | Conexão da aplicação (papel sem permissão de alterar tabelas). |
| `DATABASE_URL_MIGRACAO` | Conexão do dono do esquema, só para migrações. |
| `BETTER_AUTH_SECRET` | Assina sessões e tokens. 32 bytes aleatórios. |
| `BETTER_AUTH_URL` | Endereço público da aplicação. |
| `RESEND_API_KEY`, `EMAIL_REMETENTE` | Envio de e-mail de confirmação e de recuperação de senha. |
| `RESPONSAVEL_PELOS_DADOS`, `EMAIL_DE_PRIVACIDADE` | Controlador e contato exibidos na política de privacidade. |

Nenhum valor real fica no repositório. Configuração de produção em [docs/IMPLANTACAO.md](docs/IMPLANTACAO.md).

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento. |
| `npm run banco` | Postgres local (PGlite) com as migrações aplicadas. |
| `npm run exemplo` | Conta de exemplo com dados fictícios. |
| `npm test` | Testes de unidade e de integração (banco real em memória). |
| `npm run test:e2e` | Testes de ponta a ponta com Playwright no build de produção. |
| `npm run lint` / `npm run typecheck` | ESLint e TypeScript. |
| `npm run db:gerar` / `npm run db:migrar` | Gerar e aplicar migrações (Drizzle Kit). |
| `npm run capturas` | Refaz as capturas da landing a partir da conta de exemplo. |

## Testes

Regras financeiras com casos de borda e testes de propriedade; casos de uso contra Postgres real (PGlite), incluindo RLS, chaves compostas e o gatilho de transferência; fluxos completos no navegador, inclusive isolamento entre duas contas; verificação automática de acessibilidade com axe-core. Estratégia e resultados em [docs/TESTES.md](docs/TESTES.md).

## Segurança

Modelo de ameaças, controles e como relatar uma vulnerabilidade em [docs/SEGURANCA.md](docs/SEGURANCA.md).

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
docs               pesquisa, arquitetura, domínio, segurança, implantação
```

## Licença

[MIT](LICENSE).

As licenças das dependências não impedem a MIT: quase todas são permissivas (MIT, Apache-2.0, ISC, BSD). As exceções ficam fora do repositório: os binários LGPL do sharp são dependências opcionais do Next que o npm instala, e as ferramentas MPL (lightningcss, no build de CSS, e axe-core, nos testes) não são copiadas para cá.

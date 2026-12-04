# Arquitetura

## Camadas

```
src/
  dominio/      regras financeiras puras: datas, centavos, faturas, séries, projeção, simulador
  servidor/     só roda no servidor ('server-only')
    banco/      esquema Drizzle, cliente pg, transação por usuário, banco de teste (PGlite)
    casos-de-uso/  operações da aplicação, uma por função, recebendo um Escopo
    autenticacao.ts, sessao.ts, sessoes-abertas.ts, email.ts, senha.ts, limite-de-taxa.ts,
    validacao.ts, ambiente.ts, registro.ts
  app/          rotas do Next.js (App Router), páginas e Server Actions
  componentes/  componentes de interface compartilhados
  estilos/      tokens e estilos globais
drizzle/        migrações SQL versionadas
docs/           documentação
```

`dominio/` não importa nada de banco, React ou Next. É a parte com mais testes, inclusive de propriedade (fast-check), e roda igual no servidor e no navegador: o simulador usa as mesmas funções da projeção.

## Caminho de uma requisição

1. A página ou a Server Action chama `obterContexto()` (`servidor/sessao.ts`). Sem sessão válida, redireciona para `/entrar`. Na primeira requisição do dia, roda a rotina de agendamentos.
2. `noEscopoDoUsuario(fn)` abre uma transação, troca para o papel `minetworth_app` e grava `app.usuario_id` com `set_config(..., true)`, que vale só até o fim da transação.
3. O caso de uso recebe `{ tx, usuarioId, hoje }`. O id do usuário vem da sessão, nunca do navegador.
4. As consultas filtram por `usuario_id` e o Postgres aplica RLS por cima. Se uma consulta esquecer o filtro, a política ainda esconde as linhas de outras pessoas.

Toda entrada de formulário passa por um esquema Zod (`servidor/validacao.ts`) antes do caso de uso. O Zod descarta chaves desconhecidas, o que impede que um campo extra (`usuarioId`, `efetivado`) entre na gravação.

## Modelo financeiro

Detalhes e invariantes em [DOMINIO-FINANCEIRO.md](DOMINIO-FINANCEIRO.md). Em resumo:

- Livro de lançamentos: o saldo de uma conta é a soma dos lançamentos efetivados até hoje. Não existe coluna de saldo para sair de sincronia; corrigir um lançamento corrige o saldo.
- Valores com sinal: positivo entra na conta, negativo sai. Centavos inteiros (`bigint`).
- Uma transferência são duas linhas com o mesmo `transferencia_id`, em contas diferentes, somando zero. Um gatilho adiado no Postgres recusa qualquer transação que deixe uma transferência desequilibrada.
- Cartão de crédito é uma conta cujo saldo negativo é a dívida. Compra no cartão é despesa nessa conta, marcada com a fatura (mês do vencimento). Pagar a fatura é transferir da conta corrente para o cartão; por isso o gasto não conta duas vezes.
- Séries recorrentes existem como lançamentos pendentes até 12 meses à frente. A rotina diária estende o horizonte e efetiva cobranças de cartão e débitos automáticos que chegaram.
- Metas separam dinheiro sem tirá-lo das contas: aporte não é despesa.
- Orçamento por categoria vale do mês de início em diante, até outra definição substituí-lo.

## Banco de dados

PostgreSQL 18. Em produção, Neon; no desenvolvimento e nos testes, PGlite (o próprio Postgres compilado para WebAssembly), com as mesmas migrações.

Isolamento entre usuários em três camadas:

1. filtro por `usuario_id` em toda consulta;
2. chaves estrangeiras compostas `(usuario_id, id)`, que impedem um lançamento de apontar para a conta de outra pessoa mesmo com o UUID dela;
3. Row-Level Security no papel `minetworth_app`, que só tem permissão de leitura e escrita nas tabelas financeiras e não enxerga as de autenticação.

Migrações rodam com o papel dono do esquema (`DATABASE_URL_MIGRACAO`). A aplicação conecta com outro papel, membro de `minetworth_app`. Configuração em [IMPLANTACAO.md](IMPLANTACAO.md).

O pool de conexões (`banco/cliente.ts`) usa uma conexão com o PGlite local (`npm run banco` e E2E) e cinco no Neon. O PGlite é uma sessão só do Postgres, e com várias conexões as mensagens de consultas fora de transação se intercalam ("portal does not exist"). Em desenvolvimento, só o pool fica no `globalThis`; o cliente Drizzle é recriado a cada carga do módulo e enxerga colunas novas do esquema sem reiniciar o servidor.

## Autenticação

Better Auth, com sessões no banco e cookies `HttpOnly`, `Secure` em produção e `SameSite=Lax`. Cadastro exige e-mail confirmado; o cadastro com e-mail já usado responde igual a um novo e avisa o dono do e-mail, sem revelar que a conta existe. Senhas com scrypt nos parâmetros da OWASP (`servidor/senha.ts`), checagem contra vazamentos públicos pela API de k-anonimato do Have I Been Pwned e 2FA por TOTP opcional.

O link de confirmação valida o e-mail e leva para a entrada, sem abrir sessão. Os e-mails saem em segundo plano, depois da resposta (`backgroundTasks` com `waitUntil`).

A rota `/api/auth` só aceita GET, usado pelos links dos e-mails. Todo formulário de acesso é uma Server Action que chama a API do Better Auth direto. Há dois limitadores de tentativas, ambos no Postgres, porque memória não é compartilhada entre funções serverless: o do Better Auth, que hoje só cobre esses GET, e o próprio (`servidor/limite-de-taxa.ts`), que cobre todo o resto: entrada, cadastro, recuperação de senha, 2FA, ações com senha nas configurações e o teto de gravações por usuário.

## Decisões e motivos

| Decisão | Motivo |
| --- | --- |
| Next.js App Router com Server Components e Server Actions | Leitura de dados no servidor, sem API própria para manter; formulários funcionam sem JavaScript; Server Actions checam a origem da requisição contra CSRF. |
| Drizzle ORM | SQL explícito e tipado, sem motor de consulta próprio; RLS e chaves compostas declaradas no esquema. |
| Better Auth | Biblioteca mantida, com sessões no banco, verificação de e-mail, limite de tentativas em banco e 2FA. Autenticação artesanal estava fora de questão. |
| PGlite nos testes | Testes de integração contra Postgres de verdade, com RLS e gatilhos, sem Docker. |
| CSS Modules com tokens em custom properties | Nenhuma dependência de estilo; tema claro e escuro trocando variáveis. |
| Gráficos em SVG desenhados no servidor | Zero JavaScript de gráfico no navegador; acessíveis com tabela equivalente. As bibliotecas avaliadas entregam um contêiner vazio no HTML do servidor (ver PESQUISA-TECNICA.md). |
| Animações em CSS nativo | Nenhuma das animações do produto precisou de Motion ou GSAP (ver PESQUISA-VISUAL.md). |
| Ícones lucide-react | Conjunto consistente, licença ISC, cada ícone é um componente SVG que não envia JavaScript quando usado em Server Component. |

## Convenções

- Identificadores, comentários, testes e commits em português, sem acento nos identificadores. Nomes de bibliotecas e contratos externos ficam no original (as tabelas do Better Auth, por exemplo).
- Todo arquivo de `servidor/` começa com `import 'server-only'`.
- Caso de uso: `async function verboObjeto(escopo: Escopo, ...)`. Filtra por `escopo.usuarioId` explicitamente, mesmo com RLS.
- Erro que o usuário deve ler: `throw new ErroDeNegocio('mensagem')`. Qualquer outro erro vira mensagem genérica na interface e vai para o log por `registrarFalha`: de erro de banco, só código, restrição e tabela (sem a consulta e os parâmetros); dos outros, nome e mensagem.
- Comentário só para o porquê que o código não mostra.
- Teste de integração: `criarBancoDeTeste()` e `comoUsuario(banco, id)(hoje, escopo => ...)`. Nunca abra uma transação dentro de outra no teste: o PGlite tem uma conexão só e a chamada interna fica esperando para sempre.

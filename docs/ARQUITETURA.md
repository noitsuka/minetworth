# Arquitetura

## Camadas

```
src/
  dominio/      regras financeiras puras: datas, centavos, faturas, séries, projeção, simulador
  servidor/     só roda no servidor ('server-only')
    banco/      esquema Drizzle, cliente pg, transação por usuário, banco de teste (PGlite)
    casos-de-uso/  operações da aplicação, uma por função, recebendo um Escopo
    autenticacao.ts, conta-por-usuario.ts, codigos-de-recuperacao.ts, nome-de-usuario.ts,
    sessao.ts, sessoes-abertas.ts, senha.ts, limite-de-taxa.ts, desafio.ts, validacao.ts, erros.ts,
    ambiente.ts, registro.ts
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

Better Auth, com sessões no banco e cookies `HttpOnly`, `Secure` em produção e `SameSite=Lax`. A conta é só nome de usuário e senha, sem e-mail. Senhas com scrypt nos parâmetros da OWASP (`servidor/senha.ts`), checagem contra vazamentos públicos pela API de k-anonimato do Have I Been Pwned e 2FA por TOTP opcional.

- A entrada usa `/sign-in/username`, do plugin `username` do Better Auth, que compara a senha com o mesmo custo quando o nome não existe e trata o caminho como entrada que exige o segundo fator.
- O Better Auth não cadastra sem e-mail nem recupera senha sem link. Para o cadastro e a recuperação, um plugin próprio (`servidor/conta-por-usuario.ts`) cria esses endpoints com `createAuthEndpoint`, `internalAdapter` e o hash do próprio Better Auth. Eles são marcados `SERVER_ONLY`, e o roteador HTTP não os registra.
- Os códigos de recuperação de senha (`servidor/codigos-de-recuperacao.ts`) são 10 por conta, de 80 bits cada, sorteados com `crypto.randomInt`. O banco guarda só o HMAC-SHA256 de cada um, com chave derivada do `BETTER_AUTH_SECRET` por HKDF. O gasto é um `UPDATE … WHERE usado_em IS NULL RETURNING`, atômico. Com 2FA ativo, a recuperação confere o código do app ou um código de reserva antes de gastar qualquer coisa; depois troca a senha, apaga todas as sessões e os aparelhos confiáveis numa transação, e não abre sessão.
- O e-mail ficou opcional no esquema. O núcleo do Better Auth declara `user.email` obrigatório, mas não grava campo ausente, e nenhum caminho que o app usa lê o e-mail. A coluna ficou sem `NOT NULL`, com o `UNIQUE`, e fica vazia: não existe e-mail fictício.
- O cadastro grava na conta a versão dos termos de uso, a da política de privacidade e a hora do aceite (migração 0007). As versões são as datas de vigência, constantes de `conta-por-usuario.ts` que as próprias páginas mostram no topo.

Os códigos aparecem uma vez, no estado da Server Action que os gerou: nada em URL, cookie, log ou HTML em cache.

A rota `/api/auth` não existe: todo formulário de acesso é uma Server Action que chama a API do Better Auth direto, e o limitador HTTP do Better Auth fica desligado. Os limites de tentativas ficam no Postgres (`servidor/limite-de-taxa.ts`), porque memória não é compartilhada entre funções serverless. São quatro peças: espera crescente por nome de usuário, falhas por IP (o acerto devolve a vaga), o navegador reconhecido (um cookie assinado com o hash da senha, que deixa o dono entrar no navegador de sempre quando o nome ou o IP estão sob ataque) e um orçamento diário de hashes de senha no app inteiro, calculado sobre a CPU do plano gratuito da Vercel. O último terço desse orçamento só fica ao alcance de quem passa pela verificação contra robôs: as telas de entrar, criar conta e recuperar a conta carregam o widget do Cloudflare Turnstile, e a Server Action confere o token no Siteverify (`servidor/desafio.ts`) antes de qualquer contagem e de qualquer hash. Em `limite-de-taxa.ts` ficam também os tetos que protegem o Neon: gravações contadas por linha, por usuário e no app (`limitarEscritas`, que cada Server Action chama com quantas linhas pode gravar), exportações e conferências de extrato por usuário por dia (`limitarLeitura`) e bytes lidos por dia no app em exportações, conferências e importações, medidos antes de ler (`limitarBytesLidos`). Os números e as fontes estão em [SEGURANCA.md](SEGURANCA.md), "Limites de tentativa".

## Decisões e motivos

| Decisão | Motivo |
| --- | --- |
| Next.js App Router com Server Components e Server Actions | Leitura de dados no servidor, sem API própria para manter; formulários funcionam sem JavaScript; Server Actions checam a origem da requisição contra CSRF. |
| Drizzle ORM | SQL explícito e tipado, sem motor de consulta próprio; RLS e chaves compostas declaradas no esquema. |
| Better Auth | Biblioteca mantida, com sessões no banco, hash de senha configurável, 2FA e API de plugins. O que ela não tem (cadastro sem e-mail, recuperação por código) entrou como plugin sobre as funções dela, não como autenticação artesanal. |
| PGlite nos testes | Testes de integração contra Postgres de verdade, com RLS e gatilhos, sem Docker. |
| CSS Modules com tokens em custom properties | Nenhuma dependência de estilo; tema claro e escuro trocando variáveis. |
| Gráficos em SVG desenhados no servidor | Zero JavaScript de gráfico no navegador; acessíveis com tabela equivalente. As bibliotecas avaliadas entregam um contêiner vazio no HTML do servidor. |
| Animações em CSS nativo | Nenhuma das animações do produto precisou de Motion ou GSAP. |
| Ícones lucide-react | Conjunto consistente, licença ISC, cada ícone é um componente SVG que não envia JavaScript quando usado em Server Component. |

## Convenções

- Identificadores, comentários, testes e commits em português, sem acento nos identificadores. Nomes de bibliotecas e contratos externos ficam no original (as tabelas do Better Auth, por exemplo).
- Os arquivos de `servidor/` que leem segredos, abrem conexão ou tratam a sessão começam com `import 'server-only'`, e um Client Component que importe um deles quebra o build. Ficam sem ele `erros.ts`, `validacao.ts`, `nome-de-usuario.ts` (funções puras de formato, que a interface pode usar) e, em `banco/`, `esquema.ts` (que o drizzle-kit lê fora do Next), `transacao.ts` e `banco-de-teste.ts`.
- Caso de uso: `async function verboObjeto(escopo: Escopo, ...)`. Filtra por `escopo.usuarioId` explicitamente, mesmo com RLS.
- Erro que o usuário deve ler: `throw new ErroDeNegocio('mensagem')`. Qualquer outro erro vira mensagem genérica na interface e vai para o log por `registrarFalha`: de erro de banco, só código, restrição e tabela (sem a consulta e os parâmetros); dos outros, nome e mensagem.
- Comentário só para o porquê que o código não mostra.
- Teste de integração: `criarBancoDeTeste()` e `comoUsuario(banco, id)(hoje, escopo => ...)`. Nunca abra uma transação dentro de outra no teste: o PGlite tem uma conexão só e a chamada interna fica esperando para sempre.

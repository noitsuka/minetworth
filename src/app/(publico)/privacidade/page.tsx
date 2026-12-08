import type { Metadata } from 'next';
import Link from 'next/link';
import { VERSAO_DA_POLITICA } from '@/servidor/conta-por-usuario';
import estilos from './leitura.module.css';
import { AvisoDePendencia, dataPorExtenso, lerResponsavel } from './responsavel';

export const metadata: Metadata = {
  title: 'Política de privacidade',
  description: 'Quais dados a MiNetworth trata, para quê, com quem, onde e por quanto tempo, e como exercer seus direitos pela LGPD.',
};

const LGPD = 'https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm';

export default function PoliticaDePrivacidade() {
  const { pronto, nome, contato } = lerResponsavel();
  // A mesma variável que desliga a checagem no Better Auth (src/servidor/autenticacao.ts).
  const checaSenhaVazada = process.env.VERIFICAR_SENHA_VAZADA !== 'nao';

  return (
    <article className={estilos.documento}>
      <h1>Política de privacidade</h1>
      <p className={estilos.vigencia}>
        Em vigor desde <time dateTime={VERSAO_DA_POLITICA}>{dataPorExtenso(VERSAO_DA_POLITICA)}</time>.
      </p>
      {!pronto && <AvisoDePendencia titulo="Esta política ainda não está pronta para publicação" />}

      <p>
        Esta política explica quais dados pessoais a MiNetworth trata, para quê, com quem, onde e por quanto tempo, e como
        você exerce os direitos que a <a href={LGPD}>Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018)</a> garante. O
        uso do serviço também segue os <Link href="/termos">termos de uso</Link>.
      </p>

      <section className={`${estilos.bloco} ${estilos.resumo}`} aria-label="Resumo">
        <p>
          <strong>Em resumo</strong>
        </p>
        <ul>
          <li>A conta pede só um nome de usuário e uma senha: nenhum e-mail, telefone ou documento.</li>
          <li>Seus dados servem para a MiNetworth funcionar e para proteger a sua conta.</li>
          <li>Não há publicidade, venda de dados, análise de uso (analytics) nem treinamento de inteligência artificial com eles.</li>
          <li>Você exporta tudo em JSON e CSV e exclui a conta pelo próprio app.</li>
          <li>
            Os dados da conta ficam no banco de dados do Neon, a Vercel hospeda o app e a Cloudflare faz a verificação contra
            robôs das telas de entrar, criar conta e recuperar a conta. A <a href="#secao-4">seção 4</a> diz o que cada um recebe.
          </li>
        </ul>
      </section>

      {/* Os itens repetem os títulos das seções abaixo. */}
      <nav className={estilos.sumario} aria-labelledby="titulo-do-sumario">
        <h2 id="titulo-do-sumario">Nesta página</h2>
        <ol>
          <li>
            <a href="#secao-1">Quem é o responsável</a>
          </li>
          <li>
            <a href="#secao-2">Quais dados tratamos</a>
          </li>
          <li>
            <a href="#secao-3">Para que usamos e com qual base legal</a>
          </li>
          <li>
            <a href="#secao-4">Com quem compartilhamos</a>
          </li>
          <li>
            <a href="#secao-5">Onde os dados ficam e transferência internacional</a>
          </li>
          <li>
            <a href="#secao-6">Cookies</a>
          </li>
          <li>
            <a href="#secao-7">Por quanto tempo guardamos</a>
          </li>
          <li>
            <a href="#secao-8">Segurança</a>
          </li>
          <li>
            <a href="#secao-9">Seus direitos e como exercê-los</a>
          </li>
          <li>
            <a href="#secao-10">Idade mínima</a>
          </li>
          <li>
            <a href="#secao-11">Mudanças nesta política</a>
          </li>
        </ol>
      </nav>

      <h2 id="secao-1">1. Quem é o responsável</h2>
      <p>
        O responsável pelo tratamento dos seus dados (o controlador, na linguagem da LGPD) é {nome}. Para qualquer assunto de
        privacidade, inclusive pedidos sobre os seus direitos, escreva para {contato}.
      </p>
      <p>
        O responsável é agente de tratamento de pequeno porte e, como permite a Resolução CD/ANPD nº 2/2022 (art. 11), não
        indica encarregado de dados. Esse e-mail é o canal de comunicação que a mesma resolução exige.
      </p>

      <h2 id="secao-2">2. Quais dados tratamos</h2>
      <ul>
        <li>
          <strong>Cadastro:</strong> o nome de usuário, o nome pelo qual você quer ser chamado (no começo, o próprio nome de
          usuário, que você pode trocar em Configurações) e a data de criação da conta. A senha não é guardada: fica só um
          resumo criptográfico dela (hash scrypt), que não permite recuperá-la.
        </li>
        <li>
          <strong>Registro do aceite:</strong> a versão dos termos de uso e a desta política que estavam em vigor quando você
          criou a conta, e a data e a hora do cadastro.
        </li>
        <li>
          <strong>Códigos de recuperação de senha:</strong> de cada código fica só um resumo criptográfico (HMAC-SHA256) e a data
          em que ele foi usado. O código em si não é guardado e não aparece de novo depois da tela em que foi mostrado.
        </li>
        <li>
          <strong>Verificação em duas etapas</strong>, se você ativar: o segredo do aplicativo autenticador e os códigos de
          reserva, guardados cifrados.
        </li>
        <li>
          <strong>Seus registros financeiros:</strong> contas, cartões (nome, limite e dias de fechamento e de vencimento, nunca
          o número do cartão), lançamentos (descrição, valor, data, categoria e observações), contas fixas, dívidas, orçamentos,
          metas, categorias e preferências, como moeda e fuso horário.
        </li>
        <li>
          <strong>Importação de extratos:</strong> o arquivo OFX ou CSV é lido para montar a prévia e não fica guardado. Ficam
          só os lançamentos que você confirmar e, no OFX, o identificador da transação dado pelo banco, que evita importar a
          mesma transação duas vezes.
        </li>
        <li>
          <strong>Segurança:</strong> para cada sessão aberta, o endereço IP, o navegador e o sistema do aparelho (user agent) e
          as datas de início e de expiração; contagens de tentativas de acesso, que barram quem tenta adivinhar senhas; no
          cookie do navegador reconhecido (<a href="#secao-6">seção 6</a>), um número aleatório que identifica o navegador em
          que você já entrou; e o código gerado pela verificação contra robôs (<a href="#secao-4">seção 4</a>), que o servidor
          confere uma vez com a Cloudflare.
        </li>
      </ul>
      <p>
        Não pedimos CPF, endereço, telefone, data de nascimento, senha de banco nem número de cartão. A MiNetworth não se
        conecta à sua conta bancária: tudo o que ela sabe vem do que você digita ou importa.
      </p>
      <p>
        Descrições de lançamentos podem revelar, indiretamente, informações sensíveis, como gastos com saúde, doações
        religiosas ou contribuição sindical (LGPD, art. 11, § 1º). Elas servem só para mostrar a você as suas próprias finanças:
        não são analisadas para formar perfil nem compartilhadas.
      </p>

      <h2 id="secao-3">3. Para que usamos e com qual base legal</h2>
      <ul>
        <li>
          <strong>Criar e manter a sua conta</strong>: cadastro, entrada, troca de senha e recuperação da senha com os códigos.
          Base legal: execução do contrato com você (LGPD, art. 7º, V).
        </li>
        <li>
          <strong>Registrar, calcular e mostrar as suas finanças</strong>, inclusive saldos, faturas, projeções, importação e
          exportação. Base legal: execução do contrato (art. 7º, V).
        </li>
        <li>
          <strong>Proteger a sua conta e o serviço</strong>: limitar tentativas, reconhecer o navegador em que você já entrou,{' '}
          {checaSenhaVazada && 'recusar senhas que já apareceram em vazamentos, '}recusar nomes de usuário que imitam a
          MiNetworth ou ofendem, mostrar as sessões abertas e verificar, nas telas de entrar, criar conta e recuperar a conta,
          que o pedido não vem de um robô. Base legal: legítimo interesse (art. 7º, IX), voltado à segurança da própria conta e
          do serviço. A verificação contra robôs também é etapa necessária dessas três telas, o que a apoia ainda na execução
          do contrato (art. 7º, V).
        </li>
        <li>
          <strong>Guardar o registro do aceite</strong>, para que você e o responsável saibam quais termos e qual política
          valiam no cadastro. Base legal: exercício regular de direitos (art. 7º, VI).
        </li>
        <li>
          <strong>Lembrar o tema</strong> claro ou escuro que você escolheu. Base legal: execução do contrato (art. 7º, V).
        </li>
      </ul>
      <p>
        Ao criar a conta, você declara que leu esta política. Isso não é consentimento: hoje nenhum tratamento descrito aqui
        depende dele. Os seus dados não são usados para publicidade, venda, perfil de consumo, análise de uso nem treinamento de
        inteligência artificial.
      </p>

      <h2 id="secao-4">4. Com quem compartilhamos</h2>
      <p>
        A MiNetworth usa empresas que tratam dados em nome do responsável (operadores, na LGPD). Cada uma recebe só o
        necessário para a sua parte:
      </p>
      <ul>
        <li>
          <strong>Neon</strong>, banco de dados PostgreSQL: guarda todos os dados da conta.
        </li>
        <li>
          <strong>Vercel</strong>, hospedagem da aplicação: processa cada acesso, o que inclui o endereço IP e o que você
          envia nas telas.
        </li>
        <li>
          <strong>Cloudflare</strong>, verificação contra robôs (Turnstile) nas telas de entrar, criar conta e recuperar a conta.
          Ao abrir uma delas, o navegador carrega a verificação direto da Cloudflare, que recebe o endereço IP, o navegador e o
          sistema do aparelho (user agent), sinais técnicos da conexão e do navegador e o endereço do site. Ela não recebe o que
          você digita no formulário. Quase sempre a verificação não aparece; quando desconfia do acesso, a Cloudflare mostra uma
          caixa para marcar. O servidor da MiNetworth manda à Cloudflare só o código que a verificação gerou, para confirmá-lo.
          Além de fazer a verificação para a MiNetworth, a Cloudflare usa esses sinais, como controladora, para melhorar a
          detecção de robôs, como explica o{' '}
          <a href="https://www.cloudflare.com/turnstile-privacy-policy/" hrefLang="en">
            adendo de privacidade do Turnstile (em inglês)
          </a>
          .
        </li>
      </ul>
      {checaSenhaVazada && (
        <p>
          Quando você cria, troca ou recupera a senha, o servidor da MiNetworth consulta o serviço Pwned Passwords, do Have I Been
          Pwned, para saber se ela já apareceu em vazamentos públicos. Só saem os 5 primeiros caracteres do resumo SHA-1 da
          senha, um trecho comum a muitas senhas diferentes; a comparação final acontece no nosso servidor. O serviço não
          recebe a senha, o seu nome de usuário nem o seu endereço IP.
        </p>
      )}
      <p>
        Não vendemos nem alugamos dados. Dados só são entregues a autoridades quando a lei ou uma ordem judicial obrigar.
      </p>

      <h2 id="secao-5">5. Onde os dados ficam e transferência internacional</h2>
      <p>
        O banco de dados (Neon) e a aplicação (Vercel) rodam na região escolhida pelo responsável na implantação. A
        configuração recomendada para a MiNetworth é São Paulo, no Brasil. A região em uso fica registrada na documentação de
        implantação do projeto e é informada a quem pedir pelo e-mail de privacidade.
      </p>
      <p>
        Os dados só saem do Brasil se a região escolhida para o Neon ou a Vercel ficar fora do país. Nesse caso, vão todos os
        dados da conta. Essa transferência serve para prestar o serviço que você contratou (LGPD, art. 33, IX, combinado com o art. 7º, V)
        e duram enquanto o dado precisar existir em cada provedor, conforme a <a href="#secao-7">seção 7</a>. Os direitos da <a href="#secao-9">seção 9</a> valem também
        para os dados transferidos.
      </p>
      <p>
        A verificação contra robôs é feita pela Cloudflare, Inc., empresa dos Estados Unidos, na rede mundial dela: os dados
        da <a href="#secao-4">seção 4</a> podem ser tratados fora do Brasil, inclusive nos Estados Unidos. Essa transferência
        acontece porque a verificação é etapa necessária de entrar, criar conta e recuperar a conta (LGPD, art. 33, IX,
        combinado com o art. 7º, V). Os dados de cadastro e os registros financeiros não vão para a Cloudflare.
      </p>

      <h2 id="secao-6">6. Cookies</h2>
      <p>
        A MiNetworth usa só cookies necessários para funcionar, e nenhum deles é de análise de uso ou de publicidade. Os da
        conta têm nomes que começam com <code>minetworth</code> ou <code>__Secure-minetworth</code>:
      </p>
      <ul>
        <li>
          <strong>Sessão e verificação em duas etapas</strong>: mantêm você conectado. Com “Manter conectado” marcado, a sessão dura até 14 dias
          e se renova com o uso; desmarcado, termina quando o navegador fecha. O cookie da verificação em duas etapas existe
          só durante a entrada, por até 10 minutos.
        </li>
        <li>
          <strong>Navegador reconhecido</strong> (<code>navegador</code> no fim do nome): depois que você entra, guarda um
          número aleatório e uma assinatura, sem o seu nome de usuário ou a sua senha. Com ele, você continua entrando
          nesse navegador mesmo quando alguém erra muitas senhas no seu nome de usuário ou na mesma rede que você. Dura até
          um ano e deixa de valer quando a senha da conta muda.
        </li>
        <li>
          <strong>Tema</strong> (<code>tema</code>): lembra se você escolheu o tema claro ou o escuro, por até um ano.
        </li>
      </ul>
      <p>
        A verificação contra robôs roda num quadro da Cloudflare, no domínio dela (<code>challenges.cloudflare.com</code>).
        O que esse quadro guarda no navegador é da Cloudflare, serve à verificação e segue o adendo citado na{' '}
        <a href="#secao-4">seção 4</a>; a MiNetworth não lê nada disso.
      </p>
      <p>
        Esses cookies não podem ser lidos por scripts da página e, em produção, só trafegam em conexão segura. Como não há
        cookies opcionais, não há banner de consentimento: cookies necessários podem se apoiar no legítimo interesse, como
        admite o guia de cookies da ANPD. Você pode apagá-los no navegador; sem o de sessão, será preciso entrar de novo.
      </p>

      <h2 id="secao-7">7. Por quanto tempo guardamos</h2>
      <ul>
        <li>
          <strong>Enquanto a conta existir</strong>, os dados ficam guardados para você usá-los.
        </li>
        <li>
          <strong>Exclusão da conta:</strong> em Configurações, na seção “Excluir a conta”, com a sua senha. A conta e tudo o
          que está ligado a ela (registros financeiros, sessões e verificação em duas etapas) são apagados do banco na hora.
        </li>
        <li>
          <strong>Cópias de segurança:</strong> o provedor do banco mantém cópias de segurança (backups) que não são editadas
          uma a uma. Os dados excluídos deixam de existir nelas quando essas cópias expiram, no prazo de retenção do plano
          contratado no Neon. Esse prazo depende do plano e é declarado pelo responsável; peça-o pelo e-mail de privacidade.
        </li>
        <li>
          <strong>Sessões:</strong> ao sair, a sessão é apagada; sem uso, expira em 14 dias. Em Configurações, na seção
          “Segurança”, você vê as sessões abertas, com aparelho e IP, e pode encerrá-las.
        </li>
        <li>
          <strong>Códigos de recuperação:</strong> o resumo de cada código, usado ou não, fica guardado até você gerar novos
          códigos ou excluir a conta.
        </li>
        <li>
          <strong>Registro do aceite:</strong> enquanto a conta existir; sai com ela.
        </li>
        <li>
          <strong>Contagens de tentativas:</strong> guardam só um código derivado (HMAC) do IP, do nome de usuário, da conta, do
          navegador ou do código da verificação contra robôs, nunca o dado em si. Cada contagem vale de um minuto a um dia, e
          as limpezas automáticas apagam as que ficaram um dia sem uso.
        </li>
        <li>
          <strong>Registros técnicos do provedor de hospedagem</strong> (Vercel): pelos prazos do plano contratado.
        </li>
        <li>
          <strong>Verificação contra robôs</strong> (Cloudflare): os sinais que a Cloudflare recebe ficam com ela pelo prazo
          da política de privacidade dela.
        </li>
        <li>
          <strong>Registros de acesso:</strong> o Marco Civil da Internet (Lei 12.965/2014, art. 15) obriga a guardá-los por seis
          meses o provedor que é pessoa jurídica e atua com fins econômicos. O responsável pela MiNetworth é pessoa física e não
          cobra nem ganha com o serviço, então não mantém esse arquivo; o que existe é o que esta seção lista. Uma ordem judicial
          pode exigir a guarda de registros de fatos específicos (art. 15, § 1º).
        </li>
        <li>
          <strong>Conta sem acesso:</strong> se você perder a senha e os códigos de recuperação, a conta e os dados continuam no
          banco. Sem e-mail ou telefone, ninguém consegue provar que ela é sua, e por isso nem o responsável pode devolver o
          acesso ou atender a pedidos sobre ela.
        </li>
      </ul>

      <h2 id="secao-8">8. Segurança</h2>
      <p>Medidas adotadas hoje:</p>
      <ul>
        <li>conexão cifrada (HTTPS) em todas as páginas;</li>
        <li>
          senhas guardadas com scrypt, nos parâmetros mínimos recomendados pela OWASP
          {checaSenhaVazada && ', e recusa de senhas que já apareceram em vazamentos'};
        </li>
        <li>
          recuperação de senha só com um código de uso único e, se a verificação em duas etapas estiver ativa, também com o
          código do app; a troca encerra todas as sessões abertas;
        </li>
        <li>verificação em duas etapas opcional, com aplicativo autenticador;</li>
        <li>limite de tentativas de entrada, de cadastro, de recuperação e de confirmação de senha;</li>
        <li>verificação contra robôs nas telas de entrar, criar conta e recuperar a conta;</li>
        <li>senha atual exigida para trocar a senha, gerar códigos de recuperação, ativar ou desativar a verificação em duas etapas e excluir a conta;</li>
        <li>
          dados de cada pessoa isolados no banco, com conferência na aplicação e regras de segurança do próprio banco
          (Row-Level Security).
        </li>
      </ul>
      <p>
        Nenhum sistema está livre de falhas. Se acontecer um incidente de segurança que possa trazer risco ou dano relevante a
        você, o responsável comunicará a ANPD e as pessoas afetadas, como exigem a LGPD (art. 48) e a Resolução CD/ANPD nº
        15/2024.
      </p>

      <h2 id="secao-9">9. Seus direitos e como exercê-los</h2>
      <p>
        A LGPD (art. 18) garante os direitos abaixo, sem custo. A maior parte você exerce direto no app; para o resto, escreva
        para {contato}.
      </p>
      <ul>
        <li>
          <strong>Confirmar que tratamos seus dados e acessá-los:</strong> tudo o que você cadastrou aparece no app, e a cópia
          completa sai em Configurações › Importar e exportar dados, em JSON.
        </li>
        <li>
          <strong>Corrigir dados:</strong> edite lançamentos, contas e os demais registros no próprio app; o nome muda em
          Configurações › Perfil. O nome de usuário não muda depois do cadastro.
        </li>
        <li>
          <strong>Pedir anonimização, bloqueio ou eliminação</strong> de dados desnecessários, excessivos ou tratados em
          desacordo com a LGPD: apague os registros no app ou faça o pedido por e-mail.
        </li>
        <li>
          <strong>Portabilidade:</strong> a cópia completa em JSON e os lançamentos em CSV, que outros programas conseguem ler,
          saem em Configurações › Importar e exportar dados.
        </li>
        <li>
          <strong>Eliminação:</strong> exclua a conta em Configurações, na seção “Excluir a conta”. Os dados saem do banco na
          hora; veja na <a href="#secao-7">seção 7</a> o que acontece com as cópias de segurança.
        </li>
        <li>
          <strong>Saber com quem compartilhamos:</strong> está na <a href="#secao-4">seção 4</a>.
        </li>
        <li>
          <strong>Consentimento:</strong> hoje nada depende do seu consentimento. Se algum tratamento passar a depender, você
          saberá antes e poderá recusar ou revogar.
        </li>
        <li>
          <strong>Oposição e decisões automatizadas:</strong> a MiNetworth não toma decisões automatizadas sobre você;
          projeções e alertas são cálculos sobre os seus próprios registros, mostrados só a você. Para se opor a um
          tratamento, escreva para o e-mail de privacidade.
        </li>
        <li>
          <strong>Reclamar à ANPD:</strong> você também pode peticionar contra o responsável à ANPD, em{' '}
          <a href="https://www.gov.br/anpd">gov.br/anpd</a>.
        </li>
      </ul>
      <p>
        Pedidos por e-mail são respondidos em até 15 dias. Como a conta não tem e-mail cadastrado, o responsável pode pedir que
        você prove que controla a conta, por exemplo trocando o nome em Configurações › Perfil para uma palavra combinada.
      </p>

      <h2 id="secao-10">10. Idade mínima</h2>
      <p>
        A MiNetworth é só para maiores de 18 anos. Se o responsável souber que uma conta pertence a menor de idade, ela será
        excluída.
      </p>

      <h2 id="secao-11">11. Mudanças nesta política</h2>
      <p>
        Mudanças relevantes serão avisadas no app antes de entrarem em vigor. A data no topo mostra a versão
        atual.
      </p>
    </article>
  );
}

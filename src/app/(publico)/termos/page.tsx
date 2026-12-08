import type { Metadata } from 'next';
import Link from 'next/link';
import { VERSAO_DOS_TERMOS } from '@/servidor/conta-por-usuario';
import estilos from '../privacidade/leitura.module.css';
import { AvisoDePendencia, dataPorExtenso, lerResponsavel } from '../privacidade/responsavel';

export const metadata: Metadata = {
  title: 'Termos de uso',
  description: 'Regras de uso da MiNetworth: o que o serviço faz e o que não faz, o que se espera de você e o que você pode esperar.',
};

export default function TermosDeUso() {
  const { pronto, nome, contato } = lerResponsavel();

  return (
    <article className={estilos.documento}>
      <h1>Termos de uso</h1>
      <p className={estilos.vigencia}>
        Em vigor desde <time dateTime={VERSAO_DOS_TERMOS}>{dataPorExtenso(VERSAO_DOS_TERMOS)}</time>.
      </p>
      {!pronto && <AvisoDePendencia titulo="Estes termos ainda não estão prontos para publicação" />}

      <p>
        Estes termos definem as regras de uso da MiNetworth. Ao criar uma conta, você declara que os leu e concorda com eles, e
        a conta guarda a data do cadastro e a versão destes termos que valia nesse dia. O tratamento dos seus dados está
        descrito na <Link href="/privacidade">política de privacidade</Link>.
      </p>

      {/* Os itens repetem os títulos das seções abaixo. */}
      <nav className={estilos.sumario} aria-labelledby="titulo-do-sumario">
        <h2 id="titulo-do-sumario">Nesta página</h2>
        <ol>
          <li>
            <a href="#secao-1">Quem oferece o serviço</a>
          </li>
          <li>
            <a href="#secao-2">O que a MiNetworth faz e o que não faz</a>
          </li>
          <li>
            <a href="#secao-3">Quem pode usar</a>
          </li>
          <li>
            <a href="#secao-4">Sua conta e sua senha</a>
          </li>
          <li>
            <a href="#secao-5">Uso permitido</a>
          </li>
          <li>
            <a href="#secao-6">Seus dados</a>
          </li>
          <li>
            <a href="#secao-7">Preço</a>
          </li>
          <li>
            <a href="#secao-8">Disponibilidade</a>
          </li>
          <li>
            <a href="#secao-9">Suspensão e encerramento</a>
          </li>
          <li>
            <a href="#secao-10">Responsabilidade</a>
          </li>
          <li>
            <a href="#secao-11">Mudanças nestes termos</a>
          </li>
          <li>
            <a href="#secao-12">Lei aplicável</a>
          </li>
        </ol>
      </nav>

      <h2 id="secao-1">1. Quem oferece o serviço</h2>
      <p>
        A MiNetworth é oferecida por {nome}, chamado aqui de responsável. Dúvidas, pedidos e avisos: {contato}.
      </p>

      <h2 id="secao-2">2. O que a MiNetworth faz e o que não faz</h2>
      <p>
        A MiNetworth é um aplicativo web para organizar finanças pessoais. Você registra contas, cartões e faturas,
        lançamentos, contas fixas, dívidas, orçamentos e metas, e acompanha o saldo de hoje e a projeção do saldo dia a dia.
      </p>
      <ul>
        <li>
          Não é banco nem instituição financeira: não movimenta dinheiro, não faz pagamentos e não se conecta à sua conta
          bancária.
        </li>
        <li>Não oferece recomendação de investimento, de crédito ou consultoria financeira.</li>
        <li>
          Saldos, faturas, projeções e simulações são calculados a partir do que você registra. Se um lançamento estiver
          errado ou faltando, o resultado também estará; confira sempre com os extratos e as faturas do seu banco.
        </li>
        <li>Simulações não alteram os seus dados reais.</li>
      </ul>

      <h2 id="secao-3">3. Quem pode usar</h2>
      <p>
        Qualquer pessoa com 18 anos ou mais pode criar uma conta, que é pessoal e intransferível. A conta pede só um nome de
        usuário e uma senha. Nomes que imitam a MiNetworth, a equipe ou funções do sistema, ou que ofendem, não são aceitos.
      </p>

      <h2 id="secao-4">4. Sua conta e sua senha</h2>
      <p>
        Guarde a sua senha e não a compartilhe. Ao criar a conta, você recebe 10 códigos de recuperação: cada um troca a senha
        uma vez, se você esquecê-la. A MiNetworth não guarda e-mail nem telefone, então não há outro jeito de provar que a conta
        é sua. <strong>Quem perde a senha e os códigos perde a conta</strong>, e nem o responsável consegue devolver o acesso.
      </p>
      <p>
        Recomendamos ativar a verificação em duas etapas em Configurações. Se suspeitar de acesso indevido, troque a senha,
        encerre as outras sessões e gere novos códigos de recuperação em Configurações, e avise o responsável pelo e-mail{' '}
        {contato}.
      </p>

      <h2 id="secao-5">5. Uso permitido</h2>
      <p>Não é permitido:</p>
      <ul>
        <li>tentar acessar dados de outras pessoas ou partes do sistema que não sejam suas;</li>
        <li>explorar falhas, sobrecarregar o serviço ou automatizar cadastros e acessos;</li>
        <li>enviar arquivos maliciosos ou usar a MiNetworth para atividades ilegais.</li>
      </ul>
      <p>
        Se encontrar uma falha de segurança, avise pelo e-mail {contato} antes de divulgá-la, com os passos para reproduzi-la.
        Testes que exponham dados de outras pessoas não são permitidos.
      </p>

      <h2 id="secao-6">6. Seus dados</h2>
      <p>
        Os dados que você registra são seus. Você pode exportá-los a qualquer momento, em uma cópia completa em JSON e nos
        lançamentos em CSV, e excluir a conta pelo próprio app. O responsável usa esses dados só para prestar o serviço, como
        descreve a política de privacidade.
      </p>

      <h2 id="secao-7">7. Preço</h2>
      <p>
        Não há cobrança pelo uso da MiNetworth. Se isso mudar, você será avisado antes e poderá exportar os seus dados e
        excluir a conta, se não quiser continuar.
      </p>

      <h2 id="secao-8">8. Disponibilidade</h2>
      <p>
        O serviço pode ficar fora do ar por manutenção, falhas de provedores ou outros motivos. O responsável trabalha para
        mantê-lo estável e os dados protegidos, mas <strong>não garante funcionamento sem interrupções</strong>. Para
        continuar gratuito, o app tem um limite diário de verificações de senha e de contas novas. Parte dele fica reservada a
        quem passa pela verificação contra robôs das telas de entrar, criar conta e recuperar a conta; se o limite acabar,
        entrar, criar conta ou trocar a senha só volta a funcionar no dia seguinte. Se quiser uma cópia própria dos seus dados,
        exporte-os de tempos em tempos.
      </p>

      <h2 id="secao-9">9. Suspensão e encerramento</h2>
      <p>
        Você pode excluir a sua conta quando quiser. O responsável pode suspender ou encerrar contas que violem estes termos
        ou ponham em risco a segurança de outras pessoas, informando o motivo sempre que possível. Se a MiNetworth for
        descontinuada, você será avisado no app com antecedência para exportar os seus dados.
      </p>

      <h2 id="secao-10">10. Responsabilidade</h2>
      <p>
        As decisões financeiras que você toma com base na MiNetworth são suas. O responsável responde pelos danos que causar,
        nos termos da lei. Nada nestes termos limita direitos garantidos por lei, inclusive pelo Código de Defesa do
        Consumidor (Lei 8.078/1990), quando aplicável.
      </p>

      <h2 id="secao-11">11. Mudanças nestes termos</h2>
      <p>
        Mudanças relevantes serão avisadas no app antes de entrarem em vigor. Se não concordar, você pode
        exportar os seus dados e excluir a conta. A data no topo mostra a versão atual.
      </p>

      <h2 id="secao-12">12. Lei aplicável</h2>
      <p>Valem as leis do Brasil. Você pode recorrer ao foro do seu domicílio.</p>
    </article>
  );
}

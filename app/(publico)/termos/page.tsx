import type { Metadata } from 'next';
import Link from 'next/link';
import { TOLERANCIA_DIAS } from '@/lib/cobranca';
import { ATUALIZADO, CONTATO } from '../contato';

export const metadata: Metadata = { title: 'Termos de uso · postAI' };

export default function Termos() {
  return (
    <>
      <h1>Termos de uso</h1>
      <p className="mu">Atualizados em {ATUALIZADO}.</p>
      <p>
        O postAI cria posts e vídeos com inteligência artificial, pede a sua aprovação e publica no seu Instagram. Estes termos valem entre o
        responsável pelo postAI e quem contrata ou testa o serviço (&quot;você&quot;). Ao marcar o aceite no primeiro acesso, você concorda com eles. O
        sistema guarda a versão, a data e o e-mail de quem aceitou.
      </p>

      <h2>Sua conta</h2>
      <ul>
        <li>Você entra com o e-mail convidado, ou com o que usou para criar a conta, e uma senha só sua. Não divida a senha: o que for feito com ela conta como feito por você.</li>
        <li>Você declara que pode agir em nome da empresa ou da marca cadastrada.</li>
        <li>A agência que cadastra marcas de terceiros declara ter autorização de cada um deles.</li>
      </ul>

      <h2>Sua conta do Instagram</h2>
      <ul>
        <li>O postAI usa um token de acesso que você autoriza na Meta. Nunca pedimos a sua senha do Instagram nem a do Facebook.</li>
        <li>Você pode desconectar quando quiser, no painel ou na própria Meta.</li>
        <li>As respostas automáticas no Direct só saem se você criar a regra, com o texto que você escreveu, para quem comentou a palavra escolhida.</li>
        <li>O uso do Instagram segue as regras da Meta. Ela pode limitar, recusar ou remover posts, e mudar o que permite. Isso não depende do postAI.</li>
      </ul>

      <h2>Conteúdo</h2>
      <ul>
        <li>
          <strong>Nada é publicado sem a sua aprovação</strong>, no painel, no WhatsApp ou pelo link que você enviar a quem aprova.
        </li>
        <li>A inteligência artificial pode errar. Confira preços, datas, promessas e informações antes de aprovar. Depois de aprovado, o conteúdo é seu e a responsabilidade por ele também.</li>
        <li>Envie só textos, fotos, vídeos e marcas que você pode usar. Não use o postAI para enganar, ofender, imitar outra pessoa ou divulgar o que a lei ou a Meta proíbem.</li>
        <li>O que você cria continua seu. Você autoriza o postAI a guardar e processar esse material só para prestar o serviço.</li>
      </ul>

      <h2>Plano, limites e pagamento</h2>
      <ul>
        <li>Cada plano tem um limite mensal de posts, Reels e refações, mostrado no painel. O que não for usado não passa para o mês seguinte.</li>
        <li>Um post conta quando começa a ser criado. Se a criação falhar por erro nosso, ele volta para o seu limite.</li>
        <li>A mensalidade é paga adiantada. Com mais de {TOLERANCIA_DIAS} dias de atraso, o acesso é pausado: nada é criado nem publicado, e os dados ficam guardados.</li>
        <li>A assinatura pelo Mercado Pago é renovada todo mês até você cancelar, no painel ou no próprio Mercado Pago. O período de teste não vira cobrança sozinho.</li>
        <li>Mudança de preço é avisada por e-mail com pelo menos 30 dias de antecedência.</li>
        <li>Você pode cancelar quando quiser; o acesso vai até o fim do período pago. Na contratação pela internet, o consumidor tem 7 dias para desistir e receber o valor de volta.</li>
        <li>A verba de anúncios é paga por você, direto à Meta, que também cobra os impostos. O postAI não recebe nem guarda esse dinheiro. Nenhum anúncio começa a gastar sem você ligar no painel.</li>
      </ul>

      <h2>Disponibilidade</h2>
      <p>
        O serviço depende de empresas como Meta, Google, Cloudflare e Vercel. Trabalhamos para que ele fique no ar, mas pode haver paradas, e não
        prometemos alcance, seguidores ou vendas.
      </p>

      <h2>Encerramento</h2>
      <ul>
        <li>Podemos pausar ou encerrar a conta que desrespeitar estes termos, avisando por e-mail sempre que possível.</li>
        <li>
          Ao encerrar, você pode pedir a exclusão dos seus dados, como explica a <Link href="/privacidade">política de privacidade</Link>.
        </li>
      </ul>

      <h2>YouTube</h2>
      <p>
        Nas contas com YouTube, o postAI usa os Serviços de API do YouTube. Quem conecta um canal concorda com os{' '}
        <a href="https://www.youtube.com/t/terms">Termos de Serviço do YouTube</a> e com a{' '}
        <a href="https://policies.google.com/privacy">Política de Privacidade do Google</a>. Conteúdo feito com inteligência artificial é marcado como tal.
      </p>

      <h2>Mudanças nestes termos</h2>
      <p>Quando os termos mudarem, o painel mostra a versão nova e pede o seu aceite antes de continuar. Vale a lei brasileira.</p>

      <h2>Contato</h2>
      <p>
        <a href={`mailto:${CONTATO}`}>{CONTATO}</a>
      </p>
    </>
  );
}

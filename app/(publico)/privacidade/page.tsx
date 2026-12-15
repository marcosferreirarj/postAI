import type { Metadata } from 'next';
import { ATUALIZADO, CONTATO } from '../contato';

export const metadata: Metadata = { title: 'Política de privacidade · postAI' };

export default function Privacidade() {
  return (
    <>
      <h1>Política de privacidade</h1>
      <p className="mu">Atualizada em {ATUALIZADO}.</p>
      <p>
        O postAI cria, aprova e publica conteúdo no Instagram de quem contrata o serviço (e, em algumas contas, no YouTube e no TikTok). Esta página
        explica quais dados são guardados, para quê, por quanto tempo e como pedir a exclusão.
      </p>

      <h2>Quem cuida dos dados</h2>
      <p>
        O responsável pelo postAI é o controlador dos dados da sua conta. Para os dados das pessoas que interagem com o seu perfil (comentários e
        mensagens), o controlador é você, e o postAI os trata só para prestar o serviço. Contato para assuntos de privacidade:{' '}
        <a href={`mailto:${CONTATO}`}>{CONTATO}</a>.
      </p>

      <h2>O que guardamos e para quê</h2>
      <ul>
        <li>
          <strong>Sua conta:</strong> nome, e-mail, WhatsApp, plano, pagamentos e o registro do aceite dos termos. Servem para dar acesso, cobrar e
          falar com você. A senha fica no Google Firebase, e nós não a vemos.
        </li>
        <li>
          <strong>Sua marca:</strong> logo, cores, tom, informações do negócio, textos, imagens e vídeos criados ou enviados por você.
        </li>
        <li>
          <strong>Instagram e TikTok:</strong> o token de acesso (criptografado), o nome do perfil, os números dos posts e as métricas deles.
        </li>
        <li>
          <strong>Comentários no seu Instagram:</strong> texto, nome de usuário e data, para você responder pelo painel.
        </li>
        <li>
          <strong>Mensagens diretas:</strong> são lidas na Meta na hora em que você abre a conversa e não ficam guardadas. Quando uma resposta
          automática por comentário está ligada, guardamos só que ela já foi enviada, para não repetir.
        </li>
        <li>
          <strong>Anúncios:</strong> quando você conecta uma conta de anúncios, guardamos o token (criptografado) e os anúncios criados pelo painel
          (público, verba e datas). Os resultados são lidos na Meta na hora em que você abre a tela. Não recebemos os dados das pessoas que viram o anúncio.
        </li>
        <li>
          <strong>Aprovação por link:</strong> o nome que a pessoa escreveu, a decisão, o pedido de ajuste e a hora.
        </li>
        <li>
          <strong>Cliques no link do WhatsApp:</strong> só a quantidade por dia e por post. O endereço IP fica alguns minutos na memória, para não
          contar o mesmo clique duas vezes, e não é gravado.
        </li>
        <li>
          <strong>Cadastro e login:</strong> a verificação contra robôs é feita pela Cloudflare (Turnstile).
        </li>
      </ul>
      <p>As bases legais são a execução do contrato, o cumprimento de obrigação legal (registros de pagamento) e o interesse legítimo em manter o serviço seguro. Não vendemos dados nem os usamos para anúncios nossos.</p>

      <h2>Quem mais recebe dados</h2>
      <ul>
        <li>Google Firebase (banco de dados e login), Cloudflare (arquivos e segurança) e Vercel (painel).</li>
        <li>Google Gemini, que gera textos, imagens, vídeos e sugestões de resposta a partir das informações da marca e dos comentários.</li>
        <li>Meta (publicação, métricas, comentários, mensagens e anúncios), TikTok e YouTube, quando conectados.</li>
        <li>WhatsApp (avisos e aprovação), Resend (e-mails) e Mercado Pago (pagamentos; o postAI não recebe o número do seu cartão).</li>
      </ul>
      <p>
        Parte dessas empresas guarda dados fora do Brasil, com as garantias dos contratos delas. Dados obtidos pela API do YouTube não são enviados a
        serviços de inteligência artificial.
      </p>

      <h2>Uso dos Serviços de API do YouTube</h2>
      <p>
        Nas contas com YouTube, o postAI usa os <strong>Serviços de API do YouTube</strong> para enviar, agendar e apagar Shorts no canal conectado.
        Guarda o token de acesso (criptografado), o ID e o nome do canal, os IDs dos vídeos enviados e as contagens de visualizações, curtidas e
        comentários desses vídeos, atualizadas periodicamente. Ao conectar um canal, você concorda com os{' '}
        <a href="https://www.youtube.com/t/terms">Termos de Serviço do YouTube</a>, e os dados tratados pelo YouTube seguem a{' '}
        <a href="https://policies.google.com/privacy">Política de Privacidade do Google</a>. Você pode revogar o acesso a qualquer momento na página de{' '}
        <a href="https://security.google.com/settings/security/permissions">permissões da sua Conta Google</a>; o token guardado deixa de funcionar na
        hora.
      </p>

      <h2>Cookies</h2>
      <p>
        O painel usa só cookies próprios e necessários: o de sessão, que mantém o login, o da marca aberta e o do tema (claro ou escuro). A
        verificação da Cloudflare no login pode usar o dela. Não há cookies de anúncio nem de rastreamento.
      </p>

      <h2>Por quanto tempo</h2>
      <p>
        Os dados ficam guardados enquanto a conta existir, mesmo com o acesso pausado. Depois do pedido de exclusão, são apagados em até 7 dias, e as
        cópias de segurança vencem em 14 dias. Fica só o registro de que a exclusão foi feita e o que a lei obriga a guardar sobre pagamentos. O que já
        foi publicado no Instagram continua lá até você apagar.
      </p>

      <h2>Seus direitos</h2>
      <p>
        Você pode pedir a confirmação, uma cópia, a correção ou a exclusão dos seus dados, e saber com quem foram compartilhados. Escreva para{' '}
        <a href={`mailto:${CONTATO}`}>{CONTATO}</a>. Se não ficar satisfeito com a resposta, pode reclamar à Autoridade Nacional de Proteção de Dados
        (ANPD). Para desconectar o Instagram, use o painel ou a página <em>Apps e sites</em> da sua conta no Instagram.
      </p>
    </>
  );
}

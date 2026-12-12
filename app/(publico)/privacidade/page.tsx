import type { Metadata } from 'next';
import { ATUALIZADO, CONTATO } from '../contato';

export const metadata: Metadata = { title: 'Política de privacidade · postAI' };

export default function Privacidade() {
  return (
    <>
      <h1>Política de privacidade</h1>
      <p className="mu">Atualizada em {ATUALIZADO}.</p>
      <p>
        O postAI é uma ferramenta de uso próprio e restrito que cria, aprova e publica conteúdo nos perfis do próprio responsável no Instagram, no
        YouTube e no TikTok. Não é aberto ao público: só contas autorizadas entram no painel.
      </p>

      <h2>Uso dos Serviços de API do YouTube</h2>
      <p>
        O postAI usa os <strong>Serviços de API do YouTube</strong> para enviar, agendar e apagar Shorts no canal conectado. Ao conectar um canal, você
        concorda com os <a href="https://www.youtube.com/t/terms">Termos de Serviço do YouTube</a>, e os dados tratados pelo YouTube seguem a{' '}
        <a href="https://policies.google.com/privacy">Política de Privacidade do Google</a>.
      </p>

      <h2>Dados acessados, guardados e usados</h2>
      <ul>
        <li>Conta de acesso ao painel: o e-mail da conta Google usada para entrar, só para conferir se o acesso é autorizado.</li>
        <li>
          YouTube: o token de acesso (guardado criptografado), o ID e o nome do canal, os IDs dos vídeos enviados pelo postAI e as contagens de
          visualizações, curtidas e comentários desses vídeos, atualizadas periodicamente para o painel de métricas.
        </li>
        <li>Instagram e TikTok: o token de acesso (guardado criptografado), os IDs das publicações e as métricas delas.</li>
        <li>Os vídeos, imagens e textos criados no próprio painel para serem publicados.</li>
      </ul>
      <p>
        Esses dados servem só para publicar e acompanhar o conteúdo do próprio responsável. Não são vendidos, não são usados para anúncios e não são
        compartilhados com terceiros. Ficam guardados nos provedores que hospedam o sistema: Google Firebase (banco de dados e login), Cloudflare (arquivos)
        e Vercel (painel). Dados obtidos pela API do YouTube não são enviados a serviços de inteligência artificial.
      </p>

      <h2>Cookies</h2>
      <p>
        O painel usa só dois cookies próprios: um de sessão, para manter o login, e um que guarda o tema (claro ou escuro). Não há cookies de anúncio nem
        de rastreamento.
      </p>

      <h2>Como revogar o acesso e apagar os dados</h2>
      <ul>
        <li>
          Revogue o acesso do postAI ao YouTube a qualquer momento na página de{' '}
          <a href="https://security.google.com/settings/security/permissions">permissões da sua Conta Google</a>. O token guardado deixa de funcionar na
          hora.
        </li>
        <li>
          Para apagar os dados guardados, escreva para <a href={`mailto:${CONTATO}`}>{CONTATO}</a>. Eles são apagados em até 7 dias após o pedido.
        </li>
      </ul>

      <h2>Contato</h2>
      <p>
        Dúvidas sobre esta política: <a href={`mailto:${CONTATO}`}>{CONTATO}</a>.
      </p>
    </>
  );
}

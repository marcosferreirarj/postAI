import type { Metadata } from 'next';
import Link from 'next/link';
import { ATUALIZADO, CONTATO } from '../contato';

export const metadata: Metadata = { title: 'Termos de uso · postAI' };

export default function Termos() {
  return (
    <>
      <h1>Termos de uso</h1>
      <p className="mu">Atualizados em {ATUALIZADO}.</p>
      <p>
        O postAI é uma ferramenta de uso próprio que publica conteúdo nos perfis do próprio responsável no Instagram, no YouTube e no TikTok. O acesso é
        restrito a contas autorizadas.
      </p>

      <h2>YouTube</h2>
      <p>
        O postAI usa os Serviços de API do YouTube. Quem conecta um canal concorda com os{' '}
        <a href="https://www.youtube.com/t/terms">Termos de Serviço do YouTube</a> e com a{' '}
        <a href="https://policies.google.com/privacy">Política de Privacidade do Google</a>.
      </p>

      <h2>Uso permitido</h2>
      <ul>
        <li>Publicar só conteúdo próprio ou com direito de uso, seguindo as regras de cada plataforma.</li>
        <li>Conteúdo feito com inteligência artificial é marcado como tal ao ser enviado ao YouTube.</li>
        <li>O acesso pode ser retirado a qualquer momento, e cada conta conectada pode ser desconectada pelo próprio dono.</li>
      </ul>

      <h2>Privacidade</h2>
      <p>
        Os dados tratados estão descritos na <Link href="/privacidade">política de privacidade</Link>.
      </p>

      <h2>Contato</h2>
      <p>
        <a href={`mailto:${CONTATO}`}>{CONTATO}</a>
      </p>
    </>
  );
}

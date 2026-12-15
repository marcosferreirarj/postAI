/** Tutorial em tela: ligar o TikTok (rascunho), com a situação de cada etapa lida do servidor. */

import Link from 'next/link';
import { exigirContexto } from '@/lib/contexto';
import { lerPerfil } from '@/lib/dados';
import { ESCOPOS_TIKTOK } from '@/lib/tiktok';
import { credenciaisTiktok, urlRetornoTiktok } from '@/lib/tiktokPainel';
import { conectarTiktok } from '../../acoes';
import { Cabecalho } from '../../ui';
import { Cartao, Codigo, Externo, Passos, Situacao } from '../partes';

const PRODUCAO = 'https://usepostai.vercel.app/configuracoes/tiktok';
const PORTAL = 'https://developers.tiktok.com/apps';

export default async function TutorialTiktok() {
  await exigirContexto('tiktok');
  const [perfil, retorno] = await Promise.all([lerPerfil(), urlRetornoTiktok()]);
  const chaves = (await credenciaisTiktok()) !== null;
  const conectado = !!perfil.tkRefreshCifrado;
  // O TikTok só aceita redirect em https: localhost em http não entra na lista.
  const enderecos = [...new Set([PRODUCAO, retorno])].filter((e) => e.startsWith('https://'));
  return (
    <main>
      <Cabecalho titulo="TikTok: passo a passo" sub="Configurações › TikTok" />
      <Cartao titulo="Situação">
        <p className="mb-4 text-sm text-(--mu)">
          Para o postAI mandar os vídeos aprovados como <strong>rascunho</strong> para a sua conta do TikTok. Você recebe a notificação no app, cola a
          legenda (que chega no WhatsApp) e publica. Não custa nada.
        </p>
        <ul className="space-y-1 text-sm">
          <Situacao feito={chaves} texto="3. Chaves do app guardadas" />
          <Situacao feito={conectado} texto={conectado ? `5. Conta conectada (${perfil.tkUsuario || 'TikTok'})` : '5. Conta conectada'} />
        </ul>
      </Cartao>

      <section role="note" className="rounded-lg border border-(--wa) bg-(--was) p-5 text-sm text-(--wa)">
        <h2 className="mb-2 font-semibold">A aprovação do app (ainda a conferir)</h2>
        <p>
          O TikTok pede que o app seja <strong>aprovado para o escopo video.upload</strong> antes de funcionar com contas de verdade. Ainda não conferimos o
          que a revisão exige (talvez site, termos de uso e política de privacidade públicos) nem se o modo <strong>Sandbox</strong> basta para usar com a
          sua própria conta. Verifique isso no portal no passo 4.
        </p>
      </section>

      <Cartao titulo="1. Criar o app">
        <Passos>
          <li>
            Entre no <Externo href={PORTAL}>TikTok for Developers › Manage apps</Externo> com a sua conta e crie um app (nome sugerido:{' '}
            <Codigo>postAI</Codigo>).
          </li>
          <li>
            Em <strong>Products</strong>, adicione <strong>Login Kit</strong> e <strong>Content Posting API</strong>. Não precisa ligar o &quot;Direct Post&quot;.
          </li>
          <li>
            Em <strong>Scopes</strong>, confira que estão marcados: <Codigo>{ESCOPOS_TIKTOK}</Codigo>.
          </li>
        </Passos>
      </Cartao>

      <Cartao titulo="2. Endereço de retorno">
        <Passos>
          <li>
            Em <strong>Login Kit › Redirect URI</strong> (Web), adicione exatamente (clique para selecionar):
            <ul className="mt-2 space-y-1">
              {enderecos.map((e) => (
                <li key={e}>
                  <Codigo>{e}</Codigo>
                </li>
              ))}
            </ul>
          </li>
          <li>O TikTok só aceita https: o botão &quot;Conectar&quot; funciona no painel publicado, não no localhost.</li>
        </Passos>
      </Cartao>

      <Cartao titulo="3. Guardar as chaves no painel">
        <p className="mb-3 text-sm text-(--mu)">
          {chaves ? <strong className="text-(--ok)">Já instaladas.</strong> : <strong className="text-(--wa)">Ainda não instaladas.</strong>} Copie o <strong>Client key</strong> e o{' '}
          <strong>Client secret</strong> do app. Nunca os coloque no repositório.
        </p>
        <Passos>
          <li>
            Abra <Link href="/configuracoes?aba=chaves" className="underline">Configurações › Chaves</Link>, cole os dois no cartão do TikTok e clique em{' '}
            <strong>Testar e guardar</strong>. Valem na hora, sem deploy.
          </li>
          <li>
            Reserva (opcional): as variáveis <Codigo>TIKTOK_CLIENT_KEY</Codigo> e <Codigo>TIKTOK_CLIENT_SECRET</Codigo> no servidor só valem enquanto nada foi guardado no painel.
          </li>
        </Passos>
      </Cartao>

      <Cartao titulo="4. Revisão do app">
        <Passos>
          <li>
            No app, veja se há modo <strong>Sandbox</strong> com <strong>Target users</strong>: se houver, adicione a sua conta para testar antes da revisão.
          </li>
          <li>
            Para a revisão, descreva o uso real, por exemplo: &quot;ferramenta interna que envia vídeos como rascunho para a minha própria conta; 1 usuário; a
            publicação é feita por mim no app&quot;.
          </li>
        </Passos>
      </Cartao>

      <Cartao titulo="5. Conectar a conta">
        <Passos>
          <li>Clique no botão abaixo, entre na conta do TikTok que vai publicar e autorize.</li>
          <li>Você volta para Configurações com a mensagem &quot;Conta do TikTok conectada&quot;.</li>
        </Passos>
        <form action={conectarTiktok} className="mt-4">
          <button className="btn" disabled={!chaves}>
            {conectado ? 'Reconectar TikTok' : 'Conectar TikTok'}
          </button>
          {!chaves && <p className="mt-2 text-xs text-(--mu)">Disponível depois do passo 3.</p>}
        </form>
      </Cartao>

      <Cartao titulo="6. Usar">
        <ul className="list-disc space-y-2 pl-5 text-sm text-(--tx)">
          <li>
            Em &quot;Publicar em&quot; (Gerar agora, temas e agendador de post pronto), marque <strong>TikTok</strong>, sozinho ou com os outros destinos. Só
            vídeo, até 10 minutos.
          </li>
          <li>
            Na hora de publicar, o vídeo chega como rascunho no app do TikTok. A legenda chega no WhatsApp: cole, ligue &quot;Conteúdo gerado por IA&quot; quando
            o aviso pedir, escolha a capa e publique.
          </li>
          <li>
            O TikTok aceita no máximo <strong>5 rascunhos pendentes em 24 horas</strong>. Se você não abrir os rascunhos, os próximos esperam, e o WhatsApp
            avisa.
          </li>
          <li>Rascunho entregue não volta pela API: se reagendar ou cancelar depois disso, descarte o rascunho no app.</li>
        </ul>
      </Cartao>
    </main>
  );
}

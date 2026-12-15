/** Tutorial em tela: app da Meta com Instagram Login e token colado no painel, com a situação lida do servidor. */

import { pode } from '@/lib/clientes';
import { exigirContexto } from '@/lib/contexto';
import { lerPerfil } from '@/lib/dados';
import { salvarTokenMeta } from '../../acoes';
import { Cabecalho } from '../../ui';
import { Cartao, Codigo, Externo, Passos, Situacao } from '../partes';

const META = 'https://developers.facebook.com/apps';
const CONVITES = 'https://www.instagram.com/accounts/manage_access/';

export default async function TutorialInstagram() {
  const dono = pode((await exigirContexto()).cliente, 'chaves');
  const perfil = await lerPerfil();
  const chave = !!process.env.POSTAI_CHAVE_CRIPTO;
  const conectado = !!perfil.tokenCifrado;
  return (
    <main>
      <Cabecalho titulo="Instagram: passo a passo" sub="Configurações › Instagram" />
      <Cartao titulo="Situação">
        <p className="mb-4 text-sm text-(--mu)">
          Para o postAI publicar no seu perfil. Leva uns 15 minutos, não custa nada e não precisa de Página do Facebook nem de revisão da Meta.{' '}
          {dono
            ? 'Se uma tela da Meta estiver diferente daqui, mande um print: ela muda os nomes dos menus com frequência.'
            : 'O app é criado na sua própria conta da Meta: o acesso é seu, e você pode cortar quando quiser. Nunca pedimos sua senha nem a chave secreta do app. Travou em alguma tela? Mande um print ao suporte e fazemos juntos.'}
        </p>
        <ul className="space-y-1 text-sm">
          {dono && <Situacao feito={chave} texto="Chave de criptografia no servidor" />}
          <Situacao feito={conectado} texto={conectado ? `5. Perfil conectado (@${perfil.username})` : '5. Perfil conectado'} />
        </ul>
      </Cartao>

      <Cartao titulo="Atenção: apps novos da Meta">
        <p className="text-sm">
          A Meta não deixa mais apps novos usarem a <strong>Configuração da API com login do Instagram</strong>, que é a usada neste passo a passo. Ele só
          vale para quem já tem um app com essa opção no menu. Se o seu mostra apenas <strong>login unificado</strong> e <strong>login do Facebook</strong>,
          pare aqui: o postAI ainda não aceita os tokens dessas duas opções.
        </p>
      </Cartao>

      <Cartao titulo="Antes de começar">
        <Passos>
          <li>
            O perfil precisa ser <strong>Profissional</strong> (Empresa ou Criador de conteúdo). No app do Instagram: Configurações › Tipo de conta e
            ferramentas › Mudar para conta profissional.
          </li>
          <li>
            Entre em <Externo href={META}>developers.facebook.com</Externo> com a sua conta do Facebook. No primeiro app, a Meta pede para registrar a conta
            de desenvolvedor (telefone e e-mail).
          </li>
        </Passos>
      </Cartao>

      <Cartao titulo="1. Criar o app">
        <Passos>
          <li>
            <strong>Meus apps › Criar app</strong>. Nome: <Codigo>postAI</Codigo>. E-mail de contato: o seu.
          </li>
          <li>
            Caso de uso: <strong>Gerenciar mensagens e conteúdo no Instagram</strong> (&quot;Manage messaging &amp; content on Instagram&quot;). Se não
            aparecer, escolha <strong>Outro</strong> e depois o tipo <strong>Empresa</strong>.
          </li>
          <li>
            Portfólio empresarial: <strong>Não quero conectar um portfólio agora</strong>.
          </li>
          <li>
            Conclua. O app fica em <strong>modo de desenvolvimento</strong>, e deve ficar assim: nesse modo ele publica nas contas com papel no app, que é o
            seu caso.
          </li>
        </Passos>
      </Cartao>

      <Cartao titulo="2. Permissões">
        <Passos>
          <li>
            No painel do app: <strong>Casos de uso › Instagram › Personalizar › Configuração da API com login do Instagram</strong> (&quot;API setup with
            Instagram business login&quot;).
          </li>
          <li>
            Confira que estão listadas <Codigo>instagram_business_basic</Codigo>, <Codigo>instagram_business_content_publish</Codigo>,{' '}
            <Codigo>instagram_business_manage_insights</Codigo> (métricas) e <Codigo>instagram_business_manage_comments</Codigo> (ler, responder e ocultar
            comentários){!dono && (
              <>
                {' '}
                e <Codigo>instagram_business_manage_messages</Codigo> (mensagens no Direct)
              </>
            )}. Quem gerou o token antes dos comentários precisa gerar de novo. Se houver &quot;Adicionar&quot; ao lado de alguma, adicione.
          </li>
          <li>
            O botão <strong>Add all required permissions</strong> não inclui a de publicar nem a de métricas: adicione as duas em{' '}
            <strong>Permissões e recursos</strong>, no mesmo menu, antes de gerar o token.
          </li>
        </Passos>
      </Cartao>

      <Cartao titulo="3. Pôr o seu perfil como testador">
        <Passos>
          <li>
            Menu <strong>Funções do app › Funções › Adicionar pessoas › Testador do Instagram</strong>. Digite o @ do perfil e envie.
          </li>
          <li>
            Com o perfil logado, abra <Externo href={CONVITES}>Apps e sites › Convites de testador</Externo> no Instagram e aceite o convite do{' '}
            <Codigo>postAI</Codigo>.
          </li>
        </Passos>
      </Cartao>

      <Cartao titulo="4. Gerar o token">
        <Passos>
          <li>
            Volte para <strong>Configuração da API com login do Instagram › Gerar tokens de acesso</strong>.
          </li>
          <li>
            <strong>Adicionar conta</strong>, entre com o perfil e autorize. Se a conta não aparecer, o convite do passo 3 ainda não foi aceito.
          </li>
          <li>
            Clique em <strong>Gerar token</strong> ao lado da conta e copie. Ele começa com <Codigo>IG</Codigo>, vale 60 dias e só é mostrado uma vez (se
            perder, gere outro).
          </li>
        </Passos>
      </Cartao>

      <Cartao titulo="5. Colar o token">
        <p className="mb-3 text-sm text-(--mu)">
          O painel confere o token na Meta, guarda o @ e grava o token criptografado. Depois {dono ? 'o processador' : 'o postAI'} renova sozinho quando faltar menos de 20 dias e
          avisa no WhatsApp se a renovação falhar.
        </p>
        {conectado ? (
          <p className="text-sm">
            <strong className="text-(--ok)">Conectado como @{perfil.username}.</strong> Para trocar de perfil, desconecte em Configurações › Instagram.
          </p>
        ) : (
          <form action={salvarTokenMeta} className="flex flex-wrap gap-2">
            <label className="sr-only" htmlFor="tok">
              Token de acesso (Instagram Login)
            </label>
            <input type="password" id="tok" name="token" placeholder="IGAA…" autoComplete="off" required style={{ flex: '1 1 260px' }} />
            <button className="btn" disabled={!chave}>
              Validar e guardar
            </button>
          </form>
        )}
      </Cartao>

      <Cartao titulo="Depois (automático)">
        <ul className="list-disc space-y-2 pl-5 text-sm text-(--tx)">
          <li>Cada aprovado é publicado com o rótulo &quot;Feito com IA&quot; (se marcado), respeitando o limite diário da Meta.</li>
          <li>As métricas dos últimos 30 dias são coletadas uma vez por dia e aparecem em {dono ? 'Métricas' : 'Resultados'}.</li>
        </ul>
      </Cartao>
    </main>
  );
}

/** Tutorial em tela: ligar o YouTube Shorts, com a situação de cada etapa lida do servidor. */

import Link from 'next/link';
import { exigirContexto } from '@/lib/contexto';
import { lerPerfil } from '@/lib/dados';
import { credenciaisYoutube, urlRetornoYoutube } from '@/lib/youtubePainel';
import { conectarYoutube } from '../../acoes';
import { Cabecalho } from '../../ui';
import { Cartao, Codigo, Externo, Passos, Situacao } from '../partes';
import { FichaAuditoria } from './FichaAuditoria';

const PRODUCAO = 'https://usepostai.vercel.app/configuracoes/youtube';
const LOCAL = 'http://localhost:3001/configuracoes/youtube';
const CONSOLE = 'https://console.cloud.google.com/auth/overview?project=kinamidia1';
const CREDENCIAIS = 'https://console.cloud.google.com/apis/credentials?project=kinamidia1';

export default async function TutorialYoutube() {
  await exigirContexto('youtube');
  const [perfil, retorno] = await Promise.all([lerPerfil(), urlRetornoYoutube()]);
  const chaves = (await credenciaisYoutube()) !== null;
  const conectado = !!perfil.ytRefreshCifrado;
  const enderecos = [...new Set([PRODUCAO, LOCAL, retorno])];
  return (
    <main>
      <Cabecalho titulo="YouTube Shorts: passo a passo" sub="Configurações › YouTube" />
      <Cartao titulo="Situação">
        <p className="mb-4 text-sm text-(--mu)">
          Para o postAI enviar e agendar Shorts no seu canal. Leva cerca de 1 hora, mais a espera da auditoria do Google (algumas semanas). Não custa
          nada.
        </p>
        <ul className="space-y-1 text-sm">
          <Situacao feito texto="1. API do YouTube ativada no projeto kinamidia1" />
          <Situacao feito={chaves} texto="4. Chaves do Google guardadas" />
          <Situacao feito={conectado} texto={conectado ? `5. Canal conectado (${perfil.ytCanal || perfil.ytCanalId})` : '5. Canal conectado'} />
        </ul>
      </Cartao>

      <section role="note" className="rounded-lg border border-(--wa) bg-(--was) p-5 text-sm text-(--wa)">
        <h2 className="mb-2 font-semibold">Antes de tudo: a auditoria</h2>
        <p>
          Enquanto o Google não auditar o projeto, <strong>todo vídeo enviado fica preso como privado</strong>, e pode não haver como liberar depois (só
          reenviando). Conecte primeiro um <strong>canal de teste</strong> (passo 5), peça a auditoria no mesmo dia (passo 6) e, até ela sair, nunca envie para o canal de verdade.
        </p>
      </section>

      <Cartao titulo="1. Ativar a API">
        <p className="text-sm text-(--mu)">Já feito. A YouTube Data API v3 está ativa no projeto kinamidia1.</p>
      </Cartao>

      <Cartao titulo="2. Tela de consentimento">
        <Passos>
          <li>
            Abra o <Externo href={CONSOLE}>Google Auth Platform do kinamidia1</Externo> com a conta dona do projeto.
          </li>
          <li>
            Se aparecer <strong>Começar</strong>, preencha o assistente: nome do app <Codigo>postAI</Codigo>, e-mail de suporte (o seu), público{' '}
            <strong>Externo</strong>, e-mail de contato (o seu), aceite a política e conclua.
          </li>
          <li>
            Menu <strong>Acesso a dados › Adicionar ou remover escopos</strong>. No fim da lista, em &quot;Adicionar escopos manualmente&quot;, cole{' '}
            <Codigo>https://www.googleapis.com/auth/youtube</Codigo>, clique em <strong>Adicionar à tabela › Atualizar</strong> e depois em{' '}
            <strong>Salvar</strong>.
          </li>
          <li>
            Em <strong>Público</strong>, clique em <strong>Publicar app</strong> para ficar <strong>Em produção</strong>. Em &quot;Teste&quot;, a conexão vence em 7
            dias e os envios param sozinhos.
          </li>
        </Passos>
      </Cartao>

      <Cartao titulo="3. Cliente OAuth">
        <Passos>
          <li>
            Abra <Externo href={CREDENCIAIS}>Credenciais</Externo> › <strong>Criar credenciais › ID do cliente OAuth</strong>.
          </li>
          <li>
            Tipo: <strong>Aplicativo da Web</strong>. Nome: <Codigo>postAI painel</Codigo>.
          </li>
          <li>
            Deixe <strong>Origens JavaScript autorizadas</strong> vazio: esse campo não aceita caminho e o painel não usa.
          </li>
          <li>
            Em <strong>URIs de redirecionamento autorizados</strong>, adicione cada endereço abaixo (clique para selecionar):
            <ul className="mt-2 space-y-1">
              {enderecos.map((e) => (
                <li key={e}>
                  <Codigo>{e}</Codigo>
                </li>
              ))}
            </ul>
          </li>
          <li>
            Crie e guarde o <strong>ID do cliente</strong> e a <strong>chave secreta do cliente</strong>.
          </li>
        </Passos>
      </Cartao>

      <Cartao titulo="4. Guardar as chaves no painel">
        <p className="mb-3 text-sm text-(--mu)">
          {chaves ? <strong className="text-(--ok)">Já instaladas.</strong> : <strong className="text-(--wa)">Ainda não instaladas.</strong>} Nunca as coloque no repositório.
        </p>
        <Passos>
          <li>
            Abra <Link href="/configuracoes?aba=chaves" className="underline">Configurações › Chaves</Link>, cole o <strong>ID do cliente</strong> e a{' '}
            <strong>chave secreta</strong> no cartão do YouTube e clique em <strong>Testar e guardar</strong>. Valem na hora, sem deploy.
          </li>
          <li>
            Reserva (opcional): as variáveis <Codigo>YOUTUBE_CLIENT_ID</Codigo> e <Codigo>YOUTUBE_CLIENT_SECRET</Codigo> no servidor só valem enquanto nada foi guardado no
            painel.
          </li>
        </Passos>
      </Cartao>

      <Cartao titulo="5. Conectar o canal">
        <Passos>
          <li>
            Até a auditoria sair, conecte um <strong>canal de teste</strong>. Depois dela, clique em Reconectar e escolha o canal de verdade.
          </li>
          <li>
            Clique no botão abaixo e entre com a conta Google que gerencia o canal. Canal dark costuma ser <strong>conta de marca</strong>: na lista, escolha o{' '}
            <strong>canal</strong>, não a conta pessoal.
          </li>
          <li>
            O Google avisa que o app não foi verificado. Clique em <strong>Avançado › Acessar postAI</strong> (é o seu próprio app) e permita o acesso.
          </li>
          <li>Você volta para Configurações com a mensagem &quot;Canal do YouTube conectado&quot;.</li>
        </Passos>
        <form action={conectarYoutube} className="mt-4">
          <button className="btn" disabled={!chaves}>
            {conectado ? 'Reconectar YouTube' : 'Conectar YouTube'}
          </button>
          {!chaves && <p className="mt-2 text-xs text-(--mu)">Disponível depois do passo 4.</p>}
        </form>
      </Cartao>

      <FichaAuditoria />

      <Cartao titulo="7. Usar">
        <ul className="list-disc space-y-2 pl-5 text-sm text-(--tx)">
          <li>
            <strong>Temas:</strong> em &quot;Publicar em&quot;, marque YouTube Shorts (só em tema de vídeo). Os vídeos gerados sobem logo depois da sua aprovação.
          </li>
          <li>
            <strong>Itens › Agendar post pronto:</strong> com Reel, marque YouTube e, se quiser, escreva o título. O vídeo precisa ser vertical e ter até 3
            minutos. Ele sobe na hora e o próprio YouTube publica no horário marcado, mesmo se o servidor estiver fora do ar.
          </li>
          <li>
            <strong>Itens:</strong> cada item mostra a situação no YouTube e o link do vídeo. Se der erro, use &quot;Tentar de novo&quot;. Cancelar um agendado também
            apaga o vídeo no YouTube.
          </li>
          <li>Logo, cores e voz são as mesmas do Instagram. Num canal com outra identidade, desmarque a logo nos Reels em Configurações › Marca.</li>
          <li>
            O YouTube corta a monetização de conteúdo feito em massa no mesmo molde. Varie formato, roteiro e visual entre os vídeos.
          </li>
        </ul>
      </Cartao>
    </main>
  );
}

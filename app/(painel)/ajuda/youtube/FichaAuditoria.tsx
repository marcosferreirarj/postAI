/** Passo 6 do tutorial do YouTube: o formulário de auditoria campo a campo, na ordem da versão em inglês. */

import { Copiar } from '../Copiar';
import { Cartao, Codigo, Externo, Passos } from '../partes';

const FORMULARIO = 'https://support.google.com/youtube/contact/yt_api_form?hl=en';
const SITE = 'https://usepostai.vercel.app';
const PROJETO = '176511157303'; // número (não o ID) do projeto kinamidia1 no Google Cloud
const DESCRICAO =
  'postAI is a private, single-user tool I built to publish my own content. It creates short vertical videos; I review and approve each one in the panel, and the tool uploads the approved video as a YouTube Short to my own channel with videos.insert, scheduled with publishAt and marked with containsSyntheticMedia when made with AI. It also sets the custom thumbnail (thumbnails.set), checks processing status (videos.list), deletes a scheduled upload when I cancel it (videos.delete), reads the connected channel name (channels.list) and reads view, like and comment counts of the videos it uploaded for my metrics page. There are no other users, no public sign-up and no access to third-party channels. The tool is free and shows no ads.';

// copiar: texto para colar; marcar: opção a escolher; voce: dado seu; anexar: arquivo; vazio: deixe em branco.
type Linha = [campo: string, tipo: 'copiar' | 'marcar' | 'voce' | 'anexar' | 'vazio', valor?: string];

const SECOES: [string, Linha[]][] = [
  ['Section 1: Request Type', [['Select the reason for your request', 'marcar', 'Complete a compliance audit to request for additional quota']]],
  [
    'Section 2: Organization and Contact Information',
    [
      ['Are you applying', 'marcar', 'As an individual user'],
      ['Your Full Legal Name', 'voce', 'seu nome completo, como no documento'],
      ["Your Organization's Legal Name", 'copiar', 'self'],
      ['Parent Company Name', 'copiar', 'self'],
      ["Your Organization's Primary Website", 'copiar', SITE],
      ['Country', 'marcar', 'Brazil'],
      ['Street Address, City, State/Province, Postal Code', 'voce', 'seu endereço'],
      ['Category', 'marcar', 'Creator Tools and Services'],
      ['Organization Size / Type', 'marcar', 'Independent Developer/Sole Proprietor'],
      ['Primary Contact Information: Name e Email', 'voce', 'seu nome e e-mail'],
      ['Primary Technical Contact e Primary Business Contact', 'marcar', 'Same as Primary Contact (Name and Email)'],
    ],
  ],
  [
    'Section 3: Business Model and Google Contacts',
    [
      ["Describe your organization's work as it relates to YouTube", 'copiar', DESCRICAO],
      ['Who is your target audience?', 'marcar', 'Internal Users (só essa)'],
      ['How does your API Client monetize or generate revenue?', 'marcar', 'Free service (we do not charge users) (só essa)'],
      ['Do you currently have a designated Google Partner Manager…?', 'marcar', 'No, I do not have a Google representative'],
      ['How did you first learn about the YouTube Data API?', 'marcar', 'Google Developer Documentation'],
      ['Content Owner ID(s) e Google Ads Customer ID(s)', 'vazio'],
    ],
  ],
  [
    'Section 4: API Client Overview and Access Information',
    [
      ['API Client Name', 'copiar', 'postAI'],
      ['Does this API Client name contain the word "YouTube"?', 'marcar', 'No, the name does not contain "YouTube"'],
      ['Primary Access URL', 'copiar', SITE],
      ['Privacy Policy URL', 'copiar', `${SITE}/privacidade`],
      ['Terms of Service URL', 'copiar', `${SITE}/termos`],
      ['Is your API Client publicly accessible?', 'marcar', 'No'],
      ['Demo Account Username, Password e Login URL', 'vazio'],
      ['Special Instructions for Access', 'copiar', 'Private single-user tool: no demo account. End-to-end screencast in Section 6.'],
      ['Acknowledgment Required', 'marcar', 'a caixa "I understand and agree…"'],
    ],
  ],
  [
    'Section 5: Use Cases and Quota Extension Details',
    [
      ['How many project numbers are you adding?', 'marcar', '1'],
      ['Google Cloud Project Number', 'copiar', PROJETO],
      ['Use Case Category', 'marcar', 'Video Uploading & Account Management (só essa)'],
      ['Does this API Client require users to sign in… (OAuth 2.0)?', 'marcar', 'Yes'],
      ['Required agreement and acknowledgement', 'vazio'],
      ['Expected API Usage Volume', 'marcar', 'Fewer than 1,000 requests per day'],
      ['Privacy Policy Screenshots', 'anexar', '1-politica-de-privacidade.png'],
      ['Homepage Screenshot', 'anexar', '2-pagina-inicial.png'],
      ['Terms of Service Documentation', 'anexar', '3-termos-de-uso.pdf'],
      ['a) OAuth Flow Screenshots', 'anexar', 'seu print da tela de permissão do Google'],
      ['b) Upload Interface Screenshots', 'anexar', 'seu print de Agendar post pronto'],
      ['c) Player / Embed e d) Dashboard', 'vazio'],
      ['Quota Details (só estes 5)', 'marcar', 'youtube.videos.insert, youtube.videos.list, youtube.videos.delete, youtube.channels.list, youtube.thumbnails.set'],
      ['What is the total quota you are requesting?', 'marcar', 'No change / Default quota (10k quota points)'],
    ],
  ],
  ['Section 6: Other Supporting Materials', [['Link do vídeo do fluxo', 'voce', 'cole o link do vídeo, revise e envie']]],
];

const ROTULO = { copiar: 'Cole', marcar: 'Marque', voce: 'Você', anexar: 'Anexe', vazio: 'Deixe em branco' } as const;

function Valor({ tipo, valor }: { tipo: Linha[1]; valor?: string }) {
  if (tipo === 'copiar')
    return (
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1 break-words rounded bg-(--sf2) px-2 py-1 font-mono text-xs">{valor}</span>
        <Copiar texto={valor!} />
      </div>
    );
  if (tipo === 'marcar') return <strong>{valor}</strong>;
  if (tipo === 'anexar') return <Codigo>{valor}</Codigo>;
  return <span className="text-(--mu)">{valor}</span>;
}

export function FichaAuditoria() {
  return (
    <Cartao titulo="6. Pedir a auditoria">
      <h3 className="mb-2 font-semibold">Antes: o material</h3>
      <Passos>
        <li>
          No computador, na pasta do projeto, rode <Codigo>npm run kit:youtube</Codigo>. Ele gera na pasta <Codigo>auditoria-youtube</Codigo> o print da
          política, o print da tela de entrada e o PDF dos termos. Só funciona depois do deploy do painel com essas páginas.
        </li>
        <li>
          Tire dois prints que só você consegue, porque pedem o seu login: a tela de permissão do Google (ao clicar em Conectar YouTube, no passo 5) e{' '}
          <strong>Itens › Agendar post pronto</strong> com YouTube marcado.
        </li>
        <li>
          Grave a tela com o canal de teste: entrar no painel, aprovar um vídeo com YouTube marcado e mostrar o vídeo chegando no YouTube Studio. Suba no
          Google Drive com &quot;qualquer pessoa com o link&quot; ou como vídeo não listado. Esse vídeo é obrigatório porque o app não tem conta de demonstração.
        </li>
      </Passos>

      <p className="mb-1 mt-5 text-sm">
        Depois, abra o <Externo href={FORMULARIO}>formulário em inglês</Externo> e siga a ficha de cima para baixo.
      </p>
      {SECOES.map(([titulo, linhas]) => (
        <section key={titulo} className="mt-4">
          <h3 className="mb-2 font-semibold">{titulo}</h3>
          <dl className="divide-y divide-(--ln) text-sm">
            {linhas.map(([campo, tipo, valor]) => (
              <div key={campo} className="grid gap-1 py-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
                <dt className="text-(--mu)">{campo}</dt>
                <dd>
                  <span className="mr-1 text-xs uppercase text-(--mu)">{ROTULO[tipo]}</span>
                  {tipo === 'copiar' ? <div className="mt-1"><Valor tipo={tipo} valor={valor} /></div> : <Valor tipo={tipo} valor={valor} />}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <p className="mt-4 text-sm text-(--mu)">A resposta vem por e-mail. Se o Google pedir mais detalhes, responda no mesmo e-mail.</p>
    </Cartao>
  );
}

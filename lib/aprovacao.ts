/**
 * Aprovar, pedir refação, reagendar e voltar para a fila, cada um numa transação. Aprovar e refazer só valem
 * com o item em PENDENTE_APROVACAO, e a tentativa recusada também fica em `aprovacoes`.
 * Recebe o Firestore: o painel (Vercel) e o processador (VM) usam a mesma regra.
 */
// Só tipos: este módulo roda também no processador, onde lib/ não enxerga o firebase-admin.
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { proximaVaga } from './agenda.ts';
import { limitesDe } from './bancoMarca.ts';
import { refacaoBloqueada } from './limites.ts';
import { aprovadoMovel, decidir, destinoAprovado, type AcaoAprovacao, type ModoAprovacao } from './fluxo.ts';
import { destinosDe, type Agenda, type Destino, type Fila, type Item, type Status } from './tipos.ts';

/** Rascunho do TikTok já saiu (ou está saindo do processamento): não volta nem sai de novo. */
const tkSaiu = (estado: unknown) => estado === 'processando' || estado === 'entregue';

export type Decisao = { aceita: false; erro?: string } | { aceita: true; status: Status; agendadoPara: string | null };

/** Próximo horário livre da fila, lido dentro da transação (agendas ativas e AGENDADOS futuros). */
async function vagaLivre(db: Firestore, t: Transaction, fila: Fila, agora: Date): Promise<string | null> {
  const [agendas, agendados] = await Promise.all([t.get(db.collection('agendas')), t.get(db.collection('itens').where('status', '==', 'AGENDADO'))]);
  const ocupados = new Set(agendados.docs.map((d) => d.get('agendadoPara') as string | null).filter((x): x is string => !!x));
  return proximaVaga(agendas.docs.map((d) => ({ ...(d.data() as Agenda), id: d.id })), fila, ocupados, agora);
}

export async function decidirItem(
  db: Firestore,
  codigo: number,
  acao: AcaoAprovacao,
  comentario: string,
  origem: string,
  canal: 'painel' | 'whatsapp' | 'auto' | 'link',
  modo: ModoAprovacao = 'proximo',
  quando: string | null = null,
): Promise<Decisao> {
  const ref = db.collection('itens').doc(String(codigo));
  const agora = new Date();
  const em = agora.toISOString();
  return db.runTransaction(async (t) => {
    const doc = await t.get(ref);
    const novo = doc.exists ? decidir(doc.get('status'), acao) : null;
    let destino: ReturnType<typeof destinoAprovado> | null = null;
    if (novo === 'APROVADO' && (doc.get('versoes') as unknown[] | undefined)?.length && !doc.get('versaoEscolhida'))
      return { aceita: false, erro: `Escolha a versão do item ${codigo} (A ou B) antes de aprovar.` };
    if (novo === 'APROVADO') {
      const vaga = modo === 'proximo' ? await vagaLivre(db, t, doc.get('fila') as Fila, agora) : null;
      destino = destinoAprovado(modo, quando, vaga, agora);
      if ('erro' in destino) return { aceita: false, erro: destino.erro };
    }
    const refacoes = Number(doc.get('refacoes') ?? 0);
    const semRefacao = novo === 'REFAZER' ? refacaoBloqueada(limitesDe(db), refacoes) : null;
    if (semRefacao) return { aceita: false, erro: semRefacao };
    t.create(db.collection('aprovacoes').doc(), { item: codigo, canal, acao, comentario, origem, aceita: novo !== null, em });
    if (!novo) return { aceita: false };
    if (novo === 'REFAZER') {
      t.update(ref, { status: novo, atualizadoEm: em, comentarioRefazer: comentario, ...(limitesDe(db) ? { refacoes: refacoes + 1 } : {}) });
      return { aceita: true, status: novo, agendadoPara: null };
    }
    const d = destino as Exclude<typeof destino, { erro: string } | null>;
    const agendadoPara = d.status === 'AGENDADO' ? d.agendadoPara : null;
    // YouTube só sobe quando a hora é conhecida (agora ou com data): a tarefa `youtube` agenda lá com publishAt.
    const destinos = destinosDe({ destinos: doc.get('destinos') as Destino[] | undefined });
    const paraYoutube = (d.status === 'APROVADO' || agendadoPara) && destinos.includes('youtube');
    // TikTok não agenda: a tarefa `tiktok` só manda o rascunho quando o item chega à hora de publicar.
    const paraTiktok = destinos.includes('tiktok') && !tkSaiu(doc.get('tkEstado'));
    t.update(ref, { status: d.status, agendadoPara, atualizadoEm: em, ...(paraYoutube ? { ytEstado: 'pendente' } : {}), ...(paraTiktok ? { tkEstado: 'pendente', tkTentativas: 0, tkErro: null } : {}) });
    return { aceita: true, status: d.status, agendadoPara };
  });
}

/**
 * Reagenda um aprovado (AGENDADO ou APROVADO) para `quando` (ISO) ou para "sem data" (`null`).
 * Se o vídeo já está agendado no YouTube, devolve o id para quem chama apagar lá; ele sobe de novo com a hora nova.
 * `tkEntregue`: o rascunho do TikTok já saiu e não dá para desfazer pela API.
 */
export async function reagendarItem(db: Firestore, codigo: number, quando: string | null): Promise<{ ok: true; ytVideoId: string | null; tkEntregue: boolean } | { ok: false; erro: string }> {
  if (quando !== null && !(Date.parse(quando) > Date.now())) return { ok: false, erro: 'Essa data e hora já passaram.' };
  const ref = db.collection('itens').doc(String(codigo));
  return db.runTransaction(async (t) => {
    const d = await t.get(ref);
    if (!d.exists || !aprovadoMovel(d.get('status'))) return { ok: false as const, erro: `O item ${codigo} não está aprovado esperando publicação.` };
    if (d.get('ytEstado') === 'enviando') return { ok: false as const, erro: 'O vídeo está subindo para o YouTube agora. Tente daqui a 1 minuto.' };
    if (d.get('tkEstado') === 'enviando') return { ok: false as const, erro: 'O vídeo está subindo para o TikTok agora. Tente daqui a 1 minuto.' };
    const ytVideoId = (d.get('ytVideoId') as string | undefined) ?? null;
    const temYt = d.get('ytEstado') !== undefined && d.get('ytEstado') !== null;
    t.update(ref, {
      status: 'AGENDADO',
      agendadoPara: quando ? new Date(quando).toISOString() : null,
      atualizadoEm: new Date().toISOString(),
      ...(temYt ? { ytEstado: quando ? 'pendente' : null, ytVideoId: null, ytSessao: null, ytTentativas: 0, ytErro: null } : {}),
    });
    return { ok: true as const, ytVideoId, tkEntregue: tkSaiu(d.get('tkEstado')) };
  });
}

/** Aprovado volta para PENDENTE_APROVACAO (sem data, sem YouTube). Devolve o vídeo do YouTube a apagar, se houver. */
export async function voltarParaFila(db: Firestore, codigo: number): Promise<{ ok: true; ytVideoId: string | null; tkEntregue: boolean } | { ok: false; erro: string }> {
  const ref = db.collection('itens').doc(String(codigo));
  return db.runTransaction(async (t) => {
    const d = await t.get(ref);
    if (!d.exists || !aprovadoMovel(d.get('status'))) return { ok: false as const, erro: `O item ${codigo} não está aprovado esperando publicação.` };
    if (d.get('ytEstado') === 'enviando') return { ok: false as const, erro: 'O vídeo está subindo para o YouTube agora. Tente daqui a 1 minuto.' };
    if (d.get('tkEstado') === 'enviando') return { ok: false as const, erro: 'O vídeo está subindo para o TikTok agora. Tente daqui a 1 minuto.' };
    const tkEntregue = tkSaiu(d.get('tkEstado'));
    t.update(ref, { status: 'PENDENTE_APROVACAO', agendadoPara: null, atualizadoEm: new Date().toISOString(), ytEstado: null, ytVideoId: null, ytSessao: null, ...(tkEntregue ? {} : { tkEstado: null }) });
    return { ok: true as const, ytVideoId: (d.get('ytVideoId') as string | undefined) ?? null, tkEntregue };
  });
}

/** Tudo o que o pipeline grava no R2 para o item: os intermediários (clipe, narração, fotos) não estão em `arquivos`. */
// shortcut: nomes fixos até 10 lâminas (hoje são 4); chave nova no processador entra aqui também.
export function midiaDoItem(id: string, arquivos: Item['arquivos'] = []): string[] {
  const n = Array.from({ length: 10 }, (_, i) => i + 1);
  return [
    ...new Set([
      ...arquivos.map((a) => a.chave),
      `audios/${id}/narracao.wav`,
      `imagens/${id}/previa.html`,
      ...['omni', 'reel'].map((x) => `videos/${id}/${x}.mp4`),
      ...['capa', 'capa-reel', ...n.map((i) => `foto-${i}`), ...n.map((i) => `lamina-${i}`)].map((x) => `imagens/${id}/${x}.jpg`),
    ]),
  ];
}

/**
 * Reprova e exclui: apaga o documento e devolve as chaves do R2 para quem chama apagar. Gerando ou publicando não:
 * o processador está no meio do item. `ytVideoId`: Short agendado, a apagar no YouTube; `ytNoAr`: já saiu, fica no canal.
 */
export async function excluirItem(db: Firestore, codigo: number): Promise<{ ok: true; chaves: string[]; ytVideoId: string | null; ytNoAr: boolean; tkEntregue: boolean } | { ok: false; erro: string }> {
  const ref = db.collection('itens').doc(String(codigo));
  return db.runTransaction(async (t) => {
    const d = await t.get(ref);
    if (!d.exists) return { ok: false as const, erro: `O item ${codigo} não existe mais.` };
    const status = d.get('status') as Status;
    if (!aprovadoMovel(status) && !['PENDENTE_APROVACAO', 'ERRO', 'DESCARTADO'].includes(status)) return { ok: false as const, erro: `O item ${codigo} está gerando, publicando ou já saiu: não dá para excluir.` };
    if (d.get('ytEstado') === 'enviando') return { ok: false as const, erro: 'O vídeo está subindo para o YouTube agora. Tente daqui a 1 minuto.' };
    if (d.get('tkEstado') === 'enviando') return { ok: false as const, erro: 'O vídeo está subindo para o TikTok agora. Tente daqui a 1 minuto.' };
    if (d.get('capaEstado') === 'gerando') return { ok: false as const, erro: 'A IA está gerando a capa agora. Tente daqui a 1 minuto.' };
    t.delete(ref);
    const yt = (d.get('ytVideoId') as string | undefined) ?? null;
    const agendado = status === 'AGENDADO';
    return { ok: true as const, chaves: midiaDoItem(String(codigo), d.get('arquivos') as Item['arquivos'] | undefined), ytVideoId: agendado ? yt : null, ytNoAr: !!yt && !agendado, tkEntregue: tkSaiu(d.get('tkEstado')) };
  });
}

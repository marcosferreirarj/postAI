/** Regras do agendador de posts prontos (arquivos enviados pelo painel). Puro. */

import type { Arquivo, Destino, Formato } from './tipos.ts';
import { MAX_TEXTO_CAPA } from './capa.ts';
import { MAX_TITULO, validarDestinos } from './youtube.ts';

/** Formatos aceitos no agendador; Reel pronto vira `reel_hibrido` (a publicação trata todo Reel igual). */
export const FORMATOS_AGENDADOR = ['imagem', 'carrossel', 'reel_hibrido'] as const satisfies readonly Formato[];
export type FormatoAgendador = (typeof FORMATOS_AGENDADOR)[number];

/** A Meta só aceita JPEG em post de imagem/carrossel; o navegador converte antes de enviar. */
export const MIME_IMAGEM = 'image/jpeg';
export const MIMES_VIDEO = ['video/mp4', 'video/quicktime'] as const;
/** Limite da Meta para imagem. */
export const MAX_IMAGEM = 8 * 1024 * 1024;
/** Limite do corpo de requisição do Worker no plano grátis da Cloudflare. */
export const MAX_VIDEO = 100 * 1024 * 1024;
export const MAX_LEGENDA = 2200;
/** Proporção (largura/altura) aceita pela Meta em imagem do feed. */
export const PROPORCAO_MIN = 0.8;
export const PROPORCAO_MAX = 1.91;

const QUANTOS: Record<FormatoAgendador, [number, number]> = { imagem: [1, 1], carrossel: [2, 10], reel_hibrido: [1, 1] };
const PREFIXO = 'envios/';
const CHAVE = /^envios\/[0-9a-f-]{36}\.(jpg|mp4|mov)$/;

export const ehFormatoAgendador = (f: string): f is FormatoAgendador => (FORMATOS_AGENDADOR as readonly string[]).includes(f);
const extensao = (mime: string) => (mime === MIME_IMAGEM ? 'jpg' : mime === 'video/quicktime' ? 'mov' : 'mp4');
export const novaChave = (mime: string, uuid: string) => `${PREFIXO}${uuid}.${extensao(mime)}`;

/** Confere o que o navegador vai mandar. `null` = ok. */
export function validarEnvio(formato: string, arquivos: { mime: string; tamanho: number }[]): string | null {
  if (!ehFormatoAgendador(formato)) return 'Formato inválido.';
  const [min, max] = QUANTOS[formato];
  if (arquivos.length < min || arquivos.length > max) return min === max ? `Envie ${min} arquivo.` : `Envie de ${min} a ${max} imagens.`;
  const video = formato === 'reel_hibrido';
  for (const a of arquivos) {
    if (video ? !(MIMES_VIDEO as readonly string[]).includes(a.mime) : a.mime !== MIME_IMAGEM) return video ? 'O Reel precisa ser MP4 ou MOV.' : 'Imagem precisa ser JPEG.';
    if (!(a.tamanho > 0) || a.tamanho > (video ? MAX_VIDEO : MAX_IMAGEM)) return video ? 'Vídeo acima de 100 MB.' : 'Imagem acima de 8 MB.';
  }
  return null;
}

export interface PedidoAgendamento {
  formato: string;
  chaves: string[];
  legenda: string;
  /** ISO; vazio = publicar assim que possível. */
  agendadoPara: string;
  /** Ausente = só Instagram. */
  destinos?: string[];
  tituloYoutube?: string;
  /** Reel: capa/thumbnail gerada pela IA depois de agendar. */
  capaIa?: boolean;
  tituloCapa?: string;
}

/** Valida o pedido e devolve os campos do item, ou o erro. */
export function montarAgendamento(
  p: PedidoAgendamento,
  agora: Date,
): { ok: true; formato: FormatoAgendador; arquivos: Arquivo[]; legenda: string; agendadoPara: string; destinos: Destino[]; tituloYoutube: string; capaIa: boolean; tituloCapa: string } | { ok: false; erro: string } {
  if (!ehFormatoAgendador(p.formato)) return { ok: false, erro: 'Formato inválido.' };
  const d = validarDestinos(p.destinos ?? ['instagram'], p.formato);
  if (!d.ok) return d;
  const tituloYoutube = d.destinos.includes('youtube') ? (p.tituloYoutube ?? '').trim() : '';
  if (tituloYoutube.length > MAX_TITULO) return { ok: false, erro: `Título do YouTube acima de ${MAX_TITULO} caracteres.` };
  const capaIa = p.formato === 'reel_hibrido' && !!p.capaIa;
  const tituloCapa = capaIa ? (p.tituloCapa ?? '').trim() : '';
  if (tituloCapa.length > MAX_TEXTO_CAPA) return { ok: false, erro: `Texto da capa acima de ${MAX_TEXTO_CAPA} caracteres.` };
  const [min, max] = QUANTOS[p.formato];
  if (p.chaves.length < min || p.chaves.length > max || !p.chaves.every((c) => CHAVE.test(c))) return { ok: false, erro: 'Arquivos inválidos.' };
  const legenda = p.legenda.trim();
  if (!legenda) return { ok: false, erro: 'Escreva a legenda.' };
  if (legenda.length > MAX_LEGENDA) return { ok: false, erro: `Legenda acima de ${MAX_LEGENDA} caracteres.` };
  let quando = agora;
  if (p.agendadoPara) {
    quando = new Date(p.agendadoPara);
    if (Number.isNaN(quando.getTime())) return { ok: false, erro: 'Data e hora inválidas.' };
    if (quando.getTime() < agora.getTime() - 5 * 60_000) return { ok: false, erro: 'A data e hora já passaram.' };
  }
  const video = p.formato === 'reel_hibrido';
  const arquivos: Arquivo[] = p.chaves.map((chave) => ({
    chave,
    mime: video ? (chave.endsWith('.mov') ? 'video/quicktime' : 'video/mp4') : MIME_IMAGEM,
    tipo: video ? 'video' : 'imagem',
  }));
  return { ok: true, formato: p.formato, arquivos, legenda, agendadoPara: quando.toISOString(), destinos: d.destinos, tituloYoutube, capaIa, tituloCapa };
}

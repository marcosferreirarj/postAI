/** Referência visual (imagem ou vídeo) que a IA analisa no "Novo tema" e no "Gerar 5 ideias". Puro. */
import { MAX_PRINT_BYTES } from './prints.ts';

/** O pedido inline ao Gemini tem teto de 20 MB e o base64 aumenta o arquivo em 33%. */
export const MAX_REF_VIDEO_BYTES = 14 * 1024 * 1024;
export const REF_VIDEO_TIPOS: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
/** Só `envios/ref-*`: um envio de post pronto (`envios/<uuid>`) nunca é lido nem apagado por aqui. */
export const CHAVE_REF = /^envios\/ref-[0-9a-f-]{36}\.(mp4|mov|webm)$/;
/** Reserva em R$ por análise. */
export const ESTIMATIVA_REF = { imagem: 0.05, video: 0.15 } as const;
export const MAX_BRIEFING = 2000;

export function validarReferencia(mime: string, bytes: number): string | null {
  if (mime === 'image/jpeg') return bytes > 0 && bytes <= MAX_PRINT_BYTES ? null : 'A imagem passa de 1,5 MB.';
  if (!REF_VIDEO_TIPOS[mime]) return 'A referência precisa ser uma imagem ou um vídeo MP4, MOV ou WebM.';
  return bytes > 0 && bytes <= MAX_REF_VIDEO_BYTES ? null : 'O vídeo está vazio ou passa de 14 MB.';
}

/** Mime que vai ao Gemini, pela extensão da chave: a lista do Gemini tem `video/mov`, não `video/quicktime`. */
export function mimeParaGemini(chave: string): string {
  const ext = chave.split('.').pop();
  return ext === 'mov' ? 'video/mov' : `video/${ext}`;
}

export const chaveReferencia = (mime: string, uuid: string) => `envios/ref-${uuid}.${REF_VIDEO_TIPOS[mime]}`;

/** O que o dono já escreveu fica primeiro; a análise entra depois. */
export const juntarBriefing = (atual: string, analise: string) => [atual.trim(), analise.trim()].filter(Boolean).join('\n\n').slice(0, MAX_BRIEFING);

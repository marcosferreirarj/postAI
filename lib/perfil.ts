/** Perfil (`config/perfil`): padrões e validação do que vem do formulário. Puro, sem Firebase. */

import { LOGO_EM, VOZES, type LogoEm, type Perfil, type Voz } from './tipos.ts';

export const LOGO_CHAVE = 'marca/logo';

export const PERFIL_PADRAO: Perfil = {
  username: '',
  igUserId: '',
  numeroWhatsapp: '',
  voz: 'Kore',
  tom: '',
  cta: '',
  paleta: '',
  clichesProibidos: '',
  sobreNegocio: '',
  corPrincipal: '#111111',
  corTexto: '#FFFFFF',
  corDestaque: '#FFFF00',
  logoMime: '',
  // Animação é opcional: só entra quando o dono marca.
  logoEm: LOGO_EM.filter((l) => !l.startsWith('anim')),
  animacaoChave: '',
  tokenCifrado: '',
  tokenExpiraEm: null,
  tokenRenovadoEm: null,
  ytRefreshCifrado: '',
  ytCanalId: '',
  ytCanal: '',
  tkRefreshCifrado: '',
  tkRefreshVenceEm: null,
  tkUsuario: '',
  filasPausadas: [],
};

type Editaveis = Pick<Perfil, 'numeroWhatsapp' | 'voz' | 'tom' | 'cta' | 'paleta' | 'clichesProibidos'>;
const TEXTOS = ['tom', 'cta', 'paleta', 'clichesProibidos'] as const;
const LIMITE = 500;

export function validarConfiguracoes(
  e: Record<keyof Editaveis, string>,
): { ok: true; perfil: Editaveis } | { ok: false; erro: string } {
  const numero = e.numeroWhatsapp.replace(/\D/g, '');
  if (numero && (numero.length < 12 || numero.length > 13)) {
    return { ok: false, erro: 'Número do WhatsApp com DDI e DDD: 12 ou 13 dígitos (ex.: 5521999998888).' };
  }
  if (!VOZES.includes(e.voz as Voz)) return { ok: false, erro: 'Voz inválida.' };
  const textos = Object.fromEntries(TEXTOS.map((k) => [k, e[k].trim()])) as Pick<Editaveis, (typeof TEXTOS)[number]>;
  const longo = TEXTOS.find((k) => textos[k].length > LIMITE);
  if (longo) return { ok: false, erro: `O campo ${longo} passa de ${LIMITE} caracteres.` };
  return { ok: true, perfil: { numeroWhatsapp: numero, voz: e.voz as Voz, ...textos } };
}

type Marca = Pick<Perfil, 'sobreNegocio' | 'corPrincipal' | 'corTexto' | 'corDestaque' | 'logoEm'>;
const CORES = ['corPrincipal', 'corTexto', 'corDestaque'] as const;

export function validarMarca(
  e: Omit<Marca, 'logoEm'> & { logoEm: string[] },
): { ok: true; marca: Marca } | { ok: false; erro: string } {
  const sobreNegocio = e.sobreNegocio.trim();
  if (sobreNegocio.length > 2000) return { ok: false, erro: '"Sobre o negócio" passa de 2.000 caracteres.' };
  const ruim = CORES.find((k) => !/^#[0-9a-f]{6}$/i.test(e[k]));
  if (ruim) return { ok: false, erro: `Cor inválida em ${ruim}: use #RRGGBB.` };
  const cores = Object.fromEntries(CORES.map((k) => [k, e[k].toUpperCase()])) as Pick<Marca, (typeof CORES)[number]>;
  const logoEm = LOGO_EM.filter((l) => e.logoEm.includes(l)) as LogoEm[];
  return { ok: true, marca: { sobreNegocio, ...cores, logoEm } };
}

export const LOGO_TIPOS = ['image/png', 'image/jpeg', 'image/webp'];

/** Animação da logo: tipos, extensão da chave em `envios/` e limites (o processador corta em 8 s). */
export const ANIMACAO_TIPOS: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
export const MAX_ANIMACAO_BYTES = 100 * 1024 * 1024;
export const MAX_ANIMACAO_S = 8;
export const CHAVE_ANIMACAO = /^envios\/[0-9a-f-]{36}\.(mp4|mov|webm)$/;

export function validarAnimacao(mime: string, bytes: number): string | null {
  if (!ANIMACAO_TIPOS[mime]) return 'A animação precisa ser MP4, MOV ou WebM.';
  if (!(bytes > 0) || bytes > MAX_ANIMACAO_BYTES) return 'A animação passa de 100 MB.';
  return null;
}

export function validarLogo(mime: string, bytes: number): string | null {
  if (!LOGO_TIPOS.includes(mime)) return 'A logo precisa ser PNG, JPEG ou WebP.';
  if (bytes > 1_048_576) return 'A logo passa de 1 MB.';
  return null;
}

/** `GET /me?fields=user_id,username` volta plano ou como `{data:[…]}`, conforme a versão. */
export function lerUsuarioIg(json: unknown): { igUserId: string; username: string } | null {
  const j = json as { data?: unknown[]; user_id?: unknown; username?: unknown } | null;
  const u = (Array.isArray(j?.data) ? j.data[0] : j) as { user_id?: unknown; username?: unknown } | undefined;
  if (!u?.user_id || !u.username) return null;
  return { igUserId: String(u.user_id), username: String(u.username) };
}

export const MAX_ESTILO_VIDEO = 500;
export const MAX_ASSINATURA = 120;

/** Molde do vídeo (aba Marca): personagem/cenário fixos e a frase que fecha a narração. */
export function validarMolde(e: { estiloVideo: string; assinatura: string }): { ok: true; molde: { estiloVideo: string; assinatura: string } } | { ok: false; erro: string } {
  const estiloVideo = e.estiloVideo.trim();
  const assinatura = e.assinatura.replace(/\s+/g, ' ').trim();
  if (estiloVideo.length > MAX_ESTILO_VIDEO) return { ok: false, erro: `"Personagem e cenário" passa de ${MAX_ESTILO_VIDEO} caracteres.` };
  if (assinatura.length > MAX_ASSINATURA) return { ok: false, erro: `A frase de fechamento passa de ${MAX_ASSINATURA} caracteres.` };
  return { ok: true, molde: { estiloVideo, assinatura } };
}

/** Prints do sistema: regras puras (validação, escolha do roteiro, cena do Reel). */
import type { Item, Tela } from './tipos.ts';

/** Valor do enum do schema para "sem print" (o Gemini não lida bem com string vazia no enum). */
export const NENHUM = 'nenhum';
export const MAX_PRINT_BYTES = 1_500_000;
/** Sem prints marcados, o roteiro usa no máximo estes. */
export const MAX_AUTO = 3;

export function validarPrint(p: { rotulo: string; descricao: string; mime: string; bytes: number }): string | null {
  const rotulo = p.rotulo.trim();
  if (!rotulo || rotulo.length > 40) return 'O rótulo precisa ter de 1 a 40 caracteres.';
  if (p.descricao.length > 300) return 'A descrição passa de 300 caracteres.';
  if (p.mime !== 'image/jpeg') return 'O print precisa chegar em JPEG.';
  if (!(p.bytes > 0) || p.bytes > MAX_PRINT_BYTES) return 'O print passa de 1,5 MB.';
  return null;
}

/** Ids que existem na galeria, na ordem, sem repetir. */
export function printsValidos(ids: unknown, galeria: { id: string }[]): string[] {
  if (!Array.isArray(ids)) return [];
  const existe = new Set(galeria.map((p) => p.id));
  return [...new Set(ids.filter((x): x is string => typeof x === 'string' && existe.has(x)))];
}

/** Um id ou '' por lâmina; marcados que o roteiro esqueceu entram nas vazias; sem marcados, até MAX_AUTO. */
export function completarTopicos(lista: unknown, n: number, galeria: { id: string }[], marcados: string[]): string[] {
  const existe = new Set(galeria.map((p) => p.id));
  const vistos = new Set<string>();
  const out = Array.from({ length: n }, (_, i) => {
    const id = Array.isArray(lista) ? lista[i] : undefined;
    if (typeof id !== 'string' || !existe.has(id) || vistos.has(id)) return '';
    if (!marcados.length && vistos.size >= MAX_AUTO) return '';
    vistos.add(id);
    return id;
  });
  for (const id of marcados.filter((m) => !vistos.has(m))) {
    const vazia = out.indexOf('');
    if (vazia < 0) break;
    out[vazia] = id;
  }
  return out;
}

/** Telas válidas do Reel, sem repetir; marcados esquecidos entram sem trecho; sem marcados, até MAX_AUTO. */
export function completarTelas(lista: unknown, galeria: { id: string }[], marcados: string[]): Tela[] {
  const validos = new Set(printsValidos(Array.isArray(lista) ? lista.map((t) => t?.print) : [], galeria));
  const out: Tela[] = [];
  for (const t of Array.isArray(lista) ? lista : []) {
    if (!validos.has(t?.print) || out.some((o) => o.print === t.print)) continue;
    out.push({ print: t.print, trecho: String(t.trecho ?? '').slice(0, 200) });
  }
  for (const id of marcados) if (!out.some((o) => o.print === id)) out.push({ print: id, trecho: '' });
  return marcados.length ? out : out.slice(0, MAX_AUTO);
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

/**
 * Print de cada cena do Reel (null = quadro do Omni). Cada trecho é procurado nas palavras do whisper (até 3 palavras,
 * sem acento e pontuação); a cena que contém esse instante recebe o print. Não achado, na abertura ou cena já ocupada:
 * próxima cena livre. Sobra de prints fica de fora.
 */
export function cenasComPrint(telas: Tela[], palavras: { texto: string; inicio: number }[], cenas: { inicio: number; fim: number }[]): (string | null)[] {
  const out: (string | null)[] = cenas.map(() => null);
  const ditas = palavras.map((p) => norm(p.texto));
  const sobra: string[] = [];
  for (const t of telas) {
    const busca = t.trecho.split(/\s+/).map(norm).filter(Boolean).slice(0, 3);
    const i = busca.length ? ditas.findIndex((_, k) => busca.every((b, j) => ditas[k + j] === b)) : -1;
    const instante = i >= 0 ? palavras[i]!.inicio : -1;
    const c = cenas.findIndex((x) => instante >= x.inicio && instante < x.fim);
    if (c >= 0 && out[c] === null) out[c] = t.print;
    else sobra.push(t.print);
  }
  for (const id of sobra) {
    const livre = out.indexOf(null);
    if (livre < 0) break;
    out[livre] = id;
  }
  return out;
}

/** Print que vai de referência para a capa feita pela IA. */
export function primeiroPrint(i: Pick<Item, 'printCapa' | 'printsTopicos' | 'telas'>): string | null {
  return i.printCapa || i.printsTopicos?.find(Boolean) || i.telas?.[0]?.print || null;
}

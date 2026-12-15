/** Peças de tela do painel (manual da marca em postAI/README.md). Puro: serve a Server e Client Components. */

import type { CSSProperties, ReactNode } from 'react';
import { ESTIMATIVA_POR_FORMATO, reais } from '@/lib/orcamento';
import { usePlano } from './Plano';
import { DESTINOS, type Destino, type Fila, type Formato, type Item } from '@/lib/tipos';

const ICONES = {
  home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  ok: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  cal: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  idea: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V16h8v-1.3A7 7 0 0 0 12 2z"/>',
  lib: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  cfg: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  check: '<path d="M5 12l4.5 4.5L19 7"/>',
  up: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  down: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  play: '<path d="M7 4v16l13-8z" fill="currentColor" stroke="none"/>',
} as const;
export type NomeIcone = keyof typeof ICONES;

export function Icone({ n, s = 18 }: { n: NomeIcone; s?: number }) {
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONES[n] }}
    />
  );
}

/**
 * Logotipo horizontal com ícone, igual a logo/svg/postai-horizontal-icone.svg (sem a margem do arquivo).
 * O nome segue a cor do texto: tinta no tema claro, branco no escuro. Mínimo da marca: 120 px de largura.
 */
export function Logo({ l = 132 }: { l?: number }) {
  return (
    <svg width={l} viewBox="0 30 463 120" role="img" aria-label="postAI" style={{ display: 'block' }}>
      <g transform="translate(0 30) scale(1.2)">
        <rect width="100" height="100" rx="23" fill="#2F6BFF" />
        <g transform="translate(-1 -1)" stroke="#fff" strokeLinecap="round" fill="none">
          <path d="M34 25 L34 80" strokeWidth="11" />
          <path d="M34 42 A17 17 0 1 1 55.4 58.42" strokeWidth="11" />
          <path d="M58.1 68.51 L44.77 61.27 L52.7 48.33 Z" fill="#fff" strokeWidth="2.4" strokeLinejoin="round" />
        </g>
      </g>
      <path
        fill="currentColor"
        d="M190.5 63.4Q197.4 63.4 203.0 66.9Q208.6 70.4 211.85000000000002 76.9Q215.10000000000002 83.4 215.10000000000002 92.0Q215.10000000000002 100.6 211.85000000000002 107.15Q208.6 113.7 203.0 117.25Q197.4 120.8 190.5 120.8Q184.7 120.8 180.25 118.4Q175.8 116.0 173.3 112.2V146.6H156.2V64.19999999999999H173.3V72.1Q175.8 68.19999999999999 180.2 65.8Q184.6 63.4 190.5 63.4ZM185.4 78.3Q180.3 78.3 176.75 82.0Q173.2 85.69999999999999 173.2 92.1Q173.2 98.5 176.75 102.2Q180.3 105.9 185.4 105.9Q190.5 105.9 194.1 102.15Q197.7 98.4 197.7 92.0Q197.7 85.6 194.14999999999998 81.94999999999999Q190.6 78.3 185.4 78.3Z M218.20000000000002 92.1Q218.20000000000002 83.5 222.0 76.95Q225.8 70.4 232.4 66.9Q239.0 63.4 247.20000000000002 63.4Q255.4 63.4 262.0 66.9Q268.6 70.4 272.4 76.95Q276.2 83.5 276.2 92.1Q276.2 100.7 272.35 107.25Q268.5 113.8 261.85 117.3Q255.20000000000002 120.8 247.0 120.8Q238.8 120.8 232.25 117.3Q225.70000000000002 113.8 221.95000000000002 107.3Q218.20000000000002 100.8 218.20000000000002 92.1ZM258.8 92.1Q258.8 85.4 255.45000000000002 81.8Q252.10000000000002 78.19999999999999 247.20000000000002 78.19999999999999Q242.20000000000002 78.19999999999999 238.90000000000003 81.75Q235.60000000000002 85.3 235.60000000000002 92.1Q235.60000000000002 98.8 238.85000000000002 102.4Q242.10000000000002 106.0 247.0 106.0Q251.9 106.0 255.35000000000002 102.4Q258.8 98.8 258.8 92.1Z M279.8 101.7H296.70000000000005Q297.0 104.6 299.4 106.4Q301.8 108.2 305.3 108.2Q308.5 108.2 310.25 106.95Q312.0 105.7 312.0 103.7Q312.0 101.3 309.5 100.15Q307.0 99.0 301.40000000000003 97.6Q295.40000000000003 96.2 291.40000000000003 94.65Q287.40000000000003 93.1 284.5 89.75Q281.6 86.4 281.6 80.69999999999999Q281.6 75.9 284.25 71.95Q286.90000000000003 68.0 292.05000000000007 65.7Q297.20000000000005 63.4 304.3 63.4Q314.8 63.4 320.85 68.6Q326.90000000000003 73.8 327.8 82.4H312.0Q311.6 79.5 309.45000000000005 77.8Q307.3 76.1 303.8 76.1Q300.8 76.1 299.20000000000005 77.25Q297.6 78.4 297.6 80.4Q297.6 82.8 300.15000000000003 84.0Q302.70000000000005 85.19999999999999 308.1 86.4Q314.3 88.0 318.20000000000005 89.55Q322.1 91.1 325.05 94.55Q328.0 98.0 328.1 103.8Q328.1 108.7 325.35 112.55000000000001Q322.6 116.4 317.45000000000005 118.6Q312.3 120.8 305.5 120.8Q298.20000000000005 120.8 292.5 118.3Q286.8 115.8 283.5 111.44999999999999Q280.20000000000005 107.1 279.8 101.7Z M367.20000000000005 105.5V120.0H358.50000000000006Q349.20000000000005 120.0 344.0 115.45Q338.8 110.9 338.8 100.6V78.4H332.00000000000006V64.19999999999999H338.8V50.599999999999994H355.90000000000003V64.19999999999999H367.1V78.4H355.90000000000003V100.8Q355.90000000000003 103.3 357.1 104.4Q358.3 105.5 361.1 105.5Z M417.9000000000001 107.6H391.70000000000005L387.50000000000006 120.0H369.6000000000001L395.00000000000006 49.8H414.80000000000007L440.20000000000005 120.0H422.1000000000001ZM413.50000000000006 94.4 404.80000000000007 68.69999999999999 396.20000000000005 94.4Z M462.50000000000006 49.8V120.0H445.40000000000003V49.8Z"
      />
    </svg>
  );
}

export const FMT: Record<Formato, { n: string; fila: Fila; est: number; c: string; cl: string }> = {
  imagem: { n: 'Post de imagem', fila: 'post', est: ESTIMATIVA_POR_FORMATO.imagem, c: 'var(--blue)', cl: 'c-brand' },
  carrossel: { n: 'Carrossel', fila: 'post', est: ESTIMATIVA_POR_FORMATO.carrossel, c: 'var(--blue)', cl: 'c-brand' },
  reel_hibrido: { n: 'Reel híbrido', fila: 'video', est: ESTIMATIVA_POR_FORMATO.reel_hibrido, c: 'var(--violet)', cl: 'c-vi' },
  reel_omni: { n: 'Reel Omni', fila: 'video', est: ESTIMATIVA_POR_FORMATO.reel_omni, c: 'var(--violet)', cl: 'c-vi' },
};

export const DN = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const NOME_DESTINO = { instagram: 'Instagram', youtube: 'YouTube Shorts', tiktok: 'TikTok (rascunho)' } as const;

/** "Publicar em" dos formulários de vídeo: qualquer combinação; destino sem conexão (`conectado[d] === false`) fica desativado. */
export function PublicarEm({ valor, onChange, conectado = {} }: { valor: Destino[]; onChange: (d: Destino[]) => void; conectado?: Partial<Record<Destino, boolean>> }) {
  // Só em Client Components. Cliente sem YouTube nem TikTok publica sempre no Instagram: não há o que escolher.
  const { tem } = usePlano();
  if (!tem('youtube') && !tem('tiktok')) return null;
  return (
    <fieldset style={{ border: 0, margin: 0, padding: 0, display: 'flex', gap: 16, flexWrap: 'wrap' }} className="small">
      <legend style={{ fontWeight: 600, marginBottom: 6 }}>Publicar em</legend>
      {DESTINOS.map((d) => (
        <label key={d} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            type="checkbox"
            checked={valor.includes(d)}
            disabled={conectado[d] === false}
            onChange={(e) => onChange(DESTINOS.filter((x) => (x === d ? e.target.checked : valor.includes(x))))}
          />
          {NOME_DESTINO[d]}
          {conectado[d] === false && <span className="xs mu">(conecte em Configurações)</span>}
        </label>
      ))}
    </fieldset>
  );
}

export const dinheiro = (n: number) => 'R$ ' + reais(n);
export const nf = (n: number | null | undefined) => (n == null ? '—' : String(n).replace('.', ','));

const FUSO = 'America/Sao_Paulo';
const partesSp = (iso: string) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
const SEMANA_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** "seg, 14/12 18:00" no horário de São Paulo. */
export function fdata(iso: string | null | undefined): string {
  if (!iso) return 'sem data';
  const p = partesSp(iso);
  return `${DN[SEMANA_EN.indexOf(p.weekday!)]!.toLowerCase()}, ${p.day}/${p.month} ${p.hour}:${p.minute}`;
}
/** "18:00" em SP. */
export const fhora = (iso: string) => {
  const p = partesSp(iso);
  return `${p.hour}:${p.minute}`;
};
/** "AAAA-MM-DDTHH:MM" em SP, para <input type=datetime-local>. */
export const paraCampoData = (iso: string) => {
  const p = partesSp(iso);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};
/** Valor de <input type=datetime-local> (hora de SP) → ISO. */
export function deCampoData(v: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const comoUtc = Date.parse(`${v}:00Z`);
  const p = partesSp(new Date(comoUtc).toISOString());
  const deslocamento = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!) - comoUtc;
  return new Date(comoUtc - deslocamento).toISOString();
}

export const titulo = (i: Pick<Item, 'tema' | 'tituloYoutube' | 'legenda' | 'formato'>) =>
  i.tema || i.tituloYoutube || i.legenda.split(/[.!?\n]/)[0]!.slice(0, 70).trim() || FMT[i.formato].n;

/** O que a etapa faz de fato em cada formato (ver ETAPAS em lib/pipeline.ts e os executores do processador). */
const passo = (f: Formato, etapa: string): string | undefined => {
  const omni = f === 'reel_omni' ? 'Gerando o vídeo' : 'Gerando a abertura em vídeo';
  return {
    roteiro: { imagem: 'Escrevendo a legenda', carrossel: 'Escrevendo os tópicos e a legenda', reel_hibrido: 'Escrevendo o roteiro', reel_omni: 'Escrevendo o roteiro' }[f],
    rubrica: 'Avaliando a qualidade',
    imagem: f === 'carrossel' ? 'Gerando a imagem da capa' : 'Gerando a imagem',
    laminas: 'Montando as lâminas',
    tts: 'Gravando a narração',
    omni_iniciar: omni,
    omni_aguardar: omni,
    render: 'Montando o vídeo',
    capa: 'Gerando a capa',
    pronto: 'Finalizando',
  }[etapa];
};

export type Grupo = 'pendente' | 'gerando' | 'aprovado' | 'agendado' | 'publicado' | 'erro';

/** Situação do item como o mockup mostra: rótulo, cor do chip e grupo (filtro da Aprovações). */
export function situacao(i: Pick<Item, 'status' | 'etapa' | 'agendadoPara' | 'formato'>): { rotulo: string; cl: string; grupo: Grupo; gerando?: true } {
  switch (i.status) {
    case 'RASCUNHO':
      return { rotulo: 'Na fila de geração', cl: 'c-brand', grupo: 'gerando', gerando: true };
    case 'GERANDO':
    case 'REFAZER':
      return { rotulo: (i.etapa && passo(i.formato, i.etapa)) || (i.status === 'REFAZER' ? 'Refazendo' : 'Gerando'), cl: 'c-brand', grupo: 'gerando', gerando: true };
    case 'PENDENTE_APROVACAO':
      return { rotulo: 'Aguardando aprovação', cl: 'c-warn', grupo: 'pendente' };
    case 'AGENDADO':
      return i.agendadoPara ? { rotulo: `Agendado · ${fdata(i.agendadoPara)}`, cl: 'c-brand', grupo: 'agendado' } : { rotulo: 'Aprovado · sem data', cl: 'c-ok', grupo: 'aprovado' };
    case 'APROVADO':
    case 'PUBLICANDO':
      return { rotulo: 'Publicando agora', cl: 'c-brand', grupo: 'aprovado' };
    case 'PUBLICADO':
      return { rotulo: 'Publicado', cl: 'c-ok', grupo: 'publicado' };
    case 'DESCARTADO':
      return { rotulo: 'Descartado (férias)', cl: '', grupo: 'erro' };
    default:
      return { rotulo: 'Com erro', cl: 'c-bad', grupo: 'erro' };
  }
}

export const ChipFormato = ({ f }: { f: Formato }) => <span className={`chip ${FMT[f].cl}`}>{FMT[f].n}</span>;
export function ChipStatus({ i }: { i: Pick<Item, 'status' | 'etapa' | 'agendadoPara' | 'formato'> }) {
  const s = situacao(i);
  return (
    <span className={`chip ${s.cl}`}>
      {s.gerando && <span className="spin" />}
      {s.rotulo}
    </span>
  );
}
export const ChipNota = ({ nota }: { nota: number | null }) => (nota != null ? <span className={`chip ${nota >= 7 ? 'c-ok' : 'c-bad'}`}>Nota {nf(nota)}</span> : null);
export const ChipCusto = ({ custo }: { custo?: number }) => (custo ? <span className="chip c-mu">{dinheiro(custo)}</span> : null);

/** Miniatura: imagem, vídeo (1º quadro) ou o nome do formato. */
export function Miniatura({ url, video, w, h, gerando, nome }: { url?: string | null; video?: boolean; w: number; h: number; gerando?: boolean; nome: string }) {
  const style: CSSProperties = { width: w, height: h };
  if (url && video) return <video className="th" src={`${url}#t=0.5`} preload="metadata" muted playsInline style={style} aria-hidden="true" />;
  // eslint-disable-next-line @next/next/no-img-element -- link assinado do R2, sem otimizador
  if (url) return <img className="th" src={url} alt="" style={style} loading="lazy" />;
  return (
    <div className="th" style={{ ...style, border: '1px dashed var(--ln)' }}>
      {gerando ? <span className="spin" style={{ color: 'var(--bi)' }} /> : w < 50 ? <Icone n="lib" s={16} /> : nome}
    </div>
  );
}

export function Cabecalho({ titulo: t, sub, children }: { titulo: string; sub: ReactNode; children?: ReactNode }) {
  return (
    <header className="hd">
      <div>
        <span className="small mu">{sub}</span>
        <h1>{t}</h1>
      </div>
      {children}
    </header>
  );
}

export function Erro({ erro }: { erro?: string }) {
  if (!erro) return null;
  return (
    <p role="alert" className="small" style={{ margin: 0, padding: '12px 16px', borderRadius: 12, background: 'var(--bads)', color: 'var(--bad)', fontWeight: 500 }}>
      {erro}
    </p>
  );
}

'use client';

/** Casca do mockup: menu lateral (desktop), barra inferior (celular), "Mais", busca Ctrl K, tema e "Gerar agora". */

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { ESTIMATIVA_CAPA } from '@/lib/orcamento';
import type { Recurso } from '@/lib/clientes';
import type { Destino, Formato } from '@/lib/tipos';
import { estadoGeracao, gerarAgora } from './acoes';
import { sairDoVerComo, trocarMarca } from './acoesConta';
import { encerrarFerias } from './acoesFerias';
import { SeletorPrints, type PrintResumo } from './SeletorPrints';
import { avisar } from './Avisos';
import { Sair } from '../Sair';
import { Modal } from './Modal';
import { SoCusto, usePlano } from './Plano';
import { BotaoSino, Sino } from './Sino';
import { FMT, Icone, Logo, PublicarEm, dinheiro, type NomeIcone } from './ui';

export const TELAS = [
  ['/', 'Início', 'home'],
  ['/aprovacoes', 'Aprovações', 'ok'],
  ['/calendario', 'Calendário', 'cal'],
  ['/ideias', 'Ideias e remix', 'idea'],
  ['/biblioteca', 'Biblioteca', 'lib'],
  ['/resultados', 'Resultados', 'chart'],
  ['/piloto', 'Piloto automático', 'bolt'],
  ['/agendas', 'Agendas e férias', 'clock'],
  ['/custos', 'Custos', 'coin'],
  ['/configuracoes', 'Configurações', 'cfg'],
  ['/comentarios', 'Comentários', 'chat'],
  ['/experimentos', 'Experimentos', 'spark'],
  ['/uso', 'Uso do plano', 'coin'],
  ['/marcas', 'Marcas', 'lib'],
  ['/conversas', 'Conversas', 'chat'],
  ['/anuncios', 'Anúncios', 'up'],
] as const satisfies readonly (readonly [string, string, NomeIcone])[];

/** Grupos do menu lateral (índices de TELAS). */
const GRUPOS: [string, number[]][] = [
  ['Visão geral', [0, 1, 2]],
  ['Conteúdo', [3, 4]],
  ['Desempenho', [5, 11, 15]],
  ['Engajamento', [10, 14]],
  ['Automação', [6, 7, 8]],
  ['Sistema', [12, 13, 9]],
];
/** Telas que nem todo tipo de cliente tem. */
const RECURSO: Record<string, Recurso> = { '/piloto': 'piloto', '/custos': 'custos', '/experimentos': 'experimentos', '/uso': 'uso', '/marcas': 'marcas', '/conversas': 'conversas', '/anuncios': 'anuncios' };
function useTelas() {
  const { tem } = usePlano();
  return (i: number) => {
    const r = RECURSO[TELAS[i]![0]];
    return !r || tem(r);
  };
}
/** Telas que no celular ficam no "Mais". */
const NO_MAIS = [3, 4, 5, 11, 15, 14, 6, 7, 8, 12, 13, 9];

export interface DadosCasca {
  pendentes: number;
  pendenciaConfig: boolean;
  gasto: number;
  teto: number;
  mesNome: string;
  disponivel: number;
  email: string;
  itens: { codigo: number; titulo: string }[];
  /** `pauta`: títulos das próximas ideias, em ordem. */
  temas: { id: string; tema: string; fila: string; pauta: string[] }[];
  youtube: boolean;
  tiktok: boolean;
  prints: PrintResumo[];
  /** Assinatura dos itens e pautas em geração ('' = nada gerando); ver `assinaturaGeracao`. */
  geracao: string;
  /** Notificações não lidas (sino). */
  naoLidas: number;
  /** Comentários esperando você. */
  comentarios: number;
  /** Posts e Reels do mês, para quem tem limite do plano; `null` = canal dark. */
  uso: { post: number; video: number; posts: number; reels: number } | null;
  /** Marcas do cliente (a agência troca no topo) e a que está aberta. */
  marcas: { id: string; nome: string }[];
  marca: string;
  /** Nome do cliente que o admin está vendo, só para leitura. */
  verComo: string | null;
  /** Mostra o link do /admin (a conta do dono; a página confere de novo). */
  admin: boolean;
  /** Férias ativas (faixa em todas as telas). */
  ferias: { inicio: string; fim: string; encerrando: boolean } | null;
}

/** Faixa "Modo férias até dd/mm" com Encerrar agora. */
function FaixaFerias({ f }: { f: NonNullable<DadosCasca['ferias']> }) {
  const [pendente, setPendente] = useState(false);
  const br = (d: string) => d.split('-').reverse().slice(0, 2).join('/');
  return (
    <div role="status" className="small" style={{ position: 'sticky', top: 0, zIndex: 40, display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'center', padding: '6px 12px', background: 'var(--vis)', color: 'var(--vi)' }}>
      <b>{f.encerrando ? 'Encerrando as férias…' : `Modo férias de ${br(f.inicio)} até ${br(f.fim)}`}</b>
      <Link href="/agendas?aba=ferias">Ver</Link>
      {!f.encerrando && (
        <button type="button" className="btn2 sm" disabled={pendente} onClick={async () => (setPendente(true), avisar(await encerrarFerias()), setPendente(false))}>
          Encerrar agora
        </button>
      )}
    </div>
  );
}

/** Faixa do admin vendo como o cliente: nada grava. */
function FaixaVerComo({ nome }: { nome: string }) {
  return (
    <div role="status" className="small" style={{ position: 'sticky', top: 0, zIndex: 41, display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', padding: '6px 12px', background: 'var(--was)', color: 'var(--wa)' }}>
      <b>Vendo como {nome} · só leitura</b>
      <form action={sairDoVerComo}>
        <button className="btn2 sm">Voltar ao admin</button>
      </form>
    </div>
  );
}

/** Troca de marca da agência. */
function TrocaMarca({ d }: { d: DadosCasca }) {
  const [trocando, setTrocando] = useState(false);
  if (d.marcas.length < 2) return null;
  return (
    <label className="f" style={{ padding: '0 6px' }}>
      <span className="xs mu">Marca</span>
      <select value={d.marca} disabled={trocando} onChange={(e) => (setTrocando(true), void trocarMarca(e.target.value).finally(() => setTrocando(false)))}>
        {d.marcas.map((m) => (
          <option key={m.id} value={m.id}>
            {m.nome}
          </option>
        ))}
      </select>
    </label>
  );
}

function UsoDoPlano({ u, mes }: { u: NonNullable<DadosCasca['uso']>; mes: string }) {
  const total = u.posts + u.reels;
  return (
    <Link href="/uso" style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 12, background: 'var(--sf2)', color: 'inherit', textDecoration: 'none' }}>
      <span className="xs mu">Uso de {mes}</span>
      <b>
        {u.post + u.video} de {total} posts
      </b>
      <div className="bar" style={{ height: 6 }}>
        <i style={{ width: `${total ? Math.min(100, ((u.post + u.video) / total) * 100) : 0}%` }} />
      </div>
    </Link>
  );
}

const abrir = (nome: string, detail?: unknown) => window.dispatchEvent(new CustomEvent(nome, { detail }));

/** Botão "Gerar agora" (abre o modal da casca, com formato já marcado se vier). */
export function BotaoGerar({ formato, classe = 'btn', children }: { formato?: Formato; classe?: string; children?: ReactNode }) {
  return (
    <button type="button" className={classe} onClick={() => abrir('kina:gerar', formato)}>
      {children ?? (
        <>
          <Icone n="plus" s={16} />
          Gerar agora
        </>
      )}
    </button>
  );
}

export function BotaoBusca() {
  return (
    <button type="button" className="btn2" onClick={() => abrir('kina:busca')} style={{ width: 260, maxWidth: '100%', justifyContent: 'flex-start', color: 'var(--mu)' }}>
      <Icone n="search" s={16} />
      <span style={{ flex: 1, textAlign: 'left' }}>Buscar</span>
      <span className="kbd">Ctrl K</span>
    </button>
  );
}

function useTema(): [boolean, () => void] {
  const [escuro, setEscuro] = useState(false);
  useEffect(() => {
    const t = document.documentElement.dataset.theme;
    setEscuro(t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
  }, []);
  return [
    escuro,
    () => {
      const novo = escuro ? 'light' : 'dark';
      document.documentElement.dataset.theme = novo;
      document.cookie = `postai-tema=${novo}; path=/; max-age=31536000; samesite=lax`;
      setEscuro(!escuro);
    },
  ];
}

export function Casca({ d, children }: { d: DadosCasca; children: ReactNode }) {
  const pathname = usePathname();
  const [escuro, alternarTema] = useTema();
  const [mais, setMais] = useState(false);
  const [busca, setBusca] = useState(false);
  const [gerar, setGerar] = useState<Formato | null>(null);
  const temTela = useTelas();
  const ativa = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));
  const p = d.teto ? d.gasto / d.teto : 0;

  useEffect(() => {
    const g = (e: Event) => setGerar(((e as CustomEvent).detail as Formato | undefined) ?? 'imagem');
    const b = () => setBusca(true);
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setBusca(true);
      }
    };
    window.addEventListener('kina:gerar', g);
    window.addEventListener('kina:busca', b);
    document.addEventListener('keydown', k);
    return () => {
      window.removeEventListener('kina:gerar', g);
      window.removeEventListener('kina:busca', b);
      document.removeEventListener('keydown', k);
    };
  }, []);

  useEffect(() => setMais(false), [pathname]);

  // Enquanto algo gera, confere o estado a cada 5 s (aba visível) e recarrega a tela quando mudar.
  // Uma consulta por vez: o Next põe as Server Actions em fila e só atualiza a tela quando ela esvazia.
  const router = useRouter();
  useEffect(() => {
    if (!d.geracao) return;
    let consultando = false;
    const t = setInterval(async () => {
      if (consultando || document.visibilityState !== 'visible') return;
      consultando = true;
      try {
        if ((await estadoGeracao()) !== d.geracao) router.refresh();
      } finally {
        consultando = false;
      }
    }, 5000);
    return () => clearInterval(t);
  }, [d.geracao, router]);

  const L = ([href, nome, icone]: (typeof TELAS)[number], extra?: ReactNode) => (
    <Link key={href} className={`nv${ativa(href) ? ' on' : ''}`} href={href}>
      <Icone n={icone} />
      {nome}
      {extra}
    </Link>
  );
  const badge = d.pendentes ? <span className="bdg">{d.pendentes}</span> : null;
  const bdgCom = d.comentarios ? <span className="bdg">{d.comentarios > 99 ? '99+' : d.comentarios}</span> : null;
  const B = (i: number, rotulo: string, extra?: ReactNode) => {
    const [href, , icone] = TELAS[i]!;
    return (
      <Link key={href} href={href} className={ativa(href) ? 'on' : ''}>
        <Icone n={icone} s={22} />
        {rotulo}
        {extra}
      </Link>
    );
  };

  return (
    <>
      <div className="app">
        <aside id="side" aria-label="Menu principal">
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <Link className="logo" href="/">
              <Logo />
            </Link>
            <BotaoSino naoLidas={d.naoLidas} />
          </div>
          <TrocaMarca d={d} />
          {GRUPOS.map(([nome, todas]) => [nome, todas.filter(temTela)] as const).filter(([, idx]) => idx.length).map(([nome, idx]) => (
            <div key={nome} className="grp">
              <span>{nome}</span>
              {idx.map((i) => L(TELAS[i]!, i === 1 ? badge : i === 10 ? bdgCom : i === 9 && d.pendenciaConfig ? <span className="dot" aria-label="Pendências" /> : null))}
            </div>
          ))}
          {d.uso ? (
            <UsoDoPlano u={d.uso} mes={d.mesNome} />
          ) : (
            <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 12, background: 'var(--sf2)' }}>
              <div className="xs mu" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Gasto de {d.mesNome}</span>
                <span>{Math.round(p * 100)}%</span>
              </div>
              <div style={{ fontWeight: 600 }}>
                {dinheiro(d.gasto)}{' '}
                <span className="mu" style={{ fontWeight: 400 }}>
                  de {dinheiro(d.teto).replace('R$ ', '')}
                </span>
              </div>
              <div className="bar" style={{ height: 6 }}>
                <i style={{ width: `${Math.min(100, p * 100)}%` }} />
              </div>
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="btn2 sm" onClick={alternarTema} style={{ flex: 1 }}>
              <Icone n={escuro ? 'sun' : 'moon'} s={16} />
              {escuro ? 'Tema claro' : 'Tema escuro'}
            </button>
            <Sair />
          </div>
          <div className="xs mu" style={{ padding: '0 6px' }}>
            {d.email}
            {d.admin && (
              <>
                {' · '}
                <Link href="/admin">Admin</Link>
              </>
            )}
          </div>
        </aside>
        {d.ferias || d.verComo ? (
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            {d.verComo && <FaixaVerComo nome={d.verComo} />}
            {d.ferias && <FaixaFerias f={d.ferias} />}
            {children}
          </div>
        ) : (
          children
        )}
      </div>

      <nav id="bottom" aria-label="Menu">
        {B(0, 'Início')}
        {B(1, 'Aprovar', badge)}
        {B(2, 'Agenda')}
        {B(10, 'Comentários', bdgCom)}
        <button type="button" onClick={() => setMais(true)} className={NO_MAIS.some((i) => ativa(TELAS[i]![0])) ? 'on' : ''}>
          <Icone n="more" s={22} />
          Mais
          {d.naoLidas > 0 && <span className="bdg">{d.naoLidas > 99 ? '99+' : d.naoLidas}</span>}
        </button>
      </nav>

      <Modal aberto={mais} onFechar={() => setMais(false)} rotulo="Mais">
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <h2>Mais</h2>
          <button type="button" className="btn2 ico" onClick={() => setMais(false)} style={{ marginLeft: 'auto' }} aria-label="Fechar">
            <Icone n="x" />
          </button>
        </div>
        <button type="button" className="nv" onClick={() => (setMais(false), abrir('kina:sino'))}>
          <Icone n="bell" />
          Notificações
          {d.naoLidas > 0 && <span className="bdg">{d.naoLidas}</span>}
        </button>
        <TrocaMarca d={d} />
        {NO_MAIS.filter(temTela).map((i) => L(TELAS[i]!))}
        {d.admin && (
          <Link className="nv" href="/admin">
            <Icone n="lock" />
            Admin
          </Link>
        )}
        <button type="button" className="btn2" onClick={alternarTema}>
          <Icone n={escuro ? 'sun' : 'moon'} s={16} />
          {escuro ? 'Tema claro' : 'Tema escuro'}
        </button>
        <Sair className="btn2">Sair ({d.email})</Sair>
      </Modal>

      <Sino />
      <Busca aberto={busca} onFechar={() => setBusca(false)} d={d} />
      <GerarAgora formato={gerar} onFechar={() => setGerar(null)} d={d} />
    </>
  );
}

function Busca({ aberto, onFechar, d }: { aberto: boolean; onFechar: () => void; d: DadosCasca }) {
  const [q, setQ] = useState('');
  const temTela = useTelas();
  const router = useRouter();
  const v = q.toLowerCase().trim();
  const res = [
    ...TELAS.filter((_, i) => temTela(i)).filter(([, l]) => !v || l.toLowerCase().includes(v)).map(([href, l]) => ({ l: 'Tela · ' + l, href })),
    ...d.itens.filter((i) => v && `${i.titulo} #${i.codigo}`.toLowerCase().includes(v)).map((i) => ({ l: `#${i.codigo} · ${i.titulo}`, href: `/aprovacoes?item=${i.codigo}` })),
    ...d.temas.filter((t) => v && t.tema.toLowerCase().includes(v)).map((t) => ({ l: 'Tema · ' + t.tema, href: `/ideias/${t.id}` })),
  ].slice(0, 9);
  const fechar = () => {
    setQ('');
    onFechar();
  };
  return (
    <Modal aberto={aberto} onFechar={fechar} rotulo="Buscar">
      <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Icone n="search" />
        <input
          type="search"
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && res[0]) {
              router.push(res[0].href);
              fechar();
            }
          }}
          placeholder="Buscar itens, temas e telas"
          aria-label="Buscar"
        />
      </label>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {res.length ? (
          res.map((r) => (
            <Link key={r.l} className="nv" href={r.href} onClick={fechar}>
              {r.l}
            </Link>
          ))
        ) : (
          <span className="small mu" style={{ padding: 8 }}>
            Nada encontrado.
          </span>
        )}
      </div>
      <span className="xs mu">Enter abre o primeiro resultado · Esc fecha</span>
    </Modal>
  );
}

function GerarAgora({ formato, onFechar, d }: { formato: Formato | null; onFechar: () => void; d: DadosCasca }) {
  const { tem, formatos } = usePlano();
  const [f, setF] = useState<Formato>('imagem');
  const [tema, setTema] = useState('');
  const [assunto, setAssunto] = useState('');
  const [ideia, setIdeia] = useState('');
  const [destinos, setDestinos] = useState<Destino[]>(['instagram']);
  const [prints, setPrints] = useState<string[]>([]);
  const [capaIa, setCapaIa] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const router = useRouter();
  useEffect(() => {
    if (formato) {
      setF(formato);
      setTema('');
      setAssunto('');
      setIdeia('');
      setPrints([]);
      setCapaIa(false);
    }
  }, [formato]);
  const video = FMT[f].fila === 'video';
  const pauta = d.temas.find((t) => t.id === tema)?.pauta ?? [];

  async function gerar() {
    if (tema === '__livre' && !assunto.trim()) return;
    setEnviando(true);
    const r = await gerarAgora({
      formato: f,
      temaId: tema === '__livre' ? '' : tema,
      assunto: tema === '__livre' ? assunto : '',
      ideia: pauta.length ? ideia || pauta[0] : undefined,
      destinos: video ? destinos : ['instagram'],
      prints: f === 'reel_omni' ? [] : prints,
      capaIa: video && capaIa,
    });
    setEnviando(false);
    if (avisar(r, r.ok ? { label: 'Ver', fn: () => router.push(`/aprovacoes?item=${r.codigo}`) } : {})) onFechar();
  }

  return (
    <Modal aberto={formato !== null} onFechar={onFechar} rotulo="Gerar agora">
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <h2>Gerar agora</h2>
        <button type="button" className="btn2 ico" onClick={onFechar} style={{ marginLeft: 'auto' }} aria-label="Fechar">
          <Icone n="x" />
        </button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <b className="small">Formato</b>
        <div className="seg" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
          {formatos.map((k) => (
            <button key={k} type="button" className={k === f ? 'on' : ''} onClick={() => setF(k)} aria-pressed={k === f}>
              {FMT[k].n}
              <SoCusto>
                <br />
                <span className="xs mu">≈ {dinheiro(FMT[k].est)}</span>
              </SoCusto>
            </button>
          ))}
        </div>
      </div>
      <label className="f">
        Tema
        <select
          value={tema}
          onChange={(e) => {
            setTema(e.target.value);
            setIdeia('');
          }}
        >
          <option value="">A IA escolhe pelos temas e prioridade</option>
          {d.temas
            .filter((t) => t.fila === FMT[f].fila)
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.tema}
              </option>
            ))}
          <option value="__livre">Escrever um assunto…</option>
        </select>
      </label>
      {pauta.length > 0 && (
        <label className="f">
          Ideia da pauta
          <select value={ideia || pauta[0]} onChange={(e) => setIdeia(e.target.value)}>
            {pauta.map((t, k) => (
              <option key={t} value={t}>
                {k === 0 ? `Próxima: ${t}` : t}
              </option>
            ))}
          </select>
        </label>
      )}
      {tema === '__livre' && <input type="text" autoFocus value={assunto} onChange={(e) => setAssunto(e.target.value)} placeholder="Assunto do item" aria-label="Assunto do item" maxLength={200} />}
      {tem('prints') && f !== 'reel_omni' && <SeletorPrints prints={d.prints} valor={prints} onChange={setPrints} />}
      {video && <PublicarEm valor={destinos} onChange={setDestinos} conectado={{ youtube: d.youtube, tiktok: d.tiktok }} />}
      {video && (
        <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <input type="checkbox" checked={capaIa} onChange={(e) => setCapaIa(e.target.checked)} />
          Capa personalizada com IA<SoCusto> (Reel e thumbnail do Short) · ≈ {dinheiro(ESTIMATIVA_CAPA)}</SoCusto>
        </label>
      )}
      <div className="small mu">
        {d.uso ? (
          <>
            {video ? 'Reels' : 'Posts'} do plano neste mês: <b style={{ color: 'var(--tx)' }}>{video ? `${d.uso.video} de ${d.uso.reels}` : `${d.uso.post} de ${d.uso.posts}`}</b>
          </>
        ) : (
          <>
            Disponível antes da pausa: <b style={{ color: 'var(--tx)' }}>{dinheiro(d.disponivel)}</b>
          </>
        )}
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="btn2" onClick={onFechar}>
          Cancelar
        </button>
        <button type="button" className="btn" onClick={gerar} disabled={enviando || (video && !destinos.length)}>
          {enviando && <span className="spin" />}
          Gerar
        </button>
      </div>
    </Modal>
  );
}

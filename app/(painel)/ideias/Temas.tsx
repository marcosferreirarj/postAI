'use client';

/** Aba Temas: novo tema (com "Gerar pauta com IA") e a lista, cada um com a pauta e o link para a fila do tema. */

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useState, useTransition } from 'react';
import { ESTIMATIVA_PAUTA, IDEIAS_POR_PAUTA } from '@/lib/pauta';
import { destinosDe, type Destino, type Formato, type Tema } from '@/lib/tipos';
import { SeletorPrints, type PrintResumo } from '../SeletorPrints';
import { MAX_SERIE } from '@/lib/capa';
import { analisarReferencia, criarTema, excluirTema, gerarAgora, gerarPauta, restaurarTema } from '../acoes';
import { juntarBriefing } from '@/lib/referencia';
import { AnexoReferencia, custoReferencia, montarReferencia } from './AnexoReferencia';
import { avisar } from '../Avisos';
import { SoCusto, usePlano } from '../Plano';
import { FMT, Icone, NOME_DESTINO, PublicarEm, dinheiro } from '../ui';

export function Temas({ temas, gerando, conectado, prints }: { temas: Tema[]; /** Ids dos temas com a pauta em geração no servidor. */ gerando: string[]; conectado: Partial<Record<Destino, boolean>>; prints: PrintResumo[] }) {
  const router = useRouter();
  const { tem, formatos } = usePlano();
  const [emTransicao, iniciar] = useTransition();
  const [novo, setNovo] = useState({ tema: '', briefing: '', formato: 'imagem' as Formato, prioridade: 3, destinos: ['instagram'] as Destino[], prints: [] as string[], pauta: true, serie: '' });
  const [gerandoPauta, setGerandoPauta] = useState('');
  const [pautaDoNovo, setPautaDoNovo] = useState('');
  const pendente = emTransicao || !!gerandoPauta || !!pautaDoNovo;
  const [referencia, setReferencia] = useState<File | null>(null);
  const [analisando, setAnalisando] = useState(false);
  const video = FMT[novo.formato].fila === 'video';
  const ver = (codigo: number) => ({ label: 'Ver', fn: () => router.push(`/aprovacoes?item=${codigo}`) });

  // O tema só é preenchido vazio e a análise entra depois do briefing já escrito: nada do que o dono digitou se perde.
  // `setAnalisando(true)` fora da transição: dentro dela o React só mostra no fim, e o "Analisando…" nunca apareceria.
  const analisar = (f: File) => {
    setAnalisando(true);
    iniciar(async () => {
      try {
        const r = await analisarReferencia(await montarReferencia(f));
        if (!avisar(r) || !r.ok) return;
        setNovo((n) => ({ ...n, tema: n.tema.trim() ? n.tema : r.tema, briefing: juntarBriefing(n.briefing, r.briefing), formato: r.formato }));
        setReferencia(null);
      } catch (e) {
        avisar({ ok: false, erro: e instanceof Error ? e.message : String(e) });
      } finally {
        setAnalisando(false);
      }
    });
  };

  // Fora da transição: dentro dela o "Gerando…" só apareceria no fim, e os links do painel ficariam presos até lá.
  const pedirPauta = async (id: string) => {
    setGerandoPauta(id);
    try {
      avisar(await gerarPauta(id), { label: 'Abrir pauta', fn: () => router.push(`/ideias/${id}`) });
    } catch (e) {
      avisar({ ok: false, erro: e instanceof Error ? e.message : String(e) });
    } finally {
      setGerandoPauta('');
    }
  };

  // A pauta do tema novo só é pedida com ele já na lista: o Next só atualiza a tela quando a fila de
  // Server Actions esvazia, e pedir logo após criar escondia o tema até a IA terminar.
  const novoNaLista = !!pautaDoNovo && temas.some((t) => t.id === pautaDoNovo);
  const pedirPautaDoNovo = useEffectEvent(() => {
    setPautaDoNovo('');
    void pedirPauta(pautaDoNovo);
  });
  useEffect(() => {
    if (novoNaLista) pedirPautaDoNovo();
  }, [novoNaLista]);

  return (
    <div className="row">
      <section className="card pad" style={{ flex: '2 1 520px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2>Temas ({temas.length})</h2>
        {temas.length ? (
          temas.map((t) => {
            const pauta = t.pauta ?? [];
            const gerandoEste = gerandoPauta === t.id || gerando.includes(t.id);
            return (
              <div key={t.id} className="it" style={{ padding: 12, flexWrap: 'wrap', opacity: t.ativo ? 1 : 0.6 }}>
                <div style={{ flex: '1 1 220px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <Link href={`/ideias/${t.id}`} className="small" style={{ fontWeight: 700 }}>
                    {t.tema}
                  </Link>
                  <span className="xs mu">
                    {FMT[t.formatoPadrao].n} · prioridade {t.prioridade}
                    {destinosDe(t).join() !== 'instagram' ? ` · ${destinosDe(t).map((d) => NOME_DESTINO[d]).join(' + ')}` : ''}
                  </span>
                  <span className="xs" style={{ color: pauta.length ? 'var(--tx)' : 'var(--mu)' }}>
                    {pauta.length ? `${pauta.length} ${pauta.length === 1 ? 'ideia' : 'ideias'} na pauta · próxima: ${pauta[0]!.titulo}` : 'Pauta vazia: sai no modo livre'}
                  </span>
                </div>
                <button type="button" className="btn2 sm" disabled={pendente || gerandoEste} onClick={() => pedirPauta(t.id)} title={tem('custos') ? `≈ ${dinheiro(ESTIMATIVA_PAUTA)}` : undefined}>
                  {gerandoEste ? (
                    <>
                      <span className="spin" />
                      Gerando pauta…
                    </>
                  ) : (
                    <>
                      <Icone n="spark" s={15} />
                      {pauta.length ? `+${IDEIAS_POR_PAUTA} ideias` : 'Gerar pauta'}
                    </>
                  )}
                </button>
                <Link href={`/ideias/${t.id}`} className="btn2 sm">
                  Ver fila
                </Link>
                <button
                  type="button"
                  className="btn2 sm"
                  disabled={pendente}
                  onClick={() =>
                    iniciar(async () => {
                      const r = await gerarAgora({ formato: t.formatoPadrao, temaId: t.id, assunto: '', destinos: destinosDe(t) });
                      avisar(r, r.ok ? ver(r.codigo) : {});
                    })
                  }
                >
                  Gerar
                </button>
                <button
                  type="button"
                  className="btn2 sm ico"
                  style={{ width: 34 }}
                  aria-label={`Apagar tema ${t.tema}`}
                  disabled={pendente}
                  onClick={() =>
                    iniciar(async () => {
                      const r = await excluirTema(t.id);
                      if (r.ok && r.tema) {
                        const tema = r.tema;
                        avisar({ ok: true, msg: 'Tema apagado.' }, { label: 'Desfazer', fn: () => iniciar(async () => void avisar(await restaurarTema(tema))) });
                      }
                    })
                  }
                >
                  <Icone n="x" s={15} />
                </button>
              </div>
            );
          })
        ) : (
          <p className="small mu" style={{ margin: 0 }}>
            As agendas sorteiam entre os temas pela prioridade e seguem a pauta de cada um. Crie um ao lado ou transforme uma ideia da aba Ideias.
          </p>
        )}
      </section>
      <form
        className="card pad"
        style={{ flex: '1 1 320px', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 14, alignSelf: 'flex-start' }}
        onSubmit={(e) => {
          e.preventDefault();
          iniciar(async () => {
            const r = await criarTema({ tema: novo.tema, briefing: novo.briefing, formato: novo.formato, prioridade: novo.prioridade, destinos: video ? novo.destinos : ['instagram'], prints: novo.formato === 'reel_omni' ? [] : novo.prints, serie: video ? novo.serie : '' });
            if (!avisar(r)) return;
            setNovo({ ...novo, tema: '', briefing: '', prints: [], serie: '' });
            if (novo.pauta && r.ok && r.id) setPautaDoNovo(r.id);
          });
        }}
      >
        <h2>Novo tema</h2>
        <AnexoReferencia arquivo={referencia} onChange={setReferencia} />
        {referencia && (
          <button type="button" className="btn2" disabled={pendente} onClick={() => analisar(referencia)}>
            {analisando ? (
              <>
                <span className="spin" />
                Analisando…
              </>
            ) : (
              `Analisar referência${tem('custos') ? ` · ≈ ${dinheiro(custoReferencia(referencia))}` : ''}`
            )}
          </button>
        )}
        <label className="f">
          Tema
          <input type="text" required maxLength={200} value={novo.tema} onChange={(e) => setNovo({ ...novo, tema: e.target.value })} placeholder="Ex.: Rotina de sono no verão" />
        </label>
        <label className="f">
          <span>
            Briefing{' '}
            <span className="mu" style={{ fontWeight: 400 }}>
              opcional: público, oferta, datas, o que evitar
            </span>
          </span>
          <textarea rows={3} maxLength={2000} value={novo.briefing} onChange={(e) => setNovo({ ...novo, briefing: e.target.value })} />
        </label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <b className="small">Formato</b>
          <div className="seg" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
            {formatos.map((k) => (
              <button key={k} type="button" className={novo.formato === k ? 'on' : ''} aria-pressed={novo.formato === k} onClick={() => setNovo({ ...novo, formato: k })}>
                {FMT[k].n}
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <b className="small">Prioridade</b>
          <div className="seg" style={{ gridTemplateColumns: 'repeat(5,minmax(0,1fr))' }}>
            {[1, 2, 3, 4, 5].map((p) => (
              <button key={p} type="button" className={novo.prioridade === p ? 'on' : ''} aria-pressed={novo.prioridade === p} onClick={() => setNovo({ ...novo, prioridade: p })}>
                {p}
              </button>
            ))}
          </div>
        </div>
        {tem('prints') && novo.formato !== 'reel_omni' && <SeletorPrints prints={prints} valor={novo.prints} onChange={(v) => setNovo({ ...novo, prints: v })} />}
        {video && (
          <label className="f">
            <span>
              Série{' '}
              <span className="mu" style={{ fontWeight: 400 }}>
                opcional: selo nos 3 primeiros segundos e na capa, ex.: Dica rápida #1
              </span>
            </span>
            <input type="text" maxLength={MAX_SERIE} value={novo.serie} onChange={(e) => setNovo({ ...novo, serie: e.target.value })} placeholder="Ex.: Dica rápida" />
          </label>
        )}
        {video && <PublicarEm valor={novo.destinos} onChange={(d) => setNovo({ ...novo, destinos: d })} conectado={conectado} />}
        <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <input type="checkbox" checked={novo.pauta} onChange={(e) => setNovo({ ...novo, pauta: e.target.checked })} />
          Gerar pauta com IA ({IDEIAS_POR_PAUTA} ideias)<SoCusto> · ≈ {dinheiro(ESTIMATIVA_PAUTA)}</SoCusto>
        </label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="xs mu" style={{ flex: 1 }}>
            <SoCusto>Reserva por item: {dinheiro(FMT[novo.formato].est)}</SoCusto>
          </span>
          <button className="btn" disabled={pendente}>
            Adicionar tema
          </button>
        </div>
      </form>
    </div>
  );
}

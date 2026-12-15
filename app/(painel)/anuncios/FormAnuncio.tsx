'use client';

/** Novo anúncio: nasce pausado. Mostra o total com imposto enquanto a pessoa digita. */

import { useActionState, useState, useTransition } from 'react';
import { NOME_OBJETIVO, VERBA_MAX, totalComImposto, type ObjetivoAnuncio } from '@/lib/anuncios';
import { criarAnuncio, procurarCidade } from '../acoesAnuncios';
import { avisar } from '../Avisos';
import { dinheiro } from '../ui';

export function FormAnuncio({ posts }: { posts: { codigo: number; titulo: string }[] }) {
  const [estado, acao, enviando] = useActionState(criarAnuncio, null);
  const [v, setV] = useState({ item: String(posts[0]!.codigo), objetivo: 'whatsapp' as ObjetivoAnuncio, verba: '100', dias: '7', raioKm: '17', categoria: false });
  const [busca, setBusca] = useState('');
  const [cidades, setCidades] = useState<{ chave: string; nome: string }[] | null>(null);
  const [cidade, setCidade] = useState<{ chave: string; nome: string } | null>(null);
  const [buscando, iniciar] = useTransition();
  const muda = (k: 'item' | 'verba' | 'dias' | 'raioKm') => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const procurar = () =>
    iniciar(async () => {
      const r = await procurarCidade(busca);
      if (avisar(r) && r.ok) setCidades(r.cidades);
    });
  const verba = Number(v.verba);
  const dias = Number(v.dias);
  return (
    <form action={acao} className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h2>Novo anúncio</h2>
      <label className="f">
        Post
        <select name="item" value={v.item} onChange={muda('item')}>
          {posts.map((p) => (
            <option key={p.codigo} value={p.codigo}>
              #{p.codigo} {p.titulo}
            </option>
          ))}
        </select>
      </label>
      <label className="f">
        Para conseguir
        <select name="objetivo" value={v.objetivo} onChange={(e) => setV((x) => ({ ...x, objetivo: e.target.value as ObjetivoAnuncio }))}>
          {Object.entries(NOME_OBJETIVO).map(([k, n]) => (
            <option key={k} value={k}>
              {n}
            </option>
          ))}
        </select>
        {v.objetivo === 'whatsapp' && <span className="xs mu">O botão abre o WhatsApp ligado à sua Página do Facebook.</span>}
      </label>
      <div className="f" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label className="f" htmlFor="busca-cidade">
          Cidade
        </label>
        {cidade ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <b className="small">{cidade.nome}</b>
            <button type="button" className="btn2 sm" onClick={() => { setCidade(null); setCidades(null); }}>
              Trocar
            </button>
          </div>
        ) : (
          <>
            <span style={{ display: 'flex', gap: 8 }}>
              <input
                id="busca-cidade"
                type="search"
                value={busca}
                placeholder="Ex.: Niterói"
                onChange={(e) => setBusca(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  procurar();
                }}
              />
              <button type="button" className="btn2" disabled={buscando || busca.trim().length < 2} onClick={procurar}>
                {buscando ? <span className="spin" /> : 'Buscar'}
              </button>
            </span>
            {cidades?.map((c) => (
              <button key={c.chave} type="button" className="pill" style={{ alignSelf: 'flex-start' }} onClick={() => setCidade(c)}>
                {c.nome}
              </button>
            ))}
            {cidades && !cidades.length && <span className="small mu">Nenhuma cidade com esse nome.</span>}
          </>
        )}
        <input type="hidden" name="cidadeChave" value={cidade?.chave ?? ''} />
        <input type="hidden" name="cidadeNome" value={cidade?.nome ?? ''} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(100px,1fr))', gap: 12 }}>
        <label className="f">
          Raio (km)
          <input type="number" name="raioKm" min={17} max={80} step={1} required value={v.raioKm} onChange={muda('raioKm')} />
        </label>
        <label className="f">
          Dias
          <input type="number" name="dias" min={1} max={30} step={1} required value={v.dias} onChange={muda('dias')} />
        </label>
        <label className="f">
          Verba total (R$)
          <input type="number" name="verba" min={6} max={VERBA_MAX} step={1} required value={v.verba} onChange={muda('verba')} />
        </label>
      </div>
      {verba > 0 && dias > 0 && (
        <div className="box" style={{ flex: 'none' }}>
          <div>
            <span>Por dia, em média</span>
            <b>{dinheiro(verba / dias)}</b>
          </div>
          <div>
            <span>Total com impostos</span>
            <b>{dinheiro(totalComImposto(verba))}</b>
          </div>
        </div>
      )}
      <label className="small" style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        <input type="checkbox" name="categoria" required checked={v.categoria} onChange={(e) => setV((x) => ({ ...x, categoria: e.target.checked }))} style={{ flex: 'none' }} />
        Não é anúncio de emprego, imóvel, crédito ou política
      </label>
      {estado?.erro && (
        <p role="alert" className="small" style={{ margin: 0, color: 'var(--bad)', fontWeight: 600 }}>
          {estado.erro}
        </p>
      )}
      <button className="btn" disabled={enviando || !cidade}>
        {enviando && <span className="spin" />}
        Criar pausado
      </button>
      <span className="xs mu">Nada é cobrado até você ligar o anúncio.</span>
    </form>
  );
}

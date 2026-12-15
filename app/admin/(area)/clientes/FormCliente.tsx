'use client';

/** Dados, plano e datas do cliente: serve para criar e para editar. */

import { useActionState, useState } from 'react';
import type { Cliente } from '@/lib/clientes';
import type { ConfigSaas } from '@/lib/gestaoClientes';
import { novoCliente, salvarCliente } from '../acoes';

const CAMPOS = [
  ['posts', 'Posts por mês', 'Por marca'],
  ['reels', 'Reels por mês', 'Por marca'],
  ['refacoes', 'Refações por post', ''],
  ['marcas', 'Marcas', ''],
  ['tetoIa', 'Teto de IA (R$/mês)', 'Por marca'],
] as const;

const daquiA = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString().slice(0, 10);

export function FormCliente({ cliente, config }: { cliente?: Cliente; config: ConfigSaas }) {
  const [estado, acao, enviando] = useActionState(cliente ? salvarCliente : novoCliente, null);
  const inicial = cliente?.limites ?? config.planos.teste;
  const [v, setV] = useState(() => ({
    nome: cliente?.nome ?? '',
    tipo: cliente?.tipo ?? 'loja',
    email: cliente?.email ?? '',
    whatsapp: cliente?.whatsapp ?? '',
    status: cliente?.status ?? 'teste',
    testeAte: cliente ? (cliente.testeAte ?? '') : daquiA(config.testeDias),
    pagoAte: cliente?.pagoAte ?? '',
    preco: cliente?.preco ? String(cliente.preco) : '',
    posts: String(inicial.posts),
    reels: String(inicial.reels),
    refacoes: String(inicial.refacoes),
    marcas: String(inicial.marcas),
    tetoIa: String(inicial.tetoIa),
    anuncios: inicial.anuncios,
  }));
  const muda = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const usarPlano = (p: keyof ConfigSaas['planos']) => {
    const l = config.planos[p];
    setV((x) => ({
      ...x,
      posts: String(l.posts),
      reels: String(l.reels),
      refacoes: String(l.refacoes),
      marcas: String(l.marcas),
      tetoIa: String(l.tetoIa),
      anuncios: l.anuncios,
      ...(p === 'teste' ? { status: 'teste' as const, testeAte: daquiA(config.testeDias) } : { tipo: p, status: 'ativo' as const, testeAte: '' }),
    }));
  };
  return (
    <form action={acao} className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 860 }}>
      {cliente && <input type="hidden" name="id" value={cliente.id} />}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 14 }}>
        <label className="f">
          Nome
          <input type="text" name="nome" required maxLength={80} value={v.nome} onChange={muda('nome')} />
        </label>
        <label className="f">
          Tipo
          <select name="tipo" value={v.tipo} onChange={muda('tipo')}>
            <option value="loja">Loja (uma marca)</option>
            <option value="agencia">Agência (várias marcas)</option>
          </select>
        </label>
        <label className="f">
          E-mail do responsável
          <input type="email" name="email" required maxLength={200} value={v.email} onChange={muda('email')} autoComplete="off" />
          {cliente && <span className="xs mu">Trocar encerra o acesso do e-mail antigo e convida o novo.</span>}
        </label>
        <label className="f">
          WhatsApp com DDI e DDD
          <input type="tel" name="whatsapp" inputMode="numeric" placeholder="5521999998888" value={v.whatsapp} onChange={muda('whatsapp')} />
          {!cliente && <span className="xs mu">Recebe os pedidos de aprovação.</span>}
        </label>
        <label className="f">
          Situação
          <select name="status" value={v.status} onChange={muda('status')}>
            <option value="teste">Em teste</option>
            <option value="ativo">Ativo</option>
            <option value="bloqueado">Bloqueado</option>
          </select>
        </label>
        <label className="f">
          Teste até
          <input type="date" name="testeAte" value={v.testeAte} onChange={muda('testeAte')} />
          <span className="xs mu">Vazio: sem prazo.</span>
        </label>
        <label className="f">
          Pago até
          <input type="date" name="pagoAte" value={v.pagoAte} onChange={muda('pagoAte')} />
          <span className="xs mu">No Pix manual, ponha o novo vencimento. Vazio: sem cobrança.</span>
        </label>
        <label className="f">
          Mensalidade combinada (R$)
          <input type="number" name="preco" min={1} step={0.01} value={v.preco} onChange={muda('preco')} />
          <span className="xs mu">Vazio: a do plano. Não muda uma assinatura já feita.</span>
        </label>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 14, borderTop: '1px solid var(--ln)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <h2 style={{ marginRight: 'auto' }}>Plano</h2>
          <span className="small mu">Preencher com:</span>
          {(['teste', 'loja', 'agencia'] as const).map((p) => (
            <button key={p} type="button" className="btn2 sm" onClick={() => usarPlano(p)}>
              {p === 'teste' ? 'Teste' : p === 'loja' ? 'Loja' : 'Agência'}
            </button>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 14 }}>
          {CAMPOS.filter(([k]) => k !== 'marcas' || v.tipo === 'agencia').map(([k, rotulo, dica]) => (
            <label key={k} className="f">
              {rotulo}
              <input type="number" name={k} required min={k === 'tetoIa' || k === 'marcas' ? 1 : 0} step={k === 'tetoIa' ? 0.01 : 1} value={v[k]} onChange={muda(k)} />
              {dica && <span className="xs mu">{dica}</span>}
            </label>
          ))}
        </div>
        <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <input type="checkbox" name="anuncios" checked={v.anuncios} onChange={(e) => setV((x) => ({ ...x, anuncios: e.target.checked }))} />
          Inclui anúncios (a verba é paga pelo cliente, direto à Meta)
        </label>
      </div>
      {estado?.erro && (
        <p role="alert" className="small" style={{ margin: 0, color: 'var(--bad)', fontWeight: 600 }}>
          {estado.erro}
        </p>
      )}
      <div>
        <button className="btn" disabled={enviando}>
          {enviando && <span className="spin" />}
          {cliente ? 'Salvar' : 'Criar e mandar o convite'}
        </button>
      </div>
    </form>
  );
}

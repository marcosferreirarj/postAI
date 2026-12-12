'use client';

/** Aba "Prints do sistema" (galeria rotulada) e o envio da animação da logo (aba Marca). */

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { MAX_PRINT_BYTES } from '@/lib/prints';
import { ANIMACAO_TIPOS, MAX_ANIMACAO_BYTES, MAX_ANIMACAO_S } from '@/lib/perfil';
import { adicionarPrint, excluirPrint, prepararAnimacao, removerAnimacao, salvarAnimacao } from '../acoes';
import { avisar, toast } from '../Avisos';
import { Icone } from '../ui';

/** Captura → JPEG até 1920 px de largura (texto da tela legível), abaixo de 1,5 MB. */
export async function printParaJpeg(f: File): Promise<{ blob: Blob; largura: number; altura: number }> {
  const bmp = await createImageBitmap(f).catch(() => null);
  if (!bmp) throw new Error(`${f.name}: o navegador não conseguiu abrir a imagem (use PNG, JPEG ou WebP).`);
  const escala = Math.min(1, 1920 / bmp.width);
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * escala);
  c.height = Math.round(bmp.height * escala);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  for (const q of [0.92, 0.85, 0.75]) {
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size <= MAX_PRINT_BYTES) return { blob, largura: c.width, altura: c.height };
  }
  throw new Error(`${f.name}: mesmo comprimido passa de 1,5 MB.`);
}

export function GaleriaPrints({ prints }: { prints: { id: string; rotulo: string; descricao: string; url: string | null; largura: number; altura: number }[] }) {
  const router = useRouter();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [rotulo, setRotulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function adicionar() {
    if (!arquivo || !rotulo.trim()) return toast('Escolha a imagem e escreva o rótulo.', { bad: true });
    setEnviando(true);
    try {
      const j = await printParaJpeg(arquivo);
      const f = new FormData();
      f.set('arquivo', new File([j.blob], 'print.jpg', { type: 'image/jpeg' }));
      f.set('rotulo', rotulo);
      f.set('descricao', descricao);
      f.set('largura', String(j.largura));
      f.set('altura', String(j.altura));
      if (avisar(await adicionarPrint(f))) {
        setArquivo(null);
        setRotulo('');
        setDescricao('');
        router.refresh();
      }
    } catch (e) {
      toast(String(e instanceof Error ? e.message : e), { bad: true });
    }
    setEnviando(false);
  }

  return (
    <section className="card pad" style={{ maxWidth: 860, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h2>Prints do sistema</h2>
      <p className="small mu" style={{ margin: '-8px 0 0' }}>
        Capturas de tela com um rótulo ("PDV", "Relatórios"). Quando o assunto fala daquela tela, o print entra na lâmina do carrossel, numa cena do Reel e como referência da capa. Também dá para marcar na hora de gerar.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
        <label className="btn2" style={{ cursor: 'pointer' }}>
          <Icone n="up" s={16} />
          {arquivo ? arquivo.name.slice(0, 24) : 'Escolher imagem'}
          <input type="file" accept="image/png,image/jpeg,image/webp" style={{ display: 'none' }} onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
        </label>
        <label className="f" style={{ flex: '1 1 140px' }}>
          Rótulo
          <input type="text" value={rotulo} maxLength={40} onChange={(e) => setRotulo(e.target.value)} placeholder="PDV" />
        </label>
        <label className="f" style={{ flex: '2 1 240px' }}>
          Descrição (opcional)
          <input type="text" value={descricao} maxLength={300} onChange={(e) => setDescricao(e.target.value)} placeholder="Tela de vendas: caixa, cupom, formas de pagamento" />
        </label>
        <button type="button" className="btn" onClick={adicionar} disabled={enviando}>
          {enviando && <span className="spin" />}
          Adicionar
        </button>
      </div>
      {prints.length === 0 ? (
        <span className="small mu">Nenhum print ainda.</span>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))', gap: 12 }}>
          {prints.map((p) => (
            <figure key={p.id} style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- link assinado */}
              {p.url && <img src={p.url} alt={p.rotulo} style={{ width: '100%', aspectRatio: '16/10', objectFit: 'cover', borderRadius: 8, border: '1px solid var(--ln)' }} />}
              <figcaption className="small" style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                <span style={{ flex: 1 }}>
                  <b>{p.rotulo}</b>
                  <span className="xs mu"> · {p.largura > p.altura ? 'notebook' : 'celular'}</span>
                  {p.descricao && <span className="xs mu" style={{ display: 'block' }}>{p.descricao}</span>}
                </span>
                <button
                  type="button"
                  className="btn2 ico"
                  aria-label={`Excluir ${p.rotulo}`}
                  onClick={async () => {
                    if (!confirm(`Excluir o print "${p.rotulo}"?`)) return;
                    if (avisar(await excluirPrint(p.id))) router.refresh();
                  }}
                >
                  <Icone n="x" s={14} />
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </section>
  );
}

export function EnviarAnimacao({ url }: { url: string | null }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);

  async function enviar(f: File) {
    if (!ANIMACAO_TIPOS[f.type]) return toast('A animação precisa ser MP4, MOV ou WebM.', { bad: true });
    if (f.size > MAX_ANIMACAO_BYTES) return toast('A animação passa de 100 MB.', { bad: true });
    const previa = URL.createObjectURL(f);
    const duracao = await new Promise<number>((r) => {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.onloadedmetadata = () => r(v.duration);
      v.onerror = () => r(NaN);
      v.src = previa;
    });
    URL.revokeObjectURL(previa);
    if (duracao > MAX_ANIMACAO_S) return toast(`A animação tem ${Math.round(duracao)} s: use até ${MAX_ANIMACAO_S} s.`, { bad: true });
    setEnviando(true);
    try {
      const p = await prepararAnimacao({ mime: f.type, tamanho: f.size });
      if (!avisar(p) || !p.ok) return;
      const r = await fetch(p.url, { method: 'PUT', headers: { 'content-type': f.type }, body: f });
      if (!r.ok) return toast(`O envio falhou (HTTP ${r.status}).`, { bad: true });
      if (avisar(await salvarAnimacao(p.chave))) router.refresh();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="card pad" style={{ maxWidth: 860, display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
      <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h2>Animação da logo</h2>
        <span className="small mu">
          MP4, MOV ou WebM, até {MAX_ANIMACAO_S} s e 100 MB. Com fundo transparente, entra sobre a cor principal; sem, ocupa a tela. Escolha onde ela entra em "Onde a logo aparece" (abertura e/ou fim do Reel).
        </span>
        <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <label className="btn2" style={{ cursor: 'pointer' }}>
            {enviando ? <span className="spin" /> : <Icone n="up" s={16} />}
            {url ? 'Trocar animação' : 'Enviar animação'}
            <input type="file" accept={Object.keys(ANIMACAO_TIPOS).join(',')} style={{ display: 'none' }} disabled={enviando} onChange={(e) => e.target.files?.[0] && enviar(e.target.files[0])} />
          </label>
          {url && (
            <button type="button" className="btn2" onClick={async () => avisar(await removerAnimacao()) && router.refresh()}>
              Remover
            </button>
          )}
        </span>
      </div>
      {url && <video src={url} autoPlay loop muted playsInline style={{ width: 120, borderRadius: 8, background: 'var(--sf2)' }} />}
    </section>
  );
}

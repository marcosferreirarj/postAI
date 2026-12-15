'use client';

/** Prévia da mídia do post: vídeo, imagem ou lâminas. Serve às Aprovações e ao link público de aprovação. */

import type { Item } from '@/lib/tipos';
import { FMT, situacao, titulo } from './ui';

type Mostrado = Pick<Item, 'codigo' | 'formato' | 'status' | 'etapa' | 'agendadoPara' | 'textoAlt' | 'tema' | 'legenda' | 'tituloYoutube'> & { midias: { url: string; video: boolean }[] };

export function Previa({ it }: { it: Mostrado }) {
  const s = situacao(it);
  const imagens = it.midias.filter((m) => !m.video);
  const video = it.midias.find((m) => m.video);
  if (video) return <video src={video.url} controls playsInline preload="metadata" aria-label={`Vídeo do item ${it.codigo}`} />;
  if (imagens.length > 1)
    return (
      <>
        <div className="slides">
          {imagens.map((m, k) => (
            // eslint-disable-next-line @next/next/no-img-element -- link assinado do R2
            <img key={m.url} src={m.url} alt={k === 0 && it.textoAlt ? it.textoAlt : `Lâmina ${k + 1}`} />
          ))}
        </div>
        <span style={{ position: 'absolute', right: 10, top: 10 }} className="chip c-mu">
          {imagens.length} lâminas · deslize
        </span>
      </>
    );
  // eslint-disable-next-line @next/next/no-img-element -- link assinado do R2
  if (imagens[0]) return <img src={imagens[0].url} alt={it.textoAlt || `Prévia de ${titulo(it)}`} style={{ objectFit: 'contain' }} />;
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, color: '#fff', padding: 20, textAlign: 'center' }}>
      {s.gerando ? (
        <>
          <span className="spin" style={{ width: 28, height: 28, borderRadius: 14 }} />
          <b>{s.rotulo}…</b>
        </>
      ) : (
        <>
          <b style={{ fontSize: 17 }}>{titulo(it)}</b>
          <span style={{ opacity: 0.7, fontSize: 13 }}>Prévia {FMT[it.formato].n}</span>
        </>
      )}
    </div>
  );
}

'use client';

/** Referência visual (imagem ou vídeo) para "Novo tema" e "Gerar 5 ideias": escolher o arquivo e montar o envio. */

import { ESTIMATIVA_REF, REF_VIDEO_TIPOS, validarReferencia } from '@/lib/referencia';
import { prepararReferencia } from '../acoes';
import { printParaJpeg } from '../configuracoes/Prints';

export const custoReferencia = (f: File | null) => (f ? ESTIMATIVA_REF[REF_VIDEO_TIPOS[f.type] ? 'video' : 'imagem'] : 0);

/** Imagem → JPEG no FormData; vídeo → sobe ao Worker e vai só a chave. Lança Error com a mensagem para o aviso. */
export async function montarReferencia(f: File): Promise<FormData> {
  const fd = new FormData();
  if (!REF_VIDEO_TIPOS[f.type]) {
    const { blob } = await printParaJpeg(f);
    fd.set('arquivo', new File([blob], 'referencia.jpg', { type: 'image/jpeg' }));
    return fd;
  }
  const erro = validarReferencia(f.type, f.size);
  if (erro) throw new Error(erro);
  const p = await prepararReferencia({ mime: f.type, tamanho: f.size });
  if (!p.ok) throw new Error(p.erro);
  const r = await fetch(p.url, { method: 'PUT', headers: { 'content-type': f.type }, body: f });
  if (r.status !== 201) throw new Error(`Envio do vídeo falhou (HTTP ${r.status}).`);
  fd.set('chave', p.chave);
  return fd;
}

export function AnexoReferencia({ arquivo, onChange }: { arquivo: File | null; onChange: (f: File | null) => void }) {
  return (
    <div className="small" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <b>
        Referência{' '}
        <span className="mu" style={{ fontWeight: 400 }}>
          opcional: imagem ou vídeo até 14 MB, a IA tira o assunto e o estilo
        </span>
      </b>
      {arquivo ? (
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{arquivo.name}</span>
          <button type="button" className="btn2 sm" onClick={() => onChange(null)} aria-label="Tirar a referência">
            ×
          </button>
        </span>
      ) : (
        <label className="btn2 sm" style={{ alignSelf: 'flex-start' }}>
          Escolher imagem ou vídeo
          <input
            type="file"
            accept="image/*,video/mp4,video/quicktime,video/webm"
            onChange={(e) => onChange(e.target.files?.[0] ?? null)}
            style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
          />
        </label>
      )}
    </div>
  );
}

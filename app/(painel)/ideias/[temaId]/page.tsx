import Link from 'next/link';
import { notFound } from 'next/navigation';
import { lerTema, listarItensDoTema } from '@/lib/dados';
import { pautaGerando } from '@/lib/pauta';
import { Cabecalho, FMT } from '../../ui';
import { JaSaiu } from '../Fila';
import { Pauta } from './Pauta';
import { Serie } from './Serie';

export default async function PaginaTema({ params }: { params: Promise<{ temaId: string }> }) {
  const { temaId } = await params;
  const tema = await lerTema(decodeURIComponent(temaId));
  if (!tema) notFound();
  const itens = await listarItensDoTema(tema.id);
  return (
    <main>
      <Cabecalho
        titulo={tema.tema}
        sub={
          <>
            <Link href="/ideias?aba=temas">Temas</Link> · {FMT[tema.formatoPadrao].n} · prioridade {tema.prioridade}
            {tema.ativo ? '' : ' · desligado'}
          </>
        }
      />
      {tema.briefing && (
        <p className="small mu" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
          {tema.briefing}
        </p>
      )}
      {tema.fila === 'video' && <Serie temaId={tema.id} inicial={tema.serie ?? ''} ultimo={tema.serieEp ?? 0} />}
      <Pauta temaId={tema.id} formato={tema.formatoPadrao} destinos={tema.destinos ?? ['instagram']} pauta={tema.pauta ?? []} gerandoNoServidor={pautaGerando(tema, new Date())} />
      <JaSaiu itens={itens} />
    </main>
  );
}

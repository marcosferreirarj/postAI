import { exigirContexto } from '@/lib/contexto';
import { lerAutonomiaCache, lerOrcamentoCache, listarAcoesAuto, listarItens } from '@/lib/dados';
import { Cabecalho } from '../ui';
import { Piloto } from './Piloto';

export default async function PaginaPiloto() {
  await exigirContexto('piloto');
  const [cfg, acoes, itens, orc] = await Promise.all([lerAutonomiaCache(), listarAcoesAuto(30), listarItens(100), lerOrcamentoCache()]);
  // Calibragem: notas dos 30 itens mais recentes que passaram pela rubrica.
  const notas = itens
    .filter((i) => i.nota !== null)
    .slice(0, 30)
    .map((i) => ({ fila: i.fila, nota: i.nota as number }));
  return (
    <main>
      <Cabecalho titulo="Piloto automático" sub="Quanto a IA decide sozinha. Toda ação automática fica no histórico, com desfazer." />
      <Piloto key={cfg.versao} inicial={cfg} acoes={acoes} notas={notas} teto={orc.teto} />
    </main>
  );
}

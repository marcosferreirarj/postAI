import { usoPorMarca } from '@/lib/contaPainel';
import { exigirContexto } from '@/lib/contexto';
import { novaMarca } from '../acoesConta';
import { Cabecalho } from '../ui';
import { AbrirMarca } from './AbrirMarca';

export default async function Marcas() {
  const c = await exigirContexto('marcas');
  const marcas = await usoPorMarca(c);
  const l = c.cliente.limites!;
  const cabe = l.marcas - marcas.length;
  return (
    <main>
      <Cabecalho titulo="Marcas" sub={`${marcas.length} de ${l.marcas} do plano. Cada marca tem o próprio Instagram, tom, agenda e posts.`} />
      <section className="card pad">
        <div className="scroll">
          <table style={{ minWidth: 620 }}>
            <thead>
              <tr>
                <th scope="col">Marca</th>
                <th scope="col" className="num">Posts no mês</th>
                <th scope="col" className="num">Reels no mês</th>
                <th scope="col">Instagram</th>
                <th scope="col">
                  <span className="sr-only">Abrir</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {marcas.map((m) => (
                <tr key={m.id}>
                  <th scope="row">{m.nome}</th>
                  <td className="num">
                    {m.uso.post} de {l.posts}
                  </td>
                  <td className="num">
                    {m.uso.video} de {l.reels}
                  </td>
                  <td>{m.instagram ? `@${m.instagram}` : <span style={{ color: 'var(--wa)', fontWeight: 600 }}>não conectado</span>}</td>
                  <td className="num">{m.id === c.marca.id ? <span className="chip c-brand">Aberta agora</span> : <AbrirMarca id={m.id} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 620 }}>
        <h2>Nova marca</h2>
        {cabe > 0 ? (
          <form action={novaMarca} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input type="text" name="nome" required minLength={2} maxLength={80} placeholder="Nome do cliente ou da marca" aria-label="Nome da marca" style={{ flex: '1 1 240px' }} />
            <button className="btn">Criar marca</button>
          </form>
        ) : (
          <p className="small mu" style={{ margin: 0 }}>
            Você já usa todas as marcas do plano. Para ter mais, fale com o suporte.
          </p>
        )}
      </section>
    </main>
  );
}

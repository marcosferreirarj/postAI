import { exigirAdmin } from '@/lib/contexto';
import { lerConfigSaas } from '@/lib/gestaoClientes';
import { Cabecalho } from '../../../../(painel)/ui';
import { FormCliente } from '../FormCliente';

export default async function NovoCliente() {
  const { db } = await exigirAdmin();
  return (
    <main>
      <Cabecalho titulo="Novo cliente" sub="Cria o cliente, a primeira marca e o acesso, e manda o link para criar a senha" />
      <FormCliente config={await lerConfigSaas(db)} />
    </main>
  );
}

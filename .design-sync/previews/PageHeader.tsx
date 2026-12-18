import { PageHeader, Button, Selo } from 'connect-41';

// O cabeçalho de toda tela e ficha (docs/DESIGN-SYSTEM-CABECALHO.md): título,
// linha de meta, uma ação principal no alto e o "voltar" da ficha.
export function Lista() {
  return (
    <div className="max-w-5xl p-6">
      <PageHeader title="Contatos" subtitle="As pessoas de cada empresa atendida." action={<Button>+ Novo contato</Button>} />
    </div>
  );
}

export function Ficha() {
  return (
    <div className="max-w-5xl p-6">
      <PageHeader
        title="Empresa Exemplo Ltda"
        voltar={{ rotulo: 'Empresas', href: '/empresas' }}
        meta={
          <>
            <Selo tom="sucesso">Ativa</Selo>
            <Selo ponto="var(--c41-grupo-financeiro)">Lucro presumido</Selo>
            <span>Desde março de 2021</span>
          </>
        }
        action={<Button variant="secondary">Editar</Button>}
      />
    </div>
  );
}

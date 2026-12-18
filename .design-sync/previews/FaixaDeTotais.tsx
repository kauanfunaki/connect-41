import { FaixaDeTotais } from 'connect-41';

// Receita 4 (painel): os números antes da lista. O cartão se ajusta ao valor,
// que nunca corta.
export function Painel() {
  return (
    <div className="max-w-5xl p-6">
      <FaixaDeTotais
        itens={[
          { rotulo: 'Em aberto', valor: 'R$ 48.210,00', detalhe: '32 contas' },
          { rotulo: 'Vencido', valor: 'R$ 3.940,50', tom: 'text-danger', detalhe: '4 contas' },
          { rotulo: 'Vence esta semana', valor: 'R$ 12.300,00', tom: 'text-warning-fg' },
          { rotulo: 'Pago no mês', valor: 'R$ 61.002,75', tom: 'text-success-fg' },
        ]}
      />
    </div>
  );
}

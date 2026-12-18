import { FiltrosDaTela } from 'connect-41';

// O recorte da lista: o botão Filtros com o painel (rótulo em caixa alta, um
// seletor por filtro) e a situação em abas no topo do painel.
export function Padrao() {
  return (
    <div className="max-w-3xl p-6">
      <FiltrosDaTela
        situacao={{
          chave: 'situacao',
          abas: [
            { value: '', label: 'Ativas', n: 312 },
            { value: 'inativas', label: 'Inativas', n: 12 },
            { value: 'todas', label: 'Todas', n: 324 },
          ],
        }}
        campos={[
          {
            chave: 'regime',
            rotulo: 'Regime',
            vazioLabel: 'Todos',
            opcoes: [
              { value: 'simples', label: 'Simples Nacional', n: 180 },
              { value: 'presumido', label: 'Lucro presumido', n: 96 },
              { value: 'real', label: 'Lucro real', n: 36 },
            ],
          },
        ]}
      />
    </div>
  );
}

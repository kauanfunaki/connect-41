import { TabelaDeDados, Selo } from 'connect-41';

// A tabela "colunas + linhas" de dado lido (18/12/2026, MEL-1473, lote 3):
// cabeçalho, linhas, busca nas linhas carregadas, páginas de 50 pelo
// Pagination local e o vazio. Com `busca` ou `rotulo`, entra no casco.
const contas = Array.from({ length: 64 }, (_, i) => ({
  id: `c${i + 1}`,
  celulas: [
    `1.1.${String(i + 1).padStart(2, '0')}`,
    `Conta de exemplo ${i + 1}`,
    `R$ ${(i + 1) * 125},00`,
    <Selo key="s" tom={i % 5 === 0 ? 'atencao' : 'neutro'}>{i % 5 === 0 ? 'Conferir' : 'Ativa'}</Selo>,
  ],
}));

export function ComBuscaEPaginas() {
  return (
    <div className="max-w-5xl p-6">
      <TabelaDeDados
        colunas={['Código', 'Nome', 'Saldo', 'Situação']}
        linhas={contas}
        busca={{ placeholder: 'Código ou nome da conta' }}
        rotulo={{ um: 'conta', varios: 'contas' }}
      />
    </div>
  );
}

export function SemBarra() {
  return (
    <div className="max-w-5xl p-6">
      <TabelaDeDados colunas={['Código', 'Nome', 'Saldo', 'Situação']} linhas={contas.slice(0, 6)} />
    </div>
  );
}

export function MostrarMais() {
  return (
    <div className="max-w-5xl p-6">
      <TabelaDeDados colunas={['Código', 'Nome', 'Saldo', 'Situação']} linhas={contas} paginacao="mostrar-mais" porPagina={20} />
    </div>
  );
}

export function Vazia() {
  return (
    <div className="max-w-5xl p-6">
      <TabelaDeDados
        colunas={['Código', 'Nome', 'Saldo', 'Situação']}
        linhas={[]}
        busca={{}}
        rotulo={{ um: 'conta', varios: 'contas' }}
        vazio="Nenhuma conta neste filtro."
        descricaoVazio="Tente outra busca."
      />
    </div>
  );
}

import { CascoDaTabela, TabelaPadrao, CabecalhoDeAcoes, TextoDaCelula, COLUNA_PELO_CONTEUDO, contarItens, Selo, Button, EmptyState, Input } from 'connect-41';

// Receita 1 (lista): a barra com busca, Filtros e contagem é do casco; a
// tabela é a TabelaPadrao; a coluna dos botões é o CabecalhoDeAcoes.
const linhas = [
  { nome: 'Ana Souza', empresa: 'Empresa Exemplo Ltda', situacao: 'Ativo' },
  { nome: 'Bruno Lima', empresa: 'Comércio Modelo ME', situacao: 'Inativo' },
  { nome: 'Carla Melo', empresa: 'Serviços Demonstração S.A.', situacao: 'Ativo' },
];

export function Lista() {
  return (
    <div className="max-w-5xl p-6">
      <CascoDaTabela
        contagem={contarItens(linhas.length, 'contato', 'contatos')}
        busca={<Input compact placeholder="Nome, e-mail ou telefone" aria-label="Buscar" className="w-72 max-w-full" />}
      >
        <TabelaPadrao>
          <table className="w-full">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Empresa</th>
                <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                <CabecalhoDeAcoes />
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.nome}>
                  <td>{l.nome}</td>
                  <td>
                    <TextoDaCelula>{l.empresa}</TextoDaCelula>
                  </td>
                  <td className={COLUNA_PELO_CONTEUDO}>
                    <Selo tom={l.situacao === 'Ativo' ? 'sucesso' : 'neutro'}>{l.situacao}</Selo>
                  </td>
                  <td>
                    <Button variant="secondary" size="xs">Abrir</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      </CascoDaTabela>
    </div>
  );
}

export function Vazia() {
  return (
    <div className="max-w-5xl p-6">
      <CascoDaTabela contagem={contarItens(0, 'contato', 'contatos')}>
        <EmptyState title="Nenhum contato encontrado" description="Tente outra busca ou tire um filtro." />
      </CascoDaTabela>
    </div>
  );
}

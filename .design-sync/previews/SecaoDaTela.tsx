import { SecaoDaTela, ParesRotuloValor, Aviso, Button } from 'connect-41';

// Receita 2 (detalhe ou configuração em seções): cada bloco com título é a
// SecaoDaTela, e os dados do registro vão em ParesRotuloValor.
export function Configuracao() {
  return (
    <div className="flex max-w-4xl flex-col gap-4 p-6">
      <SecaoDaTela titulo="O serviço de backup">
        <ParesRotuloValor
          disposicao="grade"
          pares={[
            { rotulo: 'Horário', valor: 'Todo dia às 03:15' },
            { rotulo: 'Destino', valor: 'Armazenamento externo' },
            { rotulo: 'Guarda', valor: '30 dias' },
          ]}
        />
        <Aviso tom="info">O horário e o destino se mudam no servidor.</Aviso>
      </SecaoDaTela>
      <SecaoDaTela titulo="Chave do serviço" descricao="Usada para ler as cópias." acao={<Button variant="secondary" size="sm">Trocar</Button>}>
        <ParesRotuloValor pares={[{ rotulo: 'Criada em', valor: '02/12/2026' }]} />
      </SecaoDaTela>
      {/* Bloco de configuração: a explicação no "?" ao lado do título (ajuda). */}
      <SecaoDaTela titulo="Rotina automática" ajuda="A competência mensal abre sozinha no dia escolhido.">
        <ParesRotuloValor disposicao="grade" pares={[{ rotulo: 'Dia', valor: 'Todo dia 1' }]} />
      </SecaoDaTela>
    </div>
  );
}

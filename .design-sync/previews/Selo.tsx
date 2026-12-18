import { Selo } from 'connect-41';

// Situação de uma linha ou registro é o Selo com tom; categoria (tipo, origem,
// setor) é o Selo neutro com ponto de cor — o Badge saiu (decisão de 18/12/2026).
export function Situacao() {
  return (
    <div className="flex flex-wrap items-center gap-2 p-4">
      <Selo tom="neutro">Rascunho</Selo>
      <Selo tom="marca">Em análise</Selo>
      <Selo tom="atencao">Vence hoje</Selo>
      <Selo tom="perigo">Vencida</Selo>
      <Selo tom="sucesso">Concluída</Selo>
    </div>
  );
}

export function CategoriaComPonto() {
  return (
    <div className="flex flex-wrap items-center gap-2 p-4">
      <Selo ponto="var(--c41-grupo-financeiro)">Finanças</Selo>
      <Selo ponto="var(--c41-grupo-pessoas)">Pessoas</Selo>
      <Selo ponto="var(--c41-grupo-escritorio)">Escritório</Selo>
    </div>
  );
}

export function NoCartaoDoQuadro() {
  return (
    <div className="flex flex-wrap items-center gap-2 p-4">
      <Selo tom="atencao" tamanho="cartao">Aguardando cliente</Selo>
      <Selo tamanho="cartao" ponto="var(--c41-grupo-fiscal)">Fiscal</Selo>
    </div>
  );
}

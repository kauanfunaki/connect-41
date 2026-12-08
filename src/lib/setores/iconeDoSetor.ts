// O ícone do símbolo do setor (04/12/2026, MEL-1061, escolha A do ponto 16 do
// "Ajustes Gerais (2)"): o ícone pintado na cor do setor sobre um quadrado
// tingido, o mesmo em Setores e módulos, no botão "escritório · setor" do topo
// e na janela de troca. Até então o ícone era fixo no código por setor
// (`SECTOR_ICONS`) e setor novo ficava sem ícone; agora se escolhe no Editar
// setor e fica em `Sector.icon`.
//
// Puro, sem banco nem React: o desenho de cada chave mora em
// `src/components/shared/SimboloDoSetor.tsx`.

export const ICONES_DO_SETOR = [
  { chave: "prancheta-lista", rotulo: "Prancheta com lista" },
  { chave: "calculadora", rotulo: "Calculadora" },
  { chave: "recibo", rotulo: "Recibo" },
  { chave: "contrato", rotulo: "Contrato" },
  { chave: "pessoa-engrenagem", rotulo: "Pessoa com engrenagem" },
  { chave: "pessoa-busca", rotulo: "Pessoa com lupa" },
  { chave: "maleta", rotulo: "Maleta" },
  { chave: "colunas", rotulo: "Colunas" },
  { chave: "prancheta-check", rotulo: "Prancheta conferida" },
  { chave: "escudo", rotulo: "Escudo" },
  { chave: "carteira", rotulo: "Carteira" },
  { chave: "grade", rotulo: "Grade" },
  { chave: "pacote", rotulo: "Pacote" },
  { chave: "camadas", rotulo: "Camadas" },
] as const;

export type IconeDoSetor = (typeof ICONES_DO_SETOR)[number]["chave"];

/** O de setor novo, até alguém escolher no Editar setor. */
export const ICONE_GENERICO: IconeDoSetor = "camadas";

/** O ícone de cada setor padrão — o mesmo que o `SECTOR_ICONS` fixava no código. */
export const ICONE_PADRAO_DO_SETOR: Readonly<Record<string, IconeDoSetor>> = {
  tech: "colunas",
  dp: "pessoa-engrenagem",
  // O DP 2 saiu dos setores padrão em 07/12/2026 (MIG-1173) e foi desativado
  // na etapa 5 (migration 20261208012000), sem ser apagado: fica aqui para o
  // setor desativado aparecer com o ícone dele em Configurações › Setores.
  dp2: "pessoa-engrenagem",
  recrutamento: "pessoa-busca",
  societario: "contrato",
  financeiro: "carteira",
  fiscal: "recibo",
  contabil: "calculadora",
  bpo: "prancheta-lista",
  comercial: "maleta",
  corretora: "escudo",
  gestao: "grade",
  controladoria: "prancheta-check",
};

const CHAVES: ReadonlySet<string> = new Set(ICONES_DO_SETOR.map((i) => i.chave));

export function ehIconeDoSetor(valor: unknown): valor is IconeDoSetor {
  return typeof valor === "string" && CHAVES.has(valor);
}

/**
 * O ícone que vale para o setor: o escolhido, senão o padrão do código, senão
 * o genérico. Chave que deixou de existir cai no padrão, como se não houvesse.
 */
export function iconeDoSetor(setor: { code: string; icon?: string | null }): IconeDoSetor {
  if (ehIconeDoSetor(setor.icon)) return setor.icon;
  return ICONE_PADRAO_DO_SETOR[setor.code] ?? ICONE_GENERICO;
}

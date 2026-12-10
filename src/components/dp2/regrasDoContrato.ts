// As regras de tela do contrato do colaborador (09/12/2026, MEL-1280, escolhas
// K1, K2 e X5 da página de opções do DP): o que aparece para cada categoria e
// tipo, o rótulo do salário, o que o Connect deduz (tipo de contrato, matrícula)
// e os resumos em leitura (conta do pagamento, rubricas fixas). Puro, sem banco:
// a janela do contrato (cliente) e a tela (servidor) leem daqui.

import { regimeDaCategoria } from "@/lib/dp2/categorias";

/** O nome da categoria no cartão (K2): o código vai em cinza, ao lado. */
export const NOME_DA_CATEGORIA: Record<string, string> = {
  "101": "Empregado (CLT)",
  "102": "Empregado rural",
  "103": "Aprendiz",
  "104": "Empregado doméstico",
  "105": "Prazo determinado",
  "106": "Temporário",
  "111": "Intermitente",
  "723": "Sócio com pró-labore",
  "701": "Autônomo (RPA)",
  "901": "Estagiário",
};

export const nomeDaCategoria = (categoria: string | null | undefined) => (categoria ? (NOME_DA_CATEGORIA[categoria] ?? categoria) : "—");

/**
 * O valor do seletor de Departamento quando o contrato tem um texto antigo que
 * não está no cadastro de Departamentos: a ação mantém o texto como está.
 */
export const DEPARTAMENTO_MANTIDO = "manter";

/** As categorias de sócio, para o filtro "Categoria: Sócio" e o pró-labore (I3). */
export const CATEGORIAS_DE_SOCIO = ["723"];

/** O tipo (mensalista, horista, professor) some no sócio e no autônomo (K2). */
export const temTipoDeSalario = (categoria: string) => regimeDaCategoria(categoria) !== "CONTRIBUINTE_INDIVIDUAL";

/** O rótulo do salário pelo tipo e pela categoria (K2): "Valor da hora", "Pró-labore", "Bolsa". */
export function rotuloDoSalario(categoria: string, tipoSalario: string): string {
  if (categoria === "723") return "Pró-labore";
  if (categoria === "701") return "Valor do mês";
  if (categoria === "901") return "Bolsa";
  if (tipoSalario === "HORA_AULA") return "Valor da hora-aula";
  if (tipoSalario === "HORISTA" || categoria === "111") return "Valor da hora";
  return "Salário";
}

/** O tipo de contrato que a categoria pede (K2): prazo determinado no 105 e no temporário. */
export function tipoDeContratoDaCategoria(categoria: string): string {
  return categoria === "105" || categoria === "106" ? "2" : "1";
}

/** O término só aparece no contrato por prazo determinado (por dias ou vinculado a fato). */
export const pedeTermino = (tipoContrato: string | null | undefined) => tipoContrato === "2" || tipoContrato === "3";

/**
 * A matrícula do eSocial é gerada em sequência (K2) para quem tem o evento de
 * início com matrícula: o empregado (S-2200) e o estagiário (S-2300). Sócio e
 * autônomo sem S-2300 ficam sem.
 */
export const geraMatricula = (categoria: string) => regimeDaCategoria(categoria) !== "CONTRIBUINTE_INDIVIDUAL";

/**
 * A próxima matrícula da empresa: a maior numérica + 1, com os zeros à
 * esquerda da mais longa (mínimo 6 dígitos: "000124"). As que têm letra não
 * entram na conta.
 */
export function proximaMatricula(existentes: readonly (string | null | undefined)[]): string {
  let maior = 0;
  let largura = 6;
  for (const m of existentes) {
    const t = (m ?? "").trim();
    if (!t || [...t].some((c) => c < "0" || c > "9")) continue;
    maior = Math.max(maior, Number(t));
    largura = Math.max(largura, t.length);
  }
  return String(maior + 1).padStart(largura, "0");
}

/** A conta do pagamento em uma linha, para a leitura no contrato (X1): "Itaú · ag. 1234-5 · cc 12345-6". */
export function resumoDaConta(
  conta: { bancoCodigo: string | null; agencia: string | null; agenciaDigito: string | null; conta: string | null; contaDigito: string | null; tipoConta?: string | null },
  nomeDoBanco?: string | null
): string | null {
  if (!conta.bancoCodigo && !conta.agencia && !conta.conta) return null;
  const banco = nomeDoBanco ? capitalizar(nomeDoBanco) : conta.bancoCodigo ? `Banco ${conta.bancoCodigo}` : null;
  const ag = conta.agencia ? `ag. ${conta.agencia}${conta.agenciaDigito ? `-${conta.agenciaDigito}` : ""}` : null;
  const sigla = conta.tipoConta === "POUPANCA" ? "poup." : "cc";
  const cc = conta.conta ? `${sigla} ${conta.conta}${conta.contaDigito ? `-${conta.contaDigito}` : ""}` : null;
  return [banco, ag, cc].filter(Boolean).join(" · ");
}

function capitalizar(nome: string): string {
  return nome
    .toLowerCase()
    .split(" ")
    .map((p) => (p.length <= 2 ? p : p[0].toUpperCase() + p.slice(1)))
    .join(" ");
}

/** O resumo das rubricas fixas na linha do recolhível (K2): "2 rubricas fixas: VR · VA". */
export function resumoDasFixas(nomes: readonly string[]): string {
  if (nomes.length === 0) return "Nenhuma rubrica fixa";
  const lista = nomes.slice(0, 3).join(" · ") + (nomes.length > 3 ? ` e mais ${nomes.length - 3}` : "");
  return `${nomes.length} ${nomes.length === 1 ? "rubrica fixa" : "rubricas fixas"}: ${lista}`;
}

/** "2 no IRRF · 1 no salário-família" — a contagem da lista de dependentes em dia (K2, D1). */
export function resumoDosDependentes(c: { dependentesIrrf: number; filhosSalarioFamilia: number }): string {
  if (c.dependentesIrrf === 0 && c.filhosSalarioFamilia === 0) return "Nenhum dependente em dia";
  return `${c.dependentesIrrf} no IRRF · ${c.filhosSalarioFamilia} no salário-família`;
}

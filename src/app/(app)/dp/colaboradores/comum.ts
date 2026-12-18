// O que as abas de DP › Colaboradores dividem (09/12/2026, MEL-1280, escolha
// X8 da página de opções do DP): a tela, a lista de pessoas da empresa, os
// parâmetros da URL e os endereços das abas.

import type { abrirTelaDeEmpresaDoDp2 } from "@/lib/dp2/tela";
import type { colaboradoresDaEmpresa } from "@/lib/dp2/servidor";

type Tela = Awaited<ReturnType<typeof abrirTelaDeEmpresaDoDp2>>;
/** A tela com a empresa escolhida: as abas só abrem com ela. */
export type TelaDaEmpresa = Tela & { empresa: NonNullable<Tela["empresa"]> };
export type PessoaDoDp = Awaited<ReturnType<typeof colaboradoresDaEmpresa>>[number];

export type ParametrosDaTela = {
  empresa?: string;
  aba?: string;
  /** O contrato aberto na janela. */
  pessoa?: string;
  search?: string;
  /** A página da aba Colaboradores (18/12/2026, MEL-1480). */
  pagina?: string;
  /** "todas": a busca em todas as empresas (B1). */
  onde?: string;
  situacao?: string;
  contrato?: string;
  categoria?: string;
  /** O colaborador já escolhido nas janelas e no download, quando se vem da linha (X14). */
  colaborador?: string;
  /** O tipo de ocorrência que abre de entrada. */
  registrar?: string;
  tipo?: string;
  ausDe?: string;
  ausAte?: string;
  incluirSocio?: string;
  simular?: string;
  simPessoa?: string;
  simSalario?: string;
  simTipo?: string;
  simHoras?: string;
  simDep?: string;
  simFilhos?: string;
  simInsal?: string;
  /** Os benefícios do Simular custo (MEL-1349): o valor do mês de cada um marcado. */
  simVa?: string;
  simVr?: string;
  simPlano?: string;
  simVt?: string;
};

export const ENDERECO = "/dp/colaboradores";

export type ChaveDaAba = "colaboradores" | "ocorrencias" | "atestados" | "dependentes" | "documentos" | "implantacao";

export const ABAS: { chave: ChaveDaAba; rotulo: string }[] = [
  { chave: "colaboradores", rotulo: "Colaboradores" },
  { chave: "ocorrencias", rotulo: "Ocorrências" },
  { chave: "atestados", rotulo: "Atestados e faltas" },
  { chave: "dependentes", rotulo: "Dependentes e benefícios" },
  { chave: "documentos", rotulo: "Documentos e relatórios" },
  { chave: "implantacao", rotulo: "Implantação" },
];

export const abaDa = (aba: string | undefined): ChaveDaAba => ABAS.find((a) => a.chave === aba)?.chave ?? "colaboradores";

/** O endereço da tela com os parâmetros trocados (null tira). A empresa da URL vai junto. */
export function hrefDaTela(params: ParametrosDaTela, trocar: Partial<Record<keyof ParametrosDaTela, string | null>>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (typeof v === "string" && v) q.set(k, v);
  for (const [k, v] of Object.entries(trocar)) {
    if (v) q.set(k, v);
    else q.delete(k);
  }
  const s = q.toString();
  return s ? `${ENDERECO}?${s}` : ENDERECO;
}

/** Ativo, com contrato e sem desligamento: quem entra nos lançamentos. */
export const ativoComContrato = (p: PessoaDoDp) => !!p.dp2Vinculo && p.active && !p.dismissalDate;

/** As opções do seletor de colaborador com busca (X14). */
export const opcoesDeColaborador = (pessoas: readonly PessoaDoDp[], filtro: (p: PessoaDoDp) => boolean = ativoComContrato) =>
  pessoas.filter(filtro).map((p) => ({ id: p.id, nome: p.name }));

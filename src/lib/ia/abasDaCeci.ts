// As abas da tela Ceci da Tech (08/12/2026, Notion 07/12, ponto 17, tema 18B,
// MEL-1194): a IA numa tela só. Acompanhamento é o que a Ceci já mostrava; as
// outras quatro vieram de /admin/ia, que agora só redireciona para cá.
//
// Quem abre a tela é o módulo "Ceci" do setor (`abrirTelaDoModulo`). Os
// ajustes — ligar, configurar e restaurar um agente, e quem vê o chat —
// continuam do Administrador e do Super Admin, como em /admin/ia: as actions
// conferem `isFullWrite`, e a tela só esconde os controles.
//
// Puro, sem banco.

import { isFullWrite } from "@/lib/auth/papeis";
import type { UserRole } from "@/generated/prisma/enums";

export type AbaDaCeci = "acompanhamento" | "agentes" | "respostas" | "chamadas" | "quem-usa";

export const ABAS_DA_CECI: ReadonlyArray<{ chave: AbaDaCeci; rotulo: string }> = [
  { chave: "acompanhamento", rotulo: "Acompanhamento" },
  { chave: "agentes", rotulo: "Agentes" },
  { chave: "respostas", rotulo: "Respostas" },
  { chave: "chamadas", rotulo: "Chamadas" },
  { chave: "quem-usa", rotulo: "Quem usa" },
];

export const ENDERECO_DA_CECI = "/ceci";

export function lerAbaDaCeci(v: string | string[] | undefined): AbaDaCeci {
  const s = Array.isArray(v) ? v[0] : v;
  return ABAS_DA_CECI.find((a) => a.chave === s)?.chave ?? "acompanhamento";
}

export function hrefDaAbaDaCeci(aba: AbaDaCeci): string {
  return aba === "acompanhamento" ? ENDERECO_DA_CECI : `${ENDERECO_DA_CECI}?aba=${aba}`;
}

/** As abas de /admin/ia e a aba da Ceci que fica com cada uma. Sem aba, os Agentes, a aba de entrada de lá. */
const ABA_DO_ENDERECO_ANTIGO: Readonly<Record<string, AbaDaCeci>> = {
  agentes: "agentes",
  respostas: "respostas",
  chamadas: "chamadas",
  publico: "quem-usa",
};

/** Para onde /admin/ia leva, com a aba de lá. */
export function destinoDoEnderecoAntigo(aba: string | string[] | undefined): string {
  const s = Array.isArray(aba) ? aba[0] : aba;
  const destino = s && Object.hasOwn(ABA_DO_ENDERECO_ANTIGO, s) ? ABA_DO_ENDERECO_ANTIGO[s] : "agentes";
  return hrefDaAbaDaCeci(destino);
}

/** Quem ajusta a IA na tela Ceci: o mesmo papel das actions (Administrador e Super Admin). */
export function podeAjustarIa(role: UserRole): boolean {
  return isFullWrite(role);
}

/**
 * Quem abre a tela Ceci mesmo sem o módulo "Ceci" no setor (08/12/2026):
 * o Administrador e o Super Admin, o mesmo papel que ajusta a IA.
 *
 * PROVISÓRIO, até a decisão do Kauan. Com a IA toda na tela Ceci (módulo
 * `tech_ceci`, `defaultEnabled: false`, setor Tech), um escritório sem o setor
 * Tech — ou com o módulo desligado — ficava sem onde o Administrador
 * configurasse os agentes (antes, /admin/ia abria para qualquer admin). Os
 * outros papéis continuam pelo módulo. Para voltar a exigir o módulo de todo
 * mundo, devolva `false` aqui: a tela (`abrirTelaDaCeci`) e o atalho de
 * Configurações › Integrações leem esta regra.
 */
export function abreACeciSemOModulo(role: UserRole): boolean {
  return podeAjustarIa(role);
}

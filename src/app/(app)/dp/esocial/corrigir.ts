import type { Pendencia } from "@/lib/dp2/esocial/eventos";

/**
 * O "Corrigir" da aba "O que falta no cadastro" leva direto ao campo que falta
 * (15/12/2026, MEL-1349). Antes levava à ficha da pessoa ou à lista de
 * rubricas, e a pessoa procurava o campo. Agora:
 *
 * - CPF, nascimento e endereço: a edição da pessoa já no campo
 *   (`/pessoas/<id>/editar?campo=cpf`); a tela abre a etapa do campo e põe o
 *   foco nele (`FocoNoCampo`).
 * - Rubrica sem natureza: a janela da rubrica aberta pelo código, com o bloco
 *   eSocial aberto e o foco na Natureza (`/dp/rubricas?codigo=090&campo=naturezaEsocial`).
 *
 * Lido pelo texto da pendência, e não gravado no evento, para valer também
 * para os eventos que já estão na fila. O que não casa segue com o link de antes.
 */
const CAMPO_DA_PESSOA: readonly [RegExp, string][] = [
  [/: CPF inválido ou ausente\.$/, "cpf"],
  [/: sem data de nascimento no cadastro\b/, "birthDate"],
  [/: endereço incompleto no cadastro\b/, "zipCode"],
];

const DA_PESSOA = /^\/pessoas\/([^/?#]+)$/;
const DA_RUBRICA = /^Rubrica (\S+) · .*: informe a natureza\b/;

export function linkParaCorrigir(p: Pick<Pendencia, "texto" | "link">): string | null {
  if (!p.link) return null;
  const pessoa = DA_PESSOA.exec(p.link);
  if (pessoa) {
    const campo = CAMPO_DA_PESSOA.find(([re]) => re.test(p.texto))?.[1];
    return campo ? `/pessoas/${pessoa[1]}/editar?campo=${campo}` : p.link;
  }
  const rubrica = p.link === "/dp/rubricas" ? DA_RUBRICA.exec(p.texto) : null;
  if (rubrica) return `/dp/rubricas?codigo=${encodeURIComponent(rubrica[1])}&campo=naturezaEsocial`;
  return p.link;
}

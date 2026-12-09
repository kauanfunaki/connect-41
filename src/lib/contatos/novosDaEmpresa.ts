/**
 * Os contatos que o cadastro da empresa cria junto com ela, do lado da tela
 * (Notion 07/12/2026, ponto 7; lista única desde 09/12/2026, MEL-1284). Só
 * regra, sem React nem Prisma: o componente é `ContatosNovosDaEmpresa` e a
 * leitura no servidor é `lerContatosDaEmpresa` (./formulario).
 */
import { cargoDoFormulario } from "./cargos";
import { rotuloDoPapel, type PapelDoContato } from "./papeis";
import { CONTATOS_POR_CADASTRO } from "./formulario";

/** O cargo como a tela guarda: a escolha da lista e o texto do "Outro". */
export type CargoDoContatoNovo = { escolha: string; outro: string };

/** Um bloco da lista. `chave` é só da tela (a `key` do React e os ids dos campos). */
export type ContatoNovo = { chave: number; name: string; email: string; phone: string; roles: PapelDoContato[]; cargo: CargoDoContatoNovo };

export function contatoNovoVazio(chave: number): ContatoNovo {
  return { chave, name: "", email: "", phone: "", roles: [], cargo: { escolha: "", outro: "" } };
}

/**
 * A lista com um bloco em branco no fim, na chave seguinte à maior que já
 * existe. Passou do teto (`CONTATOS_POR_CADASTRO`), volta a mesma lista.
 */
export function acrescentarContato(contatos: readonly ContatoNovo[]): ContatoNovo[] {
  if (contatos.length >= CONTATOS_POR_CADASTRO) return [...contatos];
  const proxima = contatos.reduce((m, c) => Math.max(m, c.chave), -1) + 1;
  return [...contatos, contatoNovoVazio(proxima)];
}

/** O bloco que tem algo preenchido: nele, o nome passa a ser pedido. */
export function contatoComAlgo(c: ContatoNovo): boolean {
  return c.name.trim() !== "" || c.email.trim() !== "" || c.phone.trim() !== "" || c.roles.length > 0 || c.cargo.escolha !== "";
}

/** O JSON do campo escondido `contatosNovos`, que a action lê com `lerContatosDaEmpresa`. */
export function contatosNovosParaEnvio(contatos: readonly ContatoNovo[]): string {
  return JSON.stringify(
    contatos.map((c) => ({ name: c.name, email: c.email, phone: c.phone, roles: c.roles, jobTitle: cargoDoFormulario(c.cargo.escolha, c.cargo.outro) }))
  );
}

/** O bloco preenchido: com nome (os vazios não vão). */
export function contatosPreenchidos(contatos: readonly ContatoNovo[]): ContatoNovo[] {
  return contatos.filter((c) => c.name.trim() !== "");
}

/** A linha do contato na revisão: "Financeiro · Gerente · nome@empresa.com.br · (41) 99999-9999". */
export function resumoDoContatoNovo(c: ContatoNovo): string {
  return [c.roles.map(rotuloDoPapel).join(", "), cargoDoFormulario(c.cargo.escolha, c.cargo.outro), c.email.trim(), c.phone]
    .filter(Boolean)
    .join(" · ");
}

// O dado pessoal na API (08/12/2026, fase 5, FUN-1220, garantia "dado pessoal à
// parte" do FUN-1151): CPF e dado de DP saem mascarados sem o escopo
// dados-pessoais:ler, que só o administrador concede e que a tela da chave mostra
// em destaque. Puro, sem banco. Nada disto vai para log: o log de chamadas guarda
// a rota e o código, nunca o corpo.

export const ESCOPO_DOS_DADOS_PESSOAIS = "dados-pessoais:ler";

/** "123.456.789-09" → "***.456.789-**": dá para conferir com quem tem o número, sem expor. */
export function mascararCpf(cpf: string | null | undefined): string | null {
  const d = (cpf ?? "").replace(/\D/g, "");
  if (d.length !== 11) return d ? "***" : null;
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
}

/** O CPF inteiro (só os dígitos) com o escopo; mascarado sem. */
export function cpfNaApi(cpf: string | null | undefined, comDadosPessoais: boolean): string | null {
  if (!cpf) return null;
  return comDadosPessoais ? cpf.replace(/\D/g, "") : mascararCpf(cpf);
}

export const temDadosPessoais = (escopos: readonly string[]) => escopos.includes(ESCOPO_DOS_DADOS_PESSOAIS);

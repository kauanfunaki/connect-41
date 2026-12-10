// A ficha do cliente ou fornecedor do Connect no formato do cadastro de
// clientes do Omie (09/12/2026, MEL-1295). Puro, sem banco e sem chamada.
//
// Documentação: https://app.omie.com.br/api/v1/geral/clientes/ (lida em
// 09/12/2026) — `clientes_cadastro`, o mesmo parâmetro de IncluirCliente,
// AlterarCliente, UpsertCliente e UpsertClienteCpfCnpj. Os campos fiscais:
//
// - `inscricao_estadual` string(20);
// - `contribuinte` string(1), "S" ou "N" — "S" grava o cadastro como
//   contribuinte, "N" como não contribuinte. Sem ele e com a IE "ISENTO", o
//   Omie fica sem nenhuma das duas indicações;
// - `optante_simples_nacional` string(1), "S" ou "N" — vazio grava "N", por
//   isso o "não informado" do Connect não vai.
//
// O Omie não tem o `indIEDest` da NF-e: o isento (2) é a IE "ISENTO" com
// `contribuinte` "S", como a ajuda do Omie descreve o cliente "marcado como
// isento" (https://ajuda.omie.com.br/pt-BR/articles/6610038).
//
// Hoje o Connect não inclui cliente no Omie: a conta lançada lá acha o
// cliente pelo CNPJ/CPF (`codigoDoFornecedor`) e pede para cadastrar no Omie
// quando não acha. Esta é a ficha pronta para o dia em que o cadastro for
// para lá (UpsertClienteCpfCnpj), com os campos fiscais no lugar certo.

import type { DadosDaFicha } from "@/lib/financeiro/fichaDaContraparte";
import { indicadorDoIcms } from "@/lib/financeiro/inscricaoEstadual";

export type FichaParaOmie = { nome: string; documento: string | null; email: string | null } & Partial<DadosDaFicha>;

/** O que vai em `clientes_cadastro`. Campo vazio fica de fora: na alteração, o Omie mantém o que já tem. */
export type ClienteDoOmie = Record<string, string | Record<string, string>>;

const corta = (v: string | null | undefined, max: number): string | null => {
  const t = (v ?? "").trim();
  return t ? t.slice(0, max) : null;
};

/** "(41) 33334444" → { ddd: "41", numero: "33334444" }. Sem DDD reconhecível, o número inteiro. */
export function telefoneDoOmie(telefone: string | null | undefined): { ddd: string | null; numero: string | null } {
  const d = (telefone ?? "").replace(/\D/g, "");
  if (!d) return { ddd: null, numero: null };
  if (d.length >= 10 && d.length <= 11) return { ddd: d.slice(0, 2), numero: d.slice(2) };
  return { ddd: null, numero: d.slice(0, 15) };
}

/** A IE e o contribuinte do Omie a partir do indicador da NF-e. Sem indicador, nada vai. */
export function fiscalDoOmie(f: { stateRegistration?: string | null; icmsTaxpayer?: string | null }): {
  inscricao_estadual?: string;
  contribuinte?: "S" | "N";
} {
  const ie = corta(f.stateRegistration, 20);
  switch (indicadorDoIcms(f.icmsTaxpayer)) {
    case "1":
      return ie ? { inscricao_estadual: ie, contribuinte: "S" } : { contribuinte: "S" };
    case "2":
      return { inscricao_estadual: "ISENTO", contribuinte: "S" };
    case "9":
      return ie ? { inscricao_estadual: ie, contribuinte: "N" } : { contribuinte: "N" };
    default:
      return ie ? { inscricao_estadual: ie } : {};
  }
}

/**
 * A ficha como `clientes_cadastro`. Os tamanhos são os da documentação
 * (razão social 60, fantasia 100, endereço 60, cidade 40…). A cidade vai como
 * "CIDADE (UF)", que o Omie aceita no lugar do código do IBGE.
 */
export function cadastroDoClienteNoOmie(f: FichaParaOmie): ClienteDoOmie {
  const c: ClienteDoOmie = {};
  const por = (campo: string, v: string | null) => {
    if (v) c[campo] = v;
  };
  por("razao_social", corta(f.nome, 60));
  por("cnpj_cpf", corta(f.documento, 20));
  por("nome_fantasia", corta(f.tradeName ?? null, 100));
  por("email", corta(f.email, 500));
  const tel = telefoneDoOmie(f.phone);
  por("telefone1_ddd", tel.ddd);
  por("telefone1_numero", tel.numero);
  por("cep", corta(f.zipCode ?? null, 10));
  por("endereco", corta(f.addressStreet ?? null, 60));
  por("endereco_numero", corta(f.addressNumber ?? null, 60));
  por("complemento", corta(f.addressComplement ?? null, 60));
  por("bairro", corta(f.neighborhood ?? null, 60));
  const uf = corta(f.stateCode ?? null, 2)?.toUpperCase() ?? null;
  por("estado", uf);
  const cidade = corta(f.city ?? null, 40);
  por("cidade", cidade && uf ? `${cidade} (${uf})`.slice(0, 40) : cidade);

  Object.assign(c, fiscalDoOmie(f));
  if (f.simplesNacional === "S" || f.simplesNacional === "N") c.optante_simples_nacional = f.simplesNacional;

  const banco: Record<string, string> = {};
  if (f.bankCode) banco.codigo_banco = f.bankCode.slice(0, 3);
  if (f.bankAgency) banco.agencia = f.bankAgency.slice(0, 10);
  if (f.bankAccount) banco.conta_corrente = f.bankAccount.slice(0, 25);
  if (f.pixKey) banco.cChavePix = f.pixKey.slice(0, 60);
  if (Object.keys(banco).length) c.dadosBancarios = banco;
  return c;
}

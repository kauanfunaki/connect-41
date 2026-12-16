/**
 * A resposta da consulta do CNPJ (BrasilAPI) como campos do cadastro da empresa.
 * Só regra, sem rede: o formulário da Nova empresa e "Trazer do Acessórias"
 * (16/12/2026, FUN-1388) leem pela mesma função.
 */
import { atividadePeloCnae, formatarCnae } from "./camposSped";
import { naturezaJuridicaDaConsulta } from "./naturezaJuridica";

export type CamposDaConsulta = Record<string, string | null | undefined>;

// O corpo é o da BrasilAPI, sem contrato de tipo.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function camposDaConsultaDoCnpj(d: any): {
  /** O que a Receita manda sobre o que está na tela (nome e endereço). */
  troca: CamposDaConsulta;
  /** O que só entra em campo vazio, para não apagar o que a pessoa digitou. */
  completa: CamposDaConsulta;
} {
  // Telefone: a BrasilAPI devolve como "41 99999999".
  const fone = typeof d?.ddd_telefone_1 === "string" ? d.ddd_telefone_1.replace(/\D/g, "") : "";
  return {
    troca: {
      name: d?.razao_social,
      tradeName: d?.nome_fantasia,
      zipCode: d?.cep ? String(d.cep).replace(/\D/g, "").replace(/^(\d{5})(\d{3})$/, "$1-$2") : undefined,
      addressStreet: d?.logradouro,
      addressNumber: d?.numero,
      addressComplement: d?.complemento,
      neighborhood: d?.bairro,
      city: d?.municipio,
      stateCode: d?.uf,
      email: d?.email,
      phone: fone.length >= 8 ? `(${fone.slice(0, 2)}) ${fone.slice(2)}` : undefined,
    },
    completa: {
      codMunicipioIbge: d?.codigo_municipio_ibge ? String(d.codigo_municipio_ibge) : undefined,
      cnaePrincipal: d?.cnae_fiscal ? formatarCnae(d.cnae_fiscal) : undefined,
      cnaeSecundarios: Array.isArray(d?.cnaes_secundarios)
        ? d.cnaes_secundarios
            .map((c: { codigo?: number | string }) => (c?.codigo ? formatarCnae(c.codigo) : ""))
            .filter((c: string) => c && c !== "0")
            .join(", ")
        : undefined,
      naturezaJuridica: naturezaJuridicaDaConsulta(d),
      foundationDate: d?.data_inicio_atividade,
      spedIndAtividade: atividadePeloCnae(d?.cnae_fiscal),
    },
  };
}

/** A consulta no servidor. `null`: não respondeu, não achou ou veio vazia — nunca impede o cadastro. */
export async function consultarCnpjNaReceita(cnpj: string): Promise<{ campos: CamposDaConsulta; situacao: string | null } | null> {
  if (!/^\d{14}$/.test(cnpj)) return null;
  try {
    const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
      cache: "no-store",
      // Sem User-Agent a BrasilAPI responde 403 ao fetch do Node.
      headers: { "User-Agent": "Connect41/1.0", Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const d = (await res.json()) as Record<string, unknown> | null;
    if (!d || typeof d.razao_social !== "string" || !d.razao_social.trim()) return null;
    const { troca, completa } = camposDaConsultaDoCnpj(d);
    const situacao = typeof d.descricao_situacao_cadastral === "string" ? d.descricao_situacao_cadastral.trim().toUpperCase() : "";
    return { campos: { ...troca, ...completa }, situacao: situacao || null };
  } catch {
    return null;
  }
}

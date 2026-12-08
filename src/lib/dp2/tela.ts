// A porta das telas de empresa do DP 2 (11/11/2026): o módulo, a empresa da
// faixa "Trabalhando em" e o que a pessoa pode fazer nela. Desde 06/12/2026
// (MEL-1142), a lista de empresas respeita as que o setor de quem abre vê no
// RH (Setores e módulos › Regras do setor): o Recrutamento, com "Só as do
// escritório", abre as mesmas telas presas às empresas do escritório.

import { canActOnSector, canManageSector } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { filtrarEmpresasDoRh } from "@/lib/setores/empresasDoRhServidor";
import { empresasDoEscritorio } from "@/lib/empresas/doEscritorioServidor";
import { comAsDoEscritorioNoAlto } from "@/lib/empresas/doEscritorio";
import { mexeNaFolha, TEXTO_DA_FOLHA_SO_DO_DONO } from "@/lib/dp2/folhaPeloTambemEm";

export async function abrirTelaDeEmpresaDoDp2(modulo: string, pedida: string | undefined) {
  const { ctx, setor } = await abrirTelaDoModulo(modulo);
  // A empresa do escritório entra no seletor, no alto e marcada, mesmo fora
  // das ativas (07/12/2026, MIG-1173, etapa 4 do DP único, decisão 6): por
  // padrão o DP calcula a folha da própria equipe, que é o quadro dela.
  const doEscritorio = await empresasDoEscritorio(ctx.tenantId);
  const ativas = await empresasDoSeletor(ctx.tenantId);
  const foraDasAtivas = doEscritorio.filter((id) => !ativas.some((e) => e.id === id));
  const todas = [...ativas, ...(foraDasAtivas.length > 0 ? await empresasDoSeletor(ctx.tenantId, foraDasAtivas) : [])];
  const empresas = await filtrarEmpresasDoRh(ctx, comAsDoEscritorioNoAlto(todas, new Set(doEscritorio)));
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, pedida, empresas, { comFoco: true });
  return {
    ctx,
    tenantId: ctx.tenantId,
    escolha,
    empresa,
    foco,
    temEmpresas: empresas.length > 0,
    /** Os setores da tela, o dono primeiro (a regra do salário restrito lê). */
    setores: setor,
    // Agir e gerir pedem o setor dono da tela ou o acesso total: quem entra
    // só pelo "Também em…" consulta (08/12/2026, BUG-1273; a regra em
    // folhaPeloTambemEm.ts). `semFolha` é o motivo, para o botão desabilitado.
    podeAgir: canActOnSector(ctx, setor) && mexeNaFolha(ctx, setor),
    podeGerir: canManageSector(ctx, setor) && mexeNaFolha(ctx, setor),
    semFolha: canActOnSector(ctx, setor) && !mexeNaFolha(ctx, setor) ? TEXTO_DA_FOLHA_SO_DO_DONO : null,
  };
}

export const NOME_DO_TIPO_DE_COMPETENCIA: Record<string, string> = {
  MENSAL: "Folha mensal",
  DECIMO_1: "13º — 1ª parcela",
  DECIMO_2: "13º — 2ª parcela",
};

export const NOME_DA_SITUACAO: Record<string, string> = {
  ABERTA: "Aberta",
  CALCULADA: "Calculada",
  FECHADA: "Fechada",
};

export const TOM_DA_SITUACAO: Record<string, "neutro" | "atencao" | "sucesso" | "marca"> = {
  ABERTA: "atencao",
  CALCULADA: "marca",
  FECHADA: "sucesso",
};

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function nomeDaCompetencia(ano: number, mes: number): string {
  return `${MESES[mes - 1]}/${ano}`;
}

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const brl = (v: number | null | undefined) => (v === null || v === undefined ? "—" : REAIS.format(v));

/** "AAAA-MM" do mês atual em São Paulo. */
export function mesAtual(): string {
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(new Date());
  return partes.slice(0, 7);
}

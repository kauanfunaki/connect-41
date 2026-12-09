// Painel gerencial e relatório montado do DP 2 (01/12/2026, funcionalidade-865),
// com banco. As regras moram em `indicadores.ts` e `relatorioMontado.ts`.

import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { recusaDoDp2 } from "@/lib/dp2/recusaDoDp2";
import { salarioRestritoNoModulo } from "@/lib/dp2/salarioRestritoServidor";
import { nomeExibicao } from "@/lib/companyName";
import { indicadoresDoMes, MESES_DO_PAINEL, type IndicadoresDoMes, type ItemDoIndicador, type TotaisGravados } from "./indicadores";
import type { PedidoDoRelatorio, PessoaDoRelatorio } from "./relatorioMontado";
import { nomeDaCompetencia } from "./tela";

const n = (v: unknown) => Number(v ?? 0);
const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const mesDe = (d: Date) => d.toISOString().slice(0, 7);
const chaveDoMes = (ano: number, mes: number) => `${ano}-${String(mes).padStart(2, "0")}`;

/**
 * A empresa para uma rota de planilha: escritório, módulo do painel e faixa
 * conferidos. `restrito` diz se o salário fica restrito no painel (a regra em
 * src/lib/dp2/salarioRestrito.ts; 08/12/2026, BUG-1273): a rota tira os
 * valores ou recusa.
 */
export async function empresaParaOPainel(companyId: string | null) {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { erro: "Não autenticado", status: 401 } as const;
  if (!(await podeNoModulo(ctx, "dp2_painel", "ver"))) return { erro: "Sem permissão.", status: 403 } as const;
  if (!companyId) return { erro: "Escolha a empresa.", status: 400 } as const;
  const empresa = await getPrisma().company.findFirst({ where: { id: companyId, tenantId: ctx.tenantId }, select: { id: true, name: true, tradeName: true, displayName: true } });
  if (!empresa) return { erro: "Empresa não encontrada.", status: 404 } as const;
  const foraDoFoco = await recusaDoDp2(ctx, [empresa.id]);
  if (foraDoFoco) return { erro: foraDoFoco, status: 403 } as const;
  const restrito = await salarioRestritoNoModulo(ctx, "dp2_painel", empresa.id);
  return { ctx, empresa: { id: empresa.id, nome: nomeExibicao(empresa) }, restrito } as const;
}

// ─── Indicadores ─────────────────────────────────────────────────────────────

/** Os indicadores dos últimos 12 meses fechados da empresa, do mais antigo para o mais recente. */
export async function indicadoresDaEmpresa(tenantId: string, companyId: string): Promise<IndicadoresDoMes[]> {
  const prisma = getPrisma();
  const fechadas = (
    await prisma.dp2Competencia.findMany({
      where: { tenantId, companyId, tipo: "MENSAL", situacao: "FECHADA" },
      orderBy: [{ ano: "desc" }, { mes: "desc" }],
      take: MESES_DO_PAINEL,
      select: { id: true, ano: true, mes: true, tipo: true, situacao: true, totais: true },
    })
  ).reverse();
  if (fechadas.length === 0) return [];

  const primeiro = new Date(Date.UTC(fechadas[0].ano, fechadas[0].mes - 1, 1));
  const ultimo = fechadas[fechadas.length - 1];
  const depoisDoFim = new Date(Date.UTC(ultimo.ano, ultimo.mes, 1));
  const noPeriodo = { gte: primeiro, lt: depoisDoFim };

  const [calculos, admitidos, rescisoes, desligados] = await Promise.all([
    prisma.dp2Calculo.findMany({
      where: { tenantId, competenciaId: { in: fechadas.map((c) => c.id) } },
      select: { competenciaId: true, itens: true, person: { select: { dp2Vinculo: { select: { horasMensais: true } } } } },
    }),
    prisma.person.findMany({ where: { tenantId, currentCompanyId: companyId, type: "COLABORADOR", admissionDate: noPeriodo }, select: { admissionDate: true } }),
    prisma.dp2Rescisao.findMany({ where: { tenantId, companyId, desligamento: noPeriodo }, select: { personId: true, desligamento: true } }),
    prisma.person.findMany({ where: { tenantId, currentCompanyId: companyId, type: "COLABORADOR", dismissalDate: noPeriodo }, select: { id: true, dismissalDate: true } }),
  ]);

  const admissoes = new Map<string, number>();
  for (const p of admitidos) if (p.admissionDate) admissoes.set(mesDe(p.admissionDate), (admissoes.get(mesDe(p.admissionDate)) ?? 0) + 1);
  // Desligamento: a rescisão gravada no DP 2 ou a data de desligamento do cadastro, uma vez por pessoa no mês.
  const desligamentos = new Map<string, Set<string>>();
  const desligar = (mes: string, personId: string) => desligamentos.set(mes, (desligamentos.get(mes) ?? new Set()).add(personId));
  for (const r of rescisoes) desligar(mesDe(r.desligamento), r.personId);
  for (const p of desligados) if (p.dismissalDate) desligar(mesDe(p.dismissalDate), p.id);

  return fechadas.map((c) => {
    const chave = chaveDoMes(c.ano, c.mes);
    return indicadoresDoMes({
      ...c,
      totais: (c.totais as TotaisGravados | null) ?? null,
      calculos: calculos
        .filter((k) => k.competenciaId === c.id)
        .map((k) => ({ horasMensais: k.person.dp2Vinculo?.horasMensais ?? null, itens: ((k.itens as ItemDoIndicador[] | null) ?? []).map((i) => ({ papel: i.papel ?? null, referencia: i.referencia ?? "", valor: n(i.valor) })) })),
      admissoes: admissoes.get(chave) ?? 0,
      desligamentos: desligamentos.get(chave)?.size ?? 0,
    });
  });
}

// ─── Relatório montado ───────────────────────────────────────────────────────

export type DadosDoRelatorioMontado = {
  pessoas: PessoaDoRelatorio[];
  /** As competências mensais calculadas ou fechadas, da mais recente para a mais antiga. */
  competencias: { chave: string; nome: string; situacao: string }[];
  /** A competência usada nos totais e nas rubricas ("AAAA-MM"), ou null se a empresa não tem cálculo. */
  competencia: string | null;
  /** As rubricas que aparecem nos cálculos da competência, pelo código. */
  rubricas: { codigo: string; nome: string; tipo: string }[];
  funcoes: { id: string; nome: string }[];
  centrosDeCusto: { id: string; nome: string }[];
  categorias: string[];
};

type ItemGravado = { codigo?: string; nome?: string; tipo?: string; valor?: unknown };
type EncargosGravados = { total?: unknown } | null;

export async function dadosDoRelatorioMontado(tenantId: string, companyId: string, pedido: PedidoDoRelatorio, hoje: string): Promise<DadosDoRelatorioMontado> {
  const prisma = getPrisma();
  const [pessoas, competencias, funcoes, centros] = await Promise.all([
    prisma.person.findMany({
      where: { tenantId, currentCompanyId: companyId, type: "COLABORADOR" },
      select: {
        id: true,
        name: true,
        cpf: true,
        birthDate: true,
        email: true,
        phone: true,
        pis: true,
        admissionDate: true,
        dismissalDate: true,
        active: true,
        city: true,
        stateCode: true,
        education: true,
        cargo: { select: { name: true } },
        department: { select: { name: true } },
        dp2Vinculo: true,
      },
    }),
    prisma.dp2Competencia.findMany({
      where: { tenantId, companyId, tipo: "MENSAL", situacao: { in: ["CALCULADA", "FECHADA"] } },
      orderBy: [{ ano: "desc" }, { mes: "desc" }],
      select: { id: true, ano: true, mes: true, situacao: true },
    }),
    prisma.dp2Funcao.findMany({ where: { tenantId, companyId }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    prisma.costCenter.findMany({ where: { tenantId, companyId }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
  ]);

  const escolhida = competencias.find((c) => chaveDoMes(c.ano, c.mes) === pedido.competencia) ?? competencias[0] ?? null;
  const calculos = escolhida
    ? await prisma.dp2Calculo.findMany({
        where: { tenantId, competenciaId: escolhida.id },
        select: { personId: true, proventos: true, descontos: true, liquido: true, baseInss: true, inss: true, baseIrrf: true, irrf: true, baseFgts: true, fgts: true, itens: true, encargos: true, provisoes: true },
      })
    : [];

  const rubricas = new Map<string, { codigo: string; nome: string; tipo: string }>();
  const calculoDe = new Map(
    calculos.map((c) => {
      const itens = ((c.itens as ItemGravado[] | null) ?? []).filter((i) => i.codigo).map((i) => {
        if (!rubricas.has(i.codigo!)) rubricas.set(i.codigo!, { codigo: i.codigo!, nome: i.nome ?? "", tipo: i.tipo ?? "" });
        return { codigo: i.codigo!, valor: n(i.valor) };
      });
      return [
        c.personId,
        {
          proventos: n(c.proventos),
          descontos: n(c.descontos),
          liquido: n(c.liquido),
          baseInss: n(c.baseInss),
          inss: n(c.inss),
          baseIrrf: n(c.baseIrrf),
          irrf: n(c.irrf),
          baseFgts: n(c.baseFgts),
          fgts: n(c.fgts),
          encargos: n((c.encargos as EncargosGravados)?.total),
          provisoes: n((c.provisoes as EncargosGravados)?.total),
          itens,
        },
      ] as const;
    })
  );

  const nomeDaFuncao = new Map(funcoes.map((f) => [f.id, f.nome]));
  const nomeDoCentro = new Map(centros.map((c) => [c.id, c.code ? `${c.code} · ${c.name}` : c.name]));
  const categorias = new Set<string>();

  const lidas: PessoaDoRelatorio[] = pessoas.map((p) => {
    const v = p.dp2Vinculo;
    if (v) categorias.add(v.categoria);
    const desligamento = iso(p.dismissalDate);
    return {
      id: p.id,
      nome: p.name,
      cpf: p.cpf,
      nascimento: iso(p.birthDate),
      email: p.email,
      telefone: p.phone,
      pis: p.pis,
      admissao: iso(p.admissionDate),
      desligamento,
      ativo: p.active && !(desligamento && desligamento <= hoje),
      cidade: p.city,
      uf: p.stateCode,
      escolaridade: p.education,
      cargo: p.cargo?.name ?? null,
      departamento: p.department?.name ?? null,
      vinculo: v
        ? {
            matricula: v.matricula,
            categoria: v.categoria,
            salario: n(v.salarioBase),
            tipoSalario: v.tipoSalario,
            horasMensais: v.horasMensais,
            dependentesIrrf: v.dependentesIrrf,
            filhosSalarioFamilia: v.filhosSalarioFamilia,
            insalubridade: v.insalubridade,
            periculosidade: v.periculosidade,
            valeTransporte: v.valeTransporte,
            funcaoId: v.funcaoId,
            funcao: v.funcaoId ? (nomeDaFuncao.get(v.funcaoId) ?? null) : null,
            centroDeCustoId: v.costCenterId,
            centroDeCusto: v.costCenterId ? (nomeDoCentro.get(v.costCenterId) ?? null) : null,
            departamento: v.departamento,
            banco: v.bancoCodigo,
            agencia: v.agencia ? `${v.agencia}${v.agenciaDigito ? `-${v.agenciaDigito}` : ""}` : null,
            conta: v.conta ? `${v.conta}${v.contaDigito ? `-${v.contaDigito}` : ""}` : null,
          }
        : null,
      calculo: calculoDe.get(p.id) ?? null,
    };
  });

  return {
    pessoas: lidas,
    competencias: competencias.map((c) => ({ chave: chaveDoMes(c.ano, c.mes), nome: nomeDaCompetencia(c.ano, c.mes), situacao: c.situacao })),
    competencia: escolhida ? chaveDoMes(escolhida.ano, escolhida.mes) : null,
    rubricas: [...rubricas.values()].sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true })),
    funcoes,
    centrosDeCusto: centros.map((c) => ({ id: c.id, nome: nomeDoCentro.get(c.id)! })),
    categorias: [...categorias].sort(),
  };
}

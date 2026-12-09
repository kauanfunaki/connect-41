// As ferramentas da IA do DP no chat do canto da tela — só leitura.
//
// ─── Duas portas: a tela e o campo sensível ─────────────────────────────────
//
// Como no BPO, cada ferramenta confere o **módulo** da tela que ela espelha
// (`escopo.modulos`, calculado por quem abre o chat com o setor de cada módulo).
// E o DP tem uma segunda porta, que o BPO não tem: **campo sensível**. Salário
// (`SALARIO`) e motivo de afastamento (`DADOS_MEDICOS`) só saem para quem tem a
// permissão do papel (`canViewSensitiveField`). Quem abre o chat manda os grupos
// liberados em `escopo.sensiveis`; sem o grupo, o campo simplesmente não vai ao
// modelo. Não basta pedir ao modelo para "não mostrar": o que ele não recebe,
// ele não vaza.
//
// ─── O DP único (07/12/2026, MIG-1173, etapa 2) ─────────────────────────────
//
// A Ceci do DP lia o DP atual (`vacations`, `absences`, `terminations`), que a
// etapa 5 apaga. Agora lê o DP que calcula a folha (o antigo DP 2): o contrato
// (`Dp2Vinculo`), as férias gravadas (`Dp2Ferias`) e os períodos aquisitivos,
// a rescisão gravada (`Dp2Rescisao`) e os afastamentos (S-2230 do eSocial) —
// pelo mesmo leitor da Agenda, dos alertas e dos Indicadores
// (`src/lib/dp/cicloServidor.ts`). As portas são as telas do DP: Colaboradores,
// Férias, Rescisões e eSocial. As horas extras seguem na tela de aprovação.
//
// Os prazos: férias que vencem em até 30 dias (o aviso do sino) e o prazo de
// 10 dias do art. 477 §6º da CLT.

import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { ContextoDaFerramenta, FerramentaRegistrada } from "@/lib/ia/ferramentas";
import { nomeExibicao } from "@/lib/companyName";
import { chavesLegiveis, linkDaTela, situacaoLegivel } from "@/lib/ia/legivel";
import { DIAS_DO_AVISO_DAS_FERIAS } from "@/lib/ferias/regras";
import { MOTIVO_LABEL, type MotivoCanonico } from "@/lib/rescisao/motivos";
import { afastamentoAbertoNoDia, emGozoNoDia, enderecoNoDp, nomeDoMotivo, prazoDaRescisao, rescisaoEmAndamento, retornoDoGozo, situacaoDoDia } from "@/lib/dp/ciclo";
import { afastamentosDoDp, feriasDoDp, feriasEmAbertoDoDp, rescisoesDoDp, situacoesNoDiaDoDp } from "@/lib/dp/cicloServidor";
import type { PersonEmploymentStatus } from "@/generated/prisma/enums";

/** A situação do colaborador como a ficha escreve (`PersonHeader`). */
const SITUACAO_DO_COLABORADOR: Readonly<Record<string, string>> = {
  ADMISSAO_EM_ANDAMENTO: "admissão em andamento",
  ATIVO: "ativo",
  EM_FERIAS: "em férias",
  AFASTADO: "afastado",
  DESLIGADO: "desligado",
};

/** O prazo de pagamento da rescisão (art. 477 §6º) em palavras. */
const PRAZO_DA_RESCISAO: Readonly<Record<string, string>> = { VENCIDO: "vencido", VENCE_HOJE: "vence hoje", NO_PRAZO: "no prazo" };

/** A ficha do colaborador, para a Ceci apontar a pessoa pelo nome — e não pelo id. */
const fichaDoColaborador = (pessoa: { id: string; name: string }) => linkDaTela(pessoa.name, `/pessoas/${pessoa.id}`);

/** As telas do DP que cada ferramenta espelha (os endereços `/dp2/…` ficam, decisão 5 do DP único). */
export const MODULOS_DO_DP = {
  dp2_colaboradores: "/dp2/colaboradores",
  dp2_ferias: "/dp2/ferias",
  dp2_rescisoes: "/dp2/rescisoes",
  dp2_esocial: "/dp2/esocial",
  dp_horas_extras: "/horas-extras",
} as const;

export type ModuloDoDp = keyof typeof MODULOS_DO_DP;

function lista(ctx: ContextoDaFerramenta, chave: string): Set<string> {
  return new Set((ctx.escopo[chave] ?? "").split(",").map((m) => m.trim()).filter(Boolean));
}

export function exigirModuloDoDp(ctx: ContextoDaFerramenta, modulo: ModuloDoDp): void {
  if (!lista(ctx, "modulos").has(modulo)) throw new Error(`Você não tem acesso à tela ${MODULOS_DO_DP[modulo]}.`);
}

/** O campo sensível pode ir ao modelo? Só se o grupo veio liberado de quem abriu o chat. */
export function podeVerSensivel(ctx: ContextoDaFerramenta, grupo: "SALARIO" | "DADOS_MEDICOS"): boolean {
  return lista(ctx, "sensiveis").has(grupo);
}

const DIA = 24 * 60 * 60 * 1000;
/** A mesma antecedência do alerta de férias vencendo. */
export const DIAS_DE_AVISO_DAS_FERIAS = DIAS_DO_AVISO_DAS_FERIAS;

const data = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const hojeIso = () => new Date().toISOString().slice(0, 10);

async function empresaOpcional(argumentos: Record<string, unknown>, ctx: ContextoDaFerramenta) {
  const id = typeof argumentos.empresaId === "string" ? argumentos.empresaId.trim() : "";
  if (!id) return null;
  const e = await getPrisma().company.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { id: true, name: true, displayName: true } });
  if (!e) throw new Error("Empresa não encontrada. Use buscar_empresa para achar o id.");
  return e;
}

/** O `where` de pessoa colaboradora, do tenant, opcionalmente de uma empresa. */
export function recorteDeColaborador(ctx: ContextoDaFerramenta, empresaId: string | null): Prisma.PersonWhereInput {
  return { tenantId: ctx.tenantId, type: "COLABORADOR", ...(empresaId ? { currentCompanyId: empresaId } : {}) };
}

const EMPRESA_OPCIONAL = { type: "string", description: "O id de buscar_empresa, ou \"\" para todas as empresas" } as const;
const SO_EMPRESA = {
  type: "object",
  properties: { empresaId: EMPRESA_OPCIONAL },
  required: ["empresaId"],
  additionalProperties: false,
} as const;

const LINHAS = 40;

/** O nome do motivo da rescisão (os motivos do cálculo do DP). */
const motivoDaRescisao = (m: string) => MOTIVO_LABEL[m as MotivoCanonico] ?? situacaoLegivel(m);

export const FERRAMENTAS_DE_DP: Record<string, FerramentaRegistrada> = {
  colaboradores_da_empresa: {
    def: {
      nome: "colaboradores_da_empresa",
      descricao:
        "Os colaboradores de uma empresa: quantos em cada situação (ativo, em férias, afastado, admissão em andamento, desligado), quantos têm contrato no DP (entram no cálculo da folha) e a lista com cargo e data de admissão.",
      parametros: {
        type: "object",
        properties: {
          empresaId: { type: "string", description: "O id de buscar_empresa" },
          incluirDesligados: { type: "boolean", description: "true para listar também os desligados; normalmente false" },
        },
        required: ["empresaId", "incluirDesligados"],
        additionalProperties: false,
      },
      natureza: "leitura",
    },
    executar: async (args, ctx) => {
      exigirModuloDoDp(ctx, "dp2_colaboradores");
      const empresa = await empresaOpcional(args, ctx);
      if (!empresa) throw new Error("Informe a empresa.");
      const where = recorteDeColaborador(ctx, empresa.id);
      const salario = podeVerSensivel(ctx, "SALARIO");
      const prisma = getPrisma();
      const [todas, pessoas] = await Promise.all([
        prisma.person.findMany({ where, select: { id: true, employmentStatus: true }, take: 5000 }),
        prisma.person.findMany({
          where: { ...where, ...(args.incluirDesligados === true ? {} : { employmentStatus: { not: "DESLIGADO" } }) },
          orderBy: { name: "asc" },
          take: 200,
          select: {
            id: true,
            name: true,
            employmentStatus: true,
            admissionDate: true,
            currentSalary: true,
            cargo: { select: { name: true } },
            dp2Vinculo: { select: { salarioBase: true, tipoSalario: true } },
          },
        }),
      ]);
      // "Em férias" e "Afastado" vêm do DP no dia, não do campo gravado, que o
      // DP único não mantém (08/12/2026, BUG-1273; a regra em src/lib/dp/ciclo.ts).
      const noDp = await situacoesNoDiaDoDp(ctx.tenantId, todas.filter((p) => p.employmentStatus !== "DESLIGADO").map((p) => p.id), hojeIso());
      const situacaoDe = (p: { id: string; employmentStatus: PersonEmploymentStatus }) => situacaoDoDia(p.employmentStatus, noDp.get(p.id));
      const porSituacao: Record<string, number> = {};
      for (const p of todas) porSituacao[situacaoDe(p)] = (porSituacao[situacaoDe(p)] ?? 0) + 1;
      return {
        empresa: nomeExibicao(empresa),
        porSituacao: chavesLegiveis(porSituacao, SITUACAO_DO_COLABORADOR),
        comContratoNoDp: pessoas.filter((p) => p.dp2Vinculo).length,
        link: linkDaTela("Abrir os colaboradores da empresa", `/dp2/colaboradores?empresa=${empresa.id}`),
        mostrando: Math.min(pessoas.length, LINHAS),
        ...(salario ? {} : { aviso: "Salário omitido: seu perfil não tem acesso a esse dado." }),
        colaboradores: pessoas.slice(0, LINHAS).map((p) => {
          const valor = p.dp2Vinculo ? Number(p.dp2Vinculo.salarioBase) : p.currentSalary === null ? null : Number(p.currentSalary);
          return {
            nome: p.name,
            cargo: p.cargo?.name ?? null,
            situacao: situacaoLegivel(situacaoDe(p), SITUACAO_DO_COLABORADOR),
            admissao: data(p.admissionDate),
            contratoNoDp: p.dp2Vinculo ? "sim" : "não (fora do cálculo da folha)",
            ...(salario ? { salario: valor, ...(p.dp2Vinculo && p.dp2Vinculo.tipoSalario !== "MENSAL" ? { salarioPor: p.dp2Vinculo.tipoSalario === "HORISTA" ? "hora" : "hora-aula" } : {}) } : {}),
            link: fichaDoColaborador(p),
          };
        }),
      };
    },
  },

  buscar_colaborador: {
    def: {
      nome: "buscar_colaborador",
      descricao: "Procura um colaborador pelo nome, em todas as empresas: empresa, cargo, situação, admissão, e férias marcadas, afastamento em aberto ou rescisão gravada.",
      parametros: {
        type: "object",
        properties: { nome: { type: "string", description: "Nome ou parte do nome" } },
        required: ["nome"],
        additionalProperties: false,
      },
      natureza: "leitura",
    },
    executar: async (args, ctx) => {
      exigirModuloDoDp(ctx, "dp2_colaboradores");
      const nome = typeof args.nome === "string" ? args.nome.trim() : "";
      if (nome.length < 3) throw new Error("Informe ao menos 3 letras do nome.");
      const medico = podeVerSensivel(ctx, "DADOS_MEDICOS");
      const hoje = hojeIso();
      const pessoas = await getPrisma().person.findMany({
        where: { ...recorteDeColaborador(ctx, null), name: { contains: nome } },
        orderBy: { name: "asc" },
        take: 10,
        select: {
          id: true,
          name: true,
          employmentStatus: true,
          admissionDate: true,
          dismissalDate: true,
          cargo: { select: { name: true } },
          currentCompany: { select: { name: true, displayName: true } },
          dp2Vinculo: { select: { id: true } },
        },
      });
      const ids = pessoas.map((p) => p.id);
      const [ferias, afastamentos, rescisoes] = ids.length
        ? await Promise.all([
            feriasDoDp(ctx.tenantId, { personIds: ids }, { inicioGozo: { gte: new Date(Date.now() - 31 * DIA) } }, 50),
            afastamentosDoDp(ctx.tenantId, { personIds: ids }),
            rescisoesDoDp(ctx.tenantId, { personIds: ids }, {}, 20),
          ])
        : [[], [], []];
      return pessoas.map((p) => {
        const rescisao = rescisoes.find((r) => r.personId === p.id);
        return {
          nome: p.name,
          empresa: p.currentCompany ? nomeExibicao(p.currentCompany) : null,
          cargo: p.cargo?.name ?? null,
          situacao: situacaoLegivel(p.employmentStatus, SITUACAO_DO_COLABORADOR),
          admissao: data(p.admissionDate),
          contratoNoDp: p.dp2Vinculo ? "sim" : "não (fora do cálculo da folha)",
          link: fichaDoColaborador(p),
          ferias: ferias
            .filter((f) => f.personId === p.id && retornoDoGozo(f.inicioGozo, f.diasGozo) > hoje)
            .map((f) => ({ inicio: data(f.inicioGozo), dias: f.diasGozo, retorno: retornoDoGozo(f.inicioGozo, f.diasGozo), emGozo: emGozoNoDia(f.inicioGozo, f.diasGozo, hoje) })),
          afastamentos: afastamentos
            .filter((a) => a.personId === p.id && afastamentoAbertoNoDia(a, hoje))
            .map((a) => ({ inicio: a.inicio, retornoPrevisto: a.fim, ...(medico ? { motivo: nomeDoMotivo(a.motivo) } : {}) })),
          rescisao: rescisao
            ? { desligamento: data(rescisao.desligamento), motivo: motivoDaRescisao(rescisao.motivo), pagaEm: data(rescisao.dataPagamento) }
            : null,
        };
      });
    },
  },

  ferias_do_dp: {
    def: {
      nome: "ferias_do_dp",
      descricao:
        "Férias: as em gozo agora, as marcadas para começar, e as que VENCEM em até 30 dias ou já venceram (fim do período concessivo com saldo — férias vencidas são pagas em dobro).",
      parametros: {
        type: "object",
        properties: {
          empresaId: EMPRESA_OPCIONAL,
          recorte: { type: "string", enum: ["vencendo", "em_gozo", "todas_em_aberto"] },
        },
        required: ["empresaId", "recorte"],
        additionalProperties: false,
      },
      natureza: "leitura",
    },
    executar: async (args, ctx) => {
      exigirModuloDoDp(ctx, "dp2_ferias");
      const empresa = await empresaOpcional(args, ctx);
      const filtro = empresa ? { companyIds: [empresa.id] } : {};
      const agora = new Date();
      const hoje = hojeIso();
      const link = linkDaTela("Abrir as férias", empresa ? `/dp2/ferias?empresa=${empresa.id}` : "/dp2/ferias");

      if (args.recorte === "em_gozo") {
        const gravadas = await feriasDoDp(ctx.tenantId, filtro, { inicioGozo: { gte: new Date(agora.getTime() - 31 * DIA), lte: agora } });
        const emGozo = gravadas.filter((f) => emGozoNoDia(f.inicioGozo, f.diasGozo, hoje));
        return {
          empresa: empresa ? nomeExibicao(empresa) : "todas",
          quantidade: emGozo.length,
          link,
          ferias: emGozo.slice(0, LINHAS).map((f) => ({
            colaborador: f.person.name,
            empresa: f.person.currentCompany ? nomeExibicao(f.person.currentCompany) : null,
            inicio: data(f.inicioGozo),
            dias: f.diasGozo,
            retorno: retornoDoGozo(f.inicioGozo, f.diasGozo),
            link: fichaDoColaborador(f.person),
          })),
        };
      }

      const emAberto = await feriasEmAbertoDoDp(ctx.tenantId, filtro, agora);
      const limite = new Date(agora.getTime() + DIAS_DE_AVISO_DAS_FERIAS * DIA);
      const linhas = emAberto
        .flatMap((p) => p.periodos.map((per) => ({ p, per })))
        .filter(({ per }) => args.recorte !== "vencendo" || per.concessivoFim <= limite)
        .sort((a, b) => a.per.concessivoFim.getTime() - b.per.concessivoFim.getTime());
      return {
        empresa: empresa ? nomeExibicao(empresa) : "todas",
        quantidade: linhas.length,
        link: args.recorte === "vencendo" ? linkDaTela("Abrir as férias perto de vencer", empresa ? `/dp2/ferias?empresa=${empresa.id}` : "/dp2/ferias") : link,
        ferias: linhas.slice(0, LINHAS).map(({ p, per }) => {
          const dias = Math.round((per.concessivoFim.getTime() - agora.getTime()) / DIA);
          return {
            colaborador: p.nome,
            empresa: p.empresa ? nomeExibicao(p.empresa) : null,
            periodoAquisitivoDesde: per.aquisitivoInicio,
            diasASaldo: per.saldo,
            limiteParaTirar: data(per.concessivoFim),
            situacaoDoLimite: dias < 0 ? `vencidas há ${-dias} dias (em dobro)` : `vencem em ${dias} dias`,
            proximoGozoMarcado: data(p.proximoGozo),
            link: fichaDoColaborador({ id: p.personId, name: p.nome }),
          };
        }),
      };
    },
  },

  rescisoes_em_andamento: {
    def: {
      nome: "rescisoes_em_andamento",
      descricao:
        "Rescisões gravadas no DP ainda sem a data de pagamento, com o motivo e o prazo legal de pagamento (10 dias do término — CLT art. 477 §6º): no prazo, vence hoje ou vencido.",
      parametros: SO_EMPRESA as unknown as Record<string, unknown>,
      natureza: "leitura",
    },
    executar: async (args, ctx) => {
      exigirModuloDoDp(ctx, "dp2_rescisoes");
      const empresa = await empresaOpcional(args, ctx);
      const hoje = new Date();
      const gravadas = await rescisoesDoDp(
        ctx.tenantId,
        empresa ? { companyIds: [empresa.id] } : {},
        { dataPagamento: null, desligamento: { gte: new Date(hoje.getTime() - 45 * DIA) } },
        200
      );
      const linhas = gravadas.filter((r) => rescisaoEmAndamento(r.desligamento, r.dataPagamento, hoje));
      return {
        quantidade: linhas.length,
        link: linkDaTela("Abrir as rescisões", empresa ? `/dp2/rescisoes?empresa=${empresa.id}` : "/dp2/rescisoes"),
        rescisoes: linhas.slice(0, LINHAS).map((r) => {
          const prazo = prazoDaRescisao(r.desligamento, r.dataPagamento, hoje);
          return {
            colaborador: r.person.name,
            empresa: r.person.currentCompany ? nomeExibicao(r.person.currentCompany) : null,
            motivo: motivoDaRescisao(r.motivo),
            desligamento: data(r.desligamento),
            prazoDePagamento: { ate: data(prazo.ate), situacao: situacaoLegivel(prazo.status, PRAZO_DA_RESCISAO), diasRestantes: prazo.diasRestantes },
            link: linkDaTela(r.person.name, enderecoNoDp("rescisao", { personId: r.personId, companyId: r.companyId })),
          };
        }),
      };
    },
  },

  afastamentos_ativos: {
    def: {
      nome: "afastamentos_ativos",
      descricao: "Afastamentos em aberto hoje (S-2230 gerados no eSocial do DP), com início e retorno previsto.",
      parametros: SO_EMPRESA as unknown as Record<string, unknown>,
      natureza: "leitura",
    },
    executar: async (args, ctx) => {
      exigirModuloDoDp(ctx, "dp2_esocial");
      const empresa = await empresaOpcional(args, ctx);
      const medico = podeVerSensivel(ctx, "DADOS_MEDICOS");
      const hoje = hojeIso();
      const abertos = (await afastamentosDoDp(ctx.tenantId, empresa ? { companyIds: [empresa.id] } : {})).filter((a) => afastamentoAbertoNoDia(a, hoje));
      return {
        quantidade: abertos.length,
        link: linkDaTela("Abrir o eSocial do DP", empresa ? `/dp2/esocial?empresa=${empresa.id}` : "/dp2/esocial"),
        ...(medico ? {} : { aviso: "Motivo omitido: seu perfil não tem acesso a dados médicos." }),
        afastamentos: abertos.slice(0, LINHAS).map((a) => ({
          colaborador: a.nome,
          empresa: a.empresa ? nomeExibicao(a.empresa) : null,
          inicio: a.inicio,
          retornoPrevisto: a.fim,
          link: fichaDoColaborador({ id: a.personId, name: a.nome }),
          ...(medico ? { motivo: nomeDoMotivo(a.motivo) } : {}),
        })),
      };
    },
  },

  horas_extras_pendentes: {
    def: {
      nome: "horas_extras_pendentes",
      descricao: "Horas extras lançadas e ainda não aprovadas (lançadas ou aguardando aprovação), com o total de horas por colaborador, e quantas aprovadas ainda não entraram na folha (a aprovada vira lançamento na competência do mês).",
      parametros: SO_EMPRESA as unknown as Record<string, unknown>,
      natureza: "leitura",
    },
    executar: async (args, ctx) => {
      exigirModuloDoDp(ctx, "dp_horas_extras");
      const empresa = await empresaOpcional(args, ctx);
      const linhas = await getPrisma().overtimeEntry.findMany({
        where: {
          tenantId: ctx.tenantId,
          status: { in: ["LANCADO", "PENDENTE_APROVACAO"] },
          ...(empresa ? { person: { currentCompanyId: empresa.id } } : {}),
        },
        orderBy: { date: "asc" },
        take: 500,
        select: { overtimeHours: true, status: true, date: true, personId: true, person: { select: { name: true } } },
      });
      const porPessoa = new Map<string, { colaborador: string; horas: number; lancamentos: number; maisAntigo: string | null; link: string }>();
      for (const l of linhas) {
        const p = porPessoa.get(l.personId) ?? {
          colaborador: l.person.name,
          horas: 0,
          lancamentos: 0,
          maisAntigo: data(l.date),
          link: fichaDoColaborador({ id: l.personId, name: l.person.name }),
        };
        p.horas += Number(l.overtimeHours ?? 0);
        p.lancamentos++;
        porPessoa.set(l.personId, p);
      }
      // As aprovadas que ainda não entraram na folha (sem competência aberta ou
      // sem contrato): a aprovação leva à competência (etapa 3 do DP único).
      const aprovadasForaDaFolha = await getPrisma().overtimeEntry.count({
        where: { tenantId: ctx.tenantId, status: "APROVADO", ...(empresa ? { person: { currentCompanyId: empresa.id } } : {}) },
      });
      return {
        lancamentos: linhas.length,
        aprovadasForaDaFolha,
        link: linkDaTela("Abrir as horas extras", "/horas-extras"),
        porColaborador: [...porPessoa.values()]
          .map((p) => ({ ...p, horas: Math.round(p.horas * 100) / 100 }))
          .sort((a, b) => b.horas - a.horas)
          .slice(0, LINHAS),
      };
    },
  },
};

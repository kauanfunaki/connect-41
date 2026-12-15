// O que o DP mostra na ficha da pessoa (09/12/2026, MEL-1280, escolhas F1, F2,
// F3 e X24 da página de opções do DP), lido do banco.
//
// - F1: o resumo do contrato do DP, só leitura (Categoria · Salário, com a
//   restrição · Horário · Centro de custo · Dependentes no IRRF), com "Abrir o
//   contrato no DP". Antes a aba "Dados trabalhistas" mostrava a jornada e a
//   carga horária da ficha, que a folha não usa.
// - F2: os atalhos que só redirecionavam viraram linhas de resumo com o dado e
//   o destino ("Férias · 1 período a gozar, vence em 12/03/2027 → Abrir no DP").
// - F3: a página do rascunho do S-2200 saiu; a linha "Admissão no eSocial
//   (S-2200)" lê a fila real do eSocial.
// - X24: os treinamentos (com o "Válido até") e as avaliações (média e prazo)
//   numa aba da ficha.
//
// Cada linha só aparece para quem alcança o módulo da tela de destino (o
// mesmo gate dos atalhos de antes): `alcancados` vem da ficha.

import type { AuthContext } from "@/lib/auth/context";
import { getPrisma } from "@/lib/prisma";
import { formatCalendarDate } from "@/lib/format";
import { afastamentoAbertoNoDia, enderecoNoDp, nomeDoMotivo } from "@/lib/dp/ciclo";
import { afastamentosDoDp, feriasEmAbertoDoDp } from "@/lib/dp/cicloServidor";
import { avisosDasEmpresas } from "@/lib/dp2/servidor";
import { CATEGORIAS } from "@/lib/dp2/categorias";
import { salarioRestritoNoModulo } from "@/lib/dp2/salarioRestritoServidor";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";
import { calcularValidade } from "@/lib/relatoriosRH";

const DIA = 86_400_000;
const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
const data = (d: Date) => formatCalendarDate(d);
const dataIso = (iso: string) => iso.split("-").reverse().join("/");

export type ContratoNaFicha = {
  categoria: string;
  /** O salário escrito; `restrito` com o porquê; nulo quando quem abre não alcança o contrato. */
  salario: { texto: string } | { restrito: string } | null;
  horario: string | null;
  centroDeCusto: string | null;
  departamento: string | null;
  dependentesIrrf: number;
  /** O contrato da pessoa em DP › Colaboradores; nulo sem o módulo. */
  href: string | null;
};

export type LinhaDoDp = {
  chave: string;
  rotulo: string;
  resumo: string;
  /** Pede atenção (vencido, pendência). */
  atencao?: boolean;
  destino?: { href: string; rotulo: string };
};

export type ResumoDoDp = { contrato: ContratoNaFicha | null; linhas: LinhaDoDp[]; companyId: string | null };

export async function resumoDoDpNaFicha(
  ctx: AuthContext,
  pessoa: { id: string; currentCompanyId: string | null; dismissalDate: Date | null },
  fichaDaPessoa: string,
  alcancados: ReadonlySet<string>
): Promise<ResumoDoDp> {
  const prisma = getPrisma();
  const tenantId = ctx.tenantId;
  const hoje = new Date();
  const hojeIso = hoje.toISOString().slice(0, 10);
  const vinculo = await prisma.dp2Vinculo.findFirst({
    where: { personId: pessoa.id, tenantId },
    select: { companyId: true, categoria: true, salarioBase: true, tipoSalario: true, horarioId: true, costCenterId: true, departamento: true, dependentesIrrf: true },
  });
  const companyId = pessoa.currentCompanyId ?? vinculo?.companyId ?? null;
  const p = { personId: pessoa.id, companyId };
  const pode = (m: string) => alcancados.has(m);

  // ─── F1: o resumo do contrato ────────────────────────────────────────────
  let contrato: ContratoNaFicha | null = null;
  if (vinculo) {
    const [horario, centro, restrito] = await Promise.all([
      vinculo.horarioId ? prisma.dp2Horario.findFirst({ where: { id: vinculo.horarioId, tenantId }, select: { nome: true, entrada: true, saida: true } }) : null,
      vinculo.costCenterId ? prisma.costCenter.findFirst({ where: { id: vinculo.costCenterId, tenantId }, select: { name: true } }) : null,
      // O salário respeita a mesma regra do contrato no DP (TELAS_COM_SALARIO).
      pode("dp2_colaboradores") ? salarioRestritoNoModulo(ctx, "dp2_colaboradores", vinculo.companyId) : Promise.resolve(null),
    ]);
    const salarioTexto = `${brl(Number(vinculo.salarioBase))}${vinculo.tipoSalario === "HORISTA" ? " por hora" : " por mês"}`;
    contrato = {
      categoria: CATEGORIAS.find(([k]) => k === vinculo.categoria)?.[1] ?? vinculo.categoria,
      salario: !pode("dp2_colaboradores") ? null : restrito ? { restrito: TEXTO_DO_SALARIO_RESTRITO[restrito] } : { texto: salarioTexto },
      horario: horario ? `${horario.nome} · ${horario.entrada}–${horario.saida}` : null,
      centroDeCusto: centro?.name ?? null,
      departamento: vinculo.departamento,
      dependentesIrrf: vinculo.dependentesIrrf,
      href: pode("dp2_colaboradores") ? enderecoNoDp("contrato", p) : null,
    };
  }

  // ─── F2 e F3: as linhas de resumo ────────────────────────────────────────
  const linhas: LinhaDoDp[] = [];
  const [ferias, afastamentos, avisos, ultimoAso, admissao, horasPendentes, diasDeEscala] = await Promise.all([
    pode("dp2_ferias") && vinculo ? feriasEmAbertoDoDp(tenantId, { personIds: [pessoa.id] }) : Promise.resolve([]),
    pode("dp2_esocial") ? afastamentosDoDp(tenantId, { personIds: [pessoa.id] }) : Promise.resolve([]),
    pode("dp2_esocial") && vinculo && companyId ? avisosDasEmpresas(tenantId, [companyId], hojeIso) : Promise.resolve([]),
    pode("dp2_esocial") ? prisma.dp2EventoEsocial.findFirst({ where: { tenantId, personId: pessoa.id, tipo: "S-2220", situacao: { notIn: ["REJEITADO", "EXCLUIDO", "TESTE"] } }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }) : null,
    pode("dp2_esocial")
      ? prisma.dp2EventoEsocial.findFirst({ where: { tenantId, personId: pessoa.id, tipo: { in: ["S-2200", "S-2300"] } }, orderBy: { createdAt: "desc" }, select: { tipo: true, situacao: true, pendencias: true, enviadoEm: true, updatedAt: true } })
      : null,
    pode("dp_horas_extras") ? prisma.overtimeEntry.count({ where: { tenantId, personId: pessoa.id, status: { in: ["LANCADO", "PENDENTE_APROVACAO"] } } }) : Promise.resolve(0),
    pode("dp_escalas") ? prisma.scheduleEntry.count({ where: { tenantId, personId: pessoa.id, date: { gte: new Date(`${hojeIso}T00:00:00Z`) }, status: { not: "CANCELADA" } } }) : Promise.resolve(0),
  ]);

  if (pode("dp2_ferias")) {
    const periodos = ferias.flatMap((f) => f.periodos);
    const primeiro = [...periodos].sort((a, b) => a.concessivoFim.getTime() - b.concessivoFim.getTime())[0];
    const emDobro = periodos.some((x) => x.situacao === "EM_DOBRO");
    linhas.push({
      chave: "ferias",
      rotulo: "Férias",
      resumo: !vinculo
        ? "Disponível quando o DP criar o contrato"
        : !primeiro
          ? "Nenhum período a gozar"
          : `${periodos.length} ${periodos.length === 1 ? "período" : "períodos"} a gozar${emDobro ? ", em dobro" : `, vence em ${data(primeiro.concessivoFim)}`}`,
      atencao: emDobro,
      destino: vinculo ? { href: enderecoNoDp("ferias", p), rotulo: "Abrir no DP" } : undefined,
    });
  }

  if (pode("dp2_esocial")) {
    const aberto = afastamentos.find((a) => afastamentoAbertoNoDia(a, hojeIso));
    linhas.push({
      chave: "afastamentos",
      rotulo: "Afastamentos",
      resumo: aberto ? `Afastado desde ${dataIso(aberto.inicio)} · ${nomeDoMotivo(aberto.motivo)}${aberto.fim ? `, até ${dataIso(aberto.fim)}` : ""}` : afastamentos.length ? "Nenhum em aberto" : "Nenhum afastamento",
      destino: { href: enderecoNoDp("afastamento", p), rotulo: afastamentos.length ? "Ver no eSocial" : "Lançar no eSocial" },
    });
  }

  if (pode("dp2_rescisoes")) {
    linhas.push({
      chave: "rescisao",
      rotulo: "Rescisão",
      resumo: pessoa.dismissalDate ? `Desligamento em ${data(pessoa.dismissalDate)}` : "—",
      destino: { href: enderecoNoDp("rescisao", p), rotulo: pessoa.dismissalDate ? "Abrir no DP" : "Calcular no DP" },
    });
  }

  if (pode("dp_horas_extras")) {
    linhas.push({
      chave: "horas-extras",
      rotulo: "Horas extras",
      resumo: horasPendentes ? `${horasPendentes} ${horasPendentes === 1 ? "pendente" : "pendentes"} de aprovação` : "Nenhuma pendente",
      atencao: horasPendentes > 0,
      destino: { href: `${fichaDaPessoa}/horas-extras`, rotulo: "Abrir" },
    });
  }

  if (pode("dp2_esocial")) {
    const aso = avisos.find((a) => a.personId === pessoa.id && a.tipo === "ASO_PERIODICO");
    const dias = aso ? Math.ceil((new Date(`${aso.data}T00:00:00Z`).getTime() - new Date(`${hojeIso}T00:00:00Z`).getTime()) / DIA) : null;
    linhas.push({
      chave: "aso",
      rotulo: "ASO",
      resumo: aso
        ? aso.vencido
          ? `Periódico venceu em ${dataIso(aso.data)}`
          : `Periódico vence em ${dias} ${dias === 1 ? "dia" : "dias"}`
        : ultimoAso
          ? `Último gerado em ${data(ultimoAso.createdAt)}`
          : "Nenhum ASO no eSocial",
      atencao: Boolean(aso),
      destino: { href: enderecoNoDp("aso", p), rotulo: "Gerar ASO" },
    });

    // F3: a admissão no eSocial pela fila real.
    const fila = (tipo: string) => `/dp/esocial?${new URLSearchParams({ ...(companyId ? { empresa: companyId } : {}), tipo, pessoa: pessoa.id })}`;
    const gerar = `/dp/esocial?${new URLSearchParams({ ...(companyId ? { empresa: companyId } : {}), gerar: "S-2200", pessoa: pessoa.id })}`;
    const pendencias = admissao ? (((admissao.pendencias as unknown as { bloqueia?: boolean }[] | null) ?? []).filter((x) => x.bloqueia).length) : 0;
    const rotulo = `Admissão no eSocial (${admissao?.tipo ?? "S-2200"})`;
    if (!vinculo) linhas.push({ chave: "s2200", rotulo, resumo: "Disponível quando o DP criar o contrato" });
    else if (!admissao) linhas.push({ chave: "s2200", rotulo, resumo: "Ainda não gerada", destino: { href: gerar, rotulo: "Gerar no eSocial" } });
    else if (admissao.situacao === "ACEITO") linhas.push({ chave: "s2200", rotulo, resumo: `Aceito em ${data(admissao.enviadoEm ?? admissao.updatedAt)}`, destino: { href: fila(admissao.tipo), rotulo: "Ver no eSocial" } });
    else if (admissao.situacao === "PENDENCIA")
      linhas.push({ chave: "s2200", rotulo, resumo: `${pendencias || 1} ${pendencias === 1 || !pendencias ? "pendência" : "pendências"}`, atencao: true, destino: { href: fila(admissao.tipo), rotulo: "Corrigir" } });
    else if (admissao.situacao === "REJEITADO") linhas.push({ chave: "s2200", rotulo, resumo: "Rejeitado pelo eSocial", atencao: true, destino: { href: fila(admissao.tipo), rotulo: "Corrigir" } });
    else if (admissao.situacao === "PRONTO") linhas.push({ chave: "s2200", rotulo, resumo: "Pronto, esperando o envio", destino: { href: fila(admissao.tipo), rotulo: "Ver no eSocial" } });
    else linhas.push({ chave: "s2200", rotulo, resumo: admissao.situacao === "ENVIADO" ? "Enviado, esperando o retorno" : "Gerada", destino: { href: fila(admissao.tipo), rotulo: "Ver no eSocial" } });
  }

  if (pode("dp_escalas")) {
    linhas.push({
      chave: "escala",
      rotulo: "Escala de trabalho",
      resumo: diasDeEscala ? `${diasDeEscala} ${diasDeEscala === 1 ? "dia" : "dias"} na escala a partir de hoje` : "Nenhum dia na escala a partir de hoje",
      destino: { href: `${fichaDaPessoa}/escala`, rotulo: "Abrir" },
    });
  }

  if (pode("dp2_colaboradores") && vinculo) {
    linhas.push({ chave: "beneficios", rotulo: "Benefícios", resumo: "VR, VA, plano de saúde e vale-transporte no contrato do DP", destino: { href: enderecoNoDp("contrato", p), rotulo: "Abrir no DP" } });
  }

  return { contrato, linhas, companyId };
}

// ─── X24: Desenvolvimento ──────────────────────────────────────────────────

export type TreinamentoNaFicha = { id: string; nome: string; href: string; turma: string; situacao: string; status: string; validoAte: Date | null };
export type AvaliacaoNaFicha = { id: string; ciclo: string; href: string; data: string; media: number | null; prazo: Date | null };

export async function desenvolvimentoDaFicha(tenantId: string, personId: string, alcancados: ReadonlySet<string>) {
  const prisma = getPrisma();
  const [participacoes, avaliacoes] = await Promise.all([
    alcancados.has("dp_treinamentos")
      ? prisma.trainingParticipant.findMany({
          where: { tenantId, personId },
          orderBy: { createdAt: "desc" },
          select: { id: true, status: true, class: { select: { id: true, date: true, training: { select: { id: true, name: true, validityMonths: true } } } } },
        })
      : null,
    alcancados.has("dp_avaliacoes")
      ? prisma.evaluation.findMany({
          where: { tenantId, personId },
          orderBy: { evaluationDate: "desc" },
          select: { id: true, evaluationDate: true, averageScore: true, improvementDeadline: true, cycle: { select: { id: true, name: true } } },
        })
      : null,
  ]);
  const treinamentos: TreinamentoNaFicha[] | null =
    participacoes?.map((x) => ({
      id: x.id,
      nome: x.class.training.name,
      href: `/treinamentos/${x.class.training.id}/turmas/${x.class.id}`,
      turma: data(x.class.date),
      situacao: x.status,
      status: x.status,
      // A validade conta da turma só para quem fez o treinamento.
      validoAte: x.status === "REALIZADO" || x.status === "CONCLUIDO" || x.status === "VENCIDO" ? calcularValidade(x.class.date, x.class.training.validityMonths) : null,
    })) ?? null;
  const lidas: AvaliacaoNaFicha[] | null =
    avaliacoes?.map((a) => ({
      id: a.id,
      ciclo: a.cycle.name,
      // A tela de avaliar abre para quem só vê o módulo (o gate é o "ver").
      href: `/avaliacoes/${a.cycle.id}/avaliar/${personId}`,
      data: data(a.evaluationDate),
      media: a.averageScore === null ? null : Number(a.averageScore),
      prazo: a.improvementDeadline,
    })) ?? null;
  return { treinamentos, avaliacoes: lidas };
}

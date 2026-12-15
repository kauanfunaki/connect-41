"use server";

// DP 2 (11/11/2026, funcionalidade-621) — as ações das telas. Cada uma confere
// de novo quem pode (Server Function aceita POST direto): o módulo ligado, o
// nível no setor, o escritório e, nas telas de empresa, a faixa "Trabalhando
// em" (`recusaDoFoco`).

import { lerRubricasFixas } from "@/lib/dp2/rubricasFixas";
import { contaDaFichaParaOContrato } from "@/lib/pessoas/dadosDaFichaNoContrato";
import { descreverAlteracao, lerAlteracao } from "@/lib/dp2/alteracaoEmLote";
import { adiantamentoDoMes, lerParametrosDoAdiantamento } from "@/lib/dp2/adiantamento";
import { avisosDaTransferencia, lerTransferencia } from "@/lib/dp2/transferencia";
import { lerAlocacao, NOME_DA_ALOCACAO, rotuloDoTomador } from "@/lib/dp2/alocacao";
import { lerPedidoDeDiferencas } from "@/lib/dp2/diferencasRetroativas";
import { lerConvocacao, prazoDaResposta } from "@/lib/dp2/intermitente";
import { lerRecesso, recessoDoEstagio } from "@/lib/dp2/estagio";
import { recusaDaUnificacaoDePessoas, recusaDaUnificacaoDeRubricas, unificarPessoas, unificarRubricas } from "@/lib/dp2/unificar";
import { contagensEmDia, lerRenovacao, lerRotina, vencimentoDoDependente } from "@/lib/dp2/utilitarios";
import { retencaoDaNota } from "@/lib/dp2/alocacao";
import { lerTabelaPatronal } from "@/lib/dp2/grcsu";
import { lerFeriado, lerPlanilhaDeFeriados } from "@/lib/dp2/feriados";
import { faixaDoTempo, lerFaixas, lerNivel, mesesDeCasa, nivelServeAoContrato, rotuloDaFaixa, salarioDaFaixa } from "@/lib/dp2/niveis";
import { lerHoraAtividade, lerReajusteDaHoraAula, lerResilicao, preverReajusteDaHoraAula, verbasDaResilicao } from "@/lib/dp2/professor";
import { lancarDiferencas } from "@/lib/dp2/diferencasServidor";
import { lerAmbiente, lerEntregaDeEpi, lerEpi, lerMedico } from "@/lib/dp2/sst";
import { lerReajuste, preverReajuste, salarioNoMes } from "@/lib/dp2/reajuste";
import { mudancaDepoisDaData } from "@/lib/dp2/historicoSalarial";
import { lerOcorrencia } from "@/lib/dp2/ocorrencias";
import { dataDePagamento } from "@/lib/dp2/parametrosDaEmpresa";
import { dataBr, enviadosComOutraData, lerAcerto, pendenciasDepoisDoAcerto, prazoDaRescisao, S1210_A_ENVIAR, trocarDtPgto } from "@/lib/dp2/dataDePagamento";
import { aplicarPerfil, dadosDoPerfil, lerArredondamento, lerCprb, lerPagamento as lerPagamentoDaFolha, podeCentralizar } from "@/lib/dp2/parametrosDaEmpresa";
import { lerCargoOuFuncao, lerCboDoCargo } from "@/lib/dp2/cargosEFuncoes";
import { FAIXAS_ETARIAS, faixasGravadas, lerPeriodoDaAdesao, lerPlano, valorDoBeneficiario } from "@/lib/dp2/planoDeSaude";
import { cnpjValido } from "@/lib/dp2/esocial/documentos";
import { hojeIso } from "@/lib/datas/calendario";
import { fimDoGozo, lerAposentadoria, lerRegraDaLicencaPremio, lerUsoDaLicencaPremio, saldoDaLicencaPremio } from "@/lib/dp2/licencaPremio";
import { regraDaLicencaPremio, usosDaLicencaPremio } from "@/lib/dp2/licencaPremioServidor";
import { horasDoHorario, lerHorario } from "@/lib/dp2/horarios";
import { lancarContasDaFolha } from "@/lib/dp2/contasAPagarServidor";
import { lerSaldoInicial } from "@/lib/dp2/saldoInicial";
import { lerGuiaDoFgts } from "@/lib/dp2/guiasDaFolha";
import { guardarArquivo } from "@/lib/drive/servidor";
import { gerarParcelas, lerPagamento, lerParcelamento } from "@/lib/dp2/parcelamentos";
import { documentoDoColaborador, lerTipoDeDocumento, movimentacaoDaEmpresa, quadroDeHorarioDaEmpresa } from "@/lib/dp2/documentosServidor";
import { pastaDoModeloDaEmpresa } from "@/lib/serpro/situacaoFiscal";
import { lerTotalizadores } from "@/lib/dp2/esocial/totalizadores";
import { gravarTotalizadores } from "@/lib/dp2/esocial/totalizadoresServidor";
import { calcularRescisaoDaPessoa, dadosDaRescisao, type AvisoDaRescisao } from "@/lib/dp2/rescisaoServidor";
import { TIPOS_DE_INFORMACAO, ehTipoDeInformacao, lerInformacao } from "@/lib/dp2/apuracao";
import { lerOutraBase, mesAnterior } from "@/lib/dp2/outrasBasesInss";
import { camposAjustaveis, lerAjuste, nomeDoCampo } from "@/lib/dp2/ajustesDoCalculo";
import { salarioMensalCheio, type ItemDoHolerite, type Provisoes } from "@/lib/dp2/mensal";
import { SALARIO_OBRIGATORIO, regimeDaCategoria, salarioValido } from "@/lib/dp2/categorias";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { podeNoModulo } from "@/lib/auth/modulo";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { recusaDoDp2 } from "@/lib/dp2/recusaDoDp2";
import { nomeExibicao } from "@/lib/companyName";
import {
  calcularCompetencia,
  colaboradoresDaCompetencia,
  colaboradoresDaEmpresa,
  configDaEmpresa,
  garantirRubricas,
  gravarRubricasFixas,
  mediaDaPessoa,
  periodosDaPessoa,
  tabelasDoEscritorio,
  vinculoDoMotor,
} from "@/lib/dp2/servidor";
import { calcularFerias } from "@/lib/dp2/ferias";
import type { Prisma } from "@/generated/prisma/client";
import { camposDoFormulario, lerLancamentoPorRubrica } from "@/lib/dp2/lancamentoPorRubrica";
import { TIPOS_DE_RUBRICA, ehPapel, regraDeLancamento } from "@/lib/dp2/rubricas";
import { lerDadosDaTabela, tabelasDaCompetencia, TIPOS_DE_TABELA, type TipoDeTabela } from "@/lib/dp2/tabelas";
import { lerComparativo } from "@/lib/dp2/comparativo";
import { lerNumero, lerInteiro } from "@/lib/dp2/entrada";
import { PersonEmploymentStatus, PersonType } from "@/generated/prisma/client";
import { comNovaTentativa, proximoNumero } from "@/lib/enderecoCurtoNumeracao";
import { formatCpf } from "@/lib/format";
import { cpfValido } from "@/lib/dp2/esocial/documentos";
import { importarEventos, podeImportar, type RubricaParaImportar } from "@/lib/dp2/importacaoDeEventos";
import { DIAS_DO_LINK, gerarRemessaDaCompetencia, guardarHoleritesNosArquivos, novoToken } from "@/lib/dp2/saidas";
import { CAMPOS_DAS_CONTAS } from "@/lib/dp2/contabilizacao";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import { acesso, type Acesso, competenciaEditavel, empresaDoEscritorio, erro, marcado, revalidarCompetencia, semAcesso, texto } from "@/lib/dp2/acoesComuns";
import {
  gerarAdmissao,
  gerarAfastamento,
  gerarReintegracao,
  gerarAlteracao,
  gerarAso,
  gerarCat,
  gerarCondicaoAmbiental,
  gerarDesligamento,
  gerarEventosDaTransferencia,
  gerarExclusao,
  gerarPeriodicos,
  gerarReabertura,
  registrarRecibo,
  descartarEvento,
  gerarTabelas,
  gerarTerminoSemVinculo,
  SITUACOES_ABERTAS,
} from "@/lib/dp2/esocial/servidor";
import { textoDaSaida } from "@/lib/dp2/esocial/saidaSemVinculo";
import { auditarSaidas } from "@/lib/dp2/esocial/saidaSemVinculoServidor";
import { descricoesDosAgentes, lerAgentes, lerProcedimentos, lerResponsaveis } from "@/lib/dp2/esocial/sst";
import { lerDadosEsocial, type DadosEsocialDoVinculo } from "@/lib/dp2/esocial/cadastro";
import { DEPARTAMENTO_MANTIDO } from "@/components/dp2/regrasDoContrato";
import { consolidarTrabalhadores, lerArquivosDoEsocial, type TrabalhadorImportado } from "@/lib/dp2/esocial/importacao";
import { gravarImportacao, previaDaImportacao, type LinhaDaPrevia, type ResultadoDaImportacao } from "@/lib/dp2/esocial/importacaoServidor";
import {
  LIMITE_DE_ACESSOS_POR_DIA,
  acessosDoDia,
  acessosLivres,
  consultaBloqueadaHoje,
  hojeEmBrasilia,
  lerItens,
  lerListaDeCpfs,
  type ItemDaBusca,
  type SituacaoDaBusca,
} from "@/lib/dp2/esocial/buscaPorCpf";
import { MOTIVO_LABEL, type MotivoCanonico } from "@/lib/rescisao/motivos";
import { dadosDoDesligamento, DESFAZ_O_DESLIGAMENTO } from "@/lib/dp/ciclo";
import { lancarHorasExtrasDaCompetencia, lancarHorasExtrasDaEmpresa } from "@/lib/dp/horasExtrasServidor";
import { lancarFaltasDaCompetencia } from "@/lib/dp2/ausenciasServidor";
import { textoDaReabertura } from "@/lib/dp2/reabertura";
import { empresasDoEscritorio } from "@/lib/empresas/doEscritorioServidor";
import { salarioRestritoNoModulo } from "@/lib/dp2/salarioRestritoServidor";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";

// Os auxiliares comuns estão em src/lib/dp2/acoesComuns.ts (01/12/2026): as
// funcionalidades novas põem as ações em src/app/(app)/dp/acoes/<tema>.ts.
/** As três médias da rubrica (17/11/2026, melhoria-742), com a coluna antiga sincronizada. */
function mediasDoFormulario(fd: FormData) {
  const mediaFerias = marcado(fd, "mediaFerias");
  const mediaDecimo = marcado(fd, "mediaDecimo");
  const mediaRescisao = marcado(fd, "mediaRescisao");
  return { mediaFerias, mediaDecimo, mediaRescisao, entraNaMedia: mediaFerias || mediaDecimo || mediaRescisao };
}

// ─── Competência ────────────────────────────────────────────────────────────

const TIPOS_DE_COMPETENCIA = ["MENSAL", "DECIMO_1", "DECIMO_2"] as const;

export async function abrirCompetenciaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const m = /^(\d{4})-(\d{2})$/.exec(texto(fd, "competencia"));
  if (!m) return erro("Informe o mês da competência.");
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  if (mes < 1 || mes > 12) return erro("Mês inválido.");
  const tipo = texto(fd, "tipo") || "MENSAL";
  if (!(TIPOS_DE_COMPETENCIA as readonly string[]).includes(tipo)) return erro("Tipo de competência inválido.");
  if (tipo === "DECIMO_2" && mes !== 12) return erro("A 2ª parcela do 13º é de dezembro.");

  const prisma = getPrisma();
  await garantirRubricas(a.tenantId);
  const existente = await prisma.dp2Competencia.findFirst({ where: { companyId, ano, mes, tipo }, select: { id: true } });
  const id =
    existente?.id ??
    (await prisma.dp2Competencia.create({ data: { tenantId: a.tenantId, companyId, ano, mes, tipo, abertaPorId: a.userId }, select: { id: true } })).id;
  if (!existente) {
    await logAudit({
      tenantId: a.tenantId,
      userId: a.userId,
      action: "folha.competencia_aberta",
      entityType: "Dp2Competencia",
      entityId: id,
      metadata: { companyId, ano, mes, tipo },
    });
  }
  // As horas extras aprovadas do mês que esperavam a competência entram nela
  // (07/12/2026, MIG-1173, etapa 3 do DP único), e as faltas injustificadas
  // lançadas em DP › Colaboradores › Atestados e faltas (08/12/2026).
  if (tipo === "MENSAL") {
    await lancarHorasExtrasDaCompetencia(a.tenantId, id, a.userId);
    await lancarFaltasDaCompetencia(a.tenantId, id, a.userId);
  }
  revalidarCompetencia();
  redirect(`/dp/competencia/${id}`);
}

export async function calcularCompetenciaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const id = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, id);
  if ("erro" in r0) return erro(r0.erro!);
  const r = await calcularCompetencia(a.tenantId, id);
  if (!r.ok) return erro(r.erro);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.competencia_calculada",
    entityType: "Dp2Competencia",
    entityId: id,
    metadata: { pessoas: r.totais.pessoas, liquido: r.totais.liquido },
  });
  revalidarCompetencia(id);
  const sem = r.totais.semVinculo > 0 ? ` ${r.totais.semVinculo} sem contrato no DP ficaram de fora.` : "";
  return { ok: true, texto: `Calculado: ${r.totais.pessoas} pessoa(s).${sem}` };
}

export async function fecharCompetenciaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const id = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, id);
  if ("erro" in r0) return erro(r0.erro!);
  if (r0.comp.situacao !== "CALCULADA") return erro("Só fecha competência calculada, depois do último lançamento.");
  await getPrisma().dp2Competencia.update({ where: { id }, data: { situacao: "FECHADA", fechadaEm: new Date(), fechadaPorId: a.userId } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.competencia_fechada",
    entityType: "Dp2Competencia",
    entityId: id,
  });
  revalidarCompetencia(id);
  return { ok: true, texto: "Competência fechada." };
}

/** Reabrir é de quem gere o setor: a competência fechada é a que vale para médias e conferência. */
export async function reabrirCompetenciaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "gerir");
  if (!a) return erro("Só quem gere o DP reabre uma competência fechada.");
  const id = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, id);
  if ("erro" in r0) return erro(r0.erro!);
  if (r0.comp.situacao !== "FECHADA") return erro("A competência não está fechada.");
  const motivo = texto(fd, "motivo");
  if (motivo.length < 5) return erro("Diga por que está reabrindo.");
  await getPrisma().dp2Competencia.update({ where: { id }, data: { situacao: "CALCULADA", fechadaEm: null, fechadaPorId: null } });
  // As faltas e as horas extras aprovadas que esperavam a competência
  // reaberta entram nela, como a mensagem da falta promete ("reabra para a
  // falta descontar") — 08/12/2026, BUG-1273. Antes só entravam na abertura.
  // Só a mensal tem lançamentos assim (as duas leituras ignoram o 13º); se
  // algo entra, a competência volta a aberta, para calcular de novo.
  const horasExtras = await lancarHorasExtrasDaCompetencia(a.tenantId, id, a.userId);
  const faltas = await lancarFaltasDaCompetencia(a.tenantId, id, a.userId);
  // Período fechado também no eSocial (S-1299 aceito): o S-1298 sai junto, se o eSocial do DP 2 está ligado (funcionalidade-754).
  const comEsocial = await podeNoModulo(a.ctx, "dp2_esocial", "agir");
  const reabertura = comEsocial ? await gerarReabertura(a.tenantId, id, a.userId) : null;
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.competencia_reaberta",
    entityType: "Dp2Competencia",
    entityId: id,
    metadata: { motivo, s1298: reabertura?.ok ?? false, horasExtras, faltas },
  });
  revalidarCompetencia(id);
  if (reabertura?.ok) revalidatePath("/dp/esocial");
  return { ok: true, texto: textoDaReabertura(reabertura?.ok ?? false, horasExtras, faltas) };
}

// ─── Acerto da data de pagamento (01/12/2026, melhoria-866) ─────────────────

/**
 * Acerta a data em que a folha calculada foi paga, com o motivo: grava na
 * competência, troca a data nos S-1210 ainda não enviados e avisa dos já
 * enviados com outra data, que pedem retificação.
 */
export async function acertarDataDePagamentoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const id = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, id);
  if ("erro" in r0) return erro(r0.erro!);
  const comp = r0.comp;
  if (comp.situacao === "ABERTA" && !comp.calculadaEm) return erro("Calcule a folha antes de acertar a data do pagamento.");
  const lido = lerAcerto({ data: texto(fd, "dataPagamento"), motivo: texto(fd, "motivo") });
  if (!lido.ok) return erro(lido.erro);
  const prisma = getPrisma();
  const anterior = comp.dataPagamento ? comp.dataPagamento.toISOString().slice(0, 10) : null;
  const s1210 = await prisma.dp2EventoEsocial.findMany({
    where: { tenantId: a.tenantId, competenciaId: id, tipo: "S-1210" },
    select: { id: true, situacao: true, xml: true, pendencias: true },
  });
  const aTrocar = s1210.filter((e) => (S1210_A_ENVIAR as readonly string[]).includes(e.situacao));
  await prisma.$transaction(async (tx) => {
    await tx.dp2Competencia.update({ where: { id }, data: { dataPagamento: new Date(`${lido.data}T00:00:00.000Z`) } });
    for (const e of aTrocar) {
      const depois = pendenciasDepoisDoAcerto((Array.isArray(e.pendencias) ? e.pendencias : []) as { texto: string; bloqueia: boolean }[]);
      await tx.dp2EventoEsocial.update({
        where: { id: e.id },
        data: { xml: trocarDtPgto(e.xml, lido.data), pendencias: depois.pendencias as unknown as Prisma.InputJsonValue, situacao: depois.situacao },
      });
    }
  });
  const enviados = enviadosComOutraData(s1210, lido.data);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.data_pagamento_acertada",
    entityType: "Dp2Competencia",
    entityId: id,
    metadata: { anterior, nova: lido.data, motivo: lido.motivo, s1210Trocados: aTrocar.length, s1210ARetificar: enviados.length },
  });
  revalidarCompetencia(id);
  revalidatePath("/dp/esocial");
  const partes = [`Data do pagamento acertada para ${dataBr(lido.data)}.`];
  if (aTrocar.length) partes.push(`${aTrocar.length} S-1210 ainda não enviado(s) já saem com a data nova.`);
  if (enviados.length) partes.push(`${enviados.length} S-1210 já enviado(s) com outra data: é preciso retificar.`);
  return { ok: true, texto: partes.join(" ") };
}

/** Acerta a data de pagamento do recibo de férias gravado, com o motivo. */
export async function acertarPagamentoDasFeriasAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_ferias", "agir");
  if (!a) return semAcesso("dp2_ferias", "agir");
  const prisma = getPrisma();
  const f = await prisma.dp2Ferias.findFirst({ where: { id: texto(fd, "feriasId"), tenantId: a.tenantId }, include: { person: { select: { name: true } } } });
  if (!f) return erro("Férias não encontradas.");
  const recusa = await empresaDoEscritorio(a, f.companyId);
  if (recusa) return erro(recusa);
  const lido = lerAcerto({ data: texto(fd, "dataPagamento"), motivo: texto(fd, "motivo") });
  if (!lido.ok) return erro(lido.erro);
  const nova = new Date(`${lido.data}T00:00:00.000Z`);
  await prisma.dp2Ferias.update({ where: { id: f.id }, data: { dataPagamento: nova } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.data_pagamento_ferias",
    entityType: "Dp2Ferias",
    entityId: f.id,
    metadata: { pessoa: f.person.name, anterior: f.dataPagamento.toISOString().slice(0, 10), nova: lido.data, motivo: lido.motivo },
  });
  revalidatePath("/dp/ferias");
  // CLT art. 145: o pagamento das férias vai até 2 dias antes do início do gozo.
  const limite = new Date(f.inicioGozo.getTime() - 2 * 86_400_000);
  const aviso = nova.getTime() > limite.getTime() ? " Atenção: ficou depois do prazo (2 dias antes do início, CLT art. 145)." : "";
  return { ok: true, texto: `Pagamento das férias de ${f.person.name} acertado para ${dataBr(lido.data)}.${aviso}` };
}

/** Acerta a data em que a rescisão foi paga, com o motivo. */
export async function acertarPagamentoDaRescisaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_rescisoes", "agir");
  if (!a) return semAcesso("dp2_rescisoes", "agir");
  const prisma = getPrisma();
  const r = await prisma.dp2Rescisao.findFirst({ where: { id: texto(fd, "rescisaoId"), tenantId: a.tenantId }, include: { person: { select: { name: true } } } });
  if (!r) return erro("Rescisão não encontrada.");
  const recusa = await empresaDoEscritorio(a, r.companyId);
  if (recusa) return erro(recusa);
  const lido = lerAcerto({ data: texto(fd, "dataPagamento"), motivo: texto(fd, "motivo") });
  if (!lido.ok) return erro(lido.erro);
  const desligamento = r.desligamento.toISOString().slice(0, 10);
  if (lido.data < desligamento) return erro("A rescisão não pode ser paga antes do desligamento.");
  await prisma.dp2Rescisao.update({ where: { id: r.id }, data: { dataPagamento: new Date(`${lido.data}T00:00:00.000Z`) } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.data_pagamento_rescisao",
    entityType: "Dp2Rescisao",
    entityId: r.id,
    metadata: { pessoa: r.person.name, anterior: r.dataPagamento ? r.dataPagamento.toISOString().slice(0, 10) : null, nova: lido.data, motivo: lido.motivo },
  });
  revalidatePath("/dp/rescisoes");
  const aviso = lido.data > prazoDaRescisao(desligamento) ? " Atenção: ficou depois do prazo de 10 dias (CLT art. 477, § 6º), o que gera a multa do § 8º." : "";
  return { ok: true, texto: `Pagamento da rescisão de ${r.person.name} acertado para ${dataBr(lido.data)}.${aviso}` };
}

// ─── Eventos do mês ─────────────────────────────────────────────────────────

export async function lancarEventoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  const comp = r0.comp;
  if (comp.situacao === "FECHADA") return erro("Competência fechada: reabra para lançar.");
  if (comp.tipo !== "MENSAL") return erro("Lançamentos variáveis são só da folha mensal.");

  const prisma = getPrisma();
  const personId = texto(fd, "personId");
  const pessoa = await prisma.person.findFirst({ where: { id: personId, tenantId: a.tenantId, currentCompanyId: comp.companyId }, select: { id: true, name: true } });
  if (!pessoa) return erro("Escolha um colaborador desta empresa.");
  const rubrica = await prisma.dp2Rubrica.findFirst({ where: { id: texto(fd, "rubricaId"), tenantId: a.tenantId, ativa: true } });
  if (!rubrica) return erro("Escolha a rubrica.");
  const { lancavel, porQuantidade } = regraDeLancamento(rubrica);
  if (!lancavel) return erro(`${rubrica.nome} é calculada pelo motor, não se lança.`);

  const quantidade = porQuantidade ? lerNumero(texto(fd, "quantidade")) : null;
  const valor = porQuantidade ? null : lerNumero(texto(fd, "valor"));
  if (porQuantidade && (quantidade === null || quantidade <= 0)) return erro(`Informe ${rubrica.lancamento === "HORAS" ? "as horas" : rubrica.lancamento === "PERCENTUAL" ? "o percentual" : "os dias"}.`);
  if (!porQuantidade && (valor === null || valor <= 0)) return erro("Informe o valor.");

  const evento = await prisma.dp2Evento.create({
    data: { tenantId: a.tenantId, competenciaId, personId, rubricaId: rubrica.id, quantidade, valor, origem: "DP", observacao: texto(fd, "observacao").slice(0, 300) || null, criadoPorId: a.userId },
    select: { id: true },
  });
  // Lançamento novo deixa o cálculo velho: a competência volta a "aberta".
  if (comp.situacao === "CALCULADA") await prisma.dp2Competencia.update({ where: { id: competenciaId }, data: { situacao: "ABERTA" } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.evento_lancado",
    entityType: "Dp2Evento",
    entityId: evento.id,
    metadata: { competenciaId, pessoa: pessoa.name, rubrica: rubrica.nome, quantidade, valor },
  });
  revalidarCompetencia(competenciaId);
  return { ok: true, texto: `${rubrica.nome} lançado para ${pessoa.name}.` };
}

/**
 * Lançar por rubrica e em grupo (25/11/2026, funcionalidade-767, parte 1.1): a
 * mesma rubrica para vários colaboradores numa tela só ("Por Rubrica" e "Em
 * Grupo" na Domínio). Cada campo `item_<personId>` traz as horas, os dias ou o
 * valor da pessoa; vazio = fica de fora. Tudo ou nada: um valor errado não
 * lança ninguém. Como no lançamento por pessoa, soma ao que já houver no mês.
 */
export async function lancarPorRubricaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  const comp = r0.comp;
  if (comp.situacao === "FECHADA") return erro("Competência fechada: reabra para lançar.");
  if (comp.tipo !== "MENSAL") return erro("Lançamentos variáveis são só da folha mensal.");

  const prisma = getPrisma();
  const rubrica = await prisma.dp2Rubrica.findFirst({ where: { id: texto(fd, "rubricaId"), tenantId: a.tenantId, ativa: true } });
  if (!rubrica) return erro("Escolha a rubrica.");
  const { lancavel, porQuantidade } = regraDeLancamento(rubrica);
  if (!lancavel) return erro(`${rubrica.nome} é calculada pelo motor, não se lança.`);

  // Só quem tem contrato no DP 2 e está na folha do mês.
  const pessoas = (await colaboradoresDaCompetencia(a.tenantId, comp.companyId, comp.ano, comp.mes, comp.tipo)).filter((p) => p.dp2Vinculo);
  const nomes = new Map(pessoas.map((p) => [p.id, p.name]));
  const campos = camposDoFormulario(fd.entries());
  if (campos.some((c) => c.texto.trim() && !nomes.has(c.personId))) return erro("Há colaborador que não está na folha deste mês. Recarregue a tela.");
  const lido = lerLancamentoPorRubrica(campos, porQuantidade, (id) => nomes.get(id) ?? "colaborador");
  if (!lido.ok) return erro(lido.erro);

  const observacao = texto(fd, "observacao").slice(0, 300) || null;
  await prisma.$transaction([
    prisma.dp2Evento.createMany({
      data: lido.itens.map((i) => ({ tenantId: a.tenantId, competenciaId, personId: i.personId, rubricaId: rubrica.id, quantidade: i.quantidade, valor: i.valor, origem: "DP" as const, observacao, criadoPorId: a.userId })),
    }),
    // Lançamento novo deixa o cálculo velho: a competência volta a "aberta".
    ...(comp.situacao === "CALCULADA" ? [prisma.dp2Competencia.update({ where: { id: competenciaId }, data: { situacao: "ABERTA" } })] : []),
  ]);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.eventos_lancados_por_rubrica",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { rubrica: rubrica.nome, pessoas: lido.itens.length },
  });
  revalidarCompetencia(competenciaId);
  const k = lido.itens.length;
  return { ok: true, texto: `${rubrica.nome} lançado para ${k} ${k === 1 ? "colaborador" : "colaboradores"}.` };
}

/**
 * Tirar um lançamento da competência ainda aberta é correção do dia a dia (o
 * mesmo que o "rascunho não enviado" da regra de exclusão de 13/10/2026): o
 * lançamento ainda não virou folha fechada. Competência fechada não deixa.
 */
export async function removerEventoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const prisma = getPrisma();
  const evento = await prisma.dp2Evento.findFirst({ where: { id: texto(fd, "eventoId"), tenantId: a.tenantId }, include: { rubrica: { select: { nome: true } } } });
  if (!evento) return erro("Lançamento não encontrado.");
  const r0 = await competenciaEditavel(a, evento.competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  if (r0.comp.situacao === "FECHADA") return erro("Competência fechada: reabra para mexer nos lançamentos.");
  await prisma.$transaction([
    prisma.dp2Evento.delete({ where: { id: evento.id } }),
    ...(r0.comp.situacao === "CALCULADA" ? [prisma.dp2Competencia.update({ where: { id: r0.comp.id }, data: { situacao: "ABERTA" } })] : []),
  ]);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.evento_removido",
    entityType: "Dp2Competencia",
    entityId: evento.competenciaId,
    metadata: { rubrica: evento.rubrica.nome },
  });
  revalidarCompetencia(evento.competenciaId);
  return { ok: true, texto: "Lançamento retirado." };
}

// ─── Férias gravadas ────────────────────────────────────────────────────────

const DIA_EM_MS = 24 * 60 * 60 * 1000;

/** As folhas mensais dos meses do gozo: fechada barra; calculada volta a aberta. */
async function folhasDoGozo(tenantId: string, companyId: string, inicio: Date, dias: number) {
  const fim = new Date(inicio.getTime() + (dias - 1) * DIA_EM_MS);
  const meses = [
    { ano: inicio.getUTCFullYear(), mes: inicio.getUTCMonth() + 1 },
    { ano: fim.getUTCFullYear(), mes: fim.getUTCMonth() + 1 },
  ];
  return getPrisma().dp2Competencia.findMany({
    where: { tenantId, companyId, tipo: "MENSAL", OR: meses.map((m) => ({ ano: m.ano, mes: m.mes })) },
    select: { id: true, ano: true, mes: true, situacao: true },
  });
}

/**
 * Grava as férias de um colaborador (25/11/2026, funcionalidade-745, entrega
 * 2.1): refaz o cálculo no servidor, liga ao período aquisitivo escolhido e
 * deixa a folha dos meses do gozo para calcular de novo — ela lança a parte de
 * cada mês. Período que passou do concessivo é devido em dobro (CLT art. 137),
 * que o DP 2 ainda não calcula: esse não grava.
 */
export async function gravarFeriasAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_ferias", "agir");
  if (!a) return semAcesso("dp2_ferias", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  // Grava o recibo, tirado do salário: restrito como a tela (08/12/2026, BUG-1273, item 13).
  const restrito = await salarioRestritoNoModulo(a.ctx, "dp2_ferias", companyId);
  if (restrito) return erro(TEXTO_DO_SALARIO_RESTRITO[restrito]);
  const pessoa = (await colaboradoresDaEmpresa(a.tenantId, companyId)).find((p) => p.id === texto(fd, "personId"));
  if (!pessoa?.dp2Vinculo || pessoa.dismissalDate || regimeDaCategoria(pessoa.dp2Vinculo.categoria) !== "CLT") return erro("Escolha um empregado ativo com contrato no DP.");
  if (!pessoa.admissionDate) return erro(`${pessoa.name} está sem data de admissão: preencha no cadastro.`);
  const inicioTxt = texto(fd, "inicio");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicioTxt)) return erro("Informe o início do gozo.");
  const inicio = new Date(`${inicioTxt}T00:00:00.000Z`);
  const dias = lerInteiro(texto(fd, "dias")) ?? 0;
  const abono = lerInteiro(texto(fd, "abono")) ?? 0;
  const faltas = lerInteiro(texto(fd, "faltas")) ?? 0;
  const pagamentoTxt = texto(fd, "dataPagamento");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(pagamentoTxt)) return erro("Informe a data do pagamento.");
  const dataPagamento = new Date(`${pagamentoTxt}T00:00:00.000Z`);

  // A situação de cada período no dia em que o gozo começa (vale programar férias futuras).
  const periodos = await periodosDaPessoa(a.tenantId, pessoa, inicio);
  const periodo = periodos.find((p) => p.inicio === texto(fd, "aquisitivoInicio"));
  if (!periodo) return erro("Escolha o período aquisitivo.");
  if (periodo.situacao === "EM_AQUISICAO") return erro(`O período ${periodo.inicio} a ${periodo.fim} ainda estará em aquisição no início do gozo.`);
  if (periodo.situacao === "QUITADO" || periodo.saldo < dias + abono) return erro(`O período ${periodo.inicio} a ${periodo.fim} tem saldo de ${periodo.saldo} dia(s): gozo e abono somam ${dias + abono}.`);
  if (periodo.situacao === "EM_DOBRO" || inicioTxt > periodo.concessivoFim) {
    return erro(`O período ${periodo.inicio} a ${periodo.fim} passou do concessivo (${periodo.concessivoFim}): as férias são devidas em dobro (CLT art. 137), e o DP ainda não calcula a dobra.`);
  }

  const prisma = getPrisma();
  const fim = new Date(inicio.getTime() + (dias - 1) * DIA_EM_MS);
  const sobrepostas = await prisma.dp2Ferias.findMany({ where: { tenantId: a.tenantId, personId: pessoa.id, inicioGozo: { lte: fim } }, select: { inicioGozo: true, diasGozo: true } });
  if (sobrepostas.some((s) => new Date(s.inicioGozo.getTime() + (s.diasGozo - 1) * DIA_EM_MS) >= inicio)) return erro("Já há férias gravadas nesses dias para esta pessoa.");
  const folhas = await folhasDoGozo(a.tenantId, companyId, inicio, Math.max(1, dias));
  const fechada = folhas.find((f) => f.situacao === "FECHADA");
  if (fechada) return erro(`A folha de ${String(fechada.mes).padStart(2, "0")}/${fechada.ano} está fechada: reabra para gravar férias nesse mês.`);

  const competencia = inicioTxt.slice(0, 7);
  const tab = tabelasDaCompetencia(competencia, await tabelasDoEscritorio(a.tenantId));
  if (!tab.ok) return erro(`Faltam tabelas para ${competencia}: ${tab.faltam.join(", ")}.`);
  const media = await mediaDaPessoa(a.tenantId, pessoa.id, competencia, "FERIAS");
  const c = calcularFerias({ inicio, diasDeGozo: dias, diasDeAbono: abono, faltas, vinculo: vinculoDoMotor(pessoa.dp2Vinculo), mediaVariaveis: media.media, tabelas: tab.tabelas });
  if (!c.ok) return erro(c.erro);
  const valor = (nome: string) => c.linhas.find((l) => l.nome === nome)?.valor ?? 0;

  const gravada = await prisma.dp2Ferias.create({
    data: {
      tenantId: a.tenantId,
      companyId,
      personId: pessoa.id,
      aquisitivoInicio: new Date(`${periodo.inicio}T00:00:00.000Z`),
      aquisitivoFim: new Date(`${periodo.fim}T00:00:00.000Z`),
      inicioGozo: inicio,
      diasGozo: dias,
      diasAbono: abono,
      faltas,
      dataPagamento,
      remuneracao: c.remuneracao,
      ferias: valor("Férias"),
      terco: valor("1/3 constitucional"),
      abono: valor("Abono pecuniário"),
      tercoAbono: valor("1/3 do abono"),
      inss: c.inss.valor,
      irrf: c.irrf.valor,
      liquido: c.liquido,
      fgts: c.fgts,
      recibo: { linhas: c.linhas, memoria: [...c.memoria, `Média: ${media.memoria}`], alertas: c.alertas } as Prisma.InputJsonValue,
      criadoPorId: a.userId,
    },
    select: { id: true },
  });
  for (const f of folhas) if (f.situacao === "CALCULADA") await prisma.dp2Competencia.update({ where: { id: f.id }, data: { situacao: "ABERTA" } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.ferias_gravadas",
    entityType: "Dp2Ferias",
    entityId: gravada.id,
    metadata: { pessoa: pessoa.name, aquisitivo: `${periodo.inicio} a ${periodo.fim}`, inicio: inicioTxt, dias, abono, liquido: c.liquido },
  });
  revalidatePath("/dp/ferias");
  for (const f of folhas) revalidarCompetencia(f.id);
  const aviso = dataPagamento.getTime() > c.pagamentoAte.getTime() ? " Atenção: o pagamento ficou depois do prazo (2 dias antes do início, CLT art. 145)." : "";
  return { ok: true, texto: `Férias de ${pessoa.name} gravadas. A folha dos meses do gozo lança a parte de cada mês ao calcular.${aviso}` };
}

/** Exclui férias gravadas enquanto nenhuma folha do gozo está fechada. */
export async function excluirFeriasAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_ferias", "agir");
  if (!a) return semAcesso("dp2_ferias", "agir");
  const prisma = getPrisma();
  const f = await prisma.dp2Ferias.findFirst({ where: { id: texto(fd, "feriasId"), tenantId: a.tenantId }, include: { person: { select: { name: true } } } });
  if (!f) return erro("Férias não encontradas.");
  const recusa = await empresaDoEscritorio(a, f.companyId);
  if (recusa) return erro(recusa);
  const folhas = await folhasDoGozo(a.tenantId, f.companyId, f.inicioGozo, f.diasGozo);
  const fechada = folhas.find((x) => x.situacao === "FECHADA");
  if (fechada) return erro(`A folha de ${String(fechada.mes).padStart(2, "0")}/${fechada.ano} está fechada: reabra para excluir estas férias.`);
  await prisma.dp2Ferias.delete({ where: { id: f.id } });
  for (const x of folhas) if (x.situacao === "CALCULADA") await prisma.dp2Competencia.update({ where: { id: x.id }, data: { situacao: "ABERTA" } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.ferias_excluidas",
    entityType: "Dp2Ferias",
    entityId: f.id,
    metadata: { pessoa: f.person.name, inicio: f.inicioGozo.toISOString().slice(0, 10), dias: f.diasGozo, liquido: Number(f.liquido) },
  });
  revalidatePath("/dp/ferias");
  for (const x of folhas) revalidarCompetencia(x.id);
  return { ok: true, texto: `Férias de ${f.person.name} excluídas.` };
}

// ─── Outras bases de INSS (mais de um vínculo) ──────────────────────────────

/** A competência mensal ainda aberta da tela; o que muda deixa o cálculo velho. */
async function competenciaMensalAberta(a: Acesso, competenciaId: string) {
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return r0;
  if (r0.comp.situacao === "FECHADA") return { erro: "Competência fechada: reabra para mexer nas outras bases de INSS." } as const;
  // A 2ª parcela do 13º também (funcionalidade-769): o 13º pago na outra empresa entra no teto do 13º daqui.
  if (r0.comp.tipo !== "MENSAL" && r0.comp.tipo !== "DECIMO_2") return { erro: "Outras bases de INSS são da folha mensal e da 2ª parcela do 13º." } as const;
  return r0;
}

async function calculoFicouVelho(comp: { id: string; situacao: string }) {
  if (comp.situacao === "CALCULADA") await getPrisma().dp2Competencia.update({ where: { id: comp.id }, data: { situacao: "ABERTA" } });
}

/**
 * Remuneração do colaborador em outra empresa no mês (25/11/2026,
 * funcionalidade-769, "Outras bases INSS" da Domínio): o INSS daqui respeita o
 * teto somando as bases e o S-1200 leva o infoMV. Uma linha por empresa.
 */
export async function incluirOutraBaseInssAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaMensalAberta(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  const comp = r0.comp;
  const prisma = getPrisma();
  const pessoa = (await colaboradoresDaCompetencia(a.tenantId, comp.companyId, comp.ano, comp.mes, comp.tipo)).find((p) => p.id === texto(fd, "personId") && p.dp2Vinculo);
  if (!pessoa) return erro("Escolha um colaborador desta folha.");
  // Estagiário não tem INSS; sócio e autônomo (contribuinte individual) entram na folha mensal, não no 13º.
  const regime = regimeDaCategoria(pessoa.dp2Vinculo?.categoria);
  if (regime === "ESTAGIARIO") return erro(`${pessoa.name} é estagiário: a bolsa não tem INSS.`);
  if (comp.tipo !== "MENSAL" && regime !== "CLT") return erro(`${pessoa.name} não recebe 13º: informe a outra base na folha mensal.`);
  const empresa = await prisma.company.findFirst({ where: { id: comp.companyId, tenantId: a.tenantId }, select: { cnpj: true } });
  const lido = lerOutraBase(texto(fd, "documento"), texto(fd, "codCateg"), texto(fd, "remuneracao"), empresa?.cnpj);
  if (!lido.ok) return erro(lido.erro);
  const repetida = await prisma.dp2OutraBaseInss.findFirst({ where: { tenantId: a.tenantId, competenciaId, personId: pessoa.id, nrInsc: lido.base.nrInsc }, select: { id: true } });
  if (repetida) return erro("Essa empresa já está informada para este colaborador no mês: retire a linha para trocar o valor.");
  await prisma.dp2OutraBaseInss.create({ data: { tenantId: a.tenantId, competenciaId, personId: pessoa.id, ...lido.base, criadoPorId: a.userId } });
  await calculoFicouVelho(comp);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.outra_base_inss_incluida",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { pessoa: pessoa.name, outraEmpresa: lido.base.nrInsc, remuneracao: lido.base.remuneracao },
  });
  revalidarCompetencia(competenciaId);
  return { ok: true, texto: `Outra base de ${pessoa.name} informada. Calcule de novo para o INSS considerar.` };
}

export async function retirarOutraBaseInssAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const prisma = getPrisma();
  const linha = await prisma.dp2OutraBaseInss.findFirst({ where: { id: texto(fd, "outraBaseId"), tenantId: a.tenantId }, include: { person: { select: { name: true } } } });
  if (!linha) return erro("Linha não encontrada.");
  const r0 = await competenciaMensalAberta(a, linha.competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  await prisma.dp2OutraBaseInss.delete({ where: { id: linha.id } });
  await calculoFicouVelho(r0.comp);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.outra_base_inss_retirada",
    entityType: "Dp2Competencia",
    entityId: linha.competenciaId,
    metadata: { pessoa: linha.person.name, outraEmpresa: linha.nrInsc, remuneracao: Number(linha.remuneracao) },
  });
  revalidarCompetencia(linha.competenciaId);
  return { ok: true, texto: "Outra base retirada. Calcule de novo para o INSS considerar." };
}

/**
 * Copia do mês anterior as outras bases de quem está nesta folha e ainda não
 * tem nenhuma informada aqui (o comum é a outra empresa pagar o mesmo todo mês).
 */
export async function copiarOutrasBasesInssAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaMensalAberta(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  const comp = r0.comp;
  const prisma = getPrisma();
  if (comp.tipo !== "MENSAL") return erro("Copiar do mês anterior vale só na folha mensal.");
  const { ano, mes } = mesAnterior(comp.ano, comp.mes);
  const anterior = await prisma.dp2Competencia.findFirst({ where: { tenantId: a.tenantId, companyId: comp.companyId, ano, mes, tipo: "MENSAL" }, select: { id: true } });
  if (!anterior) return erro("Não há folha mensal do mês anterior para copiar.");
  const [deLa, daqui, pessoas] = await Promise.all([
    prisma.dp2OutraBaseInss.findMany({ where: { tenantId: a.tenantId, competenciaId: anterior.id } }),
    prisma.dp2OutraBaseInss.findMany({ where: { tenantId: a.tenantId, competenciaId }, select: { personId: true } }),
    colaboradoresDaCompetencia(a.tenantId, comp.companyId, comp.ano, comp.mes, comp.tipo),
  ]);
  const naFolha = new Set(pessoas.filter((p) => p.dp2Vinculo).map((p) => p.id));
  const jaTem = new Set(daqui.map((d) => d.personId));
  const copiar = deLa.filter((o) => naFolha.has(o.personId) && !jaTem.has(o.personId));
  if (copiar.length === 0) return erro(deLa.length ? "Quem tinha outra base no mês anterior já tem aqui (ou saiu da folha)." : "O mês anterior não tem outras bases de INSS.");
  await prisma.dp2OutraBaseInss.createMany({
    data: copiar.map((o) => ({ tenantId: a.tenantId, competenciaId, personId: o.personId, tpInsc: o.tpInsc, nrInsc: o.nrInsc, codCateg: o.codCateg, remuneracao: o.remuneracao, criadoPorId: a.userId })),
  });
  await calculoFicouVelho(comp);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.outras_bases_inss_copiadas",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { de: anterior.id, linhas: copiar.length },
  });
  revalidarCompetencia(competenciaId);
  const pessoasCopiadas = new Set(copiar.map((o) => o.personId)).size;
  return { ok: true, texto: `Copiadas ${copiar.length} linha(s) de ${pessoasCopiadas} colaborador(es). Confira os valores e calcule de novo.` };
}

// ─── Ajuste manual do cálculo ───────────────────────────────────────────────

/**
 * Ajuste manual de um valor calculado (25/11/2026, funcionalidade-768): linha
 * do holerite, FGTS ou provisão do mês, sempre com motivo. Um ajuste por campo
 * e pessoa na competência (ajustar de novo troca o anterior). Fica guardado à
 * parte e a competência é recalculada na hora, com o ajuste por cima do motor;
 * recalcular depois mantém. Vai para a Auditoria com o de/para e o motivo.
 */
export async function ajustarCalculoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  if (r0.comp.situacao === "FECHADA") return erro("Competência fechada: reabra para ajustar o cálculo.");
  const lido = lerAjuste(texto(fd, "campo"), texto(fd, "valor"), texto(fd, "motivo"));
  if (!lido.ok) return erro(lido.erro);
  const { ajuste } = lido;

  const prisma = getPrisma();
  const personId = texto(fd, "personId");
  const calculo = await prisma.dp2Calculo.findFirst({ where: { tenantId: a.tenantId, competenciaId, personId }, include: { person: { select: { name: true } } } });
  if (!calculo) return erro("Calcule a folha antes de ajustar o cálculo desta pessoa.");
  const itens = calculo.itens as unknown as ItemDoHolerite[];
  const opcao = camposAjustaveis({ itens, fgts: Number(calculo.fgts), provisoes: calculo.provisoes as unknown as Provisoes }).find((o) => o.campo === ajuste.campo);
  if (!opcao) return erro("Esse valor não está no cálculo desta pessoa.");

  const chave = { competenciaId_personId_campo: { competenciaId, personId, campo: ajuste.campo } };
  const anterior = await prisma.dp2AjusteDeCalculo.findUnique({ where: chave });
  // O valor do motor: o guardado no primeiro ajuste (o cálculo de agora já traz o ajuste).
  const valorCalculado = anterior ? anterior.valorCalculado : opcao.valor;
  await prisma.dp2AjusteDeCalculo.upsert({
    where: chave,
    create: { tenantId: a.tenantId, competenciaId, personId, campo: ajuste.campo, valor: ajuste.valor, valorCalculado, motivo: ajuste.motivo, criadoPorId: a.userId },
    update: { valor: ajuste.valor, motivo: ajuste.motivo, criadoPorId: a.userId },
  });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.calculo_ajustado",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { pessoa: calculo.person.name, campo: opcao.nome, de: opcao.valor, para: ajuste.valor, calculado: valorCalculado === null ? null : Number(valorCalculado), motivo: ajuste.motivo },
  });
  const r = await calcularCompetencia(a.tenantId, competenciaId);
  revalidarCompetencia(competenciaId);
  if (!r.ok) return erro(`Ajuste guardado, mas o cálculo não refez: ${r.erro}`);
  return { ok: true, texto: `${opcao.nome} de ${calculo.person.name} ajustado. Competência recalculada.` };
}

/** Retirar o ajuste: volta o valor do motor e recalcula. */
export async function retirarAjusteAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const prisma = getPrisma();
  const ajuste = await prisma.dp2AjusteDeCalculo.findFirst({ where: { id: texto(fd, "ajusteId"), tenantId: a.tenantId }, include: { person: { select: { name: true } } } });
  if (!ajuste) return erro("Ajuste não encontrado.");
  const r0 = await competenciaEditavel(a, ajuste.competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  if (r0.comp.situacao === "FECHADA") return erro("Competência fechada: reabra para mexer nos ajustes.");
  const calculo = await prisma.dp2Calculo.findFirst({ where: { tenantId: a.tenantId, competenciaId: ajuste.competenciaId, personId: ajuste.personId }, select: { itens: true } });
  const nome = nomeDoCampo(ajuste.campo, (calculo?.itens ?? []) as unknown as ItemDoHolerite[]);
  await prisma.dp2AjusteDeCalculo.delete({ where: { id: ajuste.id } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.ajuste_retirado",
    entityType: "Dp2Competencia",
    entityId: ajuste.competenciaId,
    metadata: { pessoa: ajuste.person.name, campo: nome, valor: Number(ajuste.valor), motivo: ajuste.motivo },
  });
  const r = await calcularCompetencia(a.tenantId, ajuste.competenciaId);
  revalidarCompetencia(ajuste.competenciaId);
  if (!r.ok) return erro(`Ajuste retirado, mas o cálculo não refez: ${r.erro}`);
  return { ok: true, texto: `Ajuste de ${nome} retirado. Competência recalculada.` };
}

// ─── Informações da apuração ────────────────────────────────────────────────

/**
 * Retenção de INSS sofrida e compensações de INSS, IRRF e PIS do mês
 * (25/11/2026, funcionalidade-769, parte 2; "Processos › Informações" da
 * Domínio). Não mudam o cálculo das pessoas: entram na apuração do que se
 * recolhe, que a tela refaz na hora.
 */
export async function incluirInformacaoDaApuracaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  if (r0.comp.situacao === "FECHADA") return erro("Competência fechada: reabra para mexer nas informações da apuração.");
  if (r0.comp.tipo !== "MENSAL") return erro("As informações da apuração são da folha mensal.");
  const lido = lerInformacao({ tipo: texto(fd, "tipo"), valor: texto(fd, "valor"), documento: texto(fd, "documento"), referencia: texto(fd, "referencia"), observacao: texto(fd, "observacao") });
  if (!lido.ok) return erro(lido.erro);
  const { info } = lido;
  await getPrisma().dp2InformacaoDaApuracao.create({ data: { tenantId: a.tenantId, competenciaId, ...info, criadoPorId: a.userId } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.informacao_apuracao_incluida",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { tipo: TIPOS_DE_INFORMACAO[info.tipo].curto, valor: info.valor, documento: info.documento, referencia: info.referencia },
  });
  revalidarCompetencia(competenciaId);
  return { ok: true, texto: `${TIPOS_DE_INFORMACAO[info.tipo].curto} incluída na apuração.` };
}

/**
 * A retenção de 11% do INSS pela nota de serviço do tomador (30/11/2026,
 * funcionalidade-772): o valor bruto e os materiais e equipamentos
 * discriminados dão a base; a retenção entra nas informações da apuração e é
 * deduzida do INSS da DCTFWeb.
 */
export async function lancarRetencaoDaNotaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  if (r0.comp.situacao === "FECHADA") return erro("Competência fechada: reabra para mexer nas informações da apuração.");
  if (r0.comp.tipo !== "MENSAL") return erro("A retenção é da folha mensal.");
  const tomadorCnpj = texto(fd, "tomadorCnpj").replace(/\D/g, "");
  const prisma = getPrisma();
  const alocacao = await prisma.dp2Alocacao.findFirst({ where: { tenantId: a.tenantId, companyId: r0.comp.companyId, tomadorCnpj }, select: { tomadorNome: true } });
  if (!alocacao) return erro("Escolha um dos tomadores das alocações desta empresa.");
  const nota = texto(fd, "nota").slice(0, 30);
  if (!nota) return erro("Informe o número da nota fiscal de serviço.");
  const conta = retencaoDaNota({ bruto: lerNumero(texto(fd, "bruto")) ?? 0, deducoes: lerNumero(texto(fd, "deducoes")) ?? 0 });
  if ("erro" in conta) return erro(conta.erro);
  if (conta.dispensada) return erro(`Retenção dispensada: ${conta.memoria}.`);
  if (await prisma.dp2InformacaoDaApuracao.findFirst({ where: { tenantId: a.tenantId, competenciaId, tipo: "RETENCAO_INSS", documento: tomadorCnpj, referencia: nota }, select: { id: true } })) {
    return erro(`A nota ${nota} deste tomador já está na apuração.`);
  }
  await prisma.dp2InformacaoDaApuracao.create({
    data: { tenantId: a.tenantId, competenciaId, tipo: "RETENCAO_INSS", valor: conta.valor, documento: tomadorCnpj, referencia: nota, observacao: `${alocacao.tomadorNome}: ${conta.memoria}`.slice(0, 300), criadoPorId: a.userId },
  });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.informacao_apuracao_incluida",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { tipo: "Retenção de INSS", valor: conta.valor, documento: tomadorCnpj, referencia: nota, base: conta.base },
  });
  revalidarCompetencia(competenciaId);
  return { ok: true, texto: `Retenção de ${conta.memoria.split(" = ").pop()} da nota ${nota} (${alocacao.tomadorNome}) incluída na apuração: sai do INSS a recolher na DCTFWeb.` };
}

export async function retirarInformacaoDaApuracaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const prisma = getPrisma();
  const info = await prisma.dp2InformacaoDaApuracao.findFirst({ where: { id: texto(fd, "informacaoId"), tenantId: a.tenantId } });
  if (!info) return erro("Informação não encontrada.");
  const r0 = await competenciaEditavel(a, info.competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  if (r0.comp.situacao === "FECHADA") return erro("Competência fechada: reabra para mexer nas informações da apuração.");
  await prisma.dp2InformacaoDaApuracao.delete({ where: { id: info.id } });
  const nome = ehTipoDeInformacao(info.tipo) ? TIPOS_DE_INFORMACAO[info.tipo].curto : info.tipo;
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.informacao_apuracao_retirada",
    entityType: "Dp2Competencia",
    entityId: info.competenciaId,
    metadata: { tipo: nome, valor: Number(info.valor), documento: info.documento, referencia: info.referencia },
  });
  revalidarCompetencia(info.competenciaId);
  return { ok: true, texto: `${nome} retirada da apuração.` };
}

// ─── Advertências e suspensões (25/11/2026, funcionalidade-763) ────────────

export async function registrarOcorrenciaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const pessoa = (await colaboradoresDaEmpresa(a.tenantId, companyId)).find((p) => p.id === texto(fd, "personId") && p.dp2Vinculo);
  if (!pessoa) return erro("Escolha um colaborador com contrato no DP.");
  const lido = lerOcorrencia({ tipo: texto(fd, "tipo"), data: texto(fd, "data"), dias: texto(fd, "dias"), motivo: texto(fd, "motivo") });
  if (!lido.ok) return erro(lido.erro);
  const o = lido.ocorrencia;
  const criada = await getPrisma().dp2Ocorrencia.create({
    data: { tenantId: a.tenantId, companyId, personId: pessoa.id, tipo: o.tipo, data: new Date(`${o.data}T00:00:00Z`), dias: o.dias, motivo: o.motivo, criadoPorId: a.userId },
    select: { id: true },
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.ocorrencia_registrada", entityType: "Person", entityId: pessoa.id, metadata: { ocorrencia: criada.id, tipo: o.tipo, data: o.data, dias: o.dias } });
  revalidatePath("/dp/colaboradores");
  return {
    ok: true,
    texto:
      o.tipo === "SUSPENSAO"
        ? `Suspensão de ${pessoa.name} registrada (${o.dias} dia(s)). Imprima o documento para assinatura; os dias saem do salário ao calcular a folha do mês.`
        : `Advertência de ${pessoa.name} registrada. Imprima o documento para assinatura.`,
  };
}

export async function excluirOcorrenciaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const prisma = getPrisma();
  const o = await prisma.dp2Ocorrencia.findFirst({ where: { id: texto(fd, "ocorrenciaId"), tenantId: a.tenantId }, select: { id: true, companyId: true, personId: true, tipo: true } });
  if (!o) return erro("Ocorrência não encontrada.");
  const recusa = await empresaDoEscritorio(a, o.companyId);
  if (recusa) return erro(recusa);
  await prisma.dp2Ocorrencia.delete({ where: { id: o.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.ocorrencia_excluida", entityType: "Person", entityId: o.personId, metadata: { ocorrencia: o.id, tipo: o.tipo } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: "Ocorrência excluída. Se era suspensão de um mês já calculado, calcule a folha de novo." };
}

// ─── Plano de saúde e odontológico (27/11/2026, funcionalidade-762) ─────────

export async function criarPlanoDeSaudeAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const lido = lerPlano({
    nome: texto(fd, "nome"),
    tipo: texto(fd, "tipo"),
    cnpjOperadora: texto(fd, "cnpjOperadora"),
    registroAns: texto(fd, "registroAns"),
    valorTitular: texto(fd, "valorTitular"),
    valorDependente: texto(fd, "valorDependente"),
    faixas: FAIXAS_ETARIAS.map((_, i) => texto(fd, `faixa${i}`)),
  });
  if (!lido.ok) return erro(lido.erro);
  const p = lido.plano;
  const r = await getPrisma().dp2PlanoDeSaude.create({
    data: { tenantId: a.tenantId, companyId, nome: p.nome, tipo: p.tipo, cnpjOperadora: p.cnpjOperadora, registroAns: p.registroAns || null, valorTitular: p.valorTitular, valorDependente: p.valorDependente, faixas: p.faixas ?? undefined, criadoPorId: a.userId },
    select: { id: true },
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.plano_de_saude_criado", entityType: "Company", entityId: companyId, metadata: { plano: r.id, ...p } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Plano "${p.nome}" cadastrado. Inclua os colaboradores e os dependentes logo abaixo.` };
}

export async function excluirPlanoDeSaudeAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const prisma = getPrisma();
  const plano = await prisma.dp2PlanoDeSaude.findFirst({ where: { id: texto(fd, "planoId"), tenantId: a.tenantId }, select: { id: true, companyId: true, nome: true, _count: { select: { adesoes: true } } } });
  if (!plano) return erro("Plano não encontrado.");
  const recusa = await empresaDoEscritorio(a, plano.companyId);
  if (recusa) return erro(recusa);
  if (plano._count.adesoes > 0) return erro("O plano tem colaboradores: encerre ou exclua as adesões antes. As folhas já fechadas guardam o desconto.");
  await prisma.dp2PlanoDeSaude.delete({ where: { id: plano.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.plano_de_saude_excluido", entityType: "Company", entityId: plano.companyId, metadata: { plano: plano.id, nome: plano.nome } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Plano "${plano.nome}" excluído.` };
}

/** Inclui o colaborador no plano, com os dependentes escolhidos (só os dele). */
export async function aderirAoPlanoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const pessoa = (await colaboradoresDaEmpresa(a.tenantId, companyId)).find((p) => p.id === texto(fd, "personId") && p.dp2Vinculo);
  if (!pessoa) return erro("Escolha um colaborador com contrato no DP nesta empresa.");
  const prisma = getPrisma();
  const plano = await prisma.dp2PlanoDeSaude.findFirst({ where: { id: texto(fd, "planoId"), tenantId: a.tenantId, companyId } });
  if (!plano) return erro("Escolha um plano cadastrado nesta empresa.");
  const periodo = lerPeriodoDaAdesao({ inicio: texto(fd, "inicio"), fim: texto(fd, "fim") });
  if (!periodo.ok) return erro(periodo.erro);
  const marcados = fd.getAll("dependentes").map(String).filter(Boolean);
  const dependentes = marcados.length ? await prisma.dependente.findMany({ where: { tenantId: a.tenantId, personId: pessoa.id, id: { in: marcados } }, select: { id: true, name: true } }) : [];
  if (dependentes.length !== marcados.length) return erro(`Só dependentes de ${pessoa.name} entram no plano dele(a). Desmarque os de outros colaboradores.`);
  const r = await prisma.dp2AdesaoAoPlano.create({
    data: {
      tenantId: a.tenantId,
      companyId,
      personId: pessoa.id,
      planoId: plano.id,
      inicio: new Date(`${periodo.inicio}T00:00:00Z`),
      fim: periodo.fim ? new Date(`${periodo.fim}T00:00:00Z`) : null,
      dependentes: dependentes.map((d) => d.id),
      criadoPorId: a.userId,
    },
    select: { id: true },
  });
  // O desconto do primeiro mês, com as idades de então (no plano por faixa etária).
  const [anoIni, mesIni] = periodo.inicio.split("-").map(Number);
  const valores = { valorTitular: Number(plano.valorTitular), valorDependente: Number(plano.valorDependente), faixas: faixasGravadas(plano.faixas) };
  const nascimentos = await prisma.dependente.findMany({ where: { id: { in: dependentes.map((d) => d.id) } }, select: { birthDate: true } });
  const titularNasceu = (await prisma.person.findFirst({ where: { id: pessoa.id }, select: { birthDate: true } }))?.birthDate ?? null;
  const desconto =
    valorDoBeneficiario(valores, true, titularNasceu ? titularNasceu.toISOString().slice(0, 10) : null, anoIni, mesIni).valor +
    nascimentos.reduce((s, d) => s + valorDoBeneficiario(valores, false, d.birthDate ? d.birthDate.toISOString().slice(0, 10) : null, anoIni, mesIni).valor, 0);
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.adesao_ao_plano", entityType: "Person", entityId: pessoa.id, metadata: { adesao: r.id, plano: plano.nome, dependentes: dependentes.map((d) => d.name), ...periodo } });
  revalidatePath("/dp/colaboradores");
  return {
    ok: true,
    texto: `${pessoa.name} incluído(a) em ${plano.nome}${dependentes.length ? ` com ${dependentes.length} dependente(s)` : ""}: desconto de ${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(desconto)} por mês a partir de ${periodo.inicio.slice(5, 7)}/${periodo.inicio.slice(0, 4)}. Calcule a folha do mês.`,
  };
}

export async function encerrarAdesaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const prisma = getPrisma();
  const ad = await prisma.dp2AdesaoAoPlano.findFirst({ where: { id: texto(fd, "adesaoId"), tenantId: a.tenantId }, select: { id: true, companyId: true, personId: true, inicio: true } });
  if (!ad) return erro("Adesão não encontrada.");
  const recusa = await empresaDoEscritorio(a, ad.companyId);
  if (recusa) return erro(recusa);
  const periodo = lerPeriodoDaAdesao({ inicio: ad.inicio.toISOString().slice(0, 10), fim: texto(fd, "fim") });
  if (!periodo.ok) return erro(periodo.erro);
  if (!periodo.fim) return erro("Informe a data em que o colaborador saiu do plano.");
  await prisma.dp2AdesaoAoPlano.update({ where: { id: ad.id }, data: { fim: new Date(`${periodo.fim}T00:00:00Z`) } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.adesao_ao_plano_encerrada", entityType: "Person", entityId: ad.personId, metadata: { adesao: ad.id, fim: periodo.fim } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Adesão encerrada em ${periodo.fim.split("-").reverse().join("/")}: o desconto vale até a folha desse mês.` };
}

export async function excluirAdesaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const prisma = getPrisma();
  const ad = await prisma.dp2AdesaoAoPlano.findFirst({ where: { id: texto(fd, "adesaoId"), tenantId: a.tenantId }, select: { id: true, companyId: true, personId: true } });
  if (!ad) return erro("Adesão não encontrada.");
  const recusa = await empresaDoEscritorio(a, ad.companyId);
  if (recusa) return erro(recusa);
  await prisma.dp2AdesaoAoPlano.delete({ where: { id: ad.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.adesao_ao_plano_excluida", entityType: "Person", entityId: ad.personId, metadata: { adesao: ad.id } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: "Adesão excluída. Se a folha do mês já foi calculada, calcule de novo." };
}

// ─── Licença-prêmio e aposentadoria (27/11/2026, funcionalidade-763) ───────

const isoDoDia = (d: Date) => d.toISOString().slice(0, 10);
const brDoDia = (iso: string) => iso.split("-").reverse().join("/");

/** O gozo ou o pagamento em dinheiro da licença-prêmio, dentro do saldo; no gozo, o S-2230 motivo 16. */
export async function registrarLicencaPremioAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const pessoa = (await colaboradoresDaEmpresa(a.tenantId, companyId)).find((p) => p.id === texto(fd, "personId") && p.dp2Vinculo);
  if (!pessoa) return erro("Escolha um colaborador com contrato no DP.");
  if (!pessoa.admissionDate) return erro(`${pessoa.name} não tem data de admissão: o direito à licença-prêmio conta do início do contrato.`);
  const regra = await regraDaLicencaPremio(a.tenantId, companyId);
  if (!regra) return erro("A convenção da empresa não tem licença-prêmio: informe os anos de casa e os dias em DP › Convenções.");
  const data = texto(fd, "data");
  const naData = /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : hojeIso();
  const saldo = saldoDaLicencaPremio(isoDoDia(pessoa.admissionDate), naData, regra, await usosDaLicencaPremio(a.tenantId, pessoa.id));
  const lido = lerUsoDaLicencaPremio({ tipo: texto(fd, "tipo"), data, dias: texto(fd, "dias") }, saldo.saldo);
  if (!lido.ok) return erro(lido.erro);
  const u = lido.uso;
  const criada = await getPrisma().dp2Ocorrencia.create({
    data: { tenantId: a.tenantId, companyId, personId: pessoa.id, tipo: u.tipo, data: new Date(`${u.data}T00:00:00Z`), dias: u.dias, motivo: texto(fd, "observacao").slice(0, 500), criadoPorId: a.userId },
    select: { id: true },
  });
  let doEsocial = "";
  if (u.tipo === "LICENCA_PREMIO_GOZO" && marcado(fd, "gerarS2230")) {
    if (!(await acesso("dp2_esocial", "agir"))) doEsocial = " O S-2230 não foi gerado: falta permissão no eSocial do DP.";
    else {
      const r = await gerarAfastamento(a.tenantId, pessoa.id, { motivo: "16", inicio: u.data, fim: fimDoGozo(u), observacao: "Licença-prêmio" }, a.userId);
      doEsocial = r.ok ? " O S-2230 (licença remunerada, motivo 16) foi para DP › eSocial." : ` O S-2230 não foi gerado: ${r.erro}`;
    }
  }
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.licenca_premio_registrada", entityType: "Person", entityId: pessoa.id, metadata: { ocorrencia: criada.id, ...u, saldoAntes: saldo.saldo } });
  revalidatePath("/dp/colaboradores");
  return {
    ok: true,
    texto:
      u.tipo === "LICENCA_PREMIO_GOZO"
        ? `Gozo de ${u.dias} dia(s) de licença-prêmio de ${pessoa.name} registrado, de ${brDoDia(u.data)} a ${brDoDia(fimDoGozo(u))}, com o salário normal. Saldo: ${saldo.saldo - u.dias} dia(s).${doEsocial}`
        : `${u.dias} dia(s) de licença-prêmio de ${pessoa.name} pagos em dinheiro na folha de ${u.data.slice(5, 7)}/${u.data.slice(0, 4)}: calcule a folha do mês. Saldo: ${saldo.saldo - u.dias} dia(s).`,
  };
}

/** A aposentadoria do colaborador; na incapacidade permanente, o S-2230 motivo 06 (contrato suspenso). */
export async function registrarAposentadoriaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const pessoa = (await colaboradoresDaEmpresa(a.tenantId, companyId)).find((p) => p.id === texto(fd, "personId") && p.dp2Vinculo);
  if (!pessoa) return erro("Escolha um colaborador com contrato no DP.");
  const lido = lerAposentadoria({ tipo: texto(fd, "tipo"), data: texto(fd, "data"), beneficio: texto(fd, "beneficio") });
  if (!lido.ok) return erro(lido.erro);
  const ap = lido.aposentadoria;
  const prisma = getPrisma();
  if (await prisma.dp2Ocorrencia.findFirst({ where: { tenantId: a.tenantId, personId: pessoa.id, tipo: "APOSENTADORIA" }, select: { id: true } })) {
    return erro(`A aposentadoria de ${pessoa.name} já está registrada. Exclua o registro para informar de novo.`);
  }
  const criada = await prisma.dp2Ocorrencia.create({
    data: { tenantId: a.tenantId, companyId, personId: pessoa.id, tipo: "APOSENTADORIA", data: new Date(`${ap.data}T00:00:00Z`), dias: 0, motivo: "", detalhe: ap.tipo, beneficio: ap.beneficio, criadoPorId: a.userId },
    select: { id: true },
  });
  let doEsocial = "";
  if (ap.tipo === "INCAPACIDADE" && marcado(fd, "gerarS2230")) {
    if (!(await acesso("dp2_esocial", "agir"))) doEsocial = " O S-2230 não foi gerado: falta permissão no eSocial do DP.";
    else {
      const r = await gerarAfastamento(a.tenantId, pessoa.id, { motivo: "06", inicio: ap.data, fim: null, observacao: ap.beneficio ? `NB ${ap.beneficio}` : null }, a.userId);
      doEsocial = r.ok ? " O S-2230 (motivo 06) foi para DP › eSocial e o salário sai da folha a partir dessa data." : ` O S-2230 não foi gerado: ${r.erro}`;
    }
  }
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.aposentadoria_registrada", entityType: "Person", entityId: pessoa.id, metadata: { ocorrencia: criada.id, ...ap } });
  revalidatePath("/dp/colaboradores");
  return {
    ok: true,
    texto:
      ap.tipo === "INCAPACIDADE"
        ? `Aposentadoria por incapacidade permanente de ${pessoa.name} registrada desde ${brDoDia(ap.data)}: o contrato fica suspenso.${doEsocial}`
        : `Aposentadoria de ${pessoa.name} registrada desde ${brDoDia(ap.data)}. Ele(a) continua com INSS e FGTS normais, e o cálculo do mês avisa.`,
  };
}

// ─── Horários de trabalho (25/11/2026, funcionalidade-752) ──────────────────

export async function criarHorarioAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const lido = lerHorario({
    nome: texto(fd, "nome"),
    dias: fd.getAll("dias").map(String),
    entrada: texto(fd, "entrada"),
    saida: texto(fd, "saida"),
    intervalo: texto(fd, "intervalo"),
    tipoJornada: texto(fd, "tipoJornada"),
  });
  if (!lido.ok) return erro(lido.erro);
  const h = await getPrisma().dp2Horario.create({ data: { tenantId: a.tenantId, companyId, ...lido.horario, criadoPorId: a.userId }, select: { id: true } });
  const horas = horasDoHorario(lido.horario);
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.horario_criado", entityType: "Dp2Horario", entityId: h.id, metadata: { companyId, ...lido.horario, semanais: horas.semanais } });
  revalidatePath("/dp/configuracao");
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Horário "${lido.horario.nome}" criado: ${horas.semanais} h por semana, ${horas.mensais} h por mês.` };
}

export async function excluirHorarioAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const prisma = getPrisma();
  const h = await prisma.dp2Horario.findFirst({ where: { id: texto(fd, "horarioId"), tenantId: a.tenantId }, select: { id: true, nome: true, companyId: true } });
  if (!h) return erro("Horário não encontrado.");
  const recusa = await empresaDoEscritorio(a, h.companyId);
  if (recusa) return erro(recusa);
  const emUso = await prisma.dp2Vinculo.count({ where: { tenantId: a.tenantId, horarioId: h.id } });
  if (emUso > 0) return erro(`O horário está em ${emUso} contrato(s): troque o horário deles antes de excluir.`);
  await prisma.dp2Horario.delete({ where: { id: h.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.horario_excluido", entityType: "Dp2Horario", entityId: h.id, metadata: { nome: h.nome } });
  revalidatePath("/dp/configuracao");
  return { ok: true, texto: `Horário "${h.nome}" excluído.` };
}

// ─── Saldo inicial das médias (25/11/2026, funcionalidade-747) ──────────────

/**
 * Grava o saldo inicial colado da Domínio ("Lançamento de Rubricas para
 * Médias"): as rubricas de cada mês antes do DP 2. Importar de novo troca o da
 * mesma pessoa, mês e rubrica. Entra como "a conferir": só vale na média
 * depois do Conferir.
 */
export async function importarSaldoInicialAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const colado = texto(fd, "texto");
  if (!colado) return erro("Cole as linhas da Domínio: CPF; competência; rubrica; valor.");
  const prisma = getPrisma();
  const [pessoas, rubricas, primeira] = await Promise.all([
    colaboradoresDaEmpresa(a.tenantId, companyId),
    prisma.dp2Rubrica.findMany({ where: { tenantId: a.tenantId }, select: { id: true, codigo: true, nome: true, tipo: true, mediaFerias: true, mediaDecimo: true, mediaRescisao: true } }),
    prisma.dp2Competencia.findFirst({ where: { tenantId: a.tenantId, companyId, tipo: "MENSAL" }, orderBy: [{ ano: "asc" }, { mes: "asc" }], select: { ano: true, mes: true } }),
  ]);
  const antesDe = primeira ? `${primeira.ano}-${String(primeira.mes).padStart(2, "0")}` : undefined;
  const lido = lerSaldoInicial(colado, pessoas, rubricas, antesDe);
  if (lido.erros.length > 0) {
    const mais = lido.erros.length > 8 ? ` E mais ${lido.erros.length - 8}.` : "";
    return erro(`Nada gravado: corrija ${lido.erros.length === 1 ? "a linha" : `as ${lido.erros.length} linhas`} e cole de novo. ${lido.erros.slice(0, 8).join(" ")}${mais}`);
  }
  if (lido.linhas.length === 0) return erro("Nenhuma linha com CPF, competência, rubrica e valor.");
  await prisma.$transaction(
    lido.linhas.map((l) =>
      prisma.dp2SaldoInicialMedia.upsert({
        where: { personId_competencia_rubricaId: { personId: l.personId, competencia: l.competencia, rubricaId: l.rubricaId } },
        create: { tenantId: a.tenantId, companyId, ...l, criadoPorId: a.userId },
        update: { valor: l.valor, conferidoEm: null, criadoPorId: a.userId },
      })
    )
  );
  const quantas = new Set(lido.linhas.map((l) => l.personId)).size;
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.saldo_inicial_importado", entityType: "Company", entityId: companyId, metadata: { linhas: lido.linhas.length, pessoas: quantas } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `${lido.linhas.length} linha(s) de ${quantas} colaborador(es) a conferir.${lido.avisos.length ? ` ${lido.avisos.join(" ")}` : ""}` };
}

/** Confere o saldo inicial de uma pessoa (ou de todas da empresa): a partir daí ele entra na média. */
export async function conferirSaldoInicialAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const personId = texto(fd, "personId") || undefined;
  const r = await getPrisma().dp2SaldoInicialMedia.updateMany({ where: { tenantId: a.tenantId, companyId, personId, conferidoEm: null }, data: { conferidoEm: new Date() } });
  if (r.count === 0) return erro("Não há saldo inicial a conferir.");
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.saldo_inicial_conferido", entityType: personId ? "Person" : "Company", entityId: personId ?? companyId, metadata: { linhas: r.count } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `${r.count} linha(s) conferida(s): já entram nas médias.` };
}

/** Apaga o saldo inicial de uma pessoa, para importar de novo. */
export async function apagarSaldoInicialAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const personId = texto(fd, "personId");
  if (!personId) return erro("Escolha o colaborador.");
  const r = await getPrisma().dp2SaldoInicialMedia.deleteMany({ where: { tenantId: a.tenantId, companyId, personId } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.saldo_inicial_apagado", entityType: "Person", entityId: personId, metadata: { linhas: r.count } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Saldo inicial apagado (${r.count} linha(s)).` };
}

// ─── Documentos do DP nos Arquivos (26/11/2026, funcionalidade-776) ─────────

/**
 * Gera o documento escolhido (ficha de registro, contrato de experiência,
 * histórico PPP, ficha de atualização da CTPS, o quadro de horário ou a
 * movimentação de empregados do período) e o
 * guarda em Arquivos › Departamento Pessoal da empresa.
 */
export async function guardarDocumentoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const qual = texto(fd, "tipo");
  // Os documentos do colaborador (ficha de registro, contrato…) trazem o
  // salário: restritos como o contrato — src/lib/dp2/salarioRestrito.ts. O
  // quadro de horário e a movimentação não trazem.
  if (qual !== "QUADRO" && qual !== "MOVIMENTACAO") {
    const restrito = await salarioRestritoNoModulo(a.ctx, "dp2_colaboradores", companyId);
    if (restrito) return erro(TEXTO_DO_SALARIO_RESTRITO[restrito]);
  }
  let doc: Awaited<ReturnType<typeof quadroDeHorarioDaEmpresa>>;
  if (qual === "QUADRO") doc = await quadroDeHorarioDaEmpresa(a.tenantId, companyId);
  else if (qual === "MOVIMENTACAO") doc = await movimentacaoDaEmpresa(a.tenantId, companyId, texto(fd, "de"), texto(fd, "ate"));
  else {
    const personId = texto(fd, "pessoa");
    if (!personId) return erro("Escolha o colaborador.");
    doc = await documentoDoColaborador(a.tenantId, personId, lerTipoDeDocumento(qual));
    if (doc.ok && doc.companyId !== companyId) return erro("O colaborador não é desta empresa.");
  }
  if (!doc.ok) return erro(doc.erro);
  const pasta = await pastaDoModeloDaEmpresa(a.tenantId, companyId, "Departamento Pessoal");
  if (!pasta) return erro("A empresa não tem a pasta Departamento Pessoal nos Arquivos (ela vem do modelo de pastas do escritório).");
  const guardado = await guardarArquivo({ tenantId: a.tenantId, folderId: pasta, arquivo: new File([new Uint8Array(doc.pdf)], doc.nome, { type: "application/pdf" }), uploadedByUserId: a.userId });
  if (!guardado.ok) return erro(`Não deu para guardar: ${guardado.erro}`);
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.documento_guardado", entityType: "Company", entityId: companyId, metadata: { tipo: qual || "FICHA", arquivo: guardado.arquivoId, nome: guardado.nome } });
  revalidatePath("/arquivos");
  return { ok: true, texto: `"${guardado.nome}" guardado em Arquivos › Departamento Pessoal.${doc.faltas.length ? ` Falta no cadastro: ${doc.faltas.join("; ")}.` : ""}` };
}

// ─── Parcelamento de encargos (27/11/2026, funcionalidade-764) ──────────────

export async function criarParcelamentoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const lido = lerParcelamento({
    tipo: texto(fd, "tipo"),
    numero: texto(fd, "numero"),
    valorConsolidado: texto(fd, "valorConsolidado"),
    quantidade: texto(fd, "quantidade"),
    primeiroVencimento: texto(fd, "primeiroVencimento"),
    observacao: texto(fd, "observacao"),
  });
  if (!lido.ok) return erro(lido.erro);
  const p = lido.parcelamento;
  const parcelas = gerarParcelas(p);
  const criado = await getPrisma().dp2Parcelamento.create({
    data: {
      tenantId: a.tenantId,
      companyId,
      tipo: p.tipo,
      numero: p.numero,
      valorConsolidado: p.valorConsolidado,
      quantidade: p.quantidade,
      primeiroVencimento: new Date(`${p.primeiroVencimento}T00:00:00Z`),
      observacao: p.observacao,
      criadoPorId: a.userId,
      parcelas: { create: parcelas.map((x) => ({ tenantId: a.tenantId, numero: x.numero, vencimento: new Date(`${x.vencimento}T00:00:00Z`), valor: x.valor })) },
    },
    select: { id: true },
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.parcelamento_criado", entityType: "Company", entityId: companyId, metadata: { parcelamento: criado.id, ...p } });
  revalidatePath("/dp");
  return { ok: true, texto: `Parcelamento ${p.numero} cadastrado: ${p.quantidade} parcela(s) de ${brlDp2(parcelas[0].valor)} a partir de ${p.primeiroVencimento.split("-").reverse().join("/")}.` };
}

export async function excluirParcelamentoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const prisma = getPrisma();
  const p = await prisma.dp2Parcelamento.findFirst({ where: { id: texto(fd, "parcelamentoId"), tenantId: a.tenantId }, select: { id: true, companyId: true, numero: true } });
  if (!p) return erro("Parcelamento não encontrado.");
  const recusa = await empresaDoEscritorio(a, p.companyId);
  if (recusa) return erro(recusa);
  await prisma.dp2Parcelamento.delete({ where: { id: p.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.parcelamento_excluido", entityType: "Company", entityId: p.companyId, metadata: { parcelamento: p.id, numero: p.numero } });
  revalidatePath("/dp");
  return { ok: true, texto: `Parcelamento ${p.numero} excluído.` };
}

/** Marca a próxima parcela em aberto (ou a escolhida) como paga, com a data e o valor pago; ou desfaz. */
export async function pagarParcelaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const prisma = getPrisma();
  const parcela = await prisma.dp2ParcelaDoParcelamento.findFirst({
    where: { id: texto(fd, "parcelaId"), tenantId: a.tenantId },
    include: { parcelamento: { select: { companyId: true, numero: true } } },
  });
  if (!parcela) return erro("Parcela não encontrada.");
  const recusa = await empresaDoEscritorio(a, parcela.parcelamento.companyId);
  if (recusa) return erro(recusa);
  if (texto(fd, "desfazer") === "1") {
    await prisma.dp2ParcelaDoParcelamento.update({ where: { id: parcela.id }, data: { pagaEm: null, valorPago: null, pagaPorId: null } });
    await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.parcela_reaberta", entityType: "Company", entityId: parcela.parcelamento.companyId, metadata: { parcelamento: parcela.parcelamento.numero, parcela: parcela.numero } });
    revalidatePath("/dp");
    return { ok: true, texto: `Parcela ${parcela.numero} do parcelamento ${parcela.parcelamento.numero} voltou para em aberto.` };
  }
  const lido = lerPagamento({ pagaEm: texto(fd, "pagaEm"), valorPago: texto(fd, "valorPago") }, { valor: Number(parcela.valor) });
  if (!lido.ok) return erro(lido.erro);
  await prisma.dp2ParcelaDoParcelamento.update({ where: { id: parcela.id }, data: { pagaEm: new Date(`${lido.pagaEm}T00:00:00Z`), valorPago: lido.valorPago, pagaPorId: a.userId } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.parcela_paga", entityType: "Company", entityId: parcela.parcelamento.companyId, metadata: { parcelamento: parcela.parcelamento.numero, parcela: parcela.numero, ...lido } });
  revalidatePath("/dp");
  return { ok: true, texto: `Parcela ${parcela.numero} do parcelamento ${parcela.parcelamento.numero} paga em ${lido.pagaEm.split("-").reverse().join("/")} (${brlDp2(lido.valorPago)}).` };
}

const brlDp2 = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

// ─── Guias da folha (26/11/2026, funcionalidade-744) ────────────────────────

/**
 * Anexa a GFD (guia do FGTS Digital) da competência: o FGTS Digital não tem
 * API, então o DP baixa a guia no portal e anexa aqui o PDF, com o valor e o
 * vencimento. O PDF vai para Arquivos › Guias da empresa e a guia entra na
 * lista de guias (tipo FGTS); a competência confere o valor com o FGTS do mês.
 */
export async function anexarGfdAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  const comp = r0.comp;
  if (comp.tipo !== "MENSAL") return erro("A GFD daqui é a da folha mensal.");
  const lido = lerGuiaDoFgts(texto(fd, "valor"), texto(fd, "vencimento"));
  if (!lido.ok) return erro(lido.erro);
  const pdf = fd.get("arquivo");
  if (!(pdf instanceof File) || pdf.size === 0) return erro("Anexe o PDF da GFD.");
  if (pdf.size > 5 * 1024 * 1024) return erro("O PDF passa de 5 MB.");
  const pasta = await pastaDoModeloDaEmpresa(a.tenantId, comp.companyId, "guias");
  if (!pasta) return erro("A empresa não tem a pasta Guias nos Arquivos (ela vem do modelo de pastas do escritório).");
  const competencia = `${comp.ano}-${String(comp.mes).padStart(2, "0")}`;
  const nome = `GFD FGTS Digital ${String(comp.mes).padStart(2, "0")}-${comp.ano}.pdf`;
  const guardado = await guardarArquivo({ tenantId: a.tenantId, folderId: pasta, arquivo: new File([await pdf.arrayBuffer()], nome, { type: pdf.type || "application/pdf" }), uploadedByUserId: a.userId });
  if (!guardado.ok) return erro(`Não deu para guardar o PDF: ${guardado.erro}`);
  const guia = await getPrisma().guia.create({
    data: {
      tenantId: a.tenantId,
      companyId: comp.companyId,
      tipo: "FGTS",
      descricao: `GFD do FGTS Digital · ${String(comp.mes).padStart(2, "0")}/${comp.ano}`,
      competencia,
      vencimento: lido.vencimento,
      valor: lido.valor,
      origem: "DP2",
      driveFileId: guardado.arquivoId,
      emitidaPorId: a.userId,
    },
    select: { id: true },
  });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.gfd_anexada",
    entityType: "Guia",
    entityId: guia.id,
    metadata: { competencia, valor: lido.valor, vencimento: lido.vencimento },
  });
  revalidarCompetencia(competenciaId);
  revalidatePath("/guias");
  return { ok: true, texto: "GFD anexada: está em Arquivos › Guias e na lista de guias." };
}

// ─── Totalizadores do eSocial (26/11/2026, funcionalidade-755) ─────────────

/**
 * Importa os totalizadores do eSocial (S-5001, S-5002, S-5003, S-5011, S-5013)
 * da competência a partir dos XML de retorno (soltos ou .zip). Só entra o que
 * é do período e do empregador da competência; importar de novo troca o do
 * mesmo tipo, período e CPF. Liga cada um ao evento da fila pelo recibo de
 * origem, quando ele está registrado.
 */
export async function importarTotalizadoresAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  const comp = r0.comp;
  if (comp.tipo !== "MENSAL" && comp.tipo !== "DECIMO_2") return erro("Os totalizadores são da folha mensal e do 13º (2ª parcela).");
  const prisma = getPrisma();
  const empresa = await prisma.company.findFirst({ where: { id: comp.companyId, tenantId: a.tenantId }, select: { cnpj: true } });
  const raiz = (empresa?.cnpj ?? "").replace(/\D/g, "").slice(0, 8);
  const arquivos = fd.getAll("arquivo").filter((f): f is File => typeof f !== "string" && f.size > 0);
  if (arquivos.length === 0) return erro("Escolha os .xml de retorno ou o .zip do eSocial.");
  const conteudos = await Promise.all(arquivos.map(async (f) => ({ nome: f.name, conteudo: new Uint8Array(await f.arrayBuffer()) })));
  const leitura = lerTotalizadores(conteudos);
  const perApur = comp.tipo === "DECIMO_2" ? String(comp.ano) : `${comp.ano}-${String(comp.mes).padStart(2, "0")}`;
  const doPeriodo = leitura.lidos.filter((l) => l.perApur === perApur);
  const deOutraEmpresa = doPeriodo.filter((l) => raiz && l.empregador.slice(0, 8) !== raiz);
  const validos = doPeriodo.filter((l) => !raiz || l.empregador.slice(0, 8) === raiz);
  if (validos.length === 0) {
    const fora = leitura.lidos.length - doPeriodo.length;
    return erro(
      [
        "Nenhum totalizador desta competência e desta empresa nos arquivos.",
        fora ? `${fora} é(são) de outro período.` : "",
        deOutraEmpresa.length ? `${deOutraEmpresa.length} é(são) de outro empregador.` : "",
        ...leitura.problemas,
      ]
        .filter(Boolean)
        .join(" ")
    );
  }
  await gravarTotalizadores(a.tenantId, comp.companyId, competenciaId, a.userId, validos);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_totalizadores_importados",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { perApur, lidos: validos.length, outroPeriodo: leitura.lidos.length - doPeriodo.length, outraEmpresa: deOutraEmpresa.length },
  });
  revalidarCompetencia(competenciaId);
  const contagem = (["S-5001", "S-5002", "S-5003", "S-5011", "S-5013"] as const)
    .map((t) => [t, validos.filter((v) => v.tipo === t).length] as const)
    .filter(([, q]) => q > 0)
    .map(([t, q]) => `${q} ${t}`)
    .join(", ");
  const avisos = [deOutraEmpresa.length ? `${deOutraEmpresa.length} de outro empregador ficaram de fora.` : "", ...leitura.problemas].filter(Boolean).join(" ");
  return { ok: true, texto: `Totalizadores importados: ${contagem}.${avisos ? ` ${avisos}` : ""}` };
}

// ─── Reajuste coletivo (26/11/2026, funcionalidade-760) ─────────────────────

/**
 * Aplica o reajuste da convenção a todos os empregados (CLT) ativos com
 * contrato na empresa: o percentual e, se houver, o piso. Cada mudança entra
 * no histórico salarial. O S-2206 de cada um sai depois, em DP › eSocial.
 */
export async function reajusteColetivoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  // Mexe no salário (ou o mostra): restrito como o contrato — src/lib/dp2/salarioRestrito.ts.
  const restrito = await salarioRestritoNoModulo(a.ctx, "dp2_colaboradores", companyId);
  if (restrito) return erro(TEXTO_DO_SALARIO_RESTRITO[restrito]);
  const lido = lerReajuste({ percentual: texto(fd, "percentual"), piso: texto(fd, "piso"), data: texto(fd, "data"), motivo: texto(fd, "motivo") });
  if (!lido.ok) return erro(lido.erro);
  const r = lido.reajuste;
  // Com colaboradores marcados na lista (I2, 09/12/2026), só eles; sem, todos os CLT ativos.
  const marcados = new Set(fd.getAll("personId").map(String));
  const pessoas = (await colaboradoresDaEmpresa(a.tenantId, companyId)).filter(
    (p) => p.dp2Vinculo && p.active && !p.dismissalDate && regimeDaCategoria(p.dp2Vinculo.categoria) === "CLT" && (marcados.size === 0 || marcados.has(p.id))
  );
  const previsao = preverReajuste(
    pessoas.map((p) => ({
      personId: p.id,
      nome: p.name,
      salarioBase: Number(p.dp2Vinculo!.salarioBase),
      tipoSalario: p.dp2Vinculo!.tipoSalario,
      horasMensais: p.dp2Vinculo!.horasMensais,
      aulasSemanais: p.dp2Vinculo!.aulasSemanais,
      horaAtividade: p.dp2Vinculo!.horaAtividade == null ? null : Number(p.dp2Vinculo!.horaAtividade),
    })),
    r
  ).filter((x) => x.pelo !== "SEM_MUDANCA");
  if (previsao.length === 0) return erro("Ninguém muda de salário com esse reajuste.");
  const depois = await mudancaDepoisDaData(a.tenantId, previsao, r.data);
  if (depois) return erro(depois);
  const prisma = getPrisma();
  const data = new Date(`${r.data}T00:00:00Z`);
  await prisma.$transaction(async (tx) => {
    for (const x of previsao) {
      await tx.dp2Vinculo.update({ where: { personId: x.personId }, data: { salarioBase: x.depois } });
      await tx.person.update({ where: { id: x.personId }, data: { currentSalary: x.depois } });
      await tx.dp2HistoricoSalarial.create({
        data: { tenantId: a.tenantId, companyId, personId: x.personId, data, salarioAnterior: x.antes, salario: x.depois, motivo: x.pelo === "PISO" ? `${r.motivo} (piso)` : r.motivo, criadoPorId: a.userId },
      });
    }
  });
  // O S-2206 de cada um (funcionalidade-760): a alteração salarial vai ao eSocial com a data do reajuste.
  let s2206 = 0;
  if (marcado(fd, "gerarS2206")) {
    for (const x of previsao) {
      const g = await gerarAlteracao(a.tenantId, x.personId, r.data, `Reajuste salarial: ${r.motivo}`, a.userId);
      if (g.ok) s2206++;
    }
    revalidatePath("/dp/esocial");
  }
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.reajuste_coletivo",
    entityType: "Company",
    entityId: companyId,
    metadata: { ...r, pessoas: previsao.length, peloPiso: previsao.filter((x) => x.pelo === "PISO").length, s2206 },
  });
  revalidatePath("/dp/colaboradores");
  const passado = r.data < new Date().toISOString().slice(0, 10);
  return {
    ok: true,
    texto: `Reajuste aplicado a ${previsao.length} colaborador(es) a partir de ${r.data.split("-").reverse().join("/")}. ${
      s2206 ? `${s2206} S-2206 gerado(s) em DP › eSocial.` : "Gere o S-2206 de cada um em DP › eSocial."
    }${passado ? " Os meses já fechados desde a data pagaram o salário antigo: lance as diferenças na competência aberta (Diferenças retroativas)." : ""}`,
  };
}

// ─── Transferência entre empresas (26/11/2026, funcionalidade-771) ─────────

/**
 * Passa o contrato do colaborador para outra empresa do escritório, sem
 * rescisão: muda a empresa do cadastro e do contrato do DP 2; admissão,
 * férias, médias e histórico ficam com a pessoa.
 */
export async function transferirColaboradorAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const deCompanyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, deCompanyId);
  if (recusa) return erro(recusa);
  const paraCompanyId = texto(fd, "paraCompanyId");
  const recusaDestino = await empresaDoEscritorio(a, paraCompanyId);
  if (recusaDestino) return erro(recusaDestino);
  const pessoa = (await colaboradoresDaEmpresa(a.tenantId, deCompanyId)).find((p) => p.id === texto(fd, "personId") && p.dp2Vinculo);
  if (!pessoa) return erro("Escolha um colaborador com contrato no DP nesta empresa.");
  const lido = lerTransferencia(
    { personId: pessoa.id, deCompanyId, paraCompanyId, data: texto(fd, "data"), motivo: texto(fd, "motivo") },
    { admissao: pessoa.admissionDate ? pessoa.admissionDate.toISOString().slice(0, 10) : null, desligamento: pessoa.dismissalDate ? pessoa.dismissalDate.toISOString().slice(0, 10) : null }
  );
  if (!lido.ok) return erro(lido.erro);
  const t = lido.transferencia;
  const prisma = getPrisma();
  const [de, para] = await Promise.all([
    prisma.company.findFirst({ where: { id: deCompanyId, tenantId: a.tenantId }, select: { name: true, tradeName: true, displayName: true, cnpj: true } }),
    prisma.company.findFirst({ where: { id: paraCompanyId, tenantId: a.tenantId }, select: { name: true, tradeName: true, displayName: true, cnpj: true } }),
  ]);
  if (!de || !para) return erro("Empresa não encontrada.");
  await prisma.$transaction(async (tx) => {
    await tx.person.update({ where: { id: pessoa.id }, data: { currentCompanyId: paraCompanyId } });
    await tx.dp2Vinculo.update({ where: { personId: pessoa.id }, data: { companyId: paraCompanyId, ambienteId: null } });
    await tx.dp2Transferencia.create({
      data: { tenantId: a.tenantId, companyId: paraCompanyId, deCompanyId, personId: pessoa.id, data: new Date(`${t.data}T00:00:00Z`), motivo: t.motivo, matriculaAnterior: pessoa.dp2Vinculo!.matricula, criadoPorId: a.userId },
    });
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.colaborador_transferido", entityType: "Person", entityId: pessoa.id, metadata: { nome: pessoa.name, de: deCompanyId, para: paraCompanyId, data: t.data } });
  revalidatePath("/dp/colaboradores");
  const avisos = avisosDaTransferencia({ nome: nomeExibicao(de), cnpj: de.cnpj }, { nome: nomeExibicao(para), cnpj: para.cnpj });
  return { ok: true, texto: `${pessoa.name} transferido(a) para ${nomeExibicao(para)} em ${t.data.split("-").reverse().join("/")}. ${avisos.join(" ")}` };
}

// ─── Cadastros de SST: ambientes, EPI e entregas (26/11/2026, funcionalidade-761) ─

export async function criarAmbienteAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const lido = lerAmbiente({ nome: texto(fd, "nome"), atividade: texto(fd, "atividade"), agentes: texto(fd, "agentes"), usaEpc: texto(fd, "usaEpc"), usaEpi: texto(fd, "usaEpi") });
  if (!lido.ok) return erro(lido.erro);
  const amb = lido.ambiente;
  const r = await getPrisma().dp2Ambiente.create({ data: { tenantId: a.tenantId, companyId, ...amb, criadoPorId: a.userId }, select: { id: true } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.ambiente_criado", entityType: "Company", entityId: companyId, metadata: { ambiente: r.id, nome: amb.nome, agentes: amb.agentes } });
  revalidatePath("/dp/configuracao");
  return { ok: true, texto: `Ambiente "${amb.nome}" cadastrado. Ele aparece no S-2240 em DP › eSocial.` };
}

export async function criarMedicoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const lido = lerMedico({ nome: texto(fd, "nome"), crm: texto(fd, "crm"), uf: texto(fd, "uf") });
  if (!lido.ok) return erro(lido.erro);
  const r = await getPrisma().dp2Medico.create({ data: { tenantId: a.tenantId, companyId, ...lido.medico, criadoPorId: a.userId }, select: { id: true } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.medico_criado", entityType: "Company", entityId: companyId, metadata: { medico: r.id, ...lido.medico } });
  revalidatePath("/dp/configuracao");
  return { ok: true, texto: `${lido.medico.nome} (CRM ${lido.medico.crm}/${lido.medico.uf}) cadastrado. Ele aparece no ASO em DP › eSocial.` };
}

export async function excluirMedicoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const prisma = getPrisma();
  const m = await prisma.dp2Medico.findFirst({ where: { id: texto(fd, "medicoId"), tenantId: a.tenantId }, select: { id: true, companyId: true, nome: true } });
  if (!m) return erro("Médico não encontrado.");
  const recusa = await empresaDoEscritorio(a, m.companyId);
  if (recusa) return erro(recusa);
  await prisma.dp2Medico.delete({ where: { id: m.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.medico_excluido", entityType: "Company", entityId: m.companyId, metadata: { medico: m.id, nome: m.nome } });
  revalidatePath("/dp/configuracao");
  return { ok: true, texto: `${m.nome} excluído. Os ASOs já gerados ficam como estão.` };
}

export async function excluirAmbienteAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const prisma = getPrisma();
  const amb = await prisma.dp2Ambiente.findFirst({ where: { id: texto(fd, "ambienteId"), tenantId: a.tenantId }, select: { id: true, companyId: true, nome: true } });
  if (!amb) return erro("Ambiente não encontrado.");
  const recusa = await empresaDoEscritorio(a, amb.companyId);
  if (recusa) return erro(recusa);
  await prisma.$transaction([
    prisma.dp2Vinculo.updateMany({ where: { tenantId: a.tenantId, ambienteId: amb.id }, data: { ambienteId: null } }),
    prisma.dp2Ambiente.delete({ where: { id: amb.id } }),
  ]);
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.ambiente_excluido", entityType: "Company", entityId: amb.companyId, metadata: { ambiente: amb.id, nome: amb.nome } });
  revalidatePath("/dp/configuracao");
  return { ok: true, texto: `Ambiente "${amb.nome}" excluído. Os S-2240 já gerados ficam como estão.` };
}

export async function criarEpiAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const lido = lerEpi({ nome: texto(fd, "nome"), ca: texto(fd, "ca"), validadeCa: texto(fd, "validadeCa") });
  if (!lido.ok) return erro(lido.erro);
  const epi = lido.epi;
  const r = await getPrisma().dp2Epi.create({
    data: { tenantId: a.tenantId, companyId, nome: epi.nome, ca: epi.ca, validadeCa: epi.validadeCa ? new Date(`${epi.validadeCa}T00:00:00Z`) : null, criadoPorId: a.userId },
    select: { id: true },
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.epi_criado", entityType: "Company", entityId: companyId, metadata: { epi: r.id, ...epi } });
  revalidatePath("/dp/configuracao");
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `EPI "${epi.nome}" (CA ${epi.ca}) cadastrado. As entregas ficam em DP › Colaboradores.` };
}

export async function excluirEpiAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const prisma = getPrisma();
  const epi = await prisma.dp2Epi.findFirst({ where: { id: texto(fd, "epiId"), tenantId: a.tenantId }, select: { id: true, companyId: true, nome: true, _count: { select: { entregas: true } } } });
  if (!epi) return erro("EPI não encontrado.");
  const recusa = await empresaDoEscritorio(a, epi.companyId);
  if (recusa) return erro(recusa);
  if (epi._count.entregas > 0) return erro("Este EPI já foi entregue a colaboradores: a ficha de controle precisa dele. Cadastre o novo CA como outro EPI.");
  await prisma.dp2Epi.delete({ where: { id: epi.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.epi_excluido", entityType: "Company", entityId: epi.companyId, metadata: { epi: epi.id, nome: epi.nome } });
  revalidatePath("/dp/configuracao");
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `EPI "${epi.nome}" excluído.` };
}

export async function registrarEntregaDeEpiAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const pessoa = (await colaboradoresDaEmpresa(a.tenantId, companyId)).find((p) => p.id === texto(fd, "personId") && p.dp2Vinculo);
  if (!pessoa) return erro("Escolha um colaborador com contrato no DP nesta empresa.");
  const prisma = getPrisma();
  const epi = await prisma.dp2Epi.findFirst({ where: { id: texto(fd, "epiId"), tenantId: a.tenantId, companyId } });
  if (!epi) return erro("Escolha um EPI cadastrado nesta empresa.");
  const lido = lerEntregaDeEpi({ data: texto(fd, "data"), quantidade: texto(fd, "quantidade") }, { validadeCa: epi.validadeCa ? epi.validadeCa.toISOString().slice(0, 10) : null });
  if (!lido.ok) return erro(lido.erro);
  const en = lido.entrega;
  const r = await prisma.dp2EntregaDeEpi.create({
    data: { tenantId: a.tenantId, companyId, personId: pessoa.id, epiId: epi.id, data: new Date(`${en.data}T00:00:00Z`), quantidade: en.quantidade, criadoPorId: a.userId },
    select: { id: true },
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.epi_entregue", entityType: "Person", entityId: pessoa.id, metadata: { entrega: r.id, nome: pessoa.name, epi: epi.nome, ca: epi.ca, ...en } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Entrega de ${en.quantidade} × ${epi.nome} (CA ${epi.ca}) a ${pessoa.name} registrada. Imprima a ficha de EPI para assinatura.` };
}

export async function excluirEntregaDeEpiAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const prisma = getPrisma();
  const en = await prisma.dp2EntregaDeEpi.findFirst({ where: { id: texto(fd, "entregaId"), tenantId: a.tenantId }, select: { id: true, companyId: true, personId: true } });
  if (!en) return erro("Entrega não encontrada.");
  const recusa = await empresaDoEscritorio(a, en.companyId);
  if (recusa) return erro(recusa);
  await prisma.dp2EntregaDeEpi.delete({ where: { id: en.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.entrega_de_epi_excluida", entityType: "Person", entityId: en.personId, metadata: { entrega: en.id } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: "Entrega de EPI excluída." };
}

// ─── Alocação em tomador: cessão de mão de obra e temporário (26/11/2026, funcionalidade-772) ─

export async function registrarAlocacaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const pessoa = (await colaboradoresDaEmpresa(a.tenantId, companyId)).find((p) => p.id === texto(fd, "personId") && p.dp2Vinculo);
  if (!pessoa) return erro("Escolha um colaborador com contrato no DP nesta empresa.");
  const lido = lerAlocacao({ tipo: texto(fd, "tipo"), tomadorCnpj: texto(fd, "tomadorCnpj"), tomadorNome: texto(fd, "tomadorNome"), inicio: texto(fd, "inicio"), fim: texto(fd, "fim") });
  if (!lido.ok) return erro(lido.erro);
  const al = lido.alocacao;
  const r = await getPrisma().dp2Alocacao.create({
    data: {
      tenantId: a.tenantId,
      companyId,
      personId: pessoa.id,
      tipo: al.tipo,
      tomadorCnpj: al.tomadorCnpj,
      tomadorNome: al.tomadorNome,
      inicio: new Date(`${al.inicio}T00:00:00Z`),
      fim: al.fim ? new Date(`${al.fim}T00:00:00Z`) : null,
      criadoPorId: a.userId,
    },
    select: { id: true },
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.alocacao_registrada", entityType: "Person", entityId: pessoa.id, metadata: { alocacao: r.id, nome: pessoa.name, ...al } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `${pessoa.name} alocado(a) em ${rotuloDoTomador(al)} (${NOME_DA_ALOCACAO[al.tipo].toLowerCase()}). A folha da competência sai separada por tomador.` };
}

export async function excluirAlocacaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const prisma = getPrisma();
  const al = await prisma.dp2Alocacao.findFirst({ where: { id: texto(fd, "alocacaoId"), tenantId: a.tenantId }, select: { id: true, companyId: true, personId: true, tomadorNome: true } });
  if (!al) return erro("Alocação não encontrada.");
  const recusa = await empresaDoEscritorio(a, al.companyId);
  if (recusa) return erro(recusa);
  await prisma.dp2Alocacao.delete({ where: { id: al.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.alocacao_excluida", entityType: "Person", entityId: al.personId, metadata: { alocacao: al.id, tomador: al.tomadorNome } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: "Alocação excluída." };
}

// ─── Adiantamento salarial (26/11/2026, funcionalidade-758) ─────────────────

/**
 * Lança o adiantamento (vale) do mês para os empregados com contrato, pelo
 * percentual da configuração da empresa, na rubrica ADIANTAMENTO (o cálculo
 * desconta na folha). Quem já tem adiantamento lançado no mês fica como está.
 */
export async function lancarAdiantamentoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  const comp = r0.comp;
  if (comp.situacao === "FECHADA") return erro("Competência fechada: reabra para lançar.");
  if (comp.tipo !== "MENSAL") return erro("O adiantamento é da folha mensal.");
  const cfg = await configDaEmpresa(a.tenantId, comp.companyId);
  if (!cfg.adiantamento) return erro("Configure o percentual e o dia do adiantamento na Configuração da empresa.");
  const prisma = getPrisma();
  const rubrica = await prisma.dp2Rubrica.findFirst({ where: { tenantId: a.tenantId, papel: "ADIANTAMENTO", ativa: true } });
  if (!rubrica) return erro("A rubrica de adiantamento salarial não está ativa no catálogo.");
  const pessoas = (await colaboradoresDaCompetencia(a.tenantId, comp.companyId, comp.ano, comp.mes, comp.tipo)).filter((p) => p.dp2Vinculo && regimeDaCategoria(p.dp2Vinculo.categoria) === "CLT");
  const comAdiantamento = new Set(
    (await prisma.dp2Evento.findMany({ where: { tenantId: a.tenantId, competenciaId, rubricaId: rubrica.id }, select: { personId: true } })).map((e) => e.personId)
  );
  const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
  const linhas = adiantamentoDoMes(
    pessoas.map((p) => ({
      personId: p.id,
      nome: p.name,
      salarioMensal: salarioMensalCheio(vinculoDoMotor(p.dp2Vinculo!)),
      admissao: dia(p.admissionDate),
      desligamento: dia(p.dismissalDate),
      jaTemAdiantamento: comAdiantamento.has(p.id),
    })),
    cfg.adiantamento,
    comp.ano,
    comp.mes
  );
  const lancar = linhas.filter((l) => !l.fora && l.valor > 0);
  if (lancar.length === 0) return erro("Ninguém para lançar: quem tem contrato já tem adiantamento no mês ou ficou de fora.");
  const observacao = `Adiantamento de ${cfg.adiantamento.percentual}% do salário (dia ${cfg.adiantamento.dia})`;
  await prisma.$transaction([
    prisma.dp2Evento.createMany({
      data: lancar.map((l) => ({ tenantId: a.tenantId, competenciaId, personId: l.personId, rubricaId: rubrica.id, valor: l.valor, origem: "DP" as const, observacao, criadoPorId: a.userId })),
    }),
    ...(comp.situacao === "CALCULADA" ? [prisma.dp2Competencia.update({ where: { id: competenciaId }, data: { situacao: "ABERTA" } })] : []),
  ]);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.adiantamento_lancado",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { pessoas: lancar.length, percentual: cfg.adiantamento.percentual, total: lancar.reduce((s, l) => s + l.valor, 0) },
  });
  revalidarCompetencia(competenciaId);
  const fora = linhas.filter((l) => l.fora).length;
  return { ok: true, texto: `Adiantamento lançado para ${lancar.length} colaborador(es)${fora ? `; ${fora} ficaram de fora` : ""}.` };
}

// ─── Níveis salariais (26/11/2026, funcionalidade-760) ──────────────────────

export async function criarNivelAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const lido = lerNivel({ nome: texto(fd, "nome"), faixas: texto(fd, "faixas") });
  if (!lido.ok) return erro(lido.erro);
  // Grade do professor (funcionalidade-773): os valores das faixas são de hora-aula.
  const horaAula = marcado(fd, "horaAula");
  const r = await getPrisma().dp2NivelSalarial.create({ data: { tenantId: a.tenantId, companyId, nome: lido.nivel.nome, faixas: lido.nivel.faixas, horaAula, criadoPorId: a.userId }, select: { id: true } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.nivel_criado", entityType: "Company", entityId: companyId, metadata: { nivel: r.id, ...lido.nivel, horaAula } });
  revalidatePath("/dp/configuracao");
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Nível "${lido.nivel.nome}" cadastrado com ${lido.nivel.faixas.length} faixa(s). Escolha o nível no contrato e aplique em DP › Colaboradores.` };
}

export async function excluirNivelAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const prisma = getPrisma();
  const nivel = await prisma.dp2NivelSalarial.findFirst({ where: { id: texto(fd, "nivelId"), tenantId: a.tenantId }, select: { id: true, companyId: true, nome: true } });
  if (!nivel) return erro("Nível não encontrado.");
  const recusa = await empresaDoEscritorio(a, nivel.companyId);
  if (recusa) return erro(recusa);
  await prisma.$transaction([
    prisma.dp2Vinculo.updateMany({ where: { tenantId: a.tenantId, nivelId: nivel.id }, data: { nivelId: null } }),
    prisma.dp2NivelSalarial.delete({ where: { id: nivel.id } }),
  ]);
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.nivel_excluido", entityType: "Company", entityId: nivel.companyId, metadata: { nivel: nivel.id, nome: nivel.nome } });
  revalidatePath("/dp/configuracao");
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Nível "${nivel.nome}" excluído; os contratos ligados a ele ficaram sem nível (o salário continua o mesmo).` };
}

/**
 * Leva o salário de cada contrato com nível para a faixa do tempo de casa na
 * data escolhida: grava no histórico salarial e, se pedido, gera o S-2206.
 */
export async function aplicarNiveisAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  // Mexe no salário (ou o mostra): restrito como o contrato — src/lib/dp2/salarioRestrito.ts.
  const restrito = await salarioRestritoNoModulo(a.ctx, "dp2_colaboradores", companyId);
  if (restrito) return erro(TEXTO_DO_SALARIO_RESTRITO[restrito]);
  const data = texto(fd, "data");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return erro("Informe a data em que o novo salário vale.");
  const prisma = getPrisma();
  const [niveis, pessoas] = await Promise.all([
    prisma.dp2NivelSalarial.findMany({ where: { tenantId: a.tenantId, companyId } }),
    colaboradoresDaEmpresa(a.tenantId, companyId),
  ]);
  const nivelDe = new Map(niveis.map((n) => [n.id, n]));
  // Com colaboradores marcados na lista (I2, 09/12/2026), só eles; sem, todos com nível.
  const marcados = new Set(fd.getAll("personId").map(String));
  const mudancas: { personId: string; nome: string; antes: number; depois: number; motivo: string }[] = [];
  for (const p of pessoas) {
    const v = p.dp2Vinculo;
    if (!v?.nivelId || !p.active || p.dismissalDate || !p.admissionDate || (marcados.size > 0 && !marcados.has(p.id))) continue;
    const nivel = nivelDe.get(v.nivelId);
    if (!nivel || !nivelServeAoContrato(nivel, v.tipoSalario)) continue;
    const faixa = faixaDoTempo(lerFaixas(nivel.faixas), mesesDeCasa(p.admissionDate.toISOString().slice(0, 10), data));
    if (!faixa) continue;
    const depois = salarioDaFaixa(faixa, v);
    const antes = Number(v.salarioBase);
    if (depois === antes) continue;
    mudancas.push({ personId: p.id, nome: p.name, antes, depois, motivo: `Nível ${nivel.nome} · ${rotuloDaFaixa(faixa)}${nivel.horaAula ? " (hora-aula)" : ""}` });
  }
  if (mudancas.length === 0) return erro("Ninguém muda de salário: os contratos com nível já estão na faixa do tempo de casa.");
  const depois = await mudancaDepoisDaData(a.tenantId, mudancas, data);
  if (depois) return erro(depois);
  await prisma.$transaction(async (tx) => {
    for (const m of mudancas) {
      await tx.dp2Vinculo.update({ where: { personId: m.personId }, data: { salarioBase: m.depois } });
      await tx.person.update({ where: { id: m.personId }, data: { currentSalary: m.depois } });
      await tx.dp2HistoricoSalarial.create({ data: { tenantId: a.tenantId, companyId, personId: m.personId, data: new Date(`${data}T00:00:00Z`), salarioAnterior: m.antes, salario: m.depois, motivo: m.motivo, criadoPorId: a.userId } });
    }
  });
  let s2206 = 0;
  if (marcado(fd, "gerarS2206")) {
    for (const m of mudancas) if ((await gerarAlteracao(a.tenantId, m.personId, data, `Alteração salarial: ${m.motivo}`, a.userId)).ok) s2206++;
    revalidatePath("/dp/esocial");
  }
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.niveis_aplicados", entityType: "Company", entityId: companyId, metadata: { data, mudancas: mudancas.map((m) => ({ nome: m.nome, antes: m.antes, depois: m.depois, motivo: m.motivo })), s2206 } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Níveis aplicados: ${mudancas.map((m) => `${m.nome} (${m.motivo})`).join(", ")}.${s2206 ? ` ${s2206} S-2206 gerado(s).` : ""}` };
}

// ─── Professores (30/11/2026, funcionalidade-773) ───────────────────────────

/** Os professores ativos da empresa (contrato por hora-aula). */
async function professoresDaEmpresa(tenantId: string, companyId: string) {
  return (await colaboradoresDaEmpresa(tenantId, companyId)).filter((p) => p.active && !p.dismissalDate && p.dp2Vinculo?.tipoSalario === "HORA_AULA");
}

const reaisDoTexto = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

/**
 * Altera o valor da hora-aula, individual ou em grupo (os professores
 * marcados): um percentual ou o valor novo, a partir de uma data. Cada mudança
 * entra no histórico salarial e, se pedido, gera o S-2206.
 */
export async function reajusteDaHoraAulaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  // Mexe no salário (ou o mostra): restrito como o contrato — src/lib/dp2/salarioRestrito.ts.
  const restrito = await salarioRestritoNoModulo(a.ctx, "dp2_colaboradores", companyId);
  if (restrito) return erro(TEXTO_DO_SALARIO_RESTRITO[restrito]);
  const lido = lerReajusteDaHoraAula({ percentual: texto(fd, "percentual"), novoValor: texto(fd, "novoValor"), data: texto(fd, "data"), motivo: texto(fd, "motivo") });
  if (!lido.ok) return erro(lido.erro);
  const r = lido.reajuste;
  const marcados = new Set(fd.getAll("personId").map(String));
  if (marcados.size === 0) return erro("Marque os professores que mudam de valor.");
  const professores = (await professoresDaEmpresa(a.tenantId, companyId)).filter((p) => marcados.has(p.id));
  if (professores.length === 0) return erro("Nenhum dos marcados é professor ativo desta empresa.");
  const previsao = preverReajusteDaHoraAula(
    professores.map((p) => ({
      personId: p.id,
      nome: p.name,
      valor: Number(p.dp2Vinculo!.salarioBase),
      aulas: p.dp2Vinculo!.aulasSemanais ?? 0,
      horaAtividade: Number(p.dp2Vinculo!.horaAtividade ?? 0),
    })),
    r
  );
  if (previsao.length === 0) return erro("Ninguém muda: os marcados já têm esse valor de hora-aula.");
  const depois = await mudancaDepoisDaData(a.tenantId, previsao, r.data);
  if (depois) return erro(depois);
  const prisma = getPrisma();
  const data = new Date(`${r.data}T00:00:00Z`);
  await prisma.$transaction(async (tx) => {
    for (const x of previsao) {
      await tx.dp2Vinculo.update({ where: { personId: x.personId }, data: { salarioBase: x.depois } });
      await tx.person.update({ where: { id: x.personId }, data: { currentSalary: x.depois } });
      await tx.dp2HistoricoSalarial.create({
        data: { tenantId: a.tenantId, companyId, personId: x.personId, data, salarioAnterior: x.antes, salario: x.depois, motivo: `${r.motivo} (hora-aula)`.slice(0, 120), criadoPorId: a.userId },
      });
    }
  });
  let s2206 = 0;
  if (marcado(fd, "gerarS2206")) {
    for (const x of previsao) if ((await gerarAlteracao(a.tenantId, x.personId, r.data, `Alteração do valor da hora-aula: ${r.motivo}`, a.userId)).ok) s2206++;
    revalidatePath("/dp/esocial");
  }
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.reajuste_hora_aula",
    entityType: "Company",
    entityId: companyId,
    metadata: { ...r, mudancas: previsao.map((x) => ({ nome: x.nome, antes: x.antes, depois: x.depois })), s2206 },
  });
  revalidatePath("/dp/colaboradores");
  return {
    ok: true,
    texto: `Hora-aula alterada a partir de ${r.data.split("-").reverse().join("/")}: ${previsao.map((x) => `${x.nome} ${reaisDoTexto(x.antes)} → ${reaisDoTexto(x.depois)}`).join("; ")}. ${
      s2206 ? `${s2206} S-2206 gerado(s) em DP › eSocial.` : "Gere o S-2206 de cada um em DP › eSocial."
    }`,
  };
}

/**
 * Resilição do professor: reduz as aulas por semana a partir do 1º dia de um
 * mês e grava as verbas da parte reduzida (férias e, se a convenção manda, o
 * aviso prévio na folha do mês; o 13º no 13º do ano).
 */
export async function registrarResilicaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const pessoa = (await professoresDaEmpresa(a.tenantId, companyId)).find((p) => p.id === texto(fd, "personId"));
  if (!pessoa?.dp2Vinculo || !pessoa.admissionDate) return erro("Escolha um professor ativo (contrato por hora-aula) com a data de admissão.");
  const v = pessoa.dp2Vinculo;
  const aulasAntes = v.aulasSemanais ?? 0;
  const lido = lerResilicao({ data: texto(fd, "data"), aulasDepois: texto(fd, "aulasDepois"), motivo: texto(fd, "motivo"), avisoPrevio: marcado(fd, "avisoPrevio") }, aulasAntes);
  if (!lido.ok) return erro(lido.erro);
  const r = lido.resilicao;
  if (r.data <= pessoa.admissionDate.toISOString().slice(0, 10)) return erro("A redução tem de ser depois da admissão.");
  const prisma = getPrisma();
  const [ano, mes] = r.data.split("-").map(Number);
  // As verbas entram na folha do mês da redução: ela não pode estar fechada.
  const competencia = await prisma.dp2Competencia.findFirst({ where: { tenantId: a.tenantId, companyId, ano, mes, tipo: "MENSAL" }, select: { situacao: true } });
  if (competencia?.situacao === "FECHADA") return erro(`A folha de ${String(mes).padStart(2, "0")}/${ano} já está fechada: reabra a competência para lançar a resilição.`);
  if (await prisma.dp2ResilicaoProfessor.findFirst({ where: { tenantId: a.tenantId, personId: pessoa.id, data: { gte: new Date(`${r.data}T00:00:00Z`) } }, select: { id: true } })) {
    return erro("Já há resilição deste professor nesta data ou depois: exclua a mais nova antes.");
  }
  const vespera = new Date(new Date(`${r.data}T00:00:00Z`).getTime() - 86_400_000);
  const periodos = await periodosDaPessoa(a.tenantId, pessoa, vespera);
  // A hora-aula que vale no mês da redução, pelo histórico (a mesma regra da folha):
  // um reajuste com data posterior não entra na parte reduzida.
  const historico = await prisma.dp2HistoricoSalarial.findMany({ where: { tenantId: a.tenantId, personId: pessoa.id }, select: { data: true, salario: true, salarioAnterior: true } });
  const fimDoMes = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
  const valorHoraAula = salarioNoMes(
    historico.map((h) => ({ data: h.data.toISOString().slice(0, 10), salario: Number(h.salario), salarioAnterior: h.salarioAnterior === null ? null : Number(h.salarioAnterior) })),
    fimDoMes,
    Number(v.salarioBase)
  );
  const verbas = verbasDaResilicao({
    valorHoraAula,
    horaAtividade: Number(v.horaAtividade ?? 0),
    aulasAntes,
    aulasDepois: r.aulasDepois,
    admissao: pessoa.admissionDate.toISOString().slice(0, 10),
    data: r.data,
    periodos,
    avisoPrevio: r.avisoPrevio,
  });
  const criada = await prisma.$transaction(async (tx) => {
    const c = await tx.dp2ResilicaoProfessor.create({
      data: {
        tenantId: a.tenantId,
        companyId,
        personId: pessoa.id,
        data: new Date(`${r.data}T00:00:00Z`),
        aulasAntes,
        aulasDepois: r.aulasDepois,
        valorHoraAula,
        motivo: r.motivo,
        avisoPrevio: r.avisoPrevio,
        verbas: JSON.parse(JSON.stringify(verbas)),
        decimoValor: verbas.decimo.valor,
        criadoPorId: a.userId,
      },
      select: { id: true },
    });
    await tx.dp2Vinculo.update({ where: { personId: pessoa.id }, data: { aulasSemanais: r.aulasDepois } });
    return c;
  });
  let s2206 = false;
  if (marcado(fd, "gerarS2206")) {
    s2206 = (await gerarAlteracao(a.tenantId, pessoa.id, r.data, `Redução da carga horária: ${aulasAntes} para ${r.aulasDepois} aulas por semana`, a.userId)).ok;
    revalidatePath("/dp/esocial");
  }
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.resilicao_professor",
    entityType: "Person",
    entityId: pessoa.id,
    metadata: { resilicao: criada.id, nome: pessoa.name, data: r.data, aulasAntes, aulasDepois: r.aulasDepois, naFolha: verbas.naFolha, decimo: verbas.decimo.valor, avisoPrevio: r.avisoPrevio, s2206 },
  });
  revalidatePath("/dp/colaboradores");
  return {
    ok: true,
    texto: `Resilição de ${pessoa.name} gravada: ${aulasAntes} → ${r.aulasDepois} aulas por semana a partir de ${r.data.split("-").reverse().join("/")}. ${reaisDoTexto(verbas.naFolha)} entram na folha de ${String(mes).padStart(2, "0")}/${ano}${
      verbas.decimo.valor > 0 ? ` e ${reaisDoTexto(verbas.decimo.valor)} no 13º de ${ano}` : ""
    }: recalcule a competência.${s2206 ? " S-2206 gerado em DP › eSocial." : " Gere o S-2206 em DP › eSocial."}`,
  };
}

/** Exclui a resilição mais nova do professor e devolve as aulas de antes, se a folha do mês não fechou. */
export async function excluirResilicaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const prisma = getPrisma();
  const r = await prisma.dp2ResilicaoProfessor.findFirst({ where: { id: texto(fd, "resilicaoId"), tenantId: a.tenantId }, include: { person: { select: { name: true } } } });
  if (!r) return erro("Resilição não encontrada.");
  const recusa = await empresaDoEscritorio(a, r.companyId);
  if (recusa) return erro(recusa);
  if (await prisma.dp2ResilicaoProfessor.findFirst({ where: { tenantId: a.tenantId, personId: r.personId, data: { gt: r.data } }, select: { id: true } })) {
    return erro("Há uma resilição mais nova deste professor: exclua a mais nova antes.");
  }
  const competencia = await prisma.dp2Competencia.findFirst({
    where: { tenantId: a.tenantId, companyId: r.companyId, ano: r.data.getUTCFullYear(), mes: r.data.getUTCMonth() + 1, tipo: "MENSAL" },
    select: { situacao: true },
  });
  if (competencia?.situacao === "FECHADA") return erro("A folha do mês da resilição já está fechada: reabra a competência antes de excluir.");
  await prisma.$transaction(async (tx) => {
    await tx.dp2ResilicaoProfessor.delete({ where: { id: r.id } });
    await tx.dp2Vinculo.updateMany({ where: { personId: r.personId, aulasSemanais: r.aulasDepois }, data: { aulasSemanais: r.aulasAntes } });
  });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.resilicao_professor_excluida",
    entityType: "Person",
    entityId: r.personId,
    metadata: { resilicao: r.id, nome: r.person.name, data: r.data.toISOString().slice(0, 10), aulasAntes: r.aulasAntes, aulasDepois: r.aulasDepois },
  });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Resilição de ${r.person.name} excluída: o contrato volta a ${r.aulasAntes} aulas por semana. Recalcule a competência do mês.` };
}

// ─── Feriados estaduais e municipais (30/11/2026, funcionalidade-863) ───────

/** Cadastra um feriado estadual ou municipal (fixo, de data única ou móvel pela Páscoa). */
export async function cadastrarFeriadoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const lido = lerFeriado({
    nome: texto(fd, "nome"),
    tipo: texto(fd, "tipo"),
    data: texto(fd, "data"),
    regra: texto(fd, "regra"),
    abrangencia: texto(fd, "abrangencia"),
    uf: texto(fd, "uf"),
    codMunicipioIbge: texto(fd, "codMunicipioIbge"),
    municipio: texto(fd, "municipio"),
  });
  if (!lido.ok) return erro(lido.erro);
  const f = lido.feriado;
  const criado = await getPrisma().dp2Feriado.create({
    data: { tenantId: a.tenantId, nome: f.nome, uf: f.uf, codMunicipioIbge: f.codMunicipioIbge, municipio: f.municipio, data: f.data ? new Date(`${f.data}T00:00:00Z`) : null, fixo: f.fixo, regra: f.regra, criadoPorId: a.userId },
    select: { id: true },
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.feriado_cadastrado", entityType: "Dp2Feriado", entityId: criado.id, metadata: { ...f } });
  revalidatePath("/dp/configuracao");
  revalidatePath("/admin/feriados");
  return { ok: true, texto: `Feriado "${f.nome}" cadastrado${f.codMunicipioIbge ? ` para ${f.municipio ?? `o município ${f.codMunicipioIbge}`}` : ` para ${f.uf}`}. Recalcule as competências abertas do mês dele.` };
}

/** Importa os feriados colados de uma planilha (UF; IBGE; município; data ou regra; nome). */
export async function importarFeriadosAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const linhas = lerPlanilhaDeFeriados(texto(fd, "planilha"));
  if (linhas.length === 0) return erro("Cole as linhas da planilha: UF; código IBGE; município; data ou regra; nome.");
  // As válidas entram e as recusadas voltam com o motivo (08/12/2026, funcionalidade-863):
  // era tudo ou nada, e o critério pede importar as válidas.
  const erros = linhas.filter((l) => l.erro);
  const validas = linhas.filter((l) => !l.erro);
  const recusadas = erros.length ? ` ${erros.length} linha(s) recusada(s): ${erros.slice(0, 5).map((l) => `Linha ${l.linha}: ${l.erro}`).join(" ")}${erros.length > 5 ? ` E mais ${erros.length - 5}.` : ""}` : "";
  if (validas.length === 0) return erro(`Nada foi importado.${recusadas}`);
  const prisma = getPrisma();
  const existentes = await prisma.dp2Feriado.findMany({ where: { tenantId: a.tenantId }, select: { uf: true, codMunicipioIbge: true, data: true, regra: true } });
  const chave = (uf: string, ibge: string | null, data: string | null, regra: string | null) => `${uf}|${ibge ?? ""}|${data ? data.slice(5) : ""}|${regra ?? ""}`;
  const ja = new Set(existentes.map((e) => chave(e.uf, e.codMunicipioIbge, e.data ? e.data.toISOString().slice(0, 10) : null, e.regra)));
  const novos = validas.map((l) => l.feriado!).filter((f) => {
    const k = chave(f.uf, f.codMunicipioIbge, f.data, f.regra);
    if (ja.has(k)) return false;
    ja.add(k);
    return true;
  });
  if (novos.length) {
    await prisma.dp2Feriado.createMany({
      data: novos.map((f) => ({ tenantId: a.tenantId, nome: f.nome, uf: f.uf, codMunicipioIbge: f.codMunicipioIbge, municipio: f.municipio, data: f.data ? new Date(`${f.data}T00:00:00Z`) : null, fixo: f.fixo, regra: f.regra, criadoPorId: a.userId })),
    });
  }
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.feriados_importados", entityType: "Company", entityId: texto(fd, "companyId") || undefined, metadata: { linhas: linhas.length, importados: novos.length, recusadas: erros.length } });
  revalidatePath("/dp/configuracao");
  revalidatePath("/admin/feriados");
  return { ok: true, texto: `${novos.length} feriado(s) importado(s)${validas.length > novos.length ? `; ${validas.length - novos.length} já estavam cadastrados` : ""}.${recusadas}` };
}

export async function excluirFeriadoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const prisma = getPrisma();
  const f = await prisma.dp2Feriado.findFirst({ where: { id: texto(fd, "id"), tenantId: a.tenantId }, select: { id: true, nome: true, uf: true } });
  if (!f) return erro("Feriado não encontrado.");
  await prisma.dp2Feriado.delete({ where: { id: f.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.feriado_excluido", entityType: "Dp2Feriado", entityId: f.id, metadata: { nome: f.nome, uf: f.uf } });
  revalidatePath("/dp/configuracao");
  revalidatePath("/admin/feriados");
  return { ok: true, texto: `Feriado "${f.nome}" excluído. Recalcule as competências abertas do mês dele.` };
}

// ─── Intermitente e estagiário (30/11/2026, funcionalidade-759) ─────────────

/** Registra a convocação do intermitente (CLT art. 452-A): aguarda a resposta. */
export async function registrarConvocacaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const pessoa = (await colaboradoresDaEmpresa(a.tenantId, companyId)).find((p) => p.id === texto(fd, "personId") && p.dp2Vinculo?.categoria === "111" && p.active && !p.dismissalDate);
  if (!pessoa) return erro("Escolha um empregado intermitente (categoria 111) ativo.");
  const lido = lerConvocacao({ convocadaEm: texto(fd, "convocadaEm"), inicio: texto(fd, "inicio"), fim: texto(fd, "fim"), horas: texto(fd, "horas"), descricao: texto(fd, "descricao") });
  if (!lido.ok) return erro(lido.erro);
  const c = lido.convocacao;
  if (pessoa.admissionDate && c.inicio < pessoa.admissionDate.toISOString().slice(0, 10)) return erro("O período começa antes da admissão.");
  const prisma = getPrisma();
  const sobrepoe = await prisma.dp2Convocacao.findFirst({
    where: { tenantId: a.tenantId, personId: pessoa.id, situacao: { not: "RECUSADA" }, inicio: { lte: new Date(`${c.fim}T00:00:00Z`) }, fim: { gte: new Date(`${c.inicio}T00:00:00Z`) } },
    select: { id: true },
  });
  if (sobrepoe) return erro("Já há convocação deste empregado nesse período.");
  const criada = await prisma.dp2Convocacao.create({
    data: {
      tenantId: a.tenantId,
      companyId,
      personId: pessoa.id,
      convocadaEm: new Date(`${c.convocadaEm}T00:00:00Z`),
      inicio: new Date(`${c.inicio}T00:00:00Z`),
      fim: new Date(`${c.fim}T00:00:00Z`),
      horas: c.horas,
      descricao: c.descricao || null,
      criadoPorId: a.userId,
    },
    select: { id: true },
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.convocacao_registrada", entityType: "Person", entityId: pessoa.id, metadata: { convocacao: criada.id, nome: pessoa.name, ...c } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Convocação de ${pessoa.name} registrada. A resposta vence em ${prazoDaResposta(c.convocadaEm).split("-").reverse().join("/")}; sem resposta, é recusa.` };
}

/** Registra a resposta do empregado: aceita (entra na folha do mês em que termina) ou recusada. */
export async function responderConvocacaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const prisma = getPrisma();
  const c = await prisma.dp2Convocacao.findFirst({ where: { id: texto(fd, "convocacaoId"), tenantId: a.tenantId }, include: { person: { select: { name: true } } } });
  if (!c) return erro("Convocação não encontrada.");
  const recusa = await empresaDoEscritorio(a, c.companyId);
  if (recusa) return erro(recusa);
  const resposta = texto(fd, "resposta") === "ACEITA" ? "ACEITA" : texto(fd, "resposta") === "RECUSADA" ? "RECUSADA" : null;
  if (!resposta) return erro("Escolha aceita ou recusada.");
  const hoje = new Date().toISOString().slice(0, 10);
  const convocadaEm = c.convocadaEm.toISOString().slice(0, 10);
  if (resposta === "ACEITA" && hoje > prazoDaResposta(convocadaEm) && !marcado(fd, "foraDoPrazo")) {
    return erro(`O prazo da resposta venceu em ${prazoDaResposta(convocadaEm).split("-").reverse().join("/")}: sem resposta, a convocação é recusa (CLT art. 452-A, § 2º).`);
  }
  if (await competenciaFechadaDoMes(a.tenantId, c.companyId, c.fim)) return erro("A folha do mês em que a convocação termina já está fechada: reabra para mudar a resposta.");
  await prisma.dp2Convocacao.update({ where: { id: c.id }, data: { situacao: resposta, respondidaEm: new Date(`${hoje}T00:00:00Z`) } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.convocacao_respondida", entityType: "Person", entityId: c.personId, metadata: { convocacao: c.id, nome: c.person.name, resposta } });
  revalidatePath("/dp/colaboradores");
  return {
    ok: true,
    texto:
      resposta === "ACEITA"
        ? `${c.person.name} aceitou: a convocação entra na folha de ${String(c.fim.getUTCMonth() + 1).padStart(2, "0")}/${c.fim.getUTCFullYear()} (recalcule se já estiver calculada).`
        : `${c.person.name} recusou a convocação. A recusa não descaracteriza a subordinação (CLT art. 452-A, § 3º).`,
  };
}

export async function excluirConvocacaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const prisma = getPrisma();
  const c = await prisma.dp2Convocacao.findFirst({ where: { id: texto(fd, "convocacaoId"), tenantId: a.tenantId }, include: { person: { select: { name: true } } } });
  if (!c) return erro("Convocação não encontrada.");
  const recusa = await empresaDoEscritorio(a, c.companyId);
  if (recusa) return erro(recusa);
  if (c.situacao === "ACEITA" && (await competenciaFechadaDoMes(a.tenantId, c.companyId, c.fim))) return erro("A folha do mês em que a convocação termina já está fechada: reabra para excluir.");
  await prisma.dp2Convocacao.delete({ where: { id: c.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.convocacao_excluida", entityType: "Person", entityId: c.personId, metadata: { convocacao: c.id, nome: c.person.name, situacao: c.situacao } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Convocação de ${c.person.name} excluída.` };
}

async function competenciaFechadaDoMes(tenantId: string, companyId: string, data: Date): Promise<boolean> {
  const comp = await getPrisma().dp2Competencia.findFirst({ where: { tenantId, companyId, ano: data.getUTCFullYear(), mes: data.getUTCMonth() + 1, tipo: "MENSAL" }, select: { situacao: true } });
  return comp?.situacao === "FECHADA";
}

/** Registra o gozo do recesso do estagiário (Lei 11.788/2008, art. 13), até o saldo adquirido. */
export async function registrarRecessoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const pessoa = (await colaboradoresDaEmpresa(a.tenantId, companyId)).find((p) => p.id === texto(fd, "personId") && p.dp2Vinculo?.categoria === "901");
  if (!pessoa?.admissionDate) return erro("Escolha um estagiário (categoria 901) com a data de início.");
  const prisma = getPrisma();
  const gozos = await prisma.dp2Ocorrencia.findMany({ where: { tenantId: a.tenantId, personId: pessoa.id, tipo: "RECESSO_ESTAGIO" }, select: { dias: true } });
  const data = texto(fd, "data");
  const saldo = /^\d{4}-\d{2}-\d{2}$/.test(data) ? recessoDoEstagio(pessoa.admissionDate.toISOString().slice(0, 10), data, gozos).saldo : 0;
  const lido = lerRecesso({ data, dias: texto(fd, "dias") }, saldo);
  if (!lido.ok) return erro(lido.erro);
  const r = lido.recesso;
  const criada = await prisma.dp2Ocorrencia.create({
    data: { tenantId: a.tenantId, companyId, personId: pessoa.id, tipo: "RECESSO_ESTAGIO", data: new Date(`${r.data}T00:00:00Z`), dias: r.dias, motivo: texto(fd, "motivo").slice(0, 300) || "Recesso remunerado do estágio", criadoPorId: a.userId },
    select: { id: true },
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.recesso_estagio", entityType: "Person", entityId: pessoa.id, metadata: { ocorrencia: criada.id, nome: pessoa.name, ...r } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Recesso de ${r.dias} dia(s) de ${pessoa.name} a partir de ${r.data.split("-").reverse().join("/")} registrado. A bolsa do mês continua a mesma (recesso remunerado).` };
}

// ─── Utilitários (30/11/2026, funcionalidade-765) ───────────────────────────

/** Junta dois cadastros da mesma pessoa: o histórico do que sai passa para o que fica. */
export async function unificarPessoasAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "gerir");
  if (!a) return erro("Só quem gere o DP unifica cadastros.");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const prisma = getPrisma();
  const [fica, sai] = await Promise.all(
    [texto(fd, "ficaId"), texto(fd, "saiId")].map((id) =>
      prisma.person.findFirst({ where: { id, tenantId: a.tenantId }, select: { id: true, name: true, cpf: true, currentCompanyId: true, dp2Vinculo: { select: { id: true } } } })
    )
  );
  if (!fica || !sai) return erro("Escolha os dois cadastros.");
  if (fica.currentCompanyId !== companyId && sai.currentCompanyId !== companyId) return erro("Ao menos um dos cadastros tem de ser desta empresa.");
  const motivo = recusaDaUnificacaoDePessoas({ id: fica.id, cpf: fica.cpf, temContrato: !!fica.dp2Vinculo }, { id: sai.id, cpf: sai.cpf, temContrato: !!sai.dp2Vinculo });
  if (motivo) return erro(motivo);
  const r = await unificarPessoas(a.tenantId, fica.id, sai.id);
  if (!r.ok) return erro(r.erro);
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.pessoas_unificadas", entityType: "Person", entityId: fica.id, metadata: { fica: fica.name, sai: sai.name, saiId: sai.id, movidos: r.movidos } });
  revalidatePath("/dp/colaboradores");
  const total = r.movidos.reduce((s, m) => s + m.quantos, 0);
  return { ok: true, texto: `${sai.name} foi unificado(a) em ${fica.name}: ${total} registro(s) mudaram de cadastro, e o duplicado saiu.` };
}

/** Junta duas rubricas do escritório: lançamentos, fixas e saldo das médias passam para a que fica. */
export async function unificarRubricasAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_rubricas", "gerir");
  if (!a) return erro("Só quem gere o DP unifica rubricas.");
  const prisma = getPrisma();
  const [fica, sai] = await Promise.all(
    [texto(fd, "ficaId"), texto(fd, "saiId")].map((id) => prisma.dp2Rubrica.findFirst({ where: { id, tenantId: a.tenantId }, select: { id: true, codigo: true, nome: true, tipo: true, papel: true } }))
  );
  if (!fica || !sai) return erro("Escolha as duas rubricas.");
  const motivo = recusaDaUnificacaoDeRubricas(fica, sai);
  if (motivo) return erro(motivo);
  const r = await unificarRubricas(a.tenantId, fica.id, sai.id);
  if (!r.ok) return erro(r.erro);
  const rotuloDaQueFica = fica.codigo + " " + fica.nome;
  const rotuloDaQueSai = sai.codigo + " " + sai.nome;
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.rubricas_unificadas", entityType: "Dp2Rubrica", entityId: fica.id, metadata: { fica: rotuloDaQueFica, sai: rotuloDaQueSai, movidos: r.movidos } });
  revalidatePath("/dp/rubricas");
  const total = r.movidos.reduce((s, m) => s + m.quantos, 0);
  return {
    ok: true,
    texto: `Rubrica ${sai.codigo} unificada na ${fica.codigo}: ${total} lançamento(s) passaram para ela. Os cálculos já gravados guardam o código antigo; se a ${sai.codigo} já foi ao eSocial (S-1010), exclua-a lá.`,
  };
}

/** Renova em lote o vencimento do salário-família ou do IRRF dos dependentes marcados. */
export async function renovarDependentesAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const campo = texto(fd, "campo") === "IRRF" ? "IRRF" : texto(fd, "campo") === "SALARIO_FAMILIA" ? "SALARIO_FAMILIA" : null;
  if (!campo) return erro("Escolha o que renovar: salário-família ou IRRF.");
  const lido = lerRenovacao({ vence: texto(fd, "vence") }, hojeIso());
  if (!lido.ok) return erro(lido.erro);
  const ids = fd.getAll("dependenteId").map(String);
  if (ids.length === 0) return erro("Marque os dependentes que renovam.");
  const prisma = getPrisma();
  const r = await prisma.dependente.updateMany({
    where: { tenantId: a.tenantId, id: { in: ids }, person: { currentCompanyId: companyId }, ...(campo === "IRRF" ? { isIRDependent: true } : { isSalarioFamilia: true }) },
    data: campo === "IRRF" ? { vencimentoIrrf: new Date(`${lido.vence}T00:00:00Z`) } : { vencimentoSalarioFamilia: new Date(`${lido.vence}T00:00:00Z`) },
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.dependentes_renovados", entityType: "Company", entityId: companyId, metadata: { campo, vence: lido.vence, dependentes: r.count } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `${r.count} dependente(s) com ${campo === "IRRF" ? "a dependência no IRRF" : "o salário-família"} renovado(s) até ${lido.vence.split("-").reverse().join("/")}. Atualize os contratos para o cálculo contar.` };
}

/** Atualiza, em cada contrato da empresa, os filhos do salário-família e os dependentes do IRRF pelos dependentes em dia. */
export async function contarDependentesEmDiaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const prisma = getPrisma();
  const hoje = hojeIso();
  const pessoas = await prisma.person.findMany({
    where: { tenantId: a.tenantId, currentCompanyId: companyId, dp2Vinculo: { isNot: null } },
    select: { id: true, name: true, dp2Vinculo: { select: { filhosSalarioFamilia: true, dependentesIrrf: true } }, dependentes: true },
  });
  const mudancas: { nome: string; antes: string; depois: string }[] = [];
  await prisma.$transaction(async (tx) => {
    for (const p of pessoas) {
      if (p.dependentes.length === 0) continue;
      const lista = p.dependentes.map((d) =>
        vencimentoDoDependente(
          {
            id: d.id,
            nome: d.name,
            nascimento: d.birthDate ? d.birthDate.toISOString().slice(0, 10) : null,
            filho: d.relationship === "FILHO" || d.relationship === "ENTEADO",
            salarioFamilia: d.isSalarioFamilia,
            irrf: d.isIRDependent,
            vencimentoSalarioFamilia: d.vencimentoSalarioFamilia ? d.vencimentoSalarioFamilia.toISOString().slice(0, 10) : null,
            vencimentoIrrf: d.vencimentoIrrf ? d.vencimentoIrrf.toISOString().slice(0, 10) : null,
          },
          hoje
        )
      );
      const c = contagensEmDia(lista);
      const v = p.dp2Vinculo!;
      if (c.filhosSalarioFamilia === v.filhosSalarioFamilia && c.dependentesIrrf === v.dependentesIrrf) continue;
      await tx.dp2Vinculo.update({ where: { personId: p.id }, data: c });
      mudancas.push({ nome: p.name, antes: `${v.filhosSalarioFamilia} SF / ${v.dependentesIrrf} IR`, depois: `${c.filhosSalarioFamilia} SF / ${c.dependentesIrrf} IR` });
    }
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.dependentes_contados", entityType: "Company", entityId: companyId, metadata: { mudancas } });
  revalidatePath("/dp/colaboradores");
  if (mudancas.length === 0) return { ok: true, texto: "Os contratos já contam os dependentes em dia." };
  return { ok: true, texto: `Contratos atualizados: ${mudancas.map((m) => `${m.nome} (${m.antes} → ${m.depois})`).join("; ")}. Recalcule as competências abertas.` };
}

// ─── Diferenças retroativas (26/11/2026, funcionalidade-760) ────────────────

/**
 * Calcula as diferenças dos meses fechados do período (convenção, acordo ou
 * dissídio retroativo, rubrica paga a menor ou salário-família) e lança na
 * competência aberta. O INSS sai mês a mês; o S-1200 leva no infoPerAnt.
 */
export async function lancarDiferencasAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  const lido = lerPedidoDeDiferencas({
    tipo: texto(fd, "tipo"),
    instrumento: texto(fd, "instrumento"),
    dataInstrumento: texto(fd, "dataInstrumento"),
    descricao: texto(fd, "descricao"),
    de: texto(fd, "de"),
    ate: texto(fd, "ate"),
    percentual: texto(fd, "percentual"),
    piso: texto(fd, "piso"),
    rubrica: texto(fd, "rubrica"),
    filhos: texto(fd, "filhos"),
  });
  if (!lido.ok) return erro(lido.erro);
  const personId = texto(fd, "personId");
  const r = await lancarDiferencas(a.tenantId, competenciaId, lido.pedido, personId ? [personId] : null, a.userId);
  if (!r.ok) return erro(r.erro);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.diferencas_lancadas",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { tipo: lido.pedido.tipo, de: lido.pedido.de, ate: lido.pedido.ate, pessoas: r.pessoas, meses: r.linhas, total: r.total, inss: r.inss },
  });
  revalidarCompetencia(competenciaId);
  const br = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
  return {
    ok: true,
    texto: `Diferenças lançadas: ${r.pessoas} pessoa(s), ${r.linhas} mês(es), ${br(r.total)}${r.inss ? ` (INSS ${br(r.inss)})` : ""}.${r.jaLancadas ? ` ${r.jaLancadas} mês(es) já estavam lançados e ficaram como estavam.` : ""} Calcule a folha de novo.`,
  };
}

export async function excluirDiferencasAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const prisma = getPrisma();
  const loteId = texto(fd, "loteId");
  const linha = await prisma.dp2DiferencaRetroativa.findFirst({ where: { tenantId: a.tenantId, loteId }, select: { competenciaId: true } });
  if (!linha) return erro("Lançamento não encontrado.");
  const r0 = await competenciaEditavel(a, linha.competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  if (r0.comp.situacao === "FECHADA") return erro("Competência fechada: reabra para excluir.");
  const { count } = await prisma.dp2DiferencaRetroativa.deleteMany({ where: { tenantId: a.tenantId, loteId } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.diferencas_excluidas", entityType: "Dp2Competencia", entityId: linha.competenciaId, metadata: { loteId, linhas: count } });
  revalidarCompetencia(linha.competenciaId);
  return { ok: true, texto: `Diferenças excluídas (${count} linha(s)). Calcule a folha de novo.` };
}

// ─── Alteração de contratos em lote (26/11/2026, funcionalidade-765) ───────

/**
 * Muda o mesmo campo do contrato de vários colaboradores de uma vez: horário
 * (com as horas e a jornada do eSocial que vêm dele), centro de custo,
 * vale-transporte ou contribuição sindical autorizada.
 */
export async function alterarEmLoteAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const lido = lerAlteracao(texto(fd, "alteracao"));
  if (!lido.ok) return erro(lido.erro);
  const alt = lido.alteracao;
  const escolhidos = new Set(fd.getAll("personId").map(String));
  if (escolhidos.size === 0) return erro("Marque os colaboradores.");
  const pessoas = (await colaboradoresDaEmpresa(a.tenantId, companyId)).filter((p) => p.dp2Vinculo && escolhidos.has(p.id));
  if (pessoas.length !== escolhidos.size) return erro("Há colaborador marcado que não tem contrato nesta empresa. Recarregue a tela.");
  const prisma = getPrisma();
  let nomeDoValor: string | null = null;
  let horario: Awaited<ReturnType<typeof prisma.dp2Horario.findFirst>> = null;
  if (alt.campo === "HORARIO") {
    horario = await prisma.dp2Horario.findFirst({ where: { id: alt.horarioId, tenantId: a.tenantId, companyId } });
    if (!horario) return erro("Horário não encontrado nesta empresa.");
    nomeDoValor = horario.nome;
  }
  if (alt.campo === "CENTRO" && alt.costCenterId) {
    const centro = await prisma.costCenter.findFirst({ where: { id: alt.costCenterId, tenantId: a.tenantId, companyId }, select: { name: true } });
    if (!centro) return erro("Centro de custo não encontrado nesta empresa.");
    nomeDoValor = centro.name;
  }
  await prisma.$transaction(async (tx) => {
    for (const p of pessoas) {
      const v = p.dp2Vinculo!;
      if (alt.campo === "HORARIO" && horario) {
        const horas = horasDoHorario(horario);
        const dados = lerDadosEsocial(v.dadosEsocial);
        await tx.dp2Vinculo.update({
          where: { personId: p.id },
          data: { horarioId: horario.id, horasMensais: horas.mensais, dadosEsocial: { ...dados, tipoJornada: horario.tipoJornada, descricaoJornada: horas.descricao } },
        });
      } else if (alt.campo === "CENTRO") {
        await tx.dp2Vinculo.update({ where: { personId: p.id }, data: { costCenterId: alt.costCenterId } });
      } else if (alt.campo === "VALE_TRANSPORTE") {
        await tx.dp2Vinculo.update({ where: { personId: p.id }, data: { valeTransporte: alt.ligado } });
      } else if (alt.campo === "CONTRIBUICAO_SINDICAL") {
        await tx.dp2Vinculo.update({ where: { personId: p.id }, data: { contribuicaoSindical: alt.ligado } });
      }
    }
  });
  const descricao = descreverAlteracao(alt, () => nomeDoValor);
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.contratos_alterados_em_lote", entityType: "Company", entityId: companyId, metadata: { alteracao: descricao, pessoas: pessoas.map((p) => p.name) } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `${descricao} em ${pessoas.length} contrato(s). Recalcule as competências abertas; mudanças que vão ao eSocial pedem o S-2206.` };
}

// ─── Comparativo com a Domínio ──────────────────────────────────────────────

export async function importarComparativoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  const lido = lerComparativo(texto(fd, "texto"));
  if (lido.linhas.length === 0) return erro(lido.erros[0] ?? "Cole as linhas da Domínio: CPF; proventos; descontos; líquido; INSS; IRRF; FGTS.");

  const prisma = getPrisma();
  const pessoas = await prisma.person.findMany({ where: { tenantId: a.tenantId, currentCompanyId: r0.comp.companyId }, select: { id: true, cpf: true } });
  const porCpf = new Map(pessoas.filter((p) => p.cpf).map((p) => [p.cpf!.replace(/\D/g, ""), p.id]));
  let gravadas = 0;
  const naoAchados: string[] = [];
  for (const l of lido.linhas) {
    const personId = porCpf.get(l.cpf);
    if (!personId) {
      naoAchados.push(l.cpf);
      continue;
    }
    const dados = { proventos: l.proventos, descontos: l.descontos, liquido: l.liquido, inss: l.inss, irrf: l.irrf, fgts: l.fgts, importadoPorId: a.userId, importadoEm: new Date() };
    await prisma.dp2Comparativo.upsert({
      where: { competenciaId_personId: { competenciaId, personId } },
      create: { tenantId: a.tenantId, competenciaId, personId, ...dados },
      update: dados,
    });
    gravadas++;
  }
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.comparativo_importado",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { gravadas, naoAchados: naoAchados.length },
  });
  revalidarCompetencia(competenciaId);
  const partes = [`${gravadas} pessoa(s) com os valores da Domínio.`];
  if (naoAchados.length) partes.push(`CPF não encontrado na empresa: ${naoAchados.slice(0, 5).join(", ")}${naoAchados.length > 5 ? "…" : ""}.`);
  if (lido.erros.length) partes.push(`${lido.erros.length} linha(s) ignorada(s).`);
  return { ok: gravadas > 0, texto: partes.join(" ") };
}

// ─── Contrato do colaborador ────────────────────────────────────────────────

/** Banco, agência e conta digitados (só dígitos; o dígito verificador à parte). */
function contaBancaria(fd: FormData) {
  const banco = texto(fd, "bancoCodigo").replace(/\D/g, "");
  return {
    bancoCodigo: banco ? banco.padStart(3, "0").slice(-3) : null,
    agencia: texto(fd, "agencia").replace(/\D/g, "").slice(0, 10) || null,
    agenciaDigito: texto(fd, "agenciaDigito").toUpperCase().slice(0, 2) || null,
    conta: texto(fd, "conta").replace(/\D/g, "").slice(0, 20) || null,
    contaDigito: texto(fd, "contaDigito").toUpperCase().slice(0, 2) || null,
  };
}

const INSALUBRIDADES = ["NENHUM", "MINIMO", "MEDIO", "MAXIMO"];

export async function salvarVinculoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const prisma = getPrisma();
  const pessoa = await prisma.person.findFirst({
    where: { id: texto(fd, "personId"), tenantId: a.tenantId },
    select: { id: true, name: true, currentCompanyId: true, bankName: true, bankAgency: true, bankAccount: true, bankAccountType: true },
  });
  if (!pessoa?.currentCompanyId) return erro("Colaborador não encontrado em uma empresa.");
  const recusa = await recusaDoDp2(a.ctx, [pessoa.currentCompanyId]);
  if (recusa) return erro(recusa);
  // O contrato tem o salário, dado sensível: na empresa do escritório (etapa 4
  // do DP único) e para quem entra só pelo "Também em…" (08/12/2026, decisão do
  // Kauan: o "Ver salário" do setor), grava só quem a tela deixa ver. A regra em
  // src/lib/dp2/salarioRestrito.ts.
  const restrito = await salarioRestritoNoModulo(a.ctx, "dp2_colaboradores", pessoa.currentCompanyId);
  if (restrito) return erro(TEXTO_DO_SALARIO_RESTRITO[restrito]);

  const salarioBase = lerNumero(texto(fd, "salarioBase"));
  if (!salarioValido(salarioBase, texto(fd, "categoria"))) return erro(SALARIO_OBRIGATORIO);
  const tipoSalario = texto(fd, "tipoSalario") === "HORISTA" ? "HORISTA" : texto(fd, "tipoSalario") === "HORA_AULA" ? "HORA_AULA" : "MENSAL";
  // Professor (funcionalidade-773): as aulas por semana; o salário do contrato é o valor da hora-aula.
  const aulasSemanais = tipoSalario === "HORA_AULA" ? lerInteiro(texto(fd, "aulasSemanais")) : null;
  if (tipoSalario === "HORA_AULA" && (!aulasSemanais || aulasSemanais < 1 || aulasSemanais > 60)) return erro("Informe as aulas por semana do professor (1 a 60).");
  const horaAtividadeLida = tipoSalario === "HORA_AULA" ? lerHoraAtividade(texto(fd, "horaAtividade")) : { ok: true as const, valor: null };
  if (!horaAtividadeLida.ok) return erro(horaAtividadeLida.erro);
  const horaAtividade = horaAtividadeLida.valor;
  // Horário de trabalho (funcionalidade-752): com ele, as horas por mês e a jornada do eSocial saem do horário.
  const horarioId = texto(fd, "horarioId") || null;
  const horario = horarioId
    ? await prisma.dp2Horario.findFirst({ where: { id: horarioId, tenantId: a.tenantId, companyId: pessoa.currentCompanyId } })
    : null;
  if (horarioId && !horario) return erro("Horário não encontrado nesta empresa.");
  const doHorario = horario ? horasDoHorario(horario) : null;
  const horasMensais = doHorario?.mensais ?? lerInteiro(texto(fd, "horasMensais")) ?? 220;
  if (horasMensais < 1 || horasMensais > 300) return erro("Horas por mês entre 1 e 300.");
  const dependentesIrrf = lerInteiro(texto(fd, "dependentesIrrf")) ?? 0;
  const filhosSalarioFamilia = lerInteiro(texto(fd, "filhosSalarioFamilia")) ?? 0;
  if (dependentesIrrf < 0 || dependentesIrrf > 30 || filhosSalarioFamilia < 0 || filhosSalarioFamilia > 30) return erro("Confira dependentes e filhos.");
  const insalubridade = INSALUBRIDADES.includes(texto(fd, "insalubridade")) ? texto(fd, "insalubridade") : "NENHUM";
  // Centro de custo (funcionalidade-751): um dos centros do BPO da mesma empresa.
  const costCenterId = texto(fd, "costCenterId") || null;
  if (costCenterId && !(await prisma.costCenter.findFirst({ where: { id: costCenterId, tenantId: a.tenantId, companyId: pessoa.currentCompanyId }, select: { id: true } }))) {
    return erro("Centro de custo não encontrado nesta empresa.");
  }
  // Nível salarial (funcionalidade-760): um dos níveis da mesma empresa.
  const nivelId = texto(fd, "nivelId") || null;
  const nivel = nivelId ? await prisma.dp2NivelSalarial.findFirst({ where: { id: nivelId, tenantId: a.tenantId, companyId: pessoa.currentCompanyId }, select: { id: true, horaAula: true } }) : null;
  if (nivelId && !nivel) return erro("Nível salarial não encontrado nesta empresa.");
  // A grade de professor é de hora-aula (funcionalidade-773): só serve ao contrato de professor, e vice-versa.
  if (nivel && !nivelServeAoContrato(nivel, tipoSalario)) {
    return erro(nivel.horaAula ? "Este nível é uma grade de professor (hora-aula): escolha o tipo “Professor (hora-aula)” ou outro nível." : "O professor usa uma grade de hora-aula: escolha um nível marcado como grade de professor.");
  }
  // Ambiente de trabalho (funcionalidade-761): um dos ambientes da mesma empresa.
  const ambienteId = texto(fd, "ambienteId") || null;
  if (ambienteId && !(await prisma.dp2Ambiente.findFirst({ where: { id: ambienteId, tenantId: a.tenantId, companyId: pessoa.currentCompanyId }, select: { id: true } }))) {
    return erro("Ambiente de trabalho não encontrado nesta empresa.");
  }

  // CNPJ da entidade de previdência complementar (funcionalidade-762): vai no S-1210.
  const previdenciaCnpj = texto(fd, "previdenciaCnpj").replace(/\D/g, "") || null;
  if (previdenciaCnpj && !cnpjValido(previdenciaCnpj)) return erro("O CNPJ da entidade de previdência complementar não é válido.");
  // Um dono por dado (09/12/2026, MEL-1280, X1 e K2): sexo, raça/cor, estado
  // civil, grau de instrução e a conta do pagamento são da ficha da pessoa, e o
  // contrato os mostra só em leitura. O campo que o formulário não manda fica
  // como está — ausente não é vazio. Assim também a matrícula, o tipo de
  // contrato e o estágio, que a janela só mostra quando valem.
  const anterior = await prisma.dp2Vinculo.findUnique({ where: { personId: pessoa.id } });
  const esAnterior = lerDadosEsocial(anterior?.dadosEsocial);
  const doEsocial = (k: keyof DadosEsocialDoVinculo) => (fd.has(`esocial_${k}`) ? texto(fd, `esocial_${k}`) : (esAnterior[k] ?? ""));
  const categoria = /^\d{3}$/.test(texto(fd, "categoria")) ? texto(fd, "categoria") : marcado(fd, "aprendiz") ? "103" : "101";
  // A conta: do formulário (o cadastro antigo), a do contrato que já existe, ou
  // — no contrato novo — a da ficha da pessoa.
  // A conta é da ficha (X1): no contrato novo, vem copiada dela; no que já
  // existe, só muda se o formulário trouxer os campos.
  const conta: Partial<ReturnType<typeof contaDaFichaParaOContrato>> = fd.has("bancoCodigo")
    ? { ...contaBancaria(fd), tipoConta: texto(fd, "tipoConta") === "POUPANCA" ? "POUPANCA" : "CORRENTE" }
    : anterior
      ? {}
      : contaDaFichaParaOContrato(pessoa);
  // O departamento é o cadastro de Departamentos da empresa (K2), o mesmo da
  // ficha: escolhido no contrato, vai também para a pessoa. Sem o campo novo, o
  // texto livre de antes.
  let departamento = texto(fd, "departamento").slice(0, 80) || null;
  let departamentoDaPessoa: string | null | undefined;
  if (fd.has("departmentId")) {
    const departmentId = texto(fd, "departmentId");
    if (departmentId === DEPARTAMENTO_MANTIDO) departamento = anterior?.departamento ?? null;
    else if (departmentId) {
      const d = await prisma.department.findFirst({ where: { id: departmentId, tenantId: a.tenantId, companyId: pessoa.currentCompanyId }, select: { id: true, name: true } });
      if (!d) return erro("Departamento não encontrado nesta empresa.");
      departamento = d.name.slice(0, 80);
      departamentoDaPessoa = d.id;
    } else {
      departamento = null;
      departamentoDaPessoa = null;
    }
  }
  const dados = {
    previdenciaCnpj,
    companyId: pessoa.currentCompanyId,
    salarioBase,
    tipoSalario,
    aulasSemanais,
    horaAtividade,
    horasMensais,
    dependentesIrrf,
    filhosSalarioFamilia,
    insalubridade,
    periculosidade: marcado(fd, "periculosidade"),
    valeTransporte: marcado(fd, "valeTransporte"),
    previdenciaComplementar: lerNumero(texto(fd, "previdenciaComplementar")),
    contribuicaoSindical: marcado(fd, "contribuicaoSindical"),
    grauExposicao: /^[1-4]$/.test(texto(fd, "grauExposicao")) ? texto(fd, "grauExposicao") : null,
    horarioId,
    costCenterId,
    ambienteId,
    nivelId,
    departamento,
    vtCustoDiario: lerNumero(texto(fd, "vtCustoDiario")),
    // A caixa "Aprendiz" saiu da janela (K2): é a categoria 103. O contrato
    // antigo marcado na caixa segue assim enquanto a categoria não mudar.
    aprendiz: fd.has("aprendiz") ? marcado(fd, "aprendiz") : categoria === "103" || (!!anterior?.aprendiz && anterior.categoria === categoria),
    observacoes: texto(fd, "observacoes") || null,
    matricula: fd.has("matricula") ? texto(fd, "matricula").slice(0, 30) || null : (anterior?.matricula ?? null),
    dadosEsocial: lerDadosEsocial({
      sexo: doEsocial("sexo"),
      racaCor: doEsocial("racaCor"),
      estadoCivil: doEsocial("estadoCivil"),
      grauInstrucao: doEsocial("grauInstrucao"),
      codigoMunicipio: doEsocial("codigoMunicipio"),
      cbo: doEsocial("cbo"),
      tipoContrato: doEsocial("tipoContrato"),
      dataTermino: doEsocial("dataTermino"),
      tipoJornada: horario?.tipoJornada ?? doEsocial("tipoJornada"),
      descricaoJornada: doHorario?.descricao ?? doEsocial("descricaoJornada"),
      remuneracaoVariavel: doEsocial("remuneracaoVariavel"),
      estagioNatureza: doEsocial("estagioNatureza"),
      estagioNivel: doEsocial("estagioNivel"),
      estagioArea: doEsocial("estagioArea"),
      estagioApolice: doEsocial("estagioApolice"),
      estagioPrevisaoTermino: doEsocial("estagioPrevisaoTermino"),
      estagioCnpjInstituicao: doEsocial("estagioCnpjInstituicao"),
      estagioCnpjAgente: doEsocial("estagioCnpjAgente"),
      estagioCpfSupervisor: doEsocial("estagioCpfSupervisor"),
    }),
    categoria,
    ...conta,
  };
  if (conta.bancoCodigo && !/^\d{3}$/.test(conta.bancoCodigo)) return erro("O banco é o código de 3 dígitos (ex.: 341).");
  const fixas = await rubricasFixasDoFormulario(a.tenantId, fd);
  if (!fixas.ok) return erro(fixas.erro);
  const mudouSalario = !anterior || Number(anterior.salarioBase) !== salarioBase;
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(texto(fd, "salarioDesde")) ? texto(fd, "salarioDesde") : new Date().toISOString().slice(0, 10);
  if (mudouSalario && anterior) {
    const depois = await mudancaDepoisDaData(a.tenantId, [{ personId: pessoa.id, nome: pessoa.name }], desde);
    if (depois) return erro(depois);
  }
  // Cargo e função do contrato (funcionalidade-758): da empresa do colaborador.
  const cargoId = texto(fd, "cargoId");
  if (cargoId && !(await prisma.cargo.findFirst({ where: { id: cargoId, tenantId: a.tenantId, companyId: pessoa.currentCompanyId }, select: { id: true } }))) {
    return erro("Cargo não encontrado nesta empresa.");
  }
  const funcaoId = texto(fd, "funcaoId") || null;
  if (funcaoId && !(await prisma.dp2Funcao.findFirst({ where: { id: funcaoId, tenantId: a.tenantId, companyId: pessoa.currentCompanyId }, select: { id: true } }))) {
    return erro("Função não encontrada nesta empresa.");
  }
  await prisma.$transaction(async (tx) => {
    await tx.dp2Vinculo.upsert({ where: { personId: pessoa.id }, create: { tenantId: a.tenantId, personId: pessoa.id, ...dados, funcaoId }, update: { ...dados, funcaoId } });
    // O que é do trabalho e a ficha também mostra (X1): o salário, o cargo e o departamento.
    await tx.person.update({
      where: { id: pessoa.id },
      data: { currentSalary: salarioBase, ...(cargoId ? { cargoId } : {}), ...(departamentoDaPessoa !== undefined ? { departmentId: departamentoDaPessoa } : {}) },
    });
    // Histórico salarial (funcionalidade-760): o primeiro salário e cada mudança.
    if (mudouSalario && salarioBase !== null) {
      await tx.dp2HistoricoSalarial.create({
        data: {
          tenantId: a.tenantId,
          companyId: pessoa.currentCompanyId!,
          personId: pessoa.id,
          data: new Date(`${desde}T00:00:00Z`),
          salarioAnterior: anterior ? anterior.salarioBase : null,
          salario: salarioBase,
          motivo: (texto(fd, "motivoSalario") || (anterior ? "Alteração do contrato" : "Salário inicial do contrato")).slice(0, 120),
          criadoPorId: a.userId,
        },
      });
    }
    // Só quem manda a lista (o modal do contrato) troca as rubricas fixas.
    if (fd.has("rubricasFixas")) await gravarRubricasFixas(a.tenantId, pessoa.id, fixas.fixas, a.userId, tx);
  });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.vinculo_salvo",
    entityType: "Person",
    entityId: pessoa.id,
    metadata: { nome: pessoa.name, salarioBase, tipoSalario, rubricasFixas: fd.has("rubricasFixas") ? fixas.fixas.length : null },
  });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Contrato de ${pessoa.name} salvo.` };
}

/** As rubricas fixas do formulário do contrato (campo JSON `rubricasFixas`), conferidas (funcionalidade-767). */
async function rubricasFixasDoFormulario(tenantId: string, fd: FormData) {
  if (!fd.has("rubricasFixas")) return { ok: true as const, fixas: [] };
  const rubricas = await getPrisma().dp2Rubrica.findMany({ where: { tenantId }, select: { id: true, nome: true, papel: true, tipo: true, lancamento: true, ativa: true } });
  return lerRubricasFixas(texto(fd, "rubricasFixas"), rubricas);
}

// ─── Configuração da empresa ────────────────────────────────────────────────

export async function salvarConfigDaEmpresaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const prisma = getPrisma();
  const convencaoId = texto(fd, "convencaoId") || null;
  if (convencaoId && !(await prisma.dp2Convencao.findFirst({ where: { id: convencaoId, tenantId: a.tenantId }, select: { id: true } }))) {
    return erro("Convenção não encontrada.");
  }
  const ratAliquota = lerNumero(texto(fd, "ratAliquota"));
  const fap = lerNumero(texto(fd, "fap"));
  const terceirosAliquota = lerNumero(texto(fd, "terceirosAliquota"));
  if (ratAliquota === null || ratAliquota < 0 || ratAliquota > 3) return erro("RAT entre 0% e 3%.");
  if (fap === null || fap < 0.5 || fap > 2) return erro("FAP entre 0,5 e 2.");
  if (terceirosAliquota === null || terceirosAliquota < 0 || terceirosAliquota > 10) return erro("Terceiros entre 0% e 10%.");
  const fpas = texto(fd, "fpas").replace(/\D/g, "");
  const codTercs = texto(fd, "codTercs").replace(/\D/g, "");
  const classTrib = texto(fd, "classTrib").replace(/\D/g, "");
  if (fpas && fpas.length !== 3) return erro("O FPAS tem 3 dígitos.");
  if (codTercs && codTercs.length !== 4) return erro("O código de terceiros tem 4 dígitos.");
  if (classTrib && classTrib.length !== 2) return erro("A classificação tributária tem 2 dígitos.");
  // Adiantamento salarial (funcionalidade-758): os dois vazios = a empresa não paga vale.
  const adiantamento = lerParametrosDoAdiantamento(texto(fd, "adiantamentoPercentual"), texto(fd, "adiantamentoDia"));
  if (!adiantamento.ok) return erro(adiantamento.erro);
  // Parâmetros da folha (funcionalidade-758).
  const pagamento = lerPagamentoDaFolha(texto(fd, "pagamentoForma"), texto(fd, "pagamentoDia"));
  if (!pagamento.ok) return erro(pagamento.erro);
  const arredondamento = lerArredondamento(texto(fd, "arredondamento"));
  if (!arredondamento.ok) return erro(arredondamento.erro);
  const cprb = lerCprb(texto(fd, "cprbAliquota"));
  if (!cprb.ok) return erro(cprb.erro);
  if (cprb.aliquota && marcado(fd, "patronalNoDas")) return erro("Empresa do Simples com a patronal no DAS não é desonerada: deixe a CPRB em branco.");
  // Empresa centralizadora: do mesmo CNPJ raiz, e que não seja ela mesma centralizada.
  const centralizadoraId = texto(fd, "centralizadoraId") || null;
  if (centralizadoraId) {
    const [esta, central, configDaCentral, centralizadas] = await Promise.all([
      prisma.company.findFirst({ where: { id: companyId, tenantId: a.tenantId }, select: { id: true, cnpj: true } }),
      prisma.company.findFirst({ where: { id: centralizadoraId, tenantId: a.tenantId }, select: { id: true, cnpj: true } }),
      prisma.dp2EmpresaConfig.findFirst({ where: { tenantId: a.tenantId, companyId: centralizadoraId }, select: { centralizadoraId: true } }),
      prisma.dp2EmpresaConfig.count({ where: { tenantId: a.tenantId, centralizadoraId: companyId } }),
    ]);
    if (!esta || !central) return erro("Empresa centralizadora não encontrada.");
    const motivo = podeCentralizar(esta, central);
    if (motivo) return erro(motivo);
    if (configDaCentral?.centralizadoraId) return erro("A empresa escolhida já é centralizada em outra: escolha a que centraliza.");
    if (centralizadas > 0) return erro("Esta empresa centraliza outras: ela não pode ser centralizada.");
  }
  // Rotina automática (funcionalidade-765): o dia do mês e se calcula.
  const rotina = lerRotina(texto(fd, "rotinaDia"));
  if (!rotina.ok) return erro(rotina.erro);
  // Contribuição sindical patronal (funcionalidade-774): o sindicato, a opção e o capital.
  const sindicatoPatronalId = texto(fd, "sindicatoPatronalId") || null;
  if (sindicatoPatronalId && !(await prisma.dp2SindicatoPatronal.findFirst({ where: { id: sindicatoPatronalId, tenantId: a.tenantId }, select: { id: true } }))) {
    return erro("Sindicato patronal não encontrado.");
  }
  const recolhePatronal = marcado(fd, "recolhePatronal");
  if (recolhePatronal && !sindicatoPatronalId) return erro("Escolha o sindicato patronal para recolher a contribuição patronal.");
  const capitalSindicalTxt = texto(fd, "capitalSindical");
  const capitalSindical = capitalSindicalTxt ? lerNumero(capitalSindicalTxt) : null;
  if (capitalSindicalTxt && (capitalSindical === null || capitalSindical <= 0)) return erro("O capital para a contribuição sindical tem de ser maior que zero (ou em branco, o da ficha).");
  const dados = {
    rotinaDia: rotina.dia,
    rotinaCalcular: rotina.dia !== null && marcado(fd, "rotinaCalcular"),
    sindicatoPatronalId,
    recolhePatronal,
    capitalSindical,
    pagamentoForma: pagamento.pagamento?.forma ?? null,
    pagamentoDia: pagamento.pagamento?.dia ?? null,
    arredondamento: arredondamento.passo,
    sabadoDescanso: marcado(fd, "sabadoDescanso"),
    cprbAliquota: cprb.aliquota,
    centralizadoraId,
    convencaoId,
    adiantamentoPercentual: adiantamento.parametros?.percentual ?? null,
    adiantamentoDia: adiantamento.parametros?.dia ?? null,
    patronalNoDas: marcado(fd, "patronalNoDas"),
    pisSobreFolha: marcado(fd, "pisSobreFolha"),
    ratAliquota,
    fap,
    terceirosAliquota,
    fpas: fpas || null,
    codTercs: codTercs || null,
    classTrib: classTrib || null,
    ...contaBancaria(fd),
    convenio: texto(fd, "convenio").slice(0, 20) || null,
  };
  if (dados.bancoCodigo && !/^\d{3}$/.test(dados.bancoCodigo)) return erro("O banco é o código de 3 dígitos (ex.: 341).");
  await prisma.dp2EmpresaConfig.upsert({ where: { companyId }, create: { tenantId: a.tenantId, companyId, ...dados }, update: dados });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.empresa_configurada",
    entityType: "Company",
    entityId: companyId,
    metadata: dados,
  });
  // Com a convenção, as horas extras aprovadas que esperavam pelo percentual do
  // sindicato entram nas competências abertas (08/12/2026, MIG-1173).
  const horasExtras = convencaoId ? await lancarHorasExtrasDaEmpresa(a.tenantId, companyId, a.userId) : 0;
  revalidatePath("/dp/configuracao");
  if (horasExtras > 0) revalidatePath("/horas-extras");
  const entraram = horasExtras === 1 ? " 1 hora extra aprovada entrou na folha." : horasExtras > 1 ? ` ${horasExtras} horas extras aprovadas entraram na folha.` : "";
  return { ok: true, texto: `Configuração salva. Recalcule as competências abertas.${entraram}` };
}

// ─── Sócio do Societário no pró-labore (30/11/2026, funcionalidade-758) ────

/**
 * Inclui o sócio (cadastrado no Societário) no pró-labore do DP 2: a pessoa,
 * se ainda não existe, e o contrato de contribuinte individual (categoria 723,
 * INSS de 11% e IRRF no cálculo), ligado ao sócio.
 */
export async function incluirSocioNoProLaboreAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const prisma = getPrisma();
  const socio = await prisma.companyPartner.findFirst({ where: { id: texto(fd, "socioId"), tenantId: a.tenantId }, select: { id: true, companyId: true, name: true, document: true, exitDate: true } });
  if (!socio) return erro("Sócio não encontrado.");
  const recusa = await empresaDoEscritorio(a, socio.companyId);
  if (recusa) return erro(recusa);
  if (socio.exitDate) return erro(`${socio.name} saiu da sociedade: não recebe pró-labore.`);
  const cpf = (socio.document ?? "").replace(/\D/g, "");
  if (!cpfValido(cpf)) return erro(`Informe o CPF completo de ${socio.name} no Societário antes de incluir no pró-labore.`);
  const valor = lerNumero(texto(fd, "valor"));
  if (valor === null || valor <= 0) return erro("Informe o valor do pró-labore.");
  const inicio = texto(fd, "inicio");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio)) return erro("Informe desde quando o sócio recebe pró-labore.");
  if (await prisma.dp2Vinculo.findFirst({ where: { tenantId: a.tenantId, socioId: socio.id }, select: { id: true } })) return erro(`${socio.name} já está no pró-labore.`);
  const existente = await prisma.person.findFirst({ where: { tenantId: a.tenantId, cpf: { in: [cpf, formatCpf(cpf)] } }, select: { id: true, currentCompanyId: true, dp2Vinculo: { select: { id: true } } } });
  if (existente && existente.currentCompanyId !== socio.companyId) return erro("Este CPF já está cadastrado em outra empresa: transfira a pessoa ou ajuste o cadastro.");
  if (existente?.dp2Vinculo) return erro(`${socio.name} já tem contrato no DP: abra o contrato e mude a categoria para 723 (sócio).`);
  const data = new Date(`${inicio}T00:00:00Z`);
  const pessoaId = await prisma.$transaction(async (tx) => {
    const pessoa =
      existente ??
      (await tx.person.create({
        data: {
          tenantId: a.tenantId,
          number: await proximoNumero(tx, "pessoa", a.tenantId),
          name: socio.name,
          cpf: formatCpf(cpf),
          admissionDate: data,
          type: PersonType.COLABORADOR,
          // A equipe é o quadro da empresa do escritório (etapa 4 do DP único).
          isInternal: (await empresasDoEscritorio(a.tenantId)).includes(socio.companyId),
          currentCompanyId: socio.companyId,
          employmentStatus: PersonEmploymentStatus.ATIVO,
          currentSalary: valor,
        },
        select: { id: true },
      }));
    await tx.dp2Vinculo.create({ data: { tenantId: a.tenantId, companyId: socio.companyId, personId: pessoa.id, salarioBase: valor, categoria: "723", socioId: socio.id } });
    await tx.dp2HistoricoSalarial.create({
      data: { tenantId: a.tenantId, companyId: socio.companyId, personId: pessoa.id, data, salarioAnterior: null, salario: valor, motivo: "Pró-labore do sócio", criadoPorId: a.userId },
    });
    return pessoa.id;
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.socio_no_pro_labore", entityType: "Person", entityId: pessoaId, metadata: { socio: socio.id, nome: socio.name, valor, inicio } });
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `${socio.name} incluído(a) no pró-labore (categoria 723): R$ ${valor.toFixed(2).replace(".", ",")} por mês, com INSS de 11% e IRRF. Gere o S-2300 em DP › eSocial.` };
}

// ─── Perfis de empresa, cargos e funções (30/11/2026, funcionalidade-758) ──

/** Guarda os parâmetros da folha da empresa como perfil (modelo) para aplicar em outras. */
export async function salvarPerfilDeEmpresaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const nome = texto(fd, "nome").slice(0, 80);
  if (nome.length < 3) return erro("Dê um nome ao perfil.");
  const prisma = getPrisma();
  const config = await prisma.dp2EmpresaConfig.findFirst({ where: { tenantId: a.tenantId, companyId } });
  if (!config) return erro("Salve a configuração da empresa antes de guardar o perfil.");
  const dados = dadosDoPerfil(config as unknown as Record<string, unknown>);
  await prisma.dp2PerfilDeEmpresa.upsert({
    where: { tenantId_nome: { tenantId: a.tenantId, nome } },
    create: { tenantId: a.tenantId, nome, dados, criadoPorId: a.userId },
    update: { dados },
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.perfil_de_empresa_salvo", entityType: "Company", entityId: companyId, metadata: { nome, dados } });
  revalidatePath("/dp/configuracao");
  return { ok: true, texto: `Perfil "${nome}" guardado com os parâmetros desta empresa.` };
}

/** Aplica o perfil na empresa: os parâmetros da folha (não muda conta pagadora, SST nem centralização). */
export async function aplicarPerfilDeEmpresaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const prisma = getPrisma();
  const perfil = await prisma.dp2PerfilDeEmpresa.findFirst({ where: { id: texto(fd, "perfilId"), tenantId: a.tenantId } });
  if (!perfil) return erro("Escolha um perfil.");
  const convencoes = new Set((await prisma.dp2Convencao.findMany({ where: { tenantId: a.tenantId }, select: { id: true } })).map((c) => c.id));
  const dados = aplicarPerfil(perfil.dados, convencoes) as Record<string, unknown>;
  await prisma.dp2EmpresaConfig.upsert({ where: { companyId }, create: { tenantId: a.tenantId, companyId, ...dados }, update: dados });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.perfil_de_empresa_aplicado", entityType: "Company", entityId: companyId, metadata: { perfil: perfil.nome, campos: Object.keys(dados) } });
  revalidatePath("/dp/configuracao");
  return { ok: true, texto: `Perfil "${perfil.nome}" aplicado. Confira a configuração e recalcule as competências abertas.` };
}

export async function excluirPerfilDeEmpresaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const prisma = getPrisma();
  const perfil = await prisma.dp2PerfilDeEmpresa.findFirst({ where: { id: texto(fd, "perfilId"), tenantId: a.tenantId }, select: { id: true, nome: true } });
  if (!perfil) return erro("Perfil não encontrado.");
  await prisma.dp2PerfilDeEmpresa.delete({ where: { id: perfil.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.perfil_de_empresa_excluido", entityType: "Tenant", entityId: a.tenantId, metadata: { nome: perfil.nome } });
  revalidatePath("/dp/configuracao");
  return { ok: true, texto: `Perfil "${perfil.nome}" excluído. As empresas que o usaram continuam com os parâmetros.` };
}

/** Cria o cargo da empresa (o mesmo catálogo de cargos do RH) ou acerta o CBO de um que já existe. */
export async function salvarCargoDoDp2Action(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const prisma = getPrisma();
  const cargoId = texto(fd, "cargoId");
  // Cargo da lista (bug-1074): só o CBO muda, e vazio tira o CBO do cargo.
  if (cargoId) {
    const doCargo = lerCboDoCargo(texto(fd, "cbo"));
    if (!doCargo.ok) return erro(doCargo.erro);
    const cargo = await prisma.cargo.findFirst({ where: { id: cargoId, tenantId: a.tenantId, companyId }, select: { id: true, name: true, cbo: true } });
    if (!cargo) return erro("Cargo não encontrado nesta empresa.");
    if (cargo.cbo === doCargo.cbo) return { ok: true, texto: doCargo.cbo ? `O cargo "${cargo.name}" já está com o CBO ${doCargo.cbo}.` : `O cargo "${cargo.name}" já está sem CBO.` };
    await prisma.cargo.update({ where: { id: cargo.id }, data: { cbo: doCargo.cbo } });
    await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.cargo_salvo", entityType: "Company", entityId: companyId, metadata: { cargo: cargo.id, nome: cargo.name, cbo: doCargo.cbo, cboAnterior: cargo.cbo } });
    revalidatePath("/dp/configuracao");
    revalidatePath("/dp/colaboradores");
    return {
      ok: true,
      texto: doCargo.cbo
        ? `Cargo "${cargo.name}" com o CBO ${doCargo.cbo} salvo.`
        : `Cargo "${cargo.name}" sem CBO. Os contratos com esse cargo e sem CBO próprio ficam sem CBO até você informar um no cargo ou no contrato.`,
    };
  }
  const lido = lerCargoOuFuncao({ nome: texto(fd, "nome"), cbo: texto(fd, "cbo"), descricao: texto(fd, "descricao") });
  if (!lido.ok) return erro(lido.erro);
  const existente = await prisma.cargo.findFirst({ where: { companyId, name: lido.dados.nome }, select: { id: true } });
  const dados = { name: lido.dados.nome, cbo: lido.dados.cbo, ...(lido.dados.descricao ? { description: lido.dados.descricao } : {}) };
  const cargo = existente
    ? await prisma.cargo.update({ where: { id: existente.id }, data: dados, select: { id: true } })
    : await prisma.cargo.create({ data: { tenantId: a.tenantId, companyId, ...dados }, select: { id: true } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.cargo_salvo", entityType: "Company", entityId: companyId, metadata: { cargo: cargo.id, ...lido.dados } });
  revalidatePath("/dp/configuracao");
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Cargo "${lido.dados.nome}" com o CBO ${lido.dados.cbo} salvo. Escolha o cargo no contrato do colaborador.` };
}

export async function criarFuncaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const lido = lerCargoOuFuncao({ nome: texto(fd, "nome"), cbo: texto(fd, "cbo"), descricao: texto(fd, "descricao") });
  if (!lido.ok) return erro(lido.erro);
  const prisma = getPrisma();
  if (await prisma.dp2Funcao.findFirst({ where: { companyId, nome: lido.dados.nome }, select: { id: true } })) return erro(`A função "${lido.dados.nome}" já existe nesta empresa.`);
  const r = await prisma.dp2Funcao.create({ data: { tenantId: a.tenantId, companyId, ...lido.dados, criadoPorId: a.userId }, select: { id: true } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.funcao_criada", entityType: "Company", entityId: companyId, metadata: { funcao: r.id, ...lido.dados } });
  revalidatePath("/dp/configuracao");
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `Função "${lido.dados.nome}" cadastrada. Escolha a função no contrato do colaborador.` };
}

export async function excluirFuncaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const prisma = getPrisma();
  const f = await prisma.dp2Funcao.findFirst({ where: { id: texto(fd, "funcaoId"), tenantId: a.tenantId }, select: { id: true, companyId: true, nome: true } });
  if (!f) return erro("Função não encontrada.");
  const recusa = await empresaDoEscritorio(a, f.companyId);
  if (recusa) return erro(recusa);
  if (await prisma.dp2Vinculo.count({ where: { tenantId: a.tenantId, funcaoId: f.id } })) return erro("Há contratos com esta função: troque a função deles antes.");
  await prisma.dp2Funcao.delete({ where: { id: f.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.funcao_excluida", entityType: "Company", entityId: f.companyId, metadata: { funcao: f.id, nome: f.nome } });
  revalidatePath("/dp/configuracao");
  return { ok: true, texto: `Função "${f.nome}" excluída.` };
}

/** Médico do PCMSO e responsável pelos registros ambientais (S-2220 e S-2240). */
export async function salvarResponsaveisDeSstAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_configuracao", "agir");
  if (!a) return semAcesso("dp2_configuracao", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const campos = ["medicoNome", "medicoCpf", "medicoCrm", "medicoUf", "ambientalNome", "ambientalCpf", "ambientalOrgao", "ambientalOrgaoNome", "ambientalNumero", "ambientalUf"];
  const sst = lerResponsaveis(Object.fromEntries(campos.map((k) => [k, texto(fd, k)])));
  await getPrisma().dp2EmpresaConfig.upsert({ where: { companyId }, create: { tenantId: a.tenantId, companyId, sst }, update: { sst } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.sst_responsaveis",
    entityType: "Company",
    entityId: companyId,
    metadata: { medico: sst.medicoNome, ambiental: sst.ambientalNome },
  });
  revalidatePath("/dp/configuracao");
  return { ok: true, texto: "Responsáveis de saúde e segurança salvos. Gere de novo os eventos com pendência." };
}

// ─── Cadastros do escritório ────────────────────────────────────────────────

export async function salvarTabelaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_tabelas", "gerir");
  if (!a) return erro("Só quem gere o DP grava tabelas oficiais.");
  const tipo = texto(fd, "tipo") as TipoDeTabela;
  if (!TIPOS_DE_TABELA.includes(tipo)) return erro("Escolha a tabela.");
  const vigencia = texto(fd, "vigencia");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(vigencia)) return erro("Informe a competência em que a tabela passa a valer.");

  // Faixas: uma por linha, "limite; alíquota; dedução" (o limite da última faixa do IRRF fica vazio).
  const faixas = texto(fd, "faixas")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [ate, aliquota, deducao] = l.split(";").map((p) => lerNumero(p.trim()));
      return { ate, aliquota, deducao };
    });
  const bruto: Record<string, unknown> = {
    faixas,
    valor: lerNumero(texto(fd, "valor")),
    limite: lerNumero(texto(fd, "limite")),
    cota: lerNumero(texto(fd, "cota")),
    deducaoDependente: lerNumero(texto(fd, "deducaoDependente")),
    descontoSimplificado: lerNumero(texto(fd, "descontoSimplificado")),
    minimoRetencao: lerNumero(texto(fd, "minimoRetencao")) ?? 10,
  };
  if (tipo === "IRRF" && texto(fd, "reducaoIsentoAte")) {
    bruto.reducao = {
      isentoAte: lerNumero(texto(fd, "reducaoIsentoAte")),
      reducaoMaxima: lerNumero(texto(fd, "reducaoMaxima")),
      ate: lerNumero(texto(fd, "reducaoAte")),
      constante: lerNumero(texto(fd, "reducaoConstante")),
      fator: lerNumero(texto(fd, "reducaoFator")),
      noDecimo: marcado(fd, "reducaoNoDecimo"),
    };
  }
  const lido = lerDadosDaTabela(tipo, bruto);
  if (!lido.ok) return erro(lido.erro);
  const observacao = texto(fd, "observacao").slice(0, 500) || null;
  await getPrisma().dp2TabelaOficial.upsert({
    where: { tenantId_tipo_vigencia: { tenantId: a.tenantId, tipo, vigencia } },
    create: { tenantId: a.tenantId, tipo, vigencia, dados: lido.dados, observacao, criadaPorId: a.userId },
    update: { dados: lido.dados, observacao, criadaPorId: a.userId },
  });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.tabela_salva",
    entityType: "Dp2TabelaOficial",
    metadata: { tipo, vigencia },
  });
  // As tabelas moram na aba Tabelas dos Cálculos desde 09/12/2026 (MEL-1280, X2).
  revalidatePath("/dp/calculos");
  return { ok: true, texto: "Tabela gravada. Ela vale a partir da competência informada." };
}

export async function salvarRubricaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_rubricas", "gerir");
  if (!a) return erro("Só quem gere o DP mexe nas rubricas.");
  const prisma = getPrisma();
  const id = texto(fd, "id");
  const nome = texto(fd, "nome");
  if (nome.length < 2) return erro("Dê um nome à rubrica.");
  const comum = {
    nome: nome.slice(0, 120),
    naturezaEsocial: texto(fd, "naturezaEsocial").slice(0, 4) || null,
    contaDebito: texto(fd, "contaDebito").slice(0, 40) || null,
    contaCredito: texto(fd, "contaCredito").slice(0, 40) || null,
    codIncCP: /^\d{2}$/.test(texto(fd, "codIncCP")) ? texto(fd, "codIncCP") : null,
    codIncIRRF: /^\d{2}$/.test(texto(fd, "codIncIRRF")) ? texto(fd, "codIncIRRF") : null,
    codIncFGTS: /^\d{2}$/.test(texto(fd, "codIncFGTS")) ? texto(fd, "codIncFGTS") : null,
  };
  if (id) {
    const atual = await prisma.dp2Rubrica.findFirst({ where: { id, tenantId: a.tenantId } });
    if (!atual) return erro("Rubrica não encontrada.");
    // As do motor guardam tipo e incidências: são elas que a lei define.
    const livre = atual.papel === null;
    await prisma.dp2Rubrica.update({
      where: { id },
      data: {
        ...comum,
        ...(livre
          ? {
              tipo: TIPOS_DE_RUBRICA.includes(texto(fd, "tipo") as never) ? texto(fd, "tipo") : atual.tipo,
              incideInss: marcado(fd, "incideInss"),
              incideFgts: marcado(fd, "incideFgts"),
              incideIrrf: marcado(fd, "incideIrrf"),
              ...mediasDoFormulario(fd),
              ativa: marcado(fd, "ativa"),
            }
          : {}),
      },
    });
    await logAudit({
      tenantId: a.tenantId,
      userId: a.userId,
      action: "folha.rubrica_salva",
      entityType: "Dp2Rubrica",
      entityId: id,
      metadata: { nome },
    });
    revalidatePath("/dp/rubricas");
    return { ok: true, texto: "Rubrica salva." };
  }

  const codigo = texto(fd, "codigo");
  if (!/^[0-9A-Za-z]{1,10}$/.test(codigo)) return erro("Código com até 10 letras ou números.");
  if (await prisma.dp2Rubrica.findFirst({ where: { tenantId: a.tenantId, codigo }, select: { id: true } })) return erro(`Já existe a rubrica ${codigo}.`);
  const tipo = texto(fd, "tipo");
  if (!TIPOS_DE_RUBRICA.includes(tipo as never) || tipo === "INFORMATIVA") return erro("Rubrica livre é provento ou desconto.");
  // Rubrica livre é sempre de valor: horas e dias só fazem sentido nas do
  // motor, que sabem transformar quantidade em dinheiro.
  const criada = await prisma.dp2Rubrica.create({
    data: {
      tenantId: a.tenantId,
      codigo,
      tipo,
      papel: null,
      lancamento: "VALOR",
      incideInss: marcado(fd, "incideInss"),
      incideFgts: marcado(fd, "incideFgts"),
      incideIrrf: marcado(fd, "incideIrrf"),
      ...mediasDoFormulario(fd),
      ...comum,
    },
    select: { id: true },
  });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.rubrica_salva",
    entityType: "Dp2Rubrica",
    entityId: criada.id,
    metadata: { nome, codigo },
  });
  revalidatePath("/dp/rubricas");
  return { ok: true, texto: `Rubrica ${codigo} criada.` };
}

export async function salvarConvencaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_convencoes", "gerir");
  if (!a) return erro("Só quem gere o DP mexe nas convenções.");
  const nome = texto(fd, "nome");
  if (nome.length < 3) return erro("Dê um nome à convenção.");
  const he50 = lerNumero(texto(fd, "he50")) ?? 50;
  const he100 = lerNumero(texto(fd, "he100")) ?? 100;
  const noturno = lerNumero(texto(fd, "noturno")) ?? 20;
  if (he50 < 50) return erro("Hora extra de no mínimo 50% (CF art. 7º, XVI).");
  if (noturno < 20) return erro("Adicional noturno de no mínimo 20% (CLT art. 73).");
  // O percentual por tipo de dia e o excedente (08/12/2026, MIG-1173): em branco, o do dia útil / do domingo.
  const heSabado = lerNumero(texto(fd, "heSabado"));
  const heFeriado = lerNumero(texto(fd, "heFeriado"));
  const heExcedenteHoras = lerNumero(texto(fd, "heExcedenteHoras"));
  const heExcedente = lerNumero(texto(fd, "heExcedente"));
  for (const v of [he100, heSabado, heFeriado, heExcedente]) {
    if (v !== null && (v < 50 || v > 999)) return erro("Hora extra de no mínimo 50% (CF art. 7º, XVI).");
  }
  if ((heExcedenteHoras === null) !== (heExcedente === null)) return erro("Para o excedente, informe as horas e o percentual, ou deixe os dois em branco.");
  if (heExcedenteHoras !== null && (heExcedenteHoras <= 0 || heExcedenteHoras >= 24)) return erro("As horas do excedente vão de 0 a 24.");
  const dataBase = lerInteiro(texto(fd, "dataBase"));
  // Contribuição sindical (funcionalidade-774): mês do desconto e percentual; vazios = março e um dia.
  const contribuicaoMes = lerInteiro(texto(fd, "contribuicaoMes"));
  const contribuicaoPercentual = lerNumero(texto(fd, "contribuicaoPercentual"));
  if (contribuicaoMes !== null && (contribuicaoMes < 1 || contribuicaoMes > 12)) return erro("O mês da contribuição vai de 1 a 12.");
  if (contribuicaoPercentual !== null && (contribuicaoPercentual <= 0 || contribuicaoPercentual > 20)) return erro("O percentual da contribuição vai de 0 a 20%.");
  // Licença-prêmio (funcionalidade-763): os anos de casa e os dias, juntos ou nenhum.
  const licenca = lerRegraDaLicencaPremio(lerInteiro(texto(fd, "licencaPremioAnos")), lerInteiro(texto(fd, "licencaPremioDias")));
  if (!licenca.ok) return erro(licenca.erro);
  const data = {
    licencaPremioAnos: licenca.regra?.anos ?? null,
    licencaPremioDias: licenca.regra?.dias ?? null,
    contribuicaoMes,
    contribuicaoPercentual,
    nome: nome.slice(0, 160),
    sindicato: texto(fd, "sindicato").slice(0, 160) || null,
    cnpjSindicato: texto(fd, "cnpjSindicato").replace(/\D/g, "").slice(0, 14) || null,
    dataBase: dataBase && dataBase >= 1 && dataBase <= 12 ? dataBase : null,
    vigenciaInicio: texto(fd, "vigenciaInicio") || null,
    vigenciaFim: texto(fd, "vigenciaFim") || null,
    piso: lerNumero(texto(fd, "piso")),
    he50,
    he100,
    heSabado,
    heFeriado,
    heExcedenteHoras,
    heExcedente,
    noturno,
    observacoes: texto(fd, "observacoes") || null,
    // A caixa "Ativa" só existe na edição: sem ela (criação), nasce ativa.
    ativa: fd.has("temAtiva") ? marcado(fd, "ativa") : true,
  };
  const prisma = getPrisma();
  const id = texto(fd, "id");
  let entityId = id;
  if (id) {
    if (!(await prisma.dp2Convencao.findFirst({ where: { id, tenantId: a.tenantId }, select: { id: true } }))) return erro("Convenção não encontrada.");
    await prisma.dp2Convencao.update({ where: { id }, data });
  } else {
    entityId = (await prisma.dp2Convencao.create({ data: { tenantId: a.tenantId, ...data }, select: { id: true } })).id;
  }
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.convencao_salva",
    entityType: "Dp2Convencao",
    entityId,
    metadata: { nome },
  });
  revalidatePath("/dp/convencoes");
  return { ok: true, texto: id ? "Convenção salva." : "Convenção criada." };
}

// ─── Sindicatos patronais (30/11/2026, funcionalidade-774) ──────────────────

/** Cadastra ou altera o sindicato patronal e a tabela da contribuição patronal. */
export async function salvarSindicatoPatronalAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_convencoes", "gerir");
  if (!a) return erro("Só quem gere o DP mexe nos sindicatos.");
  const nome = texto(fd, "nome").slice(0, 160);
  if (nome.length < 3) return erro("Dê o nome do sindicato patronal.");
  const cnpj = texto(fd, "cnpj").replace(/\D/g, "") || null;
  if (cnpj && !cnpjValido(cnpj)) return erro("O CNPJ do sindicato não é válido.");
  const tabela = lerTabelaPatronal(texto(fd, "faixas"));
  if (!tabela.ok) return erro(tabela.erro);
  const minimoTxt = texto(fd, "minimo");
  const minimo = minimoTxt ? lerNumero(minimoTxt) : null;
  if (minimoTxt && (minimo === null || minimo < 0)) return erro("A contribuição mínima tem de ser um valor.");
  const ano = lerInteiro(texto(fd, "anoDaTabela"));
  if (ano !== null && (ano < 2000 || ano > 2100)) return erro("O ano da tabela vai de 2000 a 2100.");
  const data = { nome, cnpj, codigoSindical: texto(fd, "codigoSindical").slice(0, 30) || null, anoDaTabela: ano, faixas: tabela.faixas, minimo };
  const prisma = getPrisma();
  const id = texto(fd, "id");
  let entityId = id;
  if (id) {
    if (!(await prisma.dp2SindicatoPatronal.findFirst({ where: { id, tenantId: a.tenantId }, select: { id: true } }))) return erro("Sindicato não encontrado.");
    await prisma.dp2SindicatoPatronal.update({ where: { id }, data });
  } else {
    entityId = (await prisma.dp2SindicatoPatronal.create({ data: { tenantId: a.tenantId, ...data, criadoPorId: a.userId }, select: { id: true } })).id;
  }
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.sindicato_patronal_salvo", entityType: "Dp2SindicatoPatronal", entityId, metadata: { nome, faixas: tabela.faixas.length, ano } });
  revalidatePath("/dp/convencoes");
  revalidatePath("/dp/configuracao");
  return { ok: true, texto: id ? "Sindicato patronal salvo." : `Sindicato patronal cadastrado com ${tabela.faixas.length} faixa(s). Escolha-o na Configuração da empresa.` };
}

/** Exclui o sindicato patronal; as empresas ligadas a ele ficam sem sindicato e deixam de recolher. */
export async function excluirSindicatoPatronalAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_convencoes", "gerir");
  if (!a) return erro("Só quem gere o DP mexe nos sindicatos.");
  const prisma = getPrisma();
  const s = await prisma.dp2SindicatoPatronal.findFirst({ where: { id: texto(fd, "id"), tenantId: a.tenantId }, select: { id: true, nome: true } });
  if (!s) return erro("Sindicato não encontrado.");
  const [, soltas] = await prisma.$transaction([
    prisma.dp2SindicatoPatronal.delete({ where: { id: s.id } }),
    prisma.dp2EmpresaConfig.updateMany({ where: { tenantId: a.tenantId, sindicatoPatronalId: s.id }, data: { sindicatoPatronalId: null, recolhePatronal: false } }),
  ]);
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.sindicato_patronal_excluido", entityType: "Dp2SindicatoPatronal", entityId: s.id, metadata: { nome: s.nome, empresas: soltas.count } });
  revalidatePath("/dp/convencoes");
  revalidatePath("/dp/configuracao");
  return { ok: true, texto: `Sindicato "${s.nome}" excluído.${soltas.count ? ` ${soltas.count} empresa(s) ficaram sem sindicato patronal.` : ""}` };
}

// ─── Fase 2 (12/11/2026): eventos importados, link do cliente e saídas ──────

function paraImportar(r: { id: string; codigo: string; nome: string; tipo: string; papel: string | null; lancamento: string; ativa: boolean }): RubricaParaImportar {
  return {
    id: r.id,
    codigo: r.codigo,
    nome: r.nome,
    tipo: r.tipo as RubricaParaImportar["tipo"],
    papel: ehPapel(r.papel) ? r.papel : null,
    lancamento: r.lancamento as RubricaParaImportar["lancamento"],
    ativa: r.ativa,
  };
}

/**
 * Eventos colados de uma planilha ou do relatório do Pontomais. Com "trocar",
 * os lançamentos da mesma origem que já estavam na competência saem antes:
 * colar o relatório de novo não duplica as horas.
 */
export async function importarEventosAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  if (r0.comp.situacao === "FECHADA") return erro("Competência fechada: reabra para lançar.");
  if (r0.comp.tipo !== "MENSAL") return erro("Lançamentos variáveis são só da folha mensal.");
  const origem = texto(fd, "origem") === "PONTO" ? "PONTO" : "PLANILHA";

  const prisma = getPrisma();
  const [rubricas, pessoas] = await Promise.all([
    prisma.dp2Rubrica.findMany({ where: { tenantId: a.tenantId } }),
    prisma.person.findMany({
      where: { tenantId: a.tenantId, currentCompanyId: r0.comp.companyId, dp2Vinculo: { isNot: null } },
      select: { id: true, name: true, cpf: true },
    }),
  ]);
  const lido = importarEventos(
    texto(fd, "texto"),
    rubricas.map(paraImportar).filter(podeImportar),
    pessoas.map((p) => ({ id: p.id, nome: p.name, cpf: p.cpf }))
  );
  if (lido.eventos.length === 0) return erro(lido.avisos[0] ?? "Nenhum evento encontrado no texto colado.");

  const trocar = marcado(fd, "trocar");
  await prisma.$transaction([
    ...(trocar ? [prisma.dp2Evento.deleteMany({ where: { tenantId: a.tenantId, competenciaId, origem } })] : []),
    prisma.dp2Evento.createMany({
      data: lido.eventos.map((e) => ({
        tenantId: a.tenantId,
        competenciaId,
        personId: e.personId,
        rubricaId: e.rubricaId,
        quantidade: e.quantidade,
        valor: e.valor,
        origem,
        criadoPorId: a.userId,
      })),
    }),
    ...(r0.comp.situacao === "CALCULADA" ? [prisma.dp2Competencia.update({ where: { id: competenciaId }, data: { situacao: "ABERTA" } })] : []),
  ]);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.eventos_importados",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { origem, eventos: lido.eventos.length, trocou: trocar, avisos: lido.avisos.length },
  });
  revalidarCompetencia(competenciaId);
  const ignoradas = lido.colunas.filter((c) => !c.rubrica).map((c) => c.cabecalho);
  const partes = [`${lido.eventos.length} lançamento(s) importado(s).`];
  if (ignoradas.length) partes.push(`Colunas ignoradas: ${ignoradas.join(", ")}.`);
  if (lido.avisos.length) partes.push(lido.avisos.slice(0, 3).join(" "));
  return { ok: true, texto: partes.join(" ") };
}

/** O link para o cliente informar os eventos do mês sem login. Um aberto por competência: pedir de novo cancela o anterior. */
export async function pedirEventosAoClienteAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  if (r0.comp.situacao === "FECHADA" || r0.comp.tipo !== "MENSAL") return erro("O link é para a folha mensal ainda aberta.");
  const prisma = getPrisma();
  const pedido = await prisma.$transaction(async (tx) => {
    await tx.dp2PedidoDeEventos.updateMany({ where: { tenantId: a.tenantId, competenciaId, situacao: "ABERTO" }, data: { situacao: "CANCELADO" } });
    return tx.dp2PedidoDeEventos.create({
      data: { tenantId: a.tenantId, competenciaId, token: novoToken(), expiraEm: new Date(Date.now() + DIAS_DO_LINK * 86_400_000), criadoPorId: a.userId },
      select: { id: true },
    });
  });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.pedido_de_eventos",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { pedidoId: pedido.id },
  });
  revalidarCompetencia(competenciaId);
  return { ok: true, texto: `Link criado. Copie e mande ao cliente (vale por ${DIAS_DO_LINK} dias).` };
}

export async function cancelarPedidoDeEventosAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const prisma = getPrisma();
  const pedido = await prisma.dp2PedidoDeEventos.findFirst({ where: { id: texto(fd, "pedidoId"), tenantId: a.tenantId } });
  if (!pedido) return erro("Link não encontrado.");
  const r0 = await competenciaEditavel(a, pedido.competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  if (pedido.situacao !== "ABERTO") return erro("O link já não está aberto.");
  await prisma.dp2PedidoDeEventos.update({ where: { id: pedido.id }, data: { situacao: "CANCELADO" } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.pedido_cancelado",
    entityType: "Dp2Competencia",
    entityId: pedido.competenciaId,
  });
  revalidarCompetencia(pedido.competenciaId);
  return { ok: true, texto: "Link cancelado: quem abrir verá que ele não vale mais." };
}

/**
 * Lança as contas da folha fechada no Contas a pagar da empresa
 * (funcionalidade-770): líquidos, DARF da DCTFWeb, FGTS e PIS. Lançar de novo
 * atualiza as que seguem em aberto; as já pagas ficam como estão.
 */
export async function lancarContasAPagarAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  const r = await lancarContasDaFolha(a.tenantId, competenciaId, a.userId);
  if (!r.ok) return erro(r.erro);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.contas_a_pagar_lancadas",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { criadas: r.criadas, atualizadas: r.atualizadas, jaPagas: r.jaPagas, semCategoria: r.semCategoria },
  });
  revalidatePath("/pagar");
  const nome = { LIQUIDOS: "líquidos", DARF: "DARF", FGTS: "FGTS", PIS: "PIS", DAE: "DAE do doméstico" } as const;
  const lista = (t: (keyof typeof nome)[]) => t.map((x) => nome[x]).join(", ");
  const partes = [
    r.criadas.length ? `Lançadas: ${lista(r.criadas)}.` : "",
    r.atualizadas.length ? `Atualizadas: ${lista(r.atualizadas)}.` : "",
    r.jaPagas.length ? `Já pagas, ficaram como estavam: ${lista(r.jaPagas)}.` : "",
    r.semCategoria.length ? `Sem categoria no plano de contas (ficam provisórias para o BPO classificar): ${lista(r.semCategoria)}.` : "",
  ].filter(Boolean);
  return { ok: true, texto: `${partes.join(" ")} Veja em Contas a pagar.` };
}

export async function guardarHoleritesAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  const r = await guardarHoleritesNosArquivos(a.tenantId, competenciaId, a.userId);
  if (!r.ok) return erro(r.erro);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.holerites_guardados",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
  });
  revalidatePath("/arquivos");
  return { ok: true, texto: r.texto };
}

export async function gerarRemessaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  const data = texto(fd, "dataPagamento");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return erro("Informe a data do pagamento.");
  const r = await gerarRemessaDaCompetencia(a.tenantId, competenciaId, data, a.userId);
  if (!r.ok) return erro(r.erro);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.remessa_gerada",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { remessaId: r.id, dataPagamento: data },
  });
  revalidarCompetencia(competenciaId);
  return { ok: true, texto: r.texto };
}

export async function salvarContasDaFolhaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_rubricas", "gerir");
  if (!a) return erro("Só quem gere o DP mexe nas contas da folha.");
  const contas = Object.fromEntries(CAMPOS_DAS_CONTAS.map((c) => [c.chave, texto(fd, c.chave).slice(0, 40)]));
  await getPrisma().dp2ContasDaFolha.upsert({ where: { tenantId: a.tenantId }, create: { tenantId: a.tenantId, contas }, update: { contas } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.contas_salvas",
    entityType: "Dp2Rubrica",
    metadata: contas,
  });
  revalidatePath("/dp/rubricas");
  return { ok: true, texto: "Contas da folha salvas." };
}
// ─── eSocial (fase 3a, 12/11/2026): gerar e conferir, sem assinar e enviar ──

export async function gerarTabelasEsocialAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const iniValid = texto(fd, "iniValid");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(iniValid)) return erro("Informe desde quando as tabelas valem.");
  const r = await gerarTabelas(a.tenantId, companyId, iniValid, a.userId);
  if (!r.ok) return erro(r.erro);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_tabelas",
    entityType: "Company",
    entityId: companyId,
    metadata: { iniValid, total: r.total, prontos: r.prontos },
  });
  revalidatePath("/dp/esocial");
  return {
    ok: true,
    texto: `${r.total} evento(s) de tabela: ${r.prontos} pronto(s), ${r.comPendencia} com pendência.${r.jaAceitas ? ` ${r.jaAceitas} já aceita(s) no eSocial ficaram como estão.` : ""}${r.alteradas ? ` ${r.alteradas} já aceita(s) com outro início vão como alteração da validade.` : ""}`,
  };
}

export async function gerarPeriodicosEsocialAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const comp = await getPrisma().dp2Competencia.findFirst({ where: { id: competenciaId, tenantId: a.tenantId }, select: { companyId: true, ano: true, mes: true, tipo: true, dataPagamento: true } });
  if (!comp) return erro("Competência não encontrada.");
  const recusa = await recusaDoDp2(a.ctx, [comp.companyId]);
  if (recusa) return erro(recusa);
  let dtPgto = texto(fd, "dtPgto");
  // Sem data informada, a acertada na competência (melhoria-866).
  if (!dtPgto && comp.dataPagamento) dtPgto = comp.dataPagamento.toISOString().slice(0, 10);
  // Sem data informada, a da empresa (parâmetro da folha, funcionalidade-758), na folha mensal.
  if (!dtPgto && comp.tipo === "MENSAL") {
    const pagamento = (await configDaEmpresa(a.tenantId, comp.companyId)).parametros.pagamento;
    if (pagamento) dtPgto = dataDePagamento(pagamento, comp.ano, comp.mes);
  }
  const r = await gerarPeriodicos(a.tenantId, competenciaId, /^\d{4}-\d{2}-\d{2}$/.test(dtPgto) ? dtPgto : null, a.userId);
  if (!r.ok) return erro(r.erro);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_periodicos",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { total: r.total, prontos: r.prontos },
  });
  revalidatePath("/dp/esocial");
  return { ok: true, texto: `${r.total} evento(s) periódico(s): ${r.prontos} pronto(s), ${r.comPendencia} com pendência.` };
}

// ─── eSocial não periódicos (fase 3b, 12/11/2026) ───────────────────────────

/** A pessoa do evento: do escritório, de uma empresa cliente, dentro da faixa. */
async function pessoaDoEvento(a: Acesso, personId: string): Promise<{ id: string; name: string; companyId: string } | string> {
  const p = await getPrisma().person.findFirst({
    where: { id: personId, tenantId: a.tenantId },
    select: { id: true, name: true, currentCompanyId: true },
  });
  if (!p?.currentCompanyId) return "Colaborador não encontrado.";
  const recusa = await recusaDoDp2(a.ctx, [p.currentCompanyId]);
  if (recusa) return recusa;
  return { id: p.id, name: p.name, companyId: p.currentCompanyId };
}

// ─── Recibo, exclusão e reabertura no eSocial (25/11/2026, funcionalidade-754) ─

/** O evento da fila na empresa em foco. */
async function eventoDaFila(a: Acesso, eventoId: string) {
  const ev = await getPrisma().dp2EventoEsocial.findFirst({ where: { id: eventoId, tenantId: a.tenantId }, select: { id: true, tipo: true, referencia: true, companyId: true } });
  if (!ev) return "Evento não encontrado.";
  const recusa = await recusaDoDp2(a.ctx, [ev.companyId]);
  return recusa ?? ev;
}

/**
 * Registra o recibo de um evento enviado por fora do Connect (enquanto o envio
 * pelo Assinador não está ligado): o evento fica aceito, e o que ele
 * retifica, exclui ou reabre muda de situação.
 */
export async function registrarReciboEsocialAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const ev = await eventoDaFila(a, texto(fd, "eventoId"));
  if (typeof ev === "string") return erro(ev);
  const r = await registrarRecibo(a.tenantId, ev.id, texto(fd, "recibo"));
  if (!r.ok) return erro(r.erro);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_recibo_registrado",
    entityType: "Dp2EventoEsocial",
    entityId: ev.id,
    metadata: { tipo: ev.tipo, referencia: ev.referencia, recibo: texto(fd, "recibo"), alvo: r.alvo },
  });
  revalidatePath("/dp/esocial");
  // O S-2399 aceito grava a saída na ficha, e o S-3000 dele a desfaz (BUG-1364).
  if (r.saida) {
    await auditarSaidas(a, [r.saida]);
    revalidatePath("/dp/colaboradores");
    revalidatePath("/dp/competencia", "layout");
    revalidatePath(`/pessoas/${r.saida.personId}`);
  }
  const doAlvo = r.alvo === "EXCLUIDO" ? " O evento excluído ficou marcado." : r.alvo === "RETIFICADO" ? " O evento retificado ficou marcado." : r.alvo === "REABERTO" ? " O fechamento ficou reaberto." : "";
  return { ok: true, texto: `${ev.tipo} aceito com o recibo.${doAlvo}${r.saida ? ` ${textoDaSaida(r.saida)}` : ""}` };
}

/**
 * Descarta um evento que ainda não foi enviado (BUG-1365): o que saiu com o dado
 * errado deixa a fila em vez de ir no próximo envio. A permissão é a de gerar.
 */
export async function descartarEventoEsocialAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const ev = await eventoDaFila(a, texto(fd, "eventoId"));
  if (typeof ev === "string") return erro(ev);
  const r = await descartarEvento(a.tenantId, ev.id);
  if (!r.ok) return erro(r.erro);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_evento_descartado",
    entityType: "Dp2EventoEsocial",
    entityId: ev.id,
    metadata: { tipo: r.tipo, referencia: r.referencia, idEvento: r.idEvento, situacao: r.situacao },
  });
  revalidatePath("/dp/esocial");
  revalidatePath("/dp/rescisoes");
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `${r.tipo} descartado da fila.` };
}

/** S-3000 de um evento aceito, a partir da fila. */
export async function excluirNoEsocialAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const ev = await eventoDaFila(a, texto(fd, "eventoId"));
  if (typeof ev === "string") return erro(ev);
  const r = await gerarExclusao(a.tenantId, ev.id, a.userId);
  if (!r.ok) return erro(r.erro);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_exclusao",
    entityType: "Dp2EventoEsocial",
    entityId: ev.id,
    metadata: { tipo: ev.tipo, referencia: ev.referencia },
  });
  revalidatePath("/dp/esocial");
  return { ok: true, texto: r.prontos ? `S-3000 do ${ev.tipo} pronto na fila.` : `S-3000 do ${ev.tipo} gerado com pendência: veja o que falta na fila.` };
}

/** S-1298 da competência (o período fechado no eSocial), para retificar os periódicos. */
export async function reabrirNoEsocialAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const comp = await getPrisma().dp2Competencia.findFirst({ where: { id: competenciaId, tenantId: a.tenantId }, select: { companyId: true } });
  if (!comp) return erro("Competência não encontrada.");
  const recusa = await recusaDoDp2(a.ctx, [comp.companyId]);
  if (recusa) return erro(recusa);
  const r = await gerarReabertura(a.tenantId, competenciaId, a.userId);
  if (!r.ok) return erro(r.erro);
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.esocial_reabertura", entityType: "Dp2Competencia", entityId: competenciaId, metadata: {} });
  revalidatePath("/dp/esocial");
  revalidarCompetencia(competenciaId);
  return { ok: true, texto: "S-1298 (reabertura) pronto na fila do eSocial." };
}

/**
 * Os eventos do eSocial da transferência (funcionalidade-771): o S-2299 com o
 * motivo 11 na empresa de origem ou o S-2200 com a sucessão do vínculo na de
 * destino. As duas empresas precisam estar no grupo em foco.
 */
export async function gerarEventoDaTransferenciaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const tr = await getPrisma().dp2Transferencia.findFirst({ where: { id: texto(fd, "transferenciaId"), tenantId: a.tenantId }, include: { person: { select: { name: true } } } });
  if (!tr) return erro("Transferência não encontrada.");
  for (const c of [tr.deCompanyId, tr.companyId]) {
    const recusa = await empresaDoEscritorio(a, c);
    if (recusa) return erro(recusa);
  }
  const lado = texto(fd, "lado") === "DESTINO" ? "DESTINO" : "ORIGEM";
  const r = await gerarEventosDaTransferencia(a.tenantId, tr.id, lado, a.userId);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_transferencia",
    entityType: "Person",
    entityId: tr.personId,
    metadata: { nome: tr.person.name, transferencia: tr.id, lado, evento: lado === "ORIGEM" ? "S-2299" : "S-2200" },
  });
  revalidatePath("/dp/colaboradores");
  return respostaDoEvento(lado === "ORIGEM" ? "S-2299 (transferência)" : "S-2200 (sucessão)", tr.person.name, r);
}

function respostaDoEvento(evento: string, nome: string, r: { ok: true; prontos: number } | { ok: false; erro: string }): EstadoDoDp2 {
  if (!r.ok) return erro(r.erro);
  revalidatePath("/dp/esocial");
  return { ok: true, texto: r.prontos ? `${evento} de ${nome} pronto.` : `${evento} de ${nome} gerado com pendência: veja o que falta na tela do eSocial.` };
}

export async function gerarAdmissaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const p = await pessoaDoEvento(a, texto(fd, "personId"));
  if (typeof p === "string") return erro(p);
  const r = await gerarAdmissao(a.tenantId, p.id, a.userId);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_admissao",
    entityType: "Person",
    entityId: p.id,
    metadata: { nome: p.name, evento: r.ok ? r.evento : null },
  });
  return respostaDoEvento(r.ok && r.evento ? r.evento : "S-2200", p.name, r);
}

/** O término do sócio, do autônomo ou do estagiário (S-2399). */
export async function gerarTerminoSemVinculoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const p = await pessoaDoEvento(a, texto(fd, "personId"));
  if (typeof p === "string") return erro(p);
  const termino = texto(fd, "termino");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(termino)) return erro("Informe a data do término.");
  const r = await gerarTerminoSemVinculo(a.tenantId, p.id, termino, a.userId);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_termino_sem_vinculo",
    entityType: "Person",
    entityId: p.id,
    metadata: { nome: p.name, termino },
  });
  return respostaDoEvento("S-2399", p.name, r);
}

export async function gerarAlteracaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const p = await pessoaDoEvento(a, texto(fd, "personId"));
  if (typeof p === "string") return erro(p);
  const data = texto(fd, "dataAlteracao");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return erro("Informe a data em que a alteração vale.");
  const r = await gerarAlteracao(a.tenantId, p.id, data, texto(fd, "descricao") || null, a.userId);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_alteracao",
    entityType: "Person",
    entityId: p.id,
    metadata: { nome: p.name, data, evento: r.ok ? (r.evento ?? "S-2206") : null },
  });
  return respostaDoEvento(r.ok && r.evento ? r.evento : "S-2206", p.name, r);
}

export async function gerarAfastamentoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const p = await pessoaDoEvento(a, texto(fd, "personId"));
  if (typeof p === "string") return erro(p);
  const motivo = (texto(fd, "motivoOutro") || texto(fd, "motivo")).replace(/\D/g, "").padStart(2, "0").slice(-2);
  const inicio = texto(fd, "inicio");
  const fim = texto(fd, "fim");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio)) return erro("Informe o início do afastamento.");
  const r = await gerarAfastamento(
    a.tenantId,
    p.id,
    { motivo, inicio, fim: /^\d{4}-\d{2}-\d{2}$/.test(fim) ? fim : null, observacao: texto(fd, "observacao") || null },
    a.userId
  );
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_afastamento",
    entityType: "Person",
    entityId: p.id,
    metadata: { nome: p.name, motivo, inicio },
  });
  return respostaDoEvento("S-2230", p.name, r);
}

/** S-2298: a reintegração de quem foi desligado (funcionalidade-756). */
export async function gerarReintegracaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const p = await pessoaDoEvento(a, texto(fd, "personId"));
  if (typeof p === "string") return erro(p);
  const retorno = texto(fd, "retorno");
  const efeito = texto(fd, "efeito") || retorno;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(retorno)) return erro("Informe a data do retorno ao trabalho.");
  const tipo = texto(fd, "tipoReintegracao");
  const r = await gerarReintegracao(a.tenantId, p.id, { tipo, processo: texto(fd, "processo") || null, leiAnistia: texto(fd, "leiAnistia") || null, retorno, efeito }, a.userId);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_reintegracao",
    entityType: "Person",
    entityId: p.id,
    metadata: { nome: p.name, tipo, retorno, efeito },
  });
  const resposta = respostaDoEvento("S-2298", p.name, r);
  return resposta?.ok ? { ...resposta, texto: `${resposta.texto} Tire a data de desligamento do cadastro da pessoa para ela voltar à folha.` } : resposta;
}

const ehData = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

export async function gerarAsoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const p = await pessoaDoEvento(a, texto(fd, "personId"));
  if (typeof p === "string") return erro(p);
  const data = ehData(texto(fd, "dataAso"));
  if (!data) return erro("Informe a data do ASO.");
  const medicoId = texto(fd, "medicoId");
  const medico = medicoId ? await getPrisma().dp2Medico.findFirst({ where: { id: medicoId, tenantId: a.tenantId, companyId: p.companyId } }) : null;
  if (medicoId && !medico) return erro("Médico não encontrado na empresa do colaborador.");
  const r = await gerarAso(
    a.tenantId,
    p.id,
    {
      tipoExame: texto(fd, "tipoExame"),
      data,
      resultado: texto(fd, "resultado") === "2" ? "2" : "1",
      procedimentos: lerProcedimentos(texto(fd, "procedimentos")),
      medicoNome: texto(fd, "medicoNome") || medico?.nome || null,
      medicoCrm: texto(fd, "medicoCrm").replace(/\D/g, "") || medico?.crm || null,
      medicoUf: texto(fd, "medicoUf").toUpperCase() || medico?.uf || null,
    },
    a.userId
  );
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_aso",
    entityType: "Person",
    entityId: p.id,
    metadata: { nome: p.name, tipoExame: texto(fd, "tipoExame"), data },
  });
  return respostaDoEvento("S-2220", p.name, r);
}

export async function gerarCondicaoAmbientalAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const p = await pessoaDoEvento(a, texto(fd, "personId"));
  if (typeof p === "string") return erro(p);
  const inicio = ehData(texto(fd, "inicioCondicao"));
  if (!inicio) return erro("Informe desde quando vale a condição.");
  const epc = (k: string) => (["0", "1", "2"].includes(texto(fd, k)) ? texto(fd, k) : "0");
  // O ambiente cadastrado (funcionalidade-761) preenche o que ficou em branco.
  const ambienteId =
    texto(fd, "ambienteId") || (await getPrisma().dp2Vinculo.findFirst({ where: { personId: p.id, tenantId: a.tenantId }, select: { ambienteId: true } }))?.ambienteId || "";
  const amb = ambienteId ? await getPrisma().dp2Ambiente.findFirst({ where: { id: ambienteId, tenantId: a.tenantId, companyId: p.companyId } }) : null;
  if (ambienteId && !amb) return erro("Ambiente não encontrado na empresa do colaborador.");
  const agentesDigitados = lerAgentes(texto(fd, "agentes"));
  const r = await gerarCondicaoAmbiental(
    a.tenantId,
    p.id,
    {
      inicio,
      setor: texto(fd, "setor") || amb?.nome || null,
      atividade: texto(fd, "atividade") || amb?.atividade || null,
      agentes: agentesDigitados.length || !amb ? agentesDigitados : lerAgentes(amb.agentes),
      // A descrição do agente (dscAgNoc): a digitada, senão a do ambiente.
      descricoes: { ...(amb ? descricoesDosAgentes(amb.agentes) : {}), ...descricoesDosAgentes(texto(fd, "agentes")) },
      usaEpc: amb && !texto(fd, "usaEpc") ? amb.usaEpc : epc("usaEpc"),
      usaEpi: amb && !texto(fd, "usaEpi") ? amb.usaEpi : epc("usaEpi"),
    },
    a.userId
  );
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_ambiente",
    entityType: "Person",
    entityId: p.id,
    metadata: { nome: p.name, inicio },
  });
  return respostaDoEvento("S-2240", p.name, r);
}

export async function gerarCatAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const p = await pessoaDoEvento(a, texto(fd, "personId"));
  if (typeof p === "string") return erro(p);
  const dataAcidente = ehData(texto(fd, "dataAcidente"));
  if (!dataAcidente) return erro("Informe a data do acidente.");
  const ou = (k: string) => texto(fd, k) || null;
  const r = await gerarCat(
    a.tenantId,
    p.id,
    {
      dataAcidente,
      horaAcidente: ou("horaAcidente"),
      horasTrabalhadasAntes: ou("horasTrabalhadasAntes"),
      tipoAcidente: texto(fd, "tipoAcidente"),
      obito: marcado(fd, "obito"),
      comunicouPolicia: marcado(fd, "comunicouPolicia"),
      situacaoGeradora: ou("situacaoGeradora"),
      ultimoDiaTrabalhado: ehData(texto(fd, "ultimoDiaTrabalhado")) ?? dataAcidente,
      houveAfastamento: marcado(fd, "houveAfastamento"),
      localDescricao: ou("localDescricao"),
      localLogradouro: ou("localLogradouro"),
      localNumero: ou("localNumero"),
      localCep: ou("localCep"),
      localMunicipio: ou("localMunicipio"),
      localUf: texto(fd, "localUf").toUpperCase() || null,
      parteAtingida: ou("parteAtingida"),
      lateralidade: ["0", "1", "2", "3"].includes(texto(fd, "lateralidade")) ? texto(fd, "lateralidade") : "0",
      agenteCausador: ou("agenteCausador"),
      dataAtendimento: ehData(texto(fd, "dataAtendimento")),
      horaAtendimento: ou("horaAtendimento"),
      internacao: marcado(fd, "internacao"),
      diasDeTratamento: lerInteiro(texto(fd, "diasDeTratamento")),
      naturezaDaLesao: ou("naturezaDaLesao"),
      cid: ou("cid"),
      emitenteNome: ou("emitenteNome"),
      emitenteCrm: ou("emitenteCrm"),
      emitenteUf: texto(fd, "emitenteUf").toUpperCase() || null,
      observacao: ou("observacaoCat"),
    },
    a.userId
  );
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_cat",
    entityType: "Person",
    entityId: p.id,
    metadata: { nome: p.name, dataAcidente },
  });
  return respostaDoEvento("S-2210", p.name, r);
}

const MOTIVOS_DE_RESCISAO = Object.keys(MOTIVO_LABEL) as MotivoCanonico[];

const avisoDaTela = (v: string): AvisoDaRescisao => (v === "TRABALHADO" ? "TRABALHADO" : v === "DISPENSADO" ? "DISPENSADO" : "INDENIZADO");

/** A folha mensal do mês do desligamento: fechada barra; calculada volta a aberta. */
async function folhaDoDesligamento(tenantId: string, companyId: string, data: Date) {
  return getPrisma().dp2Competencia.findFirst({
    where: { tenantId, companyId, tipo: "MENSAL", ano: data.getUTCFullYear(), mes: data.getUTCMonth() + 1 },
    select: { id: true, ano: true, mes: true, situacao: true },
  });
}

/**
 * Grava a rescisão (25/11/2026, funcionalidade-746, entrega 2.3): refaz o
 * cálculo no servidor com as entradas da tela e tira a pessoa da folha mensal
 * do mês (as verbas do mês estão na rescisão e vão no S-2299). Uma rescisão
 * por pessoa.
 *
 * Desde 07/12/2026 (MIG-1173, etapa 2 do DP único, decisão 2): a rescisão
 * grava o desligamento da pessoa — a data (`Person.dismissalDate`) e a
 * situação "Desligado" —, que antes só o DP atual gravava ao finalizar o
 * desligamento. A ligação com o desligamento do DP atual (`Termination`)
 * saiu: a coluna `terminationId` fica nula até a etapa 5 apagá-la.
 */
export async function gravarRescisaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_rescisoes", "agir");
  if (!a) return semAcesso("dp2_rescisoes", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  // Grava o termo, tirado do salário: restrito como a tela (08/12/2026, BUG-1273, item 13).
  const restrito = await salarioRestritoNoModulo(a.ctx, "dp2_rescisoes", companyId);
  if (restrito) return erro(TEXTO_DO_SALARIO_RESTRITO[restrito]);
  const pessoa = (await colaboradoresDaEmpresa(a.tenantId, companyId)).find((p) => p.id === texto(fd, "personId"));
  if (!pessoa?.dp2Vinculo || regimeDaCategoria(pessoa.dp2Vinculo.categoria) !== "CLT") return erro("Escolha um empregado com contrato no DP.");
  const desligamento = texto(fd, "desligamento");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desligamento)) return erro("Informe o último dia trabalhado.");
  const motivo = texto(fd, "motivo") as MotivoCanonico;
  if (!MOTIVOS_DE_RESCISAO.includes(motivo)) return erro("Escolha o motivo do desligamento.");
  const entrada = {
    desligamento,
    motivo,
    aviso: avisoDaTela(texto(fd, "aviso")),
    vencidos: Math.max(0, Math.min(2, lerInteiro(texto(fd, "vencidos")) ?? 0)),
    faltas: lerInteiro(texto(fd, "faltas")) ?? 0,
    saldoFgts: lerNumero(texto(fd, "saldoFgts")),
    adiantado: lerNumero(texto(fd, "adiantado")) ?? 0,
  };
  const prisma = getPrisma();
  const ja = await prisma.dp2Rescisao.findFirst({ where: { tenantId: a.tenantId, personId: pessoa.id }, select: { desligamento: true } });
  if (ja) return erro(`${pessoa.name} já tem rescisão gravada (desligamento em ${ja.desligamento.toISOString().slice(0, 10)}): exclua a gravada para gravar outra.`);
  const data = new Date(`${desligamento}T00:00:00.000Z`);
  if (pessoa.admissionDate && data < pessoa.admissionDate) return erro("O desligamento vem antes da admissão.");
  const folha = await folhaDoDesligamento(a.tenantId, companyId, data);
  if (folha?.situacao === "FECHADA") return erro(`A folha de ${String(folha.mes).padStart(2, "0")}/${folha.ano} está fechada: reabra para gravar a rescisão nesse mês.`);
  const r = await calcularRescisaoDaPessoa(a.tenantId, pessoa, entrada);
  if (!r.ok) return erro(r.erro);
  const gravada = await prisma.dp2Rescisao.create({
    data: {
      tenantId: a.tenantId,
      companyId,
      personId: pessoa.id,
      desligamento: data,
      motivo,
      aviso: entrada.aviso,
      periodosVencidos: entrada.vencidos,
      faltas: entrada.faltas,
      saldoFgts: entrada.saldoFgts,
      decimoAdiantado: entrada.adiantado,
      ...dadosDaRescisao(r.calculo, r.media),
      criadoPorId: a.userId,
    },
    select: { id: true },
  });
  // O desligamento da pessoa (decisão 2 do DP único): a data e a situação.
  await prisma.person.update({ where: { id: pessoa.id }, data: dadosDoDesligamento(data) });
  // O vínculo "muda" junto: a API (/api/v1/dp/colaboradores) ordena e pagina
  // pelo updatedAt dele, e o desligamento tem de voltar no fim da lista
  // (08/12/2026, BUG-1273).
  await prisma.dp2Vinculo.updateMany({ where: { personId: pessoa.id, tenantId: a.tenantId }, data: { updatedAt: new Date() } });
  if (folha?.situacao === "CALCULADA") await prisma.dp2Competencia.update({ where: { id: folha.id }, data: { situacao: "ABERTA" } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.rescisao_gravada",
    entityType: "Dp2Rescisao",
    entityId: gravada.id,
    metadata: { pessoa: pessoa.name, desligamento, motivo, aviso: entrada.aviso, liquido: r.calculo.liquido },
  });
  revalidatePath("/dp/rescisoes");
  revalidatePath("/dp/colaboradores");
  revalidatePath(`/pessoas/${pessoa.id}`);
  if (folha) revalidarCompetencia(folha.id);
  return {
    ok: true,
    texto: `Rescisão de ${pessoa.name} gravada, com o desligamento em ${desligamento.split("-").reverse().join("/")} na ficha. ${pessoa.name} sai da folha mensal do mês do desligamento.`,
  };
}

/** Exclui a rescisão gravada: só com a folha do mês aberta e o S-2299 ainda não enviado. */
export async function excluirRescisaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_rescisoes", "agir");
  if (!a) return semAcesso("dp2_rescisoes", "agir");
  const prisma = getPrisma();
  const r = await prisma.dp2Rescisao.findFirst({ where: { id: texto(fd, "rescisaoId"), tenantId: a.tenantId }, include: { person: { select: { name: true } } } });
  if (!r) return erro("Rescisão não encontrada.");
  const recusa = await empresaDoEscritorio(a, r.companyId);
  if (recusa) return erro(recusa);
  const folha = await folhaDoDesligamento(a.tenantId, r.companyId, r.desligamento);
  if (folha?.situacao === "FECHADA") return erro(`A folha de ${String(folha.mes).padStart(2, "0")}/${folha.ano} está fechada: reabra para excluir a rescisão.`);
  const evento = r.eventoEsocialId ? await prisma.dp2EventoEsocial.findFirst({ where: { id: r.eventoEsocialId, tenantId: a.tenantId }, select: { id: true, situacao: true } }) : null;
  if (evento && !(SITUACOES_ABERTAS as readonly string[]).includes(evento.situacao)) return erro("O S-2299 desta rescisão já foi enviado ao eSocial: a exclusão sai pelo S-3000.");
  await prisma.$transaction([
    ...(evento ? [prisma.dp2EventoEsocial.delete({ where: { id: evento.id } })] : []),
    prisma.dp2Rescisao.delete({ where: { id: r.id } }),
    // O desligamento que a rescisão gravou na ficha volta (etapa 2 do DP
    // único); a data mudada à mão depois, na ficha, fica.
    prisma.person.updateMany({ where: { id: r.personId, tenantId: a.tenantId, dismissalDate: r.desligamento }, data: DESFAZ_O_DESLIGAMENTO }),
    // O vínculo volta ao fim da lista da API, como no desligamento (BUG-1273).
    prisma.dp2Vinculo.updateMany({ where: { personId: r.personId, tenantId: a.tenantId }, data: { updatedAt: new Date() } }),
    ...(folha?.situacao === "CALCULADA" ? [prisma.dp2Competencia.update({ where: { id: folha.id }, data: { situacao: "ABERTA" } })] : []),
  ]);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.rescisao_excluida",
    entityType: "Dp2Rescisao",
    entityId: r.id,
    metadata: { pessoa: r.person.name, desligamento: r.desligamento.toISOString().slice(0, 10), s2299Apagado: Boolean(evento) },
  });
  revalidatePath("/dp/rescisoes");
  revalidatePath("/dp/colaboradores");
  revalidatePath(`/pessoas/${r.personId}`);
  if (folha) revalidarCompetencia(folha.id);
  return { ok: true, texto: `Rescisão de ${r.person.name} excluída${evento ? ", com o S-2299 que ainda não tinha sido enviado" : ""}.` };
}

/** O S-2299 a partir da rescisão gravada, ligado a ela (funcionalidade-746). */
export async function gerarDesligamentoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return erro("Ligue o módulo eSocial do DP para gerar o desligamento.");
  const prisma = getPrisma();
  const resc = await prisma.dp2Rescisao.findFirst({ where: { id: texto(fd, "rescisaoId"), tenantId: a.tenantId } });
  if (!resc) return erro("Grave a rescisão antes de gerar o S-2299.");
  const p = await pessoaDoEvento(a, resc.personId);
  if (typeof p === "string") return erro(p);
  const data = resc.desligamento.toISOString().slice(0, 10);
  const motivo = resc.motivo as MotivoCanonico;
  const antes = new Date(Date.now() - 1000);
  const r = await gerarDesligamento(
    a.tenantId,
    p.id,
    {
      motivo,
      data,
      aviso: avisoDaTela(resc.aviso),
      vencidos: resc.periodosVencidos,
      faltas: resc.faltas,
      saldoFgts: resc.saldoFgts === null ? null : Number(resc.saldoFgts),
      adiantado: Number(resc.decimoAdiantado),
    },
    a.userId
  );
  if (r.ok) {
    const ev = await prisma.dp2EventoEsocial.findFirst({
      where: { tenantId: a.tenantId, personId: p.id, tipo: "S-2299", createdAt: { gte: antes } },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    if (ev) await prisma.dp2Rescisao.update({ where: { id: resc.id }, data: { eventoEsocialId: ev.id } });
  }
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_desligamento",
    entityType: "Person",
    entityId: p.id,
    metadata: { nome: p.name, data, motivo, rescisao: resc.id },
  });
  revalidatePath("/dp/rescisoes");
  return respostaDoEvento("S-2299", p.name, r);
}

// ─── Importar colaboradores do eSocial (13/11/2026, funcionalidade-666) ─────

export type EstadoDaImportacao =
  | { ok: false; texto: string }
  | { ok: true; etapa: "previa"; previa: LinhaDaPrevia[]; problemas: string[] }
  | { ok: true; etapa: "feita"; texto: string; resultado: ResultadoDaImportacao }
  | null;

/** Lê os arquivos do formulário (enviados ou trazidos pelo Assinador) e junta por trabalhador. */
async function trabalhadoresDoFormulario(a: Acesso, fd: FormData): Promise<{ erro: string } | { companyId: string; trabalhadores: TrabalhadorImportado[]; problemas: string[] }> {
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return { erro: recusa };
  const empresa = await getPrisma().company.findFirst({ where: { id: companyId, tenantId: a.tenantId }, select: { cnpj: true, kind: true } });
  if (!empresa?.cnpj || empresa.kind === "PESSOA_FISICA") return { erro: "A empresa precisa de CNPJ no cadastro para conferir os eventos do eSocial." };
  const arquivos = fd.getAll("arquivo").filter((f): f is File => typeof f !== "string" && f.size > 0);
  if (arquivos.length === 0) return { erro: "Escolha o .zip ou os .xml do eSocial." };
  const lidos = await Promise.all(arquivos.map(async (f) => ({ nome: f.name, conteudo: new Uint8Array(await f.arrayBuffer()) })));
  const leitura = lerArquivosDoEsocial(lidos);
  const junto = consolidarTrabalhadores(leitura.eventos, empresa.cnpj);
  if (junto.trabalhadores.length === 0) {
    return { erro: [...leitura.problemas, ...junto.problemas, "Nenhuma admissão, alteração ou desligamento desta empresa nos arquivos."].join(" ") };
  }
  return { companyId, trabalhadores: junto.trabalhadores, problemas: [...leitura.problemas, ...junto.problemas] };
}

export async function previaDoEsocialAction(_: EstadoDaImportacao, fd: FormData): Promise<EstadoDaImportacao> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return { ok: false, texto: "Sem permissão para isto no DP." };
  const r = await trabalhadoresDoFormulario(a, fd);
  if ("erro" in r) return { ok: false, texto: r.erro };
  return { ok: true, etapa: "previa", previa: await previaDaImportacao(a.tenantId, r.companyId, r.trabalhadores), problemas: r.problemas };
}

export async function importarDoEsocialAction(_: EstadoDaImportacao, fd: FormData): Promise<EstadoDaImportacao> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return { ok: false, texto: "Sem permissão para isto no DP." };
  const r = await trabalhadoresDoFormulario(a, fd);
  if ("erro" in r) return { ok: false, texto: r.erro };
  const resultado = await gravarImportacao(a.tenantId, r.companyId, r.trabalhadores, {
    incluirDesligados: marcado(fd, "incluirDesligados"),
    atualizarExistentes: marcado(fd, "atualizarExistentes"),
    ignorar: new Set(fd.getAll("ignorar").map(String)),
  });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.colaboradores_importados",
    entityType: "Company",
    entityId: r.companyId,
    metadata: { ...resultado, fora: resultado.fora.length, arquivos: fd.getAll("arquivo").map((f) => (typeof f === "string" ? f : f.name)) },
  });
  revalidatePath("/dp/colaboradores");
  const partes = [
    `${resultado.criadas} colaborador(es) novo(s)`,
    `${resultado.atualizadas} atualizado(s)`,
    `${resultado.contratos} contrato(s) criado(s)`,
    `${resultado.dependentes} dependente(s)`,
  ];
  return { ok: true, etapa: "feita", texto: `Importado: ${partes.join(", ")}.${resultado.fora.length ? ` ${resultado.fora.length} ficaram de fora.` : ""}`, resultado };
}

// ─── Buscar colaboradores no eSocial por CPF e admissão (13/11/2026, funcionalidade-671) ─

export type BuscaNaTela = { id: string; itens: ItemDaBusca[]; usadosHoje: number; bloqueadaHoje: boolean };
export type EstadoDaBusca = { ok: false; texto: string } | { ok: true; busca: BuscaNaTela | null; erros: string[] };

/** Os acessos ao eSocial que a empresa já usou hoje, somando todas as buscas dela. */
async function usadosHojeNaEmpresa(tenantId: string, companyId: string): Promise<number> {
  const dia = hojeEmBrasilia();
  const buscas = await getPrisma().dp2BuscaEsocial.findMany({
    where: { tenantId, companyId, updatedAt: { gte: new Date(Date.now() - 2 * 86_400_000) } },
    select: { acessos: true },
  });
  return buscas.reduce((s, b) => s + acessosDoDia(b.acessos, dia), 0);
}

async function buscaNaTela(tenantId: string, companyId: string, id?: string): Promise<BuscaNaTela | null> {
  const b = await getPrisma().dp2BuscaEsocial.findFirst({
    where: id ? { id, tenantId, companyId } : { tenantId, companyId, concluida: false },
    orderBy: { createdAt: "desc" },
  });
  if (!b) return null;
  return { id: b.id, itens: lerItens(b.itens), usadosHoje: await usadosHojeNaEmpresa(tenantId, companyId), bloqueadaHoje: consultaBloqueadaHoje() };
}

async function acessoABusca(companyId: string): Promise<{ erro: string } | { a: Acesso }> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return { erro: "Sem permissão para isto no DP." };
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return { erro: recusa };
  return { a };
}

export async function abrirBuscaEsocialAction(companyId: string): Promise<EstadoDaBusca> {
  const r = await acessoABusca(companyId);
  if ("erro" in r) return { ok: false, texto: r.erro };
  return { ok: true, busca: await buscaNaTela(r.a.tenantId, companyId), erros: [] };
}

/** Cria a busca com a lista colada; havendo uma em aberto, junta os CPFs novos nela. */
export async function criarBuscaEsocialAction(companyId: string, texto: string): Promise<EstadoDaBusca> {
  const r = await acessoABusca(companyId);
  if ("erro" in r) return { ok: false, texto: r.erro };
  const { itens, erros } = lerListaDeCpfs(texto);
  if (itens.length === 0) return { ok: false, texto: erros.length ? erros.join(" ") : "Cole ao menos um CPF com a data de admissão." };
  const prisma = getPrisma();
  const aberta = await prisma.dp2BuscaEsocial.findFirst({ where: { tenantId: r.a.tenantId, companyId, concluida: false }, orderBy: { createdAt: "desc" } });
  let id: string;
  if (aberta) {
    const ja = lerItens(aberta.itens);
    const novos = itens.filter((i) => !ja.some((x) => x.cpf === i.cpf));
    await prisma.dp2BuscaEsocial.update({ where: { id: aberta.id }, data: { itens: [...ja, ...novos] } });
    id = aberta.id;
  } else {
    id = (await prisma.dp2BuscaEsocial.create({ data: { tenantId: r.a.tenantId, companyId, itens, acessos: {}, criadaPorId: r.a.userId }, select: { id: true } })).id;
  }
  return { ok: true, busca: await buscaNaTela(r.a.tenantId, companyId, id), erros };
}

/**
 * Guarda um acesso ao eSocial antes de o Assinador chamar: recusa do dia 1 ao
 * 7 e depois do 10º acesso do dia da empresa. Conta mesmo se a chamada falhar,
 * como o eSocial conta.
 */
export async function reservarAcessoEsocialAction(companyId: string, buscaId: string): Promise<{ ok: true; livres: number } | { ok: false; texto: string }> {
  const r = await acessoABusca(companyId);
  if ("erro" in r) return { ok: false, texto: r.erro };
  if (consultaBloqueadaHoje()) return { ok: false, texto: "O eSocial não aceita consultas do dia 1 ao 7 de cada mês. A busca continua a partir do dia 8." };
  const usados = await usadosHojeNaEmpresa(r.a.tenantId, companyId);
  if (usados >= LIMITE_DE_ACESSOS_POR_DIA) {
    return { ok: false, texto: `A empresa já usou os ${LIMITE_DE_ACESSOS_POR_DIA} acessos ao eSocial de hoje. A busca continua amanhã de onde parou.` };
  }
  const prisma = getPrisma();
  const b = await prisma.dp2BuscaEsocial.findFirst({ where: { id: buscaId, tenantId: r.a.tenantId, companyId }, select: { acessos: true } });
  if (!b) return { ok: false, texto: "Busca não encontrada." };
  const dia = hojeEmBrasilia();
  await prisma.dp2BuscaEsocial.update({
    where: { id: buscaId },
    data: { acessos: { ...((b.acessos ?? {}) as Record<string, number>), [dia]: acessosDoDia(b.acessos, dia) + 1 } },
  });
  return { ok: true, livres: acessosLivres(usados + 1) };
}

/** O que a consulta ou o download devolveu, para cada CPF. */
export async function registrarResultadoEsocialAction(
  companyId: string,
  buscaId: string,
  resultados: { cpf: string; situacao: SituacaoDaBusca; ids?: string[]; mensagem?: string | null }[]
): Promise<EstadoDaBusca> {
  const r = await acessoABusca(companyId);
  if ("erro" in r) return { ok: false, texto: r.erro };
  const prisma = getPrisma();
  const b = await prisma.dp2BuscaEsocial.findFirst({ where: { id: buscaId, tenantId: r.a.tenantId, companyId } });
  if (!b) return { ok: false, texto: "Busca não encontrada." };
  const itens = lerItens(b.itens).map((it) => {
    const novo = resultados.find((x) => x.cpf === it.cpf);
    if (!novo) return it;
    return { ...it, situacao: novo.situacao, ids: novo.ids ?? it.ids, mensagem: novo.mensagem?.slice(0, 300) ?? null };
  });
  const concluida = itens.every((i) => i.situacao === "BAIXADO" || i.situacao === "NAO_ENCONTRADO");
  await prisma.dp2BuscaEsocial.update({ where: { id: buscaId }, data: { itens, concluida } });
  if (concluida) {
    await logAudit({
      tenantId: r.a.tenantId,
      userId: r.a.userId,
      action: "folha.busca_esocial_concluida",
      entityType: "Company",
      entityId: companyId,
      metadata: { pessoas: itens.length, baixadas: itens.filter((i) => i.situacao === "BAIXADO").length },
    });
  }
  return { ok: true, busca: await buscaNaTela(r.a.tenantId, companyId, buscaId), erros: [] };
}

/** Recomeça um CPF (data errada, por exemplo): volta a pendente com a nova data. */
export async function corrigirItemDaBuscaAction(companyId: string, buscaId: string, cpf: string, admissao: string): Promise<EstadoDaBusca> {
  const r = await acessoABusca(companyId);
  if ("erro" in r) return { ok: false, texto: r.erro };
  const lido = lerListaDeCpfs(`${cpf};${admissao}`);
  if (lido.itens.length === 0) return { ok: false, texto: lido.erros.join(" ") || "Data inválida." };
  const prisma = getPrisma();
  const b = await prisma.dp2BuscaEsocial.findFirst({ where: { id: buscaId, tenantId: r.a.tenantId, companyId } });
  if (!b) return { ok: false, texto: "Busca não encontrada." };
  const itens = lerItens(b.itens).map((it) => (it.cpf === lido.itens[0].cpf ? lido.itens[0] : it));
  await prisma.dp2BuscaEsocial.update({ where: { id: buscaId }, data: { itens, concluida: false } });
  return { ok: true, busca: await buscaNaTela(r.a.tenantId, companyId, buscaId), erros: [] };
}

// ─── Novo colaborador direto no DP 2 (13/11/2026, funcionalidade-671) ────────

/**
 * Cadastra a pessoa e o contrato do DP 2 de uma vez, sem passar pelo setor
 * Recrutamento. CPF já cadastrado no escritório não é duplicado: se for desta
 * empresa, o DP usa o Editar; se for de outra, avisa onde está.
 */
export async function criarColaboradorDp2Action(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);

  const nome = texto(fd, "novo_nome").replace(/\s+/g, " ");
  const cpf = texto(fd, "novo_cpf").replace(/\D/g, "");
  const admissao = texto(fd, "novo_admissao");
  const nascimento = texto(fd, "novo_nascimento");
  if (nome.length < 3) return erro("Informe o nome completo.");
  if (!cpfValido(cpf)) return erro("CPF inválido.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(admissao)) return erro("Informe a data de admissão.");
  const salarioBase = lerNumero(texto(fd, "salarioBase"));
  if (!salarioValido(salarioBase, texto(fd, "categoria"))) return erro(SALARIO_OBRIGATORIO);
  const banco = texto(fd, "bancoCodigo").replace(/\D/g, "");
  if (banco && banco.length !== 3) return erro("O banco é o código de 3 dígitos (ex.: 341).");
  // As rubricas fixas são conferidas antes de criar a pessoa, para não sobrar cadastro sem contrato.
  const fixas = await rubricasFixasDoFormulario(a.tenantId, fd);
  if (!fixas.ok) return erro(fixas.erro);

  const prisma = getPrisma();
  const existente = await prisma.person.findFirst({
    where: { tenantId: a.tenantId, cpf: { in: [cpf, formatCpf(cpf)] } },
    select: { id: true, name: true, currentCompanyId: true, currentCompany: { select: { name: true, displayName: true } } },
  });
  if (existente) {
    if (existente.currentCompanyId === companyId) return erro(`${existente.name} já está cadastrado nesta empresa: use o Editar na lista.`);
    const onde = existente.currentCompany?.displayName || existente.currentCompany?.name;
    return erro(`Este CPF já é de ${existente.name}${onde ? `, cadastrado em ${onde}` : ""}. Transfira a pessoa no cadastro antes de criar o contrato aqui.`);
  }

  const data = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00Z`) : null);
  const nomeDoCargo = texto(fd, "novo_cargo").slice(0, 120);
  const pessoa = await comNovaTentativa(() =>
    prisma.$transaction(async (tx) => {
      const cargo = nomeDoCargo
        ? ((await tx.cargo.findFirst({ where: { companyId, name: nomeDoCargo }, select: { id: true } })) ??
          (await tx.cargo.create({ data: { tenantId: a.tenantId, companyId, name: nomeDoCargo }, select: { id: true } })))
        : null;
      return tx.person.create({
        data: {
          tenantId: a.tenantId,
          number: await proximoNumero(tx, "pessoa", a.tenantId),
          name: nome,
          cpf: formatCpf(cpf),
          birthDate: data(nascimento),
          admissionDate: data(admissao),
          email: texto(fd, "novo_email") || null,
          phone: texto(fd, "novo_telefone") || null,
          type: PersonType.COLABORADOR,
          // A equipe é o quadro da empresa do escritório (etapa 4 do DP único).
          isInternal: (await empresasDoEscritorio(a.tenantId)).includes(companyId),
          currentCompanyId: companyId,
          employmentStatus: PersonEmploymentStatus.ATIVO,
          currentSalary: salarioBase,
          ...(cargo ? { cargoId: cargo.id } : {}),
        },
        select: { id: true, name: true },
      });
    })
  );
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "person.create", entityType: "Person", entityId: pessoa.id, metadata: { name: pessoa.name, origem: "dp2" } });

  // O contrato pelo mesmo caminho do Editar (mesmas regras e a mesma Auditoria).
  fd.set("personId", pessoa.id);
  const contrato = await salvarVinculoAction(null, fd);
  if (!contrato?.ok) return erro(`${pessoa.name} foi cadastrado, mas o contrato não: ${contrato?.texto ?? "erro desconhecido"}. Abra pelo Editar e corrija.`);
  revalidatePath("/dp/colaboradores");
  return { ok: true, texto: `${pessoa.name} cadastrado, com o contrato.` };
}

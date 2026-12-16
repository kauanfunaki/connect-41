"use server";

// As ações novas das férias (17/12/2026, FUN-1276): os documentos nos Arquivos,
// o planejamento e as férias coletivas e em grupo. Gravar e excluir as férias
// de uma pessoa continuam em actions.ts.

import { revalidatePath } from "next/cache";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import { logAudit } from "@/lib/audit";
import { hojeIso } from "@/lib/datas/calendario";
import { acesso, empresaDoEscritorio, erro, marcado, revalidarCompetencia, semAcesso, texto } from "@/lib/dp2/acoesComuns";
import { documentoDasFerias, guardarDocumentos } from "@/lib/dp2/documentosDeFeriasERescisao";
import { lerInteiro } from "@/lib/dp2/entrada";
import { lerTipoDoGrupo, recusaDoGrupo } from "@/lib/dp2/feriasEmGrupo";
import { gravarFeriasDaPessoa, previaDoGrupo } from "@/lib/dp2/feriasServidor";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";
import { salarioRestritoNoModulo } from "@/lib/dp2/salarioRestritoServidor";
import { colaboradoresDaEmpresa, periodosDaPessoa } from "@/lib/dp2/servidor";
import { getPrisma } from "@/lib/prisma";

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
/** Um grupo maior que isto passa do tempo de uma ação: divida por setor. */
const LIMITE_DO_GRUPO = 100;

/** Guarda o aviso e o recibo destas férias em Arquivos › Departamento Pessoal. */
export async function guardarDocumentosDasFeriasAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_ferias", "agir");
  if (!a) return semAcesso("dp2_ferias", "agir");
  const f = await getPrisma().dp2Ferias.findFirst({ where: { id: texto(fd, "feriasId"), tenantId: a.tenantId }, select: { id: true, companyId: true } });
  if (!f) return erro("Férias não encontradas.");
  const recusa = await empresaDoEscritorio(a, f.companyId);
  if (recusa) return erro(recusa);
  const restrito = await salarioRestritoNoModulo(a.ctx, "dp2_ferias", f.companyId);
  if (restrito) return erro(TEXTO_DO_SALARIO_RESTRITO[restrito]);
  const docs = [await documentoDasFerias(a.tenantId, f.id, "AVISO"), await documentoDasFerias(a.tenantId, f.id, "RECIBO")];
  const prontos = docs.flatMap((d) => (d.ok ? [d] : []));
  const recusado = docs.find((d) => !d.ok);
  if (recusado && !recusado.ok) return erro(recusado.erro);
  const g = await guardarDocumentos(a, f.companyId, prontos);
  if (!g.ok) return erro(g.erro);
  for (const x of g.arquivos) await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.documento_guardado", entityType: "Company", entityId: f.companyId, metadata: { tipo: "FERIAS", arquivo: x.id, nome: x.nome } });
  revalidatePath("/arquivos");
  const faltas = [...new Set(prontos.flatMap((d) => d.faltas))];
  return { ok: true, texto: `Aviso e recibo guardados em Arquivos › Departamento Pessoal.${faltas.length ? ` Confira: ${faltas.join("; ")}.` : ""}` };
}

/** Planeja (ou muda o plano de) um período aquisitivo. Não calcula nem lança nada. */
export async function planejarFeriasAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_ferias", "agir");
  if (!a) return semAcesso("dp2_ferias", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const pessoa = (await colaboradoresDaEmpresa(a.tenantId, companyId)).find((p) => p.id === texto(fd, "personId"));
  if (!pessoa?.dp2Vinculo || pessoa.dismissalDate) return erro("Escolha um empregado ativo com contrato no DP.");
  const inicioPrevisto = texto(fd, "inicioPrevisto");
  if (!DATA_ISO.test(inicioPrevisto)) return erro("Informe o início previsto.");
  const dias = lerInteiro(texto(fd, "dias")) ?? 0;
  const abono = lerInteiro(texto(fd, "abono")) ?? 0;
  const periodo = (await periodosDaPessoa(a.tenantId, pessoa)).find((p) => p.inicio === texto(fd, "aquisitivoInicio"));
  if (!periodo) return erro("O período aquisitivo mudou: abra o planejamento de novo.");
  if (inicioPrevisto <= periodo.fim) return erro(`O período termina em ${periodo.fim.split("-").reverse().join("/")}: as férias começam depois dele.`);
  if (dias < 5) return erro("As férias precisam ter ao menos 5 dias corridos (CLT art. 134, § 1º).");
  if (abono < 0 || abono > Math.floor(periodo.direito / 3)) return erro(`O abono vai até 1/3 do direito: no máximo ${Math.floor(periodo.direito / 3)} dias.`);
  if (dias + abono > periodo.saldo) return erro(`O período tem ${periodo.saldo} dias de saldo, e o plano soma ${dias + abono}.`);
  const dados = { inicioPrevisto: dia(inicioPrevisto), dias, abono, observacao: texto(fd, "observacao").slice(0, 300) || null };
  await getPrisma().dp2PlanoDeFerias.upsert({
    where: { personId_aquisitivoInicio: { personId: pessoa.id, aquisitivoInicio: dia(periodo.inicio) } },
    create: { tenantId: a.tenantId, companyId, personId: pessoa.id, aquisitivoInicio: dia(periodo.inicio), criadoPorId: a.userId, ...dados },
    update: { companyId, ...dados },
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.ferias_planejadas", entityType: "Person", entityId: pessoa.id, metadata: { pessoa: pessoa.name, aquisitivo: periodo.inicio, inicio: inicioPrevisto, dias, abono } });
  revalidatePath("/dp/ferias");
  return { ok: true, texto: `Férias de ${pessoa.name} planejadas para ${inicioPrevisto.split("-").reverse().join("/")}. Para gerar o recibo, use "Programar férias".` };
}

export async function excluirPlanoDeFeriasAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_ferias", "agir");
  if (!a) return semAcesso("dp2_ferias", "agir");
  const prisma = getPrisma();
  const plano = await prisma.dp2PlanoDeFerias.findFirst({ where: { id: texto(fd, "planoId"), tenantId: a.tenantId }, include: { person: { select: { name: true } } } });
  if (!plano) return erro("Planejamento não encontrado.");
  const recusa = await empresaDoEscritorio(a, plano.companyId);
  if (recusa) return erro(recusa);
  await prisma.dp2PlanoDeFerias.delete({ where: { id: plano.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.plano_de_ferias_excluido", entityType: "Person", entityId: plano.personId, metadata: { pessoa: plano.person.name, aquisitivo: plano.aquisitivoInicio.toISOString().slice(0, 10) } });
  revalidatePath("/dp/ferias");
  return { ok: true, texto: `Planejamento de ${plano.person.name} excluído.` };
}

/**
 * Grava as férias coletivas (CLT arts. 139 a 141) ou de um grupo: refaz a
 * prévia no servidor e grava uma a uma. Quem não pode entrar fica de fora, com
 * o motivo; o que gravou fica gravado.
 */
export async function gravarFeriasEmGrupoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_ferias", "agir");
  if (!a) return semAcesso("dp2_ferias", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const restrito = await salarioRestritoNoModulo(a.ctx, "dp2_ferias", companyId);
  if (restrito) return erro(TEXTO_DO_SALARIO_RESTRITO[restrito]);
  const tipo = lerTipoDoGrupo(texto(fd, "tipo"));
  const inicio = texto(fd, "inicio");
  const dias = lerInteiro(texto(fd, "dias")) ?? 0;
  const barrado = recusaDoGrupo({ tipo, inicio, dias });
  if (barrado) return erro(barrado);
  const dataPagamento = texto(fd, "dataPagamento");
  if (!DATA_ISO.test(dataPagamento)) return erro("Informe a data do pagamento.");
  const dataAviso = DATA_ISO.test(texto(fd, "dataAviso")) ? texto(fd, "dataAviso") : hojeIso();
  const ids = new Set(fd.getAll("pessoas").map(String));
  if (ids.size === 0) return erro("Escolha os colaboradores.");
  if (ids.size > LIMITE_DO_GRUPO) return erro(`Até ${LIMITE_DO_GRUPO} colaboradores por vez: divida por setor, com as mesmas datas.`);
  const pessoas = (await colaboradoresDaEmpresa(a.tenantId, companyId)).filter((p) => ids.has(p.id));
  const previa = await previaDoGrupo(a.tenantId, companyId, pessoas, { tipo, inicio, dias, dataPagamento });
  const gravadas: string[] = [];
  const folhas = new Set<string>();
  const fora: string[] = [];
  for (const linha of previa) {
    if (!linha.linha) {
      fora.push(`${linha.nome} (${linha.motivo})`);
      continue;
    }
    const r = await gravarFeriasDaPessoa(a, companyId, pessoas.find((p) => p.id === linha.personId)!, {
      inicio,
      dias: linha.linha.dias,
      abono: 0,
      faltas: linha.faltas,
      dataPagamento,
      comDecimo: false,
      direitoProporcional: linha.linha.proporcional,
      aquisitivoInicio: linha.linha.aquisitivoInicio,
      aquisitivoFim: linha.linha.aquisitivoFim,
      dataAviso,
      coletiva: tipo === "COLETIVAS",
    });
    if (!r.ok) {
      fora.push(`${linha.nome} (${r.erro})`);
      continue;
    }
    gravadas.push(r.id);
    for (const f of r.folhas) folhas.add(f.id);
  }
  for (const id of folhas) revalidarCompetencia(id);
  revalidatePath("/dp/ferias");
  if (gravadas.length === 0) return erro(`Nenhuma férias gravada. ${fora.join("; ")}.`);
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.ferias_em_grupo", entityType: "Company", entityId: companyId, metadata: { tipo, inicio, dias, gravadas: gravadas.length, fora: fora.length } });

  let documentos = "";
  if (marcado(fd, "guardar")) {
    let guardados = 0;
    let falha: string | null = null;
    for (const id of gravadas) {
      const docs = [await documentoDasFerias(a.tenantId, id, "AVISO"), await documentoDasFerias(a.tenantId, id, "RECIBO")].flatMap((d) => (d.ok ? [d] : []));
      const g = await guardarDocumentos(a, companyId, docs);
      if (!g.ok) {
        falha = g.erro;
        break;
      }
      guardados += g.arquivos.length;
    }
    if (guardados) await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.documento_guardado", entityType: "Company", entityId: companyId, metadata: { tipo: "FERIAS_EM_GRUPO", quantidade: guardados } });
    revalidatePath("/arquivos");
    documentos = falha ? ` Os documentos pararam em ${guardados}: ${falha}` : ` ${guardados} documentos guardados em Arquivos › Departamento Pessoal.`;
  }
  return { ok: true, texto: `${gravadas.length === 1 ? "1 férias gravada" : `${gravadas.length} férias gravadas`}.${fora.length ? ` Ficaram de fora: ${fora.join("; ")}.` : ""}${documentos}` };
}

"use server";

// Empréstimo consignado (01/12/2026, funcionalidade-750): o contrato do
// colaborador. As regras estão em src/lib/dp2/consignado.ts.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import { acesso, empresaDoEscritorio, erro, semAcesso, texto } from "@/lib/dp2/acoesComuns";
import { lerNumero } from "@/lib/dp2/entrada";
import { lerContrato } from "@/lib/dp2/consignado";
import { lerJsonDoCreditoDoTrabalhador, lerTabelaDoCreditoDoTrabalhador, preverConsignados, type LeituraDoArquivo, type PreviaDoConsignado } from "@/lib/dp2/creditoDoTrabalhador";
import { LIMITE_DO_ARQUIVO, tabelaDoArquivo } from "@/lib/dp2/importacaoPorPlanilhaArquivo";
import { tabelaDoTexto } from "@/lib/dp2/importacaoPorPlanilha";

/** Cadastra o contrato do consignado de um colaborador da empresa. */
export async function cadastrarConsignadoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const prisma = getPrisma();
  const pessoa = await prisma.person.findFirst({ where: { id: texto(fd, "personId"), tenantId: a.tenantId, currentCompanyId: companyId, dp2Vinculo: { isNot: null } }, select: { id: true, name: true } });
  if (!pessoa) return erro("Escolha um colaborador da empresa com contrato no DP.");
  const lido = lerContrato({
    instituicao: texto(fd, "instituicao"),
    nomeDaInstituicao: texto(fd, "nomeDaInstituicao"),
    contrato: texto(fd, "contrato"),
    valorParcela: lerNumero(texto(fd, "valorParcela")),
    parcelas: lerNumero(texto(fd, "parcelas")),
    primeira: texto(fd, "primeira"),
  });
  if (!lido.ok) return erro(lido.erro);
  const c = lido.contrato;
  if (await prisma.dp2Consignado.findFirst({ where: { tenantId: a.tenantId, personId: pessoa.id, contrato: c.contrato }, select: { id: true } })) {
    return erro(`O contrato ${c.contrato} já está cadastrado para ${pessoa.name}.`);
  }
  const criado = await prisma.dp2Consignado.create({ data: { tenantId: a.tenantId, companyId, personId: pessoa.id, ...c, criadoPorId: a.userId }, select: { id: true } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.consignado_cadastrado",
    entityType: "Dp2Consignado",
    entityId: criado.id,
    metadata: { nome: pessoa.name, instituicao: c.instituicao, contrato: c.contrato, valorParcela: c.valorParcela, parcelas: c.parcelas, primeira: c.primeira },
  });
  revalidatePath("/dp2/colaboradores");
  return { ok: true, texto: `Contrato ${c.contrato} de ${pessoa.name} cadastrado: ${c.parcelas} parcela(s) a partir de ${c.primeira.split("-").reverse().join("/")}. Recalcule as competências abertas desses meses.` };
}

/** Encerra (quitado ou cancelado) ou exclui o contrato. */
export async function encerrarConsignadoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const prisma = getPrisma();
  const c = await prisma.dp2Consignado.findFirst({ where: { id: texto(fd, "consignadoId"), tenantId: a.tenantId }, include: { person: { select: { name: true } } } });
  if (!c) return erro("Contrato não encontrado.");
  const recusa = await empresaDoEscritorio(a, c.companyId);
  if (recusa) return erro(recusa);
  const excluir = texto(fd, "como") === "excluir";
  if (excluir) await prisma.dp2Consignado.delete({ where: { id: c.id } });
  else await prisma.dp2Consignado.update({ where: { id: c.id }, data: { encerrado: true } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: excluir ? "folha.consignado_excluido" : "folha.consignado_encerrado",
    entityType: "Dp2Consignado",
    entityId: c.id,
    metadata: { nome: c.person.name, instituicao: c.instituicao, contrato: c.contrato },
  });
  revalidatePath("/dp2/colaboradores");
  return { ok: true, texto: excluir ? `Contrato ${c.contrato} excluído.` : `Contrato ${c.contrato} encerrado: não desconta mais.` };
}

// ─── Importação pelo arquivo do Crédito do Trabalhador (funcionalidade-911) ──

export type EstadoDaImportacaoDoConsignado = { ok: boolean; texto: string; previa?: PreviaDoConsignado; gravado?: boolean } | null;

/** O arquivo enviado (JSON, CSV ou Excel) ou o texto colado, lido pelo leiaute do Crédito do Trabalhador. */
async function leituraDoFormulario(fd: FormData): Promise<LeituraDoArquivo> {
  const arquivo = fd.get("arquivo");
  if (arquivo instanceof File && arquivo.size > 0) {
    if (arquivo.size > LIMITE_DO_ARQUIVO) return { ok: false, erro: "Arquivo acima de 5 MB." };
    const nome = arquivo.name.toLowerCase();
    const bytes = Buffer.from(await arquivo.arrayBuffer());
    if (nome.endsWith(".json")) return lerJsonDoCreditoDoTrabalhador(new TextDecoder("utf-8").decode(bytes));
    if (nome.endsWith(".xls")) return { ok: false, erro: "O XLS antigo não é lido: baixe o arquivo em CSV ou JSON no Emprega Brasil." };
    const tabela = await tabelaDoArquivo(arquivo.name, bytes);
    return typeof tabela === "string" ? { ok: false, erro: tabela } : lerTabelaDoCreditoDoTrabalhador(tabela);
  }
  const colado = texto(fd, "texto");
  if (!colado) return { ok: false, erro: "Escolha o arquivo do Crédito do Trabalhador ou cole o conteúdo dele." };
  return /^[[{]/.test(colado) ? lerJsonDoCreditoDoTrabalhador(colado) : lerTabelaDoCreditoDoTrabalhador(tabelaDoTexto(colado));
}

const contagem = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);

/**
 * Importa os contratos do consignado da empresa pelo arquivo que o Portal
 * Emprega Brasil gera por competência: primeiro a prévia (o que casou por CPF,
 * o que é novo, o que muda, o que ficou sem par e os contratos que não vieram),
 * e só grava no "Gravar". Não duplica: o contrato é o mesmo pelo colaborador e
 * pelo número. As regras estão em src/lib/dp2/creditoDoTrabalhador.ts.
 */
export async function importarConsignadosAction(_: EstadoDaImportacaoDoConsignado, fd: FormData): Promise<EstadoDaImportacaoDoConsignado> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const leitura = await leituraDoFormulario(fd);
  if (!leitura.ok) return erro(leitura.erro);
  const informada = /^\d{4}-\d{2}$/.test(texto(fd, "competencia")) ? texto(fd, "competencia") : null;
  const prisma = getPrisma();
  const [pessoas, contratos] = await Promise.all([
    prisma.person.findMany({ where: { tenantId: a.tenantId, currentCompanyId: companyId, dp2Vinculo: { isNot: null } }, select: { id: true, name: true, cpf: true } }),
    prisma.dp2Consignado.findMany({ where: { tenantId: a.tenantId, companyId } }),
  ]);
  const existentes = contratos.map((c) => ({
    id: c.id,
    personId: c.personId,
    instituicao: c.instituicao,
    nomeDaInstituicao: c.nomeDaInstituicao,
    contrato: c.contrato,
    valorParcela: Number(c.valorParcela),
    parcelas: c.parcelas,
    primeira: c.primeira,
    encerrado: c.encerrado,
  }));
  const previa = preverConsignados(leitura, pessoas.map((p) => ({ id: p.id, nome: p.name, cpf: p.cpf })), existentes, informada);
  const conta = (acao: string) => previa.linhas.filter((l) => l.acao === acao).length;
  const novos = conta("CRIAR"),
    mudam = conta("ATUALIZAR"),
    iguais = conta("IGUAL"),
    semPar = conta("SEM_PAR"),
    problemas = conta("PROBLEMA");

  if (texto(fd, "modo") !== "gravar") {
    const resumo = [
      novos && contagem(novos, "novo", "novos"),
      mudam && `${mudam} a atualizar`,
      iguais && contagem(iguais, "já igual", "já iguais"),
      semPar && contagem(semPar, "sem colaborador", "sem colaborador"),
      problemas && contagem(problemas, "com problema", "com problema"),
      previa.ausentes.length && contagem(previa.ausentes.length, "não veio no arquivo", "não vieram no arquivo"),
    ]
      .filter(Boolean)
      .join(", ");
    const comp = previa.competencia ? ` da competência ${previa.competencia.split("-").reverse().join("/")}` : "";
    return { ok: true, texto: `Prévia${comp}: ${resumo || "nada a importar"}.`, previa };
  }

  // Regra a confirmar (encerrarQuemNaoVeio): encerra o que não veio, menos o marcado para manter.
  const manter = new Set(fd.getAll("manter").map(String));
  const aEncerrar = previa.regras.encerrarQuemNaoVeio ? previa.ausentes.filter((x) => !manter.has(x.existenteId)) : [];
  const aGravar = previa.linhas.filter((l) => l.acao === "CRIAR" || l.acao === "ATUALIZAR");
  if (aGravar.length === 0 && aEncerrar.length === 0) return erro("Nada a gravar: nenhum contrato novo, nenhuma mudança e nenhum a encerrar.");
  await prisma.$transaction(async (tx) => {
    for (const l of aGravar) {
      const dados = { instituicao: l.instituicao, nomeDaInstituicao: l.nomeDaInstituicao, valorParcela: l.valorParcela!, parcelas: l.parcelas!, primeira: l.primeira!, encerrado: false };
      if (l.acao === "CRIAR") await tx.dp2Consignado.create({ data: { tenantId: a.tenantId, companyId, personId: l.personId!, contrato: l.contrato, ...dados, criadoPorId: a.userId } });
      // Regra a confirmar (parcelaDiferenteAtualiza): sem ela, só volta a descontar o que estava encerrado.
      else await tx.dp2Consignado.update({ where: { id: l.existenteId! }, data: previa.regras.parcelaDiferenteAtualiza ? dados : { encerrado: false } });
    }
    if (aEncerrar.length) {
      await tx.dp2Consignado.updateMany({ where: { tenantId: a.tenantId, companyId, id: { in: aEncerrar.map((x) => x.existenteId) } }, data: { encerrado: true } });
    }
  });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.consignado_importado",
    entityType: "Company",
    entityId: companyId,
    metadata: {
      competencia: previa.competencia,
      criados: aGravar.filter((l) => l.acao === "CRIAR").map((l) => l.contrato),
      atualizados: aGravar.filter((l) => l.acao === "ATUALIZAR").map((l) => l.contrato),
      encerrados: aEncerrar.map((x) => x.contrato),
      semPar,
    },
  });
  revalidatePath("/dp2/colaboradores");
  const feito = [
    novos && contagem(novos, "contrato cadastrado", "contratos cadastrados"),
    mudam && contagem(mudam, "atualizado", "atualizados"),
    aEncerrar.length && contagem(aEncerrar.length, "encerrado", "encerrados"),
  ]
    .filter(Boolean)
    .join(", ");
  return { ok: true, texto: `Importado: ${feito}. Recalcule as competências abertas.`, gravado: true };
}

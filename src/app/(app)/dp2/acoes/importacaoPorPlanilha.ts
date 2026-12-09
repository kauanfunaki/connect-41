"use server";

// Importação por planilha (01/12/2026, funcionalidade-860): os lançamentos da
// competência e os cadastros de colaboradores, com a prévia antes de gravar.
// As regras estão em src/lib/dp2/importacaoPorPlanilha.ts.

import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { formatCpf } from "@/lib/format";
import { acesso, competenciaEditavel, empresaDoEscritorio, erro, revalidarCompetencia, semAcesso, texto } from "@/lib/dp2/acoesComuns";
import { tabelaDoArquivo } from "@/lib/dp2/importacaoPorPlanilhaArquivo";
import { preverCadastros, preverLancamentos, tabelaDoTexto, type LinhaDaPrevia, type LinhaDeCadastro, type Tabela } from "@/lib/dp2/importacaoPorPlanilha";
import type { LancamentoDaRubrica, PapelDaRubrica, TipoDaRubrica } from "@/lib/dp2/rubricas";
import { criarColaboradorDp2Action } from "../actions";
import { revalidatePath } from "next/cache";

export type EstadoDaImportacao = {
  ok: boolean;
  texto: string;
  /** A prévia: as linhas lidas, com o problema de cada uma (nulo = entra). */
  lancamentos?: LinhaDaPrevia[];
  cadastros?: LinhaDeCadastro[];
  /** Gravado: a prévia sai da tela. */
  gravado?: boolean;
} | null;

/** A tabela do arquivo enviado (Excel ou CSV) ou do texto colado. */
async function tabelaDoFormulario(fd: FormData): Promise<Tabela | string> {
  const arquivo = fd.get("arquivo");
  if (arquivo instanceof File && arquivo.size > 0) return tabelaDoArquivo(arquivo.name, Buffer.from(await arquivo.arrayBuffer()));
  const colado = texto(fd, "texto");
  if (!colado) return "Escolha o arquivo ou cole a planilha.";
  return tabelaDoTexto(colado);
}

const ehModo = (fd: FormData) => (texto(fd, "modo") === "gravar" ? "gravar" : "previa");

// ─── Lançamentos da competência ─────────────────────────────────────────────

export async function importarLancamentosAction(_: EstadoDaImportacao, fd: FormData): Promise<EstadoDaImportacao> {
  const a = await acesso("dp2_competencia", "agir");
  if (!a) return semAcesso("dp2_competencia", "agir");
  const competenciaId = texto(fd, "competenciaId");
  const r0 = await competenciaEditavel(a, competenciaId);
  if ("erro" in r0) return erro(r0.erro!);
  const comp = r0.comp;
  if (comp.situacao === "FECHADA") return erro("Competência fechada: reabra para lançar.");
  if (comp.tipo !== "MENSAL") return erro("Lançamentos variáveis são só da folha mensal.");
  const origem = texto(fd, "origem") === "PONTO" ? "PONTO" : "PLANILHA";
  const tabela = await tabelaDoFormulario(fd);
  if (typeof tabela === "string") return erro(tabela);

  const prisma = getPrisma();
  const [rubricas, pessoas] = await Promise.all([
    prisma.dp2Rubrica.findMany({ where: { tenantId: a.tenantId }, select: { id: true, codigo: true, nome: true, tipo: true, papel: true, lancamento: true, ativa: true } }),
    prisma.person.findMany({
      where: { tenantId: a.tenantId, currentCompanyId: comp.companyId, dp2Vinculo: { isNot: null } },
      select: { id: true, name: true, cpf: true, dp2Vinculo: { select: { matricula: true } } },
    }),
  ]);
  const previa = preverLancamentos(
    tabela,
    rubricas.map((r) => ({ ...r, tipo: r.tipo as TipoDaRubrica, papel: r.papel as PapelDaRubrica | null, lancamento: r.lancamento as LancamentoDaRubrica })),
    pessoas.map((p) => ({ id: p.id, nome: p.name, cpf: p.cpf, matricula: p.dp2Vinculo?.matricula ?? null }))
  );
  const problemas = previa.linhas.filter((l) => l.problema).length;
  if (ehModo(fd) === "previa") {
    return {
      ok: previa.eventos.length > 0,
      texto: previa.eventos.length
        ? `${previa.eventos.length} lançamento(s) prontos para gravar${problemas ? `; ${problemas} linha(s) com problema ficam de fora` : ""}. Confira e grave.`
        : "Nenhum lançamento válido na planilha: veja os problemas abaixo.",
      lancamentos: previa.linhas,
    };
  }
  if (previa.eventos.length === 0) return { ok: false, texto: "Nenhum lançamento válido para gravar.", lancamentos: previa.linhas };

  // Não duplica: o lançamento da planilha troca o anterior da mesma origem, pessoa e rubrica.
  await prisma.$transaction([
    ...previa.eventos.map((e) => prisma.dp2Evento.deleteMany({ where: { tenantId: a.tenantId, competenciaId, personId: e.personId, rubricaId: e.rubricaId, origem } })),
    prisma.dp2Evento.createMany({
      data: previa.eventos.map((e) => ({ tenantId: a.tenantId, competenciaId, personId: e.personId, rubricaId: e.rubricaId, quantidade: e.quantidade, valor: e.valor, origem, criadoPorId: a.userId })),
    }),
    ...(comp.situacao === "CALCULADA" ? [prisma.dp2Competencia.update({ where: { id: competenciaId }, data: { situacao: "ABERTA" } })] : []),
  ]);
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.lancamentos_importados",
    entityType: "Dp2Competencia",
    entityId: competenciaId,
    metadata: { origem, formato: previa.formato, lancamentos: previa.eventos.length, linhasComProblema: problemas },
  });
  revalidarCompetencia(competenciaId);
  return { ok: true, texto: `${previa.eventos.length} lançamento(s) gravado(s)${problemas ? `; ${problemas} linha(s) com problema ficaram de fora` : ""}. Calcule a folha de novo.`, gravado: true };
}

// ─── Cadastros de colaboradores ─────────────────────────────────────────────

export async function importarCadastrosAction(_: EstadoDaImportacao, fd: FormData): Promise<EstadoDaImportacao> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const tabela = await tabelaDoFormulario(fd);
  if (typeof tabela === "string") return erro(tabela);

  // O CPF que já existe no escritório não se cadastra de novo (transferir é outra tela).
  const cpfsDaPlanilha = tabela
    .slice(1)
    .flatMap((l) => l)
    .map((c) => c.replace(/\D/g, ""))
    .filter((c) => c.length >= 9 && c.length <= 11)
    .map((c) => c.padStart(11, "0"));
  const existentes = cpfsDaPlanilha.length
    ? await getPrisma().person.findMany({ where: { tenantId: a.tenantId, cpf: { in: [...cpfsDaPlanilha, ...cpfsDaPlanilha.map(formatCpf)] } }, select: { cpf: true, name: true } })
    : [];
  const linhas = preverCadastros(tabela, new Map(existentes.filter((p) => p.cpf).map((p) => [p.cpf!.replace(/\D/g, ""), p.name])));
  const validas = linhas.filter((l) => l.cadastro);
  const problemas = linhas.length - validas.length;
  if (ehModo(fd) === "previa") {
    return {
      ok: validas.length > 0,
      texto: validas.length
        ? `${validas.length} colaborador(es) prontos para cadastrar${problemas ? `; ${problemas} linha(s) com problema ficam de fora` : ""}. Confira e grave.`
        : "Nenhum colaborador válido na planilha: veja os problemas abaixo.",
      cadastros: linhas,
    };
  }
  if (validas.length === 0) return { ok: false, texto: "Nenhum colaborador válido para gravar.", cadastros: linhas };

  // Cada um pelo mesmo caminho do cadastro um a um: a pessoa, o contrato e a auditoria.
  const resultado: LinhaDeCadastro[] = [...linhas.filter((l) => !l.cadastro)];
  let criados = 0;
  for (const l of validas) {
    const c = l.cadastro!;
    const f = new FormData();
    f.set("companyId", companyId);
    f.set("novo_nome", c.nome);
    f.set("novo_cpf", c.cpf);
    f.set("novo_admissao", c.admissao);
    if (c.nascimento) f.set("novo_nascimento", c.nascimento);
    if (c.cargo) f.set("novo_cargo", c.cargo);
    if (c.email) f.set("novo_email", c.email);
    f.set("salarioBase", c.salario.toFixed(2).replace(".", ","));
    f.set("categoria", c.categoria);
    f.set("tipoSalario", c.tipoSalario);
    f.set("horasMensais", String(c.horasMensais));
    f.set("dependentesIrrf", String(c.dependentesIrrf));
    f.set("filhosSalarioFamilia", String(c.filhosSalarioFamilia));
    if (c.matricula) f.set("matricula", c.matricula);
    const r = await criarColaboradorDp2Action(null, f);
    if (r?.ok) criados++;
    else resultado.push({ ...l, cadastro: null, problema: r?.texto ?? "Não cadastrado." });
  }
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.colaboradores_importados",
    entityType: "Company",
    entityId: companyId,
    metadata: { criados, linhasComProblema: resultado.length },
  });
  revalidatePath("/dp2/colaboradores");
  return {
    ok: criados > 0,
    texto: `${criados} colaborador(es) cadastrado(s), com o contrato${resultado.length ? `; ${resultado.length} linha(s) ficaram de fora` : ""}. Complete o contrato de cada um em Editar (horário, banco, eSocial).`,
    cadastros: resultado.length ? resultado.sort((x, y) => x.linha - y.linha) : undefined,
    gravado: true,
  };
}

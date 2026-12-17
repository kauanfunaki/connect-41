"use server";

// As férias, o 13º e o FGTS de antes do DP (17/12/2026, FUN-1274): informar um
// colaborador, colar a lista, conferir e apagar. Entra como "a conferir": só
// vale nos cálculos depois do Conferir, como o saldo inicial das médias.

import { revalidatePath } from "next/cache";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import { logAudit } from "@/lib/audit";
import { hojeIso } from "@/lib/datas/calendario";
import { acesso, empresaDoEscritorio, erro, revalidarCompetencia, semAcesso, texto } from "@/lib/dp2/acoesComuns";
import { lerFeriasAnteriores, lerSaldosAnteriores, type PeriodoAnterior, type PessoaDoHistorico, type SaldosAnteriores } from "@/lib/dp2/historicoAnterior";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";
import { salarioRestritoNoModulo } from "@/lib/dp2/salarioRestritoServidor";
import { colaboradoresDaEmpresa } from "@/lib/dp2/servidor";
import { getPrisma } from "@/lib/prisma";

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
type Quem = NonNullable<Awaited<ReturnType<typeof acesso>>>;

async function entrar(fd: FormData): Promise<{ ok: true; a: Quem; companyId: string } | { ok: false; recusa: EstadoDoDp2 }> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return { ok: false, recusa: await semAcesso("dp2_colaboradores", "agir") };
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return { ok: false, recusa: erro(recusa) };
  const restrito = await salarioRestritoNoModulo(a.ctx, "dp2_colaboradores", companyId);
  if (restrito) return { ok: false, recusa: erro(TEXTO_DO_SALARIO_RESTRITO[restrito]) };
  return { ok: true, a, companyId };
}

const pessoasDa = async (tenantId: string, companyId: string): Promise<PessoaDoHistorico[]> =>
  (await colaboradoresDaEmpresa(tenantId, companyId)).map((p) => ({ id: p.id, nome: p.name, cpf: p.cpf, admissao: p.admissionDate ? p.admissionDate.toISOString().slice(0, 10) : null }));

/** Os períodos trocam os da mesma pessoa e início; nos saldos, o campo em branco não mexe no que já estava. */
async function gravar(a: Quem, companyId: string, periodos: readonly PeriodoAnterior[], saldos: readonly SaldosAnteriores[]) {
  const prisma = getPrisma();
  await prisma.$transaction([
    ...periodos.map((p) => {
      const dados = { aquisitivoFim: dia(p.fim), diasGozados: p.gozados, diasAbonados: p.abonados, faltas: p.faltas, criadoPorId: a.userId };
      return prisma.dp2SaldoInicialFerias.upsert({
        where: { personId_aquisitivoInicio: { personId: p.personId, aquisitivoInicio: dia(p.inicio) } },
        create: { tenantId: a.tenantId, companyId, personId: p.personId, aquisitivoInicio: dia(p.inicio), ...dados },
        update: { ...dados, companyId, conferidoEm: null },
      });
    }),
    ...saldos.map((s) => {
      const dados = {
        ...(s.feriasQuitadasAte ? { feriasQuitadasAte: dia(s.feriasQuitadasAte) } : {}),
        ...(s.decimo ? { decimoAno: s.decimo.ano, decimoAdiantado: s.decimo.valor } : {}),
        ...(s.fgts ? { saldoFgts: s.fgts.saldo, saldoFgtsEm: dia(s.fgts.em) } : {}),
        criadoPorId: a.userId,
      };
      return prisma.dp2SaldoInicialPessoa.upsert({ where: { personId: s.personId }, create: { tenantId: a.tenantId, companyId, personId: s.personId, ...dados }, update: { ...dados, companyId, conferidoEm: null } });
    }),
  ]);
  const pessoas = new Set([...periodos, ...saldos].map((x) => x.personId)).size;
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.historico_anterior_importado", entityType: "Company", entityId: companyId, metadata: { pessoas, periodos: periodos.length, saldos: saldos.length } });
  revalidatePath("/dp/colaboradores");
  return pessoas;
}

/** Quem já tem férias gravadas no DP no mesmo período: somam com as informadas. */
async function avisoDasGravadas(tenantId: string, periodos: readonly PeriodoAnterior[], pessoas: readonly PessoaDoHistorico[]): Promise<string[]> {
  if (!periodos.length) return [];
  const gravadas = await getPrisma().dp2Ferias.findMany({ where: { tenantId, OR: periodos.map((p) => ({ personId: p.personId, aquisitivoInicio: dia(p.inicio) })) }, select: { personId: true } });
  return [...new Set(gravadas.map((g) => g.personId))].map((id) => `${pessoas.find((p) => p.id === id)?.nome}: já há férias gravadas no DP neste período, e elas somam com as informadas. Informe só as de antes.`);
}

const recusaDaLista = (erros: readonly string[]) =>
  erro(`Nada gravado: corrija ${erros.length === 1 ? "a linha" : `as ${erros.length} linhas`} e cole de novo. ${erros.slice(0, 8).join(" ")}${erros.length > 8 ? ` E mais ${erros.length - 8}.` : ""}`);
const aConferir = (pessoas: number, avisos: readonly string[]) => `${pessoas === 1 ? "1 colaborador" : `${pessoas} colaboradores`} a conferir.${avisos.length ? ` Atenção: ${avisos.slice(0, 5).join(" ")}${avisos.length > 5 ? ` E mais ${avisos.length - 5}.` : ""}` : ""}`;

const anoDo13 = (fd: FormData, hoje: string) => {
  const n = Number(texto(fd, "decimoAno") || hoje.slice(0, 4));
  return Number.isInteger(n) && n >= 2000 && n <= Number(hoje.slice(0, 4)) ? n : null;
};

/** Cola a lista do sistema de antes: as férias por período ou os saldos por colaborador. */
export async function importarHistoricoAnteriorAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const x = await entrar(fd);
  if (!x.ok) return x.recusa;
  const colado = texto(fd, "texto");
  if (!colado) return erro("Cole as linhas: uma por colaborador ou por período.");
  const hoje = hojeIso();
  const pessoas = await pessoasDa(x.a.tenantId, x.companyId);
  if (texto(fd, "lista") === "SALDOS") {
    const decimoAno = anoDo13(fd, hoje);
    if (decimoAno === null) return erro("Confira o ano do 13º.");
    const fgtsEm = texto(fd, "fgtsEm") || hoje;
    if (fgtsEm > hoje) return erro("O dia do saldo do FGTS não pode ser no futuro.");
    const lido = lerSaldosAnteriores(colado, pessoas, { decimoAno, fgtsEm, hoje });
    if (lido.erros.length) return recusaDaLista(lido.erros);
    if (!lido.linhas.length) return erro("Nenhuma linha com CPF e valores.");
    return { ok: true, texto: aConferir(await gravar(x.a, x.companyId, [], lido.linhas), lido.avisos) };
  }
  const lido = lerFeriasAnteriores(colado, pessoas);
  if (lido.erros.length) return recusaDaLista(lido.erros);
  if (!lido.linhas.length) return erro("Nenhuma linha com CPF, início, fim e dias gozados.");
  return { ok: true, texto: aConferir(await gravar(x.a, x.companyId, lido.linhas, []), [...lido.avisos, ...(await avisoDasGravadas(x.a.tenantId, lido.linhas, pessoas))]) };
}

/** Informa um colaborador pelos campos da janela: as mesmas regras da lista colada. */
export async function informarHistoricoAnteriorAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const x = await entrar(fd);
  if (!x.ok) return x.recusa;
  const hoje = hojeIso();
  const achada = (await pessoasDa(x.a.tenantId, x.companyId)).find((p) => p.id === texto(fd, "personId"));
  if (!achada) return erro("Escolha o colaborador.");
  // O leitor casa pelo CPF; aqui a pessoa já foi escolhida, e pode não ter CPF na ficha.
  const pessoa = { ...achada, cpf: "00000000000" };
  const semLinha = (erros: readonly string[]) => erro(erros[0].replace(/^Linha \d+: (.)/, (_m, c: string) => c.toUpperCase()));
  const limpo = (campo: string) => texto(fd, campo).replaceAll(";", "");

  const periodos: PeriodoAnterior[] = [];
  const avisos: string[] = [];
  if (limpo("inicio") || limpo("fim") || limpo("gozados") || limpo("abonados") || limpo("faltas")) {
    if (!limpo("inicio") || !limpo("fim")) return erro("No período em aberto, informe o início e o fim.");
    const lido = lerFeriasAnteriores([pessoa.cpf, limpo("inicio"), limpo("fim"), limpo("gozados") || "0", limpo("abonados"), limpo("faltas")].join(";"), [pessoa]);
    if (lido.erros.length) return semLinha(lido.erros);
    periodos.push(...lido.linhas);
    avisos.push(...lido.avisos, ...(await avisoDasGravadas(x.a.tenantId, lido.linhas, [pessoa])));
  }
  const saldos: SaldosAnteriores[] = [];
  if (limpo("quitadasAte") || limpo("decimo") || limpo("fgts")) {
    const decimoAno = anoDo13(fd, hoje);
    if (limpo("decimo") && decimoAno === null) return erro("Confira o ano do 13º.");
    const fgtsEm = texto(fd, "fgtsEm") || hoje;
    if (fgtsEm > hoje) return erro("O dia do saldo do FGTS não pode ser no futuro.");
    const lido = lerSaldosAnteriores([pessoa.cpf, limpo("quitadasAte"), limpo("decimo"), limpo("fgts")].join(";"), [pessoa], { decimoAno: decimoAno ?? Number(hoje.slice(0, 4)), fgtsEm, hoje });
    if (lido.erros.length) return semLinha(lido.erros);
    saldos.push(...lido.linhas);
    avisos.push(...lido.avisos);
  }
  if (!periodos.length && !saldos.length) return erro("Preencha pelo menos um dado: as férias, o 13º ou o FGTS.");
  await gravar(x.a, x.companyId, periodos, saldos);
  return { ok: true, texto: `${achada.nome} a conferir.${avisos.length ? ` Atenção: ${avisos.join(" ")}` : ""}` };
}

/** As folhas do 13º dos anos informados: a calculada volta a aberta, a fechada só é citada. */
async function reabrirDecimos(a: Quem, companyId: string, anos: readonly number[]): Promise<string> {
  if (!anos.length) return "";
  const prisma = getPrisma();
  const folhas = await prisma.dp2Competencia.findMany({ where: { tenantId: a.tenantId, companyId, ano: { in: [...anos] }, tipo: { in: ["DECIMO_1", "DECIMO_2"] } }, select: { id: true, ano: true, situacao: true } });
  const calculadas = folhas.filter((f) => f.situacao === "CALCULADA").map((f) => f.id);
  if (calculadas.length) await prisma.dp2Competencia.updateMany({ where: { tenantId: a.tenantId, id: { in: calculadas } }, data: { situacao: "ABERTA" } });
  for (const f of folhas) revalidarCompetencia(f.id);
  const fechadas = [...new Set(folhas.filter((f) => f.situacao === "FECHADA").map((f) => f.ano))];
  return `${calculadas.length ? " A folha do 13º precisa ser calculada de novo." : ""}${fechadas.length ? ` A folha fechada do 13º de ${fechadas.join(" e ")} não mudou: reabra se precisar refazer.` : ""}`;
}

function revalidar() {
  for (const p of ["/dp/colaboradores", "/dp/ferias", "/dp/rescisoes"]) revalidatePath(p);
}

/** Confere o histórico de uma pessoa (ou de todas da empresa): a partir daí ele vale nos cálculos. */
export async function conferirHistoricoAnteriorAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const x = await entrar(fd);
  if (!x.ok) return x.recusa;
  const { a, companyId } = x;
  const prisma = getPrisma();
  const personId = texto(fd, "personId") || undefined;
  const where = { tenantId: a.tenantId, companyId, personId, conferidoEm: null };
  const [saldos, ferias] = await Promise.all([prisma.dp2SaldoInicialPessoa.findMany({ where, select: { personId: true, decimoAno: true, decimoAdiantado: true } }), prisma.dp2SaldoInicialFerias.findMany({ where, select: { personId: true } })]);
  const pessoas = new Set([...saldos, ...ferias].map((l) => l.personId)).size;
  if (pessoas === 0) return erro("Não há nada a conferir.");
  const agora = new Date();
  await prisma.$transaction([prisma.dp2SaldoInicialPessoa.updateMany({ where, data: { conferidoEm: agora } }), prisma.dp2SaldoInicialFerias.updateMany({ where, data: { conferidoEm: agora } })]);
  const decimos = await reabrirDecimos(a, companyId, [...new Set(saldos.flatMap((s) => (s.decimoAno && s.decimoAdiantado !== null ? [s.decimoAno] : [])))]);
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.historico_anterior_conferido", entityType: personId ? "Person" : "Company", entityId: personId ?? companyId, metadata: { pessoas } });
  revalidar();
  return { ok: true, texto: `${pessoas === 1 ? "1 colaborador conferido" : `${pessoas} colaboradores conferidos`}: já vale nas férias, no 13º e na rescisão.${decimos}` };
}

/** Apaga o histórico de uma pessoa, para informar de novo. */
export async function apagarHistoricoAnteriorAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const x = await entrar(fd);
  if (!x.ok) return x.recusa;
  const { a, companyId } = x;
  const personId = texto(fd, "personId");
  if (!personId) return erro("Escolha o colaborador.");
  const prisma = getPrisma();
  const where = { tenantId: a.tenantId, companyId, personId };
  const saldo = await prisma.dp2SaldoInicialPessoa.findFirst({ where, select: { decimoAno: true, decimoAdiantado: true, conferidoEm: true } });
  const [s, f] = await prisma.$transaction([prisma.dp2SaldoInicialPessoa.deleteMany({ where }), prisma.dp2SaldoInicialFerias.deleteMany({ where })]);
  if (s.count + f.count === 0) return erro("Não há nada a apagar.");
  const decimos = await reabrirDecimos(a, companyId, saldo?.conferidoEm && saldo.decimoAno && saldo.decimoAdiantado !== null ? [saldo.decimoAno] : []);
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.historico_anterior_apagado", entityType: "Person", entityId: personId, metadata: { periodos: f.count, saldos: s.count } });
  revalidar();
  return { ok: true, texto: `Histórico apagado.${decimos}` };
}

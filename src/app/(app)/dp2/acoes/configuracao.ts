"use server";

// Configuração da empresa do DP em abas (09/12/2026, MEL-1280, escolhas CFG1,
// CFG2, CFG3, CAR1 e PER1 da página de opções do DP).
//
// - Cada bloco da aba salva só o seu assunto (CFG2): `salvarBlocoDaConfiguracaoAction`
//   recebe o `bloco` e grava só as colunas dele — o "Salvar configuração" de
//   antes mandava os ~30 campos juntos, e um bloco sozinho apagaria os outros.
// - Os cadastros da empresa ganharam o editar (CFG3): horário, nível, médico,
//   ambiente, EPI, cargo e função. Criar e excluir continuam nas ações de
//   sempre (actions.ts), com as mesmas permissões que estas conferem.
// - O perfil de empresa pode ser renomeado (PER1).

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import { acesso, empresaDoEscritorio, erro, marcado, semAcesso, texto, type Acesso } from "@/lib/dp2/acoesComuns";
import { lerNumero } from "@/lib/dp2/entrada";
import { lerParametrosDoAdiantamento } from "@/lib/dp2/adiantamento";
import { lerArredondamento, lerCprb, lerPagamento, podeCentralizar } from "@/lib/dp2/parametrosDaEmpresa";
import { lerRotina } from "@/lib/dp2/utilitarios";
import { horasDoHorario, lerHorario } from "@/lib/dp2/horarios";
import { lerNivel } from "@/lib/dp2/niveis";
import { lerAmbiente, lerEpi, lerMedico } from "@/lib/dp2/sst";
import { lerCargoOuFuncao, lerCboDoCargo } from "@/lib/dp2/cargosEFuncoes";
import { lerFeriado } from "@/lib/dp2/feriados";
import { lancarHorasExtrasDaEmpresa } from "@/lib/dp/horasExtrasServidor";
import { criarFuncaoAction, salvarCargoDoDp2Action } from "../actions";

const MODULO = "dp2_configuracao";

/** Os blocos das abas e o que a frase de sucesso diz de cada um. */
const BLOCOS = {
  encargos: "Encargos salvos",
  esocial: "FPAS e eSocial salvos",
  parametros: "Parâmetros da folha salvos",
  rotina: "Rotina automática salva",
  pagadora: "Conta pagadora salva",
  adiantamento: "Adiantamento salvo",
  dataDaFolha: "Data da folha salva",
  sindical: "Contribuição sindical salva",
} as const;
type Bloco = keyof typeof BLOCOS;
const ehBloco = (v: string): v is Bloco => v in BLOCOS;

type Dados = Record<string, string | number | boolean | null>;
type Lido = { dados: Dados } | { erro: string };

/** O interruptor da linha de ajuste (CFGF2): o campo escondido "on" quando ligado. */
const ligado = (fd: FormData, k: string) => texto(fd, k) === "on";

/** Lê só os campos do bloco; o que não é dele fica como está no banco. */
async function lerBloco(a: Acesso, companyId: string, bloco: Bloco, fd: FormData): Promise<Lido> {
  const prisma = getPrisma();
  switch (bloco) {
    case "encargos": {
      const convencaoId = texto(fd, "convencaoId") || null;
      if (convencaoId && !(await prisma.dp2Convencao.findFirst({ where: { id: convencaoId, tenantId: a.tenantId }, select: { id: true } }))) return { erro: "Convenção não encontrada." };
      const ratAliquota = lerNumero(texto(fd, "ratAliquota"));
      const fap = lerNumero(texto(fd, "fap"));
      if (ratAliquota === null || ratAliquota < 0 || ratAliquota > 3) return { erro: "RAT entre 0% e 3%." };
      if (fap === null || fap < 0.5 || fap > 2) return { erro: "FAP entre 0,5 e 2." };
      const patronalNoDas = marcado(fd, "patronalNoDas");
      // Desoneração (CPRB) e PIS sobre a folha viraram linha de ajuste: o
      // interruptor diz se vale; ligado sem a alíquota é erro (não mais "em branco = não").
      let cprbAliquota: number | null = null;
      if (ligado(fd, "cprbLigado")) {
        const cprb = lerCprb(texto(fd, "cprbAliquota"));
        if (!cprb.ok) return { erro: cprb.erro };
        if (!cprb.aliquota) return { erro: "Informe a alíquota da CPRB ou desligue a desoneração." };
        if (patronalNoDas) return { erro: "Empresa do Simples com a patronal no DAS não é desonerada: desligue a desoneração." };
        cprbAliquota = cprb.aliquota;
      }
      return { dados: { convencaoId, ratAliquota, fap, patronalNoDas, cprbAliquota, pisSobreFolha: ligado(fd, "pisSobreFolha") } };
    }
    case "esocial": {
      const fpas = texto(fd, "fpas").replace(/\D/g, "");
      const codTercs = texto(fd, "codTercs").replace(/\D/g, "");
      const classTrib = texto(fd, "classTrib").replace(/\D/g, "");
      if (fpas && fpas.length !== 3) return { erro: "O FPAS tem 3 dígitos." };
      if (codTercs && codTercs.length !== 4) return { erro: "O código de terceiros tem 4 dígitos." };
      if (classTrib && classTrib.length !== 2) return { erro: "A classificação tributária tem 2 dígitos." };
      const terceirosAliquota = lerNumero(texto(fd, "terceirosAliquota"));
      if (terceirosAliquota === null || terceirosAliquota < 0 || terceirosAliquota > 10) return { erro: "Terceiros entre 0% e 10%." };
      return { dados: { fpas: fpas || null, codTercs: codTercs || null, classTrib: classTrib || null, terceirosAliquota } };
    }
    case "parametros": {
      const arredondamento = lerArredondamento(texto(fd, "arredondamento"));
      if (!arredondamento.ok) return { erro: arredondamento.erro };
      // Empresa centralizadora: do mesmo CNPJ raiz, e que não seja ela mesma centralizada.
      const centralizadoraId = texto(fd, "centralizadoraId") || null;
      if (centralizadoraId) {
        const [esta, central, configDaCentral, centralizadas] = await Promise.all([
          prisma.company.findFirst({ where: { id: companyId, tenantId: a.tenantId }, select: { id: true, cnpj: true } }),
          prisma.company.findFirst({ where: { id: centralizadoraId, tenantId: a.tenantId }, select: { id: true, cnpj: true } }),
          prisma.dp2EmpresaConfig.findFirst({ where: { tenantId: a.tenantId, companyId: centralizadoraId }, select: { centralizadoraId: true } }),
          prisma.dp2EmpresaConfig.count({ where: { tenantId: a.tenantId, centralizadoraId: companyId } }),
        ]);
        if (!esta || !central) return { erro: "Empresa centralizadora não encontrada." };
        const motivo = podeCentralizar(esta, central);
        if (motivo) return { erro: motivo };
        if (configDaCentral?.centralizadoraId) return { erro: "A empresa escolhida já é centralizada em outra: escolha a que centraliza." };
        if (centralizadas > 0) return { erro: "Esta empresa centraliza outras: ela não pode ser centralizada." };
      }
      return { dados: { arredondamento: arredondamento.passo, sabadoDescanso: marcado(fd, "sabadoDescanso"), centralizadoraId } };
    }
    case "rotina": {
      if (!ligado(fd, "rotinaLigada")) return { dados: { rotinaDia: null, rotinaCalcular: false } };
      const rotina = lerRotina(texto(fd, "rotinaDia"));
      if (!rotina.ok) return { erro: rotina.erro };
      if (rotina.dia === null) return { erro: "Informe o dia da rotina ou desligue a rotina automática." };
      return { dados: { rotinaDia: rotina.dia, rotinaCalcular: marcado(fd, "rotinaCalcular") } };
    }
    case "pagadora": {
      const banco = texto(fd, "bancoCodigo").replace(/\D/g, "");
      const bancoCodigo = banco ? banco.padStart(3, "0").slice(-3) : null;
      if (banco && banco.length > 3) return { erro: "O banco é o código de 3 dígitos (ex.: 341)." };
      return {
        dados: {
          bancoCodigo,
          agencia: texto(fd, "agencia").replace(/\D/g, "").slice(0, 10) || null,
          agenciaDigito: texto(fd, "agenciaDigito").toUpperCase().slice(0, 2) || null,
          conta: texto(fd, "conta").replace(/\D/g, "").slice(0, 20) || null,
          contaDigito: texto(fd, "contaDigito").toUpperCase().slice(0, 2) || null,
          convenio: texto(fd, "convenio").slice(0, 20) || null,
        },
      };
    }
    case "adiantamento": {
      if (!ligado(fd, "adiantamentoLigado")) return { dados: { adiantamentoPercentual: null, adiantamentoDia: null } };
      const adiantamento = lerParametrosDoAdiantamento(texto(fd, "adiantamentoPercentual"), texto(fd, "adiantamentoDia"));
      if (!adiantamento.ok) return { erro: adiantamento.erro };
      if (!adiantamento.parametros) return { erro: "Informe o percentual e o dia do adiantamento, ou desligue o adiantamento." };
      return { dados: { adiantamentoPercentual: adiantamento.parametros.percentual, adiantamentoDia: adiantamento.parametros.dia } };
    }
    case "dataDaFolha": {
      const pagamento = lerPagamento(texto(fd, "pagamentoForma"), texto(fd, "pagamentoDia"));
      if (!pagamento.ok) return { erro: pagamento.erro };
      return { dados: { pagamentoForma: pagamento.pagamento?.forma ?? null, pagamentoDia: pagamento.pagamento?.dia ?? null } };
    }
    case "sindical": {
      const sindicatoPatronalId = texto(fd, "sindicatoPatronalId") || null;
      if (sindicatoPatronalId && !(await prisma.dp2SindicatoPatronal.findFirst({ where: { id: sindicatoPatronalId, tenantId: a.tenantId }, select: { id: true } }))) {
        return { erro: "Sindicato patronal não encontrado." };
      }
      const recolhePatronal = ligado(fd, "recolhePatronal");
      if (recolhePatronal && !sindicatoPatronalId) return { erro: "Escolha o sindicato patronal para recolher a contribuição patronal." };
      const capitalTxt = texto(fd, "capitalSindical");
      const capitalSindical = capitalTxt ? lerNumero(capitalTxt) : null;
      if (capitalTxt && (capitalSindical === null || capitalSindical <= 0)) return { erro: "O capital para a contribuição sindical tem de ser maior que zero (ou em branco, o da ficha)." };
      return { dados: { sindicatoPatronalId, recolhePatronal, capitalSindical } };
    }
  }
}

/** Salva um bloco da Configuração da empresa: só as colunas dele (CFG2). */
export async function salvarBlocoDaConfiguracaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso(MODULO, "agir");
  if (!a) return semAcesso(MODULO, "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const bloco = texto(fd, "bloco");
  if (!ehBloco(bloco)) return erro("Bloco da configuração desconhecido.");
  const lido = await lerBloco(a, companyId, bloco, fd);
  if ("erro" in lido) return erro(lido.erro);
  const dados = lido.dados;
  await getPrisma().dp2EmpresaConfig.upsert({ where: { companyId }, create: { tenantId: a.tenantId, companyId, ...dados }, update: dados });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.empresa_configurada", entityType: "Company", entityId: companyId, metadata: { bloco, ...dados } });
  // Com a convenção, as horas extras aprovadas que esperavam pelo percentual do
  // sindicato entram nas competências abertas (08/12/2026, MIG-1173).
  const horasExtras = bloco === "encargos" && dados.convencaoId ? await lancarHorasExtrasDaEmpresa(a.tenantId, companyId, a.userId) : 0;
  revalidatePath("/dp2/configuracao");
  if (horasExtras > 0) revalidatePath("/horas-extras");
  const entraram = horasExtras === 1 ? " 1 hora extra aprovada entrou na folha." : horasExtras > 1 ? ` ${horasExtras} horas extras aprovadas entraram na folha.` : "";
  const mudaOCalculo = bloco !== "pagadora" && bloco !== "rotina";
  return { ok: true, texto: `${BLOCOS[bloco]}.${mudaOCalculo ? " Recalcule as competências abertas." : ""}${entraram}` };
}

// ─── Editar os cadastros da empresa (CFG3) ──────────────────────────────────

/** Os contratos que usam o cadastro, para a frase de "recalcule". */
const recalcule = (n: number) => (n > 0 ? ` ${n === 1 ? "1 contrato usa" : `${n} contratos usam`}: recalcule as competências abertas.` : "");

export async function editarHorarioAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso(MODULO, "agir");
  if (!a) return semAcesso(MODULO, "agir");
  const prisma = getPrisma();
  const h = await prisma.dp2Horario.findFirst({ where: { id: texto(fd, "horarioId"), tenantId: a.tenantId }, select: { id: true, companyId: true, nome: true } });
  if (!h) return erro("Horário não encontrado.");
  const recusa = await empresaDoEscritorio(a, h.companyId);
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
  await prisma.dp2Horario.update({ where: { id: h.id }, data: lido.horario });
  const horas = horasDoHorario(lido.horario);
  const uso = await prisma.dp2Vinculo.count({ where: { tenantId: a.tenantId, horarioId: h.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.horario_editado", entityType: "Dp2Horario", entityId: h.id, metadata: { companyId: h.companyId, nomeAnterior: h.nome, ...lido.horario, semanais: horas.semanais } });
  revalidatePath("/dp2/configuracao");
  revalidatePath("/dp2/colaboradores");
  return { ok: true, texto: `Horário "${lido.horario.nome}" salvo: ${horas.semanais} h por semana, ${horas.mensais} h por mês.${recalcule(uso)}` };
}

export async function editarNivelAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso(MODULO, "agir");
  if (!a) return semAcesso(MODULO, "agir");
  const prisma = getPrisma();
  const nivel = await prisma.dp2NivelSalarial.findFirst({ where: { id: texto(fd, "nivelId"), tenantId: a.tenantId }, select: { id: true, companyId: true, nome: true } });
  if (!nivel) return erro("Nível não encontrado.");
  const recusa = await empresaDoEscritorio(a, nivel.companyId);
  if (recusa) return erro(recusa);
  const lido = lerNivel({ nome: texto(fd, "nome"), faixas: texto(fd, "faixas") });
  if (!lido.ok) return erro(lido.erro);
  const horaAula = marcado(fd, "horaAula");
  await prisma.dp2NivelSalarial.update({ where: { id: nivel.id }, data: { nome: lido.nivel.nome, faixas: lido.nivel.faixas, horaAula } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.nivel_editado", entityType: "Company", entityId: nivel.companyId, metadata: { nivel: nivel.id, nomeAnterior: nivel.nome, ...lido.nivel, horaAula } });
  revalidatePath("/dp2/configuracao");
  revalidatePath("/dp2/colaboradores");
  return { ok: true, texto: `Nível "${lido.nivel.nome}" salvo com ${lido.nivel.faixas.length} faixa(s). Para levar os salários às faixas novas, use Aplicar níveis em DP › Colaboradores.` };
}

export async function editarMedicoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso(MODULO, "agir");
  if (!a) return semAcesso(MODULO, "agir");
  const prisma = getPrisma();
  const m = await prisma.dp2Medico.findFirst({ where: { id: texto(fd, "medicoId"), tenantId: a.tenantId }, select: { id: true, companyId: true, nome: true } });
  if (!m) return erro("Médico não encontrado.");
  const recusa = await empresaDoEscritorio(a, m.companyId);
  if (recusa) return erro(recusa);
  const lido = lerMedico({ nome: texto(fd, "nome"), crm: texto(fd, "crm"), uf: texto(fd, "uf") });
  if (!lido.ok) return erro(lido.erro);
  await prisma.dp2Medico.update({ where: { id: m.id }, data: lido.medico });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.medico_editado", entityType: "Company", entityId: m.companyId, metadata: { medico: m.id, nomeAnterior: m.nome, ...lido.medico } });
  revalidatePath("/dp2/configuracao");
  return { ok: true, texto: `${lido.medico.nome} (CRM ${lido.medico.crm}/${lido.medico.uf}) salvo. Os ASOs já gerados ficam como estão.` };
}

export async function editarAmbienteAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso(MODULO, "agir");
  if (!a) return semAcesso(MODULO, "agir");
  const prisma = getPrisma();
  const amb = await prisma.dp2Ambiente.findFirst({ where: { id: texto(fd, "ambienteId"), tenantId: a.tenantId }, select: { id: true, companyId: true, nome: true } });
  if (!amb) return erro("Ambiente não encontrado.");
  const recusa = await empresaDoEscritorio(a, amb.companyId);
  if (recusa) return erro(recusa);
  const lido = lerAmbiente({ nome: texto(fd, "nome"), atividade: texto(fd, "atividade"), agentes: texto(fd, "agentes"), usaEpc: texto(fd, "usaEpc"), usaEpi: texto(fd, "usaEpi") });
  if (!lido.ok) return erro(lido.erro);
  await prisma.dp2Ambiente.update({ where: { id: amb.id }, data: lido.ambiente });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.ambiente_editado", entityType: "Company", entityId: amb.companyId, metadata: { ambiente: amb.id, nomeAnterior: amb.nome, nome: lido.ambiente.nome, agentes: lido.ambiente.agentes } });
  revalidatePath("/dp2/configuracao");
  return { ok: true, texto: `Ambiente "${lido.ambiente.nome}" salvo. Os S-2240 já gerados ficam como estão; gere de novo os que mudaram.` };
}

export async function editarEpiAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso(MODULO, "agir");
  if (!a) return semAcesso(MODULO, "agir");
  const prisma = getPrisma();
  const atual = await prisma.dp2Epi.findFirst({ where: { id: texto(fd, "epiId"), tenantId: a.tenantId }, select: { id: true, companyId: true, nome: true, ca: true, _count: { select: { entregas: true } } } });
  if (!atual) return erro("EPI não encontrado.");
  const recusa = await empresaDoEscritorio(a, atual.companyId);
  if (recusa) return erro(recusa);
  const lido = lerEpi({ nome: texto(fd, "nome"), ca: texto(fd, "ca"), validadeCa: texto(fd, "validadeCa") });
  if (!lido.ok) return erro(lido.erro);
  const epi = lido.epi;
  // A ficha de controle já assinada leva o CA da entrega: com entrega, o CA novo é outro EPI.
  if (atual._count.entregas > 0 && epi.ca !== atual.ca) return erro("Este EPI já foi entregue com o CA " + atual.ca + ": cadastre o CA novo como outro EPI.");
  await prisma.dp2Epi.update({ where: { id: atual.id }, data: { nome: epi.nome, ca: epi.ca, validadeCa: epi.validadeCa ? new Date(`${epi.validadeCa}T00:00:00Z`) : null } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.epi_editado", entityType: "Company", entityId: atual.companyId, metadata: { epi: atual.id, nomeAnterior: atual.nome, ...epi } });
  revalidatePath("/dp2/configuracao");
  revalidatePath("/dp2/colaboradores");
  return { ok: true, texto: `EPI "${epi.nome}" (CA ${epi.ca}) salvo.` };
}

/**
 * Cargo ou função numa janela só (CAR1): o `tipo` diz qual; com o `id`, edita.
 * Criar continua nas ações de sempre (o cargo do catálogo do RH e a função).
 */
export async function salvarCargoOuFuncaoAction(anterior: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso(MODULO, "agir");
  if (!a) return semAcesso(MODULO, "agir");
  const tipo = texto(fd, "tipo");
  if (tipo !== "CARGO" && tipo !== "FUNCAO") return erro("Escolha se é cargo ou função.");
  const id = texto(fd, "id");
  if (!id) return tipo === "CARGO" ? salvarCargoDoDp2Action(anterior, fd) : criarFuncaoAction(anterior, fd);
  const prisma = getPrisma();
  if (tipo === "CARGO") {
    const cargo = await prisma.cargo.findFirst({ where: { id, tenantId: a.tenantId }, select: { id: true, companyId: true, name: true, cbo: true } });
    if (!cargo) return erro("Cargo não encontrado.");
    const recusa = await empresaDoEscritorio(a, cargo.companyId);
    if (recusa) return erro(recusa);
    const nome = texto(fd, "nome").slice(0, 100);
    if (nome.length < 2) return erro("Informe o nome.");
    const doCargo = lerCboDoCargo(texto(fd, "cbo"));
    if (!doCargo.ok) return erro(doCargo.erro);
    if (nome !== cargo.name && (await prisma.cargo.findFirst({ where: { companyId: cargo.companyId, name: nome, id: { not: cargo.id } }, select: { id: true } }))) {
      return erro(`Já existe o cargo "${nome}" nesta empresa.`);
    }
    await prisma.cargo.update({ where: { id: cargo.id }, data: { name: nome, cbo: doCargo.cbo } });
    await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.cargo_salvo", entityType: "Company", entityId: cargo.companyId, metadata: { cargo: cargo.id, nome, nomeAnterior: cargo.name, cbo: doCargo.cbo, cboAnterior: cargo.cbo } });
    revalidatePath("/dp2/configuracao");
    revalidatePath("/dp2/colaboradores");
    return { ok: true, texto: doCargo.cbo ? `Cargo "${nome}" com o CBO ${doCargo.cbo} salvo.` : `Cargo "${nome}" salvo sem CBO.` };
  }
  const f = await prisma.dp2Funcao.findFirst({ where: { id, tenantId: a.tenantId }, select: { id: true, companyId: true, nome: true } });
  if (!f) return erro("Função não encontrada.");
  const recusa = await empresaDoEscritorio(a, f.companyId);
  if (recusa) return erro(recusa);
  const lido = lerCargoOuFuncao({ nome: texto(fd, "nome"), cbo: texto(fd, "cbo"), descricao: texto(fd, "descricao") });
  if (!lido.ok) return erro(lido.erro);
  if (lido.dados.nome !== f.nome && (await prisma.dp2Funcao.findFirst({ where: { companyId: f.companyId, nome: lido.dados.nome, id: { not: f.id } }, select: { id: true } }))) {
    return erro(`A função "${lido.dados.nome}" já existe nesta empresa.`);
  }
  await prisma.dp2Funcao.update({ where: { id: f.id }, data: lido.dados });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.funcao_editada", entityType: "Company", entityId: f.companyId, metadata: { funcao: f.id, nomeAnterior: f.nome, ...lido.dados } });
  revalidatePath("/dp2/configuracao");
  revalidatePath("/dp2/colaboradores");
  return { ok: true, texto: `Função "${lido.dados.nome}" salva.` };
}

/** Renomeia o perfil de empresa do escritório (PER1). */
export async function renomearPerfilDeEmpresaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso(MODULO, "agir");
  if (!a) return semAcesso(MODULO, "agir");
  const prisma = getPrisma();
  const perfil = await prisma.dp2PerfilDeEmpresa.findFirst({ where: { id: texto(fd, "perfilId"), tenantId: a.tenantId }, select: { id: true, nome: true } });
  if (!perfil) return erro("Perfil não encontrado.");
  const nome = texto(fd, "nome").slice(0, 80);
  if (nome.length < 3) return erro("Dê um nome ao perfil.");
  if (nome === perfil.nome) return { ok: true, texto: `O perfil já se chama "${nome}".` };
  if (await prisma.dp2PerfilDeEmpresa.findFirst({ where: { tenantId: a.tenantId, nome }, select: { id: true } })) return erro(`Já existe um perfil "${nome}".`);
  await prisma.dp2PerfilDeEmpresa.update({ where: { id: perfil.id }, data: { nome } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.perfil_de_empresa_renomeado", entityType: "Tenant", entityId: a.tenantId, metadata: { nome, nomeAnterior: perfil.nome } });
  revalidatePath("/dp2/configuracao");
  return { ok: true, texto: `Perfil "${perfil.nome}" renomeado para "${nome}".` };
}

/**
 * Edita um feriado estadual ou municipal (FER-L1): os feriados locais moram em
 * Configurações › Feriados, aba Locais, e a linha abre a janela para editar
 * (X10). A permissão é a de quem cadastra feriado no DP.
 */
export async function editarFeriadoLocalAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso(MODULO, "agir");
  if (!a) return semAcesso(MODULO, "agir");
  const prisma = getPrisma();
  const atual = await prisma.dp2Feriado.findFirst({ where: { id: texto(fd, "id"), tenantId: a.tenantId }, select: { id: true, nome: true, uf: true } });
  if (!atual) return erro("Feriado não encontrado.");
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
  await prisma.dp2Feriado.update({
    where: { id: atual.id },
    data: { nome: f.nome, uf: f.uf, codMunicipioIbge: f.codMunicipioIbge, municipio: f.municipio, data: f.data ? new Date(`${f.data}T00:00:00Z`) : null, fixo: f.fixo, regra: f.regra },
  });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.feriado_editado", entityType: "Dp2Feriado", entityId: atual.id, metadata: { nomeAnterior: atual.nome, ...f } });
  revalidatePath("/admin/feriados");
  revalidatePath("/dp2/configuracao");
  return { ok: true, texto: `Feriado "${f.nome}" salvo. Recalcule as competências abertas do mês dele.` };
}

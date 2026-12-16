// O que a folha de uma competência lê do banco (09/12/2026, MEL-1280): saiu da
// page.tsx, que tinha 2.027 linhas com o desenho das cinco etapas junto. As
// etapas (`_etapas/`) recebem este objeto pronto. Só servidor.

import { getPrisma } from "@/lib/prisma";
import { colaboradoresDaCompetencia, configDaEmpresa, feriadosLocaisDoMes, listarRubricas, rubricasFixasDoMes, type TotaisDaCompetencia } from "@/lib/dp2/servidor";
import { apurarCompetencia } from "@/lib/dp2/apuracao";
import { apuracaoDasCentralizadas } from "@/lib/dp2/centralizacao";
import { rescisoesNaApuracao } from "@/lib/dp2/rescisaoNaApuracaoServidor";
import { competenciaDe } from "@/lib/dp2/tabelas";
import { separarFixasDoMes } from "@/lib/dp2/rubricasFixas";
import { conferirTotalizadores } from "@/lib/dp2/esocial/totalizadores";
import { ehDomestico, motivoForaDoDecimoAnual, regimeDaCategoria } from "@/lib/dp2/categorias";
import { daeDoDomestico } from "@/lib/dp2/domestico";
import { totaisPorRubrica } from "@/lib/dp2/lancamentoPorRubrica";
import { PAPEIS_LANCAVEIS, ehPapel, unidadeDoLancamento } from "@/lib/dp2/rubricas";
import { compararValores } from "@/lib/dp2/comparativo";
import { diasDoMes } from "@/lib/dp2/calendario";
import { pedidoDoValeTransporte, type ItemParaOPedido } from "@/lib/dp2/valeTransporte";
import { enviadosComOutraData, S1210_A_ENVIAR } from "@/lib/dp2/dataDePagamento";
import { dataDePagamento } from "@/lib/dp2/parametrosDaEmpresa";
import { centrosDeCustoDasPessoas, lancamentosDaCompetencia } from "@/lib/dp2/saidas";
import { resumoPorCentro } from "@/lib/dp2/contabilizacao";
import { rotuloDoTomador, tomadorNoMes, type TipoDeAlocacao } from "@/lib/dp2/alocacao";
import type { Encargos, ItemDoHolerite } from "@/lib/dp2/mensal";

const n = (v: unknown) => Number(v ?? 0);

/** A competência com a empresa, do escritório de quem pede. */
export async function buscarCompetencia(tenantId: string, id: string) {
  return getPrisma().dp2Competencia.findFirst({
    where: { id, tenantId },
    include: { company: { select: { id: true, name: true, displayName: true } } },
  });
}
export type CompetenciaDaFolha = NonNullable<Awaited<ReturnType<typeof buscarCompetencia>>>;

/** De onde veio cada lançamento, como a coluna Origem mostra. "AUSENCIA" é a falta lançada por Atestados e faltas. */
export const NOME_DA_ORIGEM: Record<string, string> = {
  DP: "DP",
  PLANILHA: "Planilha",
  PONTO: "Pontomais",
  CLIENTE: "Cliente",
  HORA_EXTRA: "Horas extras",
  AUSENCIA: "Atestados e faltas",
  FIXA: "Fixa do contrato",
};

export async function dadosDaFolha(tenantId: string, comp: CompetenciaDaFolha) {
  const prisma = getPrisma();
  const id = comp.id;
  const fechada = comp.situacao === "FECHADA";
  const mensal = comp.tipo === "MENSAL";

  const [calculos, eventos, comparativos, rubricas, pessoas, pedidos, remessas, informacoes, cfgDaEmpresa, outrasBases, ajustes] = await Promise.all([
    prisma.dp2Calculo.findMany({ where: { tenantId, competenciaId: id }, include: { person: { select: { id: true, name: true, cpf: true } } } }),
    prisma.dp2Evento.findMany({
      where: { tenantId, competenciaId: id },
      include: { person: { select: { name: true } }, rubrica: { select: { id: true, codigo: true, nome: true, tipo: true, lancamento: true, papel: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.dp2Comparativo.findMany({ where: { tenantId, competenciaId: id } }),
    listarRubricas(tenantId),
    colaboradoresDaCompetencia(tenantId, comp.companyId, comp.ano, comp.mes, comp.tipo),
    prisma.dp2PedidoDeEventos.findMany({ where: { tenantId, competenciaId: id }, orderBy: { createdAt: "desc" }, take: 5 }),
    prisma.dp2Remessa.findMany({
      where: { tenantId, competenciaId: id },
      orderBy: { createdAt: "desc" },
      select: { id: true, nomeArquivo: true, dataPagamento: true, quantidade: true, total: true, foraDaRemessa: true, createdAt: true },
    }),
    // Informações da apuração (funcionalidade-769, parte 2): retenções e compensações do mês.
    prisma.dp2InformacaoDaApuracao.findMany({ where: { tenantId, competenciaId: id }, orderBy: { createdAt: "asc" } }),
    configDaEmpresa(tenantId, comp.companyId),
    // Outras bases de INSS de quem tem mais de um vínculo (funcionalidade-769).
    prisma.dp2OutraBaseInss.findMany({ where: { tenantId, competenciaId: id }, orderBy: { createdAt: "asc" } }),
    // Ajustes manuais do cálculo (funcionalidade-768).
    prisma.dp2AjusteDeCalculo.findMany({ where: { tenantId, competenciaId: id }, orderBy: { createdAt: "asc" } }),
  ]);
  const categoriaDe = (personId: string) => pessoas.find((p) => p.id === personId)?.dp2Vinculo?.categoria;
  // O doméstico fica fora da DCTFWeb e da GFD: recolhe tudo no DAE do Simples Doméstico (funcionalidade-777).
  const calculosDaDctfweb = calculos.filter((c) => !ehDomestico(categoriaDe(c.personId)));
  // Empresa centralizadora (funcionalidade-758): os estabelecimentos centralizados nesta e a empresa que centraliza esta.
  // A matriz que centraliza filiais pode não ter folha própria: a apuração consolidada aparece mesmo assim (08/12/2026).
  const centralizadas = mensal ? await apuracaoDasCentralizadas(tenantId, comp.companyId, comp.ano, comp.mes) : [];
  // Quem tem rescisão no mês sai da folha, mas o INSS e o IRRF da rescisão vão no mesmo DARF (FUN-1277).
  const rescisoes = mensal ? await rescisoesNaApuracao(tenantId, comp.companyId, comp.ano, comp.mes, cfgDaEmpresa.empresa) : null;
  const apuracao =
    mensal && (calculosDaDctfweb.length > 0 || centralizadas.length > 0 || (rescisoes?.calculos.length ?? 0) > 0)
      ? apurarCompetencia({
          calculos: [...calculosDaDctfweb.map((c) => ({
            proventos: n(c.proventos),
            inss: n(c.inss),
            irrf: n(c.irrf),
            encargos: c.encargos as unknown as Encargos,
            itens: (c.itens as unknown as ItemDoHolerite[]) ?? [],
            empregado: regimeDaCategoria(categoriaDe(c.personId)) === "CLT",
          })), ...(rescisoes?.calculos ?? [])],
          informacoes: informacoes.map((i) => ({ tipo: i.tipo, valor: n(i.valor) })),
          pisSobreFolha: cfgDaEmpresa.pisSobreFolha,
          // Desoneração (funcionalidade-758): a CPRB sobre a receita bruta informada.
          cprb: cfgDaEmpresa.empresa.cprbAliquota ? { aliquota: cfgDaEmpresa.empresa.cprbAliquota, ano: comp.ano } : null,
          // Simples com o anexo IV e outros anexos (classTrib 03, funcionalidade-769): a patronal pelo fator.
          concomitante: cfgDaEmpresa.concomitante,
        })
      : null;
  const centralizadora = cfgDaEmpresa.parametros.centralizadoraId
    ? await prisma.company.findFirst({ where: { id: cfgDaEmpresa.parametros.centralizadoraId, tenantId }, select: { name: true, tradeName: true, displayName: true } })
    : null;
  const consolidado = apuracao
    ? {
        inss: centralizadas.reduce((s, c) => s + c.inssARecolher + c.cprb, apuracao.inssARecolher + apuracao.cprb),
        irrf: centralizadas.reduce((s, c) => s + c.irrfARecolher, apuracao.irrfARecolher),
        fgts: centralizadas.reduce((s, c) => s + c.fgts, calculosDaDctfweb.reduce((s, c) => s + n(c.fgts), 0)),
      }
    : null;
  const pedidoAtual = pedidos.find((p) => p.situacao !== "CANCELADO") ?? null;
  // Guias da folha (funcionalidade-744): o DARF da DCTFWeb baixado pelo Serpro e a GFD anexada.
  const competenciaDasGuias = `${comp.ano}-${String(comp.mes).padStart(2, "0")}`;
  const [guiasDoMes, rotinaDctfweb] = mensal
    ? await Promise.all([
        prisma.guia.findMany({ where: { tenantId, companyId: comp.companyId, competencia: competenciaDasGuias, tipo: { in: ["DCTFWEB", "FGTS"] } }, orderBy: { createdAt: "desc" } }),
        prisma.serproDctfweb.findFirst({ where: { tenantId, companyId: comp.companyId, competencia: competenciaDasGuias }, select: { situacao: true, darfArquivoId: true } }),
      ])
    : [[], null];
  const darfDoMes = guiasDoMes.find((g) => g.tipo === "DCTFWEB");
  const gfdDoMes = guiasDoMes.find((g) => g.tipo === "FGTS");
  // Totalizadores do eSocial (funcionalidade-755): o que o eSocial calculou, contra o cálculo do DP 2.
  const totalizadores = calculos.length > 0 ? await prisma.dp2TotalizadorEsocial.findMany({ where: { tenantId, competenciaId: id } }) : [];
  const conferenciaEsocial =
    totalizadores.length > 0
      ? conferirTotalizadores(
          calculos.map((c) => ({ personId: c.personId, nome: c.person.name, cpf: c.person.cpf, inss: n(c.inss), irrf: n(c.irrf), baseFgts: n(c.baseFgts), fgts: n(c.fgts) })),
          totalizadores.map((t) => ({ tipo: t.tipo as "S-5001", cpf: t.cpf, valores: t.valores as Record<string, number> }))
        )
      : null;
  // As rubricas fixas do contrato que valem no mês: entram no cálculo sozinhas (funcionalidade-767).
  // Fechada, o cálculo já foi: só aparece o que de fato entrou (nos holerites).
  const fixasVigentes =
    mensal && !fechada
      ? (await rubricasFixasDoMes(tenantId, pessoas.filter((p) => p.dp2Vinculo).map((p) => p.id), competenciaDe(comp.ano, comp.mes))).filter((f) => f.rubrica.ativa)
      : [];
  // A que o DP lançou no mês para a mesma pessoa e rubrica fica de fora (vale o lançamento).
  const { substituidas } = separarFixasDoMes(fixasVigentes, eventos);
  const fixasDoMes = fixasVigentes.map((f) => ({ ...f, substituida: substituidas.includes(f) }));
  const nomeDe = new Map(pessoas.map((p) => [p.id, p.name]));
  const contabil = calculos.length > 0 ? await lancamentosDaCompetencia(tenantId, id) : null;
  // A folha por centro de custo (funcionalidade-751), quando algum contrato tem centro.
  const centroDe = calculos.length > 0 ? await centrosDeCustoDasPessoas(tenantId, comp.companyId, calculos.map((c) => c.personId)) : new Map<string, string>();
  const linhaDoResumo = (c: (typeof calculos)[number], centro: string | null) => ({
    centro,
    proventos: n(c.proventos),
    descontos: n(c.descontos),
    liquido: n(c.liquido),
    fgts: n(c.fgts),
    encargos: n((c.encargos as { total?: number } | null)?.total),
    provisoes: n((c.provisoes as { total?: number } | null)?.total),
  });
  const porCentro = centroDe.size > 0 ? resumoPorCentro(calculos.map((c) => linhaDoResumo(c, centroDe.get(c.personId) ?? null))) : [];
  // A folha por tomador (funcionalidade-772): quem está alocado em cessão de mão de obra ou trabalho temporário no mês.
  const alocacoesDoMes =
    calculos.length > 0
      ? tomadorNoMes(
          (await prisma.dp2Alocacao.findMany({ where: { tenantId, companyId: comp.companyId, personId: { in: calculos.map((c) => c.personId) } } })).map((al) => ({
            personId: al.personId,
            tipo: al.tipo as TipoDeAlocacao,
            tomadorCnpj: al.tomadorCnpj,
            tomadorNome: al.tomadorNome,
            inicio: al.inicio.toISOString().slice(0, 10),
            fim: al.fim ? al.fim.toISOString().slice(0, 10) : null,
          })),
          competenciaDe(comp.ano, comp.mes)
        )
      : new Map<string, never>();
  // Os tomadores do mês e as retenções já lançadas de cada um (funcionalidade-772).
  const tomadoresDoMes = [...new Map([...alocacoesDoMes.values()].map((al) => [al.tomadorCnpj, al])).values()];
  const cnpjDoRotulo = new Map(tomadoresDoMes.map((al) => [rotuloDoTomador(al), al.tomadorCnpj]));
  const retidoDe = (cnpj: string | undefined) => informacoes.filter((i) => i.tipo === "RETENCAO_INSS" && i.documento === cnpj).reduce((s, i) => s + n(i.valor), 0);
  const porTomador = resumoPorCentro(calculos.filter((c) => alocacoesDoMes.has(c.personId)).map((c) => linhaDoResumo(c, rotuloDoTomador(alocacoesDoMes.get(c.personId)!))));
  const urlPublica = (process.env.APP_PUBLIC_URL ?? "").replace(/\/$/, "");
  calculos.sort((a, b) => a.person.name.localeCompare(b.person.name, "pt-BR"));
  const totais = (comp.totais ?? null) as TotaisDaCompetencia | null;
  // DAE do Simples Doméstico (funcionalidade-777): os empregados domésticos (categoria 104) da competência.
  const dosDomesticos = calculos.filter((c) => ehDomestico(categoriaDe(c.personId)));
  const dae =
    mensal && dosDomesticos.length > 0
      ? daeDoDomestico(
          dosDomesticos.map((c) => ({
            nome: c.person.name,
            inss: n(c.inss),
            irrf: n(c.irrf),
            fgts: n(c.fgts),
            encargos: c.encargos as { inssEmpresa: number; rat: number; indenizacaoCompensatoria?: number } | null,
          }))
        )
      : null;
  // Pedido do vale-transporte (funcionalidade-753): custo diário × os dias úteis do desconto na folha
  // (bug-1053: férias e afastamento tiram dias do pedido como tiram do desconto), e o desconto que a folha fez.
  // Com os feriados estaduais e municipais da empresa (funcionalidade-863).
  const feriadosDoMes = mensal ? await feriadosLocaisDoMes(tenantId, comp.companyId, comp.ano, comp.mes) : [];
  const diasUteisDoMes = diasDoMes(comp.ano, comp.mes, feriadosDoMes.map((f) => f.data), {
    sabadoDescanso: cfgDaEmpresa.parametros.sabadoDescanso,
    descansoDaJornada: cfgDaEmpresa.parametros.descansoDaJornada,
  }).diasUteis;
  const pedidoDeVt = mensal
    ? pessoas
        .filter((p) => p.dp2Vinculo?.valeTransporte)
        .map((p) => {
          const custoDiario = p.dp2Vinculo?.vtCustoDiario != null ? Number(p.dp2Vinculo.vtCustoDiario) : null;
          const calc = calculos.find((c) => c.personId === p.id);
          const itens = calc ? ((calc.itens as unknown as ItemParaOPedido[] | null) ?? []) : null;
          return { personId: p.id, nome: p.name, custoDiario, ...pedidoDoValeTransporte({ custoDiario, diasUteisDoMes, itens }) };
        })
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    : [];
  const semContrato = pessoas.filter((p) => !p.dp2Vinculo);
  const comContrato = pessoas.filter((p) => p.dp2Vinculo);
  const lancaveis = rubricas.filter((r) => r.ativa && (r.papel ? ehPapel(r.papel) && PAPEIS_LANCAVEIS.has(r.papel) : r.tipo !== "INFORMATIVA"));
  // Lançar por rubrica e em grupo (funcionalidade-767, 1.1).
  const rubricasParaLancar = lancaveis.map((r) => ({ id: r.id, codigo: r.codigo, nome: r.nome, rotulo: `${r.codigo} · ${r.nome}`, unidade: unidadeDoLancamento(r) }));
  const pessoasParaLancar = comContrato.map((p) => ({ id: p.id, nome: p.name }));
  // Outras bases de INSS: no 13º, só quem é CLT; na mensal, menos o estagiário.
  const pessoasDeOutraBase = comContrato
    .filter((p) => (mensal ? regimeDaCategoria(p.dp2Vinculo!.categoria) !== "ESTAGIARIO" : regimeDaCategoria(p.dp2Vinculo!.categoria) === "CLT"))
    .map((p) => ({ id: p.id, nome: p.name }));
  // Diferenças retroativas da competência (funcionalidade-760), por lançamento.
  const rubricasParaDiferenca = rubricas.filter((r) => r.ativa && r.tipo === "PROVENTO" && r.papel !== "DIFERENCA_RETROATIVA" && r.papel !== "SALARIO_FAMILIA_RETROATIVO");
  const linhasDeDiferenca = mensal ? await prisma.dp2DiferencaRetroativa.findMany({ where: { tenantId, competenciaId: comp.id }, orderBy: [{ createdAt: "asc" }, { perRef: "asc" }] }) : [];
  const NOME_DA_ORIGEM_DA_DIFERENCA: Record<string, string> = { SALARIO: "Salário", RUBRICA: "Rubrica paga a menor", SALARIO_FAMILIA: "Salário-família" };
  const mesBr = (m: string) => m.split("-").reverse().join("/");
  const lotesDeDiferencas = [...new Set(linhasDeDiferenca.map((l) => l.loteId))].map((loteId) => {
    const ls = linhasDeDiferenca.filter((l) => l.loteId === loteId);
    const meses = [...new Set(ls.map((l) => l.perRef))].sort();
    return {
      loteId,
      descricao: ls[0].descricao,
      tipo: NOME_DA_ORIGEM_DA_DIFERENCA[ls[0].origem] ?? ls[0].origem,
      instrumento: ls[0].instrumento,
      meses: meses.length > 2 ? `${mesBr(meses[0])} a ${mesBr(meses[meses.length - 1])}` : meses.map(mesBr).join(", "),
      pessoas: new Set(ls.map((l) => l.personId)).size,
      valor: Math.round(ls.reduce((t, l) => t + Number(l.valor), 0) * 100) / 100,
      inss: Math.round(ls.reduce((t, l) => t + Number(l.inss), 0) * 100) / 100,
    };
  });
  const comparativoDe = new Map(comparativos.map((c) => [c.personId, c]));

  let divergentes = 0;
  const diferencaDe = new Map<string, ReturnType<typeof compararValores>>();
  for (const c of calculos) {
    const d = comparativoDe.get(c.personId);
    if (!d) continue;
    const r = compararValores(
      { proventos: n(c.proventos), descontos: n(c.descontos), liquido: n(c.liquido), inss: n(c.inss), irrf: n(c.irrf), fgts: n(c.fgts) },
      { proventos: d.proventos === null ? null : n(d.proventos), descontos: d.descontos === null ? null : n(d.descontos), liquido: d.liquido === null ? null : n(d.liquido), inss: d.inss === null ? null : n(d.inss), irrf: d.irrf === null ? null : n(d.irrf), fgts: d.fgts === null ? null : n(d.fgts) }
    );
    diferencaDe.set(c.personId, r);
    if (r.diverge) divergentes++;
  }

  const calculada = calculos.length > 0;
  // Data do pagamento (melhoria-866): a acertada na competência ou a da Configuração da empresa.
  const pagamentoAcertado = comp.dataPagamento ? comp.dataPagamento.toISOString().slice(0, 10) : null;
  const pagamentoDaConfiguracao = mensal && cfgDaEmpresa.parametros.pagamento ? dataDePagamento(cfgDaEmpresa.parametros.pagamento, comp.ano, comp.mes) : null;
  const pagamentoDaFolha = pagamentoAcertado ?? pagamentoDaConfiguracao;
  // Os S-1210 da competência: os a enviar saem com a data acertada; os já enviados com outra data pedem retificação.
  const s1210DaCompetencia = calculada
    ? await prisma.dp2EventoEsocial.findMany({ where: { tenantId, competenciaId: id, tipo: "S-1210" }, select: { id: true, situacao: true, xml: true } })
    : [];
  const s1210AEnviar = s1210DaCompetencia.filter((e) => (S1210_A_ENVIAR as readonly string[]).includes(e.situacao)).length;
  const s1210ARetificar = enviadosComOutraData(s1210DaCompetencia, pagamentoDaFolha);

  // 13º (bug-1057): a lista segue a mesma regra do cálculo; quem fica fora aparece à parte, com o motivo.
  const noDecimo = comContrato.filter((p) => !motivoForaDoDecimoAnual(p.dp2Vinculo!.categoria));
  const foraDoDecimo = comContrato.flatMap((p) => {
    const motivo = motivoForaDoDecimoAnual(p.dp2Vinculo!.categoria);
    return motivo ? [{ id: p.id, name: p.name, motivo }] : [];
  });
  // Os autônomos (RPA, funcionalidade-759) e a contribuição sindical descontada (GRCSU, funcionalidade-774).
  const autonomos = calculos.filter((c) => categoriaDe(c.personId) === "701");
  const temGrcsu = calculos.some((c) => ((c.itens as unknown as { papel: string | null }[]) ?? []).some((i) => i.papel === "CONTRIBUICAO_SINDICAL"));

  return {
    comp,
    fechada,
    mensal,
    calculada,
    calculos,
    eventos,
    comparativos,
    pessoas,
    pedidoAtual,
    remessas,
    informacoes,
    cfgDaEmpresa,
    outrasBases,
    ajustes,
    apuracao,
    rescisoesDoMes: rescisoes && rescisoes.calculos.length > 0 ? rescisoes.resumo : null,
    centralizadas,
    centralizadora,
    consolidado,
    darfDoMes,
    gfdDoMes,
    rotinaDctfweb,
    conferenciaEsocial,
    fixasDoMes,
    nomeDe,
    contabil,
    porCentro,
    porTomador,
    tomadoresDoMes,
    cnpjDoRotulo,
    retidoDe,
    urlPublica,
    totais,
    dae,
    dosDomesticos,
    pedidoDeVt,
    diasUteisDoMes,
    semContrato,
    comContrato,
    rubricasParaLancar,
    pessoasParaLancar,
    pessoasDeOutraBase,
    rubricasParaDiferenca,
    lotesDeDiferencas,
    porRubricaDe: totaisPorRubrica,
    diferencaDe,
    divergentes,
    pagamentoAcertado,
    pagamentoDaFolha,
    s1210DaCompetencia,
    s1210AEnviar,
    s1210ARetificar,
    noDecimo,
    foraDoDecimo,
    autonomos,
    temGrcsu,
    calculosDaDctfweb,
  };
}

export type DadosDaFolha = Awaited<ReturnType<typeof dadosDaFolha>>;

// O contrato do colaborador na janela com etapas (09/12/2026, MEL-1280,
// escolhas K1, K2, K3 e X1 da página de opções do DP): o servidor lê o que a
// janela mostra e deduz (matrícula, dependentes em dia, a conta e os dados da
// pessoa em leitura) e entrega à `JanelaDoContrato`.

import { getPrisma } from "@/lib/prisma";
import { Selo } from "@/components/ui/Selo";
import { JanelaDoContrato, type DadosDaJanelaDoContrato } from "@/components/dp2/JanelaDoContrato";
import { proximaMatricula, resumoDaConta } from "@/components/dp2/regrasDoContrato";
import { formatCalendarDate, formatCpf } from "@/lib/format";
import { enderecoDe } from "@/lib/enderecoCurto";
import { listarRubricas } from "@/lib/dp2/servidor";
import { regraDeLancamento, unidadeDoLancamento } from "@/lib/dp2/rubricas";
import { horasDoHorario } from "@/lib/dp2/horarios";
import { mesAtual } from "@/lib/dp2/tela";
import { reais } from "@/lib/dp2/formato";
import { BANCOS } from "@/lib/dp2/cnab240";
import { hojeIso } from "@/lib/datas/calendario";
import { contagensEmDia, vencimentoDoDependente } from "@/lib/dp2/utilitarios";
import { ESTADOS_CIVIS, GRAUS_DE_INSTRUCAO, RACAS, SEXOS, lerDadosEsocial, sugerirGrauDeInstrucao } from "@/lib/dp2/esocial/cadastro";
import { TEXTO_DO_SALARIO_RESTRITO, type MotivoDoSalarioRestrito } from "@/lib/dp2/salarioRestrito";
import { salvarVinculoAction } from "@/app/(app)/dp2/actions";
import { hrefDaTela, type ParametrosDaTela, type PessoaDoDp, type TelaDaEmpresa } from "./comum";

const decimalTexto = (d: unknown, casas?: number) => (d === null || d === undefined ? "" : (casas === undefined ? String(d) : Number(d).toFixed(casas)).replace(".", ","));
const nomeNaLista = (lista: [string, string][], v: string | null) => (v ? (lista.find(([k]) => k === v)?.[1] ?? v) : "Não informado");

export async function ContratoDoColaborador({
  tela,
  aberta,
  pessoas,
  params,
  restrito,
}: {
  tela: TelaDaEmpresa;
  aberta: PessoaDoDp;
  pessoas: PessoaDoDp[];
  params: ParametrosDaTela;
  restrito: MotivoDoSalarioRestrito;
}) {
  const escondeSalario = restrito !== null;
  const prisma = getPrisma();
  const empresaId = tela.empresa.id;
  const v = aberta.dp2Vinculo;
  const fecharHref = hrefDaTela(params, { pessoa: null });
  const apoio = (
    <>
      {aberta.cpf ? `CPF ${formatCpf(aberta.cpf)} · ` : ""}
      {aberta.admissionDate ? `admitido em ${formatCalendarDate(aberta.admissionDate)}` : "sem data de admissão no cadastro"}
      {" · "}
      {v ? <Selo tom="sucesso">Com contrato</Selo> : <Selo tom="atencao">Sem contrato: complete para entrar no cálculo</Selo>}
    </>
  );
  // Restrito ou só de consulta: a janela diz por quê, e nenhum valor do contrato vai para a tela.
  if (restrito !== null || !tela.podeAgir) {
    return (
      <JanelaDoContrato
        key={aberta.id}
        titulo={aberta.name}
        apoio={apoio}
        rotulo="Salvar contrato"
        fecharHref={fecharHref}
        semEdicao={restrito !== null ? TEXTO_DO_SALARIO_RESTRITO[restrito] : "Você pode ver, mas não alterar contratos no DP."}
      />
    );
  }
  const [horarios, centros, ambientes, niveis, cargos, funcoes, departamentos, cadastro, fixas, rubricas, dependentes] = await Promise.all([
    prisma.dp2Horario.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId }, orderBy: { nome: "asc" } }),
    prisma.costCenter.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId, active: true }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
    prisma.dp2Ambiente.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    prisma.dp2NivelSalarial.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId }, select: { id: true, nome: true, horaAula: true }, orderBy: { nome: "asc" } }),
    prisma.cargo.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId, active: true }, select: { id: true, name: true, cbo: true }, orderBy: { name: "asc" } }),
    prisma.dp2Funcao.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId }, select: { id: true, nome: true, cbo: true }, orderBy: { nome: "asc" } }),
    prisma.department.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.person.findFirst({ where: { id: aberta.id, tenantId: tela.tenantId }, select: { cargoId: true, departmentId: true, zipCode: true } }),
    prisma.dp2RubricaFixa.findMany({ where: { tenantId: tela.tenantId, personId: aberta.id }, orderBy: { createdAt: "asc" } }),
    listarRubricas(tela.tenantId),
    prisma.dependente.findMany({ where: { tenantId: tela.tenantId, personId: aberta.id } }),
  ]);

  // As rubricas que podem ser fixas: as mesmas que o DP lança no mês (funcionalidade-767).
  const paraFixar = rubricas.filter((r) => r.ativa && regraDeLancamento(r).lancavel).map((r) => ({ id: r.id, rotulo: `${r.codigo} · ${r.nome}`, unidade: unidadeDoLancamento(r) }));
  const nomeDaRubrica = new Map(rubricas.map((r) => [r.id, r.nome]));
  // Os dependentes em dia da lista do DP (D1): a contagem que o contrato usa.
  const hoje = hojeIso();
  const emDia = contagensEmDia(
    dependentes.map((d) =>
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
    )
  );
  const es = lerDadosEsocial(v?.dadosEsocial);
  const grau = es.grauInstrucao ?? sugerirGrauDeInstrucao(aberta.education);
  // O departamento do cadastro: o da ficha, ou o que casa com o texto do contrato; o texto que não casa fica como "digitado antes".
  const porNome = departamentos.find((d) => d.name.trim().toLowerCase() === (v?.departamento ?? "").trim().toLowerCase());
  const departmentId = cadastro?.departmentId && departamentos.some((d) => d.id === cadastro.departmentId) ? cadastro.departmentId : (porNome?.id ?? "");
  const departamentoAntigo = v?.departamento && !porNome && !departmentId ? v.departamento : null;
  // A conta do contrato, ou a da ficha, enquanto o contrato não tem (X1).
  const contaDoContrato = v ? resumoDaConta(v, v.bancoCodigo ? BANCOS[v.bancoCodigo.padStart(3, "0")] : null) : null;
  const contaDaFicha = [aberta.bankName, aberta.bankAgency ? `ag. ${aberta.bankAgency}` : null, aberta.bankAccount ? `conta ${aberta.bankAccount}` : null].filter(Boolean).join(" · ") || null;

  const dados: DadosDaJanelaDoContrato = {
    personId: aberta.id,
    temContrato: !!v,
    hrefDaFicha: enderecoDe("pessoa", aberta),
    hrefDosDependentes: hrefDaTela({ empresa: params.empresa }, { aba: "dependentes", colaborador: aberta.id }),
    valores: {
      categoria: v?.categoria ?? "101",
      tipoSalario: v?.tipoSalario ?? "MENSAL",
      salario: v ? reais(Number(v.salarioBase)) : aberta.currentSalary ? reais(Number(aberta.currentSalary)) : "",
      nivelId: v?.nivelId ?? "",
      aulasSemanais: v?.aulasSemanais != null ? String(v.aulasSemanais) : "",
      horaAtividade: v?.horaAtividade != null ? String(Number(v.horaAtividade)).replace(".", ",") : "",
      horarioId: v?.horarioId ?? "",
      horasMensais: String(v?.horasMensais ?? 220),
      cargoId: cadastro?.cargoId ?? "",
      departmentId,
      departamentoAntigo,
      costCenterId: v?.costCenterId ?? "",
      matricula: v?.matricula ?? "",
      insalubridade: v?.insalubridade ?? "NENHUM",
      periculosidade: v?.periculosidade ?? false,
      contribuicaoSindical: v?.contribuicaoSindical ?? false,
      ambienteId: v?.ambienteId ?? "",
      grauExposicao: v?.grauExposicao ?? "1",
      valeTransporte: v?.valeTransporte ?? false,
      vtCustoDiario: v?.vtCustoDiario != null ? reais(Number(v.vtCustoDiario)) : "",
      dependentesIrrf: v?.dependentesIrrf ?? 0,
      filhosSalarioFamilia: v?.filhosSalarioFamilia ?? 0,
      tipoContrato: v ? (es.tipoContrato ?? "1") : "",
      dataTermino: es.dataTermino ?? "",
      codigoMunicipio: es.codigoMunicipio ?? "",
      remuneracaoVariavel: es.remuneracaoVariavel ?? "",
      cbo: es.cbo ?? "",
      funcaoId: v?.funcaoId ?? "",
      previdenciaComplementar: v?.previdenciaComplementar != null ? reais(Number(v.previdenciaComplementar)) : "",
      previdenciaCnpj: v?.previdenciaCnpj ?? "",
      tipoJornada: es.tipoJornada ?? "",
      descricaoJornada: es.descricaoJornada ?? "",
      observacoes: v?.observacoes ?? "",
      estagio: {
        Natureza: es.estagioNatureza ?? "",
        Nivel: es.estagioNivel ?? "",
        Area: es.estagioArea ?? "",
        PrevisaoTermino: es.estagioPrevisaoTermino ?? "",
        CnpjInstituicao: es.estagioCnpjInstituicao ?? "",
        CnpjAgente: es.estagioCnpjAgente ?? "",
        CpfSupervisor: es.estagioCpfSupervisor ?? "",
        Apolice: es.estagioApolice ?? "",
      },
    },
    opcoes: {
      horarios: horarios.map((h) => {
        const horas = horasDoHorario(h);
        return { id: h.id, nome: h.nome, mensais: horas.mensais, tipoJornada: h.tipoJornada, descricao: horas.descricao };
      }),
      niveis,
      centros: centros.map((c) => ({ id: c.id, rotulo: c.code ? `${c.code} · ${c.name}` : c.name })),
      ambientes: ambientes.map((a) => ({ id: a.id, rotulo: a.nome })),
      cargos: cargos.map((c) => ({ id: c.id, rotulo: c.cbo ? `${c.name} · CBO ${c.cbo}` : c.name })),
      funcoes: funcoes.map((f) => ({ id: f.id, rotulo: `${f.nome} · CBO ${f.cbo}` })),
      departamentos: departamentos.map((d) => ({ id: d.id, rotulo: d.name })),
    },
    deduzidos: {
      matricula: proximaMatricula(pessoas.map((p) => p.dp2Vinculo?.matricula)),
      dependentes: emDia,
      cep: cadastro?.zipCode ?? null,
    },
    leitura: {
      conta: contaDoContrato ?? contaDaFicha,
      pessoais: [
        { rotulo: "Sexo", valor: nomeNaLista(SEXOS, es.sexo) },
        { rotulo: "Raça/cor", valor: nomeNaLista(RACAS, es.racaCor) },
        { rotulo: "Estado civil", valor: nomeNaLista(ESTADOS_CIVIS, es.estadoCivil) },
        { rotulo: "Grau de instrução", valor: es.grauInstrucao ? nomeNaLista(GRAUS_DE_INSTRUCAO, grau) : grau ? `${nomeNaLista(GRAUS_DE_INSTRUCAO, grau)} (pela escolaridade da ficha)` : "Não informado" },
      ],
    },
    fixas: {
      rubricas: paraFixar,
      mesPadrao: mesAtual(),
      iniciais: fixas.map((f) => ({ rubricaId: f.rubricaId, quantidade: decimalTexto(f.quantidade), valor: decimalTexto(f.valor, 2), inicio: f.inicio, fim: f.fim ?? "", observacao: f.observacao ?? "" })),
      nomes: fixas.map((f) => nomeDaRubrica.get(f.rubricaId) ?? "Rubrica"),
    },
  };

  return (
    <JanelaDoContrato
      key={aberta.id}
      titulo={aberta.name}
      apoio={apoio}
      acao={tela.podeAgir && !escondeSalario ? salvarVinculoAction : undefined}
      rotulo={v ? "Salvar contrato" : "Criar contrato"}
      fecharHref={fecharHref}
      dados={dados}
    />
  );
}

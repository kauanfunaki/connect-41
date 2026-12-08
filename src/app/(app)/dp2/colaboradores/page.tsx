import { ImportarColaboradores } from "@/components/dp2/ImportarColaboradores";
import Link from "next/link";
import { NOME_DA_ALOCACAO, rotuloDoTomador, type TipoDeAlocacao } from "@/lib/dp2/alocacao";
import { situacaoDoCa } from "@/lib/dp2/sst";
import { IdCard, Pencil, Plus, Search, UserRound } from "lucide-react";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { ColaboradoresTable, type LinhaDaTabelaDeColaboradores } from "@/components/colaboradores/ColaboradoresTable";
import { resolvePersonActiveFilter, situacaoDaPessoa } from "@/lib/personActiveFilter";
import { LIMITE_DA_BUSCA, termoDaBusca } from "@/lib/colaboradores/busca";
import { buscarEmTodasAsEmpresas, lerResumoDaEmpresa, type LinhaDeColaborador } from "@/lib/colaboradores/consultas";
import { numerosDoResumo } from "@/lib/colaboradores/resumoDaEmpresa";
import { enderecoDe } from "@/lib/enderecoCurto";
import { definirAtivoPessoasEmMassa } from "../../pessoas/actions";
import { salarioRestrito } from "@/lib/dp2/salarioRestritoServidor";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { PrazoDaLinha, type SituacaoDoPrazo } from "@/components/shared/PrazoDaLinha";
import { Aviso } from "@/components/ui/Aviso";
import { AvisoDaPessoaForaDaTela } from "@/components/dp2/AvisoDaPessoaForaDaTela";
import { pessoaPedidaForaDaTela } from "@/lib/dp/irParaODpServidor";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { hojeIso as hojeIsoDoEscritorio } from "@/lib/datas/calendario";
import { Consignados } from "@/components/dp2/Consignados";
import { AtestadosEFaltas } from "@/components/dp2/AtestadosEFaltas";
import { canViewSensitiveField } from "@/lib/auth/sensitiveFields";
import { vencimentoDoDependente, type CustoSimulado, type SituacaoDoVencimento } from "@/lib/dp2/utilitarios";
import { simularCusto } from "@/lib/dp2/simuladorServidor";
import type { Insalubridade } from "@/lib/dp2/mensal";
import { lerNumero } from "@/lib/dp2/entrada";
import { vinculoDoMotor } from "@/lib/dp2/servidor";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { Checkbox } from "@/components/ui/Checkbox";
import { Textarea } from "@/components/ui/Textarea";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { ModalDoDp2 } from "@/components/dp2/ModalDoDp2";
import { ImportarDoEsocial } from "@/components/dp2/ImportarDoEsocial";
import { documentoDoEmpregador } from "@/lib/dp2/esocial/documentos";
import { getPrisma } from "@/lib/prisma";
import { Secao, TD, TD_NUM, TH, TH_NUM, TR } from "@/components/dp2/Secao";
import { CabecalhoDeAcoes, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { formatCalendarDate, formatCpf } from "@/lib/format";
import { colaboradoresDaEmpresa, listarRubricas } from "@/lib/dp2/servidor";
import { RubricasFixasDoContrato } from "@/components/dp2/RubricasFixasDoContrato";
import { regraDeLancamento, unidadeDoLancamento } from "@/lib/dp2/rubricas";
import { relatorioDeTransparencia, salarioMensalDoContrato, LIMITE_DA_LEI } from "@/lib/dp2/transparenciaSalarial";
import { horasDoHorario } from "@/lib/dp2/horarios";
import { abrirTelaDeEmpresaDoDp2, brl, mesAtual } from "@/lib/dp2/tela";
import { reais } from "@/lib/dp2/formato";
import { CampoData } from "@/components/ui/CampoData";
import { DependentesDoDp2 } from "@/components/dp2/DependentesDoDp2";
import { NOME_DA_SITUACAO, pagamentoDaConvocacao, prazoDaResposta, type SituacaoDaConvocacao } from "@/lib/dp2/intermitente";
import { recessoDoEstagio } from "@/lib/dp2/estagio";
import { salarioDoProfessor } from "@/lib/dp2/mensal";
import { verbasGravadas } from "@/lib/dp2/professor";
import {
  ESTADOS_CIVIS,
  GRAUS_DE_INSTRUCAO,
  NATUREZAS_DE_ESTAGIO,
  NIVEIS_DE_ESTAGIO,
  RACAS,
  SEXOS,
  TIPOS_DE_CONTRATO,
  TIPOS_DE_JORNADA,
  lerDadosEsocial,
  sugerirGrauDeInstrucao,
} from "@/lib/dp2/esocial/cadastro";
import { CATEGORIAS, regimeDaCategoria } from "@/lib/dp2/categorias";
import { FAIXAS_ETARIAS, faixasGravadas, TIPOS_DE_PLANO, valorDoBeneficiario } from "@/lib/dp2/planoDeSaude";
import { registrarConvocacaoAction, responderConvocacaoAction, excluirConvocacaoAction, registrarRecessoAction, contarDependentesEmDiaAction, renovarDependentesAction, unificarPessoasAction, reajusteDaHoraAulaAction, registrarResilicaoAction, excluirResilicaoAction, incluirSocioNoProLaboreAction, apagarSaldoInicialAction, conferirSaldoInicialAction, criarColaboradorDp2Action, excluirOcorrenciaAction, importarSaldoInicialAction, alterarEmLoteAction, aplicarNiveisAction, guardarDocumentoAction, excluirAlocacaoAction, gerarEventoDaTransferenciaAction, excluirEntregaDeEpiAction, registrarEntregaDeEpiAction, reajusteColetivoAction, registrarAlocacaoAction, registrarOcorrenciaAction, registrarLicencaPremioAction, registrarAposentadoriaAction, salvarVinculoAction, transferirColaboradorAction, criarPlanoDeSaudeAction, excluirPlanoDeSaudeAction, aderirAoPlanoAction, encerrarAdesaoAction, excluirAdesaoAction } from "../actions";
import { nomeExibicao } from "@/lib/companyName";
import { CampoDeEmpresa } from "@/components/shared/CampoDeEmpresa";
import { opcoesDeEmpresa } from "@/lib/empresas/opcoesDoSeletor";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { FormularioDeDownload } from "@/components/dp2/FormularioDeDownload";
import { resumirSaldoInicial } from "@/lib/dp2/saldoInicial";
import { hojeIso } from "@/lib/datas/calendario";
import { expostoANocivo, GRAUS_DE_EXPOSICAO, NOME_DO_USO, saldoDaLicencaPremio, TIPOS_DE_APOSENTADORIA, type TipoDeUsoDaLicenca } from "@/lib/dp2/licencaPremio";
import { regraDaLicencaPremio } from "@/lib/dp2/licencaPremioServidor";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

const NOME_DA_INSALUBRIDADE: Record<string, string> = { NENHUM: "", MINIMO: "Insalubridade 10%", MEDIO: "Insalubridade 20%", MAXIMO: "Insalubridade 40%" };

/** A linha da busca em todas as empresas, como o Quadro de pessoal mostrava. */
function linhaDaBusca(p: LinhaDeColaborador): LinhaDaTabelaDeColaboradores {
  return {
    id: p.id,
    number: p.number,
    name: p.name,
    active: p.active,
    cpf: p.cpf,
    photoUrl: p.photoUrl,
    cargo: p.cargo?.name ?? null,
    situacao: p.employmentStatus,
    // Data de calendário (meia-noite UTC), como a ficha mostra.
    admissao: p.admissionDate ? formatCalendarDate(p.admissionDate) : null,
    empresa: p.currentCompany ? { id: p.currentCompany.id, number: p.currentCompany.number, nome: nomeExibicao(p.currentCompany) } : null,
  };
}

/**
 * O contrato de cada colaborador para o cálculo (11/11/2026): salário,
 * dependentes, adicionais. A pessoa em si (CPF, admissão, desligamento)
 * continua na ficha da pessoa.
 *
 * A lista única do DP desde 07/12/2026 (MIG-1173, etapa 2 do DP único,
 * decisão 1): o Quadro de pessoal (/colaboradores-clientes) juntou-se a esta
 * tela. Dele vieram a busca em todas as empresas (com o teto e o filtro de
 * cadastro de lá), o resumo da empresa no alto e o atalho "Ficha" de cada
 * linha, para a ficha completa da pessoa.
 */
type ParametrosDoSimulador = { simPessoa?: string; simSalario?: string; simTipo?: string; simHoras?: string; simDep?: string; simFilhos?: string; simInsal?: string };

const LINHAS_DO_SIMULADOR: [keyof CustoSimulado, string][] = [
  ["bruto", "Salário bruto"],
  ["inss", "INSS do empregado"],
  ["irrf", "IRRF"],
  ["liquido", "Líquido"],
  ["fgts", "FGTS"],
  ["encargos", "Encargos da empresa (com o FGTS)"],
  ["provisoes", "Provisões de férias e 13º"],
  ["custoMensal", "Custo do mês para a empresa"],
  ["custoAnual", "Custo em 12 meses"],
];

// O prazo do dependente pela regra das tabelas de prazo (D4, 06/12/2026,
// MEL-1083): selo no vencido e no que vence em 30 dias (com os dias); "Em dia"
// e "Sem data" em texto. "Sem direito" continua selo: pede tirar o vínculo.
const ROTULOS_DO_VENCIMENTO = { vencido: "Vencido", longe: "Em dia", semData: "Sem data" };
const DIA_EM_MS = 86_400_000;
function PrazoDoDependente({ situacao, vence, hoje }: { situacao: SituacaoDoVencimento; vence: string | null; hoje: string }) {
  if (situacao === "SEM_DIREITO") return <Selo tom="neutro">Sem direito</Selo>;
  const prazo: SituacaoDoPrazo | null =
    situacao === "VENCIDO"
      ? { tipo: "vencido" }
      : situacao === "VENCE_EM_BREVE" && vence
        ? { tipo: "perto", dias: Math.max(0, Math.round((Date.parse(vence) - Date.parse(hoje)) / DIA_EM_MS)) }
        : situacao === "EM_DIA"
          ? { tipo: "longe" }
          : null;
  return <PrazoDaLinha situacao={prazo} rotulos={ROTULOS_DO_VENCIMENTO} />;
}

// A situação do evento da transferência no botão, por extenso (validação de
// 08/12/2026: aparecia "pendencia", o código cru).
const SITUACAO_DO_EVENTO: Record<string, string> = {
  PENDENCIA: "com pendência",
  PRONTO: "pronto",
  ENVIADO: "enviado",
  ACEITO: "aceito",
  REJEITADO: "rejeitado",
  RETIFICADO: "retificado",
  EXCLUIDO: "excluído",
  REABERTO: "reaberto",
};
const situacaoDoEventoDaTransferencia = (s: string) => SITUACAO_DO_EVENTO[s] ?? s.toLowerCase();

export default async function ColaboradoresDoDp2({
  searchParams,
}: {
  searchParams: Promise<{ empresa?: string; pessoa?: string; novo?: string; search?: string; situacao?: string; ausDe?: string; ausAte?: string } & ParametrosDoSimulador>;
}) {
  const params = await searchParams;
  const tela = await abrirTelaDeEmpresaDoDp2("dp2_colaboradores", params.empresa);
  const cabecalho = <PageHeader title="Colaboradores" />;
  // A busca em todas as empresas, do Quadro de pessoal (etapa 2 do DP único).
  // A chave remonta o campo ao trocar de empresa, como lá.
  const busca = termoDaBusca(params.search);
  const filtroDoCadastro = resolvePersonActiveFilter(params.situacao);
  const fileiraDaEmpresa = (
    <FiltroDaEmpresa foco={tela.foco}>
      <DebouncedSearchInput key={tela.empresa?.id ?? "sem-empresa"} placeholder="Buscar em todas as empresas…" className="w-72 max-w-full" />
    </FiltroDaEmpresa>
  );
  if (busca) {
    const { itens, temMais, ativos, inativos } = await buscarEmTodasAsEmpresas(tela.ctx, busca, filtroDoCadastro);
    return (
      <PageContainer>
        {cabecalho}
        {fileiraDaEmpresa}
        <CascoDaTabela
          contagem={
            <>
              {contarItens(itens.length, "pessoa encontrada", "pessoas encontradas", temMais)}
              <span className="font-normal text-fg-muted"> em todas as empresas</span>
            </>
          }
          // A situação em abas no topo do painel, com a contagem de cada uma
          // (07/12/2026, MEL-1206) — era o "N inativos ocultos · Mostrar todos".
          filtros={<FiltrosDaTela naBarra campos={[]} situacao={situacaoDaPessoa({ ativos, inativos }, { rotulo: "Cadastro" })} />}
        >
          {itens.length === 0 ? (
            <EmptyState icon={<Search />} title="Ninguém encontrado" description="Confira o nome ou o CPF. A busca procura em todas as empresas." />
          ) : (
            <ColaboradoresTable linhas={itens.map(linhaDaBusca)} canCreate={tela.podeAgir} semFolha={tela.semFolha} mostrarEmpresa definirAtivoPessoasEmMassa={definirAtivoPessoasEmMassa} />
          )}
        </CascoDaTabela>
        {temMais && (
          <p className="mt-3 text-fs-2 text-fg-muted">
            Mostrando as {LIMITE_DA_BUSCA} primeiras, em ordem alfabética. Digite mais do nome — ou o CPF — para achar quem você procura.
          </p>
        )}
      </PageContainer>
    );
  }
  if (!tela.empresa) {
    return (
      <PageContainer>
        {cabecalho}
        {fileiraDaEmpresa}
        {tela.temEmpresas ? <EscolhaAEmpresa escolha={tela.escolha} porQue="O DP trabalha uma empresa por vez." /> : <EmptyState icon={<IdCard />} title="Nenhuma empresa ativa" />}
      </PageContainer>
    );
  }
  const resumo = await lerResumoDaEmpresa(tela.ctx, tela.empresa.id, new Date());
  // O salário restrito (a regra e o porquê em src/lib/dp2/salarioRestrito.ts):
  // restrito, não vê o valor na lista, não abre o contrato nem as seções com
  // valores da folha:
  //  - em qualquer empresa, quem entra só pelo "Também em…" (08/12/2026,
  //    decisão do Kauan): o setor vê só com o "Ver salário" ligado em
  //    Configurações › Setores e módulos, e a pessoa com a permissão de ver
  //    salário (Configurações › Permissões › Dados sensíveis);
  //  - na empresa do escritório (07/12/2026, MIG-1173, etapa 4 do DP único,
  //    decisão 6), sem a permissão: o salário da equipe é dado sensível.
  const restrito = await salarioRestrito(tela.ctx, "dp2_colaboradores", tela.setores, tela.empresa.id);
  const escondeSalario = restrito !== null;
  // O CID dos atestados é dado de saúde (08/12/2026): só com a permissão de dados médicos.
  const verCid = await canViewSensitiveField(tela.ctx, "DADOS_MEDICOS");

  const [pessoas, cadastroDaEmpresa, linhasDeRubrica, horarios, centrosDeCusto, ambientesDeTrabalho, niveisSalariais] = await Promise.all([
    colaboradoresDaEmpresa(tela.tenantId, tela.empresa.id),
    getPrisma().company.findFirst({ where: { id: tela.empresa.id, tenantId: tela.tenantId }, select: { cnpj: true, cpf: true, kind: true } }),
    listarRubricas(tela.tenantId),
    // Horários de trabalho da empresa (funcionalidade-752).
    getPrisma().dp2Horario.findMany({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id }, orderBy: { nome: "asc" } }),
    // Centros de custo do BPO da empresa (funcionalidade-751).
    getPrisma().costCenter.findMany({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id, active: true }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
    // Ambientes de trabalho da empresa (funcionalidade-761).
    getPrisma().dp2Ambiente.findMany({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    // Níveis salariais da empresa (funcionalidade-760).
    getPrisma().dp2NivelSalarial.findMany({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id }, select: { id: true, nome: true, horaAula: true }, orderBy: { nome: "asc" } }),
  ]);
  // As rubricas que podem ser fixas no contrato: as mesmas que o DP lança no mês (funcionalidade-767).
  const paraFixar = linhasDeRubrica
    .filter((r) => r.ativa && regraDeLancamento(r).lancavel)
    .map((r) => ({
      id: r.id,
      rotulo: `${r.codigo} · ${r.nome}`,
      unidade: unidadeDoLancamento(r),
    }));
  // O CNPJ vai para o Assinador escolher o certificado e montar a consulta ao eSocial.
  // O CNPJ, ou o CPF do empregador pessoa física (doméstico, funcionalidade-777), para buscar no eSocial.
  const cnpjDaEmpresa = cadastroDaEmpresa ? documentoDoEmpregador(cadastroDaEmpresa) : null;
  const aberta = params.pessoa ? pessoas.find((p) => p.id === params.pessoa) : undefined;
  const v = aberta?.dp2Vinculo;
  // A pessoa do atalho que não está nesta empresa: a tela diz por quê (08/12/2026, BUG-1273).
  const foraDaTela = params.pessoa && !aberta ? await pessoaPedidaForaDaTela(tela.ctx, params.pessoa, "contrato", tela.empresa.id) : null;
  // Intermitentes e estagiários (funcionalidade-759): as convocações e os recessos da empresa.
  const hojeDoDp = new Date().toISOString().slice(0, 10);
  const isoDe = (d: Date) => d.toISOString().slice(0, 10);
  const intermitentes = pessoas.filter((p) => p.active && !p.dismissalDate && p.dp2Vinculo?.categoria === "111");
  const estagiarios = pessoas.filter((p) => p.active && !p.dismissalDate && p.dp2Vinculo?.categoria === "901");
  const [convocacoes, recessos] = await Promise.all([
    getPrisma().dp2Convocacao.findMany({
      where: { tenantId: tela.tenantId, companyId: tela.empresa.id },
      include: { person: { select: { name: true, dp2Vinculo: { select: { salarioBase: true } } } } },
      orderBy: [{ inicio: "desc" }],
      take: 60,
    }),
    getPrisma().dp2Ocorrencia.findMany({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id, tipo: "RECESSO_ESTAGIO" }, orderBy: { data: "desc" } }),
  ]);
  const recessosDe = (personId: string) => recessos.filter((o) => o.personId === personId).map((o) => ({ dias: o.dias }));
  // Utilitários (funcionalidade-765): vencimento dos dependentes, duplicados e o simulador de custo.
  const hojeDosUtilitarios = hojeIsoDoEscritorio();
  const dependentesComVencimento = await getPrisma().dependente.findMany({
    where: { tenantId: tela.tenantId, person: { currentCompanyId: tela.empresa.id }, OR: [{ isSalarioFamilia: true }, { isIRDependent: true }] },
    include: { person: { select: { name: true } } },
    orderBy: [{ person: { name: "asc" } }, { name: "asc" }],
  });
  const vencimentosDosDependentes = dependentesComVencimento.map((d) => ({
    pessoa: d.person.name,
    v: vencimentoDoDependente(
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
      hojeDosUtilitarios
    ),
  }));
  const chaveDeNome = (n: string) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const duplicadosProvaveis: string[][] = [];
  for (let i = 0; i < pessoas.length; i++)
    for (let j = i + 1; j < pessoas.length; j++) {
      const a = pessoas[i];
      const b = pessoas[j];
      const cpfA = (a.cpf ?? "").replace(/\D/g, "");
      const cpfB = (b.cpf ?? "").replace(/\D/g, "");
      if ((cpfA && cpfA === cpfB) || chaveDeNome(a.name) === chaveDeNome(b.name)) duplicadosProvaveis.push([a.name, b.name]);
    }
  const mesAtualDoSimulador = `${hojeDosUtilitarios.slice(5, 7)}/${hojeDosUtilitarios.slice(0, 4)}`;
  const simulacao = await (async () => {
    const salario = params.simSalario ? lerNumero(params.simSalario) : null;
    if (salario === null) return null;
    if (salario <= 0) return { erro: "Informe o salário da simulação." };
    const tipoNovo = params.simTipo === "HORISTA" ? ("HORISTA" as const) : ("MENSAL" as const);
    const atual = params.simPessoa ? pessoas.find((p) => p.id === params.simPessoa && p.dp2Vinculo) : null;
    const pedidos = [];
    if (atual?.dp2Vinculo) {
      // Aumento: o contrato de hoje e o mesmo contrato com o salário novo.
      const vm = vinculoDoMotor(atual.dp2Vinculo);
      pedidos.push({ ...vm, categoria: vm.categoria ?? "101" });
      pedidos.push({ ...vm, categoria: vm.categoria ?? "101", salarioBase: salario });
    } else {
      pedidos.push({
        salarioBase: salario,
        tipoSalario: tipoNovo,
        horasMensais: Math.max(1, Math.min(300, Number(params.simHoras) || 220)),
        dependentesIrrf: Math.max(0, Number(params.simDep) || 0),
        filhosSalarioFamilia: Math.max(0, Number(params.simFilhos) || 0),
        insalubridade: (["NENHUM", "MINIMO", "MEDIO", "MAXIMO"].includes(params.simInsal ?? "") ? params.simInsal! : "NENHUM") as Insalubridade,
        periculosidade: false,
        valeTransporte: false,
        categoria: "101",
      });
    }
    const r = await simularCusto(tela.tenantId, tela.empresa!.id, Number(hojeDosUtilitarios.slice(0, 4)), Number(hojeDosUtilitarios.slice(5, 7)), pedidos);
    if (!r.ok) return { erro: r.erro };
    const colunas = atual ? [{ titulo: `${atual.name} hoje`, custo: r.custos[0] }, { titulo: "Com o aumento", custo: r.custos[1] }] : [{ titulo: "Admissão", custo: r.custos[0] }];
    return { colunas, alertas: [...new Set(r.alertas.flat())] };
  })();

  // Professores (funcionalidade-773): os contratos por hora-aula ativos e as resilições da empresa.
  const professores = pessoas.filter((p) => p.active && !p.dismissalDate && p.dp2Vinculo?.tipoSalario === "HORA_AULA");
  const resilicoes = await getPrisma().dp2ResilicaoProfessor.findMany({
    where: { tenantId: tela.tenantId, companyId: tela.empresa.id },
    include: { person: { select: { name: true } } },
    orderBy: [{ data: "desc" }, { createdAt: "desc" }],
    take: 50,
  });
  const maisNovaDe = new Map<string, string>();
  for (const r of resilicoes) if (!maisNovaDe.has(r.personId)) maisNovaDe.set(r.personId, r.id);
  // Cargos e funções da empresa, o cargo de quem está aberto e os sócios do Societário (funcionalidade-758).
  const [cargosDaEmpresa, funcoesDaEmpresa, sociosDaEmpresa, cargoDaAberta] = await Promise.all([
    getPrisma().cargo.findMany({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id, active: true }, select: { id: true, name: true, cbo: true }, orderBy: { name: "asc" } }),
    getPrisma().dp2Funcao.findMany({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id }, select: { id: true, nome: true, cbo: true }, orderBy: { nome: "asc" } }),
    getPrisma().companyPartner.findMany({
      where: { tenantId: tela.tenantId, companyId: tela.empresa.id, exitDate: null },
      select: { id: true, name: true, document: true, qualification: true },
      orderBy: { name: "asc" },
    }),
    aberta ? getPrisma().person.findFirst({ where: { id: aberta.id, tenantId: tela.tenantId }, select: { cargoId: true } }) : Promise.resolve(null),
  ]);
  const proLaboreDoSocio = new Map(pessoas.filter((p) => p.dp2Vinculo?.socioId).map((p) => [p.dp2Vinculo!.socioId!, p]));
  const fixasDaPessoa = aberta
    ? await getPrisma().dp2RubricaFixa.findMany({ where: { tenantId: tela.tenantId, personId: aberta.id }, orderBy: { createdAt: "asc" } })
    : [];
  const decimalTexto = (d: unknown, casas?: number) => (d === null || d === undefined ? "" : (casas === undefined ? String(d) : Number(d).toFixed(casas)).replace(".", ","));
  const es = lerDadosEsocial(v?.dadosEsocial);
  const grauSugerido = es.grauInstrucao ?? sugerirGrauDeInstrucao(aberta?.education);
  const opcoes = (lista: [string, string][]) => [
    <option key="" value="">
      Não informado
    </option>,
    ...lista.map(([k, r]) => (
      <option key={k} value={k}>
        {k} · {r}
      </option>
    )),
  ];
  // Transparência salarial (Lei 14.611/2023, funcionalidade-775): os empregados (CLT) ativos com contrato.
  const ativosComContrato = pessoas.filter((p) => p.dp2Vinculo && !p.dismissalDate && p.active && regimeDaCategoria(p.dp2Vinculo.categoria) === "CLT");
  const cargoDe = new Map(
    (
      await getPrisma().person.findMany({ where: { tenantId: tela.tenantId, id: { in: ativosComContrato.map((p) => p.id) } }, select: { id: true, cargo: { select: { name: true } } } })
    ).map((p) => [p.id, p.cargo?.name ?? null])
  );
  const nomeDaRaca = new Map(RACAS);
  const transparencia = relatorioDeTransparencia(
    ativosComContrato.map((p) => {
      const d = lerDadosEsocial(p.dp2Vinculo!.dadosEsocial);
      return {
        cargo: cargoDe.get(p.id) ?? null,
        sexo: d.sexo,
        racaCor: d.racaCor,
        salarioMensal: salarioMensalDoContrato({
          salarioBase: Number(p.dp2Vinculo!.salarioBase),
          tipoSalario: p.dp2Vinculo!.tipoSalario,
          horasMensais: p.dp2Vinculo!.horasMensais,
          aulasSemanais: p.dp2Vinculo!.aulasSemanais,
          horaAtividade: Number(p.dp2Vinculo!.horaAtividade ?? 0),
        }),
      };
    }),
    (c) => nomeDaRaca.get(c) ?? c
  );
  const pctTransp = (v: number | null) => (v === null ? "—" : `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(v)}%`);
  // Advertências e suspensões da empresa (funcionalidade-763).
  const empresaId = tela.empresa.id;
  const ocorrencias = await getPrisma().dp2Ocorrencia.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId, tipo: { in: ["ADVERTENCIA", "SUSPENSAO"] } }, orderBy: { data: "desc" }, take: 100 });
  // Licença-prêmio e aposentadoria (funcionalidade-763).
  const doContrato = await getPrisma().dp2Ocorrencia.findMany({
    where: { tenantId: tela.tenantId, companyId: empresaId, tipo: { in: ["LICENCA_PREMIO_GOZO", "LICENCA_PREMIO_PAGA", "APOSENTADORIA"] } },
    orderBy: { data: "desc" },
  });
  const regraDaLicenca = await regraDaLicencaPremio(tela.tenantId, empresaId);
  const usosDaLicenca = doContrato.filter((o) => o.tipo !== "APOSENTADORIA");
  const hojeDaTela = hojeIso();
  const saldosDaLicenca = regraDaLicenca
    ? pessoas
        .filter((p) => p.dp2Vinculo && !p.dismissalDate && p.admissionDate)
        .map((p) => ({
          p,
          s: saldoDaLicencaPremio(
            p.admissionDate!.toISOString().slice(0, 10),
            hojeDaTela,
            regraDaLicenca,
            usosDaLicenca.filter((o) => o.personId === p.id).map((o) => ({ tipo: o.tipo as TipoDeUsoDaLicenca, data: o.data.toISOString().slice(0, 10), dias: o.dias }))
          ),
        }))
    : [];
  const aposentados = doContrato.filter((o) => o.tipo === "APOSENTADORIA");
  const aposentadoDe = new Map(aposentados.map((o) => [o.personId, o]));
  const nomeDaPessoa = new Map(pessoas.map((p) => [p.id, p.name]));
  // Saldo inicial das médias (funcionalidade-747): o histórico de antes do DP 2.
  const saldoInicial = resumirSaldoInicial(
    (
      await getPrisma().dp2SaldoInicialMedia.findMany({
        where: { tenantId: tela.tenantId, companyId: tela.empresa.id },
        select: { personId: true, competencia: true, valor: true, conferidoEm: true },
      })
    ).map((l) => ({ personId: l.personId, competencia: l.competencia, valor: Number(l.valor), conferido: l.conferidoEm !== null }))
  );
  const nomeDe = new Map(pessoas.map((p) => [p.id, p.name]));
  const mesDe = (c: string) => c.split("-").reverse().join("/");
  const saldoPendente = saldoInicial.reduce((s, r) => s + r.pendentes, 0);
  // Histórico salarial da empresa (funcionalidade-760): as últimas mudanças.
  const historicoSalarial = await getPrisma().dp2HistoricoSalarial.findMany({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id }, orderBy: [{ data: "desc" }, { createdAt: "desc" }], take: 30 });
  const nomeNoHistorico = new Map(pessoas.map((p) => [p.id, p.name]));
  const empresaDoReajuste = tela.empresa.id;
  // Transferência entre empresas (funcionalidade-771): o destino e as últimas transferências.
  const empresaAtual = tela.empresa.id;
  const daEmpresa = await getPrisma().company.findFirst({ where: { id: empresaAtual, tenantId: tela.tenantId }, select: { parentCompanyId: true } });
  const grupoDaEmpresa = { matriz: daEmpresa?.parentCompanyId ?? empresaAtual };
  const [outrasEmpresas, transferencias] = await Promise.all([
    getPrisma().company.findMany({
      // Só o grupo da empresa (matriz e filiais): o DP 2 trabalha no foco, e a gravação respeita o grupo dele.
      where: { tenantId: tela.tenantId, id: { not: empresaAtual }, status: "ACTIVE", OR: [{ id: grupoDaEmpresa.matriz }, { parentCompanyId: grupoDaEmpresa.matriz }] },
      select: { id: true, name: true, tradeName: true, displayName: true, logoUrl: true, cnpj: true, parentCompanyId: true },
      orderBy: { name: "asc" },
    }),
    getPrisma().dp2Transferencia.findMany({
      where: { tenantId: tela.tenantId, OR: [{ companyId: empresaAtual }, { deCompanyId: empresaAtual }] },
      include: { person: { select: { name: true } } },
      orderBy: { data: "desc" },
      take: 20,
    }),
  ]);
  // Alocação em tomador (funcionalidade-772): cessão de mão de obra e trabalho temporário.
  const alocacoes = await getPrisma().dp2Alocacao.findMany({ where: { tenantId: tela.tenantId, companyId: empresaAtual }, include: { person: { select: { name: true } } }, orderBy: [{ inicio: "desc" }], take: 50 });
  // Entregas de EPI (funcionalidade-761): os EPIs da empresa e as últimas entregas.
  const [episDaEmpresa, entregasDeEpi] = await Promise.all([
    getPrisma().dp2Epi.findMany({ where: { tenantId: tela.tenantId, companyId: empresaAtual }, orderBy: { nome: "asc" } }),
    getPrisma().dp2EntregaDeEpi.findMany({ where: { tenantId: tela.tenantId, companyId: empresaAtual }, include: { person: { select: { name: true } }, epi: { select: { nome: true, ca: true } } }, orderBy: [{ data: "desc" }, { createdAt: "desc" }], take: 50 }),
  ]);
  const hojeNoEpi = new Date().toISOString().slice(0, 10);
  // Planos de saúde (funcionalidade-762): os planos da empresa, as adesões e os dependentes dos colaboradores.
  const [planosDaEmpresa, adesoesDaEmpresa, dependentesDaEmpresa] = await Promise.all([
    getPrisma().dp2PlanoDeSaude.findMany({ where: { tenantId: tela.tenantId, companyId: empresaAtual }, orderBy: { nome: "asc" } }),
    getPrisma().dp2AdesaoAoPlano.findMany({
      where: { tenantId: tela.tenantId, companyId: empresaAtual },
      include: { person: { select: { name: true, birthDate: true } }, plano: { select: { nome: true, valorTitular: true, valorDependente: true, faixas: true } } },
      orderBy: [{ inicio: "desc" }],
      take: 100,
    }),
    getPrisma().dependente.findMany({ where: { tenantId: tela.tenantId, personId: { in: pessoas.filter((p) => p.dp2Vinculo && !p.dismissalDate).map((p) => p.id) } }, select: { id: true, name: true, cpf: true, personId: true, birthDate: true, relationship: true, isIRDependent: true, isSalarioFamilia: true }, orderBy: { name: "asc" } }),
  ]);
  const hojeDosPlanos = new Date().toISOString().slice(0, 10);
  const dependenteDe = new Map(dependentesDaEmpresa.map((d) => [d.id, d]));
  // O nome das empresas das transferências, mesmo as que hoje estão fora do grupo.
  const empresasDasTransferencias = transferencias.length
    ? await getPrisma().company.findMany({
        where: { tenantId: tela.tenantId, id: { in: [...new Set(transferencias.flatMap((t) => [t.companyId, t.deCompanyId]))] } },
        select: { id: true, name: true, tradeName: true, displayName: true },
      })
    : [];
  const nomeDaEmpresaOutra = new Map([...outrasEmpresas, ...empresasDasTransferencias].map((c) => [c.id, nomeExibicao(c)]));
  // Os eventos do eSocial já gerados para as transferências (S-2299 da origem e S-2200 da sucessão).
  const eventosDaTransferencia = transferencias.length
    ? await getPrisma().dp2EventoEsocial.findMany({
        where: { tenantId: tela.tenantId, personId: { in: transferencias.map((t) => t.personId) }, tipo: { in: ["S-2299", "S-2200"] }, OR: [{ referencia: { contains: "transferência" } }, { referencia: { contains: "sucessão" } }] },
        select: { personId: true, tipo: true, companyId: true, situacao: true },
        orderBy: { createdAt: "desc" },
      })
    : [];
  const situacaoDoEvento = (personId: string, tipo: string, companyId: string) => eventosDaTransferencia.find((e) => e.personId === personId && e.tipo === tipo && e.companyId === companyId)?.situacao ?? null;
  const comContrato = pessoas.filter((p) => p.dp2Vinculo).length;
  const semContrato = pessoas.length - comContrato;

  // Os campos do contrato, iguais no Editar e no Novo colaborador.
  const camposDoContrato = (
    <>
      <BlocoDoContrato titulo="Salário e jornada">
        <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
          <CampoForm label="Salário" htmlFor="salarioBase" required dica="No horista, o valor da hora. Sócio: o pró-labore; estagiário: a bolsa; RPA: o valor fixo do mês (ou 0 e lance o serviço no mês).">
            <Input
              id="salarioBase"
              name="salarioBase"
              inputMode="decimal"
              prefix="R$"
              required
              defaultValue={v ? reais(Number(v.salarioBase)) : aberta?.currentSalary ? reais(Number(aberta?.currentSalary)) : ""}
            />
          </CampoForm>
          <CampoForm label="Salário vale desde" htmlFor="salarioDesde" dica="Só quando o salário muda: a data e o motivo vão para o histórico salarial.">
            <CampoData id="salarioDesde" name="salarioDesde" />
          </CampoForm>
          <CampoForm label="Motivo da mudança" htmlFor="motivoSalario">
            <Input id="motivoSalario" name="motivoSalario" maxLength={120} placeholder="Promoção, mérito, acordo…" />
          </CampoForm>
          {niveisSalariais.length > 0 && (
            <CampoForm label="Nível salarial" htmlFor="nivelId" dica="Os níveis da Configuração da empresa. Aplicar níveis leva o salário para a faixa do tempo de casa.">
              <Select id="nivelId" name="nivelId" defaultValue={v?.nivelId ?? ""}>
                <option value="">Sem nível</option>
                {niveisSalariais.map((nv) => (
                  <option key={nv.id} value={nv.id}>
                    {nv.nome}
                    {nv.horaAula ? " (grade de professor)" : ""}
                  </option>
                ))}
              </Select>
            </CampoForm>
          )}
          <CampoForm label="Remuneração variável" htmlFor="esocial_remuneracaoVariavel" dica="Comissão, prêmio, produtividade… Vai na descrição do salário variável do eSocial (S-2200/S-2206).">
            <Input id="esocial_remuneracaoVariavel" name="esocial_remuneracaoVariavel" maxLength={999} placeholder="Comissão de 3% sobre as vendas" defaultValue={es.remuneracaoVariavel ?? ""} />
          </CampoForm>
          <CampoForm label="Tipo" htmlFor="tipoSalario">
            <Select id="tipoSalario" name="tipoSalario" defaultValue={v?.tipoSalario ?? "MENSAL"}>
              <option value="MENSAL">Mensalista</option>
              <option value="HORISTA">Horista</option>
              <option value="HORA_AULA">Professor (hora-aula)</option>
            </Select>
          </CampoForm>
          <CampoForm label="Horário de trabalho" htmlFor="horarioId" dica="Os horários da Configuração da empresa. Com um horário, as horas por mês e a jornada do eSocial saem dele.">
            <Select id="horarioId" name="horarioId" defaultValue={v?.horarioId ?? ""}>
              <option value="">Sem horário (informar as horas)</option>
              {horarios.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.nome} · {horasDoHorario(h).mensais} h/mês
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Aulas por semana (professor)" htmlFor="aulasSemanais" dica="Só no professor: o salário é o valor da hora-aula, e o mês é aulas × 4,5 semanas × valor + 1/6 de DSR.">
            <Input id="aulasSemanais" name="aulasSemanais" inputMode="numeric" maxLength={2} defaultValue={v?.aulasSemanais != null ? String(v.aulasSemanais) : ""} />
          </CampoForm>
          <CampoForm label="Hora-atividade (professor)" htmlFor="horaAtividade" dica="Conforme a convenção (ex.: 5%): sobre o mês das aulas, e o DSR de 1/6 incide sobre aulas + hora-atividade.">
            <Input id="horaAtividade" name="horaAtividade" inputMode="decimal" suffix="%" placeholder="Não tem" defaultValue={v?.horaAtividade != null ? String(Number(v.horaAtividade)).replace(".", ",") : ""} />
          </CampoForm>
          <CampoForm label="Horas por mês" htmlFor="horasMensais" dica="220 na jornada de 44 h semanais. Com horário escolhido, vale o do horário.">
            <Input id="horasMensais" name="horasMensais" inputMode="numeric" defaultValue={String(v?.horasMensais ?? 220)} />
          </CampoForm>
          <CampoForm label="Insalubridade" htmlFor="insalubridade">
            <Select id="insalubridade" name="insalubridade" defaultValue={v?.insalubridade ?? "NENHUM"}>
              <option value="NENHUM">Não tem</option>
              <option value="MINIMO">Grau mínimo (10%)</option>
              <option value="MEDIO">Grau médio (20%)</option>
              <option value="MAXIMO">Grau máximo (40%)</option>
            </Select>
          </CampoForm>
          <CampoForm label="Exposição a agente nocivo" htmlFor="grauExposicao" dica="Conforme o LTCAT. Com exposição, a empresa paga o adicional da aposentadoria especial e o grau vai no S-1200.">
            <Select id="grauExposicao" name="grauExposicao" defaultValue={v?.grauExposicao ?? "1"}>
              {Object.entries(GRAUS_DE_EXPOSICAO).map(([k, t]) => (
                <option key={k} value={k}>
                  {t}
                </option>
              ))}
            </Select>
          </CampoForm>
        </div>
      </BlocoDoContrato>

      <BlocoDoContrato titulo="Dependentes e eSocial">
        <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
          <CampoForm label="Dependentes para o IRRF" htmlFor="dependentesIrrf">
            <Input id="dependentesIrrf" name="dependentesIrrf" inputMode="numeric" defaultValue={String(v?.dependentesIrrf ?? 0)} />
          </CampoForm>
          <CampoForm label="Filhos para o salário-família" htmlFor="filhosSalarioFamilia" dica="Até 14 anos, ou inválidos.">
            <Input id="filhosSalarioFamilia" name="filhosSalarioFamilia" inputMode="numeric" defaultValue={String(v?.filhosSalarioFamilia ?? 0)} />
          </CampoForm>
          <CampoForm
            label="Matrícula no eSocial"
            htmlFor="matricula"
            dica="A mesma do evento de início (S-2200 ou S-2300). Sócio e autônomo sem S-2300: deixe vazia."
          >
            <Input id="matricula" name="matricula" maxLength={30} defaultValue={v?.matricula ?? ""} />
          </CampoForm>
          <CampoForm label="Categoria" htmlFor="categoria" dica="Tabela 1 do eSocial. Sócio, autônomo e estagiário não têm FGTS, férias, 13º nem rescisão.">
            <Select id="categoria" name="categoria" defaultValue={v?.categoria ?? "101"}>
              {CATEGORIAS.map(([k, r]) => (
                <option key={k} value={k}>
                  {r}
                </option>
              ))}
            </Select>
          </CampoForm>
        </div>
      </BlocoDoContrato>

      <BlocoDoContrato titulo="Dados para o eSocial">
        <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
          <CampoForm label="Sexo" htmlFor="esocial_sexo">
            <Select id="esocial_sexo" name="esocial_sexo" defaultValue={es.sexo ?? ""}>
              {opcoes(SEXOS)}
            </Select>
          </CampoForm>
          <CampoForm label="Raça/cor" htmlFor="esocial_racaCor">
            <Select id="esocial_racaCor" name="esocial_racaCor" defaultValue={es.racaCor ?? ""}>
              {opcoes(RACAS)}
            </Select>
          </CampoForm>
          <CampoForm label="Estado civil" htmlFor="esocial_estadoCivil">
            <Select id="esocial_estadoCivil" name="esocial_estadoCivil" defaultValue={es.estadoCivil ?? ""}>
              {opcoes(ESTADOS_CIVIS)}
            </Select>
          </CampoForm>
          <CampoForm
            label="Grau de instrução"
            htmlFor="esocial_grauInstrucao"
            dica={!es.grauInstrucao && grauSugerido ? `Sugerido pela escolaridade do cadastro: ${aberta?.education}` : undefined}
          >
            <Select id="esocial_grauInstrucao" name="esocial_grauInstrucao" defaultValue={grauSugerido ?? ""}>
              {opcoes(GRAUS_DE_INSTRUCAO)}
            </Select>
          </CampoForm>
          <CampoForm label="Município (código IBGE)" htmlFor="esocial_codigoMunicipio" dica="7 dígitos (4106902 é Curitiba).">
            <Input id="esocial_codigoMunicipio" name="esocial_codigoMunicipio" inputMode="numeric" maxLength={7} placeholder="4106902" defaultValue={es.codigoMunicipio ?? ""} />
          </CampoForm>
          <CampoForm label="Cargo" htmlFor="cargoId" dica="Os cargos com CBO ficam em DP › Configuração da empresa.">
            <Select id="cargoId" name="cargoId" defaultValue={cargoDaAberta?.cargoId ?? ""}>
              <option value="">{aberta ? "Mantém o do cadastro" : "Pelo nome digitado"}</option>
              {cargosDaEmpresa.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.cbo ? ` · CBO ${c.cbo}` : ""}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="CBO do cargo" htmlFor="esocial_cbo" dica="Em branco, vale o CBO do cargo escolhido.">
            <Input id="esocial_cbo" name="esocial_cbo" inputMode="numeric" maxLength={7} placeholder="6 dígitos" defaultValue={es.cbo ?? ""} />
          </CampoForm>
          <CampoForm label="Função" htmlFor="funcaoId" dica="Vai no S-2200 com o CBO da função.">
            <Select id="funcaoId" name="funcaoId" defaultValue={v?.funcaoId ?? ""}>
              <option value="">Sem função</option>
              {funcoesDaEmpresa.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome} · CBO {f.cbo}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Tipo de contrato" htmlFor="esocial_tipoContrato">
            <Select id="esocial_tipoContrato" name="esocial_tipoContrato" defaultValue={es.tipoContrato ?? "1"}>
              {TIPOS_DE_CONTRATO.map(([k, r]) => (
                <option key={k} value={k}>
                  {r}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Término (prazo determinado)" htmlFor="esocial_dataTermino">
            <CampoData id="esocial_dataTermino" name="esocial_dataTermino" defaultValue={es.dataTermino ?? ""} />
          </CampoForm>
          <CampoForm label="Tipo de jornada" htmlFor="esocial_tipoJornada">
            <Select id="esocial_tipoJornada" name="esocial_tipoJornada" defaultValue={es.tipoJornada ?? ""}>
              {opcoes(TIPOS_DE_JORNADA)}
            </Select>
          </CampoForm>
          <CampoForm label="Jornada por extenso" htmlFor="esocial_descricaoJornada">
            <Input id="esocial_descricaoJornada" name="esocial_descricaoJornada" maxLength={999} placeholder="Segunda a sexta, 08:00 às 17:48" defaultValue={es.descricaoJornada ?? ""} />
          </CampoForm>
        </div>
      </BlocoDoContrato>

      <BlocoDoContrato titulo="Estágio">
        <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
          <CampoForm label="Natureza" htmlFor="esocial_estagioNatureza">
            <Select id="esocial_estagioNatureza" name="esocial_estagioNatureza" defaultValue={es.estagioNatureza ?? ""}>
              {opcoes(NATUREZAS_DE_ESTAGIO)}
            </Select>
          </CampoForm>
          <CampoForm label="Nível" htmlFor="esocial_estagioNivel">
            <Select id="esocial_estagioNivel" name="esocial_estagioNivel" defaultValue={es.estagioNivel ?? ""}>
              {opcoes(NIVEIS_DE_ESTAGIO)}
            </Select>
          </CampoForm>
          <CampoForm label="Área de atuação" htmlFor="esocial_estagioArea">
            <Input id="esocial_estagioArea" name="esocial_estagioArea" maxLength={100} defaultValue={es.estagioArea ?? ""} />
          </CampoForm>
          <CampoForm label="Previsão de término" htmlFor="esocial_estagioPrevisaoTermino">
            <CampoData id="esocial_estagioPrevisaoTermino" name="esocial_estagioPrevisaoTermino" defaultValue={es.estagioPrevisaoTermino ?? ""} />
          </CampoForm>
          <CampoForm label="CNPJ da instituição de ensino" htmlFor="esocial_estagioCnpjInstituicao">
            <Input id="esocial_estagioCnpjInstituicao" name="esocial_estagioCnpjInstituicao" inputMode="numeric" maxLength={18} defaultValue={es.estagioCnpjInstituicao ?? ""} />
          </CampoForm>
          <CampoForm label="CNPJ do agente de integração" htmlFor="esocial_estagioCnpjAgente" dica="CIEE, IEL…, quando houver.">
            <Input id="esocial_estagioCnpjAgente" name="esocial_estagioCnpjAgente" inputMode="numeric" maxLength={18} defaultValue={es.estagioCnpjAgente ?? ""} />
          </CampoForm>
          <CampoForm label="CPF do supervisor" htmlFor="esocial_estagioCpfSupervisor">
            <Input id="esocial_estagioCpfSupervisor" name="esocial_estagioCpfSupervisor" inputMode="numeric" maxLength={14} defaultValue={es.estagioCpfSupervisor ?? ""} />
          </CampoForm>
          <CampoForm label="Apólice do seguro" htmlFor="esocial_estagioApolice">
            <Input id="esocial_estagioApolice" name="esocial_estagioApolice" maxLength={30} defaultValue={es.estagioApolice ?? ""} />
          </CampoForm>
        </div>
      </BlocoDoContrato>

      <BlocoDoContrato titulo="Conta para o pagamento">
        {/* Banco, agência e os dígitos têm tamanho fixo: completos, o
            cursor pula para o próximo campo (data-pular). A conta varia
            de banco para banco e não pula. */}
        <div className="grid gap-3 grid-cols-[88px_minmax(0,1fr)_64px] sm:grid-cols-[88px_minmax(0,1fr)_64px_minmax(0,1.5fr)_64px]">
          <CampoForm label="Banco" htmlFor="bancoCodigo" dica="O código de 3 dígitos do banco (ex.: 341).">
            <Input id="bancoCodigo" name="bancoCodigo" inputMode="numeric" maxLength={3} placeholder="341" data-pular defaultValue={v?.bancoCodigo ?? (aberta?.bankName?.match(/\d{3}/)?.[0] ?? "")} />
          </CampoForm>
          <CampoForm label="Agência" htmlFor="agencia">
            <Input id="agencia" name="agencia" inputMode="numeric" maxLength={4} data-pular defaultValue={v?.agencia ?? (aberta?.bankAgency?.replace(/\D/g, "") ?? "")} />
          </CampoForm>
          <CampoForm label="Dígito" htmlFor="agenciaDigito">
            <Input id="agenciaDigito" name="agenciaDigito" maxLength={1} data-pular defaultValue={v?.agenciaDigito ?? ""} />
          </CampoForm>
          <CampoForm label="Conta" htmlFor="conta">
            <Input id="conta" name="conta" inputMode="numeric" maxLength={20} defaultValue={v?.conta ?? (aberta?.bankAccount?.replace(/\D/g, "") ?? "")} />
          </CampoForm>
          <CampoForm label="Dígito" htmlFor="contaDigito">
            <Input id="contaDigito" name="contaDigito" maxLength={1} data-pular defaultValue={v?.contaDigito ?? ""} />
          </CampoForm>
        </div>
        {/* "O banco é o código de 3 dígitos" saiu do lado do campo e foi para
            o "?" do Banco (17/11/2026, melhoria-707). */}
        <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2 sm:items-end mt-4">
          <CampoForm label="Tipo de conta" htmlFor="tipoConta">
            <Select id="tipoConta" name="tipoConta" defaultValue={v?.tipoConta ?? (/poup/i.test(aberta?.bankAccountType ?? "") ? "POUPANCA" : "CORRENTE")}>
              <option value="CORRENTE">Conta corrente</option>
              <option value="POUPANCA">Poupança</option>
            </Select>
          </CampoForm>
        </div>
        {!v && aberta?.bankName && (
          <p className="text-fs-2 text-fg-muted mt-3">
            No cadastro da pessoa: {aberta?.bankName}
            {aberta?.bankAgency ? `, agência ${aberta?.bankAgency}` : ""}
            {aberta?.bankAccount ? `, conta ${aberta?.bankAccount}` : ""}. Confira o código do banco e os dígitos.
          </p>
        )}
      </BlocoDoContrato>

      <BlocoDoContrato titulo="Centro de custo">
        <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
          <CampoForm label="Centro de custo" htmlFor="costCenterId" dica="Os centros de custo do BPO da empresa. A contabilização e o resumo da folha saem por centro.">
            <Select id="costCenterId" name="costCenterId" defaultValue={v?.costCenterId ?? ""}>
              <option value="">Sem centro de custo</option>
              {centrosDeCusto.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code ? `${c.code} · ${c.name}` : c.name}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Departamento" htmlFor="departamento">
            <Input id="departamento" name="departamento" maxLength={80} defaultValue={v?.departamento ?? ""} />
          </CampoForm>
          {ambientesDeTrabalho.length > 0 && (
            <CampoForm label="Ambiente de trabalho (SST)" htmlFor="ambienteId" dica="Os ambientes do LTCAT (DP › Configuração da empresa). O S-2240 do colaborador sai deste ambiente.">
              <Select id="ambienteId" name="ambienteId" defaultValue={v?.ambienteId ?? ""}>
                <option value="">Sem ambiente</option>
                {ambientesDeTrabalho.map((amb) => (
                  <option key={amb.id} value={amb.id}>
                    {amb.nome}
                  </option>
                ))}
              </Select>
            </CampoForm>
          )}
        </div>
        {centrosDeCusto.length === 0 && <p className="text-fs-2 text-fg-muted mt-2">A empresa ainda não tem centros de custo: cadastre no BPO para escolher aqui.</p>}
      </BlocoDoContrato>

      <BlocoDoContrato titulo="Rubricas fixas">
        <RubricasFixasDoContrato
          key={aberta?.id ?? "novo"}
          rubricas={paraFixar}
          mesPadrao={mesAtual()}
          iniciais={fixasDaPessoa.map((f) => ({
            rubricaId: f.rubricaId,
            quantidade: decimalTexto(f.quantidade),
            valor: decimalTexto(f.valor, 2),
            inicio: f.inicio,
            fim: f.fim ?? "",
            observacao: f.observacao ?? "",
          }))}
        />
      </BlocoDoContrato>

      <BlocoDoContrato titulo="Adicionais">
        <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
          <Checkbox id="periculosidade" name="periculosidade" label="Periculosidade (30% do salário)" defaultChecked={v?.periculosidade ?? false} />
          <Checkbox id="valeTransporte" name="valeTransporte" label="Vale-transporte (desconta 6% do salário)" defaultChecked={v?.valeTransporte ?? false} />
          <Checkbox id="aprendiz" name="aprendiz" label="Aprendiz (FGTS de 2%)" defaultChecked={v?.aprendiz ?? false} />
          <Checkbox
            id="contribuicaoSindical"
            name="contribuicaoSindical"
            label="Autorizou a contribuição sindical (desconta um dia no mês da convenção)"
            defaultChecked={v?.contribuicaoSindical ?? false}
          />
        </div>
        <CampoForm
          label="Previdência complementar (por mês)"
          htmlFor="previdenciaComplementar"
          className="mt-4 max-w-xs"
          dica="A contribuição do empregado ao PGBL ou fundo de pensão: desconta na folha e deduz da base do IRRF."
        >
          <Input
            id="previdenciaComplementar"
            name="previdenciaComplementar"
            inputMode="decimal"
            prefix="R$"
            placeholder="0,00"
            defaultValue={v?.previdenciaComplementar != null ? reais(Number(v.previdenciaComplementar)) : ""}
          />
        </CampoForm>
        <CampoForm label="CNPJ da entidade de previdência" htmlFor="previdenciaCnpj" className="mt-4 max-w-xs" dica="Vai no S-1210 com o valor deduzido do IRRF.">
          <Input id="previdenciaCnpj" name="previdenciaCnpj" inputMode="numeric" maxLength={18} defaultValue={v?.previdenciaCnpj ?? ""} />
        </CampoForm>
        <CampoForm
          label="Custo diário do vale-transporte"
          htmlFor="vtCustoDiario"
          className="mt-4 max-w-xs"
          dica="As tarifas de ida e volta somadas. O desconto de 6% fica limitado a este custo × os dias úteis trabalhados, e o pedido do mês sai daqui."
        >
          <Input id="vtCustoDiario" name="vtCustoDiario" inputMode="decimal" prefix="R$" placeholder="0,00" defaultValue={v?.vtCustoDiario != null ? reais(Number(v.vtCustoDiario)) : ""} />
        </CampoForm>
        <CampoForm label="Observações" htmlFor="observacoes" className="mt-4">
          <Textarea id="observacoes" name="observacoes" rows={2} defaultValue={v?.observacoes ?? ""} />
        </CampoForm>
      </BlocoDoContrato>
    </>
  );

  return (
    <PageContainer>
      {cabecalho}
      {fileiraDaEmpresa}
      {params.pessoa && <AvisoDaPessoaForaDaTela fora={foraDaTela} tela="contrato" personId={params.pessoa} />}
      {/* Só pelo "Também em…": consulta; as ações que mexem na folha são do DP (08/12/2026, BUG-1273). */}
      {tela.semFolha && (
        <Aviso tom="neutro" className="mb-4">
          {tela.semFolha}
        </Aviso>
      )}
      {/* O resumo da empresa, do Quadro de pessoal (etapa 2 do DP único). */}
      <FaixaDeTotais itens={numerosDoResumo(resumo)} rotulosInteiros />
      {/* Com o salário restrito, as seções com valores da folha somem; o aviso diz por quê. */}
      {restrito !== null && (
        <Aviso tom="neutro" className="mt-4">
          <strong className="font-medium">Salário restrito.</strong> {TEXTO_DO_SALARIO_RESTRITO[restrito]}
        </Aviso>
      )}
      <Secao
        titulo="Colaboradores"
        contagem={pessoas.length}
        detalhe={
          pessoas.length === 0
            ? undefined
            : semContrato === 0
              ? "Todos com contrato"
              : `${comContrato} com contrato · ${semContrato} sem contrato (fora do cálculo)`
        }
        acao={
          tela.podeAgir ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button href="/dp2/colaboradores?novo=1" scroll={false} size="sm">
                <Plus size={14} aria-hidden="true" />
                Novo colaborador
              </Button>
              <ImportarDoEsocial companyId={tela.empresa.id} cnpj={cnpjDaEmpresa} empresa={tela.empresa.nome} />
            </div>
          ) : undefined
        }
      >
        {pessoas.length === 0 ? (
          <VazioDeSecao>Nenhum colaborador nesta empresa.</VazioDeSecao>
        ) : (
          <TabelaPadrao>
            <table className="w-full min-w-[720px]">
              <thead>
                <tr>
                  <th className={TH}>Nome</th>
                  <th className={TH}>Admissão</th>
                  <th className={`${TH_NUM} pr-10`}>Salário</th>
                  <th className={TH}>Contrato</th>
                  <th className={TH}>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pessoas.map((p) => (
                  <tr key={p.id} className={`${TR} ${p.id === params.pessoa ? "bg-surface-hover" : ""}`}>
                    <td className={`${TD} align-middle`}>
                      <Link href={`/dp2/colaboradores?pessoa=${p.id}`} scroll={false} className="text-brand hover:underline font-medium">
                        {p.name}
                      </Link>
                      {!p.active && <span className="text-fg-muted"> · inativo</span>}
                      {p.dismissalDate && <span className="text-fg-muted"> · desligado em {formatCalendarDate(p.dismissalDate)}</span>}
                    </td>
                    <td className={`${TD} align-middle tabular-nums`}>{p.admissionDate ? formatCalendarDate(p.admissionDate) : "—"}</td>
                    <td className={`${TD_NUM} align-middle pr-10`}>
                      {!p.dp2Vinculo
                        ? "—"
                        : escondeSalario
                          ? <span className="text-fg-muted">Restrito</span>
                          : `${brl(Number(p.dp2Vinculo.salarioBase))}${p.dp2Vinculo.tipoSalario === "HORISTA" ? "/h" : p.dp2Vinculo.tipoSalario === "HORA_AULA" ? "/aula" : ""}`}
                    </td>
                    <td className={`${TD} align-middle`}>
                      {p.dp2Vinculo ? (
                        <span className="flex flex-wrap gap-1">
                          <Selo tom="sucesso">Com contrato</Selo>
                          {p.dp2Vinculo.dependentesIrrf > 0 && <Selo tom="neutro">{p.dp2Vinculo.dependentesIrrf} dep.</Selo>}
                          {NOME_DA_INSALUBRIDADE[p.dp2Vinculo.insalubridade] && <Selo tom="neutro">{NOME_DA_INSALUBRIDADE[p.dp2Vinculo.insalubridade]}</Selo>}
                          {p.dp2Vinculo.periculosidade && <Selo tom="neutro">Periculosidade</Selo>}
                          {expostoANocivo(p.dp2Vinculo.grauExposicao) && <Selo tom="neutro">Agente nocivo</Selo>}
                          {aposentadoDe.has(p.id) && <Selo tom="neutro">Aposentado(a)</Selo>}
                        </span>
                      ) : (
                        <Selo tom="atencao">Sem contrato</Selo>
                      )}
                    </td>
                    <td className={TD}>
                      <span className="flex flex-wrap justify-end gap-2">
                        <Button href={enderecoDe("pessoa", p)} variant="ghost" size="sm" aria-label={`Abrir a ficha de ${p.name}`}>
                          <UserRound size={14} aria-hidden="true" />
                          Ficha
                        </Button>
                        <Button href={`/dp2/colaboradores?pessoa=${p.id}`} scroll={false} variant="secondary" size="sm" aria-label={`Editar o contrato de ${p.name}`}>
                          <Pencil size={14} aria-hidden="true" />
                          Editar
                        </Button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </Secao>

      {!escondeSalario && transparencia.empregados > 0 && (
        <Secao
          titulo="Transparência salarial (Lei 14.611/2023)"
          detalhe={`${transparencia.empregados} empregado(s) · ${transparencia.obrigada ? "relatório obrigatório" : "prévia"}`}
          apoio={
            transparencia.obrigada
              ? "A empresa publica o relatório semestral do Ministério do Trabalho. Confira aqui antes."
              : `O relatório semestral é obrigatório a partir de ${LIMITE_DA_LEI} empregados. A conferência vale como prévia.`
          }
        >
          <TabelaPadrao>
            <table className="w-full min-w-[720px]">
              <thead>
                <tr>
                  <th className={TH}>Cargo</th>
                  <th className={TH_NUM}>Mulheres</th>
                  <th className={TH_NUM}>Média</th>
                  <th className={TH_NUM}>Homens</th>
                  <th className={TH_NUM}>Média</th>
                  <th className={TH_NUM}>Mulheres ÷ homens</th>
                </tr>
              </thead>
              <tbody>
                {transparencia.porCargo.map((l) => (
                  <tr key={l.cargo} className={TR}>
                    <td className={TD}>{l.cargo}</td>
                    <td className={TD_NUM}>{l.mulheres}</td>
                    <td className={TD_NUM}>{l.mediaMulheres !== null ? brl(l.mediaMulheres) : "—"}</td>
                    <td className={TD_NUM}>{l.homens}</td>
                    <td className={TD_NUM}>{l.mediaHomens !== null ? brl(l.mediaHomens) : "—"}</td>
                    <td className={`${TD_NUM} ${l.razao !== null && l.razao < 100 ? "text-warning-fg font-medium" : ""}`}>{pctTransp(l.razao)}</td>
                  </tr>
                ))}
                <tr className={`${TR} font-semibold`}>
                  <td className={TD}>Empresa</td>
                  <td className={TD_NUM} />
                  <td className={TD_NUM}>{transparencia.geral.mediaMulheres !== null ? brl(transparencia.geral.mediaMulheres) : "—"}</td>
                  <td className={TD_NUM} />
                  <td className={TD_NUM}>{transparencia.geral.mediaHomens !== null ? brl(transparencia.geral.mediaHomens) : "—"}</td>
                  <td className={TD_NUM}>{pctTransp(transparencia.geral.razao)}</td>
                </tr>
              </tbody>
            </table>
          </TabelaPadrao>
          <p className="mt-3 text-fs-2 text-fg-muted">
            Por raça/cor:{" "}
            {transparencia.porRaca.map((r) => `${r.racaCor} ${r.pessoas} (média ${brl(r.media)})`).join(" · ")}
            {transparencia.semSexo > 0 ? `. ${transparencia.semSexo} sem sexo nos dados do eSocial do contrato: ficaram fora da comparação.` : "."} Salário do contrato; horista em mês pelas horas mensais; professor pelo mês das aulas.
          </p>
        </Secao>
      )}

      {!escondeSalario && pessoas.some((p) => p.dp2Vinculo) && (
        <Secao titulo="Documentos do contrato" apoio="A ficha de registro de empregado, o contrato de experiência, a ficha de atualização da CTPS e o histórico PPP em PDF, do cadastro e do contrato do DP. Guardar nos Arquivos põe o documento na pasta Departamento Pessoal da empresa. O que faltar no cadastro sai com um traço. O contrato de experiência sai do contrato por prazo determinado (tipo 2 e data de término nos dados do eSocial), com o termo de prorrogação no fim. O histórico PPP junta os S-2240 e os ASOs gerados em DP › eSocial.">
          <form action="/api/dp2/documentos" method="get" target="_blank" className="flex flex-wrap items-end gap-4">
            <CampoForm label="Colaborador" htmlFor="doc-pessoa">
              <Select id="doc-pessoa" name="pessoa" defaultValue="" required>
                <option value="" disabled>
                  Escolha…
                </option>
                {pessoas
                  .filter((p) => p.dp2Vinculo)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </Select>
            </CampoForm>
            <CampoForm label="Documento" htmlFor="doc-tipo">
              <Select id="doc-tipo" name="tipo" defaultValue="FICHA">
                <option value="FICHA">Ficha de registro de empregado</option>
                <option value="EXPERIENCIA">Contrato de experiência</option>
                <option value="CTPS">Ficha de atualização da CTPS</option>
                <option value="PPP">Histórico PPP (S-2240 e ASO)</option>
              </Select>
            </CampoForm>
            <Button type="submit" variant="secondary">
              Baixar (PDF)
            </Button>
            <Button href={`/api/dp2/quadro-de-horario?empresa=${tela.empresa.id}`} variant="ghost" download>
              Quadro de horário da empresa (PDF)
            </Button>
          </form>
          <form action="/api/dp2/movimentacao" method="get" target="_blank" className="mt-4 flex flex-wrap items-end gap-4">
            <input type="hidden" name="empresa" value={tela.empresa.id} />
            <CampoForm label="Movimentação de empregados: de" htmlFor="mov-de">
              <CampoData id="mov-de" name="de" required />
            </CampoForm>
            <CampoForm label="Até" htmlFor="mov-ate">
              <CampoData id="mov-ate" name="ate" required />
            </CampoForm>
            <Button type="submit" variant="ghost">
              Movimentação (PDF)
            </Button>
          </form>
          {tela.podeAgir && (
            <FormularioDoDp2 acao={guardarDocumentoAction} rotulo="Guardar nos Arquivos" rotuloEnviando="Guardando…" variante="secondary" className="mt-4">
              <input type="hidden" name="companyId" value={tela.empresa.id} />
              <div className="flex flex-wrap items-end gap-4">
                <CampoForm label="Colaborador" htmlFor="gd-pessoa">
                  <Select id="gd-pessoa" name="pessoa" defaultValue="">
                    <option value="">— (no quadro de horário)</option>
                    {pessoas
                      .filter((p) => p.dp2Vinculo)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Documento" htmlFor="gd-tipo">
                  <Select id="gd-tipo" name="tipo" defaultValue="FICHA">
                    <option value="FICHA">Ficha de registro de empregado</option>
                    <option value="EXPERIENCIA">Contrato de experiência</option>
                    <option value="CTPS">Ficha de atualização da CTPS</option>
                    <option value="PPP">Histórico PPP (S-2240 e ASO)</option>
                    <option value="QUADRO">Quadro de horário da empresa</option>
                    <option value="MOVIMENTACAO">Movimentação de empregados (período)</option>
                  </Select>
                </CampoForm>
                <CampoForm label="De (movimentação)" htmlFor="gd-de">
                  <CampoData id="gd-de" name="de" />
                </CampoForm>
                <CampoForm label="Até" htmlFor="gd-ate">
                  <CampoData id="gd-ate" name="ate" />
                </CampoForm>
              </div>
            </FormularioDoDp2>
          )}
        </Secao>
      )}

      {!escondeSalario && pessoas.some((p) => p.dp2Vinculo) && (
        <Secao titulo="Termo de quitação anual" apoio="O termo do art. 507-B da CLT, com o que as competências fechadas do ano pagaram a cada colaborador, para assinar com o sindicato da categoria.">
          <form action="/api/dp2/quitacao" method="get" target="_blank" className="flex flex-wrap items-end gap-4">
            <CampoForm label="Colaborador" htmlFor="quit-pessoa">
              <Select id="quit-pessoa" name="pessoa" defaultValue="" required>
                <option value="" disabled>
                  Escolha…
                </option>
                {pessoas
                  .filter((p) => p.dp2Vinculo)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </Select>
            </CampoForm>
            <CampoForm label="Ano" htmlFor="quit-ano">
              <Input id="quit-ano" name="ano" inputMode="numeric" maxLength={4} defaultValue={String(new Date().getFullYear() - 1)} required />
            </CampoForm>
            <Button type="submit" variant="secondary">
              Baixar termo (PDF)
            </Button>
          </form>
        </Secao>
      )}

      {!escondeSalario && pessoas.some((p) => p.dp2Vinculo) && (
        <Secao
          titulo="Ficha financeira anual"
          apoio="Cada rubrica mês a mês, com o 13º, as férias e a rescisão do ano, os totais e as bases de INSS, IRRF e FGTS. Só entram as competências fechadas, os recibos de férias e a rescisão gravados (funcionalidade-861)."
        >
          <FormularioDeDownload action="/api/dp2/ficha-financeira" className="flex flex-wrap items-end gap-4">
            <CampoForm label="Colaborador" htmlFor="ficha-pessoa">
              <Select id="ficha-pessoa" name="pessoa" defaultValue="" required>
                <option value="" disabled>
                  Escolha…
                </option>
                {pessoas
                  .filter((p) => p.dp2Vinculo)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </Select>
            </CampoForm>
            <CampoForm label="Ano" htmlFor="ficha-ano">
              <Input id="ficha-ano" name="ano" inputMode="numeric" maxLength={4} defaultValue={String(new Date().getFullYear())} required />
            </CampoForm>
            <Button type="submit" variant="secondary" name="formato" value="pdf">
              Ficha em PDF
            </Button>
            <Button type="submit" variant="ghost" name="formato" value="xlsx">
              Ficha em Excel
            </Button>
          </FormularioDeDownload>
        </Secao>
      )}

      {!escondeSalario && pessoas.some((p) => p.dp2Vinculo) && (
        <Secao
          titulo="Informe de rendimentos"
          apoio="O comprovante anual de rendimentos e de IRRF no modelo da Receita, pelo regime de caixa: as folhas fechadas pagas no ano (dezembro conta no ano seguinte, se não tiver a data de pagamento) e a rescisão gravada."
        >
          <form action="/api/dp2/informe-rendimentos" method="get" target="_blank" className="flex flex-wrap items-end gap-4">
            <CampoForm label="Colaborador" htmlFor="informe-pessoa">
              <Select id="informe-pessoa" name="pessoa" defaultValue="" required>
                <option value="" disabled>
                  Escolha…
                </option>
                {pessoas
                  .filter((p) => p.dp2Vinculo)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </Select>
            </CampoForm>
            <CampoForm label="Ano-calendário" htmlFor="informe-ano">
              <Input id="informe-ano" name="ano" inputMode="numeric" maxLength={4} defaultValue={String(new Date().getFullYear() - 1)} required />
            </CampoForm>
            <Button type="submit" variant="secondary">
              Informe em PDF
            </Button>
          </form>
        </Secao>
      )}

      {!escondeSalario && pessoas.some((p) => p.dp2Vinculo) && (
        <Secao titulo="Relatórios cadastrais" apoio="A relação de empregados da empresa e a ficha cadastral do colaborador, com documentos, contrato e dependentes.">
          <div className="mb-4 flex flex-wrap gap-2">
            <Button href={`/api/dp2/cadastrais?empresa=${empresaId}&relatorio=empregados&formato=pdf`} variant="secondary" size="sm" download>
              Relação de empregados (PDF)
            </Button>
            <Button href={`/api/dp2/cadastrais?empresa=${empresaId}&relatorio=empregados&formato=xlsx`} variant="ghost" size="sm" download>
              Relação de empregados (Excel)
            </Button>
            <Button href={`/api/dp2/cadastrais?empresa=${empresaId}&relatorio=empregados&formato=xlsx&todos=1`} variant="ghost" size="sm" download>
              Com os desligados (Excel)
            </Button>
          </div>
          <form action="/api/dp2/cadastrais" method="get" target="_blank" className="flex flex-wrap items-end gap-4">
            <input type="hidden" name="empresa" value={empresaId} />
            <input type="hidden" name="relatorio" value="ficha" />
            <CampoForm label="Colaborador" htmlFor="cadastral-pessoa">
              <Select id="cadastral-pessoa" name="pessoa" defaultValue="" required>
                <option value="" disabled>
                  Escolha…
                </option>
                {pessoas
                  .filter((p) => p.dp2Vinculo)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </Select>
            </CampoForm>
            <Button type="submit" variant="secondary">
              Ficha do colaborador (PDF)
            </Button>
          </form>
        </Secao>
      )}

      {pessoas.length > 0 && (
        <Secao
          titulo="Advertências e suspensões"
          apoio="O registro na ficha e o documento para assinatura. Os dias da suspensão saem do salário quando a folha do mês é calculada."
        >
          {ocorrencias.length > 0 && (
            <TabelaPadrao className="mb-4">
              <table className="w-full min-w-[720px]">
                <thead>
                  <tr>
                    <th className={TH}>Colaborador</th>
                    <th className={TH}>Tipo</th>
                    <th className={TH}>Data</th>
                    <th className={TH}>Motivo</th>
                    <th className={TH}>
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {ocorrencias.map((o) => (
                    <tr key={o.id} className={TR}>
                      <td className={`${TD} align-middle`}>{nomeDaPessoa.get(o.personId) ?? "Fora desta empresa"}</td>
                      <td className={`${TD} align-middle`}>
                        <Selo tom={o.tipo === "SUSPENSAO" ? "perigo" : "atencao"}>{o.tipo === "SUSPENSAO" ? `Suspensão · ${o.dias} dia(s)` : "Advertência"}</Selo>
                      </td>
                      <td className={`${TD} align-middle tabular-nums`}>{formatCalendarDate(o.data)}</td>
                      <td className={`${TD} align-middle max-w-[320px] truncate`} title={o.motivo}>
                        {o.motivo}
                      </td>
                      <td className={TD}>
                        <span className="inline-flex gap-2">
                          <Button href={`/api/dp2/ocorrencias/${o.id}`} variant="secondary" size="sm" download>
                            Documento (PDF)
                          </Button>
                          {tela.podeAgir && (
                            <FormularioDoDp2
                              acao={excluirOcorrenciaAction}
                              rotulo="Excluir"
                              rotuloEnviando="Excluindo…"
                              variante="secondary"
                              tamanho="sm"
                              confirmar={{ titulo: "Excluir a ocorrência?", texto: "Ela sai da ficha do colaborador. Se era suspensão de um mês já calculado, calcule a folha de novo.", rotulo: "Excluir" }}
                            >
                              <input type="hidden" name="ocorrenciaId" value={o.id} />
                            </FormularioDoDp2>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
          {(tela.podeAgir || tela.semFolha) && (
            <FormularioDoDp2 acao={registrarOcorrenciaAction} rotulo="Registrar" rotuloEnviando="Registrando…" variante="secondary" bloqueado={tela.semFolha ?? undefined}>
              <input type="hidden" name="companyId" value={empresaId} />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <CampoForm label="Colaborador" htmlFor="oc-personId">
                  <Select id="oc-personId" name="personId" defaultValue="" required>
                    <option value="" disabled>
                      Escolha…
                    </option>
                    {pessoas
                      .filter((p) => p.dp2Vinculo && !p.dismissalDate)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Tipo" htmlFor="oc-tipo">
                  <Select id="oc-tipo" name="tipo" defaultValue="ADVERTENCIA">
                    <option value="ADVERTENCIA">Advertência</option>
                    <option value="SUSPENSAO">Suspensão</option>
                  </Select>
                </CampoForm>
                <CampoForm label="Data (ou início da suspensão)" htmlFor="oc-data">
                  <CampoData id="oc-data" name="data" required />
                </CampoForm>
                <CampoForm label="Dias de suspensão" htmlFor="oc-dias" dica="Só na suspensão: de 1 a 30 dias seguidos.">
                  <Input id="oc-dias" name="dias" inputMode="numeric" maxLength={2} />
                </CampoForm>
              </div>
              <CampoForm label="Motivo" htmlFor="oc-motivo" className="mt-4" dica="O fato e quando aconteceu: vai no documento.">
                <Textarea id="oc-motivo" name="motivo" rows={3} required />
              </CampoForm>
            </FormularioDoDp2>
          )}
        </Secao>
      )}

      {/* Atestados e faltas (08/12/2026, decisão do Kauan no DP único): o registro
          por dia que a Academia e o Meu dia leem. Logo depois das advertências:
          as duas são a ficha do dia a dia do colaborador. */}
      {pessoas.length > 0 && (
        <AtestadosEFaltas
          tenantId={tela.tenantId}
          companyId={empresaId}
          podeAgir={tela.podeAgir}
          semFolha={tela.semFolha}
          verCid={verCid}
          pessoas={pessoas.filter((p) => p.dp2Vinculo && p.active && !p.dismissalDate).map((p) => ({ id: p.id, name: p.name }))}
          hoje={hojeIsoDoEscritorio()}
          de={params.ausDe}
          ate={params.ausAte}
        />
      )}

      {pessoas.length > 0 && (
        <Secao
          titulo="Licença-prêmio"
          apoio="O direito vem da convenção da empresa (a cada tantos anos de casa, tantos dias). O gozo é licença remunerada, com o salário normal (S-2230 motivo 16). O pagamento em dinheiro entra na folha do mês, sem INSS, FGTS e IRRF."
        >
          {!regraDaLicenca ? (
            <p className="text-fs-3 text-fg-muted">
              A convenção da empresa não tem licença-prêmio. Para usar, informe os anos de casa e os dias na convenção, em{" "}
              <Link href="/dp2/convencoes" className="underline">
                DP › Convenções
              </Link>
              .
            </p>
          ) : (
            <>
              <p className="text-fs-3 text-fg-muted mb-3">
                Regra da convenção: {regraDaLicenca.dias} dia(s) a cada {regraDaLicenca.anos} ano(s) de casa.
              </p>
              <TabelaPadrao className="mb-4">
                <table className="w-full min-w-[720px]">
                  <thead>
                    <tr>
                      <th className={TH}>Colaborador</th>
                      <th className={TH_NUM}>Períodos</th>
                      <th className={TH_NUM}>Direito</th>
                      <th className={TH_NUM}>Gozados</th>
                      <th className={TH_NUM}>Pagos</th>
                      <th className={TH_NUM}>Saldo</th>
                      <th className={TH}>Próximo período</th>
                    </tr>
                  </thead>
                  <tbody>
                    {saldosDaLicenca.map(({ p, s }) => (
                      <tr key={p.id} className={TR}>
                        <td className={TD}>{p.name}</td>
                        <td className={TD_NUM}>{s.periodos}</td>
                        <td className={TD_NUM}>{s.direito} d</td>
                        <td className={TD_NUM}>{s.gozados} d</td>
                        <td className={TD_NUM}>{s.pagos} d</td>
                        <td className={TD_NUM}>{s.saldo > 0 ? <Selo tom="sucesso">{s.saldo} d</Selo> : "0 d"}</td>
                        <td className={`${TD} tabular-nums`}>{s.proximoPeriodo.split("-").reverse().join("/")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabelaPadrao>
              {usosDaLicenca.length > 0 && (
                <TabelaPadrao className="mb-4">
                  <table className="w-full min-w-[640px]">
                    <thead>
                      <tr>
                        <th className={TH}>Colaborador</th>
                        <th className={TH}>Registro</th>
                        <th className={TH}>Data</th>
                        <th className={TH_NUM}>Dias</th>
                        <th className={TH}>
                          <span className="sr-only">Ações</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {usosDaLicenca.map((o) => (
                        <tr key={o.id} className={TR}>
                          <td className={`${TD} align-middle`}>{nomeDaPessoa.get(o.personId) ?? "Fora desta empresa"}</td>
                          <td className={`${TD} align-middle`}>
                            <Selo tom="neutro">{NOME_DO_USO[o.tipo as TipoDeUsoDaLicenca] ?? o.tipo}</Selo>
                          </td>
                          <td className={`${TD} align-middle tabular-nums`}>{formatCalendarDate(o.data)}</td>
                          <td className={`${TD_NUM} align-middle`}>{o.dias}</td>
                          <td className={TD}>
                            {tela.podeAgir && (
                              <FormularioDoDp2
                                acao={excluirOcorrenciaAction}
                                rotulo="Excluir"
                                rotuloEnviando="Excluindo…"
                                variante="secondary"
                                tamanho="sm"
                                confirmar={{ titulo: "Excluir o registro?", texto: "Os dias voltam para o saldo. O S-2230 gerado e a folha já calculada não mudam sozinhos: confira o eSocial e calcule a folha de novo.", rotulo: "Excluir" }}
                              >
                                <input type="hidden" name="ocorrenciaId" value={o.id} />
                              </FormularioDoDp2>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TabelaPadrao>
              )}
              {tela.podeAgir && (
                <FormularioDoDp2 acao={registrarLicencaPremioAction} rotulo="Registrar" rotuloEnviando="Registrando…" variante="secondary">
                  <input type="hidden" name="companyId" value={empresaId} />
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <CampoForm label="Colaborador" htmlFor="lp-personId">
                      <Select id="lp-personId" name="personId" defaultValue="" required>
                        <option value="" disabled>
                          Escolha…
                        </option>
                        {saldosDaLicenca
                          .filter(({ s }) => s.saldo > 0)
                          .map(({ p, s }) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({s.saldo} d)
                            </option>
                          ))}
                      </Select>
                    </CampoForm>
                    <CampoForm label="Registro" htmlFor="lp-tipo">
                      <Select id="lp-tipo" name="tipo" defaultValue="LICENCA_PREMIO_GOZO">
                        <option value="LICENCA_PREMIO_GOZO">Gozo (licença remunerada)</option>
                        <option value="LICENCA_PREMIO_PAGA">Pagamento em dinheiro</option>
                      </Select>
                    </CampoForm>
                    <CampoForm label="Início do gozo ou data do pagamento" htmlFor="lp-data" dica="O pagamento entra na folha do mês desta data.">
                      <CampoData id="lp-data" name="data" required />
                    </CampoForm>
                    <CampoForm label="Dias" htmlFor="lp-dias">
                      <Input id="lp-dias" name="dias" inputMode="numeric" maxLength={3} required />
                    </CampoForm>
                  </div>
                  <CampoForm label="Observação" htmlFor="lp-obs" className="mt-4">
                    <Input id="lp-obs" name="observacao" maxLength={500} />
                  </CampoForm>
                  <div className="mt-3">
                    <Checkbox id="lp-s2230" name="gerarS2230" label="No gozo, gerar o S-2230 (licença remunerada, motivo 16)" defaultChecked />
                  </div>
                </FormularioDoDp2>
              )}
            </>
          )}
        </Secao>
      )}

      {pessoas.length > 0 && (
        <Secao
          titulo="Aposentadoria"
          apoio="O aposentado que continua trabalhando segue com INSS e FGTS normais, e o cálculo do mês avisa. Na incapacidade permanente o contrato fica suspenso (S-2230 motivo 06). A aposentadoria especial depende do grau de exposição a agente nocivo no contrato, o mesmo do S-2240: ele gera o adicional do GILRAT e o grauExp do S-1200."
        >
          {aposentados.length > 0 && (
            <TabelaPadrao className="mb-4">
              <table className="w-full min-w-[640px]">
                <thead>
                  <tr>
                    <th className={TH}>Colaborador</th>
                    <th className={TH}>Aposentadoria</th>
                    <th className={TH}>Desde (DIB)</th>
                    <th className={TH}>Benefício (NB)</th>
                    <th className={TH}>
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {aposentados.map((o) => (
                    <tr key={o.id} className={TR}>
                      <td className={`${TD} align-middle`}>{nomeDaPessoa.get(o.personId) ?? "Fora desta empresa"}</td>
                      <td className={`${TD} align-middle`}>
                        <Selo tom={o.detalhe === "INCAPACIDADE" ? "atencao" : "neutro"}>{TIPOS_DE_APOSENTADORIA[o.detalhe ?? ""] ?? o.detalhe}</Selo>
                      </td>
                      <td className={`${TD} align-middle tabular-nums`}>{formatCalendarDate(o.data)}</td>
                      <td className={`${TD} align-middle tabular-nums`}>{o.beneficio ?? "—"}</td>
                      <td className={TD}>
                        {tela.podeAgir && (
                          <FormularioDoDp2
                            acao={excluirOcorrenciaAction}
                            rotulo="Excluir"
                            rotuloEnviando="Excluindo…"
                            variante="secondary"
                            tamanho="sm"
                            confirmar={{ titulo: "Excluir a aposentadoria?", texto: "O registro sai da ficha. O S-2230 gerado não muda sozinho: confira o eSocial.", rotulo: "Excluir" }}
                          >
                            <input type="hidden" name="ocorrenciaId" value={o.id} />
                          </FormularioDoDp2>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
          {tela.podeAgir && (
            <FormularioDoDp2 acao={registrarAposentadoriaAction} rotulo="Registrar" rotuloEnviando="Registrando…" variante="secondary">
              <input type="hidden" name="companyId" value={empresaId} />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <CampoForm label="Colaborador" htmlFor="ap-personId">
                  <Select id="ap-personId" name="personId" defaultValue="" required>
                    <option value="" disabled>
                      Escolha…
                    </option>
                    {pessoas
                      .filter((p) => p.dp2Vinculo && !p.dismissalDate && !aposentadoDe.has(p.id))
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Tipo" htmlFor="ap-tipo">
                  <Select id="ap-tipo" name="tipo" defaultValue="IDADE">
                    {Object.entries(TIPOS_DE_APOSENTADORIA).map(([k, t]) => (
                      <option key={k} value={k}>
                        {t}
                      </option>
                    ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Início do benefício (DIB)" htmlFor="ap-data">
                  <CampoData id="ap-data" name="data" required />
                </CampoForm>
                <CampoForm label="Número do benefício (NB)" htmlFor="ap-nb" dica="10 algarismos, da carta de concessão.">
                  <Input id="ap-nb" name="beneficio" inputMode="numeric" maxLength={13} />
                </CampoForm>
              </div>
              <div className="mt-3">
                <Checkbox id="ap-s2230" name="gerarS2230" label="Na incapacidade permanente, gerar o S-2230 (motivo 06): o contrato fica suspenso" defaultChecked />
              </div>
            </FormularioDoDp2>
          )}
        </Secao>
      )}

      {!escondeSalario && (intermitentes.length > 0 || convocacoes.length > 0) && (
        <Secao
          titulo="Trabalho intermitente: convocações"
          apoio="O empregado intermitente (categoria 111) é convocado com 3 dias corridos de antecedência e responde em 1 dia útil; sem resposta, é recusa (CLT art. 452-A). A convocação aceita entra na folha do mês em que termina: as horas × o valor da hora do contrato, o DSR, as férias proporcionais com 1/3 e o 13º proporcional."
        >
          {tela.podeAgir && intermitentes.length > 0 && (
            <FormularioDoDp2 acao={registrarConvocacaoAction} rotulo="Registrar convocação" rotuloEnviando="Registrando…" variante="secondary">
              <input type="hidden" name="companyId" value={tela.empresa.id} />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <CampoForm label="Empregado" htmlFor="conv-personId">
                  <Select id="conv-personId" name="personId" required defaultValue={intermitentes.length === 1 ? intermitentes[0].id : ""}>
                    <option value="" disabled>
                      Escolha
                    </option>
                    {intermitentes.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {brl(Number(p.dp2Vinculo!.salarioBase))}/h
                      </option>
                    ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Convocado em" htmlFor="conv-em">
                  <CampoData id="conv-em" name="convocadaEm" defaultValue={hojeDoDp} required />
                </CampoForm>
                <CampoForm label="Horas no período" htmlFor="conv-horas">
                  <Input id="conv-horas" name="horas" inputMode="decimal" required />
                </CampoForm>
                <CampoForm label="Trabalho de" htmlFor="conv-inicio">
                  <CampoData id="conv-inicio" name="inicio" required />
                </CampoForm>
                <CampoForm label="até" htmlFor="conv-fim">
                  <CampoData id="conv-fim" name="fim" required />
                </CampoForm>
                <CampoForm label="Serviço" htmlFor="conv-desc">
                  <Input id="conv-desc" name="descricao" maxLength={160} placeholder="Atendimento no evento de fim de ano" />
                </CampoForm>
              </div>
            </FormularioDoDp2>
          )}
          {convocacoes.length > 0 && (
            <TabelaPadrao className="mt-4">
              <table className="w-full min-w-[880px]">
                <thead>
                  <tr>
                    <th className={TH}>Empregado</th>
                    <th className={TH}>Período</th>
                    <th className={TH_NUM}>Horas</th>
                    <th className={TH_NUM}>Remuneração + DSR</th>
                    <th className={TH_NUM}>Férias + 1/3</th>
                    <th className={TH_NUM}>13º</th>
                    <th className={TH}>Situação</th>
                    {tela.podeAgir && <CabecalhoDeAcoes className={TH} />}
                  </tr>
                </thead>
                <tbody>
                  {convocacoes.map((c) => {
                    const valorHora = Number(c.person.dp2Vinculo?.salarioBase ?? 0);
                    const pg = pagamentoDaConvocacao(valorHora, { inicio: isoDe(c.inicio), fim: isoDe(c.fim), horas: Number(c.horas) });
                    const situacao = c.situacao as SituacaoDaConvocacao;
                    const prazo = prazoDaResposta(isoDe(c.convocadaEm));
                    return (
                      <tr key={c.id} className={TR}>
                        <td className={TD}>
                          {c.person.name}
                          {c.descricao && <div className="text-fs-2 text-fg-muted">{c.descricao}</div>}
                        </td>
                        <td className={`${TD} tabular-nums`}>
                          {formatCalendarDate(c.inicio)} a {formatCalendarDate(c.fim)}
                        </td>
                        <td className={TD_NUM}>{String(Number(c.horas)).replace(".", ",")}</td>
                        <td className={TD_NUM}>{brl(pg.remuneracao + pg.dsr)}</td>
                        <td className={TD_NUM}>{brl(pg.ferias + pg.terco)}</td>
                        <td className={TD_NUM}>{brl(pg.decimo)}</td>
                        <td className={TD}>
                          <Selo tom={situacao === "ACEITA" ? "sucesso" : situacao === "RECUSADA" ? "neutro" : hojeDoDp > prazo ? "perigo" : "atencao"}>
                            {situacao === "AGUARDANDO" && hojeDoDp > prazo ? "Sem resposta (recusa)" : NOME_DA_SITUACAO[situacao] ?? c.situacao}
                          </Selo>
                          {situacao === "AGUARDANDO" && hojeDoDp <= prazo && <div className="text-fs-2 text-fg-muted">Responde até {prazo.split("-").reverse().join("/")}</div>}
                        </td>
                        {tela.podeAgir && (
                          <td className={TD}>
                            <div className="flex flex-wrap justify-end gap-2">
                              {situacao !== "ACEITA" && (
                                <FormularioDoDp2 acao={responderConvocacaoAction} rotulo="Aceita" rotuloEnviando="…" variante="secondary" tamanho="sm">
                                  <input type="hidden" name="convocacaoId" value={c.id} />
                                  <input type="hidden" name="resposta" value="ACEITA" />
                                  {hojeDoDp > prazo && <input type="hidden" name="foraDoPrazo" value="on" />}
                                </FormularioDoDp2>
                              )}
                              {situacao !== "RECUSADA" && (
                                <FormularioDoDp2 acao={responderConvocacaoAction} rotulo="Recusada" rotuloEnviando="…" variante="ghost" tamanho="sm">
                                  <input type="hidden" name="convocacaoId" value={c.id} />
                                  <input type="hidden" name="resposta" value="RECUSADA" />
                                </FormularioDoDp2>
                              )}
                              <FormularioDoDp2
                                acao={excluirConvocacaoAction}
                                rotulo="Excluir"
                                rotuloEnviando="Excluindo…"
                                variante="ghost"
                                tamanho="sm"
                                confirmar={{ titulo: "Excluir a convocação?", texto: `A convocação de ${c.person.name} sai da lista e da folha.`, rotulo: "Excluir" }}
                              >
                                <input type="hidden" name="convocacaoId" value={c.id} />
                              </FormularioDoDp2>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </Secao>
      )}

      {estagiarios.length > 0 && (
        <Secao
          titulo="Estagiários: recesso e termo de compromisso"
          apoio="Recesso de 30 dias a cada ano de estágio, proporcional (2,5 dias por mês completo), remunerado: a bolsa do mês continua a mesma (Lei 11.788/2008, art. 13). O termo de compromisso sai com os dados do bloco Estágio do contrato."
        >
          <TabelaPadrao>
            <table className="w-full min-w-[720px]">
              <thead>
                <tr>
                  <th className={TH}>Estagiário</th>
                  <th className={TH}>Início</th>
                  <th className={TH_NUM}>Recesso adquirido</th>
                  <th className={TH_NUM}>Gozado</th>
                  <th className={TH_NUM}>Saldo</th>
                  <CabecalhoDeAcoes className={TH} />
                </tr>
              </thead>
              <tbody>
                {estagiarios.map((p) => {
                  const r = p.admissionDate ? recessoDoEstagio(isoDe(p.admissionDate), hojeDoDp, recessosDe(p.id)) : null;
                  return (
                    <tr key={p.id} className={TR}>
                      <td className={TD}>{p.name}</td>
                      <td className={`${TD} tabular-nums`}>{p.admissionDate ? formatCalendarDate(p.admissionDate) : "—"}</td>
                      <td className={TD_NUM}>{r ? `${r.adquiridos} dia(s)` : "—"}</td>
                      <td className={TD_NUM}>{r ? `${r.gozados} dia(s)` : "—"}</td>
                      <td className={TD_NUM}>{r ? `${r.saldo} dia(s)` : "—"}</td>
                      <td className={TD}>
                        <Button href={`/api/dp2/estagio?pessoa=${p.id}`} variant="ghost" size="sm" download>
                          Termo de compromisso (PDF)
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
          {tela.podeAgir && (
            <>
              <h3 className="mt-6 mb-2 font-semibold text-fg text-fs-3">Registrar recesso</h3>
              <FormularioDoDp2 acao={registrarRecessoAction} rotulo="Registrar recesso" rotuloEnviando="Registrando…" variante="secondary">
                <input type="hidden" name="companyId" value={tela.empresa.id} />
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <CampoForm label="Estagiário" htmlFor="rec-personId">
                    <Select id="rec-personId" name="personId" required defaultValue={estagiarios.length === 1 ? estagiarios[0].id : ""}>
                      <option value="" disabled>
                        Escolha
                      </option>
                      {estagiarios.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </Select>
                  </CampoForm>
                  <CampoForm label="Primeiro dia" htmlFor="rec-data">
                    <CampoData id="rec-data" name="data" required />
                  </CampoForm>
                  <CampoForm label="Dias" htmlFor="rec-dias">
                    <Input id="rec-dias" name="dias" inputMode="numeric" maxLength={2} required />
                  </CampoForm>
                  <CampoForm label="Observação" htmlFor="rec-motivo">
                    <Input id="rec-motivo" name="motivo" maxLength={300} placeholder="Férias escolares de julho" />
                  </CampoForm>
                </div>
              </FormularioDoDp2>
            </>
          )}
          {recessos.length > 0 && (
            <TabelaPadrao className="mt-4">
              <table className="w-full min-w-[560px]">
                <thead>
                  <tr>
                    <th className={TH}>Estagiário</th>
                    <th className={TH}>Desde</th>
                    <th className={TH_NUM}>Dias</th>
                    <th className={TH}>Observação</th>
                    {tela.podeAgir && <CabecalhoDeAcoes className={TH} />}
                  </tr>
                </thead>
                <tbody>
                  {recessos.map((o) => (
                    <tr key={o.id} className={TR}>
                      <td className={TD}>{estagiarios.find((p) => p.id === o.personId)?.name ?? "—"}</td>
                      <td className={`${TD} tabular-nums`}>{formatCalendarDate(o.data)}</td>
                      <td className={TD_NUM}>{o.dias}</td>
                      <td className={TD}>{o.motivo}</td>
                      {tela.podeAgir && (
                        <td className={TD}>
                          <FormularioDoDp2
                            acao={excluirOcorrenciaAction}
                            rotulo="Excluir"
                            rotuloEnviando="Excluindo…"
                            variante="ghost"
                            tamanho="sm"
                            confirmar={{ titulo: "Excluir o recesso?", texto: "Os dias voltam para o saldo do estagiário.", rotulo: "Excluir" }}
                          >
                            <input type="hidden" name="ocorrenciaId" value={o.id} />
                          </FormularioDoDp2>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </Secao>
      )}

      {pessoas.some((p) => p.dp2Vinculo) && (
        <DependentesDoDp2 empresaId={tela.empresa.id} podeAgir={tela.podeAgir} colaboradores={pessoas.filter((p) => p.dp2Vinculo && !p.dismissalDate)} dependentes={dependentesDaEmpresa} nomeDaPessoa={nomeDaPessoa} />
      )}

      {vencimentosDosDependentes.length > 0 && (
        <Secao
          titulo="Dependentes: vencimentos"
          apoio="O salário-família pede o atestado de vacinação (até 6 anos, todo ano) ou a frequência escolar (todo semestre) e acaba aos 14 anos; o filho sai do IRRF aos 21 anos (24 se estudante). Renove os comprovantes em lote e atualize os contratos: o cálculo conta só os dependentes em dia."
          acao={
            tela.podeAgir ? (
              <FormularioDoDp2 acao={contarDependentesEmDiaAction} rotulo="Atualizar os contratos" rotuloEnviando="Atualizando…" variante="secondary" tamanho="sm">
                <input type="hidden" name="companyId" value={tela.empresa.id} />
              </FormularioDoDp2>
            ) : undefined
          }
        >
          <FormularioDoDp2 acao={renovarDependentesAction} rotulo="Renovar os marcados" rotuloEnviando="Renovando…" variante="secondary">
            <input type="hidden" name="companyId" value={tela.empresa.id} />
            <TabelaPadrao>
              <table className="w-full min-w-[820px]">
                <thead>
                  <tr>
                    <th className={TH} />
                    <th className={TH}>Colaborador</th>
                    <th className={TH}>Dependente</th>
                    <th className={TH_NUM}>Idade</th>
                    <th className={TH}>Salário-família</th>
                    <th className={TH}>IRRF</th>
                  </tr>
                </thead>
                <tbody>
                  {vencimentosDosDependentes.map(({ pessoa, v: d }) => (
                    <tr key={d.id} className={TR}>
                      <td className={TD}>{tela.podeAgir && <Checkbox id={`dep-${d.id}`} name="dependenteId" value={d.id} aria-label={`Renovar ${d.nome}`} />}</td>
                      <td className={TD}>{pessoa}</td>
                      <td className={TD}>{d.nome}</td>
                      <td className={TD_NUM}>{d.idade ?? "—"}</td>
                      <td className={TD}>
                        {d.salarioFamilia ? (
                          <>
                            <PrazoDoDependente situacao={d.salarioFamilia.situacao} vence={d.salarioFamilia.vence} hoje={hojeDosUtilitarios} />
                            <div className="text-fs-2 text-fg-muted">
                              {d.salarioFamilia.comprovante}
                              {d.salarioFamilia.vence ? ` · até ${d.salarioFamilia.vence.split("-").reverse().join("/")}` : ""}
                            </div>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className={TD}>
                        {d.irrf ? (
                          <>
                            <PrazoDoDependente situacao={d.irrf.situacao} vence={d.irrf.vence} hoje={hojeDosUtilitarios} />
                            <div className="text-fs-2 text-fg-muted">
                              {d.irrf.motivo}
                              {d.irrf.vence ? ` · até ${d.irrf.vence.split("-").reverse().join("/")}` : ""}
                            </div>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
            {tela.podeAgir && (
              <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 items-end">
                <CampoForm label="Renovar" htmlFor="ren-campo">
                  <Select id="ren-campo" name="campo" defaultValue="SALARIO_FAMILIA">
                    <option value="SALARIO_FAMILIA">Comprovante do salário-família</option>
                    <option value="IRRF">Dependência no IRRF (estudante até 24 anos)</option>
                  </Select>
                </CampoForm>
                <CampoForm label="Vale até" htmlFor="ren-vence">
                  <CampoData id="ren-vence" name="vence" required />
                </CampoForm>
              </div>
            )}
          </FormularioDoDp2>
        </Secao>
      )}

      <Consignados tenantId={tela.tenantId} companyId={tela.empresa.id} podeAgir={tela.podeAgir} pessoas={pessoas.filter((p) => p.dp2Vinculo && p.active && !p.dismissalDate).map((p) => ({ id: p.id, name: p.name }))} hoje={hojeIsoDoEscritorio()} />

      {tela.podeGerir && pessoas.length > 1 && (
        <Secao
          titulo="Unificar cadastros duplicados"
          apoio="Quando a mesma pessoa tem dois cadastros: tudo o que está ligado ao duplicado (contrato, cálculos, férias, documentos, dependentes…) passa para o que fica, e o duplicado sai. Os CPFs, se os dois tiverem, precisam ser iguais; os dois não podem ter contrato no DP."
        >
          {duplicadosProvaveis.length > 0 && (
            <Aviso tom="atencao" className="mb-4">
              Possíveis duplicados: {duplicadosProvaveis.map((par) => par.join(" e ")).join("; ")}.
            </Aviso>
          )}
          <FormularioDoDp2
            acao={unificarPessoasAction}
            rotulo="Unificar"
            rotuloEnviando="Unificando…"
            variante="secondary"
            confirmar={{ titulo: "Unificar os cadastros?", texto: "O duplicado sai, e o que estava ligado a ele passa para o cadastro que fica. Não dá para desfazer.", rotulo: "Unificar" }}
          >
            <input type="hidden" name="companyId" value={tela.empresa.id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoForm label="Fica" htmlFor="uni-fica">
                <Select id="uni-fica" name="ficaId" required defaultValue="">
                  <option value="" disabled>
                    Escolha o cadastro que fica
                  </option>
                  {pessoas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.cpf ? ` · ${p.cpf}` : " · sem CPF"}
                      {p.dp2Vinculo ? " · com contrato" : ""}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="Sai (duplicado)" htmlFor="uni-sai">
                <Select id="uni-sai" name="saiId" required defaultValue="">
                  <option value="" disabled>
                    Escolha o duplicado
                  </option>
                  {pessoas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.cpf ? ` · ${p.cpf}` : " · sem CPF"}
                      {p.dp2Vinculo ? " · com contrato" : ""}
                    </option>
                  ))}
                </Select>
              </CampoForm>
            </div>
          </FormularioDoDp2>
        </Secao>
      )}

      {!escondeSalario && (
        <Secao
          titulo="Simular o custo de uma admissão ou de um aumento"
          apoio="O mês cheio pelo motor do DP, com a convenção, os encargos e as tabelas desta empresa: o que a pessoa recebe e o que a empresa paga, com o FGTS e as provisões de férias e 13º. Nada é gravado."
        >
          <FormularioDeFiltro className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 items-end">
            <input type="hidden" name="empresa" value={tela.empresa.id} />
            <CampoForm label="Aumento de" htmlFor="simPessoa" dica="Em branco, simula uma admissão. Com um colaborador, compara o contrato de hoje com o salário novo.">
              <Select id="simPessoa" name="simPessoa" defaultValue={params.simPessoa ?? ""}>
                <option value="">Admissão (pessoa nova)</option>
                {pessoas
                  .filter((p) => p.dp2Vinculo && !p.dismissalDate)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </Select>
            </CampoForm>
            <CampoForm label="Salário" htmlFor="simSalario" dica="No horista, o valor da hora.">
              <Input id="simSalario" name="simSalario" inputMode="decimal" prefix="R$" defaultValue={params.simSalario ?? ""} required />
            </CampoForm>
            <CampoForm label="Tipo" htmlFor="simTipo">
              <Select id="simTipo" name="simTipo" defaultValue={params.simTipo ?? "MENSAL"}>
                <option value="MENSAL">Mensalista</option>
                <option value="HORISTA">Horista</option>
              </Select>
            </CampoForm>
            <CampoForm label="Horas por mês" htmlFor="simHoras">
              <Input id="simHoras" name="simHoras" inputMode="numeric" defaultValue={params.simHoras ?? "220"} />
            </CampoForm>
            <CampoForm label="Dependentes no IRRF" htmlFor="simDep">
              <Input id="simDep" name="simDep" inputMode="numeric" defaultValue={params.simDep ?? "0"} />
            </CampoForm>
            <CampoForm label="Filhos (salário-família)" htmlFor="simFilhos">
              <Input id="simFilhos" name="simFilhos" inputMode="numeric" defaultValue={params.simFilhos ?? "0"} />
            </CampoForm>
            <CampoForm label="Insalubridade" htmlFor="simInsal">
              <Select id="simInsal" name="simInsal" defaultValue={params.simInsal ?? "NENHUM"}>
                <option value="NENHUM">Não tem</option>
                <option value="MINIMO">Grau mínimo (10%)</option>
                <option value="MEDIO">Grau médio (20%)</option>
                <option value="MAXIMO">Grau máximo (40%)</option>
              </Select>
            </CampoForm>
            <Button type="submit">Simular</Button>
          </FormularioDeFiltro>
          {simulacao?.erro && (
            <Aviso tom="perigo" className="mt-4">
              {simulacao.erro}
            </Aviso>
          )}
          {simulacao?.colunas && (
            <TabelaPadrao className="mt-4">
              <table className="w-full min-w-[560px]">
                <thead>
                  <tr>
                    <th className={TH}>{mesAtualDoSimulador}</th>
                    {simulacao.colunas!.map((c) => (
                      <th key={c.titulo} className={TH_NUM}>
                        {c.titulo}
                      </th>
                    ))}
                    {simulacao.colunas!.length === 2 && <th className={TH_NUM}>Diferença</th>}
                  </tr>
                </thead>
                <tbody>
                  {LINHAS_DO_SIMULADOR.map(([chave, nome]) => (
                    <tr key={chave} className={`${TR} ${chave === "custoMensal" || chave === "custoAnual" ? "font-semibold" : ""}`}>
                      <td className={TD}>{nome}</td>
                      {simulacao.colunas!.map((c) => (
                        <td key={c.titulo} className={TD_NUM}>
                          {brl(c.custo[chave])}
                        </td>
                      ))}
                      {simulacao.colunas!.length === 2 && <td className={TD_NUM}>{brl(Math.round((simulacao.colunas![1].custo[chave] - simulacao.colunas![0].custo[chave]) * 100) / 100)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              {simulacao.alertas!.length > 0 && <p className="mt-2 text-fs-2 text-fg-muted">{simulacao.alertas!.join(" ")}</p>}
            </TabelaPadrao>
          )}
        </Secao>
      )}

      {!escondeSalario && sociosDaEmpresa.length > 0 && (
        <Secao
          titulo="Sócios no pró-labore"
          apoio="Os sócios cadastrados no Societário. Incluir no pró-labore cria o contrato de contribuinte individual (categoria 723): INSS de 11% (até o teto), IRRF, 20% de INSS da empresa e o S-2300."
        >
          <TabelaPadrao>
            <table className="w-full min-w-[720px]">
              <thead>
                <tr>
                  <th className={TH}>Sócio</th>
                  <th className={TH}>Qualificação</th>
                  <th className={TH}>Pró-labore</th>
                </tr>
              </thead>
              <tbody>
                {sociosDaEmpresa.map((s) => {
                  const contrato = proLaboreDoSocio.get(s.id);
                  const temCpf = (s.document ?? "").replace(/\D/g, "").length === 11;
                  return (
                    <tr key={s.id} className={TR}>
                      <td className={`${TD} align-middle font-medium`}>{s.name}</td>
                      <td className={`${TD} align-middle`}>{s.qualification ?? "—"}</td>
                      <td className={`${TD} align-middle`}>
                        {contrato ? (
                          <Selo tom="sucesso">{brl(Number(contrato.dp2Vinculo!.salarioBase))} por mês</Selo>
                        ) : !temCpf ? (
                          <span className="text-fg-muted">Sem o CPF completo no Societário</span>
                        ) : tela.podeAgir ? (
                          <FormularioDoDp2 acao={incluirSocioNoProLaboreAction} rotulo="Incluir no pró-labore" rotuloEnviando="Incluindo…" variante="secondary" tamanho="sm" className="flex flex-wrap items-end gap-2">
                            <input type="hidden" name="socioId" value={s.id} />
                            <Input id={`pl-valor-${s.id}`} name="valor" inputMode="decimal" prefix="R$" placeholder="Valor" className="w-32" aria-label={`Pró-labore de ${s.name}`} required />
                            <CampoData id={`pl-inicio-${s.id}`} name="inicio" required />
                          </FormularioDoDp2>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        </Secao>
      )}

      {tela.podeAgir && <ImportarColaboradores companyId={tela.empresa.id} />}

      {!escondeSalario && pessoas.length > 0 && (
        <Secao
          titulo="Saldo inicial das médias"
          apoio="O histórico de antes do DP, para a média de férias, 13º e rescisão: cole da Domínio (Utilitários › Lançamentos › Lançamento de Rubricas para Médias). As linhas só entram na média depois de conferidas, e valem nos meses sem competência fechada no DP."
          detalhe={saldoInicial.length === 0 ? undefined : saldoPendente > 0 ? `${saldoPendente} linha(s) a conferir` : "Conferido"}
          acao={
            tela.podeAgir && saldoPendente > 0 ? (
              <FormularioDoDp2 acao={conferirSaldoInicialAction} rotulo="Conferir todos" rotuloEnviando="Conferindo…" tamanho="sm">
                <input type="hidden" name="companyId" value={tela.empresa.id} />
              </FormularioDoDp2>
            ) : undefined
          }
        >
          {saldoInicial.length > 0 && (
            <TabelaPadrao className="mb-4">
              <table className="w-full min-w-[640px]">
                <thead>
                  <tr>
                    <th className={TH}>Colaborador</th>
                    <th className={TH}>Meses</th>
                    <th className={TH_NUM}>Total das rubricas</th>
                    <th className={TH}>Situação</th>
                    <th className={TH}>
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {saldoInicial.map((r) => (
                    <tr key={r.personId} className={TR}>
                      <td className={`${TD} align-middle`}>{nomeDe.get(r.personId) ?? "Fora desta empresa"}</td>
                      <td className={`${TD} align-middle tabular-nums`}>
                        {r.meses} ({mesDe(r.de)} a {mesDe(r.ate)})
                      </td>
                      <td className={`${TD_NUM} align-middle`}>{brl(r.total)}</td>
                      <td className={`${TD} align-middle`}>{r.pendentes > 0 ? <Selo tom="atencao">{r.pendentes} a conferir</Selo> : <Selo tom="sucesso">Conferido</Selo>}</td>
                      <td className={TD}>
                        {tela.podeAgir && (
                          <span className="inline-flex gap-2">
                            {r.pendentes > 0 && (
                              <FormularioDoDp2 acao={conferirSaldoInicialAction} rotulo="Conferir" rotuloEnviando="Conferindo…" variante="secondary" tamanho="sm">
                                <input type="hidden" name="companyId" value={empresaId} />
                                <input type="hidden" name="personId" value={r.personId} />
                              </FormularioDoDp2>
                            )}
                            <FormularioDoDp2
                              acao={apagarSaldoInicialAction}
                              rotulo="Apagar"
                              rotuloEnviando="Apagando…"
                              variante="secondary"
                              tamanho="sm"
                              confirmar={{
                                titulo: "Apagar o saldo inicial?",
                                texto: `O saldo inicial de ${nomeDe.get(r.personId) ?? "este colaborador"} sai, e a média volta a usar só as competências do DP.`,
                                rotulo: "Apagar",
                              }}
                            >
                              <input type="hidden" name="companyId" value={empresaId} />
                              <input type="hidden" name="personId" value={r.personId} />
                            </FormularioDoDp2>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
          {tela.podeAgir && (
            <FormularioDoDp2 acao={importarSaldoInicialAction} rotulo="Importar saldo inicial" rotuloEnviando="Lendo…" variante="secondary">
              <input type="hidden" name="companyId" value={tela.empresa.id} />
              <CampoForm
                label="Linhas da Domínio"
                htmlFor="saldo-inicial"
                dica="Uma linha por rubrica e mês: CPF; competência (MM/AAAA); código da rubrica no DP; valor. Vale ; ou tabulação (colado de planilha). Importar de novo troca o da mesma pessoa, mês e rubrica."
              >
                <Textarea id="saldo-inicial" name="texto" rows={5} required placeholder={"123.456.789-09;03/2026;150;412,30\n123.456.789-09;04/2026;150;380,00"} className="font-mono" />
              </CampoForm>
            </FormularioDoDp2>
          )}
        </Secao>
      )}

      {!escondeSalario && pessoas.some((p) => p.dp2Vinculo) && (
        <Secao titulo="Reajuste coletivo e histórico salarial" apoio="O reajuste da convenção para todos os empregados (CLT) ativos: o percentual e, se houver, o piso. Cada mudança de salário fica no histórico.">
          {tela.podeAgir && (
            <FormularioDoDp2
              acao={reajusteColetivoAction}
              rotulo="Aplicar reajuste"
              rotuloEnviando="Aplicando…"
              variante="secondary"
              confirmar={{ titulo: "Aplicar o reajuste coletivo?", texto: "O salário de todos os empregados ativos muda a partir da data informada e entra no histórico; com a opção marcada, o S-2206 de cada um fica pronto em DP › eSocial.", rotulo: "Aplicar" }}
            >
              <input type="hidden" name="companyId" value={empresaDoReajuste} />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <CampoForm label="Percentual" htmlFor="reaj-percentual">
                  <Input id="reaj-percentual" name="percentual" inputMode="decimal" suffix="%" placeholder="0,00" />
                </CampoForm>
                <CampoForm label="Piso da categoria" htmlFor="reaj-piso" dica="Quem fica abaixo sobe para o piso. Horista: o piso mensal ÷ horas.">
                  <Input id="reaj-piso" name="piso" inputMode="decimal" prefix="R$" placeholder="0,00" />
                </CampoForm>
                <CampoForm label="Vale a partir de" htmlFor="reaj-data">
                  <CampoData id="reaj-data" name="data" required />
                </CampoForm>
                <CampoForm label="Motivo" htmlFor="reaj-motivo">
                  <Input id="reaj-motivo" name="motivo" maxLength={120} placeholder="Convenção coletiva 2027" />
                </CampoForm>
              </div>
              <div className="mt-3">
                <Checkbox id="reaj-s2206" name="gerarS2206" label="Gerar o S-2206 de cada um (alteração salarial no eSocial)" defaultChecked />
              </div>
            </FormularioDoDp2>
          )}
          {historicoSalarial.length > 0 && (
            <TabelaPadrao className="mt-4">
              <table className="w-full min-w-[640px]">
                <thead>
                  <tr>
                    <th className={TH}>Colaborador</th>
                    <th className={TH}>Desde</th>
                    <th className={TH_NUM}>De</th>
                    <th className={TH_NUM}>Para</th>
                    <th className={TH}>Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {historicoSalarial.map((h) => (
                    <tr key={h.id} className={TR}>
                      <td className={TD}>{nomeNoHistorico.get(h.personId) ?? "Fora desta empresa"}</td>
                      <td className={`${TD} tabular-nums`}>{formatCalendarDate(h.data)}</td>
                      <td className={TD_NUM}>{h.salarioAnterior !== null ? brl(Number(h.salarioAnterior)) : "—"}</td>
                      <td className={TD_NUM}>{brl(Number(h.salario))}</td>
                      <td className={TD}>{h.motivo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </Secao>
      )}

      {!escondeSalario && (professores.length > 0 || resilicoes.length > 0) && (
        <Secao
          titulo="Professores"
          apoio="Os contratos por hora-aula: alteração do valor da aula (individual ou em grupo) e a resilição, a redução das aulas por semana com as verbas da parte reduzida."
        >
          {professores.length > 0 && (
            <TabelaPadrao>
              <table className="w-full min-w-[640px]">
                <thead>
                  <tr>
                    <th className={TH}>Professor</th>
                    <th className={TH_NUM}>Aulas por semana</th>
                    <th className={TH_NUM}>Hora-aula</th>
                    <th className={TH_NUM}>Hora-atividade</th>
                    <th className={TH_NUM}>Mês</th>
                  </tr>
                </thead>
                <tbody>
                  {professores.map((p) => {
                    const pv = p.dp2Vinculo!;
                    const ha = Number(pv.horaAtividade ?? 0);
                    return (
                      <tr key={p.id} className={TR}>
                        <td className={`${TD} font-medium`}>{p.name}</td>
                        <td className={TD_NUM}>{pv.aulasSemanais ?? "—"}</td>
                        <td className={TD_NUM}>{brl(Number(pv.salarioBase))}</td>
                        <td className={TD_NUM}>{ha ? `${String(ha).replace(".", ",")}%` : "—"}</td>
                        <td className={TD_NUM}>{brl(salarioDoProfessor(Number(pv.salarioBase), pv.aulasSemanais ?? 0, ha).total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TabelaPadrao>
          )}

          {tela.podeAgir && professores.length > 0 && (
            <>
              <h3 className="mt-6 mb-2 font-semibold text-fg text-fs-3">Alterar o valor da hora-aula</h3>
              <FormularioDoDp2
                acao={reajusteDaHoraAulaAction}
                rotulo="Alterar a hora-aula"
                rotuloEnviando="Alterando…"
                variante="secondary"
                confirmar={{ titulo: "Alterar o valor da hora-aula?", texto: "O valor da aula dos professores marcados muda a partir da data informada e entra no histórico salarial.", rotulo: "Alterar" }}
              >
                <input type="hidden" name="companyId" value={tela.empresa.id} />
                <fieldset className="mb-3 flex flex-wrap gap-x-6 gap-y-2">
                  <legend className="mb-1 text-label text-fg-secondary">Professores (desmarque quem não muda; um só = alteração individual)</legend>
                  {professores.map((p) => (
                    <Checkbox key={p.id} id={`ha-${p.id}`} name="personId" value={p.id} label={`${p.name} (${brl(Number(p.dp2Vinculo!.salarioBase))})`} defaultChecked />
                  ))}
                </fieldset>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <CampoForm label="Percentual" htmlFor="ha-percentual" dica="Ou o valor novo ao lado (um dos dois).">
                    <Input id="ha-percentual" name="percentual" inputMode="decimal" suffix="%" placeholder="0,00" />
                  </CampoForm>
                  <CampoForm label="Valor novo da hora-aula" htmlFor="ha-novoValor">
                    <Input id="ha-novoValor" name="novoValor" inputMode="decimal" prefix="R$" placeholder="0,00" />
                  </CampoForm>
                  <CampoForm label="Vale a partir de" htmlFor="ha-data">
                    <CampoData id="ha-data" name="data" required />
                  </CampoForm>
                  <CampoForm label="Motivo" htmlFor="ha-motivo">
                    <Input id="ha-motivo" name="motivo" maxLength={120} placeholder="Convenção dos professores 2027" />
                  </CampoForm>
                </div>
                <div className="mt-3">
                  <Checkbox id="ha-s2206" name="gerarS2206" label="Gerar o S-2206 de cada um (alteração salarial no eSocial)" defaultChecked />
                </div>
              </FormularioDoDp2>

              <h3 className="mt-6 mb-2 font-semibold text-fg text-fs-3">Resilição (redução das aulas)</h3>
              <p className="mb-3 text-fs-2 text-fg-muted">
                A parte reduzida é paga como numa rescisão: férias vencidas e proporcionais com 1/3 e, se a convenção manda, o aviso prévio, na folha do mês da redução; o 13º proporcional dela entra no 13º do ano.
              </p>
              <FormularioDoDp2
                acao={registrarResilicaoAction}
                rotulo="Registrar a resilição"
                rotuloEnviando="Registrando…"
                variante="secondary"
                confirmar={{ titulo: "Registrar a resilição?", texto: "As aulas por semana do contrato diminuem a partir da data, e as verbas da parte reduzida entram na folha do mês. Recalcule a competência depois.", rotulo: "Registrar" }}
              >
                <input type="hidden" name="companyId" value={tela.empresa.id} />
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <CampoForm label="Professor" htmlFor="res-personId">
                    <Select id="res-personId" name="personId" required defaultValue="">
                      <option value="" disabled>
                        Escolha
                      </option>
                      {professores.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} · {p.dp2Vinculo!.aulasSemanais ?? 0} aulas
                        </option>
                      ))}
                    </Select>
                  </CampoForm>
                  <CampoForm label="A partir de" htmlFor="res-data" dica="O 1º dia do mês: o mês inteiro já sai com as aulas novas.">
                    <CampoData id="res-data" name="data" required />
                  </CampoForm>
                  <CampoForm label="Aulas por semana que ficam" htmlFor="res-aulas">
                    <Input id="res-aulas" name="aulasDepois" inputMode="numeric" maxLength={2} required />
                  </CampoForm>
                  <CampoForm label="Motivo" htmlFor="res-motivo">
                    <Input id="res-motivo" name="motivo" maxLength={160} placeholder="Redução de turmas" />
                  </CampoForm>
                </div>
                <div className="mt-3 flex flex-col gap-2">
                  <Checkbox id="res-aviso" name="avisoPrevio" label="Pagar o aviso prévio indenizado da parte reduzida (quando a convenção manda)" />
                  <Checkbox id="res-s2206" name="gerarS2206" label="Gerar o S-2206 (alteração contratual no eSocial)" defaultChecked />
                </div>
              </FormularioDoDp2>
            </>
          )}

          {resilicoes.length > 0 && (
            <>
              <h3 className="mt-6 mb-2 font-semibold text-fg text-fs-3">Relação de resilições</h3>
              <TabelaPadrao>
                <table className="w-full min-w-[880px]">
                  <thead>
                    <tr>
                      <th className={TH}>Desde</th>
                      <th className={TH}>Professor</th>
                      <th className={TH_NUM}>Aulas</th>
                      <th className={TH_NUM}>Parte reduzida</th>
                      <th className={TH_NUM}>Aviso prévio</th>
                      <th className={TH_NUM}>Férias + 1/3</th>
                      <th className={TH_NUM}>Na folha do mês</th>
                      <th className={TH_NUM}>No 13º</th>
                      <th className={TH}>Motivo</th>
                      {tela.podeAgir && <CabecalhoDeAcoes className={TH} />}
                    </tr>
                  </thead>
                  <tbody>
                    {resilicoes.map((r) => {
                      const vb = verbasGravadas(r.verbas);
                      const ferias = vb ? vb.feriasVencidas.valor + vb.feriasVencidas.terco + vb.feriasProporcionais.valor + vb.feriasProporcionais.terco : 0;
                      return (
                        <tr key={r.id} className={TR}>
                          <td className={`${TD} tabular-nums`}>{formatCalendarDate(r.data)}</td>
                          <td className={TD}>{r.person.name}</td>
                          <td className={TD_NUM}>
                            {r.aulasAntes} → {r.aulasDepois}
                          </td>
                          <td className={TD_NUM}>{vb ? `${brl(vb.parteMensal)}/mês` : "—"}</td>
                          <td className={TD_NUM}>{vb?.aviso ? `${brl(vb.aviso.valor)} (${vb.aviso.dias} dias)` : "—"}</td>
                          <td className={TD_NUM}>{brl(ferias)}</td>
                          <td className={TD_NUM}>{vb ? brl(vb.naFolha) : "—"}</td>
                          <td className={TD_NUM}>{brl(Number(r.decimoValor))}</td>
                          <td className={TD}>{r.motivo}</td>
                          {tela.podeAgir && (
                            <td className={TD}>
                              {maisNovaDe.get(r.personId) === r.id && (
                                <FormularioDoDp2
                                  acao={excluirResilicaoAction}
                                  rotulo="Excluir"
                                  rotuloEnviando="Excluindo…"
                                  variante="ghost"
                                  tamanho="sm"
                                  confirmar={{ titulo: "Excluir a resilição?", texto: `O contrato de ${r.person.name} volta a ${r.aulasAntes} aulas por semana. Recalcule a competência do mês depois.`, rotulo: "Excluir" }}
                                >
                                  <input type="hidden" name="resilicaoId" value={r.id} />
                                </FormularioDoDp2>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TabelaPadrao>
            </>
          )}
        </Secao>
      )}

      {((tela.podeAgir && pessoas.some((p) => p.dp2Vinculo && !p.dismissalDate) && outrasEmpresas.length > 0) || transferencias.length > 0) && (
        <Secao titulo="Transferir para outra empresa" apoio="O contrato passa para a matriz ou outra filial do grupo sem rescisão: admissão, férias, médias e histórico vão junto.">
          {tela.podeAgir && pessoas.some((p) => p.dp2Vinculo && !p.dismissalDate) && outrasEmpresas.length > 0 && (
          <FormularioDoDp2
            acao={transferirColaboradorAction}
            rotulo="Transferir"
            rotuloEnviando="Transferindo…"
            variante="secondary"
            confirmar={{ titulo: "Transferir o colaborador?", texto: "Ele sai desta empresa e passa para a escolhida, com o mesmo contrato. No mês da transferência, cada empresa calcula os dias dela. Os eventos do eSocial (S-2299 motivo 11 e S-2200 com sucessão) saem pelos botões da lista.", rotulo: "Transferir" }}
          >
            <input type="hidden" name="companyId" value={empresaAtual} />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <CampoForm label="Colaborador" htmlFor="tr-personId">
                <Select id="tr-personId" name="personId" defaultValue="" required>
                  <option value="" disabled>
                    Escolha…
                  </option>
                  {pessoas
                    .filter((p) => p.dp2Vinculo && !p.dismissalDate)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </Select>
              </CampoForm>
              <CampoForm label="Para a empresa" htmlFor="tr-para">
                {/* O campo de empresa de todo formulário (escolha 19.4, 08/12/2026): digitando, com a filial embaixo da matriz. */}
                <CampoDeEmpresa
                  id="tr-para"
                  name="paraCompanyId"
                  opcoes={opcoesDeEmpresa(outrasEmpresas.map((c) => ({ ...c, nome: nomeExibicao(c) })))}
                  lembrarRecentes={false}
                  required
                />
              </CampoForm>
              <CampoForm label="Data da transferência" htmlFor="tr-data">
                <CampoData id="tr-data" name="data" required />
              </CampoForm>
              <CampoForm label="Motivo" htmlFor="tr-motivo">
                <Input id="tr-motivo" name="motivo" maxLength={200} placeholder="Transferência entre empresas do grupo" />
              </CampoForm>
            </div>
          </FormularioDoDp2>
          )}
          {transferencias.length > 0 && (
            <ul className="mt-4 flex flex-col gap-1 text-fs-3">
              {transferencias.map((t) => {
                const s2299 = situacaoDoEvento(t.personId, "S-2299", t.deCompanyId);
                const s2200 = situacaoDoEvento(t.personId, "S-2200", t.companyId);
                return (
                  <li key={t.id}>
                    <span>
                      {formatCalendarDate(t.data)} · {t.person.name}:{" "}
                      {t.deCompanyId === empresaAtual ? `foi para ${nomeDaEmpresaOutra.get(t.companyId) ?? "outra empresa"}` : `veio de ${nomeDaEmpresaOutra.get(t.deCompanyId) ?? "outra empresa"}`}
                      <span className="text-fg-muted"> · {t.motivo}</span>
                    </span>
                    {tela.podeAgir && (
                      <div className="mt-1 mb-2 flex flex-wrap items-start gap-2">
                        <FormularioDoDp2 acao={gerarEventoDaTransferenciaAction} rotulo={s2299 ? `S-2299 (${situacaoDoEventoDaTransferencia(s2299)})` : "Gerar S-2299 (origem)"} rotuloEnviando="Gerando…" variante="secondary" tamanho="sm">
                          <input type="hidden" name="transferenciaId" value={t.id} />
                          <input type="hidden" name="lado" value="ORIGEM" />
                        </FormularioDoDp2>
                        <FormularioDoDp2 acao={gerarEventoDaTransferenciaAction} rotulo={s2200 ? `S-2200 (${situacaoDoEventoDaTransferencia(s2200)})` : "Gerar S-2200 (destino)"} rotuloEnviando="Gerando…" variante="secondary" tamanho="sm">
                          <input type="hidden" name="transferenciaId" value={t.id} />
                          <input type="hidden" name="lado" value="DESTINO" />
                        </FormularioDoDp2>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Secao>
      )}

      {pessoas.some((p) => p.dp2Vinculo) && (
        <Secao
          titulo="Planos de saúde"
          apoio="Os planos de saúde e odontológicos da empresa e quem está em cada um, com os dependentes. A parte do empregado desconta na folha do mês, sem efeito no INSS, FGTS e IRRF; a coparticipação é lançada na competência (rubrica 069). O S-1210 informa o que o titular e cada dependente pagaram, com o CNPJ e o registro ANS da operadora."
        >
          {planosDaEmpresa.length > 0 && (
            <TabelaPadrao className="mb-4">
              <table className="w-full min-w-[720px]">
                <thead>
                  <tr>
                    <th className={TH}>Plano</th>
                    <th className={TH}>Operadora</th>
                    <th className={TH_NUM}>Titular</th>
                    <th className={TH_NUM}>Por dependente</th>
                    <th className={TH}>
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {planosDaEmpresa.map((pl) => (
                    <tr key={pl.id} className={TR}>
                      <td className={`${TD} align-middle`}>
                        {pl.nome} <Selo tom="neutro">{TIPOS_DE_PLANO[pl.tipo] ?? pl.tipo}</Selo>
                      </td>
                      <td className={`${TD} align-middle tabular-nums`}>
                        CNPJ {pl.cnpjOperadora.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")}
                        {pl.registroAns ? ` · ANS ${pl.registroAns}` : ""}
                      </td>
                      {faixasGravadas(pl.faixas) ? (
                        <td className={`${TD} align-middle`} colSpan={2}>
                          Por faixa etária: {faixasGravadas(pl.faixas)!.map((v, i) => `${FAIXAS_ETARIAS[i]} ${brl(v)}`).join(" · ")}
                        </td>
                      ) : (
                        <>
                          <td className={`${TD_NUM} align-middle`}>{brl(Number(pl.valorTitular))}</td>
                          <td className={`${TD_NUM} align-middle`}>{brl(Number(pl.valorDependente))}</td>
                        </>
                      )}
                      <td className={TD}>
                        {tela.podeAgir && (
                          <FormularioDoDp2
                            acao={excluirPlanoDeSaudeAction}
                            rotulo="Excluir"
                            rotuloEnviando="Excluindo…"
                            variante="secondary"
                            tamanho="sm"
                            confirmar={{ titulo: "Excluir o plano?", texto: "Só sai se ninguém estiver nele.", rotulo: "Excluir" }}
                          >
                            <input type="hidden" name="planoId" value={pl.id} />
                          </FormularioDoDp2>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
          {tela.podeAgir && (
            <FormularioDoDp2 acao={criarPlanoDeSaudeAction} rotulo="Cadastrar plano" rotuloEnviando="Cadastrando…" variante="secondary" className="mb-6">
              <input type="hidden" name="companyId" value={empresaId} />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <CampoForm label="Plano" htmlFor="pl-nome">
                  <Input id="pl-nome" name="nome" maxLength={120} placeholder="Operadora e produto" required />
                </CampoForm>
                <CampoForm label="Tipo" htmlFor="pl-tipo">
                  <Select id="pl-tipo" name="tipo" defaultValue="SAUDE">
                    {Object.entries(TIPOS_DE_PLANO).map(([k, t]) => (
                      <option key={k} value={k}>
                        {t}
                      </option>
                    ))}
                  </Select>
                </CampoForm>
                <CampoForm label="CNPJ da operadora" htmlFor="pl-cnpj">
                  <Input id="pl-cnpj" name="cnpjOperadora" inputMode="numeric" maxLength={18} required />
                </CampoForm>
                <CampoForm label="Registro na ANS" htmlFor="pl-ans" dica="6 algarismos, na carteirinha ou no contrato.">
                  <Input id="pl-ans" name="registroAns" inputMode="numeric" maxLength={6} />
                </CampoForm>
                <CampoForm label="Parte do empregado: titular" htmlFor="pl-tit">
                  <Input id="pl-tit" name="valorTitular" inputMode="decimal" prefix="R$" />
                </CampoForm>
                <CampoForm label="Parte do empregado: por dependente" htmlFor="pl-dep">
                  <Input id="pl-dep" name="valorDependente" inputMode="decimal" prefix="R$" />
                </CampoForm>
              </div>
              <fieldset className="mt-4">
                <legend className="mb-2 text-label font-medium text-fg">Ou o valor por faixa etária da ANS (as 10 faixas; vale para o titular e cada dependente, pela idade no mês)</legend>
                <div className="grid gap-3 grid-cols-2 sm:grid-cols-5">
                  {FAIXAS_ETARIAS.map((f, i) => (
                    <CampoForm key={f} label={`${f} anos`} htmlFor={`pl-faixa${i}`}>
                      <Input id={`pl-faixa${i}`} name={`faixa${i}`} inputMode="decimal" prefix="R$" />
                    </CampoForm>
                  ))}
                </div>
              </fieldset>
            </FormularioDoDp2>
          )}
          {adesoesDaEmpresa.length > 0 && (
            <TabelaPadrao className="mb-4">
              <table className="w-full min-w-[820px]">
                <thead>
                  <tr>
                    <th className={TH}>Colaborador</th>
                    <th className={TH}>Plano</th>
                    <th className={TH}>Dependentes</th>
                    <th className={TH}>Período</th>
                    <th className={TH_NUM}>Desconto/mês</th>
                    <th className={TH}>
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {adesoesDaEmpresa.map((ad) => {
                    const ids = Array.isArray(ad.dependentes) ? (ad.dependentes as string[]) : [];
                    return (
                      <tr key={ad.id} className={TR}>
                        <td className={`${TD} align-middle`}>{ad.person.name}</td>
                        <td className={`${TD} align-middle`}>{ad.plano.nome}</td>
                        <td className={`${TD} align-middle`}>{ids.length ? ids.map((id) => dependenteDe.get(id)?.name ?? "—").join(", ") : "—"}</td>
                        <td className={`${TD} align-middle tabular-nums`}>
                          {formatCalendarDate(ad.inicio)}
                          {ad.fim ? ` a ${formatCalendarDate(ad.fim)}` : " em diante"}
                        </td>
                        <td className={`${TD_NUM} align-middle`}>
                          {(() => {
                            // O desconto deste mês, com as idades de hoje (no plano por faixa etária).
                            const [ano, mes] = hojeDosPlanos.split("-").map(Number);
                            const valores = { valorTitular: Number(ad.plano.valorTitular), valorDependente: Number(ad.plano.valorDependente), faixas: faixasGravadas(ad.plano.faixas) };
                            const nasc = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
                            return brl(
                              valorDoBeneficiario(valores, true, nasc(ad.person.birthDate), ano, mes).valor +
                                ids.reduce((s, id) => s + valorDoBeneficiario(valores, false, nasc(dependenteDe.get(id)?.birthDate), ano, mes).valor, 0)
                            );
                          })()}
                        </td>
                        <td className={TD}>
                          {tela.podeAgir && (
                            <span className="inline-flex flex-wrap items-end justify-end gap-2">
                              {!ad.fim && (
                                <FormularioDoDp2 acao={encerrarAdesaoAction} rotulo="Encerrar" rotuloEnviando="Encerrando…" variante="secondary" tamanho="sm" className="flex items-end gap-2">
                                  <input type="hidden" name="adesaoId" value={ad.id} />
                                  <CampoData id={`ad-fim-${ad.id}`} name="fim" />
                                </FormularioDoDp2>
                              )}
                              <FormularioDoDp2
                                acao={excluirAdesaoAction}
                                rotulo="Excluir"
                                rotuloEnviando="Excluindo…"
                                variante="secondary"
                                tamanho="sm"
                                confirmar={{ titulo: "Excluir a adesão?", texto: "O desconto sai das próximas folhas calculadas. Para quem saiu do plano, prefira encerrar.", rotulo: "Excluir" }}
                              >
                                <input type="hidden" name="adesaoId" value={ad.id} />
                              </FormularioDoDp2>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
          {tela.podeAgir && planosDaEmpresa.length > 0 && (
            <FormularioDoDp2 acao={aderirAoPlanoAction} rotulo="Incluir no plano" rotuloEnviando="Incluindo…" variante="secondary">
              <input type="hidden" name="companyId" value={empresaId} />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <CampoForm label="Colaborador" htmlFor="ad-personId">
                  <Select id="ad-personId" name="personId" defaultValue="" required>
                    <option value="" disabled>
                      Escolha…
                    </option>
                    {pessoas
                      .filter((p) => p.dp2Vinculo && !p.dismissalDate)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Plano" htmlFor="ad-planoId">
                  <Select id="ad-planoId" name="planoId" defaultValue={planosDaEmpresa[0].id}>
                    {planosDaEmpresa.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.nome}
                      </option>
                    ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Desde" htmlFor="ad-inicio">
                  <CampoData id="ad-inicio" name="inicio" required />
                </CampoForm>
                <CampoForm label="Até (se já tiver data)" htmlFor="ad-fim">
                  <CampoData id="ad-fim" name="fim" />
                </CampoForm>
              </div>
              {dependentesDaEmpresa.length === 0 && (
                <p className="mt-3 text-helper text-fg-muted">Para incluir dependentes no plano, cadastre-os antes pelo nome em Dependentes, nesta tela.</p>
              )}
              {dependentesDaEmpresa.length > 0 && (
                <fieldset className="mt-4">
                  <legend className="mb-2 text-label font-medium text-fg">Dependentes no plano (marque só os do colaborador escolhido)</legend>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {dependentesDaEmpresa.map((d) => (
                      <Checkbox key={d.id} id={`ad-dep-${d.id}`} name="dependentes" value={d.id} label={`${d.name} (de ${nomeDaPessoa.get(d.personId) ?? "—"})${d.cpf ? "" : " · sem CPF"}`} />
                    ))}
                  </div>
                </fieldset>
              )}
            </FormularioDoDp2>
          )}
        </Secao>
      )}

      {pessoas.some((p) => p.dp2Vinculo) && (episDaEmpresa.length > 0 || entregasDeEpi.length > 0) && (
        <Secao titulo="Entrega de EPI" apoio="A entrega de cada equipamento de proteção, com o CA. A ficha de controle sai por colaborador, para assinatura (NR-6). Os EPIs são cadastrados em DP › Configuração da empresa.">
          {entregasDeEpi.length > 0 && (
            <TabelaPadrao className="mb-4">
              <table className="w-full min-w-[720px]">
                <thead>
                  <tr>
                    <th className={TH}>Colaborador</th>
                    <th className={TH}>EPI</th>
                    <th className={TH}>Data</th>
                    <th className={TH_NUM}>Qtd.</th>
                    <th className={TH}>
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {entregasDeEpi.map((en) => (
                    <tr key={en.id} className={TR}>
                      <td className={`${TD} align-middle`}>{en.person.name}</td>
                      <td className={`${TD} align-middle`}>
                        {en.epi.nome} <span className="text-fg-muted">· CA {en.epi.ca}</span>
                      </td>
                      <td className={`${TD} align-middle tabular-nums`}>{formatCalendarDate(en.data)}</td>
                      <td className={`${TD_NUM} align-middle`}>{en.quantidade}</td>
                      <td className={TD}>
                        <span className="inline-flex gap-2">
                          <Button href={`/api/dp2/epi/${en.personId}`} variant="secondary" size="sm" download>
                            Ficha (PDF)
                          </Button>
                          {tela.podeAgir && (
                            <FormularioDoDp2
                              acao={excluirEntregaDeEpiAction}
                              rotulo="Excluir"
                              rotuloEnviando="Excluindo…"
                              variante="secondary"
                              tamanho="sm"
                              confirmar={{ titulo: "Excluir a entrega?", texto: "Ela sai da ficha de EPI do colaborador.", rotulo: "Excluir" }}
                            >
                              <input type="hidden" name="entregaId" value={en.id} />
                            </FormularioDoDp2>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
          {tela.podeAgir && episDaEmpresa.length > 0 && (
            <FormularioDoDp2 acao={registrarEntregaDeEpiAction} rotulo="Registrar entrega" rotuloEnviando="Registrando…" variante="secondary">
              <input type="hidden" name="companyId" value={empresaAtual} />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <CampoForm label="Colaborador" htmlFor="epi-personId">
                  <Select id="epi-personId" name="personId" defaultValue="" required>
                    <option value="" disabled>
                      Escolha…
                    </option>
                    {pessoas
                      .filter((p) => p.dp2Vinculo && !p.dismissalDate)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </Select>
                </CampoForm>
                <CampoForm label="EPI" htmlFor="epi-epiId">
                  <Select id="epi-epiId" name="epiId" defaultValue="" required>
                    <option value="" disabled>
                      Escolha…
                    </option>
                    {episDaEmpresa.map((e) => {
                      const ca = situacaoDoCa(e.validadeCa ? e.validadeCa.toISOString().slice(0, 10) : null, hojeNoEpi);
                      return (
                        <option key={e.id} value={e.id}>
                          {`${e.nome} · CA ${e.ca}${ca.tom === "vencido" ? " (CA vencido)" : ""}`}
                        </option>
                      );
                    })}
                  </Select>
                </CampoForm>
                <CampoForm label="Data da entrega" htmlFor="epi-data">
                  <CampoData id="epi-data" name="data" required />
                </CampoForm>
                <CampoForm label="Quantidade" htmlFor="epi-quantidade">
                  <Input id="epi-quantidade" name="quantidade" inputMode="numeric" defaultValue="1" maxLength={3} />
                </CampoForm>
              </div>
            </FormularioDoDp2>
          )}
        </Secao>
      )}

      {pessoas.some((p) => p.dp2Vinculo) && (tela.podeAgir || alocacoes.length > 0) && (
        <Secao
          titulo="Cessão de mão de obra e trabalho temporário"
          apoio="Em qual tomador cada colaborador trabalha. A folha da competência sai separada por tomador, para conferir a retenção de 11% do INSS na nota de cada um."
        >
          {alocacoes.length > 0 && (
            <TabelaPadrao className="mb-4">
              <table className="w-full min-w-[720px]">
                <thead>
                  <tr>
                    <th className={TH}>Colaborador</th>
                    <th className={TH}>Tomador</th>
                    <th className={TH}>Tipo</th>
                    <th className={TH}>Período</th>
                    <th className={TH}>
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {alocacoes.map((al) => (
                    <tr key={al.id} className={TR}>
                      <td className={`${TD} align-middle`}>{al.person.name}</td>
                      <td className={`${TD} align-middle`}>{rotuloDoTomador(al)}</td>
                      <td className={`${TD} align-middle`}>{NOME_DA_ALOCACAO[al.tipo as TipoDeAlocacao] ?? al.tipo}</td>
                      <td className={`${TD} align-middle tabular-nums`}>
                        {formatCalendarDate(al.inicio)} a {al.fim ? formatCalendarDate(al.fim) : "hoje"}
                      </td>
                      <td className={TD}>
                        {tela.podeAgir && (
                          <FormularioDoDp2
                            acao={excluirAlocacaoAction}
                            rotulo="Excluir"
                            rotuloEnviando="Excluindo…"
                            variante="secondary"
                            tamanho="sm"
                            confirmar={{ titulo: "Excluir a alocação?", texto: "O colaborador deixa de aparecer nesse tomador na folha por tomador.", rotulo: "Excluir" }}
                          >
                            <input type="hidden" name="alocacaoId" value={al.id} />
                          </FormularioDoDp2>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
          {tela.podeAgir && (
            <FormularioDoDp2 acao={registrarAlocacaoAction} rotulo="Registrar alocação" rotuloEnviando="Registrando…" variante="secondary">
              <input type="hidden" name="companyId" value={empresaAtual} />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <CampoForm label="Colaborador" htmlFor="al-personId">
                  <Select id="al-personId" name="personId" defaultValue="" required>
                    <option value="" disabled>
                      Escolha…
                    </option>
                    {pessoas
                      .filter((p) => p.dp2Vinculo && !p.dismissalDate)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Tipo" htmlFor="al-tipo">
                  <Select id="al-tipo" name="tipo" defaultValue="CESSAO" required>
                    <option value="CESSAO">{NOME_DA_ALOCACAO.CESSAO}</option>
                    <option value="TEMPORARIO">{NOME_DA_ALOCACAO.TEMPORARIO}</option>
                  </Select>
                </CampoForm>
                <CampoForm label="CNPJ do tomador" htmlFor="al-cnpj">
                  <Input id="al-cnpj" name="tomadorCnpj" inputMode="numeric" maxLength={18} placeholder="00.000.000/0000-00" required />
                </CampoForm>
                <CampoForm label="Nome do tomador" htmlFor="al-nome">
                  <Input id="al-nome" name="tomadorNome" maxLength={160} required />
                </CampoForm>
                <CampoForm label="Início" htmlFor="al-inicio">
                  <CampoData id="al-inicio" name="inicio" required />
                </CampoForm>
                <CampoForm label="Fim (em branco se continua)" htmlFor="al-fim">
                  <CampoData id="al-fim" name="fim" />
                </CampoForm>
              </div>
            </FormularioDoDp2>
          )}
        </Secao>
      )}

      {!escondeSalario && tela.podeAgir && pessoas.some((p) => p.dp2Vinculo?.nivelId && !p.dismissalDate) && (
        <Secao titulo="Aplicar níveis salariais" apoio="Leva o salário de cada contrato com nível para a faixa do tempo de casa na data: grava no histórico salarial e gera o S-2206.">
          <FormularioDoDp2
            acao={aplicarNiveisAction}
            rotulo="Aplicar níveis"
            rotuloEnviando="Aplicando…"
            variante="secondary"
            confirmar={{ titulo: "Aplicar os níveis salariais?", texto: "Quem alcançou outra faixa pelo tempo de casa muda de salário a partir da data.", rotulo: "Aplicar" }}
          >
            <input type="hidden" name="companyId" value={tela.empresa.id} />
            <div className="flex flex-wrap items-end gap-4">
              <CampoForm label="Vale a partir de" htmlFor="nivel-data">
                <CampoData id="nivel-data" name="data" required />
              </CampoForm>
              <Checkbox id="nivel-s2206" name="gerarS2206" label="Gerar o S-2206 de cada um" defaultChecked />
            </div>
          </FormularioDoDp2>
        </Secao>
      )}

      {tela.podeAgir && pessoas.some((p) => p.dp2Vinculo) && (
        <Secao titulo="Alterar contratos em lote" apoio="A mesma mudança em vários contratos: horário (com as horas e a jornada do eSocial), centro de custo, vale-transporte ou contribuição sindical.">
          <FormularioDoDp2
            acao={alterarEmLoteAction}
            rotulo="Aplicar aos marcados"
            rotuloEnviando="Aplicando…"
            variante="secondary"
            confirmar={{ titulo: "Alterar os contratos marcados?", texto: "A mudança vale para todos os colaboradores marcados. Recalcule as competências abertas depois.", rotulo: "Alterar" }}
          >
            <input type="hidden" name="companyId" value={tela.empresa.id} />
            <CampoForm label="Mudança" htmlFor="lote-alteracao" className="max-w-md">
              <Select id="lote-alteracao" name="alteracao" defaultValue="" required>
                <option value="" disabled>
                  Escolha…
                </option>
                {horarios.length > 0 && (
                  <optgroup label="Horário de trabalho">
                    {horarios.map((h) => (
                      <option key={h.id} value={`HORARIO:${h.id}`}>
                        {h.nome}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Centro de custo">
                  <option value="CENTRO:">Sem centro de custo</option>
                  {centrosDeCusto.map((c) => (
                    <option key={c.id} value={`CENTRO:${c.id}`}>
                      {c.code ? `${c.code} · ${c.name}` : c.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Vale-transporte">
                  <option value="VALE_TRANSPORTE:sim">Com vale-transporte</option>
                  <option value="VALE_TRANSPORTE:nao">Sem vale-transporte</option>
                </optgroup>
                <optgroup label="Contribuição sindical">
                  <option value="CONTRIBUICAO_SINDICAL:sim">Autorizou a contribuição</option>
                  <option value="CONTRIBUICAO_SINDICAL:nao">Não autorizou</option>
                </optgroup>
              </Select>
            </CampoForm>
            <fieldset className="mt-4">
              <legend className="text-label text-fg-secondary mb-2">Colaboradores</legend>
              <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                {pessoas
                  .filter((p) => p.dp2Vinculo && !p.dismissalDate)
                  .map((p) => (
                    <Checkbox key={p.id} id={`lote-${p.id}`} name="personId" value={p.id} label={p.name} />
                  ))}
              </div>
            </fieldset>
          </FormularioDoDp2>
        </Secao>
      )}

      {params.novo === "1" && !aberta && tela.podeAgir && (
        <ModalDoDp2
          key="novo"
          titulo="Novo colaborador"
          apoio={tela.empresa.nome}
          acao={criarColaboradorDp2Action}
          rotulo="Cadastrar colaborador"
          fecharHref="/dp2/colaboradores"
        >
          <>
            <input type="hidden" name="companyId" value={tela.empresa.id} />
            <BlocoDoContrato titulo="Pessoa">
              <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
                <CampoForm label="Nome completo" htmlFor="novo_nome" required className="sm:col-span-2">
                  <Input id="novo_nome" name="novo_nome" maxLength={120} required autoComplete="off" />
                </CampoForm>
                <CampoForm label="CPF" htmlFor="novo_cpf" required>
                  <Input id="novo_cpf" name="novo_cpf" inputMode="numeric" maxLength={14} placeholder="000.000.000-00" required autoComplete="off" />
                </CampoForm>
                <CampoForm label="Nascimento" htmlFor="novo_nascimento">
                  <CampoData id="novo_nascimento" name="novo_nascimento" />
                </CampoForm>
                <CampoForm label="Admissão" htmlFor="novo_admissao" required>
                  <CampoData id="novo_admissao" name="novo_admissao" />
                </CampoForm>
                <CampoForm label="Cargo" htmlFor="novo_cargo">
                  <Input id="novo_cargo" name="novo_cargo" maxLength={120} />
                </CampoForm>
                <CampoForm label="E-mail" htmlFor="novo_email">
                  <Input id="novo_email" name="novo_email" type="email" maxLength={160} />
                </CampoForm>
                <CampoForm label="Telefone" htmlFor="novo_telefone">
                  <Input id="novo_telefone" name="novo_telefone" inputMode="tel" maxLength={20} />
                </CampoForm>
              </div>
            </BlocoDoContrato>
            {camposDoContrato}
          </>
        </ModalDoDp2>
      )}
      {aberta && (
        <ModalDoDp2
          key={aberta.id}
          titulo={aberta.name}
          apoio={
            <>
              {aberta.cpf ? `CPF ${formatCpf(aberta.cpf)} · ` : ""}
              {aberta.admissionDate ? `admitido em ${formatCalendarDate(aberta.admissionDate)}` : "sem data de admissão no cadastro"}
              {" · "}
              {v ? <Selo tom="sucesso">Com contrato</Selo> : <Selo tom="atencao">Sem contrato</Selo>}
            </>
          }
          acao={tela.podeAgir && !escondeSalario ? salvarVinculoAction : undefined}
          rotulo={v ? "Salvar contrato" : "Criar contrato"}
          fecharHref="/dp2/colaboradores"
        >
          {restrito !== null ? (
            <p className="text-fs-3 text-fg-muted pb-1">{TEXTO_DO_SALARIO_RESTRITO[restrito]}</p>
          ) : tela.podeAgir ? (
            <>
              <input type="hidden" name="personId" value={aberta.id} />

              {camposDoContrato}
            </>
          ) : (
            <p className="text-fs-3 text-fg-muted pb-1">Você pode ver, mas não alterar contratos no DP.</p>
          )}
        </ModalDoDp2>
      )}
    </PageContainer>
  );
}

/** Uma seção do modal do contrato: o título pequeno em caixa alta e os campos. */
function BlocoDoContrato({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-border py-5 first-of-type:border-t-0 first-of-type:pt-2">
      <h3 className="text-fs-2 font-semibold uppercase tracking-wide text-fg-muted mb-3">{titulo}</h3>
      {children}
    </section>
  );
}

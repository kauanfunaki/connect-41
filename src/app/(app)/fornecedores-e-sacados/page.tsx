import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { notFound } from "next/navigation";
import { Layers, Users, ListTree, FolderKanban, Percent, Landmark } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canViewSector, canActOnSector } from "@/lib/auth/context";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { getModuleDef } from "@/lib/module-catalog";
import { formatCnpj, formatCpf } from "@/lib/format";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Card } from "@/components/ui/Card";
import { CascoDaTabela, ForaDaLista, contarItens } from "@/components/shared/CascoDaTabela";
import { Badge } from "@/components/ui/Badge";
import { StatusDot } from "@/components/shared/StatusDot";
import { CartoesNoCelular, TabelaNoDesktop, TabelaPadrao, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao } from "@/components/shared/ListaResponsiva";
import { Selo } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { rotuloDoTipo } from "@/lib/financeiro/tiposDeConta";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { AbasDeLink } from "@/components/financeiro/FiltroDePeriodo";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { TabelaFiltravel, LinhaFiltravel, FiltroDaColuna } from "@/components/shared/FiltroDeColunas";
import { NovaContraparte, EditarContraparte, type ContraparteDaFicha } from "@/components/financeiro/FormContraparte";
import { NovoCentroDeCusto, EditarCentroDeCusto } from "@/components/financeiro/FormCentroDeCusto";
import { NovoProjeto, EditarProjeto } from "@/components/financeiro/FormProjeto";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { ondeDaEmpresa } from "@/lib/financeiro/planoDeContas";
import { escolhasDeGrupo } from "@/lib/dre/estrutura";
import { modeloDaEmpresa } from "@/lib/dre/modeloDaEmpresa";
import { grupoDeTexto } from "@/lib/dre/mapeamento";
import { NovaCategoriaDaEmpresa, LinhaDaDre, EsconderDoPadrao, EditarCategoriaDaEmpresa } from "@/components/financeiro/PlanoDaEmpresa";
import { PageHeader } from "@/components/ui/PageHeader";
import { FormEncargosDaEmpresa } from "@/components/financeiro/FormEncargos";
import { descricaoDaRegra, regraDasColunas, regraNoCampo } from "@/lib/financeiro/baixa/encargos";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

export const dynamic = "force-dynamic";

const MODULE = "bpo_cadastros";
const SECTOR = getModuleDef(MODULE)!.sectorCode;

/**
 * O papel da ficha na lista de cadastros. Fornecedores, Sacados e Todos eram
 * três abas (02/12/2026, MEL-976, decisão 56): são a mesma lista com outro
 * recorte — o "Todos" é a soma das outras duas —, e aba troca a tela. Viraram o
 * filtro "Papel" no "Filtros", no mesmo parâmetro de antes (`?aba=sacados`,
 * `?aba=todos`), para os links antigos seguirem valendo; sem ele, Fornecedores.
 */
//
// Desde 06/12/2026 (MEL-1150, seção 8 A do paralelo com o Omie), como o
// cadastro único do Omie com tags: o filtro se chama "Tipo", abre em "Todos",
// e cada linha diz se a ficha é Cliente, Fornecedor ou os dois. O parâmetro
// segue o mesmo (`?aba=fornecedores`, `?aba=sacados`).
const PAPEIS = [
  { chave: "todos", rotulo: "Todos", um: "cadastro" },
  { chave: "fornecedores", rotulo: "Fornecedor", um: "fornecedor" },
  { chave: "sacados", rotulo: "Cliente", um: "cliente" },
] as const;
type Papel = (typeof PAPEIS)[number]["chave"];

const FILTRO_DO_PAPEL: CampoDeFiltro = {
  chave: "aba",
  rotulo: "Tipo",
  vazioLabel: PAPEIS[0].rotulo,
  sempreVisivel: true,
  opcoes: PAPEIS.slice(1).map((p) => ({ value: p.chave, label: p.rotulo })),
};

/** As abas que trocam a tela. A primeira é a lista de cadastros, em qualquer papel. */
// Os nomes e a ordem do Omie (06/12/2026, MEL-1150, seção 8 A): Clientes e
// fornecedores, Categorias, Departamentos, Projetos e Contas correntes. "Plano
// de contas" se confundia com o plano contábil da Domínio; "Centros de custo"
// são os departamentos do Omie, lidos de lá desde a mesma data. As chaves das
// abas não mudam, para os links salvos.
const ABAS = [
  { chave: "cadastros", rotulo: "Clientes e fornecedores", icone: <Users /> },
  { chave: "plano", rotulo: "Categorias", icone: <ListTree /> },
  { chave: "centros", rotulo: "Departamentos", icone: <Layers /> },
  { chave: "projetos", rotulo: "Projetos", icone: <FolderKanban /> },
  { chave: "contas", rotulo: "Contas correntes", icone: <Landmark /> },
  { chave: "encargos", rotulo: "Juros e multa", icone: <Percent /> },
] as const;

/**
 * Ativo/inativo do cadastro — contraparte e centro de custo — na bolinha, e não
 * no selo de situação (escolha 2A do Kauan, 08/10/2026). Era um `Badge` verde
 * ou cinza em cada linha.
 */
function Ativo({ ativo }: { ativo: boolean }) {
  return <StatusDot color={ativo ? "var(--c41-success)" : "var(--c41-fg-muted)"} label={ativo ? "Ativo" : "Inativo"} />;
}

function documento(d: string | null): string {
  if (!d) return "—";
  return d.length === 14 ? formatCnpj(d) : d.length === 11 ? formatCpf(d) : d;
}

/**
 * Cadastro esconde os inativos (15/10/2026), como Empresas e Pessoas: sem
 * `?situacao=`, só os ativos, com o aviso de quantos ficaram de fora e o
 * filtro para trazê-los. Inativo continua nas contas antigas — só sai da lista.
 */
type Situacao = "ativos" | "inativos" | "todos";

function lerSituacao(v: string | undefined): Situacao {
  return v === "inativos" || v === "todos" ? v : "ativos";
}

function naSituacao(ativo: boolean, s: Situacao): boolean {
  return s === "todos" || (s === "ativos" ? ativo : !ativo);
}

const FILTRO_DA_SITUACAO: CampoDeFiltro[] = [
  {
    chave: "situacao",
    rotulo: "Situação",
    vazioLabel: "Ativos",
    opcoes: [
      { value: "inativos", label: "Inativos" },
      { value: "todos", label: "Todos" },
    ],
  },
];

/**
 * Fornecedores e sacados da empresa cliente, e os centros de custo dela.
 *
 * **Uma ficha só para os dois papéis** — é como o schema modela
 * (`FinanceCounterparty`), porque o mesmo CNPJ costuma ser as duas coisas. Os
 * papéis não são tabelas diferentes: o papel sai do movimento. Fornecedor é quem
 * tem conta a pagar, sacado é quem tem conta a receber, e a ficha ainda sem
 * movimento aparece em Todos até a primeira conta dizer o que ela é.
 *
 * Centros de custo moram aqui porque são cadastro da mesma empresa, com a mesma
 * permissão, e a contraparte aponta para eles como centro padrão.
 */
export default async function CadastrosFinanceirosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const ctx = await getAuthContext();
  // Setor que opera o módulo neste tenant (ver `setorDoModulo`); o do catálogo
  // é só o padrão.
  const setores = ctx.tenantId ? ((await setoresDoModulo(ctx.tenantId, MODULE)) ?? [SECTOR]) : [SECTOR];
  if (!ctx.tenantId || !canViewSector(ctx, setores)) notFound();
  if (!(await isModuleEnabled(ctx.tenantId, MODULE))) notFound();

  const params = await searchParams;
  const aba = ABAS.find((a) => a.chave === params.aba)?.chave ?? "cadastros";
  const papel: Papel = PAPEIS.find((p) => p.chave === params.aba)?.chave ?? "todos";
  const situacao = lerSituacao(params.situacao);
  const podeEditar = canActOnSector(ctx, setores);
  // A empresa da URL, a última aberta pela pessoa — ou nenhuma, e a tela pede
  // (13/10/2026). Era a primeira em ordem alfabética, e o "Novo cadastro" caía
  // nela sem ninguém ter escolhido.
  const empresas = await empresasDoSeletor(ctx.tenantId);
  // Com uma empresa em foco (21/10/2026), só ela, a matriz e as filiais.
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, empresas, { comFoco: true });
  const companyId = empresa?.id ?? null;

  // A ação da tela vai no cabeçalho, como em pendências e no resto do app
  // (08/10/2026): o "Novo cadastro" ficava à direita da fileira do filtro.
  // Era aba de Cadastros (21/10/2026), com a barra de Empresas e Pessoas em
  // cima; desde 10/11/2026 (pedido do Kauan) é um item do grupo Cadastros no
  // menu lateral, com o título dela. As abas de baixo (a lista, Centros de
  // custo, Projetos…) continuam: são desta tela. Desde 04/12/2026 (MEL-1065)
  // o título é "Cadastros financeiros", o nome do item no fim do menu do BPO:
  // "Fornecedores e sacados" cobria só a primeira das cinco abas.
  const comAcao = (action?: React.ReactNode) => (
    <PageHeader
      title="Cadastros financeiros"
      action={action}
    />
  );
  const cabecalho = comAcao();
  // Trocar de empresa conserva a aba; a busca é da empresa anterior e fica para trás.
  const filtroDaEmpresa = (
    <FiltroDaEmpresa foco={foco} />
  );
  if (!empresa || !companyId) {
    return (
      <PageContainer>
        {cabecalho}
        {empresas.length === 0 ? (
          <EmptyState title="Nenhuma empresa ativa" icon={<Users />} />
        ) : (
          <>
            {filtroDaEmpresa}
            <EscolhaAEmpresa escolha={escolha} porQue="Fornecedores, sacados, centros de custo, projetos e o plano de contas são de cada empresa." />
          </>
        )}
      </PageContainer>
    );
  }
  // Todo formulário desta tela grava na empresa escolhida — o rodapé diz qual.
  const comEmpresa = (tela: React.ReactNode) => (
    <EmpresaDaTela empresa={{ nome: empresa.nome, cnpj: empresa.cnpj }}>{tela}</EmpresaDaTela>
  );

  const prisma = getPrisma();
  const href = (a: string) => `/fornecedores-e-sacados?empresa=${companyId}${a === "todos" || a === "cadastros" ? "" : `&aba=${a}`}`;
  const centros = await prisma.costCenter.findMany({
    where: { tenantId: ctx.tenantId, companyId },
    select: { id: true, name: true, code: true, active: true, omieCode: true },
    orderBy: { name: "asc" },
  });

  if (aba === "plano") {
    // O topo vai para dentro da aba porque o "Nova categoria" do cabeçalho
    // precisa dos grupos do plano, que só a aba consulta.
    return comEmpresa(
      <PageContainer>
        <AbaDoPlano
          tenantId={ctx.tenantId}
          companyId={companyId}
          podeEditar={podeEditar}
          topo={(acao) => (
            <>
              {comAcao(acao)}
              {filtroDaEmpresa}
              <AbasDeLink abas={ABAS.map((a) => ({ ...a, href: href(a.chave) }))} ativa={aba} />
            </>
          )}
        />
      </PageContainer>
    );
  }

  if (aba === "centros") {
    return comEmpresa(
      <PageContainer>
        {/* "Novo centro de custo" no cabeçalho, como o "Novo cadastro" das
            outras abas (escolha 5A, 08/10/2026): ficava à direita do filtro. */}
        {comAcao(podeEditar ? <NovoCentroDeCusto companyId={companyId} /> : undefined)}
        {filtroDaEmpresa}
        <AbasDeLink abas={ABAS.map((a) => ({ ...a, href: href(a.chave) }))} ativa={aba} />
        <AbaDeCentros
          tenantId={ctx.tenantId}
          companyId={companyId}
          centros={centros}
          podeEditar={podeEditar}
          situacao={situacao}
          hrefDeTodos={`${href("centros")}&situacao=todos`}
        />
      </PageContainer>
    );
  }

  if (aba === "projetos") {
    return comEmpresa(
      <PageContainer>
        {comAcao(podeEditar ? <NovoProjeto companyId={companyId} /> : undefined)}
        {filtroDaEmpresa}
        <AbasDeLink abas={ABAS.map((a) => ({ ...a, href: href(a.chave) }))} ativa={aba} />
        <AbaDeProjetos
          tenantId={ctx.tenantId}
          companyId={companyId}
          podeEditar={podeEditar}
          situacao={situacao}
          hrefDeTodos={`${href("projetos")}&situacao=todos`}
        />
      </PageContainer>
    );
  }

  if (aba === "contas") {
    return comEmpresa(
      <PageContainer>
        {cabecalho}
        {filtroDaEmpresa}
        <AbasDeLink abas={ABAS.map((a) => ({ ...a, href: href(a.chave) }))} ativa={aba} />
        <AbaDeContasCorrentes tenantId={ctx.tenantId} companyId={companyId} situacao={situacao} hrefDeTodos={`${href("contas")}&situacao=todos`} />
      </PageContainer>
    );
  }

  if (aba === "encargos") {
    return comEmpresa(
      <PageContainer>
        {cabecalho}
        {filtroDaEmpresa}
        <AbasDeLink abas={ABAS.map((a) => ({ ...a, href: href(a.chave) }))} ativa={aba} />
        <AbaDeEncargos tenantId={ctx.tenantId} companyId={companyId} podeEditar={podeEditar} />
      </PageContainer>
    );
  }

  const [contrapartes, movimento, categorias] = await Promise.all([
    prisma.financeCounterparty.findMany({
      where: { tenantId: ctx.tenantId, companyId },
      select: {
        id: true,
        name: true,
        document: true,
        email: true,
        active: true,
        defaultCategoryId: true,
        defaultCategory: { select: { name: true } },
        defaultCostCenterId: true,
        defaultCostCenter: { select: { name: true, active: true } },
        tradeName: true,
        phone: true,
        zipCode: true,
        addressStreet: true,
        addressNumber: true,
        addressComplement: true,
        neighborhood: true,
        city: true,
        stateCode: true,
        bankCode: true,
        bankAgency: true,
        bankAccount: true,
        pixKey: true,
        lateFinePercent: true,
        lateInterestPercent: true,
        earlyDiscountPercent: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.financeEntry.groupBy({
      by: ["counterpartyId", "kind"],
      // Renegociado e perdido ainda dizem o papel da ficha: são contas a receber
      // que existiram, e o sacado não vira "sem movimento" porque fez um acordo.
      where: {
        tenantId: ctx.tenantId,
        companyId,
        OR: [{ status: { not: "CANCELADO" } }, { closeReason: { in: ["RENEGOCIADO", "PERDA"] } }],
      },
      _count: { _all: true },
    }),
    prisma.financeCategory.findMany({
      where: ondeDaEmpresa(ctx.tenantId, companyId, { kind: "PAGAR" }),
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const contas = new Map<string, { pagar: number; receber: number }>();
  for (const m of movimento) {
    const atual = contas.get(m.counterpartyId) ?? { pagar: 0, receber: 0 };
    if (m.kind === "PAGAR") atual.pagar = m._count._all;
    else atual.receber = m._count._all;
    contas.set(m.counterpartyId, atual);
  }

  const busca = (params.q ?? "").trim().toLowerCase();
  const daAbaEBusca = contrapartes.filter((c) => {
    const n = contas.get(c.id) ?? { pagar: 0, receber: 0 };
    const naAba = papel === "todos" || (papel === "fornecedores" ? n.pagar > 0 : n.receber > 0);
    const naBusca = !busca || c.name.toLowerCase().includes(busca) || (c.document ?? "").includes(busca.replace(/\D/g, "") || "\u0000");
    return naAba && naBusca;
  });
  const visiveis = daAbaEBusca.filter((c) => naSituacao(c.active, situacao));
  const inativosDeFora = situacao === "ativos" ? daAbaEBusca.length - visiveis.length : 0;
  const hrefDeTodos = `${href(papel)}${params.q ? `&q=${encodeURIComponent(params.q)}` : ""}&situacao=todos`;

  const listaDeCategorias = categorias.map((c) => ({ id: c.id, nome: c.name }));
  // Inativo não é oferecido como padrão novo — ver `centroPadraoValido`.
  const centrosAtivos = centros.filter((c) => c.active).map((c) => ({ id: c.id, nome: c.name }));
  // A ficha inteira vai para o modal de edição — o cartão e a tabela usam a mesma.
  const fichaDe = (c: (typeof contrapartes)[number]): ContraparteDaFicha => ({
    id: c.id,
    nome: c.name,
    documento: c.document,
    email: c.email,
    defaultCategoryId: c.defaultCategoryId,
    ativo: c.active,
    defaultCostCenterId: c.defaultCostCenterId,
    centroPadraoNome: c.defaultCostCenter?.name ?? null,
    tradeName: c.tradeName,
    phone: c.phone,
    zipCode: c.zipCode,
    addressStreet: c.addressStreet,
    addressNumber: c.addressNumber,
    addressComplement: c.addressComplement,
    neighborhood: c.neighborhood,
    city: c.city,
    stateCode: c.stateCode,
    bankCode: c.bankCode,
    bankAgency: c.bankAgency,
    bankAccount: c.bankAccount,
    pixKey: c.pixKey,
    encargos: regraNoCampo(c),
  });

  return comEmpresa(
    <PageContainer>
      {comAcao(podeEditar ? <NovaContraparte companyId={companyId} categorias={listaDeCategorias} centros={centrosAtivos} /> : undefined)}
      {filtroDaEmpresa}
      <AbasDeLink abas={ABAS.map((a) => ({ ...a, href: href(a.chave) }))} ativa={aba} />


      {/* No casco das listas irmãs, com a contagem e a busca na barra
          (08/10/2026): a busca ficava solta acima da tabela, sem contagem. */}
      <CascoDaTabela fora={<ForaDaLista n={inativosDeFora} um="inativo oculto" varios="inativos ocultos" href={hrefDeTodos} />}
        contagem={contarItens(visiveis.length, "cadastro", "cadastros")}
        busca={
          <FormularioDeFiltro action="/fornecedores-e-sacados" className="max-w-full">
            <input type="hidden" name="empresa" value={companyId} />
            {papel !== "todos" && <input type="hidden" name="aba" value={papel} />}
            {situacao !== "ativos" && <input type="hidden" name="situacao" value={situacao} />}
            {/* Com a lupa e o "limpar" das outras listas (15/10/2026). */}
            <CampoDeBusca compact name="q" defaultValue={params.q ?? ""} placeholder="Buscar por nome ou documento…" aria-label="Buscar cadastro" className="w-72 max-w-full" />
          </FormularioDeFiltro>
        }
        filtros={<FiltrosDaTela campos={[FILTRO_DO_PAPEL, ...FILTRO_DA_SITUACAO]} naBarra />}
      >
      {visiveis.length === 0 ? (
        <EmptyState
          title={
            busca
              ? "Nada encontrado"
              : `Nenhum ${PAPEIS.find((p) => p.chave === papel)!.um}${situacao === "inativos" ? " inativo" : ""}`
          }
          description="Cadastros nascem do lançamento de uma nota, de um lançamento manual, da importação por CSV, ou daqui."
          icon={<Users />}
        />
      ) : (
        <>
          <CartoesNoCelular>
            {visiveis.map((c) => {
              const n = contas.get(c.id) ?? { pagar: 0, receber: 0 };
              return (
                <Cartao key={c.id}>
                  <TopoDoCartao nome={c.name} />
                  <TagsDoCadastro {...n} />
                  {c.email && <InfoDoCartao>{c.email}</InfoDoCartao>}
                  <InfoDoCartao className="tabular-nums">{documento(c.document)}</InfoDoCartao>
                  <InfoDoCartao className="mt-1">
                    categoria padrão {c.defaultCategory?.name ?? "—"} · centro padrão {c.defaultCostCenter?.name ?? "—"}
                    {c.defaultCostCenter && !c.defaultCostCenter.active && (
                      <span className="text-warning-fg"> (inativo — não é herdado)</span>
                    )}
                  </InfoDoCartao>
                  <InfoDoCartao className="tabular-nums">
                    {n.pagar} a pagar · {n.receber} a receber
                  </InfoDoCartao>
                  <PeDoCartao>
                    <Ativo ativo={c.active} />
                    {podeEditar && (
                      <span className="ml-auto">
                        <EditarContraparte companyId={companyId} categorias={listaDeCategorias} centros={centrosAtivos} contraparte={fichaDe(c)} />
                      </span>
                    )}
                  </PeDoCartao>
                </Cartao>
              );
            })}
          </CartoesNoCelular>

          <TabelaFiltravel
            linhas={visiveis.map((c) => ({
              id: c.id,
              valores: {
                nome: c.name,
                categoria: c.defaultCategory?.name ?? "",
                centro: c.defaultCostCenter?.name ?? "",
                situacao: c.active ? "Ativo" : "Inativo",
              },
            }))}
          >
          <TabelaNoDesktop padrao>
          <table className="w-full min-w-[920px]">
            <thead>
              <tr className="text-micro uppercase tracking-wide text-fg-muted border-b border-border">
                <th className="py-2 pr-3 font-medium"><FiltroDaColuna rotulo="Nome" chave="nome" /></th>
                <th className="py-2 pr-3 font-medium">Documento</th>
                <th className="py-2 pr-3 font-medium"><FiltroDaColuna rotulo="Categoria padrão" chave="categoria" /></th>
                <th className="py-2 pr-3 font-medium"><FiltroDaColuna rotulo="Centro padrão" chave="centro" /></th>
                <th className="py-2 pr-3 font-medium">Contas a pagar</th>
                <th className="py-2 pr-3 font-medium">Contas a receber</th>
                <th className="py-2 pr-3 font-medium"><FiltroDaColuna rotulo="Situação" chave="situacao" align="right" /></th>
                <th className="py-2 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((c) => {
                const n = contas.get(c.id) ?? { pagar: 0, receber: 0 };
                return (
                  <LinhaFiltravel key={c.id} id={c.id} className="border-b border-border-soft align-top hover:bg-surface-hover transition-colors">
                    <td className="py-2.5 pr-3">
                      <span className="font-medium">{c.name}</span>
                      {c.email && <span className="block text-micro text-fg-muted">{c.email}</span>}
                      <TagsDoCadastro {...n} />
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums text-fg-secondary">{documento(c.document)}</td>
                    <td className="py-2.5 pr-3 text-fg-secondary">{c.defaultCategory?.name ?? "—"}</td>
                    <td className="py-2.5 pr-3 text-fg-secondary">
                      {c.defaultCostCenter?.name ?? "—"}
                      {c.defaultCostCenter && !c.defaultCostCenter.active && (
                        <span className="block text-micro text-warning-fg">inativo — não é herdado</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{n.pagar}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{n.receber}</td>
                    <td className="py-2.5 pr-3">
                      <Ativo ativo={c.active} />
                    </td>
                    <td className="py-2.5">
                      {podeEditar && (
                        <EditarContraparte companyId={companyId} categorias={listaDeCategorias} centros={centrosAtivos} contraparte={fichaDe(c)} />
                      )}
                    </td>
                  </LinhaFiltravel>
                );
              })}
            </tbody>
          </table>
          </TabelaNoDesktop>
          </TabelaFiltravel>
        </>
      )}
      </CascoDaTabela>
    </PageContainer>
  );
}

async function AbaDeCentros({
  tenantId,
  companyId,
  centros: todosOsCentros,
  podeEditar,
  situacao,
  hrefDeTodos,
}: {
  tenantId: string;
  companyId: string;
  centros: { id: string; name: string; code: string | null; active: boolean; omieCode: string | null }[];
  podeEditar: boolean;
  situacao: Situacao;
  hrefDeTodos: string;
}) {
  // Inativo fora da lista por padrão, como nos cadastros (15/10/2026).
  const centros = todosOsCentros.filter((c) => naSituacao(c.active, situacao));
  const inativosDeFora = situacao === "ativos" ? todosOsCentros.length - centros.length : 0;
  const filtros = <FiltrosDaTela campos={FILTRO_DA_SITUACAO} naBarra />;
  // No casco, com a contagem na barra e o vazio dentro (08/10/2026).
  if (centros.length === 0) {
    return (
      <>
        <CascoDaTabela fora={<ForaDaLista n={inativosDeFora} um="inativo oculto" varios="inativos ocultos" href={hrefDeTodos} />} contagem={contarItens(0, "centro de custo", "centros de custo")} filtros={filtros}>
          <EmptyState
            title={
              situacao === "inativos"
                ? "Nenhum centro de custo inativo"
                : inativosDeFora > 0
                  ? "Nenhum centro de custo ativo"
                  : "Nenhum centro de custo nesta empresa"
            }
            description="Centro de custo é opcional: cadastre unidades, obras ou projetos para ver a DRE econômica por centro."
            icon={<Layers />}
          />
        </CascoDaTabela>
      </>
    );
  }

  const prisma = getPrisma();
  // Quantos lançamentos cada centro tem — é o que diz se inativar tira alguém
  // do relatório (não tira: inativo continua nele, e a tela diz isso).
  const [uso, padroes] = await Promise.all([
    prisma.financeEntry.groupBy({
      by: ["costCenterId"],
      where: { tenantId, companyId, costCenterId: { not: null } },
      _count: { _all: true },
    }),
    prisma.financeCounterparty.groupBy({
      by: ["defaultCostCenterId"],
      where: { tenantId, companyId, defaultCostCenterId: { not: null } },
      _count: { _all: true },
    }),
  ]);
  const lancamentos = new Map(uso.map((u) => [u.costCenterId, u._count._all]));
  const contrapartes = new Map(padroes.map((u) => [u.defaultCostCenterId, u._count._all]));

  return (
    <>
      <CascoDaTabela fora={<ForaDaLista n={inativosDeFora} um="inativo oculto" varios="inativos ocultos" href={hrefDeTodos} />} contagem={contarItens(centros.length, "centro de custo", "centros de custo")} filtros={filtros}>
      <CartoesNoCelular>
        {centros.map((c) => (
          <Cartao key={c.id}>
            <TopoDoCartao nome={c.name} valor={c.code ?? undefined} />
            <InfoDoCartao className="tabular-nums mt-1">
              {lancamentos.get(c.id) ?? 0} lançamento(s) · padrão de {contrapartes.get(c.id) ?? 0} contraparte(s)
            </InfoDoCartao>
            <PeDoCartao>
              <Ativo ativo={c.active} />
              {podeEditar && (
                <span className="ml-auto">
                  <EditarCentroDeCusto centro={{ id: c.id, nome: c.name, codigo: c.code, ativo: c.active }} />
                </span>
              )}
            </PeDoCartao>
          </Cartao>
        ))}
      </CartoesNoCelular>

      <TabelaNoDesktop padrao>
      <table className="w-full min-w-[720px]">
        <thead>
          <tr className="text-micro uppercase tracking-wide text-fg-muted border-b border-border">
            <th className="py-2 pr-3 font-medium">Nome</th>
            <th className="py-2 pr-3 font-medium">Código</th>
            <th className="py-2 pr-3 font-medium text-right">Lançamentos</th>
            <th className="py-2 pr-3 font-medium text-right">Padrão de contrapartes</th>
            <th className="py-2 pr-3 font-medium">Situação</th>
            <th className="py-2 font-medium"></th>
          </tr>
        </thead>
        <tbody>
          {centros.map((c) => (
            <tr key={c.id} className="border-b border-border-soft align-top hover:bg-surface-hover transition-colors">
              <td className="py-2.5 pr-3 font-medium">
                {c.name}
                {c.omieCode && <SeloDoOmie />}
              </td>
              <td className="py-2.5 pr-3 text-fg-secondary tabular-nums">{c.code ?? "—"}</td>
              <td className="py-2.5 pr-3 text-right tabular-nums">{lancamentos.get(c.id) ?? 0}</td>
              <td className="py-2.5 pr-3 text-right tabular-nums">{contrapartes.get(c.id) ?? 0}</td>
              <td className="py-2.5 pr-3">
                <Ativo ativo={c.active} />
              </td>
              <td className="py-2.5">
                {podeEditar && <EditarCentroDeCusto centro={{ id: c.id, nome: c.name, codigo: c.code, ativo: c.active }} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </TabelaNoDesktop>
      </CascoDaTabela>
    </>
  );
}

/**
 * Projetos da empresa (19/10) — o "Projeto" do Omie. A mesma lista dos centros
 * de custo: nome, quantos lançamentos tem, situação; inativo fora por padrão.
 */
async function AbaDeProjetos({
  tenantId,
  companyId,
  podeEditar,
  situacao,
  hrefDeTodos,
}: {
  tenantId: string;
  companyId: string;
  podeEditar: boolean;
  situacao: Situacao;
  hrefDeTodos: string;
}) {
  const prisma = getPrisma();
  const [todos, uso] = await Promise.all([
    prisma.financeProject.findMany({
      where: { tenantId, companyId },
      select: { id: true, name: true, active: true, omieCode: true },
      orderBy: { name: "asc" },
    }),
    prisma.financeEntry.groupBy({
      by: ["projectId"],
      where: { tenantId, companyId, projectId: { not: null } },
      _count: { _all: true },
    }),
  ]);
  const projetos = todos.filter((p) => naSituacao(p.active, situacao));
  const inativosDeFora = situacao === "ativos" ? todos.length - projetos.length : 0;
  const lancamentos = new Map(uso.map((u) => [u.projectId, u._count._all]));
  const filtros = <FiltrosDaTela campos={FILTRO_DA_SITUACAO} naBarra />;

  return (
    <>
      <CascoDaTabela fora={<ForaDaLista n={inativosDeFora} um="inativo oculto" varios="inativos ocultos" href={hrefDeTodos} />} contagem={contarItens(projetos.length, "projeto", "projetos")} filtros={filtros}>
        {projetos.length === 0 ? (
          <EmptyState
            title={
              situacao === "inativos" ? "Nenhum projeto inativo" : inativosDeFora > 0 ? "Nenhum projeto ativo" : "Nenhum projeto nesta empresa"
            }
            description="Projeto é opcional: cadastre obras, eventos ou contratos para acompanhar receita e despesa de cada um."
            icon={<FolderKanban />}
          />
        ) : (
          <>
            <CartoesNoCelular>
              {projetos.map((p) => (
                <Cartao key={p.id}>
                  <TopoDoCartao nome={p.name} />
                  <InfoDoCartao className="tabular-nums mt-1">{lancamentos.get(p.id) ?? 0} lançamento(s)</InfoDoCartao>
                  <PeDoCartao>
                    <Ativo ativo={p.active} />
                    {podeEditar && (
                      <span className="ml-auto">
                        <EditarProjeto projeto={{ id: p.id, nome: p.name, ativo: p.active }} />
                      </span>
                    )}
                  </PeDoCartao>
                </Cartao>
              ))}
            </CartoesNoCelular>

            <TabelaNoDesktop padrao>
              <table className="w-full min-w-[560px]">
                <thead>
                  <tr className="text-micro uppercase tracking-wide text-fg-muted border-b border-border">
                    <th className="py-2 pr-3 font-medium">Nome</th>
                    <th className="py-2 pr-3 font-medium text-right">Lançamentos</th>
                    <th className="py-2 pr-3 font-medium">Situação</th>
                    <th className="py-2 font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {projetos.map((p) => (
                    <tr key={p.id} className="border-b border-border-soft align-top hover:bg-surface-hover transition-colors">
                      <td className="py-2.5 pr-3 font-medium">
                        {p.name}
                        {p.omieCode && <SeloDoOmie />}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{lancamentos.get(p.id) ?? 0}</td>
                      <td className="py-2.5 pr-3">
                        <Ativo ativo={p.active} />
                      </td>
                      <td className="py-2.5">{podeEditar && <EditarProjeto projeto={{ id: p.id, nome: p.name, ativo: p.active }} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaNoDesktop>
          </>
        )}
      </CascoDaTabela>
    </>
  );
}

/**
 * O plano de contas **desta empresa**: o padrão do escritório, o que a empresa
 * escondeu dele e as categorias só dela (criadas aqui ou trazidas do Omie).
 */
async function AbaDoPlano({
  tenantId,
  companyId,
  podeEditar,
  topo,
}: {
  tenantId: string;
  companyId: string;
  podeEditar: boolean;
  /** Cabeçalho, filtro e abas da tela, com a ação de criar no cabeçalho. */
  topo: (acao?: React.ReactNode) => React.ReactNode;
}) {
  const prisma = getPrisma();
  const [categorias, ocultas, excecoes, uso, modelo] = await Promise.all([
    prisma.financeCategory.findMany({
      where: ondeDaEmpresa(tenantId, companyId, { apenasAtivas: false, incluirOcultas: true }),
      select: { id: true, name: true, kind: true, planGroup: true, dreGroup: true, active: true, companyId: true, omieCode: true },
      orderBy: [{ planGroup: "asc" }, { name: "asc" }],
    }),
    prisma.financeCategoryHidden.findMany({ where: { tenantId, companyId }, select: { categoryId: true } }),
    prisma.dreCategoryMapping.findMany({ where: { tenantId, companyId }, select: { categoryId: true, grupo: true } }),
    prisma.financeEntry.groupBy({ by: ["categoryId"], where: { tenantId, companyId, categoryId: { not: null } }, _count: { _all: true } }),
    modeloDaEmpresa(tenantId, companyId),
  ]);
  const oculta = new Set(ocultas.map((o) => o.categoryId));
  // A exceção lida no modelo do DRE da empresa (21/10/2026): o seletor mostra
  // os grupos dele.
  const excecao = new Map(excecoes.map((e) => [e.categoryId, grupoDeTexto(e.grupo, modelo) ?? e.grupo]));
  const lancamentos = new Map(uso.map((u) => [u.categoryId, u._count._all]));
  // Os grupos do modelo do DRE da empresa e as escolhas de fora do resultado —
  // transferência e "desconsiderar" (13/10/2026) —, as mesmas da fila da DRE.
  const linhas = escolhasDeGrupo(modelo);
  const rotulo = (codigo: string | null) =>
    codigo
      ? (linhas.find((l) => l.code === grupoDeTexto(codigo, modelo))?.label ?? (modelo.codigo === "padrao" ? codigo : "sem linha neste modelo"))
      : "sem linha";
  const grupos = [...new Set(categorias.map((c) => c.planGroup).filter((g): g is string => !!g))].sort();
  const daEmpresa = categorias.filter((c) => c.companyId).length;

  return (
    <>
      {/* "Nova categoria" no cabeçalho da tela (escolha 5A, 08/10/2026): era
          "Categoria só desta empresa", à direita deste parágrafo. */}
      {topo(podeEditar ? <NovaCategoriaDaEmpresa companyId={companyId} linhas={linhas} grupos={grupos} /> : undefined)}
      {daEmpresa > 0 && (
        <p className="text-helper text-fg-muted max-w-2xl mb-3">
          {daEmpresa} categoria{daEmpresa > 1 ? "s" : ""} só desta empresa.
        </p>
      )}
      {categorias.length === 0 ? (
        // Em cartão, como o vazio das outras abas (08/10/2026): solto, ele
        // flutuava no fundo da tela.
        <Card>
          <EmptyState
            title="Plano de contas vazio"
            description="Carregue o plano padrão em Configurações › Plano de contas, ou crie aqui uma categoria só desta empresa."
            icon={<Layers />}
          />
        </Card>
      ) : (
        (["PAGAR", "RECEBER"] as const).map((kind) => {
          const doLado = categorias.filter((c) => c.kind === kind);
          if (doLado.length === 0) return null;
          return (
            <div key={kind} className="mb-6">
              <h3 className="text-section font-semibold text-fg mb-2">{kind === "PAGAR" ? "Despesas (a pagar)" : "Receitas (a receber)"}</h3>
              {/* No celular, cartões como nas outras abas (15/10/2026): as duas
                  tabelas rolavam de lado, com a linha da DRE fora da tela. */}
              <CartoesNoCelular>
                {doLado.map((c) => {
                  const escondida = oculta.has(c.id);
                  const propria = c.companyId !== null;
                  return (
                    <Cartao key={c.id} className={escondida || !c.active ? "opacity-60" : ""}>
                      <TopoDoCartao nome={c.name} />
                      <InfoDoCartao className="tabular-nums">
                        {c.planGroup ?? "Sem grupo do plano"} · {lancamentos.get(c.id) ?? 0} lançamento(s)
                      </InfoDoCartao>
                      <div className="mt-2">
                        {podeEditar && !escondida ? (
                          <LinhaDaDre
                            companyId={companyId}
                            categoryId={c.id}
                            valor={propria ? (grupoDeTexto(c.dreGroup, modelo) ?? "") : (excecao.get(c.id) ?? "")}
                            linhas={linhas}
                            rotuloDoPadrao={propria ? undefined : rotulo(c.dreGroup)}
                          />
                        ) : (
                          <InfoDoCartao>Linha da DRE: {rotulo(excecao.get(c.id) ?? c.dreGroup)}</InfoDoCartao>
                        )}
                      </div>
                      <PeDoCartao>
                        {propria && <Badge variant="info">{c.omieCode ? "Do Omie" : "Desta empresa"}</Badge>}
                        {escondida && <StatusDot color="var(--c41-fg-muted)" label="Não usada aqui" />}
                        {!c.active && <StatusDot color="var(--c41-fg-muted)" label="Inativa" />}
                        {podeEditar && (
                          <span className="ml-auto">
                            {propria ? (
                              <EditarCategoriaDaEmpresa
                                categoria={{ id: c.id, nome: c.name, grupo: c.planGroup, linha: grupoDeTexto(c.dreGroup, modelo) ?? "", ativa: c.active }}
                                linhas={linhas}
                              />
                            ) : (
                              <EsconderDoPadrao companyId={companyId} categoryId={c.id} oculta={escondida} />
                            )}
                          </span>
                        )}
                      </PeDoCartao>
                    </Cartao>
                  );
                })}
              </CartoesNoCelular>
              <TabelaNoDesktop padrao>
                {/* Largura fixa e as mesmas colunas nas duas tabelas
                    (08/10/2026): cada uma calculava a sua, e "Categoria" e
                    "Lançamentos" ficavam desalinhados entre Despesas e Receitas. */}
                <table className="w-full table-fixed min-w-[1000px]">
                  <colgroup>
                    <col />
                    <col className="w-[180px]" />
                    <col className="w-[260px]" />
                    <col className="w-[110px]" />
                    <col className="w-[200px]" />
                  </colgroup>
                  <thead>
                    <tr className="text-micro uppercase tracking-wide text-fg-muted border-b border-border">
                      <th className="py-2 pr-3 font-medium">Categoria</th>
                      <th className="py-2 pr-3 font-medium">Grupo do plano</th>
                      <th className="py-2 pr-3 font-medium">Linha da DRE nesta empresa</th>
                      <th className="py-2 pr-3 font-medium text-right">Lançamentos</th>
                      <th className="py-2 font-medium"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {doLado.map((c) => {
                      const escondida = oculta.has(c.id);
                      const propria = c.companyId !== null;
                      return (
                        <tr key={c.id} className={`border-b border-border-soft align-top ${escondida || !c.active ? "opacity-60" : ""}`}>
                          <td className="py-2 pr-3">
                            <span className="font-medium">{c.name}</span>
                            <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
                              {propria ? (
                                <Badge variant="info">{c.omieCode ? "Do Omie" : "Desta empresa"}</Badge>
                              ) : null}
                              {/* Origem é categoria (Badge); escondida e inativa são o
                                  ativo/inativo da categoria nesta empresa (bolinha). */}
                              {escondida && <StatusDot color="var(--c41-fg-muted)" label="Não usada aqui" />}
                              {!c.active && <StatusDot color="var(--c41-fg-muted)" label="Inativa" />}
                            </span>
                          </td>
                          <td className="py-2 pr-3 text-fg-secondary">{c.planGroup ?? "—"}</td>
                          <td className="py-2 pr-3">
                            {podeEditar && !escondida ? (
                              <LinhaDaDre
                                companyId={companyId}
                                categoryId={c.id}
                                valor={propria ? (grupoDeTexto(c.dreGroup, modelo) ?? "") : (excecao.get(c.id) ?? "")}
                                linhas={linhas}
                                rotuloDoPadrao={propria ? undefined : rotulo(c.dreGroup)}
                              />
                            ) : (
                              <span className="text-fg-secondary">{rotulo(excecao.get(c.id) ?? c.dreGroup)}</span>
                            )}
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums">{lancamentos.get(c.id) ?? 0}</td>
                          <td className="py-2">
                            {podeEditar &&
                              (propria ? (
                                <EditarCategoriaDaEmpresa
                                  categoria={{ id: c.id, nome: c.name, grupo: c.planGroup, linha: grupoDeTexto(c.dreGroup, modelo) ?? "", ativa: c.active }}
                                  linhas={linhas}
                                />
                              ) : (
                                <EsconderDoPadrao companyId={companyId} categoryId={c.id} oculta={escondida} />
                              ))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TabelaNoDesktop>
            </div>
          );
        })
      )}
    </>
  );
}

/**
 * Juros e multa pelo atraso (22/10/2026): a regra da empresa, que a janela da
 * baixa usa para já vir com juros, multa e desconto calculados pela data — e
 * a lista de quem tem regra própria, na ficha. A conta é
 * src/lib/financeiro/baixa/encargos.ts.
 */
async function AbaDeEncargos({ tenantId, companyId, podeEditar }: { tenantId: string; companyId: string; podeEditar: boolean }) {
  const prisma = getPrisma();
  const [empresa, comRegra] = await Promise.all([
    prisma.company.findFirst({
      where: { id: companyId, tenantId },
      select: { lateFinePercent: true, lateInterestPercent: true, earlyDiscountPercent: true },
    }),
    prisma.financeCounterparty.findMany({
      where: {
        tenantId,
        companyId,
        OR: [{ lateFinePercent: { not: null } }, { lateInterestPercent: { not: null } }, { earlyDiscountPercent: { not: null } }],
      },
      select: { id: true, name: true, active: true, lateFinePercent: true, lateInterestPercent: true, earlyDiscountPercent: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const regra = regraDasColunas(empresa);
  return (
    <div className="flex flex-col gap-4">
      <Card className="p-5">
        <h2 className="mb-1 text-label font-semibold text-fg">Regra da empresa</h2>
        <p className="mb-4 text-helper text-fg-secondary">
          {regra ? `${descricaoDaRegra(regra)}.` : "Sem regra: juros, multa e desconto da baixa ficam em zero, e quem baixa preenche."}
        </p>
        <FormEncargosDaEmpresa companyId={companyId} valores={regraNoCampo(empresa)} podeEditar={podeEditar} />
      </Card>
      <Card className="p-5">
        <h2 className="mb-3 text-label font-semibold text-fg">Com regra própria</h2>
        {comRegra.length === 0 ? (
          <VazioDeSecao>Nenhum cadastro com regra própria.</VazioDeSecao>
        ) : (
          <ul className="divide-y divide-border-soft text-ui">
            {comRegra.map((c) => (
              <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <span className="font-medium">
                  {c.name}
                  {!c.active && <span className="ml-1 text-micro text-fg-muted">(inativo)</span>}
                </span>
                <span className="text-fg-secondary">{descricaoDaRegra(regraDasColunas(c)!)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

/** As tags da ficha, como no cadastro do Omie (06/12/2026, MEL-1150): pelo que ela tem em contas. */
function TagsDoCadastro({ pagar, receber }: { pagar: number; receber: number }) {
  if (!pagar && !receber) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {receber > 0 && <Selo tom="marca">Cliente</Selo>}
      {pagar > 0 && <Selo tom="neutro">Fornecedor</Selo>}
    </span>
  );
}

/** O departamento ou o projeto que veio do Omie (`omieCode`, 06/12/2026, MEL-1150). */
function SeloDoOmie() {
  return (
    <span className="ml-2 align-middle">
      <Selo tom="neutro">Omie</Selo>
    </span>
  );
}

/**
 * Contas correntes (06/12/2026, MEL-1150, seção 8 A): as contas da empresa,
 * só para consulta, como o cadastro de contas correntes do Omie. O cadastro e
 * a edição continuam na Conciliação bancária, ao lado do extrato.
 */
async function AbaDeContasCorrentes({
  tenantId,
  companyId,
  situacao,
  hrefDeTodos,
}: {
  tenantId: string;
  companyId: string;
  situacao: Situacao;
  hrefDeTodos: string;
}) {
  const todas = await getPrisma().bankAccount.findMany({
    where: { tenantId, companyId },
    select: { id: true, nickname: true, bankCode: true, agency: true, accountNumber: true, accountDigits: true, type: true, omieAccountId: true, active: true },
    orderBy: { nickname: "asc" },
  });
  const contas = todas.filter((c) => naSituacao(c.active, situacao));
  const inativasDeFora = situacao === "ativos" ? todas.length - contas.length : 0;
  const numero = (c: (typeof contas)[number]) => [c.agency && `ag. ${c.agency}`, [c.accountNumber, c.accountDigits].filter(Boolean).join("-")].filter(Boolean).join(" · ");
  return (
    <CascoDaTabela
      contagem={contarItens(contas.length, "conta", "contas")}
      fora={<ForaDaLista n={inativasDeFora} um="inativa oculta" varios="inativas ocultas" href={hrefDeTodos} />}
      acoes={
        <Button href={`/conciliacao?empresa=${companyId}`} variant="secondary" size="sm">
          Cadastrar e editar na Conciliação
        </Button>
      }
    >
      {contas.length === 0 ? (
        <EmptyState
          title="Nenhuma conta corrente"
          description="As contas correntes se cadastram na Conciliação bancária, ou chegam do Omie com o extrato."
          icon={<Landmark />}
        />
      ) : (
        <TabelaPadrao>
          <table className="w-full">
            <thead>
              <tr>
                <th className="px-3">Conta</th>
                <th className="px-3">Banco</th>
                <th className="px-3">Agência e número</th>
                <th className="px-3">Tipo</th>
                <th className="px-3">Situação</th>
              </tr>
            </thead>
            <tbody>
              {contas.map((c) => (
                <tr key={c.id} className="border-b border-border">
                  <td className="px-3 font-medium">
                    {c.nickname}
                    {c.omieAccountId && <SeloDoOmie />}
                  </td>
                  <td className="px-3 tabular-nums">{c.bankCode}</td>
                  <td className="px-3 tabular-nums">{numero(c) || "—"}</td>
                  <td className="px-3">{rotuloDoTipo(c.type)}</td>
                  <td className="px-3">
                    <Ativo ativo={c.active} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
    </CascoDaTabela>
  );
}

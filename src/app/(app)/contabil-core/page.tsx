import { redirect } from "next/navigation";
import { BookOpen, CreditCard, FileCheck, FileText, Inbox, LayoutDashboard, Receipt, Scale, SlidersHorizontal, Tags, TrendingUp, Users, Zap } from "lucide-react";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { PageContainer } from "@/components/shared/PageContainer";
import { LugarDaAcao } from "@/components/shared/AcaoNoAlto";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { formatCnpj } from "@/lib/format";
import { nomeExibicao } from "@/lib/companyName";
import { ehUuid, relatorioSchema } from "@/lib/contabil-core/entradas";
import { ABAS, mesAtual, ROTULO_DO_REGIME, type Aba } from "@/lib/contabil-core/tela";
import { empresasParaLigar, listarEmpresas, regimeDoCadastro } from "@/lib/contabil-core/servidor/cadastros";
import { LigarEmpresa } from "@/components/contabil-core/Formularios";
import { EscolhaAEmpresa, FiltroDaEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { CarteiraDoEscritorio } from "@/components/contabil-core/Painel";
import { carteiraDoEscritorio } from "@/lib/contabil-core/servidor/painel";
import {
  AbaComprovantes,
  AbaCartoes,
  AbaConciliacao,
  AbaConfiguracoes,
  AbaContrapartes,
  AbaExtrato,
  AbaImportacoes,
  AbaNeo,
  AbaNotas,
  AbaPainel,
  AbaRegistros,
  AbaRegras,
  AbaRelatorios,
  type ContextoDaAba,
} from "@/components/contabil-core/Abas";
import { lerFiltroDaTransacao } from "@/lib/contabil-core/filtroDaTransacao";

export const dynamic = "force-dynamic";

// Contábil Core (Fase 2, 09/11/2026): extratos, regras, NEO e arquivo do Domínio dentro do Connect.
// O módulo segue desligado até a virada do Bloco A (docs/CONTABIL-CORE.md); enquanto isso o time usa o
// Contábil Core, e esta tela serve para conferir o porte com dados de teste e com a carga ensaiada.

type Busca = {
  empresa?: string;
  aba?: string;
  mes?: string;
  agencia?: string;
  busca?: string;
  pagina?: string;
  status?: string;
  vista?: string;
  de?: string;
  ate?: string;
  dc?: string;
  vmin?: string;
  vmax?: string;
  por?: string;
};

// As vistas de dentro das abas: Conciliação (financeiro, fornecedores), NEO (classificadas, erros, desfeitas,
// conflitos) e Relatórios (balancete, livro-caixa).
const VISTAS = ["financeiro", "fornecedores", "sispag", "classificadas", "erros", "desfeitas", "conflitos", "balancete", "livro-caixa"];

const ROTULO_DA_ABA: Record<Aba, { rotulo: string; icone: React.ReactNode }> = {
  painel: { rotulo: "Painel", icone: <LayoutDashboard size={16} aria-hidden /> },
  importacoes: { rotulo: "Importações", icone: <Inbox size={16} aria-hidden /> },
  extrato: { rotulo: "Extrato", icone: <FileText size={16} aria-hidden /> },
  neo: { rotulo: "NEO", icone: <Zap size={16} aria-hidden /> },
  regras: { rotulo: "Regras", icone: <Tags size={16} aria-hidden /> },
  contrapartes: { rotulo: "Contrapartes", icone: <Users size={16} aria-hidden /> },
  registros: { rotulo: "Registros", icone: <BookOpen size={16} aria-hidden /> },
  notas: { rotulo: "Notas", icone: <Receipt size={16} aria-hidden /> },
  comprovantes: { rotulo: "Comprovantes", icone: <FileCheck size={16} aria-hidden /> },
  cartoes: { rotulo: "Cartões", icone: <CreditCard size={16} aria-hidden /> },
  conciliacao: { rotulo: "Conciliação", icone: <Scale size={16} aria-hidden /> },
  relatorios: { rotulo: "Relatórios", icone: <TrendingUp size={16} aria-hidden /> },
  configuracoes: { rotulo: "Configurações", icone: <SlidersHorizontal size={16} aria-hidden /> },
};

export default async function ContabilCorePage({ searchParams }: { searchParams: Promise<Busca> }) {
  const { ctx } = await abrirTelaDoModulo("contabil_core");
  const q = await searchParams;
  // O Razão de fornecedores (ConcilPro) era uma aba própria até 01/12/2026: o endereço antigo leva à vista dele na
  // Conciliação, com o resto do endereço (a empresa, o mês).
  if (q.aba === "concilpro") {
    const resto = Object.entries(q).filter((e): e is [string, string] => typeof e[1] === "string" && e[0] !== "aba" && e[0] !== "vista");
    redirect(`/contabil-core?${new URLSearchParams([...resto, ["aba", "conciliacao"], ["vista", "fornecedores"]])}`);
  }
  const [podeAgir, podeGerir, podeExportar, empresas] = await Promise.all([
    podeNoModulo(ctx, "contabil_core", "agir"),
    podeNoModulo(ctx, "contabil_core", "gerir"),
    podeNoModulo(ctx, "contabil_core", "exportar"),
    listarEmpresas(ctx.tenantId),
  ]);
  const paraLigar = podeGerir ? await empresasParaLigar(ctx.tenantId) : [];
  const ligar = podeGerir && paraLigar.length > 0 && (
    <LigarEmpresa
      empresas={paraLigar.map((e) => ({ value: e.id, label: nomeExibicao(e), descricao: formatCnpj(e.cnpj), regime: regimeDoCadastro(e.taxRegimeKind) }))}
    />
  );

  const aviso = (
    // Só a situação de agora; o "por partes" e os formatos do extrato estão no
    // artigo de ajuda (17/11/2026, melhoria-707). O "só OFX" já não valia: o
    // envio lê PDF e planilha também.
    <Aviso tom="info" className="mb-4">
      Até a virada, continue usando o Contábil Core para o trabalho do dia.
    </Aviso>
  );

  if (empresas.length === 0) {
    return (
      <PageContainer>
        <PageHeader title="Contábil Core" action={ligar || undefined} />
        {aviso}
        <Card>
          <EmptyState
            icon={<BookOpen size={28} aria-hidden />}
            title="Nenhuma empresa no Contábil Core"
            description="As empresas chegam com a carga dos dados no dia da virada."
          />
        </Card>
      </PageContainer>
    );
  }

  const aba: Aba = (ABAS as readonly string[]).includes(q.aba ?? "") ? (q.aba as Aba) : "painel";
  const mes = q.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(q.mes) ? q.mes : null;

  // A empresa vem da faixa "Trabalhando em" (01/12/2026), como no SPED do Contábil e no SPED Fiscal: a tela
  // não tem seletor próprio, e as abas de empresas da faixa trocam a empresa sem sair da aba aberta. A faixa
  // fala em empresas do cadastro (Company); a do Contábil Core é a ligada a ela (`core_empresas`). O
  // `?empresa=` dos links internos é o id da empresa do Contábil Core: vira a do cadastro antes da escolha,
  // para que o link de outra empresa (a carteira do Painel) mostre o aviso com "Trabalhar em …".
  const doCadastro = empresas.map((e) => ({ id: e.company.id, nome: nomeExibicao(e.company), core: e }));
  const pedidaNoCore = ehUuid(q.empresa) ? empresas.find((e) => e.id === q.empresa!.toLowerCase()) : undefined;
  const pedida = pedidaNoCore ? pedidaNoCore.company.id : q.empresa;
  const { escolha, empresa: escolhida, foco } = await escolherEmpresaDaTela<(typeof doCadastro)[number]>(ctx, pedida, doCadastro, { comFoco: true });
  const empresa = escolhida?.core ?? null;

  if (!empresa) {
    // Sem empresa (ou com a faixa numa empresa que ainda não está no Contábil Core): o vazio do Connect, e a
    // carteira do escritório embaixo, para saber em qual trabalhar.
    const competencia = mes ?? mesAtual();
    const carteira = await carteiraDoEscritorio(ctx.tenantId, competencia);
    const foraDoCore = escolha.tipo === "escolher" && escolha.motivo === "foco-fora-da-tela";
    const doFoco = foraDoCore && foco ? paraLigar.filter((e) => foco.grupo.includes(e.id)) : [];
    return (
      <PageContainer>
        <PageHeader title="Contábil Core" action={ligar || undefined} />
        {aviso}
        <FiltroDaEmpresa foco={foco} />
        {foraDoCore ? (
          <EmptyState
            icon={<BookOpen size={28} aria-hidden />}
            title="Esta empresa não está no Contábil Core"
            description={
              doFoco.length
                ? "A empresa em que você está trabalhando ainda não foi posta no Contábil Core. Ponha agora, ou troque de empresa na faixa acima."
                : "A empresa em que você está trabalhando (nem a matriz e as filiais dela) não está no Contábil Core. Troque de empresa na faixa acima."
            }
            action={
              doFoco.length ? (
                <LigarEmpresa
                  empresas={doFoco.map((e) => ({ value: e.id, label: nomeExibicao(e), descricao: formatCnpj(e.cnpj), regime: regimeDoCadastro(e.taxRegimeKind) }))}
                />
              ) : undefined
            }
          />
        ) : (
          <EscolhaAEmpresa escolha={escolha} porQue="O Contábil Core mostra uma empresa por vez." />
        )}
        <section className="mt-8">
          <h2 className="mb-3 text-section font-semibold">Carteira do escritório</h2>
          <CarteiraDoEscritorio mes={competencia} itens={carteira.itens} atual="" />
        </section>
      </PageContainer>
    );
  }

  const recorte = lerFiltroDaTransacao(q);
  const c: ContextoDaAba = {
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    empresaId: empresa.id,
    podeAgir,
    podeGerir,
    podeExportar,
    mes,
    agenciaId: ehUuid(q.agencia) ? q.agencia.toLowerCase() : null,
    busca: q.busca?.trim().slice(0, 100) || null,
    pagina: Math.max(1, Number.parseInt(q.pagina ?? "1", 10) || 1),
    status: q.status ?? null,
    mesAtual: mesAtual(),
    vista: VISTAS.includes(q.vista ?? "") ? q.vista! : null,
    // O período dos relatórios (Fase D2): cada ponta vale só se for uma data válida.
    de: relatorioSchema.safeParse({ de: q.de }).data?.de ?? null,
    ate: relatorioSchema.safeParse({ ate: q.ate }).data?.ate ?? null,
    // D/C, período e faixa de valor do Extrato e do NEO (01/12/2026).
    recorte: recorte.filtro,
    recorteErro: recorte.erro,
    porPagina: Number.parseInt(q.por ?? "", 10) || null,
  };


  return (
    <EmpresaDaTela empresa={{ nome: nomeExibicao(empresa.company), cnpj: empresa.cnpj }}>
    <PageContainer>
      <PageHeader
        title="Contábil Core"
        subtitle={`${nomeExibicao(empresa.company)} · ${formatCnpj(empresa.cnpj)} · ${ROTULO_DO_REGIME[empresa.regimeTributario] ?? empresa.regimeTributario}`}
        // A ação da aba (17/12/2026, MEL-1416): em Regras e em Contrapartes, o "Nova" de cada uma.
        action={
          <div className="flex flex-wrap items-center gap-2">
            {ligar}
            <LugarDaAcao />
          </div>
        }
      />
      {aviso}
      <FiltroDaEmpresa foco={foco} />
      <AbasDeLink
        aria-label="Áreas do Contábil Core"
        ativa={aba}
        abas={ABAS.map((a) => ({ chave: a, rotulo: ROTULO_DA_ABA[a].rotulo, icone: ROTULO_DA_ABA[a].icone, href: `/contabil-core?empresa=${empresa.id}&aba=${a}` }))}
      />
      {aba === "painel" && <AbaPainel c={c} />}
      {aba === "importacoes" && <AbaImportacoes c={c} />}
      {aba === "extrato" && <AbaExtrato c={c} />}
      {aba === "neo" && <AbaNeo c={c} />}
      {aba === "regras" && <AbaRegras c={c} />}
      {aba === "contrapartes" && <AbaContrapartes c={c} />}
      {aba === "registros" && <AbaRegistros c={c} />}
      {aba === "notas" && <AbaNotas c={c} />}
      {aba === "comprovantes" && <AbaComprovantes c={c} />}
      {aba === "cartoes" && <AbaCartoes c={c} />}
      {aba === "conciliacao" && <AbaConciliacao c={c} />}
      {aba === "relatorios" && <AbaRelatorios c={c} />}
      {aba === "configuracoes" && <AbaConfiguracoes c={c} />}
    </PageContainer>
    </EmpresaDaTela>
  );
}

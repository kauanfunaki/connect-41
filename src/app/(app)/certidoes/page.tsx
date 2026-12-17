import { notFound } from "next/navigation";
import { AlertTriangle, Building2, CalendarClock, CheckCircle2, FileQuestion, FileText, Receipt } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { PageContainer } from "@/components/shared/PageContainer";
import { Pagination } from "@/components/shared/Pagination";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { ListaDasCertidoes } from "@/components/societario/ListaDasCertidoes";
import { getAuthContext } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { acessoAsCertidoes } from "@/lib/certidoes/acesso";
import { conexaoDaInfoSimples } from "@/lib/certidoes/servidor";
import { listaDasCertidoes } from "@/lib/certidoes/lista";
import { DIAS_PARA_VENCER, lerRecorte, RECORTES, ROTULO_DO_RECORTE, type Recorte } from "@/lib/certidoes/lista-regras";
import { FRANQUIA_EM_CENTAVOS, ROTULO_DA_CERTIDAO } from "@/lib/certidoes/regras";
import { hojeIso } from "@/lib/datas/calendario";
import { moeda } from "@/lib/financeiro/formato";
import { formatarNumero, formatInstantDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

/** O ícone de cada aba (a aba sempre tem o seu, 29/10/2026). */
const ICONE_DO_RECORTE: Record<Recorte, React.ReactNode> = {
  todas: <Building2 size={14} aria-hidden />,
  positivas: <AlertTriangle size={14} aria-hidden />,
  faltando: <FileQuestion size={14} aria-hidden />,
  vencendo: <CalendarClock size={14} aria-hidden />,
};

/** A dica de cada aba: o que entra nela. */
const DICA_DO_RECORTE: Record<Recorte, string> = {
  todas: "Todas as empresas ativas com CNPJ",
  positivas: "Empresas com certidão positiva que ninguém do setor marcou como vista",
  faltando: "Empresas com alguma certidão ainda não consultada ou que não saiu",
  vencendo: `Empresas com certidão vencida ou que vence nos próximos ${DIAS_PARA_VENCER} dias`,
};

/**
 * As certidões da carteira (Certidões pelo Connect, 28/10/2026), na opção A
 * escolhida pelo Kauan em 05/11/2026: busca por nome ou CNPJ, os recortes com
 * contagem, uma linha por empresa com as certidões em selos e um só
 * "Emitir ▾", e o painel ao lado com cada certidão. A página lê só as
 * empresas dela (50) por inteiro; a busca e os recortes andam no servidor
 * (`listaDasCertidoes`).
 *
 * Os recortes viraram abas com a contagem, logo abaixo do título (06/12/2026,
 * D8 da varredura de design, MEL-1083): eram pílulas ao lado da busca, que se
 * liam como mais um filtro. A aba segue no endereço (`?recorte=`).
 */
export default async function CertidoesPage({ searchParams }: { searchParams: Promise<{ recorte?: string; pagina?: string; busca?: string }> }) {
  const ctx = await getAuthContext();
  const acesso = await acessoAsCertidoes(ctx);
  if (!acesso) notFound();

  const { recorte: recorteDaUrl, pagina: paginaDaUrl, busca: buscaDaUrl } = await searchParams;
  const recorte = lerRecorte(recorteDaUrl);
  const busca = (buscaDaUrl ?? "").slice(0, 100).trim();
  const pedida = Math.max(1, Math.min(1000, Number.parseInt(paginaDaUrl ?? "1", 10) || 1));
  const agora = new Date();
  const [lista, conexao] = await Promise.all([
    listaDasCertidoes(acesso.tenantId, await scopedCompanyWhere(ctx), { busca, recorte, pagina: pedida, agora }),
    conexaoDaInfoSimples(acesso.tenantId),
  ]);
  const { totais } = lista;
  const recusados = lista.servicosRecusados;
  const ultimaRecusa = recusados.reduce<Date | null>((maior, r) => (!maior || r.em > maior ? r.em : maior), null);

  const href = (p: { recorte?: Recorte; pagina?: number }) => {
    const q = new URLSearchParams();
    if (busca) q.set("busca", busca);
    const r = p.recorte ?? recorte;
    if (r !== "todas") q.set("recorte", r);
    if (p.pagina && p.pagina > 1) q.set("pagina", String(p.pagina));
    const t = q.toString();
    return t ? `/certidoes?${t}` : "/certidoes";
  };

  return (
    <PageContainer>
      <PageHeader title="Certidões" />

      <AbasDeLink
        aria-label="Certidões por recorte"
        ativa={recorte}
        abas={RECORTES.map((r) => ({
          chave: r,
          rotulo: ROTULO_DO_RECORTE[r],
          href: href({ recorte: r }),
          icone: ICONE_DO_RECORTE[r],
          contagem: lista.contagens[r],
          dica: DICA_DO_RECORTE[r],
        }))}
      />

      {!conexao.pronta && <Aviso tom="atencao" className="mb-4">{conexao.motivo} Sem ela, a rotina não roda e não dá para emitir pela tela.</Aviso>}
      {/* Token recusado para um serviço (10/11/2026): em novembro a InfoSimples
          parou de aceitar o token nas federais, e ninguém viu — só o gasto subia. */}
      {conexao.pronta && ultimaRecusa && (
        <Aviso tom="atencao" className="mb-4">
          A InfoSimples recusou o token para {new Intl.ListFormat("pt-BR", { type: "conjunction" }).format(recusados.map((r) => ROTULO_DA_CERTIDAO[r.tipo]))} na última
          consulta ({formatInstantDateTime(ultimaRecusa)}). O token não tem acesso {recusados.length === 1 ? "a esse serviço" : "a esses serviços"} ou chegou ao limite de
          uso posto nele: confira no painel da InfoSimples. A rotina segue com as outras certidões e tenta de novo a cada 6 horas.
        </Aviso>
      )}

      <FaixaDeTotais
        className="mb-6"
        itens={[
          {
            rotulo: "Regulares",
            valor: formatarNumero(totais.regulares, 0),
            detalhe: `de ${formatarNumero(totais.certidoes, 0)} certidões de ${formatarNumero(totais.empresas, 0)} empresas`,
            // Regular é situação boa: verde, ou neutro no zero (06/12/2026). Sem
            // tom, era o número principal da faixa (o cartão cheio), que na cor
            // da área das Certidões saía vermelho — "Regulares 0" gritava mais
            // que as positivas.
            tom: totais.regulares > 0 ? "text-success-fg" : "text-fg-muted",
            icone: <CheckCircle2 />,
          },
          {
            rotulo: "Positivas a ver",
            valor: formatarNumero(totais.positivasAVer, 0),
            detalhe: totais.empresasComPositiva > 0 ? `em ${formatarNumero(totais.empresasComPositiva, 0)} ${totais.empresasComPositiva === 1 ? "empresa" : "empresas"}` : "nenhuma esperando o setor",
            tom: totais.positivasAVer > 0 ? "text-danger" : undefined,
            icone: <AlertTriangle />,
          },
          { rotulo: "Sem certidão", valor: formatarNumero(totais.semCertidao, 0), detalhe: "ainda não consultadas ou não saíram", icone: <FileText /> },
          // O gasto do mês contra o teto (04/11/2026): o preço real de cada certidão,
          // só as consultas que a InfoSimples cobra (10/11/2026: sem token recusado,
          // tempo esgotado e órgão fora do ar), como no extrato dela.
          {
            rotulo: "Gasto no mês",
            valor: moeda(lista.gastoNoMesCentavos),
            detalhe: [
              `${formatarNumero(lista.consultasNoMes, 0)} ${lista.consultasNoMes === 1 ? "consulta cobrada" : "consultas cobradas"}`,
              conexao.pronta ? `teto de ${moeda(conexao.tetoCentavos)}` : null,
              `mínimo de ${moeda(FRANQUIA_EM_CENTAVOS)} no mês`,
            ]
              .filter(Boolean)
              .join(" · "),
            tom: conexao.pronta && lista.gastoNoMesCentavos >= conexao.tetoCentavos ? "text-warning-fg" : undefined,
            icone: <Receipt />,
          },
        ]}
      />

      <CascoDaTabela
        contagem={contarItens(lista.total, "empresa", "empresas")}
        busca={<DebouncedSearchInput paramName="busca" placeholder="Buscar empresa por nome ou CNPJ" aria-label="Buscar empresa por nome ou CNPJ" className="w-96 max-w-full" />}
      >
      {lista.total === 0 ? (
        <EmptyState
          title={totais.empresas === 0 ? "Nenhuma empresa ativa com CNPJ" : busca ? `Nenhuma empresa com “${busca}”` : "Nenhuma empresa nesta aba"}
          description={
            totais.empresas === 0
              ? "As certidões são da carteira ativa com CNPJ válido no cadastro."
              : busca
                ? lista.contagens.todas > 0
                  ? `A busca acha ${formatarNumero(lista.contagens.todas, 0)} em Todas, mas nenhuma em ${ROTULO_DO_RECORTE[recorte]}.`
                  : "Confira o nome ou o CNPJ, ou limpe a busca."
                : "Escolha outra aba acima."
          }
          icon={<FileText />}
        />
      ) : (
        <ListaDasCertidoes
          linhas={lista.linhas}
          podeEmitir={acesso.podeEditar && conexao.pronta}
          podeEditar={acesso.podeEditar}
          hoje={hojeIso(agora)}
        />
      )}
      </CascoDaTabela>
      <Pagination page={lista.pagina} totalPages={lista.totalDePaginas} buildHref={(p) => href({ pagina: p })} total={lista.total} rotulo="empresas" />
      {/* A nota de como a rotina consulta e onde guarda cada certidão foi para o
          artigo de ajuda (17/11/2026, melhoria-707). */}
    </PageContainer>
  );
}

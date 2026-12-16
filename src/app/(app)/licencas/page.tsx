import { AlertTriangle, Bot, CalendarClock, Landmark, ShieldCheck, ListChecks } from "lucide-react";
import { ImportarLicencas } from "@/components/societario/ImportarLicencas";
import { AvisoPorEmail } from "@/components/societario/AvisoPorEmail";
import { lerConfiguracaoDoAviso, MODULO_DAS_CERTIDOES } from "@/lib/societario/avisoDeVencimentoServidor";
import { temSmtpConfigurado } from "@/lib/email/sendMail";
import { Button } from "@/components/ui/Button";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { notFound } from "next/navigation";
import { getAuthContext, canActOnSector, canViewSector } from "@/lib/auth/context";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { getPrisma } from "@/lib/prisma";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { LicencasFila } from "@/components/societario/LicencasFila";
import { NovaLicenca } from "@/components/societario/LicencaForm";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { paginaDeLicencas } from "@/lib/societario/licencas-data";
import type { SituacaoDaLicenca } from "@/lib/societario/licencas";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { Pagination } from "@/components/shared/Pagination";

/** Licenças por página (lote B de 03/11/2026: a tela inteira pesava ao abrir). */
const POR_PAGINA = 50;
import { formatarNumero } from "@/lib/format";

const RECORTES: { chave: string; rotulo: string; situacao: SituacaoDaLicenca | null }[] = [
  { chave: "atencao", rotulo: "Precisa de ação", situacao: null },
  { chave: "vencida", rotulo: "Vencidas", situacao: "vencida" },
  { chave: "renovar", rotulo: "A renovar", situacao: "a_renovar" },
  { chave: "vigente", rotulo: "Vigentes", situacao: "vigente" },
  { chave: "todas", rotulo: "Todas", situacao: null },
];

export default async function LicencasPage({
  searchParams,
}: {
  searchParams: Promise<{ recorte?: string; busca?: string; pagina?: string }>;
}) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) notFound();
  // Setor que opera o módulo neste tenant, não o de origem — ver `setorDoModulo`.
  // As duas conferências saem juntas (05/11/2026); antes iam uma depois da outra.
  const [setoresDaTela, ligado] = await Promise.all([
    setoresDoModulo(ctx.tenantId, "societario_licencas"),
    isModuleEnabled(ctx.tenantId, "societario_licencas"),
  ]);
  // Abre para quem vê: a Diretoria lê (02/12/2026, FUN-962); cadastrar, importar,
  // editar e o aviso por e-mail pedem "agir", como as actions.
  if (!canViewSector(ctx, setoresDaTela ?? "societario") || !ligado) notFound();
  const podeAgir = canActOnSector(ctx, setoresDaTela ?? "societario");

  const { recorte, busca, pagina: paginaDaUrl } = await searchParams;
  const pagina = Math.max(1, Math.min(1000, Number.parseInt(paginaDaUrl ?? "1", 10) || 1));
  // Quem busca uma empresa quer achar a licença dela, vença ou não: sem recorte
  // escolhido, a busca olha todas (03/11/2026). O padrão "Precisa de ação"
  // escondia o alvará sem validade, que é o que o robô imprime.
  const padrao = busca?.trim() ? "todas" : "atencao";
  const chave = RECORTES.some((r) => r.chave === recorte) ? recorte! : padrao;

  const hoje = new Date();
  const situacaoDoRecorte = RECORTES.find((r) => r.chave === chave)!.situacao;
  // O recorte padrão é o que pede ação — é para isso que a tela existe, e
  // abrir em "todas" faria a renovação atrasada se perder no meio das
  // vigentes.
  const noRecorte =
    chave === "todas"
      ? undefined
      : chave === "atencao"
        ? (s: SituacaoDaLicenca) => s === "vencida" || s === "a_renovar"
        : (s: SituacaoDaLicenca) => s === situacaoDoRecorte;

  // As empresas do "Nova licença" não vêm mais aqui: a janela as pede ao abrir
  // (12/11/2026, bug-645). Iam inteiras em toda página e em toda troca de página.
  const [daTela, orgaos, roboLigado, avisoPorEmail, smtp, comCertidoes] = await Promise.all([
    paginaDeLicencas(ctx.tenantId, hoje, { busca, noRecorte, pagina, porPagina: POR_PAGINA }),
    getPrisma().processOrgan.findMany({
      where: { tenantId: ctx.tenantId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    isModuleEnabled(ctx.tenantId, "societario_robo"),
    lerConfiguracaoDoAviso(ctx.tenantId),
    temSmtpConfigurado(ctx.tenantId),
    isModuleEnabled(ctx.tenantId, MODULO_DAS_CERTIDOES),
  ]);
  const { vencidas, aRenovar, vigentes } = daTela;
  const orgaosDoForm = orgaos.map((o) => ({ id: o.id, nome: o.name }));

  const hrefDaPagina = (p: number) => {
    const q = new URLSearchParams();
    if (recorte) q.set("recorte", recorte);
    if (busca?.trim()) q.set("busca", busca.trim());
    if (p > 1) q.set("pagina", String(p));
    const t = q.toString();
    return t ? `/licencas?${t}` : "/licencas";
  };

  return (
    <PageContainer>
      {/* O botão vai no `action` do cabeçalho, como nas outras telas: numa div
          ao lado, ele ficava alinhado ao traço do setor, acima do título. */}
      <PageHeader
        title="Licenças"
        action={
          <div className="flex flex-wrap items-center gap-2">
            {/* A fila do robô (30/10/2026): o alvará pedido no ⋯ da licença.
                Botão, e não link de texto, desde 03/11/2026 — e também no menu. */}
            {roboLigado && (
              <Button href="/robo" variant="secondary" size="sm">
                <Bot size={14} /> Tarefas automáticas
              </Button>
            )}
            {/* A situação da inscrição estadual pelo arquivo da Receita do PR (16/12/2026, MEL-1371). */}
            <Button href="/licencas/inscricao-estadual" variant="secondary" size="sm">
              <Landmark size={14} /> Inscrição estadual
            </Button>
            {/* Importar de planilha (lote B de 03/11/2026), com o modelo do Connect. */}
            {/* O e-mail diário de vencimentos (12/11/2026), o que o Radar Societário mandava. */}
            {podeAgir && (
              <>
                <AvisoPorEmail
                  ligado={avisoPorEmail?.ligado ?? false}
                  emails={avisoPorEmail?.emails ?? []}
                  smtp={smtp}
                  comCertidoes={comCertidoes}
                />
                <ImportarLicencas />
                <NovaLicenca orgaos={orgaosDoForm} />
              </>
            )}
          </div>
        }
      />

      {/* Quatro números em cartão, cada um abrindo o seu recorte — eram uma
          frase-resumo e cinco pílulas (conferência de 30/09). */}
      <FaixaDeTotais
        itens={[
          {
            rotulo: "Precisa de ação",
            valor: formatarNumero(vencidas + aRenovar, 0),
            icone: <ListChecks />,
            tom: vencidas + aRenovar > 0 ? "text-warning-fg" : undefined,
            detalhe: chave === "atencao" ? "mostrando agora" : undefined,
            ativo: chave === "atencao",
            href: "/licencas",
          },
          {
            rotulo: "Vencidas",
            valor: formatarNumero(vencidas, 0),
            icone: <AlertTriangle />,
            tom: vencidas > 0 ? "text-danger" : undefined,
            detalhe: chave === "vencida" ? "mostrando agora" : undefined,
            ativo: chave === "vencida",
            href: "/licencas?recorte=vencida",
          },
          {
            rotulo: "A renovar",
            valor: formatarNumero(aRenovar, 0),
            icone: <CalendarClock />,
            tom: aRenovar > 0 ? "text-warning-fg" : undefined,
            detalhe: chave === "renovar" ? "mostrando agora" : undefined,
            ativo: chave === "renovar",
            href: "/licencas?recorte=renovar",
          },
          {
            rotulo: "Vigentes",
            valor: formatarNumero(vigentes, 0),
            icone: <ShieldCheck />,
            tom: "text-success-fg",
            detalhe: chave === "vigente" ? "mostrando agora" : undefined,
            ativo: chave === "vigente",
            href: "/licencas?recorte=vigente",
          },
        ]}
      />
      <CascoDaTabela
        contagem={contarItens(daTela.total, "licença", "licenças")}
        busca={<DebouncedSearchInput paramName="busca" placeholder="Buscar empresa, cidade ou CNPJ" className="w-80 max-w-full" />}
        filtros={
          <FiltrosDaTela
            naBarra
            campos={[
              {
                chave: "recorte",
                rotulo: "Situação",
                vazioLabel: padrao === "todas" ? "Todas" : "Precisa de ação",
                opcoes: RECORTES.filter((r) => r.chave !== "atencao").map((r) => ({ value: r.chave, label: r.rotulo })),
              },
            ]}
          />
        }
      >
        <LicencasFila
          linhas={daTela.linhas}
          hoje={hoje}
          filtrado={daTela.temAlguma && daTela.total === 0}
          orgaos={orgaosDoForm}
          roboLigado={roboLigado}
          podeAgir={podeAgir}
        />
      </CascoDaTabela>
      <Pagination page={daTela.pagina} totalPages={daTela.totalDePaginas} buildHref={hrefDaPagina} total={daTela.total} rotulo="licenças" />
    </PageContainer>
  );
}

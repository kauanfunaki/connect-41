import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { PageContainer } from "@/components/shared/PageContainer";
import { getAuthContext, canManageSector, canActOnSector, podeExcluir } from "@/lib/auth/context";
import { ManualWorkspace } from "@/components/bpoManual/ManualWorkspace";
import { NovoDocumento } from "@/components/bpoManual/NovoDocumento";
import {
  criarDocumentoManual,
  renomearDocumentoManual,
  excluirDocumentoManual,
  atualizarIconeDocumento,
  atualizarIconePagina,
  criarPaginaManual,
  atualizarPaginaManual,
  excluirPaginaManual,
} from "./actions";
import { isModuleEnabled } from "@/lib/modules";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { ondeNoSetor, podeCompartilharDoSetor, setoresDasLinhas } from "@/lib/apoio/compartilhamento";
import { abasDoApoioDaPessoa, setorDaTelaDoApoio } from "@/lib/apoio/servidor";
import { FileiraDoApoio, temSeletorDeSetor } from "@/components/apoio/CabecalhoDoApoio";

const MODULE = "bpo_manual";

// Manual/Instruções internas do setor — biblioteca em dois níveis (Documento >
// Página) escrita pelos próprios colaboradores (não upload de arquivo) pra
// alinhamento em caso de ausência/férias de alguém. No Apoio, ao lado dos
// Quadros e de /senhas (Repositório de senhas).
//
// Apoio de todo setor desde 05/11/2026: cada setor tem os seus manuais
// (`ManualDocument.sectorCode`); o setor é o da pessoa — ver `setorDaTelaDoApoio`.
export default async function ManuaisPage({ searchParams }: { searchParams: Promise<{ setor?: string; pagina?: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) notFound();
  const [{ setor: pedido, pagina }, ligado] = await Promise.all([searchParams, isModuleEnabled(ctx.tenantId, MODULE)]);
  if (!ligado) notFound();
  const [apoio, abas] = await Promise.all([setorDaTelaDoApoio(ctx, pedido, "ver"), abasDoApoioDaPessoa(ctx, "manuais")]);
  if (!apoio) notFound();
  const canAct = canActOnSector(ctx, apoio.setor);
  // Excluir documento, página e capa do manual: só o administrador (13/10/2026).
  const canDelete = canManageSector(ctx, apoio.setor) && podeExcluir(ctx);
  // O vazio cita quem coordena o setor da tela (05/10/2026).
  const setorRotulo = apoio.rotulo;

  const prisma = getPrisma();
  const { labels, options } = await getSectorMaps(ctx.tenantId);
  const lidos = await prisma.manualDocument.findMany({
    // Os do setor e os de outros compartilhados com ele (16/12/2026, FUN-1369).
    where: { tenantId: ctx.tenantId, ...ondeNoSetor(apoio.setor) },
    orderBy: { createdAt: "asc" },
    include: { compartilhamentos: { select: { sectorCode: true } }, pages: { orderBy: { order: "asc" }, include: { createdBy: { select: { name: true } } } } },
  });

  const doSetor = (d: (typeof lidos)[number]) => d.sectorCode === apoio.setor;
  const documents = [...lidos.filter(doSetor), ...lidos.filter((d) => !doSetor(d))];

  // Altura fechada, sem rolagem de página: o cabeçalho fica fixo e o workspace
  // ocupa exatamente o que sobra. Antes o card tinha altura própria (78vh) que,
  // somada ao cabeçalho e ao padding, estourava a viewport e criava uma segunda
  // barra de rolagem — a da página inteira — por cima das rolagens internas da
  // árvore de documentos e do canvas. Mesmo padrão do quadro de Kanban.
  return (
    <PageContainer className="h-full flex flex-col">
      {/* Sem "Voltar" (08/10/2026): é página principal, aberta pelo menu. O
          cabeçalho ("Apoio", as abas e o "Nova página") mora no ManualWorkspace
          desde 02/12/2026 (melhoria-949): o botão abre o campo na árvore. */}
      <div className="flex-1 min-h-0">
        <ManualWorkspace
          fileira={<FileiraDoApoio abas={abas} ativa="manuais" apoio={apoio} />}
          comSeletor={temSeletorDeSetor(apoio)}
          // O link de uma página abre direto nela (03/12/2026, funcionalidade-1016).
          paginaInicial={pagina ?? null}
          setorNoEndereco={!apoio.noSetor && apoio.setores.length > 1 ? apoio.setor : null}
          rodapeDaArvore={canAct ? <NovoDocumento action={criarDocumentoManual.bind(null, apoio.setor)} /> : undefined}
          canAct={canAct}
          canDelete={canDelete}
          podeCompartilhar={podeCompartilharDoSetor(ctx, apoio.setor)}
          outrosSetores={options.filter((o) => o.value !== apoio.setor).map((o) => ({ value: o.value, label: o.label, cor: o.color }))}
          rotulosDosSetores={labels}
          setorRotulo={setorRotulo}
          documents={documents.map((d) => ({
            id: d.id,
            title: d.title,
            icon: d.icon,
            deSetor: doSetor(d) ? null : sectorLabel(labels, d.sectorCode),
            compartilhadoCom: doSetor(d) ? setoresDasLinhas(d.compartilhamentos) : [],
            pages: d.pages.map((p) => ({
              id: p.id,
              title: p.title,
              content: p.content,
              coverImageUrl: p.coverImageUrl,
              icon: p.icon,
              createdByName: p.createdBy.name,
              updatedAt: p.updatedAt.toISOString(),
            })),
          }))}
          renameDocumentAction={renomearDocumentoManual}
          deleteDocumentAction={excluirDocumentoManual}
          updateDocumentIconAction={atualizarIconeDocumento}
          createPageAction={criarPaginaManual}
          updatePageAction={atualizarPaginaManual}
          deletePageAction={excluirPaginaManual}
          updatePageIconAction={atualizarIconePagina}
        />
      </div>
    </PageContainer>
  );
}

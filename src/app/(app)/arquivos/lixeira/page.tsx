import { Trash2 } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { lixeiraDaEquipe } from "@/lib/drive/servidor";
import { ListaDaLixeira } from "@/components/arquivos/ListaDaLixeira";
import { NOME_DOS_ARQUIVOS } from "@/lib/drive/nome";
import { abrirArquivos } from "../acesso";

/** A lixeira dos Arquivos (09/10/2026): o que foi excluído nos últimos 30 dias, de todas as empresas e das internas. */
export default async function LixeiraDosArquivosPage() {
  const ctx = await abrirArquivos();
  const itens = await lixeiraDaEquipe(ctx);

  return (
    <PageContainer>
      <Breadcrumb items={[{ label: NOME_DOS_ARQUIVOS, href: "/arquivos" }, { label: "Lixeira" }]} />
      <PageHeader title="Lixeira" />
      {itens.length === 0 ? (
        <EmptyState icon={<Trash2 />} title="Lixeira vazia" description="Nada foi excluído nos últimos 30 dias." />
      ) : (
        <ListaDaLixeira itens={itens} />
      )}
    </PageContainer>
  );
}

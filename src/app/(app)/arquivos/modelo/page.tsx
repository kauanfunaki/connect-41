import { notFound } from "next/navigation";
import { isFullWrite } from "@/lib/auth/context";
import { getActiveSectors, getAllSectors } from "@/lib/sectors";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { ModeloDePastas, NovaPastaNoModelo } from "@/components/arquivos/ModeloDePastas";
import { NOME_DOS_ARQUIVOS } from "@/lib/drive/nome";
import { setoresNaTela } from "@/lib/drive/tela";
import { modeloDoEscritorio } from "@/lib/drive/servidor";
import { abrirArquivos } from "../acesso";

/**
 * O modelo de pastas dos Arquivos (09/10/2026): o que toda empresa ganha ao abrir os Arquivos dela.
 *
 * 02/12/2026 (MEL-945): saiu de /admin/arquivos para dentro dos Arquivos — é
 * configuração de uma tela só, e quem mexe nela já está nos Arquivos. A regra
 * de quem abre é a de antes (Administrador e Super Admin); o endereço antigo
 * redireciona para cá (next.config.ts).
 *
 * A pasta de rede tem tela própria desde 17/12/2026 (BUG-1419): contar o que
 * veio de cada empresa segurava o modelo, que é uma lista curta.
 */
export default async function ModeloDePastasPage() {
  const ctx = await abrirArquivos();
  if (!isFullWrite(ctx.role)) notFound();

  const [modelo, ativos, todos] = await Promise.all([
    modeloDoEscritorio(ctx.tenantId),
    getActiveSectors(ctx.tenantId),
    getAllSectors(ctx.tenantId),
  ]);
  const rotulo = new Map(todos.map((s) => [s.code, s.label]));
  const setores = ativos.map((s) => ({ code: s.code, label: s.label }));

  return (
    <PageContainer>
      <Breadcrumb items={[{ label: NOME_DOS_ARQUIVOS, href: "/arquivos" }, { label: "Modelo de pastas" }]} />
      <PageHeader
        title="Modelo de pastas"
        action={<NovaPastaNoModelo setores={setores} />}
      />
      <ModeloDePastas
        pastas={modelo.map((m) => ({
          id: m.id,
          nome: m.name,
          setores: setoresNaTela(m.setores, rotulo),
          compartilhada: m.sharedWithPortal,
          ativa: m.active,
        }))}
        setores={setores}
      />
    </PageContainer>
  );
}

import { notFound } from "next/navigation";
import { isFullWrite } from "@/lib/auth/context";
import { getActiveSectors, getAllSectors } from "@/lib/sectors";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { ModeloDePastas, NovaPastaNoModelo } from "@/components/arquivos/ModeloDePastas";
import { PastaDeRedeAdmin } from "@/components/arquivos/PastaDeRedeAdmin";
import { Aviso } from "@/components/ui/Aviso";
import { setoresNaTela } from "@/lib/drive/tela";
import { modeloDoEscritorio } from "@/lib/drive/servidor";
import { empresasDaPastaDeRede } from "@/lib/drive/pastaDeRedeServidor";
import { FALTA_ATUALIZAR_O_BANCO_DA_REDE } from "@/lib/drive/pastaDeRede";
import { abrirArquivos } from "../acesso";
import { definirPastaDeRedeDaEmpresa, ligarPastaDeRedeEmLote } from "./actions";

/**
 * O modelo de pastas dos Arquivos (09/10/2026): o que toda empresa ganha ao abrir os Arquivos dela.
 *
 * 02/12/2026 (MEL-945): saiu de /admin/arquivos para dentro dos Arquivos — é
 * configuração de uma tela só, e quem mexe nela já está nos Arquivos. A regra
 * de quem abre é a de antes (Administrador e Super Admin); o endereço antigo
 * redireciona para cá (next.config.ts).
 */
export default async function ModeloDePastasPage() {
  const ctx = await abrirArquivos();
  if (!isFullWrite(ctx.role)) notFound();

  const [modelo, ativos, todos, daRede] = await Promise.all([
    modeloDoEscritorio(ctx.tenantId),
    getActiveSectors(ctx.tenantId),
    getAllSectors(ctx.tenantId),
    empresasDaPastaDeRede(ctx.tenantId),
  ]);
  const rotulo = new Map(todos.map((s) => [s.code, s.label]));
  const setores = ativos.map((s) => ({ code: s.code, label: s.label }));

  return (
    <PageContainer>
      <Breadcrumb items={[{ label: "Arquivos", href: "/arquivos" }, { label: "Modelo de pastas" }]} />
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

      {/* A pasta de rede (21/10/2026): o mesmo modelo, agora também na rede.
          Roteiro em docs/PASTA-DE-REDE.md. */}
      <section className="mt-10 space-y-3" aria-labelledby="pasta-de-rede">
        {/* Como o robô lê a pasta de rede foi para o artigo de ajuda (17/11/2026, melhoria-707). */}
        <h2 id="pasta-de-rede" className="font-display text-card-title font-semibold text-fg">
          Pasta de rede
        </h2>
        {daRede === null ? (
          <Aviso tom="atencao">{FALTA_ATUALIZAR_O_BANCO_DA_REDE}</Aviso>
        ) : (
          <PastaDeRedeAdmin empresas={daRede} definirAction={definirPastaDeRedeDaEmpresa} ligarEmLoteAction={ligarPastaDeRedeEmLote} somenteLeitura={ctx.subscriptionReadOnly} />
        )}
      </section>
    </PageContainer>
  );
}

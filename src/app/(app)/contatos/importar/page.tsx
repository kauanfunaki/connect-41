import { notFound } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { ImportacaoRodando } from "@/components/contatos/ImportacaoRodando";
import { ComecarImportacao, PreviaDosContatos } from "@/components/contatos/PreviaDosContatos";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { formatInstantDateTime } from "@/lib/format";
import { conexaoDoEscritorio } from "@/lib/honorarios/servidor/acessoriasClient";
import { empresasNaFila, importacaoRodando, previaDaImportacao, ultimaImportacao } from "@/lib/contatos/acessoriasServidor";
import { cadastrarEmpresasDoAcessorias, comecarImportacaoDeContatos, confirmarImportacaoDeContatos, descartarImportacaoDeContatos } from "./actions";

/**
 * "Trazer do Acessórias" (16/12/2026, FUN-1372, pedido do Kauan): os contatos
 * das empresas do Acessórias para o cadastro de Contatos, com prévia. A leitura
 * corre em segundo plano (ver `acessoriasServidor.ts`); a tela acompanha, mostra
 * a prévia e só grava depois do "Trazer". Só o administrador abre.
 */
export default async function ImportarContatosPage({ searchParams }: { searchParams: Promise<{ genericos?: string; bpo?: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || ctx.subscriptionReadOnly || !isFullWrite(ctx.role)) notFound();
  const [params, conexao, ultima] = await Promise.all([searchParams, conexaoDoEscritorio(ctx.tenantId), ultimaImportacao(ctx.tenantId)]);
  const comGenericos = params.genericos === "1";
  const comBpo = params.bpo === "1";
  const previa = ultima?.status === "PREVIA" ? await previaDaImportacao(ultima, { comGenericos, comBpo }) : null;
  const rodando = !!ultima && importacaoRodando(ultima.status);

  return (
    <PageContainer>
      <Breadcrumb items={[{ label: "Contatos", href: "/contatos" }, { label: "Trazer do Acessórias" }]} />
      <PageHeader title="Trazer do Acessórias" subtitle="Os contatos das empresas, com uma prévia antes de gravar" />

      {rodando ? (
        <ImportacaoRodando
          gravando={ultima.status === "GRAVANDO"}
          naFila={ultima.status === "CADASTRANDO" ? empresasNaFila(ultima.lidos) : null}
          empresas={ultima.empresas}
          criados={ultima.criados}
          erro={ultima.erro}
          descartar={ultima.status === "LENDO" ? descartarImportacaoDeContatos.bind(null, ultima.id) : undefined}
        />
      ) : previa && ultima ? (
        <PreviaDosContatos
          empresasDaPrevia={previa.empresas}
          erro={ultima.erro}
          cadastrar={cadastrarEmpresasDoAcessorias.bind(null, ultima.id)}
          key={`${ultima.id}-${comGenericos}-${comBpo}`}
          empresas={ultima.empresas}
          plano={previa.plano}
          comGenericos={comGenericos}
          comBpo={comBpo}
          confirmar={confirmarImportacaoDeContatos.bind(null, ultima.id, comGenericos, comBpo)}
          descartar={descartarImportacaoDeContatos.bind(null, ultima.id)}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {ultima?.status === "CONCLUIDA" && (
            <Aviso tom="sucesso">
              Última importação em {formatInstantDateTime(ultima.finishedAt ?? ultima.updatedAt)}: {ultima.criados} {ultima.criados === 1 ? "contato novo" : "contatos novos"}, {ultima.ligados}{" "}
              {ultima.ligados === 1 ? "ligação" : "ligações"} com empresas e {ultima.completados} {ultima.completados === 1 ? "contato completado" : "contatos completados"}. Os papéis não vêm do Acessórias: marque
              “Recebe guias” na lista de Contatos.
            </Aviso>
          )}
          {ultima?.status === "FALHOU" && <Aviso tom="perigo">A última importação parou: {ultima.erro ?? "o Acessórias não respondeu."} Nada precisa ser desfeito; comece de novo.</Aviso>}
          <SecaoDaTela
            id="trazer-contatos"
            titulo="Começar"
            descricao="O Connect lê as empresas ativas do Acessórias e monta a prévia. Nada é gravado até você confirmar, e o que a equipe já preencheu não muda."
            acao={conexao.pronta ? <ComecarImportacao acao={comecarImportacaoDeContatos} /> : <Button href="/admin/integracoes?integracao=acessorias">Configurar o Acessórias</Button>}
          >
            {conexao.pronta ? (
              <p className="text-body text-fg-secondary">A leitura leva alguns minutos e continua mesmo se você sair desta página.</p>
            ) : (
              <Aviso tom="atencao">{conexao.motivo}</Aviso>
            )}
          </SecaoDaTela>
        </div>
      )}
    </PageContainer>
  );
}

import { notFound, redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { HREF_DOS_ASSUNTOS } from "@/lib/solicitacoes/listaDosAssuntos";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { Aviso } from "@/components/ui/Aviso";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, isFullWrite, podeExcluir } from "@/lib/auth/context";
import { getEnabledModuleCodes } from "@/lib/modules";
import { formatInstantDate } from "@/lib/format";
import { lerExcecoesDeTelas, lerTelasBloqueadas } from "@/lib/portal/telasBloqueadas";
import { excecoesPorTela } from "@/lib/portal/telasPorEmpresa";
import { FALTA_ATUALIZAR_O_BANCO, resumoDasLiberadas, telasParaLiberar } from "@/lib/portal/telasLiberadas";
import { empresasLigadasDasContas } from "@/lib/portal/empresasDaContaDb";
import { opcoesDeEmpresaDoPortal } from "@/lib/portal/opcoesDeEmpresa";
import { NovoAcessoDoPortal, PortalAcessosList } from "@/components/portal/PortalAcessosList";
import { TelasLiberadasDoPortal } from "@/components/portal/TelasLiberadasDoPortal";
import {
  criarAcessoDoPortal,
  enviarLinkDeSenha,
  alternarAcessoDoPortal,
  editarAcessoDoPortal,
  resumoDoAcessoParaExcluir,
  excluirAcessoDoPortal,
} from "./actions";
import { definirTelaDoPortal, definirTelaDaEmpresa } from "./telas-actions";
import { telasDoPortalNaFicha } from "@/lib/portal/telasDaEmpresaServidor";
import { FALTA_ATUALIZAR_O_BANCO_DAS_EXCECOES } from "@/lib/portal/telasLiberadas";
import { TelasDoPortalDaEmpresa } from "@/components/portal/TelasDoPortalDaEmpresa";
import { nomeExibicao } from "@/lib/companyName";
import { enderecoDe } from "@/lib/enderecoCurto";
import { definirCeciDaEmpresa } from "./ceci-actions";
import { CeciDoPortalAdmin } from "@/components/portal/CeciDoPortalAdmin";
import { FALTA_ATUALIZAR_O_BANCO_DA_CECI, empresasDoPortalParaACeci, situacaoDaCeci } from "@/lib/portal/ceci";
import { formatarReaisDeCentavos } from "@/lib/format";
import { FALTA_ATUALIZAR_O_BANCO_DOS_ENVIOS, lerLembretePadrao } from "@/lib/envios/lembretePadrao";
import { definirLembretePadraoDosEnvios } from "./envios-actions";
import { LembretePadraoDosEnvios } from "@/components/portal/LembretePadraoDosEnvios";
import Link from "next/link";
import { KeyRound, ListChecks, PanelsTopLeft, Sparkles } from "lucide-react";
import { AbaDosAssuntos } from "./assuntos";

// A aba "Envios" saiu em 02/12/2026 (MEL-945): tinha um campo só, o lembrete
// padrão, que agora fica embaixo da lista de acessos.
//
// Desde 07/12/2026 (Notion 07/12, ponto 35, MEL-1212, escolha 14 · A) os
// assuntos das solicitações moram aqui, na aba "Assuntos das solicitações"
// (eram a tela /admin/assuntos, que só redireciona), e "Telas liberadas" virou
// "Telas", como no desenho escolhido.
const ABAS = [
  { chave: "acessos", rotulo: "Acessos", href: "/admin/portal", icone: <KeyRound /> },
  { chave: "telas", rotulo: "Telas", href: "/admin/portal?aba=telas", icone: <PanelsTopLeft /> },
  { chave: "assuntos", rotulo: "Assuntos das solicitações", href: "/admin/portal?aba=assuntos", icone: <ListChecks /> },
  { chave: "ceci", rotulo: "Ceci", href: "/admin/portal?aba=ceci", icone: <Sparkles /> },
];

// O portal do cliente, do lado do escritório. Tela de administração do tenant,
// não de setor: dar acesso a alguém de fora da 41 não é operação de fiscal nem
// de BPO.
//
// Duas abas desde 14/10/2026: os acessos (quem entra) e as telas liberadas
// (o que os clientes já podem abrir — ver `TelasLiberadasDoPortal`). Era
// "Acessos do portal", só com a lista.
//
// Também desde 14/10/2026 o acesso é ligado direto às empresas (era a um
// Cliente): a coluna "Cliente" virou "Empresas", e o mesmo acesso se cria e se
// liga na ficha de cada empresa, em "Acesso ao portal".
export default async function AdminPortalPage({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string; empresa?: string; novo?: string; editar?: string; q?: string; situacao?: string }>;
}) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !isFullWrite(ctx.role)) notFound();

  const { aba, empresa, novo, editar, q, situacao } = await searchParams;
  if (aba === "assuntos") {
    return (
      <PageContainer>
        <PageHeader
          title="Portal do cliente"
          action={
            <Button href={`${HREF_DOS_ASSUNTOS}&novo=1`} scroll={false}>
              <Plus size={14} aria-hidden /> Novo assunto
            </Button>
          }
        />
        <AbasDeLink abas={ABAS} ativa="assuntos" />
        <AbaDosAssuntos tenantId={ctx.tenantId} novo={novo === "1"} editar={editar ?? null} busca={q ?? ""} situacao={situacao ?? null} />
      </PageContainer>
    );
  }
  if (aba === "telas") return <AbaDasTelas tenantId={ctx.tenantId} somenteLeitura={ctx.subscriptionReadOnly} empresaId={empresa ?? null} />;
  if (aba === "ceci") return <AbaDaCeci tenantId={ctx.tenantId} somenteLeitura={ctx.subscriptionReadOnly} />;
  // O endereço da antiga aba "Envios" (links e favoritos) cai na aba principal,
  // onde o campo está desde 02/12/2026 (MEL-945).
  if (aba === "envios") redirect("/admin/portal");

  const prisma = getPrisma();
  const [acessos, empresas, lembrete] = await Promise.all([
    prisma.portalUser.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: [{ active: "desc" }, { name: "asc" }],
      select: { id: true, name: true, email: true, active: true, lastLoginAt: true },
    }),
    opcoesDeEmpresaDoPortal(ctx.tenantId),
    lerLembretePadrao(ctx.tenantId),
  ]);
  const ligadas = await empresasLigadasDasContas(ctx.tenantId, acessos);

  return (
    <PageContainer>
      {/* A explicação era um parágrafo solto depois do cabeçalho; é o subtítulo dele. */}
      <PageHeader
        title="Portal do cliente"
        action={<NovoAcessoDoPortal empresas={empresas} criarAction={criarAcessoDoPortal} />}
      />
      <AbasDeLink abas={ABAS} ativa="acessos" />

      <PortalAcessosList
        acessos={acessos.map((a) => ({
          id: a.id,
          nome: a.name,
          email: a.email,
          ativo: a.active,
          empresas: (ligadas.get(a.id) ?? []).map((e) => ({ id: e.id, nome: e.nome, incluiFiliais: e.incluiFiliais, filiais: e.filiais })),
          ultimoAcesso: a.lastLoginAt ? formatInstantDate(a.lastLoginAt) : null,
        }))}
        empresas={empresas}
        enviarLinkAction={enviarLinkDeSenha}
        alternarAction={alternarAcessoDoPortal}
        editarAction={editarAcessoDoPortal}
        resumoParaExcluirAction={resumoDoAcessoParaExcluir}
        excluirAction={excluirAcessoDoPortal}
        podeExcluir={podeExcluir(ctx)}
      />

      {/* O lembrete padrão dos envios (02/12/2026, MEL-945): era a aba "Envios". */}
      <section aria-label="Envios ao cliente" className="mt-6 space-y-3">
        {lembrete.situacao === "sem-tabela" && (
          <Aviso tom="atencao" className="max-w-3xl">
            {FALTA_ATUALIZAR_O_BANCO_DOS_ENVIOS}
          </Aviso>
        )}
        {lembrete.situacao === "erro" && (
          <Aviso tom="perigo" className="max-w-3xl">
            Não foi possível ler o padrão dos envios agora. Atualize a página em instantes.
          </Aviso>
        )}
        <LembretePadraoDosEnvios
          dias={lembrete.dias}
          definirAction={definirLembretePadraoDosEnvios}
          somenteLeitura={lembrete.situacao !== "ok" || ctx.subscriptionReadOnly}
        />
      </section>
    </PageContainer>
  );
}

/**
 * Telas liberadas no portal (14/10/2026): o que os clientes do escritório já
 * podem abrir. Os módulos entram para avisar a tela que já não aparece por
 * outro motivo — bloquear ou não, ela não está no menu.
 */
async function AbaDasTelas({ tenantId, somenteLeitura, empresaId }: { tenantId: string; somenteLeitura: boolean; empresaId: string | null }) {
  // As exceções por empresa (02/12/2026, FUN-968) entram como selo na tela: quem
  // muda a regra do escritório vê que algumas empresas não seguem ela.
  const [modulos, leitura, excecoes, empresa] = await Promise.all([
    getEnabledModuleCodes(tenantId),
    lerTelasBloqueadas(tenantId),
    lerExcecoesDeTelas(tenantId),
    // Vindo do botão da ficha da empresa (Notion 07/12/2026, ponto 6): as telas
    // só para ela, que eram uma lista longa na aba "Acesso ao portal". Só
    // empresa deste escritório; outro id cai na tela do escritório.
    empresaId
      ? getPrisma().company.findFirst({ where: { id: empresaId, tenantId }, select: { id: true, number: true, name: true, displayName: true } })
      : Promise.resolve(null),
  ]);
  const grupos = telasParaLiberar(modulos, leitura.bloqueadas, excecoesPorTela(excecoes.excecoes));
  const { liberadas, total } = resumoDasLiberadas(grupos);
  const daEmpresa = empresa ? await telasDoPortalNaFicha(tenantId, empresa.id) : null;

  return (
    <PageContainer>
      <PageHeader
        title="Portal do cliente"
        voltar={empresa ? { href: enderecoDe("empresa", empresa), rotulo: nomeExibicao(empresa) } : undefined}
      />
      <AbasDeLink abas={ABAS} ativa="telas" />

      {empresa && daEmpresa && (
        <section aria-label={`Telas do portal só para ${nomeExibicao(empresa)}`} className="mb-6 max-w-3xl">
          <TelasDoPortalDaEmpresa
            companyId={empresa.id}
            titulo={`Só para ${nomeExibicao(empresa)}`}
            abertoInicial
            telas={daEmpresa.telas}
            definirAction={definirTelaDaEmpresa}
            somenteLeitura={daEmpresa.situacao !== "ok" || somenteLeitura}
            aviso={
              daEmpresa.situacao === "sem-tabela"
                ? FALTA_ATUALIZAR_O_BANCO_DAS_EXCECOES
                : daEmpresa.situacao === "erro"
                  ? "Não foi possível ler as telas do portal agora. Atualize a página em instantes."
                  : null
            }
          />
        </section>
      )}

      <div className="mb-5 max-w-3xl space-y-2 text-fs-2 text-fg-secondary leading-relaxed">
        {/* O que é tela bloqueada foi para o artigo de ajuda; fica a contagem (17/11/2026, melhoria-707). */}
        <p className="font-medium text-fg tabular-nums">
          {liberadas} de {total} {total === 1 ? "tela liberada" : "telas liberadas"}
        </p>
      </div>

      {leitura.situacao === "sem-tabela" && (
        <Aviso tom="atencao" className="mb-4 max-w-3xl">
          {FALTA_ATUALIZAR_O_BANCO}
        </Aviso>
      )}
      {leitura.situacao === "erro" && (
        <Aviso tom="perigo" className="mb-4 max-w-3xl">
          Não foi possível ler as telas bloqueadas agora. Atualize a página em instantes.
        </Aviso>
      )}
      {somenteLeitura && (
        <Aviso tom="atencao" className="mb-4 max-w-3xl">
          A assinatura está em somente leitura: dá para ver, mas não para mudar.
        </Aviso>
      )}

      <TelasLiberadasDoPortal
        grupos={grupos}
        definirAction={definirTelaDoPortal}
        somenteLeitura={leitura.situacao !== "ok" || somenteLeitura}
      />
    </PageContainer>
  );
}

/**
 * A Ceci no portal (21/10/2026): o piloto da IA para os clientes, ligado
 * empresa a empresa. O agente, a chave e o teto do mês são da tela de
 * Ceci (aba Agentes, antes /admin/ia); aqui ficam as empresas, e o resumo do agente para
 * quem liga uma empresa saber se a Ceci vai mesmo aparecer.
 */
async function AbaDaCeci({ tenantId, somenteLeitura }: { tenantId: string; somenteLeitura: boolean }) {
  const [empresas, situacao] = await Promise.all([empresasDoPortalParaACeci(tenantId), situacaoDaCeci(tenantId, new Date())]);
  const ligadas = empresas?.filter((e) => e.ligada).length ?? 0;
  const pronta = situacao.ligado && situacao.temChave;

  return (
    <PageContainer>
      <PageHeader
        title="Portal do cliente"
      />
      <AbasDeLink abas={ABAS} ativa="ceci" />

      <div className="mb-5 max-w-3xl space-y-2 text-fs-2 text-fg-secondary leading-relaxed">
        {/* O que a Ceci faz no portal foi para o artigo de ajuda; fica o uso do mês (17/11/2026, melhoria-707). */}
        <p className="font-medium text-fg tabular-nums">
          {ligadas} {ligadas === 1 ? "empresa ligada" : "empresas ligadas"} · {formatarReaisDeCentavos(situacao.gastoCentavos)} de{" "}
          {formatarReaisDeCentavos(situacao.tetoCentavos)} no mês · {situacao.chamadas} de {situacao.tetoChamadas} perguntas
        </p>
      </div>

      {!pronta && (
        <Aviso tom="atencao" className="mb-4 max-w-3xl">
          {!situacao.temChave
            ? "O escritório ainda não tem chave de IA: sem ela, a Ceci não aparece no portal."
            : "O agente “Ceci · Portal do cliente” está desligado: com ele desligado, a Ceci não aparece no portal, mesmo nas empresas ligadas."}{" "}
          <Link href="/ceci?aba=agentes" className="font-medium underline">
            Abrir os agentes na Ceci
          </Link>
        </Aviso>
      )}
      {empresas === null && (
        <Aviso tom="atencao" className="mb-4 max-w-3xl">
          {FALTA_ATUALIZAR_O_BANCO_DA_CECI}
        </Aviso>
      )}
      {somenteLeitura && (
        <Aviso tom="atencao" className="mb-4 max-w-3xl">
          A assinatura está em somente leitura: dá para ver, mas não para mudar.
        </Aviso>
      )}

      <CeciDoPortalAdmin empresas={empresas ?? []} definirAction={definirCeciDaEmpresa} somenteLeitura={empresas === null || somenteLeitura} />
    </PageContainer>
  );
}

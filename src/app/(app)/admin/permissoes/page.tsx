import { notFound } from "next/navigation";
import { Blocks, Crown, Globe, LayoutGrid, Lock, ShieldCheck, Users } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { AbasDeLink, type AbaDeLink } from "@/components/ui/AbasDeLink";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { AbaDosPapeis } from "@/components/admin/permissoes/AbaDosPapeis";
import { AbaDasPessoas } from "@/components/admin/permissoes/AbaDasPessoas";
import { AbaDasTelas } from "@/components/admin/permissoes/AbaDasTelas";
import { AbaDosDadosSensiveis } from "@/components/admin/permissoes/AbaDosDadosSensiveis";
import { AbaDosModulos } from "@/components/admin/permissoes/AbaDosModulos";
import { AbaDoPortal } from "@/components/admin/permissoes/AbaDoPortal";
import { AbaDoSuperAdmin } from "@/components/admin/permissoes/AbaDoSuperAdmin";

const BASE = "/admin/permissoes";

/**
 * Configurações › Pessoas e acessos › Permissões (02/12/2026, Ajustes Gerais
 * 6C-2, FUN-962): no lugar de "Campos sensíveis", que virou a aba Dados
 * sensíveis. As outras abas são leitura, com o link para a tela que muda —
 * cada regra continua tendo uma porta só.
 */
export default async function PermissoesPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !isFullWrite(ctx.role)) notFound();
  const { aba } = await searchParams;

  const abas: AbaDeLink[] = [
    { chave: "papeis", rotulo: "Papéis", href: BASE, icone: <ShieldCheck /> },
    { chave: "pessoas", rotulo: "Pessoas", href: `${BASE}?aba=pessoas`, icone: <Users /> },
    { chave: "telas", rotulo: "Telas por setor", href: `${BASE}?aba=telas`, icone: <LayoutGrid /> },
    { chave: "sensiveis", rotulo: "Dados sensíveis", href: `${BASE}?aba=sensiveis`, icone: <Lock /> },
    { chave: "modulos", rotulo: "Módulos", href: `${BASE}?aba=modulos`, icone: <Blocks /> },
    { chave: "portal", rotulo: "Portal", href: `${BASE}?aba=portal`, icone: <Globe /> },
    ...(ctx.role === "SUPER_ADMIN" ? [{ chave: "super-admin", rotulo: "Super Admin", href: `${BASE}?aba=super-admin`, icone: <Crown /> }] : []),
  ];
  const ativa = aba && abas.some((a) => a.chave === aba) ? aba : "papeis";

  return (
    <PageContainer>
      <PageHeader title="Permissões" />
      <AbasDeLink abas={abas} ativa={ativa} />

      {ativa === "papeis" && <AbaDosPapeis />}
      {ativa === "pessoas" && <AbaDasPessoas ctx={ctx} />}
      {ativa === "telas" && <AbaDasTelas tenantId={ctx.tenantId} />}
      {ativa === "sensiveis" && <AbaDosDadosSensiveis tenantId={ctx.tenantId} />}
      {ativa === "modulos" && <AbaDosModulos tenantId={ctx.tenantId} />}
      {ativa === "portal" && <AbaDoPortal tenantId={ctx.tenantId} />}
      {ativa === "super-admin" && <AbaDoSuperAdmin />}
    </PageContainer>
  );
}

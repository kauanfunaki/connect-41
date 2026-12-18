import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, isFullWrite, podeExcluir } from "@/lib/auth/context";
import { assignableRoles, ROLE_OPTIONS } from "@/lib/roles";
import { PersonType } from "@/generated/prisma/enums";
import { ROLE_LABELS } from "@/lib/roles";
import { JanelaDeCadastro } from "@/components/shared/JanelaDeCadastro";
import { UsuarioForm } from "@/components/admin/UsuarioForm";
import { AtendimentoDoUsuario } from "@/components/admin/AtendimentoDoUsuario";
import { vincularUsuarioPessoa } from "@/app/(app)/pessoas/actions";
import { getSectorMaps } from "@/lib/sectors";
import { UsuariosTable } from "@/components/admin/UsuariosTable";
import { PageContainer } from "@/components/shared/PageContainer";
import { canAddUser } from "@/lib/subscriptions";
import { isModuleEnabled } from "@/lib/modules";
import { alternarAtivoUsuario, alternarAtivoEmMassa, atribuirSetorEmMassa, atualizarUsuario, criarUsuario } from "./actions";
import { Aviso } from "@/components/ui/Aviso";
import { History } from "lucide-react";
import { hrefDosAcessosDaPessoa } from "@/lib/auditoria/filtros";

export default async function UsuariosPage({ searchParams }: { searchParams: Promise<{ novo?: string; editar?: string }> }) {
  const ctx = await getAuthContext();
  if (!isFullWrite(ctx.role)) notFound();
  // Criar e editar no painel ao lado da tabela (escolha 3A dos Ajustes de
  // 15/10, 20/10/2026): era uma página de 720px encostada à esquerda.
  const { novo, editar } = await searchParams;

  const { labels: sectorLabels, colors: sectorColors, options: sectorOptions } = await getSectorMaps(ctx.tenantId);
  const prisma = getPrisma();
  // Sem o usuário técnico "Integração" da API (FUN-1217): não é uma pessoa.
  const users = await prisma.user.findMany({
    where: { tenantId: ctx.tenantId, technical: false },
    orderBy: { name: "asc" },
    include: { sectors: true },
  });

  // Checado aqui, não só no submit: antes o limite de seats só aparecia depois
  // de preencher o formulário inteiro e tentar salvar.
  const seatCheck = await canAddUser(ctx.tenantId);

  const allowed = assignableRoles(ctx.role);
  // Super Admin só se edita por outro Super Admin (era o 404 da página de edição).
  const pedido = editar ? users.find((u) => u.id === editar) : undefined;
  const emEdicao = pedido && !(pedido.role === "SUPER_ADMIN" && ctx.role !== "SUPER_ADMIN") ? pedido : undefined;

  // O atendimento da conta em edição: os colaboradores internos ainda sem
  // conta, mais o desta. Só com o módulo Atendimento ligado (regra do 6C-2,
  // FUN-962: sem ele, era um bloco sem uso no painel; a pessoa da conta segue
  // na aba Acesso da ficha). O "Atendente do Chatwoot" saiu em 02/12/2026
  // (6H, MIG-967), e com ele a conexão do Chatwoot como segunda condição.
  const atendimentoLigado = emEdicao ? await isModuleEnabled(ctx.tenantId, "atendimento") : false;
  const atendimento = emEdicao && atendimentoLigado
    ? await (async () => {
        const pessoas = await prisma.person.findMany({
          where: { tenantId: ctx.tenantId, type: PersonType.COLABORADOR, isInternal: true, OR: [{ linkedUserId: null }, { linkedUserId: emEdicao.id }] },
          orderBy: { name: "asc" },
          select: { id: true, name: true, linkedUserId: true },
        });
        return {
          pessoas: pessoas.map((p) => ({ id: p.id, nome: p.name })),
          pessoaAtual: pessoas.find((p) => p.linkedUserId === emEdicao.id)?.id ?? null,
        };
      })()
    : null;

  return (
    <PageContainer>
      <PageHeader
        title="Usuários"
        action={<>{seatCheck.allowed ? (
          <Button
            href="/admin/usuarios?novo=1"
            scroll={false}
            variant="primary" className="font-medium"
          >
            + Novo usuário
          </Button>
        ) : (
          // O `Button` desabilitado (15/10/2026), e não um `<span>` com cara de
          // botão; o motivo está no aviso logo abaixo.
          <Button variant="primary" disabled>
            + Novo usuário
          </Button>
        )}</>}
      />
      {!seatCheck.allowed && (
        <Aviso tom="atencao" className="mb-4">
          <p className="text-fg">{seatCheck.reason}</p>
        </Aviso>
      )}

      <UsuariosTable
        users={users.map((u) => ({
          id: u.id,
          name: u.name,
          photoUrl: u.photoUrl,
          email: u.email,
          roleLabel: ROLE_LABELS[u.role],
          role: u.role,
          active: u.active,
          sectors: u.sectors.map((s) => ({
            code: s.sectorCode,
            label: sectorLabels[s.sectorCode] ?? s.sectorCode,
            color: sectorColors[s.sectorCode] ?? "#586577",
          })),
        }))}
        currentUserId={ctx.userId}
        podeExcluir={podeExcluir(ctx)}
        sectorOptions={sectorOptions}
        alternarAtivoUsuario={alternarAtivoUsuario}
        alternarAtivoEmMassa={alternarAtivoEmMassa}
        atribuirSetorEmMassa={atribuirSetorEmMassa}
      />

      {novo === "1" && (
        <JanelaDeCadastro titulo="Novo usuário" voltarPara="/admin/usuarios" largo>
          {seatCheck.allowed ? (
            <UsuarioForm
              action={criarUsuario}
              cancelHref="/admin/usuarios"
              roleOptions={ROLE_OPTIONS.filter((r) => allowed.includes(r.value))}
              sectorOptions={sectorOptions}
            />
          ) : (
            <Aviso tom="atencao">
              <p className="text-fg">{seatCheck.reason}</p>
            </Aviso>
          )}
        </JanelaDeCadastro>
      )}
      {emEdicao && (
        <JanelaDeCadastro titulo="Editar usuário" voltarPara="/admin/usuarios" largo>
          {/* Os acessos da pessoa na Auditoria (06/12/2026, MEL-1112): só quem vê a Auditoria. */}
          {ctx.role === "SUPER_ADMIN" && (
            <Button href={hrefDosAcessosDaPessoa(emEdicao.id)} variant="link" size="sm" className="self-start mb-3">
              <History size={14} /> Ver acessos na Auditoria
            </Button>
          )}
          <UsuarioForm
            key={emEdicao.id}
            action={atualizarUsuario}
            cancelHref="/admin/usuarios"
            roleOptions={ROLE_OPTIONS.filter((r) => allowed.includes(r.value) || r.value === emEdicao.role)}
            sectorOptions={sectorOptions}
            isSelf={emEdicao.id === ctx.userId}
            defaultValues={{
              id: emEdicao.id,
              name: emEdicao.name,
              email: emEdicao.email,
              role: emEdicao.role,
              active: emEdicao.active,
              sectors: emEdicao.sectors.map((s) => s.sectorCode),
              originSectorCode: emEdicao.originSectorCode,
            }}
          />
          {atendimento && (
            <AtendimentoDoUsuario
              key={emEdicao.id}
              userId={emEdicao.id}
              pessoas={atendimento.pessoas}
              pessoaAtual={atendimento.pessoaAtual}
              vincularPessoa={vincularUsuarioPessoa}
            />
          )}
        </JanelaDeCadastro>
      )}
    </PageContainer>
  );
}

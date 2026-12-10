import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { PersonType, PersonEmploymentStatus } from "@/generated/prisma/enums";
import { PessoaBreadcrumb } from "@/components/pessoas/PessoaBreadcrumb";
import { abrirPeloEndereco } from "@/lib/enderecoCurtoServidor";
import { endereco, enderecoDe } from "@/lib/enderecoCurto";
import { PageContainer } from "@/components/shared/PageContainer";
import { PersonHeader } from "@/components/pessoas/PersonHeader";
import { PersonDetailTabs } from "@/components/pessoas/PersonDetailTabs";
import { AdmissaoCard } from "@/components/pessoas/AdmissaoCard";
import { AcessoDaPessoa } from "@/components/pessoas/AcessoDaPessoa";
import { ContratoDoDpNaFicha, DependentesNaFicha, DesenvolvimentoNaFicha, LinhasDoDpNaFicha } from "@/components/pessoas/AbasDoDpNaFicha";
import { InfoRow } from "@/components/empresas/InfoRow";
import { CompanyHistorySection } from "@/components/empresas/CompanyHistorySection";
import { desenvolvimentoDaFicha, resumoDoDpNaFicha } from "@/lib/pessoas/fichaDoDpServidor";
import { ESTADOS_CIVIS, GRAUS_DE_INSTRUCAO, lerDadosEsocial, RACAS, SEXOS } from "@/lib/dp2/esocial/cadastro";
import { enderecoNoDp } from "@/lib/dp/ciclo";
import { getAuthContext, canWrite, isFullWrite, podeExcluir } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { listDocuments } from "@/lib/documents";
import { DocumentsSection } from "@/components/documents/DocumentsSection";
import { AtendimentosDoCadastro } from "@/components/atendimento/AtendimentosDoCadastro";
import { atendimentosDoCadastro } from "@/lib/atendimento/doCadastro";
import { formatCalendarDate, formatInstantDate, maskCpf, formatPhone, formatCep } from "@/lib/format";
import { hojeIso } from "@/lib/datas/calendario";
import { situacaoDoDia } from "@/lib/dp/ciclo";
import { situacoesNoDiaDoDp } from "@/lib/dp/cicloServidor";

const TYPE_LABEL: Record<PersonType, string> = {
  CANDIDATO:   "Candidato",
  COLABORADOR: "Colaborador",
};

const STATUS_LABEL: Record<PersonEmploymentStatus, string> = {
  ADMISSAO_EM_ANDAMENTO: "Admissão em andamento",
  ATIVO:                 "Ativo",
  EM_FERIAS:              "Em férias",
  AFASTADO:               "Afastado",
  DESLIGADO:              "Desligado",
};

// Mesma grade e mesmo título da ficha de empresa (CompanyOverviewSection).
const GRADE = "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-4";
const TITULO = "text-section font-semibold text-fg mb-4";

// Cada linha do DP na ficha leva a uma tela de um módulo do DP, que responde
// 404 a quem não é do setor que opera o módulo (02/10/2026). Quem não alcança
// não vê a linha. Desde 09/12/2026 (MEL-1280, F2) os atalhos são linhas de
// resumo com destino (src/lib/pessoas/fichaDoDpServidor.ts).
const MODULOS_DO_DP = ["dp_escalas", "dp2_colaboradores", "dp2_ferias", "dp2_esocial", "dp2_rescisoes", "dp_horas_extras", "dp_avaliacoes", "dp_treinamentos"];

const nomeDe = (lista: [string, string][], v: string | null) => (v ? (lista.find(([k]) => k === v)?.[1] ?? null) : null);

export default async function PessoaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id: idDaRota } = await params;
  const ctx = await getAuthContext();
  // O endereço curto (10/11/2026, pedido do Kauan): /pessoas/pessoa-12. O
  // endereço com o uuid passa para ele, com a aba e o resto da query.
  const { id, number: numeroDaPessoa } = await abrirPeloEndereco("pessoa", ctx.tenantId, idDaRota, await searchParams);
  const fichaDaPessoa = endereco("pessoa", numeroDaPessoa);
  const canEdit = canWrite(ctx.role);
  const canRequestHandoff = isFullWrite(ctx.role) || (ctx.role === "SECTOR_ADMIN" && ctx.sectors.length > 0);
  const alcancados = new Set(
    (await Promise.all(MODULOS_DO_DP.map(async (m) => ((await podeNoModulo(ctx, m, "ver")) ? m : null)))).filter((m): m is string => m !== null)
  );

  const prisma = getPrisma();
  const [person, documents, pipelineItems, historyActivities] = await Promise.all([
    prisma.person.findFirst({
      where: { id, type: PersonType.COLABORADOR, ...(await scopedPersonWhere(ctx)) },
      include: {
        currentCompany: { select: { id: true, number: true, name: true } },
        cargo: { select: { id: true, name: true } },
        department: { select: { id: true, name: true } },
        dp2Vinculo: { select: { companyId: true, dadosEsocial: true } },
      },
    }),
    listDocuments(ctx.tenantId, "PERSON", id),
    prisma.pipelineItem.findMany({
      where: { tenantId: ctx.tenantId, entityType: "PERSON", entityId: id },
      include: { pipeline: { select: { id: true, name: true, sectorCode: true } }, stage: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.activity.findMany({
      where: { tenantId: ctx.tenantId, pipelineItem: { entityType: "PERSON", entityId: id } },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { user: { select: { name: true } }, pipelineItem: { include: { pipeline: { select: { name: true } } } } },
    }),
  ]);

  if (!person) notFound();
  // "Em férias" e "Afastado" vêm do DP no dia, não do campo gravado, que o DP
  // único não mantém (08/12/2026, BUG-1273; a regra em src/lib/dp/ciclo.ts).
  const situacaoDeHoje = situacaoDoDia(person.employmentStatus, (await situacoesNoDiaDoDp(ctx.tenantId, [id], hojeIso())).get(id));

  // Os atendimentos do WhatsApp do escritório (02/12/2026, MIG-967; eram as
  // conversas do Chatwoot). Falhar aqui não derruba a ficha.
  const conversations = await atendimentosDoCadastro(ctx, { personId: id }).catch((err) => {
    console.error("[pessoas:ficha] atendimentos", err);
    return [];
  });

  // Admissão digital: carrega o link ativo (não concluído) só quando faz sentido
  // — colaborador ainda em admissão.
  const admissaoLink =
    person.employmentStatus === "ADMISSAO_EM_ANDAMENTO"
      ? await prisma.admissaoLink.findFirst({
          where: { personId: id, tenantId: ctx.tenantId, status: { not: "CONCLUIDO" } },
          orderBy: { createdAt: "desc" },
          select: { status: true, token: true, expiresAt: true, submittedAt: true },
        })
      : null;

  const initialAdmissaoLink =
    admissaoLink?.status === "PENDENTE"
      ? { status: "PENDENTE" as const, token: admissaoLink.token, expiresAtLabel: formatInstantDate(admissaoLink.expiresAt) }
      : admissaoLink?.status === "PREENCHIDO"
        ? { status: "PREENCHIDO" as const, submittedAtLabel: admissaoLink.submittedAt ? formatInstantDate(admissaoLink.submittedAt) : "—" }
        : null;

  const [dependentes, resumoDoDp, desenvolvimento] = await Promise.all([
    prisma.dependente.findMany({
      where: { personId: id, tenantId: ctx.tenantId },
      orderBy: { createdAt: "asc" },
    }),
    resumoDoDpNaFicha(ctx, { id, currentCompanyId: person.currentCompanyId, dismissalDate: person.dismissalDate }, fichaDaPessoa, alcancados),
    desenvolvimentoDaFicha(ctx.tenantId, id, alcancados),
  ]);
  // Sexo, raça/cor, estado civil e grau de instrução moram no contrato do DP
  // (`dadosEsocial`) até ganharem coluna na pessoa (09/12/2026, EP2).
  const dadosDaPessoa = lerDadosEsocial(person.dp2Vinculo?.dadosEsocial);

  const fullAddress = [
    person.addressStreet,
    person.addressNumber,
    person.addressComplement,
    person.neighborhood,
    person.city,
    person.stateCode,
  ]
    .filter(Boolean)
    .join(", ");

  // Revisão de alinhamento (30/09): os cartões da ficha seguem a ficha da
  // empresa — Card, título de seção e a mesma grade de rótulo/valor
  // (InfoRow), com as colunas batendo de um cartão para o outro. Antes eram
  // blocos montados à mão com título de 14px e rótulo de 11px, e o cartão de
  // Observações (largura dupla) caía no meio da grade de duas colunas,
  // deixando um buraco ao lado da Identificação.
  const dataLonga = (d: Date) => formatCalendarDate(d, { day: "2-digit", month: "long", year: "numeric" });

  const overviewContent = (
    <div className="space-y-4">
      {person.employmentStatus === "ADMISSAO_EM_ANDAMENTO" && (
        <AdmissaoCard personId={id} initialLink={initialAdmissaoLink} canManage={canEdit} urlPublica={(process.env.APP_PUBLIC_URL ?? "").replace(/\/$/, "")} />
      )}

      <Card className="p-5">
        <h2 className={TITULO}>Identificação</h2>
        <div className={GRADE}>
          <InfoRow label="Nome" value={person.name} className="sm:col-span-2" />
          <InfoRow label="Tipo" value={TYPE_LABEL[person.type]} />
          <InfoRow label="CPF" value={maskCpf(person.cpf)} mono />
          <InfoRow label="Data de nascimento" value={person.birthDate ? dataLonga(person.birthDate) : null} />
          <InfoRow label="RG" value={person.rg} mono />
          <InfoRow label="PIS" value={person.pis} mono />
          <InfoRow label="CTPS" value={[person.ctps, person.ctpsSerie].filter(Boolean).join(" / ") || null} mono />
          <InfoRow label="Sexo" value={nomeDe(SEXOS, dadosDaPessoa.sexo)} />
          <InfoRow label="Raça/cor" value={nomeDe(RACAS, dadosDaPessoa.racaCor)} />
          <InfoRow label="Estado civil" value={nomeDe(ESTADOS_CIVIS, dadosDaPessoa.estadoCivil)} />
          <InfoRow label="Grau de instrução" value={nomeDe(GRAUS_DE_INSTRUCAO, dadosDaPessoa.grauInstrucao) ?? person.education} />
        </div>
      </Card>

      {/* Cartões lado a lado com a mesma altura (items-stretch + h-full). */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <Card className="p-5 h-full">
          <h2 className={TITULO}>Contato</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
            <InfoRow label="E-mail" value={person.email} />
            <InfoRow label="Telefone" value={formatPhone(person.phone)} />
          </div>
        </Card>

        {/* Endereço */}
        {fullAddress && (
          <Card className="p-5 h-full">
            <h2 className={TITULO}>Endereço</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
              <InfoRow label="Logradouro" value={[person.addressStreet, person.addressNumber].filter(Boolean).join(", ")} />
              <InfoRow label="Complemento" value={person.addressComplement} />
              <InfoRow label="Bairro" value={person.neighborhood} />
              <InfoRow label="Cidade / UF" value={[person.city, person.stateCode].filter(Boolean).join(" — ")} />
              <InfoRow label="CEP" value={formatCep(person.zipCode)} mono />
            </div>
          </Card>
        )}

        {/* A conta de acesso saiu daqui para a aba Acesso (lote 8, 28/10/2026). */}
      </div>

      {person.notes && (
        <Card className="p-5">
          <h2 className={TITULO}>Observações</h2>
          <p className="text-body text-fg-secondary whitespace-pre-wrap">{person.notes}</p>
        </Card>
      )}
    </div>
  );

  // A aba Trabalho (09/12/2026, MEL-1280, escolha F1): o Vínculo e os Dados
  // trabalhistas juntos. A jornada e a carga horária da ficha saíram (a folha
  // usa o horário do contrato do DP, no resumo abaixo); a situação, a admissão
  // e o desligamento (gravado pela rescisão) ficam aqui, em leitura.
  const trabalhoContent = (
    <div className="space-y-4">
      <Card className="p-5">
        <h2 className={TITULO}>Trabalho</h2>
        <div className={GRADE}>
          <InfoRow label="Empresa atual" className="sm:col-span-2">
            {person.currentCompany ? (
              <Link href={enderecoDe("empresa", person.currentCompany)} className="text-brand hover:underline">
                {person.currentCompany.name}
              </Link>
            ) : (
              "—"
            )}
          </InfoRow>
          <InfoRow label="Cargo" value={person.cargo?.name} />
          <InfoRow label="Departamento" value={person.department?.name} />
          <InfoRow label="Situação" value={STATUS_LABEL[situacaoDeHoje]} />
          <InfoRow label="Data de admissão" value={person.admissionDate ? dataLonga(person.admissionDate) : null} />
          <InfoRow label="Desligamento" value={person.dismissalDate ? dataLonga(person.dismissalDate) : null} />
          <InfoRow label="Cadastrada em" value={formatInstantDate(person.createdAt, { day: "2-digit", month: "long", year: "numeric" })} />
        </div>
      </Card>

      <ContratoDoDpNaFicha contrato={resumoDoDp.contrato} />
      <LinhasDoDpNaFicha linhas={resumoDoDp.linhas} />
      <DependentesNaFicha
        dependentes={dependentes}
        editarHref={alcancados.has("dp2_colaboradores") ? enderecoNoDp("contrato", { personId: id, companyId: resumoDoDp.companyId }) : null}
      />
    </div>
  );

  const desenvolvimentoContent = <DesenvolvimentoNaFicha treinamentos={desenvolvimento.treinamentos} avaliacoes={desenvolvimento.avaliacoes} />;

  const documentsContent = (
    <DocumentsSection
      semTitulo
      entityType="PERSON"
      entityId={id}
      canUpload={canEdit}
      documents={documents.map((d) => ({
        id: d.id,
        fileName: d.fileName,
        category: d.category,
        sensitive: d.sensitive,
        uploadedByName: d.uploadedBy.name,
        createdAtLabel: formatInstantDate(d.createdAt),
        expiresAtLabel: d.expiresAt ? formatCalendarDate(d.expiresAt) : null,
        expired: d.expiresAt != null && d.expiresAt < new Date(),
      }))}
    />
  );

  const historyContent = (
    <CompanyHistorySection
      entityLabel="pessoa"
      pipelineItems={pipelineItems.map((p) => ({
        id: p.id,
        number: p.number,
        pipelineId: p.pipeline.id,
        pipelineName: p.pipeline.name,
        pipelineSectorCode: p.pipeline.sectorCode,
        stageName: p.stage.name,
      }))}
      activities={historyActivities.map((a) => ({
        id: a.id,
        type: a.type,
        content: a.content,
        createdAt: a.createdAt,
        userName: a.user.name,
        contextLabel: a.pipelineItem.pipeline.name,
      }))}
    />
  );

  return (
    <PageContainer>
      {/* A lista de origem depende de quem é a pessoa (ver PessoaBreadcrumb);
          era uma cópia à mão da mesma trilha das sub-páginas até 30/09. */}
      <PessoaBreadcrumb isInternal={person.isInternal} personId={id} numero={numeroDaPessoa} personName={person.name} empresaId={person.currentCompanyId} />

      <PersonHeader
        id={id}
        numero={numeroDaPessoa}
        name={person.name}
        photoUrl={person.photoUrl}
        type={person.type}
        employmentStatus={situacaoDeHoje}
        cpf={person.cpf}
        email={person.email}
        phone={person.phone}
        companyId={person.currentCompany?.id ?? null}
        companyNumero={person.currentCompany?.number ?? null}
        companyName={person.currentCompany?.name ?? null}
        canEdit={canEdit}
        canRequestHandoff={canRequestHandoff}
        podeExcluir={podeExcluir(ctx)}
      />

      <PersonDetailTabs
        overview={overviewContent}
        trabalho={trabalhoContent}
        acesso={person.isInternal ? <AcessoDaPessoa ctx={ctx} pessoa={{ id, name: person.name, email: person.email, linkedUserId: person.linkedUserId }} /> : undefined}
        desenvolvimento={desenvolvimentoContent}
        documents={documentsContent}
        conversations={
          <Card className="px-4 py-2">
            <AtendimentosDoCadastro atendimentos={conversations} />
          </Card>
        }
        history={historyContent}
      />
    </PageContainer>
  );
}

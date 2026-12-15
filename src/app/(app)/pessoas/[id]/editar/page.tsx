import { PageHeader } from "@/components/ui/PageHeader";
import { PessoaBreadcrumb } from "@/components/pessoas/PessoaBreadcrumb";
import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { PersonType } from "@/generated/prisma/enums";
import { PageContainer } from "@/components/shared/PageContainer";
import { PessoaForm } from "@/components/pessoas/PessoaForm";
import { FocoNoCampo } from "@/components/shared/FocoNoCampo";
import { atualizarPessoa } from "../../actions";
import { getAuthContext, canWrite } from "@/lib/auth/context";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { canViewSensitiveField } from "@/lib/auth/sensitiveFields";
import { CAMPOS_DA_EMPRESA_NO_SELETOR } from "@/lib/empresas/opcoesDoSeletor";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { endereco } from "@/lib/enderecoCurto";
import { CONTRATO_DO_SALARIO, salarioDaPessoa } from "@/lib/dp/salarioDaPessoa";
import { enderecoNoDp } from "@/lib/dp/ciclo";
import { formatarNumero } from "@/lib/format";
import { lerDadosEsocial } from "@/lib/dp2/esocial/cadastro";

function toDateInput(d: Date | null): string | undefined {
  return d ? d.toISOString().slice(0, 10) : undefined;
}

export default async function EditarPessoaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ campo?: string }>;
}) {
  const { id: idDaRota } = await params;
  // `?campo=cpf`: o "Corrigir" do eSocial abre a edição já no campo que falta (15/12/2026, MEL-1349).
  const busca = await searchParams;
  const ctx = await getAuthContext();
  // A pessoa pelo uuid ou pelo id curto, /pessoas/pessoa-12/… (10/11/2026, pedido do Kauan).
  // Com a busca, a passagem para o endereço curto mantém o `?campo=`.
  const { id, number: numeroDaPessoa } = await registroDaRota("pessoa", ctx.tenantId, idDaRota, "/editar", busca);
  const fichaDaPessoa = endereco("pessoa", numeroDaPessoa);
  if (!canWrite(ctx.role)) notFound();

  const prisma = getPrisma();
  const [person, companies, cargos, departments, canEditSensitive] = await Promise.all([
    prisma.person.findFirst({ where: { id, type: PersonType.COLABORADOR, ...(await scopedPersonWhere(ctx)) }, include: { dp2Vinculo: { select: { companyId: true, dadosEsocial: true, ...CONTRATO_DO_SALARIO } } } }),
    prisma.company.findMany({
      where: { tenantId: ctx.tenantId, status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: CAMPOS_DA_EMPRESA_NO_SELETOR,
    }),
    prisma.cargo.findMany({
      where: { tenantId: ctx.tenantId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, companyId: true },
    }),
    prisma.department.findMany({
      where: { tenantId: ctx.tenantId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, companyId: true },
    }),
    canViewSensitiveField(ctx, "DADOS_BANCARIOS"),
  ]);

  if (!person) notFound();
  // Com contrato no DP, o salário é o do contrato, e o campo fica travado
  // (08/12/2026, BUG-1273; src/lib/dp/salarioDaPessoa.ts). O valor só para
  // quem tem a permissão de ver salário.
  const salarioDoContrato = person.dp2Vinculo
    ? {
        valor: (await canViewSensitiveField(ctx, "SALARIO"))
          ? formatarNumero(salarioDaPessoa(person) ?? 0, 2)
          : "Restrito",
        href: enderecoNoDp("contrato", { personId: id, companyId: person.dp2Vinculo.companyId }),
      }
    : undefined;

  return (
    <PageContainer>
      <PessoaBreadcrumb
        empresaId={person.currentCompanyId}
        isInternal={person.isInternal}
        personId={id}
        numero={numeroDaPessoa}
        personName={person.name}
        atual="Editar"
      />
      <PageHeader title="Editar pessoa" />
      <FocoNoCampo id={busca.campo} />

        <PessoaForm
          action={atualizarPessoa}
          cancelHref={`${fichaDaPessoa}`}
          companies={companies}
          cargos={cargos}
          departments={departments}
          canEditSensitive={canEditSensitive}
          salarioDoContrato={salarioDoContrato}
          // O que é do trabalho fica só leitura, com "Editar no DP" (09/12/2026, EP2);
          // sexo, raça/cor, estado civil e grau de instrução vêm do contrato.
          contratoNoDp={person.dp2Vinculo ? { href: enderecoNoDp("contrato", { personId: id, companyId: person.dp2Vinculo.companyId }) } : null}
          dadosDaPessoa={person.dp2Vinculo ? lerDadosEsocial(person.dp2Vinculo.dadosEsocial) : undefined}
          defaultValues={{
            id,
            name:             person.name,
            cpf:              person.cpf             ?? undefined,
            email:            person.email           ?? undefined,
            phone:            person.phone           ?? undefined,
            birthDate:        toDateInput(person.birthDate),
            currentCompanyId: person.currentCompanyId ?? undefined,
            isInternal:       person.isInternal,

            rg:               person.rg        ?? undefined,
            pis:              person.pis       ?? undefined,
            ctps:             person.ctps      ?? undefined,
            ctpsSerie:        person.ctpsSerie ?? undefined,
            education:        person.education ?? undefined,
            notes:            person.notes ?? undefined,
            admissionDate:    toDateInput(person.admissionDate),
            dismissalDate:    toDateInput(person.dismissalDate),
            employmentStatus: person.employmentStatus,
            cargoId:          person.cargoId      ?? undefined,
            departmentId:     person.departmentId ?? undefined,
            monthlyWorkHours: person.monthlyWorkHours?.toString(),
            weeklyWorkHours:  person.weeklyWorkHours?.toString(),
            workShift:        person.workShift ?? undefined,

            zipCode:           person.zipCode           ?? undefined,
            addressStreet:     person.addressStreet     ?? undefined,
            addressNumber:     person.addressNumber     ?? undefined,
            addressComplement: person.addressComplement ?? undefined,
            neighborhood:      person.neighborhood      ?? undefined,
            city:              person.city              ?? undefined,
            stateCode:         person.stateCode         ?? undefined,

            ...(canEditSensitive
              ? {
                  bankName:        person.bankName        ?? undefined,
                  bankAgency:      person.bankAgency       ?? undefined,
                  bankAccount:     person.bankAccount      ?? undefined,
                  bankAccountType: person.bankAccountType  ?? undefined,
                  currentSalary:   person.currentSalary?.toString(),
                }
              : {}),
          }}
        />
    </PageContainer>
  );
}

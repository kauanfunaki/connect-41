import { Fragment } from "react";
import { getPrisma } from "@/lib/prisma";
import { SensitiveGrantToggle } from "@/components/admin/SensitiveGrantToggle";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao } from "@/components/shared/ListaResponsiva";
import { ROLE_LABELS } from "@/lib/roles";
import { alternarPermissaoSensivel } from "@/app/(app)/admin/permissoes/actions";
import type { UserRole, SensitiveFieldGroup } from "@/generated/prisma/enums";

// A matriz de "Campos sensíveis" (/admin/permissoes-sensiveis), movida para a
// aba Dados sensíveis de Permissões em 02/12/2026 (6C-2) sem mudar o
// comportamento. SUPER_ADMIN fica de fora — tem bypass hardcoded em
// canViewSensitiveField e nunca consulta FieldPermission. Os nomes dos papéis
// vêm de ROLE_LABELS (o READONLY é a Diretoria).
const ROLES: { code: UserRole; hint: string }[] = [
  { code: "ADMIN", hint: "Administra o tenant" },
  { code: "SECTOR_ADMIN", hint: "CRUD no(s) próprio(s) setor(es)" },
  { code: "SECTOR_USER", hint: "Leitura + atividades no setor" },
  { code: "READONLY", hint: "Leitura geral, sem criar, editar nem excluir" },
];

const FIELD_GROUPS: { code: SensitiveFieldGroup; label: string }[] = [
  { code: "SALARIO", label: "Salário" },
  { code: "DADOS_BANCARIOS", label: "Dados bancários" },
  { code: "DADOS_MEDICOS", label: "Dados médicos" },
  { code: "DOCUMENTOS_PESSOAIS", label: "Documentos pessoais" },
];

export async function AbaDosDadosSensiveis({ tenantId }: { tenantId: string }) {
  const grants = await getPrisma().fieldPermission.findMany({ where: { tenantId } });
  const granted = new Set(grants.filter((g) => g.canView).map((g) => `${g.role}:${g.fieldGroup}`));

  return (
    <>
      {/* No celular, um cartão por papel, com os quatro grupos embaixo
          (15/10/2026): a matriz de 560px rolava de lado. */}
      <CartoesNoCelular>
        {ROLES.map((r) => (
          <Cartao key={r.code}>
            <TopoDoCartao nome={ROLE_LABELS[r.code]} />
            <InfoDoCartao>{r.hint}</InfoDoCartao>
            <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 text-ui">
              {FIELD_GROUPS.map((f) => (
                <Fragment key={f.code}>
                  <span className="text-fg-secondary">{f.label}</span>
                  <SensitiveGrantToggle
                    action={alternarPermissaoSensivel.bind(null, r.code, f.code)}
                    granted={granted.has(`${r.code}:${f.code}`)}
                    label={`${ROLE_LABELS[r.code]} × ${f.label}`}
                  />
                </Fragment>
              ))}
            </div>
          </Cartao>
        ))}
      </CartoesNoCelular>

      {/* Sem funil: é uma matriz fixa de quatro papéis por quatro grupos, não uma lista. */}
      <TabelaNoDesktop padrao>
        <table className="w-full min-w-[560px]">
          <thead>
            <tr className="border-b border-border">
              <th className="px-4 py-3">Papel</th>
              {FIELD_GROUPS.map((f) => (
                <th key={f.code} className="px-4 py-3 text-center">
                  {f.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROLES.map((r) => (
              <tr key={r.code} className="border-b border-border">
                <td className="px-4 py-3">
                  <p className="text-fs-3 text-fg font-medium">{ROLE_LABELS[r.code]}</p>
                  <p className="text-fs-1 text-fg-muted">{r.hint}</p>
                </td>
                {FIELD_GROUPS.map((f) => (
                  <td key={f.code} className="px-4 py-3 text-center">
                    <SensitiveGrantToggle
                      action={alternarPermissaoSensivel.bind(null, r.code, f.code)}
                      granted={granted.has(`${r.code}:${f.code}`)}
                      label={`${ROLE_LABELS[r.code]} × ${f.label}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>
    </>
  );
}

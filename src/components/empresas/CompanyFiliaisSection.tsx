import Link from "next/link";
import { Building2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusDot } from "@/components/shared/StatusDot";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao } from "@/components/shared/ListaResponsiva";
import { TabelaFiltravel, LinhaFiltravel, FiltroDaColuna } from "@/components/shared/FiltroDeColunas";
import { formatCnpj } from "@/lib/format";
import { nomeExibicao } from "@/lib/companyName";
import type { CompanyStatus } from "@/generated/prisma/enums";
import { enderecoDe } from "@/lib/enderecoCurto";

type Empresa = {
  id: string;
  number?: number;
  name: string;
  displayName: string | null;
  cnpj: string | null;
  status: CompanyStatus;
  city: string | null;
  stateCode: string | null;
};

type Props = {
  /** A matriz desta empresa, quando ela própria é filial. */
  matriz: { id: string; number?: number; name: string; displayName: string | null; cnpj: string | null } | null;
  filiais: Empresa[];
  statusLabel: Record<CompanyStatus, string>;
  statusColor: Record<CompanyStatus, string>;
};

/** "Cidade/UF", ou o que houver dos dois — o mesmo texto na célula e no funil. */
function localDe(f: Empresa): string | null {
  if (f.city && f.stateCode) return `${f.city}/${f.stateCode}`;
  return f.city ?? f.stateCode ?? null;
}

export function CompanyFiliaisSection({ matriz, filiais, statusLabel, statusColor }: Props) {
  // Uma empresa é uma coisa ou outra, nunca as duas ao mesmo tempo na prática —
  // mas o schema permite os dois níveis, então a tela mostra o que existir.
  if (!matriz && filiais.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<Building2 />}
          title="Sem filiais"
          description="O vínculo se define no campo “Empresa matriz”, ao editar a empresa."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {matriz && (
        <Card className="p-5">
          <h2 className="text-section font-semibold text-fg mb-3">Esta empresa é filial de</h2>
          <Link href={enderecoDe("empresa", matriz)} className="font-medium text-fg hover:text-brand transition-colors">
            {nomeExibicao(matriz)}
          </Link>
          {matriz.cnpj && (
            <span className="ml-2 text-helper text-fg-muted tnum">{formatCnpj(matriz.cnpj)}</span>
          )}
        </Card>
      )}

      {/* Tabela no casco padrão (30/09). Todas as filiais já vêm, então o
          funil de status e de localização filtra no navegador. O título
          "Filiais (N)" saiu (02/12/2026, MEL-976): repetia a aba "Filiais", e
          a contagem foi para a barra do casco, como nas outras listas. */}
      {filiais.length > 0 && (
        <CascoDaTabela contagem={contarItens(filiais.length, "filial", "filiais")}>
          {/* No celular, um cartão por filial (15/10/2026): a tabela de 560px
              rolava de lado. O cartão inteiro leva à ficha da filial. */}
          <CartoesNoCelular>
            {filiais.map((f) => (
              <Link key={f.id} href={enderecoDe("empresa", f)} className="block">
                <Cartao className="hover:border-brand/40 transition-colors">
                  <TopoDoCartao nome={nomeExibicao(f)} />
                  <InfoDoCartao className="tnum">{formatCnpj(f.cnpj)}</InfoDoCartao>
                  {localDe(f) && <InfoDoCartao>{localDe(f)}</InfoDoCartao>}
                  <PeDoCartao>
                    <StatusDot color={statusColor[f.status]} label={statusLabel[f.status]} />
                  </PeDoCartao>
                </Cartao>
              </Link>
            ))}
          </CartoesNoCelular>
          <TabelaFiltravel
            linhas={filiais.map((f) => ({
              id: f.id,
              valores: { status: statusLabel[f.status], local: localDe(f) ?? "" },
            }))}
          >
            <TabelaNoDesktop padrao className="scroll-x">
              <table className="w-full min-w-[560px]">
                <thead>
                  <tr className="border-b border-border text-micro font-semibold uppercase tracking-wide text-fg-muted">
                    <th className="px-5 py-3">Nome</th>
                    <th className="px-5 py-3">CNPJ</th>
                    <th className="px-5 py-3">
                      <FiltroDaColuna rotulo="Status" chave="status" />
                    </th>
                    <th className="px-5 py-3">
                      <FiltroDaColuna rotulo="Localização" chave="local" align="right" />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filiais.map((f) => (
                    <LinhaFiltravel key={f.id} id={f.id} className="border-b border-border">
                      <td className="px-5 py-3">
                        <Link href={enderecoDe("empresa", f)} className="font-medium text-fg hover:text-brand transition-colors">
                          {nomeExibicao(f)}
                        </Link>
                      </td>
                      <td className="px-5 py-3 text-fg-secondary tnum">{formatCnpj(f.cnpj)}</td>
                      <td className="px-5 py-3">
                        <StatusDot color={statusColor[f.status]} label={statusLabel[f.status]} />
                      </td>
                      <td className="px-5 py-3 text-fg-secondary">{localDe(f) ?? "—"}</td>
                    </LinhaFiltravel>
                  ))}
                </tbody>
              </table>
            </TabelaNoDesktop>
          </TabelaFiltravel>
        </CascoDaTabela>
      )}
    </div>
  );
}

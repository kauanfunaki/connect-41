"use client";

import { useState } from "react";
import { Check, Copy, HardDrive, MapPin } from "lucide-react";
import type { CompanyStatus } from "@/generated/prisma/enums";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { StatusDot } from "@/components/shared/StatusDot";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { STATUS_COLOR, STATUS_LABEL } from "@/components/empresas/CompanyHeader";
import { rotuloDoDocumento } from "@/lib/companyTaxId";
import { formatarBytes } from "@/lib/fileSize";
import { rotuloDeArquivos } from "@/lib/drive/tela";
import { formatDocumento } from "@/lib/format";

export type EmpresaDoCabecalho = {
  nome: string;
  kind: "PESSOA_JURIDICA" | "PESSOA_FISICA";
  cnpj: string | null;
  cpf: string | null;
  status: CompanyStatus;
  cidade: string | null;
  uf: string | null;
  logoUrl: string | null;
};

/**
 * O cabeçalho da empresa nos Arquivos (06/12/2026, MEL-1139, alternativa A): o
 * da ficha do cadastro de empresas, sem as ações de cadastro — logo ou
 * iniciais, a situação, o documento para copiar, a cidade e o quanto a empresa
 * ocupa nos Arquivos. À direita, numa linha só com ele (observação do Kauan,
 * para economizar espaço), a busca e o "Ficha da empresa", que a tela passa
 * em `acao`.
 */
export function CabecalhoDaEmpresaNosArquivos({
  empresa,
  uso,
  acao,
}: {
  empresa: EmpresaDoCabecalho;
  uso: { arquivos: number; bytes: number } | null;
  acao: React.ReactNode;
}) {
  const [copiado, setCopiado] = useState(false);
  const documento = empresa.kind === "PESSOA_FISICA" ? empresa.cpf : empresa.cnpj;
  const rotuloDoc = rotuloDoDocumento(empresa.kind);
  const formatado = formatDocumento(empresa.kind, empresa.cnpj, empresa.cpf);
  const local = [empresa.cidade, empresa.uf].filter(Boolean).join(" — ");

  async function copiar() {
    if (!documento) return;
    await navigator.clipboard.writeText(documento);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1500);
  }

  return (
    <PageHeader
      imagem={<AvatarImage src={empresa.logoUrl} name={empresa.nome} size={48} shape="xl" fontSize={17} />}
      title={empresa.nome}
      meta={
        <>
          <StatusDot color={STATUS_COLOR[empresa.status]} label={STATUS_LABEL[empresa.status]} />
          {documento && (
            <Button variant="linkMuted" className="text-helper tnum" onClick={copiar} data-dica={`Copiar ${rotuloDoc}`} aria-label={`Copiar ${rotuloDoc} ${formatado}`}>
              {copiado ? <Check size={14} className="text-success-fg" /> : <Copy size={14} />}
              {formatado}
            </Button>
          )}
          {local && (
            <span className="inline-flex items-center gap-1.5 text-helper text-fg-muted">
              <MapPin size={14} aria-hidden />
              {local}
            </span>
          )}
          {uso && (
            <span className="inline-flex items-center gap-1.5 text-helper text-fg-muted tabular-nums">
              <HardDrive size={14} aria-hidden />
              Na empresa toda: {rotuloDeArquivos(uso.arquivos)} · {formatarBytes(uso.bytes)}
            </span>
          )}
        </>
      }
      action={acao}
    />
  );
}

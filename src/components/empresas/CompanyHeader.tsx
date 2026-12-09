"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, Check, MapPin, Camera, X, ArrowRightLeft, Pencil, Building2 } from "lucide-react";
import type { CompanyStatus } from "@/generated/prisma/enums";
import { MaisAcoesDoCadastro } from "@/components/exclusao/ExcluirCadastro";
import { ItemDoMenu } from "@/components/ui/Popover";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { SectorChip } from "@/components/ui/SectorChip";
import { useToast } from "@/components/ui/Toast";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { ImageCropModal } from "@/components/shared/ImageCropModal";
import { formatDocumento } from "@/lib/format";
import { rotuloDoDocumento } from "@/lib/companyTaxId";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { enderecoDe, idCurto } from "@/lib/enderecoCurto";

// Exportados (06/12/2026, MEL-1139): o cabeçalho da empresa nos Arquivos mostra
// a mesma situação, com a mesma bolinha.
export const STATUS_LABEL: Record<CompanyStatus, string> = {
  PROSPECT: "Prospecto",
  ACTIVE: "Ativo",
  INACTIVE: "Inativo",
  CHURNED: "Cancelado",
};

// Cancelado é cadastro que saiu de cena, como o inativo: bolinha cinza, e não
// vermelha (escolha 2A, 08/10/2026 — situação encerrada em neutro).
export const STATUS_COLOR: Record<CompanyStatus, string> = {
  PROSPECT: "var(--c41-warning)",
  ACTIVE: "var(--c41-success)",
  INACTIVE: "var(--c41-fg-muted)",
  CHURNED: "var(--c41-fg-muted)",
};

/** A situação em selo, na faixa de fatos da ficha (Notion 07/12/2026, ponto 26). Cancelada e inativa em neutro, como a bolinha. */
const TOM_DA_SITUACAO: Record<CompanyStatus, TomDoSelo> = {
  PROSPECT: "atencao",
  ACTIVE: "sucesso",
  INACTIVE: "neutro",
  CHURNED: "neutro",
};

type Props = {
  id: string;
  /** O número da empresa no escritório: o id curto (empresa-301) no cabeçalho e o "Editar" pelo endereço curto (10/11/2026). */
  numero?: number;
  name: string;
  tradeName: string | null;
  kind: "PESSOA_JURIDICA" | "PESSOA_FISICA";
  cnpj: string | null;
  cpf: string | null;
  status: CompanyStatus;
  city: string | null;
  stateCode: string | null;
  logoUrl: string | null;
  canEdit: boolean;
  /** Remover a foto é só do administrador (13/10/2026); trocar segue com quem edita. */
  canRemoveLogo?: boolean;
  canRequestHandoff: boolean;
  /** Só administrador exclui (13/10/2026) — o diálogo mostra o que está ligado antes. */
  podeExcluir: boolean;
  /** O regime tributário, como está no cadastro ("Simples Nacional"). */
  regime?: string | null;
  /** O ano de abertura (só da PJ). */
  anoDeAbertura?: number | null;
  /** Os setores que atendem a empresa: os serviços contratados ativos. */
  setores?: { label: string; color: string }[];
  /**
   * A marca "Empresa do escritório" (06/12/2026, MEL-1141). `marcar` só vem para
   * o administrador: a troca mora no "⋯" desde 07/12/2026 (Notion, ponto 26).
   */
  empresaDoEscritorio?: { marcada: boolean; marcar?: (marcar: boolean) => Promise<{ error: string } | null> };
};

export function CompanyHeader({
  id,
  numero,
  name,
  tradeName,
  kind,
  cnpj,
  cpf,
  status,
  city,
  stateCode,
  logoUrl: initialLogoUrl,
  canEdit,
  canRemoveLogo = false,
  canRequestHandoff,
  podeExcluir,
  regime = null,
  anoDeAbertura = null,
  setores = [],
  empresaDoEscritorio,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [logoUrl, setLogoUrl] = useState(initialLogoUrl);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [pendingLogoFile, setPendingLogoFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const location = [city, stateCode].filter(Boolean).join(" — ");
  const router = useRouter();
  const toast = useToast();
  const [doEscritorio, setDoEscritorio] = useState(empresaDoEscritorio?.marcada ?? false);
  const [marcando, iniciarMarca] = useTransition();
  const marcar = empresaDoEscritorio?.marcar;

  // Marcar ou tirar a "Empresa do escritório" (era um interruptor solto num
  // cartão da Visão geral; desde 07/12/2026 é uma ação rara do "⋯", e a marca
  // ligada aparece em selo na faixa de fatos).
  function trocarEmpresaDoEscritorio() {
    if (!marcar) return;
    const novo = !doEscritorio;
    setDoEscritorio(novo);
    iniciarMarca(async () => {
      const r = await marcar(novo);
      if (r) {
        setDoEscritorio(!novo);
        toast.error(r.error);
        return;
      }
      toast.success(novo ? "Marcada como empresa do escritório." : "Tirada a marca de empresa do escritório.");
      router.refresh();
    });
  }

  // Um documento só por cadastro: PJ tem CNPJ, PF tem CPF, e o outro é nulo
  // por construção (ver `normalizarDocumento` em empresas/actions.ts).
  const documento = kind === "PESSOA_FISICA" ? cpf : cnpj;
  const rotuloDoc = rotuloDoDocumento(kind);

  async function copyDocumento() {
    if (!documento) return;
    await navigator.clipboard.writeText(documento);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) setPendingLogoFile(file);
  }

  function resetLogoInput() {
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleLogoCropConfirm(blob: Blob) {
    setPendingLogoFile(null);
    setLogoError(null);
    setUploadingLogo(true);
    try {
      const form = new FormData();
      form.append("logo", blob, `logo.${blob.type.split("/")[1] ?? "jpg"}`);
      const res = await fetch(`/api/empresas/${id}/logo`, { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) setLogoError(data.error ?? "Erro ao enviar foto.");
      else setLogoUrl(data.logoUrl);
    } catch {
      setLogoError("Erro ao enviar foto.");
    } finally {
      setUploadingLogo(false);
      resetLogoInput();
    }
  }

  async function handleLogoRemove() {
    setLogoError(null);
    setUploadingLogo(true);
    try {
      const res = await fetch(`/api/empresas/${id}/logo`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) setLogoError(data.error ?? "Erro ao remover foto.");
      else setLogoUrl(null);
    } catch {
      setLogoError("Erro ao remover foto.");
    } finally {
      setUploadingLogo(false);
    }
  }


  // O logo com a troca e a remoção por cima, à esquerda do título do `PageHeader`.
  const logo = (
    <div className="relative group">
      <AvatarImage src={logoUrl} name={name} size={56} shape="xl" fontSize={20} />

      {canEdit && (
        <>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadingLogo}
            data-dica={logoUrl ? "Trocar foto" : "Adicionar foto"} aria-label={logoUrl ? "Trocar foto" : "Adicionar foto"}
            className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/45 text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity disabled:opacity-100 disabled:cursor-wait"
          >
            <Camera size={16} />
          </button>
          {logoUrl && canRemoveLogo && (
            <button
              type="button"
              onClick={handleLogoRemove}
              disabled={uploadingLogo}
              data-dica="Remover foto" aria-label="Remover foto"
              className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-surface border border-border-strong text-fg-muted hover:text-danger flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
            >
              <X size={11} />
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={handleLogoChange}
          />
        </>
      )}
    </div>
  );

  // No `PageHeader` desde 04/12/2026 (MEL-1068): era um cartão montado à mão,
  // com o título em outro tamanho que o das outras telas. A situação, o id
  // curto, o documento e os contatos foram para a linha de meta.
  //
  // Faixa de fatos desde 07/12/2026 (Notion, ponto 26, opção A, MEL-1203): a
  // situação, o regime, o ano de abertura, a cidade e a "Empresa do escritório"
  // em selos; o id curto logo depois; e os setores que atendem a empresa, no
  // chip de setor. O CNPJ (que copia) mora no subtítulo desde 09/12/2026
  // (MEL-1288), logo abaixo do nome. O e-mail e o telefone foram para a aba
  // Contato do cartão do cadastro, onde continuam abrindo o e-mail e a ligação.
  // O documento que copia sobe para a linha de baixo do nome, ao lado da razão
  // social (09/12/2026, MEL-1288): a faixa de fatos fica com os selos e os
  // setores, e com muitos setores quebrava em duas linhas. Mesma letra da
  // razão social, para a linha não mudar de tamanho no meio.
  const formatado = documento ? formatDocumento(kind, cnpj, cpf) : null;
  const subtitulo =
    tradeName || formatado ? (
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {tradeName && <span className="min-w-0 break-words">{tradeName}</span>}
        {formatado && (
          <>
            <Button
              variant="linkMuted"
              className="text-label tnum"
              onClick={copyDocumento}
              data-dica={`Copiar ${rotuloDoc}`}
              aria-label={`Copiar ${rotuloDoc} ${formatado}`}
            >
              {copied ? <Check size={14} className="text-success-fg" /> : <Copy size={14} />}
              {formatado}
            </Button>
            {/* O "copiado" anunciado ao leitor de tela, como na ficha da pessoa. */}
            <span role="status" className="sr-only">{copied ? `${rotuloDoc} copiado.` : ""}</span>
          </>
        )}
      </span>
    ) : undefined;

  return (
    <>
      <PageHeader
        imagem={logo}
        title={name}
        subtitle={subtitulo}
        meta={
          <>
            <Selo tom={TOM_DA_SITUACAO[status]} icone={<span className="block size-1.5 rounded-full bg-current" />}>
              {STATUS_LABEL[status]}
            </Selo>
            {regime && <Selo tom="neutro">{regime}</Selo>}
            {anoDeAbertura && <Selo tom="neutro">{`Aberta em ${anoDeAbertura}`}</Selo>}
            {location && (
              <Selo tom="neutro" icone={<MapPin />}>
                {location}
              </Selo>
            )}
            {doEscritorio && (
              <Selo tom="marca" icone={<Building2 />} dica="A equipe do escritório é o quadro desta empresa nos Colaboradores do DP.">
                Empresa do escritório
              </Selo>
            )}
            {/* O id curto, discreto, como no Controle interno (10/11/2026, pedido do Kauan). */}
            {numero !== undefined && <span className="text-helper text-fg-muted tnum">{idCurto("empresa", numero)}</span>}
            {setores.length > 0 && (
              <ul aria-label="Setores que atendem a empresa" className="flex flex-wrap items-center gap-1.5">
                {setores.map((s) => (
                  <li key={s.label} className="inline-flex">
                    <SectorChip label={s.label} color={s.color} />
                  </li>
                ))}
              </ul>
            )}
            {logoError && <span role="alert" className="basis-full text-helper text-danger">{logoError}</span>}
          </>
        }
        action={
          // Eram links estilizados à mão (30/09): botão não é link. Com o
          // `flex-wrap`, a fileira quebra no celular em vez de empurrar a
          // última ação para fora da tela (achado do #866 em 375 px, 04/12/2026).
          // O "Excluir" fica no "⋯" desde 06/12/2026 (D1, MEL-1083).
          canRequestHandoff || canEdit || podeExcluir ? (
            <div className="flex flex-wrap items-center gap-2">
              {canRequestHandoff && (
                <Button href={`/transferencias/novo?entityType=COMPANY&entityId=${id}`} variant="secondary" size="sm">
                  <ArrowRightLeft size={14} />
                  Solicitar transferência
                </Button>
              )}
              {canEdit && (
                <Button href={`${enderecoDe("empresa", { id, number: numero })}/editar`} variant="secondary" size="sm">
                  <Pencil size={14} />
                  Editar
                </Button>
              )}
              {podeExcluir && (
                <MaisAcoesDoCadastro
                  tipo="empresa"
                  id={id}
                  nome={name}
                  outros={
                    marcar
                      ? (close) => (
                          <ItemDoMenu
                            icone={<Building2 />}
                            disabled={marcando}
                            onClick={() => {
                              close();
                              trocarEmpresaDoEscritorio();
                            }}
                          >
                            {doEscritorio ? "Tirar a marca de empresa do escritório" : "Marcar como empresa do escritório"}
                          </ItemDoMenu>
                        )
                      : undefined
                  }
                />
              )}
            </div>
          ) : undefined
        }
      />

      <ImageCropModal
        file={pendingLogoFile}
        shape="rect"
        onCancel={() => {
          setPendingLogoFile(null);
          resetLogoInput();
        }}
        onConfirm={handleLogoCropConfirm}
      />
    </>
  );
}

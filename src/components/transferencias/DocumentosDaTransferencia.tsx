"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Download, Eye, FileCheck, FolderOpen, Paperclip, Trash2 } from "lucide-react";
import { EnvioDeArquivos } from "@/components/arquivos/EnvioDeArquivos";
import { IconeDoArquivo } from "@/components/arquivos/IconeDoArquivo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { Modal } from "@/components/ui/Modal";
import { ItemDoMenu } from "@/components/ui/Popover";
import { Selo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/useConfirm";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { anexarDosArquivos, marcarAnexoComoContrato, tirarAnexoDaTransferencia } from "@/app/(app)/transferencias/anexosActions";
import { abreNoNavegador, formatarBytes } from "@/lib/fileSize";
import { formatInstantDateTime } from "@/lib/format";
import type { AnexoNaTela } from "@/lib/transferencias/anexosNaTela";
import { EscolherDosArquivos } from "./EscolherDosArquivos";

const QUANDO: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };

/**
 * Os documentos da transferência aberta (17/12/2026, FUN-1421): o que foi no
 * pedido e o que entrou depois, num lugar só. Quem comenta anexa, do
 * computador ou dos Arquivos da empresa.
 */
export function DocumentosDaTransferencia({
  handoffId,
  anexos,
  podeAnexar,
  contratoExigido,
  empresaId,
  tamanhoMaximo,
}: {
  handoffId: string;
  anexos: AnexoNaTela[];
  podeAnexar: boolean;
  /** O modelo exigiu o contrato de prestação de serviço: o documento dele leva o selo e não sai sem outro no lugar (MEL-1438). */
  contratoExigido: boolean;
  /** A empresa da transferência, com os Arquivos ligados: libera o "Dos Arquivos". */
  empresaId: string | null;
  tamanhoMaximo: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const { dialog, requestConfirm } = useConfirm();
  const [janela, setJanela] = useState<"computador" | "arquivos" | null>(null);
  const [subindo, setSubindo] = useState(false);

  return (
    <Card as="section" aria-labelledby="titulo-documentos" className="p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-documentos" className="text-section font-semibold text-fg">
          Documentos
          {anexos.length > 0 && <span className="ml-2 text-ui font-normal text-fg-muted tabular-nums">{anexos.length}</span>}
        </h2>
        {podeAnexar && (
          <div className="flex flex-wrap items-center gap-2">
            {empresaId && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setJanela("arquivos")}>
                <FolderOpen size={14} aria-hidden /> Dos Arquivos
              </Button>
            )}
            <Button type="button" variant="secondary" size="sm" onClick={() => setJanela("computador")}>
              <Paperclip size={14} aria-hidden /> Anexar
            </Button>
          </div>
        )}
      </div>

      {anexos.length === 0 ? (
        <VazioDeSecao>Nenhum documento anexado.</VazioDeSecao>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border" aria-label="Documentos da transferência">
          {anexos.map((a) => {
            const abre = abreNoNavegador(a.nome);
            const href = `/api/transferencias/anexos/${a.id}`;
            return (
              <li key={a.id} className="flex items-center gap-3 px-3 py-2.5">
                <IconeDoArquivo nome={a.nome} />
                <div className="min-w-0 flex-1">
                  <a
                    href={abre ? `${href}?ver=1` : href}
                    target={abre ? "_blank" : undefined}
                    rel="noreferrer"
                    data-dica={a.nome}
                    aria-label={`${abre ? "Abrir" : "Baixar"} ${a.nome}`}
                    className="block truncate c41-cortavel text-ui font-medium text-fg hover:text-brand transition-colors"
                  >
                    {a.nome}
                  </a>
                  <p className="text-helper text-fg-secondary tabular-nums">
                    {formatarBytes(a.tamanho)} · {a.enviadoPor ?? "Usuário removido"} · {formatInstantDateTime(new Date(a.enviadoEm), QUANDO)}
                  </p>
                </div>
                {contratoExigido && a.contrato && <Selo tom="marca">Contrato</Selo>}
                <MenuDeMaisAcoes fechaAoEscolher rotulo={`Ações do documento ${a.nome}`}>
                  {abre && (
                    <ItemDoMenu icone={<Eye size={14} />} href={`${href}?ver=1`}>
                      Abrir
                    </ItemDoMenu>
                  )}
                  <ItemDoMenu icone={<Download size={14} />} href={href}>
                    Baixar
                  </ItemDoMenu>
                  {contratoExigido && !a.contrato && a.podeTirar && (
                    <ItemDoMenu
                      icone={<FileCheck size={14} />}
                      onClick={async () => {
                        const r = await marcarAnexoComoContrato(a.id);
                        if (!r.ok) return toast.error(r.erro);
                        toast.success("Marcado como contrato de prestação de serviço.");
                        router.refresh();
                      }}
                    >
                      Marcar como contrato
                    </ItemDoMenu>
                  )}
                  {a.podeTirar && (
                    <ItemDoMenu
                      icone={<Trash2 size={14} />}
                      danger
                      onClick={() =>
                        requestConfirm(
                          { title: `Tirar “${a.nome}”?`, description: "O documento sai da transferência e não volta. Se ele veio dos Arquivos, o original continua lá.", confirmLabel: "Tirar", destructive: true },
                          async () => {
                            const r = await tirarAnexoDaTransferencia(a.id);
                            if (!r.ok) throw new Error(r.erro);
                            toast.success("Documento tirado.");
                            router.refresh();
                          }
                        )
                      }
                    >
                      Tirar da transferência
                    </ItemDoMenu>
                  )}
                </MenuDeMaisAcoes>
              </li>
            );
          })}
        </ul>
      )}

      <Modal open={janela === "computador"} onClose={() => !subindo && setJanela(null)} title="Anexar documentos" maxWidth="max-w-lg">
        <EnvioDeArquivos
          url={`/api/transferencias/${handoffId}/anexos`}
          campos={{}}
          tamanhoMaximo={tamanhoMaximo}
          rotuloDoCancelar="Cancelar"
          onEnviando={setSubindo}
          onCancelar={() => setJanela(null)}
          onTerminou={(ids, falhas) => {
            if (ids.length > 0) toast.success(ids.length === 1 ? "Documento anexado." : `${ids.length} documentos anexados.`);
            if (falhas === 0) setJanela(null);
            router.refresh();
          }}
        />
      </Modal>
      {janela === "arquivos" && empresaId && (
        <EscolherDosArquivos
          companyId={empresaId}
          onClose={() => setJanela(null)}
          onEscolher={async (lista) => {
            const r = await anexarDosArquivos(handoffId, lista.map((a) => a.id));
            if (!r.ok) return r.erro;
            setJanela(null);
            toast.success(lista.length === 1 ? "Documento anexado." : `${lista.length} documentos anexados.`);
            router.refresh();
          }}
        />
      )}
      {dialog}
    </Card>
  );
}

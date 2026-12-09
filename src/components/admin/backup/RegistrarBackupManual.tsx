"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { FileDropzone, type ArquivoNaFila } from "@/components/ui/FileDropzone";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Aviso } from "@/components/ui/Aviso";
import { Selo } from "@/components/ui/Selo";
import { FormFooter } from "@/components/ui/FormFooter";
import { useToast } from "@/components/ui/Toast";
import { formatarBytes } from "@/lib/fileSize";
import { formatarNumero, formatInstantDateTime } from "@/lib/format";
import {
  lerJsonDoBackupManual,
  RESULTADOS_INFORMAVEIS,
  ROTULO_DO_RESULTADO,
  TAMANHO_DE_ONDE_GUARDOU,
  type BackupManualLido,
} from "@/lib/backup/manual";
import { registrarBackupManual } from "@/app/(app)/admin/backup/actions";

type Lido = { texto: string; dados: BackupManualLido };

/**
 * "Registrar backup manual" (09/12/2026, FUN-1296, escolha 2.6): a janela em
 * que se escolhe ou arrasta o .json que o backup-manual.ps1 grava ao lado do
 * .sql.gz. Os campos se preenchem sozinhos, a pessoa confere e diz onde a
 * cópia cifrada ficou. Só o texto do .json vai ao servidor, que o lê de novo;
 * o dump nunca sobe.
 */
export function RegistrarBackupManual() {
  const [aberta, setAberta] = useState(false);
  const [fila, setFila] = useState<ArquivoNaFila[]>([]);
  const [lido, setLido] = useState<Lido | null>(null);
  const [erroDoArquivo, setErroDoArquivo] = useState<string | null>(null);
  const [onde, setOnde] = useState("");
  const [resultado, setResultado] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const toast = useToast();

  function fechar() {
    if (pendente) return;
    setAberta(false);
    setFila([]);
    setLido(null);
    setErroDoArquivo(null);
    setOnde("");
    setResultado("");
    setErro(null);
  }

  async function aoEscolher(files: File[]) {
    const file = files[0];
    if (!file) return;
    setErro(null);
    setFila([{ id: `${file.name}-${file.lastModified}`, file, progresso: 100, estado: "concluido" }]);
    const texto = await file.text();
    const r = lerJsonDoBackupManual(texto);
    if (!r.ok) {
      setLido(null);
      setErroDoArquivo(r.erro);
      setFila((f) => f.map((a) => ({ ...a, estado: "erro", erro: r.erro })));
      return;
    }
    setErroDoArquivo(null);
    setLido({ texto, dados: r.dados });
  }

  function registrar(e: React.FormEvent) {
    e.preventDefault();
    if (!lido) return;
    iniciar(async () => {
      const r = await registrarBackupManual(lido.texto, onde, lido.dados.resultado === "desconhecido" ? resultado || null : null);
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      toast.success("Backup manual registrado.");
      fechar();
    });
  }

  const d = lido?.dados;
  const contagens = d ? Object.entries(d.contagens) : [];
  return (
    <>
      <Button type="button" size="sm" variant="secondary" onClick={() => setAberta(true)}>
        <Plus size={14} /> Registrar backup manual
      </Button>
      <Modal open={aberta} onClose={fechar} title="Registrar backup manual" maxWidth="max-w-lg">
        <form onSubmit={registrar} className="flex flex-col gap-4">
          <FileDropzone
            accept=".json"
            maxSizeMb={1}
            arquivos={fila}
            onAdicionar={(files) => void aoEscolher(files)}
            onRemover={() => {
              setFila([]);
              setLido(null);
              setErroDoArquivo(null);
            }}
            desabilitado={pendente}
          />
          {erroDoArquivo && <Aviso>{erroDoArquivo}</Aviso>}
          {d && (
            <dl className="grid grid-cols-1 gap-x-4 gap-y-2 rounded-md border border-border bg-surface-2 p-3 text-ui sm:grid-cols-2">
              <div className="sm:col-span-2">
                <dt className="text-helper text-fg-muted">Arquivo</dt>
                <dd className="break-all font-mono text-fg">{d.arquivo}</dd>
              </div>
              <div>
                <dt className="text-helper text-fg-muted">Feito em</dt>
                <dd className="text-fg">{formatInstantDateTime(d.feitoEm)}</dd>
              </div>
              <div>
                <dt className="text-helper text-fg-muted">Tamanho</dt>
                <dd className="text-fg">{d.tamanho === null ? "Não informado" : formatarBytes(d.tamanho)}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-helper text-fg-muted">SHA-256</dt>
                <dd className="break-all font-mono text-fg">{d.sha256}</dd>
              </div>
              <div>
                <dt className="text-helper text-fg-muted">O script terminou em</dt>
                <dd>
                  <Selo tom={d.resultado === "ok" ? "sucesso" : d.resultado === "desconhecido" ? "neutro" : "atencao"}>{ROTULO_DO_RESULTADO[d.resultado]}</Selo>
                </dd>
              </div>
              <div>
                <dt className="text-helper text-fg-muted">MySQL e última migration</dt>
                <dd className="break-all text-fg">
                  {d.mysqlVersao ?? "—"} · {d.ultimaMigration ?? "—"}
                </dd>
              </div>
              {contagens.length > 0 && (
                <div className="sm:col-span-2">
                  <dt className="text-helper text-fg-muted">Contagens da produção</dt>
                  <dd className="text-fg-secondary">{contagens.map(([t, n]) => `${t} ${formatarNumero(n, 0)}`).join(" · ")}</dd>
                </div>
              )}
            </dl>
          )}
          {d?.resultado === "desconhecido" && (
            <CampoForm label="Em que o script terminou" htmlFor="resultado-do-manual" required helper="Este .json é de antes de o script gravar o resultado. Olhe a última linha da janela do PowerShell.">
              <Select id="resultado-do-manual" value={resultado} onChange={(e) => setResultado(e.target.value)} required>
                <option value="">Escolha…</option>
                {RESULTADOS_INFORMAVEIS.map((r) => (
                  <option key={r} value={r}>
                    {ROTULO_DO_RESULTADO[r]}
                  </option>
                ))}
              </Select>
            </CampoForm>
          )}
          {d && d.resultado !== "ok" && d.resultado !== "desconhecido" && (
            <Aviso tom="atencao">Este backup não terminou em BACKUP OK: registre para o histórico, mas não conte com ele.</Aviso>
          )}
          <CampoForm label="Onde a cópia cifrada ficou" htmlFor="onde-guardou" required helper="Só a descrição, nunca a senha do 7-Zip.">
            <Input id="onde-guardou" value={onde} maxLength={TAMANHO_DE_ONDE_GUARDOU} onChange={(e) => setOnde(e.target.value)} placeholder="Drive da empresa, pasta de backups (7z com senha)" required />
          </CampoForm>
          <FormFooter
            pending={pendente}
            submitLabel="Registrar"
            pendingLabel="Registrando…"
            onCancel={fechar}
            erro={erro ?? undefined}
            submitDisabled={!lido || (lido.dados.resultado === "desconhecido" && !resultado)}
            fixo="modal"
          />
        </form>
      </Modal>
    </>
  );
}

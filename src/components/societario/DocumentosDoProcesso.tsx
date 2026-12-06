"use client";

import { useState, useTransition } from "react";
import { FileText, Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoDeAnexos } from "@/components/pendencias/CampoDeAnexos";
import { formatInstantDateTime } from "@/lib/format";
import { formatarBytes } from "@/lib/fileSize";
import type { DocumentoDoProcesso } from "@/lib/societario/conversa";
import { Aviso } from "@/components/ui/Aviso";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

type RespostaDaAcao = { error: string } | { ok: true; aviso?: string | null };

/**
 * Os documentos do processo — os guardados aqui e os que vieram anexados na
 * conversa — e o formulário de guardar mais. Serve a equipe e o portal: muda a
 * action e a rota de download, que cada lado confere com o próprio escopo.
 */
export function DocumentosDoProcesso({
  processId,
  documentos,
  baseDoDownload,
  acao,
  ladoDeQuemVe,
  dica,
  extras,
}: {
  processId: string;
  documentos: DocumentoDoProcesso[];
  baseDoDownload: string;
  /** Sem ela (a Diretoria lê, 02/12/2026, FUN-962), a lista sem "Adicionar documentos". */
  acao?: (formData: FormData) => Promise<RespostaDaAcao>;
  ladoDeQuemVe: "EQUIPE" | "CLIENTE";
  dica?: string;
  /** Campos a mais no envio — na equipe, o "Guardar também em Arquivos". */
  extras?: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const [pendente, startTransition] = useTransition();

  return (
    <div className="flex flex-col gap-3">
      {/* O "Adicionar documentos" e o bloco de envio ficam acima da lista, como o
          "Lançar horas" das Horas (escolha 5A, 08/10/2026): o novo de um
          sub-registro da ficha abre em cima, e não no fim da lista. */}
      {!acao ? null : aberto ? (
        <form
          key={versao}
          className="flex flex-col gap-4 rounded-md border border-border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const dados = new FormData(e.currentTarget);
            setErro(null);
            setAviso(null);
            startTransition(async () => {
              const r = await acao(dados);
              if ("error" in r) {
                setErro(r.error);
                return;
              }
              setVersao((v) => v + 1);
              setAberto(false);
              if (r.aviso) setAviso(r.aviso);
            });
          }}
        >
          <input type="hidden" name="processId" value={processId} />
          <CampoForm label="Descrição (opcional)" htmlFor={`doc-desc-${processId}`} dica={dica}>
            <Input id={`doc-desc-${processId}`} name="descricao" maxLength={200} placeholder="Ex.: Contrato social registrado" />
          </CampoForm>
          <CampoDeAnexos idBase={`doc-${processId}`} />
          {extras}
          {/* Na caixa de erro do resto da página (07/10/2026) — era texto solto de 12px. */}
          {erro && (
            <Aviso>
              {erro}
            </Aviso>
          )}
          {/* Rodapé no padrão: Cancelar à esquerda do primário, os dois à
              direita — o erro, que ficava espremido na mesma linha, sobe. */}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <Button type="button" size="sm" variant="secondary" disabled={pendente} onClick={() => setAberto(false)}>
              Cancelar
            </Button>
            {/* "Enviar", e não "Guardar" (07/10/2026): o outro lado vê e é
                avisado — e o resto do app não diz "guardar" em lugar nenhum. */}
            <Button type="submit" size="sm" loading={pendente} loadingLabel="Enviando…">
              <Upload size={14} /> Enviar documentos
            </Button>
          </div>
        </form>
      ) : (
        <Button type="button" size="sm" variant="secondary" className="self-start" onClick={() => setAberto(true)}>
          <Upload size={14} /> Adicionar documentos
        </Button>
      )}

      {/* No `Aviso` de atenção (15/10/2026): era texto âmbar solto. */}
      {aviso && <Aviso tom="atencao">{aviso}</Aviso>}

      {documentos.length === 0 ? (
        <VazioDeSecao>Nenhum documento neste processo ainda.</VazioDeSecao>
      ) : (
        <ul className="flex flex-col">
          {documentos.map((d) => (
            <li key={d.id} className="flex flex-wrap items-start gap-x-3 gap-y-0.5 py-2 border-b border-border-soft last:border-0">
              <FileText size={16} className="mt-0.5 shrink-0 text-fg-muted" aria-hidden />
              <div className="flex-1 min-w-48 flex flex-col gap-0.5">
                <a href={`${baseDoDownload}/${d.id}`} className="text-ui text-brand hover:underline break-all">
                  {d.fileName}
                </a>
                {d.descricao && <span className="text-fs-2 text-fg break-words">{d.descricao}</span>}
                <span className="text-micro text-fg-muted">
                  {d.lado === ladoDeQuemVe ? d.enviadoPor : `${d.enviadoPor} · ${d.lado === "EQUIPE" ? "equipe" : "cliente"}`} ·{" "}
                  {formatInstantDateTime(d.enviadoEm)} · {formatarBytes(d.sizeBytes)}
                  {d.naConversa && " · na conversa"}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

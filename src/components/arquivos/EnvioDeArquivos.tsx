"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import { FileDropzone, peneirarArquivos, type ArquivoNaFila } from "@/components/ui/FileDropzone";
import { Button } from "@/components/ui/Button";
import { uploadComProgresso } from "@/lib/uploadComProgresso";
import { ACCEPT_DO_DRIVE, TAMANHO_MAXIMO_NO_DISCO } from "@/lib/drive/tipoDoArquivo";

type Props = {
  /** Rota que recebe um arquivo por vez. */
  url: string;
  /** Campos que vão junto de cada arquivo (a pasta, a empresa). */
  campos: Record<string, string>;
  /** Chamado quando a fila termina, com os ids do que entrou e quantos falharam. */
  onTerminou: (ids: string[], falhas: number) => void;
  onCancelar?: () => void;
  /** O nome do botão de sair: "Fechar" na seção aberta na tela, "Cancelar" na janela. */
  rotuloDoCancelar?: string;
  /** Avisa quando a fila começa e termina: a janela não fecha no meio do envio. */
  onEnviando?: (enviando: boolean) => void;
  /** Frase de apoio acima da área ("Vai para Enviados pelo cliente."). */
  dica?: string;
  /**
   * O limite por arquivo, em bytes. Padrão: 10 MB. Os Arquivos passam o do
   * servidor (`tamanhoMaximoNoDrive`), que é 100 MB com o bucket.
   */
  tamanhoMaximo?: number;
  /**
   * Os arquivos que a pessoa soltou na lista (18/12/2026, MEL-1477, G1): passam
   * pela mesma conferência da área e já começam a subir ao abrir.
   */
  soltos?: readonly File[];
};

const fila = (files: readonly File[]): ArquivoNaFila[] => files.map((file) => ({ id: crypto.randomUUID(), file, progresso: 0, estado: "pendente" as const }));

/**
 * Envio de vários arquivos para os Arquivos, um por vez com progresso — o
 * mesmo desenho do DocumentsSection: em paralelo as barras andariam juntas sem
 * dizer qual arquivo está onde. Com falha, a fila fica mostrando qual deu erro,
 * e enviar de novo pula os que já entraram.
 */
export function EnvioDeArquivos({ url, campos, onTerminou, onCancelar, rotuloDoCancelar = "Fechar", onEnviando, dica, tamanhoMaximo = TAMANHO_MAXIMO_NO_DISCO, soltos }: Props) {
  const maxSizeMb = Math.floor(tamanhoMaximo / (1024 * 1024));
  // Os soltos na lista entram já conferidos; o recusado fica com o motivo, como na área.
  const [inicio] = useState(() => (soltos ? peneirarArquivos(soltos, ACCEPT_DO_DRIVE, maxSizeMb) : null));
  const [arquivos, setFila] = useState<ArquivoNaFila[]>(() => fila(inicio?.aceitos ?? []));
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function atualizar(id: string, mudanca: Partial<ArquivoNaFila>) {
    setFila((prev) => prev.map((a) => (a.id === id ? { ...a, ...mudanca } : a)));
  }

  async function enviar() {
    if (arquivos.length === 0) return;
    setErro(null);
    setEnviando(true);
    onEnviando?.(true);
    const ids: string[] = [];
    let falhas = 0;
    // O mesmo lote para os arquivos enviados juntos: a regra da pasta resume o lote numa linha só (FUN-1335).
    const lote = crypto.randomUUID();
    for (const item of arquivos) {
      if (item.estado === "concluido") continue;
      atualizar(item.id, { estado: "enviando", progresso: 0, erro: undefined });
      const form = new FormData();
      for (const [k, v] of Object.entries(campos)) form.set(k, v);
      form.set("lote", lote);
      // A "Data de modificação" da lista (MEL-1418): a do arquivo no computador.
      form.set("modificadoEm", String(item.file.lastModified));
      form.set("arquivo", item.file);
      const r = await uploadComProgresso(url, form, (pct) => atualizar(item.id, { progresso: pct }));
      if (r.ok) {
        atualizar(item.id, { estado: "concluido", progresso: 100 });
        const id = (r.body as { id?: unknown } | null)?.id;
        if (typeof id === "string") ids.push(id);
      } else {
        falhas++;
        atualizar(item.id, { estado: "erro", erro: r.erro });
      }
    }
    setEnviando(false);
    onEnviando?.(false);
    if (falhas === 0) setFila([]);
    else setErro(falhas === 1 ? "Um arquivo não foi enviado: veja o erro na lista." : `${falhas} arquivos não foram enviados: veja os erros na lista.`);
    onTerminou(ids, falhas);
  }

  const pendentes = arquivos.filter((a) => a.estado !== "concluido").length;

  // Soltou na lista: sobe ao abrir, sem pedir o segundo clique (uma vez só).
  const comecou = useRef(false);
  useEffect(() => {
    if (comecou.current || !inicio?.aceitos.length) return;
    comecou.current = true;
    void enviar();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só na abertura, com a fila que veio solta
  }, []);

  return (
    <div className="flex flex-col gap-3">
      {dica && <p className="text-fs-3 text-fg-secondary">{dica}</p>}
      <FileDropzone
        accept={ACCEPT_DO_DRIVE}
        maxSizeMb={maxSizeMb}
        multiple
        arquivos={arquivos}
        desabilitado={enviando}
        onAdicionar={(files) => setFila((prev) => [...prev, ...fila(files)])}
        onRemover={(id) => setFila((prev) => prev.filter((a) => a.id !== id))}
      />
      {inicio && inicio.problemas.length > 0 && (
        <ul className="flex flex-col gap-1" role="alert">
          {inicio.problemas.map((r) => (
            <li key={r} className="flex items-start gap-1.5 text-helper text-danger">
              <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden />
              {r}
            </li>
          ))}
        </ul>
      )}
      {erro && <p className="text-fs-3 text-danger" role="alert">{erro}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {onCancelar && (
          <Button type="button" variant="secondary" size="sm" onClick={onCancelar} disabled={enviando}>
            {rotuloDoCancelar}
          </Button>
        )}
        <Button type="button" size="sm" onClick={enviar} disabled={pendentes === 0} loading={enviando} loadingLabel="Enviando…">
          {pendentes > 1 ? `Enviar ${pendentes} arquivos` : "Enviar"}
        </Button>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { FileDropzone, type ArquivoNaFila } from "@/components/ui/FileDropzone";
import { FormFooter } from "@/components/ui/FormFooter";
import { Aviso } from "@/components/ui/Aviso";
import { uploadComProgresso } from "@/lib/uploadComProgresso";
import { formatarNumero } from "@/lib/format";
import { acceptDoTipo, competenciaBR, MB_POR_ARQUIVO, ROTULO_DO_TIPO, TIPOS_DA_IMPORTACAO, type TipoDaImportacao } from "@/lib/contabil/dominio/regras";

type Resultado = { tipo: TipoDaImportacao; linhasLidas: number; ignoradas: number; substituiu: boolean };

const DESCRICAO_DO_TIPO: Record<TipoDaImportacao, string> = {
  balancete: "PDF, Excel (.xlsx, .xls), CSV ou TXT",
  razao: "PDF, Excel (.xlsx, .xls) ou TXT",
};

/**
 * A importação do balancete ou do razão exportado da Domínio (18/12/2026, FUN-1463), numa janela
 * aberta pelo botão do cabeçalho. Um arquivo por vez, com progresso; a leitura acontece no servidor
 * e volta com quantas linhas entraram e quantas ficaram de fora (o motivo de cada uma fica na tela,
 * em "Linhas não lidas").
 */
export function ImportarDaDominio({ empresaId, competencia }: { empresaId: string; competencia: string }) {
  const [aberta, setAberta] = useState(false);
  const [tipo, setTipo] = useState<TipoDaImportacao>("balancete");
  const [fila, setFila] = useState<ArquivoNaFila[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const router = useRouter();

  function fechar() {
    if (enviando) return;
    setAberta(false);
    setFila([]);
    setErro(null);
    setResultado(null);
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const item = fila[0];
    if (!item) return;
    setEnviando(true);
    setErro(null);
    setResultado(null);
    setFila((f) => f.map((a) => ({ ...a, estado: "enviando" as const, progresso: 0, erro: undefined })));
    const form = new FormData();
    form.set("empresa", empresaId);
    form.set("competencia", competencia);
    form.set("tipo", tipo);
    form.set("arquivo", item.file);
    const r = await uploadComProgresso("/api/contabil/balancete-razao", form, (pct) => setFila((f) => f.map((a) => ({ ...a, progresso: pct }))));
    setEnviando(false);
    if (!r.ok) {
      setErro(r.erro);
      setFila((f) => f.map((a) => ({ ...a, estado: "erro" as const, erro: r.erro })));
      return;
    }
    const corpo = r.body as Partial<Resultado> | null;
    setFila([]);
    setResultado({ tipo, linhasLidas: Number(corpo?.linhasLidas ?? 0), ignoradas: Number(corpo?.ignoradas ?? 0), substituiu: Boolean(corpo?.substituiu) });
    router.refresh();
  }

  const unidade = (r: Resultado) => (r.tipo === "balancete" ? (r.linhasLidas === 1 ? "conta" : "contas") : r.linhasLidas === 1 ? "lançamento" : "lançamentos");

  return (
    <>
      <Button type="button" onClick={() => setAberta(true)}>
        <Upload size={16} aria-hidden />
        Importar da Domínio
      </Button>
      <Modal open={aberta} onClose={fechar} title={`Importar da Domínio · ${competenciaBR(competencia)}`} maxWidth="max-w-lg">
        <form onSubmit={enviar} className="flex flex-col gap-4">
          <RadioGroup<TipoDaImportacao>
            legenda="O que é o arquivo"
            valor={tipo}
            onChange={(v) => {
              setTipo(v);
              setFila([]);
              setErro(null);
            }}
            colunas="sm:grid-cols-2"
            disabled={enviando}
            opcoes={TIPOS_DA_IMPORTACAO.map((t) => ({ valor: t, rotulo: ROTULO_DO_TIPO[t], descricao: DESCRICAO_DO_TIPO[t] }))}
          />
          <FileDropzone
            accept={acceptDoTipo(tipo)}
            maxSizeMb={MB_POR_ARQUIVO}
            arquivos={fila}
            desabilitado={enviando}
            onAdicionar={(files) => {
              setResultado(null);
              setErro(null);
              setFila(files.slice(0, 1).map((file) => ({ id: crypto.randomUUID(), file, progresso: 0, estado: "pendente" as const })));
            }}
            onRemover={() => setFila([])}
          />
          <Aviso tom="info">Importar de novo a mesma competência substitui o {ROTULO_DO_TIPO[tipo].toLowerCase()} que estava. A Domínio continua sendo o livro oficial.</Aviso>
          {resultado && (
            <Aviso tom={resultado.ignoradas ? "atencao" : "sucesso"}>
              {ROTULO_DO_TIPO[resultado.tipo]} {resultado.substituiu ? "substituído" : "importado"}: {formatarNumero(resultado.linhasLidas, 0)} {unidade(resultado)}.
              {resultado.ignoradas > 0 && ` ${formatarNumero(resultado.ignoradas, 0)} ${resultado.ignoradas === 1 ? "linha ficou" : "linhas ficaram"} de fora; o motivo está em “Linhas não lidas”.`}
            </Aviso>
          )}
          <FormFooter
            pending={enviando}
            submitLabel={`Importar ${ROTULO_DO_TIPO[tipo].toLowerCase()}`}
            pendingLabel="Lendo…"
            cancelLabel={resultado ? "Fechar" : "Cancelar"}
            onCancel={fechar}
            submitDisabled={fila.length === 0}
            erro={erro ?? undefined}
          />
        </form>
      </Modal>
    </>
  );
}

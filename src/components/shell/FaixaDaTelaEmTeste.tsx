"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { FlaskConical, MessageSquare } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { FileDropzone, type ArquivoNaFila } from "@/components/ui/FileDropzone";
import { FormFooter } from "@/components/ui/FormFooter";
import { Modal } from "@/components/ui/Modal";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Textarea } from "@/components/ui/Textarea";
import { useToast } from "@/components/ui/Toast";
import { useTelaEmTeste, type TelaEmManutencaoNoMenu } from "@/components/shell/TelasEmManutencao";
import {
  FORMATOS_DA_IMAGEM_DO_RETORNO,
  IMAGEM_MAXIMA_DO_RETORNO_MB,
  TEXTO_MAXIMO_DO_RETORNO,
  TIPOS_DE_RETORNO,
  type TipoDeRetorno,
} from "@/lib/manutencao/retorno";
import { mandarRetornoDaTela } from "@/app/(app)/manutencao/retorno-actions";

// A faixa da tela em teste (04/12/2026, FUN-1038, alternativa A escolhida pelo
// Kauan): no alto de qualquer página de uma tela em teste, para todos que a
// abrem — "Tela em teste. Pode usar normalmente." com o aviso da Tech e o
// "Contar o que achou", que vira item no Controle interno.
//
// Mora no layout (dentro do `ProvedorDaManutencao`), e não em cada página: a
// tela em teste é qualquer tela do catálogo, pelo endereço (`telaDoCaminho`,
// como o menu).

export function FaixaDaTelaEmTeste() {
  const caminho = usePathname();
  const tela = useTelaEmTeste(caminho);
  const [aberta, setAberta] = useState(false);
  if (!tela) return null;

  return (
    <div className="mx-auto max-w-[1440px] px-6 pt-4">
      <Aviso
        tom="teste"
        icone={<FlaskConical className="text-teste" />}
        className="[&>span:first-child]:mt-0 [&>span:first-child]:self-center"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="min-w-0 flex-1 basis-64 break-words">
            <span className="font-semibold">Tela em teste.</span> Pode usar normalmente.
            {tela.motivo && <span className="text-fg-secondary"> {tela.motivo}</span>}
          </p>
          <Button variant="secondary" size="sm" onClick={() => setAberta(true)}>
            <MessageSquare size={14} aria-hidden /> Contar o que achou
          </Button>
        </div>
      </Aviso>
      <Modal open={aberta} onClose={() => setAberta(false)} title={`O que achou de ${tela.nome}?`} maxWidth="max-w-lg">
        {/* Remonta a cada abertura: a janela começa vazia. */}
        {aberta && <JanelaDoRetorno tela={tela} caminho={caminho} onFechar={() => setAberta(false)} />}
      </Modal>
    </div>
  );
}

const OPCOES = (Object.keys(TIPOS_DE_RETORNO) as TipoDeRetorno[]).map((key) => ({ key, label: TIPOS_DE_RETORNO[key].rotulo }));

function JanelaDoRetorno({ tela, caminho, onFechar }: { tela: TelaEmManutencaoNoMenu; caminho: string; onFechar: () => void }) {
  const id = useId();
  const toast = useToast();
  const [tipo, setTipo] = useState<TipoDeRetorno>("problema");
  const [texto, setTexto] = useState("");
  const [fila, setFila] = useState<ArquivoNaFila[]>([]);

  // A miniatura é um endereço local do navegador: sai com a imagem e ao fechar.
  const filaAtual = useRef<ArquivoNaFila[]>([]);
  useEffect(() => {
    filaAtual.current = fila;
  }, [fila]);
  useEffect(() => () => filaAtual.current.forEach((a) => a.miniatura && URL.revokeObjectURL(a.miniatura)), []);

  function adicionar(files: File[]) {
    const file = files[0];
    if (!file) return;
    setFila((atual) => {
      atual.forEach((a) => a.miniatura && URL.revokeObjectURL(a.miniatura));
      return [{ id: crypto.randomUUID(), file, progresso: 0, estado: "pendente", miniatura: URL.createObjectURL(file) }];
    });
  }
  function remover(idDoArquivo: string) {
    setFila((atual) => {
      atual.filter((a) => a.id === idDoArquivo).forEach((a) => a.miniatura && URL.revokeObjectURL(a.miniatura));
      return atual.filter((a) => a.id !== idDoArquivo);
    });
  }

  const [estado, enviar, enviando] = useActionState<{ error: string } | null, FormData>(async () => {
    const form = new FormData();
    form.set("tipo", tipo);
    form.set("texto", texto);
    // O endereço inteiro, com a busca (filtro, página): é onde a pessoa estava.
    form.set("endereco", `${caminho}${window.location.search}`);
    if (fila[0]) form.set("imagem", fila[0].file);
    const r = await mandarRetornoDaTela(form);
    if ("error" in r) return { error: r.error };
    toast.success(`Retorno enviado à Tech · ${r.idCurto}`);
    if (r.aviso) toast.show(r.aviso, "info");
    onFechar();
    return null;
  }, null);

  const problema = tipo === "problema";

  return (
    <form action={enviar} className="space-y-4">
      <SegmentedControl
        label="Tipo do retorno"
        items={OPCOES}
        active={tipo}
        onChange={setTipo}
        tone="brand"
        larguraCheia
        tocavel
      />
      <CampoForm
        label={problema ? "O que aconteceu" : "O que você sugere"}
        htmlFor={`${id}-texto`}
        required
        acao={<span className="tabular-nums">{texto.length}/{TEXTO_MAXIMO_DO_RETORNO}</span>}
      >
        <Textarea
          id={`${id}-texto`}
          rows={4}
          required
          maxLength={TEXTO_MAXIMO_DO_RETORNO}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder={problema ? "Ex.: fechei novembro e o saldo ficou acima do extrato." : "Ex.: mostrar qual regra casou o lançamento."}
        />
      </CampoForm>
      <div role="group" aria-labelledby={`${id}-imagem`} className="flex flex-col gap-1.5">
        <span id={`${id}-imagem`} className="text-label font-medium text-fg">
          Imagem da tela <span className="font-normal text-fg-muted">(opcional)</span>
        </span>
        <FileDropzone
          accept={FORMATOS_DA_IMAGEM_DO_RETORNO}
          maxSizeMb={IMAGEM_MAXIMA_DO_RETORNO_MB}
          arquivos={fila}
          onAdicionar={adicionar}
          onRemover={remover}
          desabilitado={enviando}
          colarNaPagina
        />
      </div>
      <FormFooter
        pending={enviando}
        onCancel={onFechar}
        erro={estado?.error}
        nota={`Vai para a Tech com a tela (${tela.nome}), o endereço e o seu nome.`}
        submitLabel="Enviar"
        pendingLabel="Enviando…"
        submitDisabled={!texto.trim()}
      />
    </form>
  );
}

"use client";

import { useRef, useState } from "react";
import { Camera, LoaderCircle } from "lucide-react";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { ImageCropModal } from "@/components/shared/ImageCropModal";

type Props = {
  src: string | null;
  /** O nome de quem (ou do quê) é a foto: as iniciais quando não há foto, e o texto do botão. */
  nome: string;
  /** A logo de empresa é quadrada; a foto de pessoa, redonda. */
  quadrada?: boolean;
  /** "Trocar foto", "Trocar logo". */
  rotulo: string;
  /** Envia o recorte. Devolve a mensagem de erro, ou null quando deu certo. */
  enviar: (recorte: Blob) => Promise<string | null>;
  /** Sem permissão de trocar: só a foto, sem a câmera. */
  somenteLeitura?: boolean;
  /** Tira a foto (a logo da empresa). Devolve a mensagem de erro, ou null. Só aparece com foto. */
  remover?: () => Promise<string | null>;
};

/**
 * A foto grande da capa de perfil, com o botão de câmera no canto (P4 · A1,
 * 02/12/2026): trocar a foto é um clique — a câmera abre a escolha do arquivo,
 * e o recorte abre em seguida (o `ImageCropModal` de sempre).
 */
export function FotoComCamera({ src, nome, quadrada = false, rotulo, enviar, somenteLeitura = false, remover }: Props) {
  const entrada = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function limpar() {
    if (entrada.current) entrada.current.value = "";
  }

  async function confirmar(recorte: Blob) {
    setArquivo(null);
    setEnviando(true);
    setErro(null);
    try {
      setErro(await enviar(recorte));
    } finally {
      setEnviando(false);
      limpar();
    }
  }

  async function tirar() {
    if (!remover) return;
    setEnviando(true);
    setErro(null);
    try {
      setErro(await remover());
    } finally {
      setEnviando(false);
    }
  }

  const forma = quadrada ? "rounded-xl" : "rounded-full";

  return (
    <div className="flex flex-col items-start gap-1.5">
      <div className="relative w-max">
        {/* O aro branco por fora da foto (fundo do cartão), para ela soltar da faixa. */}
        <div className={`${forma} bg-surface p-1 shadow-md`}>
          <AvatarImage src={src} name={nome} size={112} shape={quadrada ? "xl" : "circle"} bordered={false} fontSize={38} />
        </div>
        {!somenteLeitura && (
          <button
            type="button"
            onClick={() => entrada.current?.click()}
            disabled={enviando}
            aria-label={enviando ? "Enviando a foto" : rotulo}
            title={rotulo}
            className="absolute -bottom-0.5 -right-0.5 inline-flex size-9 items-center justify-center rounded-full border-[3px] border-surface bg-brand text-on-brand shadow-sm transition-colors hover:bg-brand-hover disabled:opacity-[var(--c41-disabled-op)]"
          >
            {enviando ? <LoaderCircle size={15} className="animate-spin" aria-hidden /> : <Camera size={15} aria-hidden />}
          </button>
        )}
      </div>
      {remover && src && !somenteLeitura && (
        <button
          type="button"
          onClick={tirar}
          disabled={enviando}
          className="ml-1 text-fs-2 font-medium text-fg-muted underline-offset-2 hover:text-danger hover:underline disabled:opacity-[var(--c41-disabled-op)]"
        >
          Remover
        </button>
      )}
      {erro && (
        <p role="alert" className="max-w-[200px] text-fs-2 text-danger">
          {erro}
        </p>
      )}
      {!somenteLeitura && (
        <>
          <input
            ref={entrada}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            aria-label={rotulo}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setArquivo(f);
            }}
          />
          <ImageCropModal
            file={arquivo}
            shape={quadrada ? "rect" : "round"}
            onCancel={() => {
              setArquivo(null);
              limpar();
            }}
            onConfirm={confirmar}
          />
        </>
      )}
    </div>
  );
}

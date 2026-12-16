"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { Aviso } from "@/components/ui/Aviso";
import { useConfirm } from "@/components/ui/useConfirm";

/** A importação em segundo plano: a página se atualiza sozinha até a prévia ou o fim. */
export function ImportacaoRodando({
  gravando,
  naFila,
  empresas,
  criados,
  erro,
  descartar,
}: {
  gravando: boolean;
  /** Cadastrando empresas (FUN-1388): quantas ainda faltam. Nulo fora dessa etapa. */
  naFila: number | null;
  empresas: number;
  criados: number;
  erro: string | null;
  descartar?: () => Promise<{ error: string } | null>;
}) {
  const router = useRouter();
  const { dialog, requestConfirm } = useConfirm();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [router]);

  return (
    <>
      <SecaoDaTela
        id="importacao-rodando"
        titulo={naFila !== null ? "Cadastrando as empresas" : gravando ? "Gravando os contatos" : "Lendo o Acessórias"}
        descricao="Pode sair desta página: o trabalho continua, e ela mostra onde está quando você voltar."
        acao={
          descartar && (
            <Button
              variant="secondary"
              onClick={() => requestConfirm({ title: "Parar a leitura?", description: "Nada foi gravado nos Contatos. Você pode começar de novo depois.", confirmLabel: "Parar", destructive: true }, descartar)}
            >
              Parar
            </Button>
          )
        }
      >
        <p role="status" className="flex items-center gap-2 text-body text-fg">
          <LoaderCircle size={16} aria-hidden className="animate-spin text-brand motion-reduce:animate-none" />
          {naFila !== null
            ? `${naFila} ${naFila === 1 ? "empresa ainda na fila" : "empresas ainda na fila"}. A prévia volta no fim, com os contatos delas.`
            : gravando ? `${criados} ${criados === 1 ? "contato novo gravado" : "contatos novos gravados"} até agora` : `${empresas} ${empresas === 1 ? "empresa lida" : "empresas lidas"} até agora`}
        </p>
        {erro && <Aviso tom="atencao">O Acessórias não respondeu na última vez ({erro}). O Connect tenta de novo em até um minuto.</Aviso>}
      </SecaoDaTela>
      {dialog}
    </>
  );
}

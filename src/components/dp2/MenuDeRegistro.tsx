"use client";

import { useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Popover, ItemDoMenu } from "@/components/ui/Popover";
import { JanelaDeAcaoDoDp2 } from "@/components/dp2/JanelaDeAcaoDoDp2";
import type { AcaoDoDp2 } from "@/components/dp2/Formulario";

/** Um tipo do "+ Registrar ▾": a janela dele, ou o motivo de não abrir agora. */
export type TipoDeRegistro = {
  chave: string;
  rotulo: string;
  titulo: string;
  acao: AcaoDoDp2;
  rotuloDoBotao: string;
  campos: React.ReactNode;
  apoio?: string;
  /** Só pelo "Também em…" (BUG-1273): a janela abre com os campos desabilitados e o motivo. */
  bloqueado?: string;
  /** Sem como registrar agora ("Nenhum estagiário ativo"): o item aparece apagado, com o motivo. */
  indisponivel?: string;
  confirmar?: { titulo: string; texto: string; rotulo: string };
};

/**
 * O "+ Registrar ▾" das Ocorrências (09/12/2026, MEL-1280, escolha O1 da
 * página de opções do DP): um botão com os tipos de registro, cada um abrindo a
 * janela do seu tipo. `inicial` abre um tipo de entrada, quando se chega pelo
 * "⋯ › Registrar ocorrência" da linha do colaborador.
 */
export function MenuDeRegistro({ tipos, inicial, rotulo = "Registrar" }: { tipos: TipoDeRegistro[]; inicial?: string; rotulo?: string }) {
  const [aberto, setAberto] = useState<string | null>(inicial && tipos.some((t) => t.chave === inicial && !t.indisponivel) ? inicial : null);
  const tipo = tipos.find((t) => t.chave === aberto) ?? null;
  return (
    <>
      <Popover
        align="right"
        width={260}
        aria-label="Tipos de registro"
        trigger={({ open, toggle }) => (
          <Button type="button" size="sm" onClick={toggle} aria-expanded={open}>
            <Plus size={14} aria-hidden="true" />
            {rotulo}
            <ChevronDown size={14} aria-hidden="true" />
          </Button>
        )}
      >
        {({ close }) => (
          <>
            {tipos.map((t) => (
              <ItemDoMenu
                key={t.chave}
                disabled={!!t.indisponivel}
                descricao={t.indisponivel}
                onClick={() => {
                  close();
                  setAberto(t.chave);
                }}
              >
                {t.rotulo}
              </ItemDoMenu>
            ))}
          </>
        )}
      </Popover>
      {tipo && (
        <JanelaDeAcaoDoDp2
          key={tipo.chave}
          acao={tipo.acao}
          titulo={tipo.titulo}
          apoio={tipo.apoio}
          rotulo={tipo.rotuloDoBotao}
          aberta
          aoFechar={() => setAberto(null)}
          bloqueado={tipo.bloqueado}
          confirmar={tipo.confirmar}
        >
          {tipo.campos}
        </JanelaDeAcaoDoDp2>
      )}
    </>
  );
}

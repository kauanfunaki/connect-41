"use client";

import { useState } from "react";
import { FolderOpen, X } from "lucide-react";
import { IconeDoArquivo } from "@/components/arquivos/IconeDoArquivo";
import { CampoDeAnexos } from "@/components/pendencias/CampoDeAnexos";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { IconButton } from "@/components/ui/IconButton";
import { ACCEPT_DO_DRIVE } from "@/lib/drive/tipoDoArquivo";
import { MAXIMO_DE_ANEXOS_DA_TRANSFERENCIA, TOTAL_NO_PEDIDO_MB, type ArquivoEscolhido } from "@/lib/transferencias/anexosNaTela";
import { EscolherDosArquivos } from "./EscolherDosArquivos";

const TOTAL = TOTAL_NO_PEDIDO_MB * 1024 * 1024;
const REGRAS = { accept: ACCEPT_DO_DRIVE, maxBytes: TOTAL, maximo: MAXIMO_DE_ANEXOS_DA_TRANSFERENCIA, maxTotal: TOTAL };

/**
 * Os documentos da nova transferência (17/12/2026, FUN-1421), no passo
 * "Detalhes do pedido". Fica montado nos outros passos, escondido: o campo de
 * arquivo do navegador perde a escolha quando sai da tela.
 */
export function DocumentosDoPedido({
  visivel,
  empresaId,
  escolhidos,
  onEscolhidos,
  onDoComputador,
  erro,
}: {
  visivel: boolean;
  /** Com empresa, dá para trazer o que já está nos Arquivos dela. */
  empresaId: string | null;
  escolhidos: ArquivoEscolhido[];
  onEscolhidos: (lista: ArquivoEscolhido[]) => void;
  onDoComputador: (nomes: string[]) => void;
  erro?: string;
}) {
  const [aberta, setAberta] = useState(false);
  return (
    <div className={visivel ? "" : "hidden"}>
      <CampoForm label="Documentos" htmlFor="documentos-0" helper="Opcional. Depois de enviada, dá para anexar mais na própria transferência." error={erro}>
        <div className="flex flex-col gap-2">
          <CampoDeAnexos idBase="documentos" regras={REGRAS} aoMudar={(lista) => onDoComputador(lista.map((f) => f.name))} />
          {empresaId && (
            <Button type="button" variant="secondary" size="sm" className="self-start" onClick={() => setAberta(true)}>
              <FolderOpen size={14} aria-hidden /> Escolher dos Arquivos da empresa
            </Button>
          )}
          {escolhidos.length > 0 && (
            <ul className="flex flex-col gap-1.5" aria-label="Escolhidos nos Arquivos">
              {escolhidos.map((a) => (
                <li key={a.id} className="flex items-center gap-3 rounded-lg border border-border bg-surface py-1.5 pl-3 pr-1.5">
                  <input type="hidden" name="arquivoIds" value={a.id} />
                  <IconeDoArquivo nome={a.nome} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate c41-cortavel text-ui text-fg">{a.nome}</span>
                    <span className="block truncate text-helper text-fg-muted">Dos Arquivos · {a.pasta}</span>
                  </span>
                  <IconButton title={`Tirar ${a.nome}`} size="sm" onClick={() => onEscolhidos(escolhidos.filter((x) => x.id !== a.id))}>
                    <X size={14} />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CampoForm>
      {aberta && empresaId && (
        <EscolherDosArquivos
          companyId={empresaId}
          jaEscolhidos={escolhidos.map((a) => a.id)}
          onClose={() => setAberta(false)}
          onEscolher={(lista) => {
            onEscolhidos([...escolhidos, ...lista]);
            setAberta(false);
          }}
        />
      )}
    </div>
  );
}

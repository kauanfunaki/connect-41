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
const REGRAS = { accept: ACCEPT_DO_DRIVE, maxBytes: TOTAL, maximo: MAXIMO_DE_ANEXOS_DA_TRANSFERENCIA };

/** O que a nova transferência guarda de cada campo: os do computador (o arquivo mora no campo) e os dos Arquivos. */
export type Anexados = { doComputador: { name: string; size: number }[]; dosArquivos: ArquivoEscolhido[] };
export const SEM_ANEXOS: Anexados = { doComputador: [], dosArquivos: [] };
export const nomesDosAnexados = (a: Anexados) => [...a.doComputador.map((f) => f.name), ...a.dosArquivos.map((f) => f.nome)];
const somaDosBytes = (a: Anexados) => a.doComputador.reduce((n, f) => n + f.size, 0);

/** Os dois campos: `contrato` é o obrigatório de alguns modelos (17/12/2026, MEL-1438). */
const CAMPO = {
  documentos: { arquivos: "anexos", ids: "arquivoIds", rotulo: "Documentos", ajuda: "Opcional. Depois de enviada, dá para anexar mais na própria transferência." },
  contrato: { arquivos: "contrato", ids: "contratoArquivoIds", rotulo: "Contrato de prestação de serviço", ajuda: "Este modelo só é enviado com o contrato anexado." },
} as const;

/**
 * Os documentos da nova transferência (17/12/2026, FUN-1421), no passo
 * "Detalhes do pedido". Fica montado nos outros passos, escondido: o campo de
 * arquivo do navegador perde a escolha quando sai da tela.
 */
export function DocumentosDoPedido({
  campo = "documentos",
  visivel,
  empresaId,
  valor,
  onChange,
  outro = SEM_ANEXOS,
  erro,
}: {
  campo?: keyof typeof CAMPO;
  visivel: boolean;
  /** Com empresa, dá para trazer o que já está nos Arquivos dela. */
  empresaId: string | null;
  valor: Anexados;
  onChange: (mudar: (atual: Anexados) => Anexados) => void;
  /** O que está no outro campo: os dois vão no mesmo pedido e dividem o limite. */
  outro?: Anexados;
  erro?: string;
}) {
  const [aberta, setAberta] = useState(false);
  const c = CAMPO[campo];
  const escolhidos = valor.dosArquivos;
  const onEscolhidos = (dosArquivos: ArquivoEscolhido[]) => onChange((a) => ({ ...a, dosArquivos }));
  return (
    <div className={visivel ? "" : "hidden"}>
      <CampoForm label={c.rotulo} htmlFor={`${campo}-0`} helper={c.ajuda} error={erro} required={campo === "contrato"}>
        <div className="flex flex-col gap-2">
          <CampoDeAnexos
            idBase={campo}
            nome={c.arquivos}
            regras={{ ...REGRAS, maxTotal: Math.max(0, TOTAL - somaDosBytes(outro)) }}
            aoMudar={(lista) => onChange((a) => ({ ...a, doComputador: lista.map((f) => ({ name: f.name, size: f.size })) }))}
          />
          {empresaId && (
            <Button type="button" variant="secondary" size="sm" className="self-start" onClick={() => setAberta(true)}>
              <FolderOpen size={14} aria-hidden /> Escolher dos Arquivos da empresa
            </Button>
          )}
          {escolhidos.length > 0 && (
            <ul className="flex flex-col gap-1.5" aria-label={`${c.rotulo}: escolhidos nos Arquivos`}>
              {escolhidos.map((a) => (
                <li key={a.id} className="flex items-center gap-3 rounded-lg border border-border bg-surface py-1.5 pl-3 pr-1.5">
                  <input type="hidden" name={c.ids} value={a.id} />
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

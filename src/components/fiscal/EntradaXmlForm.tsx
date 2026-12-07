"use client";

import { useActionState, useState } from "react";
import { ArrowRight, CheckCircle2, Copy, XCircle, Building2, HelpCircle } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { CampoForm } from "@/components/ui/CampoForm";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { FormFooter } from "@/components/ui/FormFooter";
import { FileDropzone, type ArquivoNaFila } from "@/components/ui/FileDropzone";
import { nomeExibicao } from "@/lib/companyName";
import { opcoesDeEmpresa } from "@/lib/empresas/opcoesDoSeletor";
import type { EstadoDaEntrada, Veredito } from "@/app/(app)/documentos-fiscais/entrada/actions";

export type EmpresaDoXml = {
  id: string;
  name: string;
  displayName: string | null;
  logoUrl: string | null;
  cnpj: string | null;
  parentCompanyId: string | null;
};

type Props = {
  empresas: EmpresaDoXml[];
  action: (anterior: EstadoDaEntrada, form: FormData) => Promise<EstadoDaEntrada>;
  /** Para onde o "Cancelar" volta (padrão: Documentos). */
  cancelHref?: string;
};

const APARENCIA: Record<
  Veredito["situacao"],
  { icone: React.ReactNode; classe: string; rotulo: string }
> = {
  aceito: { icone: <CheckCircle2 size={16} />, classe: "text-success-fg", rotulo: "Aceito" },
  duplicata: { icone: <Copy size={16} />, classe: "text-warning-fg", rotulo: "Duplicata" },
  invalido: { icone: <XCircle size={16} />, classe: "text-danger", rotulo: "Inválido" },
  empresa_nao_cadastrada: { icone: <Building2 size={16} />, classe: "text-danger", rotulo: "Empresa não cadastrada" },
  ambigua: { icone: <HelpCircle size={16} />, classe: "text-warning-fg", rotulo: "Ambígua" },
};

export function EntradaXmlForm({ empresas, action, cancelHref = "/documentos-fiscais" }: Props) {
  const [estado, formAction, pendente] = useActionState<EstadoDaEntrada, FormData>(action, null);
  const [arquivos, setArquivos] = useState<ArquivoNaFila[]>([]);
  const [empresaId, setEmpresaId] = useState("");

  const vereditos = estado && "vereditos" in estado ? estado.vereditos : null;
  const erro = estado && "erro" in estado ? estado.erro : null;

  // O FormData é montado à mão porque a fila do FileDropzone vive em estado do
  // React, não em `<input>` do DOM — um `<form action={...}>` não teria o que
  // serializar. `formAction` aceita a carga direto, então o caminho continua
  // sendo o da Server Action, sem rota de upload paralela.
  function enviar() {
    if (arquivos.length === 0) return;
    const fd = new FormData();
    for (const a of arquivos) fd.append("xmls", a.file);
    if (empresaId) fd.set("companyId", empresaId);
    formAction(fd);
  }

  return (
    <div className="space-y-6">
      <Card className="p-5">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            enviar();
          }}
        >
          <CampoForm
            label="Arquivos XML"
            htmlFor="xmls"
            dica="NF-e, NFC-e, CT-e e NFS-e (ABRASF e padrão nacional). Município com layout próprio pode ser recusado — o veredito diz qual campo faltou."
          >
            <FileDropzone
              accept=".xml,text/xml,application/xml"
              maxSizeMb={5}
              multiple
              arquivos={arquivos}
              desabilitado={pendente}
              onAdicionar={(files) =>
                setArquivos((atual) => [
                  ...atual,
                  ...files.map((file) => ({
                    id: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`, // nosemgrep: ajinabraham.njsscan.crypto.crypto_node.node_insecure_random_generator — não é segredo: chave de lista, semente de sorteio ou marca sem acesso (MEL-1032)
                    file,
                    progresso: 0,
                    estado: "pendente" as const,
                  })),
                ])
              }
              onRemover={(id) => setArquivos((atual) => atual.filter((a) => a.id !== id))}
            />
          </CampoForm>

          <CampoDaEmpresaDoXml empresas={empresas} onChange={setEmpresaId} />

          {/* Rodapé padrão da página de formulário: Cancelar volta ao acervo,
              o primário por último, os dois à direita — o `FormFooter`
              (15/10/2026), com o "Lendo…" no carregando do botão. */}
          <FormFooter
            pending={pendente}
            submitLabel={`Importar${arquivos.length > 0 ? ` ${arquivos.length}` : ""}`}
            pendingLabel="Lendo…"
            submitDisabled={arquivos.length === 0}
            cancelHref={cancelHref}
            erro={erro}
          />
        </form>
      </Card>

      {vereditos && <ResultadoDaEntrada vereditos={vereditos} />}
    </div>
  );
}

/**
 * A empresa do XML, com busca. Em branco, sai do CNPJ do XML. Também no envio
 * único (06/12/2026, MEL-1132), entre a área de soltar e o botão.
 */
export function CampoDaEmpresaDoXml({ empresas, onChange }: { empresas: EmpresaDoXml[]; onChange: (id: string) => void }) {
  return (
    <CampoForm
      label="Empresa"
      htmlFor="companyId"
      dica="Em branco, a empresa é deduzida do CNPJ do XML. Escolha só quando as duas pontas do documento forem empresas do escritório."
    >
      {/* Com busca (achado do polimento de 30/09): eram ~394 empresas num
          `<select>` nativo, a mesma regra das outras escolhas de empresa. */}
      <SearchableSelect
        id="companyId"
        name="companyId"
        options={opcoesDeEmpresa(empresas.map((e) => ({ ...e, nome: nomeExibicao(e) })))}
        avatar
        lembrarRecentes="empresas"
        vazioLabel="Deduzir do XML"
        placeholder="Buscar por nome ou CNPJ…"
        onChange={onChange}
      />
    </CampoForm>
  );
}

/**
 * O veredito de cada XML na leitura do acervo. No envio único, `titulo`
 * diz de qual das duas gravações é o resultado.
 */
export function ResultadoDaEntrada({ vereditos, titulo = "Resultado" }: { vereditos: Veredito[]; titulo?: string }) {
  return (
    <Card className="p-5">
      <h2 className="text-section font-semibold text-fg mb-1">{titulo}</h2>
      <p className="text-helper text-fg-muted mb-4">
        {vereditos.filter((v) => v.situacao === "aceito").length} de {vereditos.length} entraram no acervo.
      </p>
      {/* O inválido não se perde mais (06/11/2026): fica guardado e entra na
          contagem por município. A pessoa precisa saber onde ele foi parar. */}
      {vereditos.some((v) => v.situacao === "invalido") && (
        <Aviso tom="neutro" className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span>Os inválidos ficaram guardados em Documentos › Recusados, que conta quais municípios fogem do padrão.</span>
          <Button href="/documentos-fiscais?aba=recusados" variant="secondary" size="xs" className="flex-shrink-0">
            Ver os recusados <ArrowRight size={11} />
          </Button>
        </Aviso>
      )}
      <ul className="divide-y divide-border">
        {vereditos.map((v, i) => {
          const ap = APARENCIA[v.situacao];
          return (
            <li key={`${v.arquivo}-${i}`} className="flex items-start gap-3 py-2.5">
              <span className={`flex-shrink-0 mt-0.5 ${ap.classe}`}>{ap.icone}</span>
              <div className="min-w-0 flex-1">
                <p className="text-ui text-fg truncate">{v.arquivo}</p>
                <p className="text-micro text-fg-muted">
                  <span className={ap.classe}>{ap.rotulo}</span>
                  {" · "}
                  {v.situacao === "aceito" ? `em ${v.empresa}` : v.detalhe}
                </p>
              </div>
              {/* Botão, e não link de texto (conferência de 30/09). */}
              {v.situacao === "aceito" && (
                <Button href={`/documentos-fiscais/${v.documentoId}`} variant="secondary" size="xs" className="flex-shrink-0">
                  Abrir <ArrowRight size={11} />
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

"use client";

import { useState, useTransition } from "react";
import { Upload, Check } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Aviso } from "@/components/ui/Aviso";
import { FormFooter } from "@/components/ui/FormFooter";
import { Selo } from "@/components/ui/Selo";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { FileDropzoneField } from "@/components/ui/FileDropzoneField";
import { previsualizarImportacao, confirmarImportacao } from "@/app/(app)/lancamentos/actions";
import type { PreviaDaImportacao } from "@/lib/financeiro/importacaoCsv";
import { moeda } from "@/lib/financeiro/formato";
import { formatarCompetencia } from "@/lib/format";
import { dataCurta } from "./conciliacao/data";

const MODELO = "Tipo;Contraparte;Documento;Categoria;Competência;Vencimento;Valor;Descrição;Pago em;Centro de custo";

export function ImportarLancamentosCsv({ companyId }: { companyId: string }) {
  const [texto, setTexto] = useState<string | null>(null);
  const [arquivo, setArquivo] = useState("");
  const [previa, setPrevia] = useState<PreviaDaImportacao | null>(null);
  const [resultado, setResultado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const [versao, setVersao] = useState(0);

  async function ler(f: File | null) {
    setPrevia(null);
    setResultado(null);
    setErro(null);
    if (!f) {
      setTexto(null);
      return;
    }
    const conteudo = await f.text();
    setTexto(conteudo);
    setArquivo(f.name);
    startTransition(async () => setPrevia(await previsualizarImportacao(companyId, conteudo)));
  }

  function confirmar() {
    if (!texto) return;
    setErro(null);
    startTransition(async () => {
      // Manda o arquivo de novo: o servidor relê e revalida, não confia na prévia.
      const r = await confirmarImportacao(companyId, texto);
      if ("error" in r) {
        setErro(r.error);
        return;
      }
      setResultado(
        `${r.criados} ${r.criados === 1 ? "lançamento criado" : "lançamentos criados"}` +
          (r.duplicadas ? ` · ${r.duplicadas} duplicadas ignoradas` : "") +
          (r.comErro ? ` · ${r.comErro} com erro não importadas` : "") +
          (r.aguardandoAprovacao ? ` · ${r.aguardandoAprovacao} aguardando aprovação` : "")
      );
      setPrevia(null);
      setTexto(null);
      setVersao((v) => v + 1);
    });
  }

  const linhas = previa?.ok ? previa.linhas : [];
  const validas = linhas.filter((l) => l.situacao === "valida");

  return (
    <Card className="p-4 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Upload size={16} className="text-brand" />
        <h2 className="text-card-title font-semibold text-fg">Importar lançamentos por CSV</h2>
      </div>
      <pre className="text-micro bg-surface-hover border border-border rounded-md px-3 py-2 overflow-x-auto">{MODELO}</pre>

      {/* A mesma faixa do extrato OFX na conciliação — era o botão nativo do
          navegador, estilizado à mão. O teto de 2 MB é o da action. Remonta
          depois de importar, para esquecer o arquivo já enviado. */}
      <FileDropzoneField key={versao} name="arquivo" accept=".csv" maxSizeMb={2} compacto onFileChange={ler} />

      {pendente && !previa && <p className="text-helper text-fg-muted">Lendo…</p>}
      {previa && !previa.ok && <Aviso>{previa.erro}</Aviso>}
      {erro && <Aviso>{erro}</Aviso>}
      {resultado && (
        <Aviso tom="sucesso" icone={<Check />}>
          {resultado}
        </Aviso>
      )}

      {previa?.ok && (
        <>
          <p className="text-helper text-fg-secondary">
            {arquivo}: {linhas.length} linhas · <strong>{validas.length} válidas</strong> ·{" "}
            {linhas.filter((l) => l.situacao === "duplicada").length} duplicadas ·{" "}
            {linhas.filter((l) => l.situacao === "erro").length} com erro
          </p>
          {/* No casco da tabela (04/12/2026, MEL-1067): centralizada, com o
              cabeçalho do app; o motivo do erro numa linha, com a dica. */}
          <TabelaPadrao className="max-h-[420px]">
            <table className="w-full min-w-[760px]">
              <thead className="sticky top-0">
                <tr>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Linha</th>
                  <th className="px-3">Situação</th>
                  <th className="px-3">Contraparte</th>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Competência</th>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Vencimento</th>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Valor</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.numero} className="border-b border-border-soft">
                    <td className={`px-3 text-fg-muted ${COLUNA_PELO_CONTEUDO}`}>{l.numero}</td>
                    <td className="px-3">
                      {/* Situação da linha da prévia: o `Selo` miúdo (escolha 2A, 08/10/2026). */}
                      {l.situacao === "valida" ? (
                        <Selo tom="sucesso">{l.dados.kind === "PAGAR" ? "A pagar" : "A receber"}</Selo>
                      ) : (
                        <div className="flex flex-col gap-1">
                          <Selo tom={l.situacao === "erro" ? "perigo" : "atencao"}>
                            {l.situacao === "erro" ? "Erro" : "Duplicada"}
                          </Selo>
                          <TextoDaCelula className="text-micro text-fg-muted">{l.erro}</TextoDaCelula>
                        </div>
                      )}
                    </td>
                    <td className="px-3">
                      <TextoDaCelula>{l.situacao === "erro" ? "—" : l.dados.contraparteNome}</TextoDaCelula>
                    </td>
                    <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>{l.situacao === "erro" ? "—" : formatarCompetencia(l.dados.competencia)}</td>
                    <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>{l.situacao === "erro" ? "—" : dataCurta(l.dados.vencimentoKey)}</td>
                    <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>{l.situacao === "erro" ? "—" : moeda(l.dados.centavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
          {/* O rodapé padrão, à direita como o "Lançar" (08/10/2026): o
              envio ficava à esquerda, embaixo da prévia. */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              confirmar();
            }}
          >
            <FormFooter
              pending={pendente}
              submitLabel={`Importar ${validas.length} ${validas.length === 1 ? "linha válida" : "linhas válidas"}`}
              pendingLabel="Importando…"
              submitDisabled={validas.length === 0}
              size="sm"
              semDivisoria
            />
          </form>
        </>
      )}
    </Card>
  );
}

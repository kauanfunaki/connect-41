"use client";

import { useState } from "react";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { FileDropzone } from "@/components/ui/FileDropzone";
import { Selo } from "@/components/ui/Selo";
import { TabelaPadrao, COLUNA_PELO_CONTEUDO, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { REGRAS_MOVEIS, UFS, lerPlanilhaDeFeriados } from "@/lib/dp2/feriados";

// Os campos da aba Locais de Configurações › Feriados (09/12/2026, MEL-1280,
// escolha FER-L1): o feriado estadual ou municipal, com a data só para o fixo e
// o de data única e o móvel só para o móvel; e a importação por arquivo ou
// colar, com a prévia em tabela antes de gravar (X15).

export type FeriadoParaEditar = {
  nome: string;
  uf: string;
  codMunicipioIbge: string | null;
  municipio: string | null;
  data: string | null;
  fixo: boolean;
  regra: string | null;
};

export function CamposDoFeriadoLocal({ feriado, ufPadrao }: { feriado?: FeriadoParaEditar; ufPadrao: string }) {
  const [abrangencia, setAbrangencia] = useState(feriado ? (feriado.codMunicipioIbge ? "MUNICIPAL" : "ESTADUAL") : "MUNICIPAL");
  const [tipo, setTipo] = useState(feriado ? (feriado.regra ? "MOVEL" : feriado.fixo ? "FIXO" : "UNICO") : "FIXO");
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoForm label="UF" htmlFor="fer-uf">
          <Select id="fer-uf" name="uf" defaultValue={feriado?.uf ?? ufPadrao} required>
            <option value="">Escolha…</option>
            {UFS.map((uf) => (
              <option key={uf} value={uf}>
                {uf}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="Abrangência" htmlFor="fer-abrangencia">
          <Select id="fer-abrangencia" name="abrangencia" value={abrangencia} onChange={(e) => setAbrangencia(e.target.value)}>
            <option value="MUNICIPAL">Municipal</option>
            <option value="ESTADUAL">Estadual (a UF inteira)</option>
          </Select>
        </CampoForm>
        {abrangencia === "MUNICIPAL" && (
          <>
            <CampoForm label="Município" htmlFor="fer-municipio">
              <Input id="fer-municipio" name="municipio" maxLength={80} placeholder="Exemplópolis" defaultValue={feriado?.municipio ?? ""} />
            </CampoForm>
            <CampoForm label="Código IBGE do município" htmlFor="fer-ibge" dica="7 dígitos. É por ele que a empresa do município recebe o feriado.">
              <Input id="fer-ibge" name="codMunicipioIbge" inputMode="numeric" maxLength={7} placeholder="4106902" defaultValue={feriado?.codMunicipioIbge ?? ""} required />
            </CampoForm>
          </>
        )}
        <CampoForm label="Repete" htmlFor="fer-tipo">
          <Select id="fer-tipo" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="FIXO">Todo ano, no mesmo dia</option>
            <option value="UNICO">Só na data</option>
            <option value="MOVEL">Móvel pela Páscoa</option>
          </Select>
        </CampoForm>
        {tipo === "MOVEL" ? (
          <CampoForm label="Feriado móvel" htmlFor="fer-regra">
            <Select id="fer-regra" name="regra" defaultValue={feriado?.regra ?? "CORPUS_CHRISTI"}>
              {Object.entries(REGRAS_MOVEIS).map(([k, r]) => (
                <option key={k} value={k}>
                  {r.nome}
                </option>
              ))}
            </Select>
          </CampoForm>
        ) : (
          <CampoForm label="Data" htmlFor="fer-data" dica={tipo === "FIXO" ? "Vale o dia e o mês, todo ano." : undefined}>
            <CampoData id="fer-data" name="data" defaultValue={feriado?.data ?? undefined} required />
          </CampoForm>
        )}
      </div>
      <CampoForm label="Nome" htmlFor="fer-nome">
        <Input id="fer-nome" name="nome" maxLength={120} placeholder="Aniversário da cidade" defaultValue={feriado?.nome ?? ""} required={tipo !== "MOVEL"} />
      </CampoForm>
    </>
  );
}

const EXEMPLO = "UF;IBGE;Município;Data;Nome\nSP;3509502;Campinas;14/07;Aniversário de Campinas\nSP;3509502;Campinas;Corpus Christi;Corpus Christi";

/** O "quando" da linha lida, para a prévia: "14/07 (todo ano)", "Corpus Christi". */
function quando(f: { data: string | null; fixo: boolean; regra: string | null }): string {
  if (f.regra && f.regra in REGRAS_MOVEIS) return REGRAS_MOVEIS[f.regra as keyof typeof REGRAS_MOVEIS].nome;
  if (!f.data) return "—";
  const [a, m, d] = f.data.split("-");
  return f.fixo ? `${d}/${m} (todo ano)` : `${d}/${m}/${a}`;
}

export function ImportarFeriados() {
  const [texto, setTexto] = useState("");
  const [erroDoArquivo, setErroDoArquivo] = useState<string | null>(null);
  const linhas = texto.trim() ? lerPlanilhaDeFeriados(texto) : [];
  const validas = linhas.filter((l) => !l.erro).length;
  return (
    <>
      <input type="hidden" name="planilha" value={texto} />
      <FileDropzone
        accept=".csv,.txt"
        maxSizeMb={2}
        arquivos={[]}
        onAdicionar={(files) => {
          const arquivo = files[0];
          if (!arquivo) return;
          setErroDoArquivo(null);
          arquivo.text().then(setTexto, () => setErroDoArquivo("Não deu para ler o arquivo. Salve como CSV (separado por ;) e tente de novo."));
        }}
        onRemover={() => setTexto("")}
      />
      {erroDoArquivo && <p className="text-helper text-danger">{erroDoArquivo}</p>}
      <CampoForm
        label="Ou cole as linhas"
        htmlFor="fer-planilha"
        dica="Uma por linha, separadas por ; ou tabulação: UF; código IBGE (vazio = estadual); município; data (DD/MM todo ano, DD/MM/AAAA só nesse ano) ou Carnaval segunda, Carnaval terça, Quarta cinzas ou Corpus Christi; nome. Os que já estão cadastrados não repetem."
      >
        <Textarea id="fer-planilha" rows={5} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={EXEMPLO} />
      </CampoForm>
      {linhas.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-helper text-fg-muted">
            Prévia: {validas} de {linhas.length} {linhas.length === 1 ? "linha entra" : "linhas entram"}. As com erro ficam de fora.
          </p>
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Linha</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                  <th className={COLUNA_PELO_CONTEUDO}>UF</th>
                  <th>Município</th>
                  <th>Quando</th>
                  <th>Feriado</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.linha} className="border-b border-border-soft">
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.linha}</td>
                    {/* A situação numa coluna própria (regra `linha-na-largura-toda`):
                        a linha com erro mantém as colunas, com "—" no que não tem. */}
                    {l.feriado ? (
                      <>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          <Selo tom="sucesso">Entra</Selo>
                        </td>
                        <td className={COLUNA_PELO_CONTEUDO}>{l.feriado.uf}</td>
                        <td>{l.feriado.codMunicipioIbge ? `${l.feriado.municipio ?? ""} (${l.feriado.codMunicipioIbge})` : "Estadual"}</td>
                        <td className="tabular-nums">{quando(l.feriado)}</td>
                        <td>{l.feriado.nome}</td>
                      </>
                    ) : (
                      <>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          <span className="inline-flex items-center gap-2">
                            <Selo tom="perigo">Fica de fora</Selo>
                            <TextoDaCelula largura="max-w-56" className="text-helper text-danger-fg" title={l.erro}>
                              {l.erro}
                            </TextoDaCelula>
                          </span>
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-fg-muted`}>—</td>
                        <td className="text-fg-muted">—</td>
                        <td className="text-fg-muted">—</td>
                        <td className="text-fg-muted">—</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        </div>
      )}
    </>
  );
}

"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { EmpresaDoRegistro } from "@/components/empresas/EmpresaDaTela";
import { Aviso } from "@/components/ui/Aviso";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Button } from "@/components/ui/Button";
import { CampoData } from "@/components/ui/CampoData";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { Checkbox } from "@/components/ui/Checkbox";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { FileDropzone, type ArquivoNaFila } from "@/components/ui/FileDropzone";
import { FormSection } from "@/components/ui/FormSection";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { EscolhaMultipla, type OpcaoMultipla } from "@/components/shared/EscolhaMultipla";
import { colunasPreferidas, guardarColunas, lerPlanilha, lerXmls, linhasDaPlanilha, type PlanilhaLida, type XmlsLidos } from "@/lib/bpo/proFrotas/arquivos";
import { formatarNumero } from "@/lib/format";
import { formatCnpj } from "@/lib/bpo/proFrotas/cnpj";
import { cnpjsSugeridos, janelaDasNotas, linhasDaEmpresa, validarNoConnect, type ResultadoNoConnect } from "@/lib/bpo/proFrotas/conectado";
import { layoutForSheet, mappingTitles, missingRequired, type SheetLayout } from "@/lib/bpo/proFrotas/sheet";
import type { NotasDoAcervo } from "@/lib/bpo/proFrotas/servidor";
import { DEFAULT_MAX_DAYS, DEFAULT_TOLERANCE, detectCompanies, suggestPeriodEnd } from "@/lib/bpo/proFrotas/validator";
import { ColunasDaPlanilha } from "./ColunasDaPlanilha";
import { ResultadoProFrotas } from "./ResultadoProFrotas";

export type PoderesNoProFrotas = { salvar: boolean; baixarXml: boolean };
type Avisos = { semValor: number; cortado: boolean; semNotas: boolean };

const naFila = (id: string, file: File, erro?: string): ArquivoNaFila => ({ id, file, progresso: 0, estado: erro ? "erro" : "pendente", erro });

/**
 * Uma validação nova: a planilha da cobrança, o período e as notas. A planilha e
 * o confronto ficam no navegador; o servidor só entrega as NF-e do acervo, e nada
 * é gravado até "Salvar validação".
 */
export function ValidacaoProFrotas({
  empresa,
  outrasEmpresas,
  salvas,
  hoje,
  poderes,
}: {
  empresa: { id: string; nome: string; cnpj: string };
  outrasEmpresas: OpcaoMultipla[];
  /** As datas finais já salvas: salvar de novo uma delas substitui. */
  salvas: string[];
  hoje: string;
  poderes: PoderesNoProFrotas;
}) {
  const router = useRouter();
  const [planilhas, setPlanilhas] = useState<PlanilhaLida[]>([]);
  const [xmls, setXmls] = useState<XmlsLidos[]>([]);
  // Nulo enquanto a pessoa não mexeu: vale a sugestão da planilha.
  const [cnpjsEscolhidos, setCnpjsEscolhidos] = useState<string[] | null>(null);
  const [periodoEscolhido, setPeriodoEscolhido] = useState<string | null>(null);
  const [prazo, setPrazo] = useState(String(DEFAULT_MAX_DAYS));
  const [tolerancia, setTolerancia] = useState(String(DEFAULT_TOLERANCE));
  const [outras, setOutras] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ r: ResultadoNoConnect; avisos: Avisos } | null>(null);

  const linhas = useMemo(() => planilhas.flatMap((p) => p.linhas), [planilhas]);
  const cnpjsDaPlanilha = useMemo(() => detectCompanies(linhas), [linhas]);
  const cnpjs = useMemo(() => cnpjsEscolhidos ?? cnpjsSugeridos(linhas, empresa.cnpj), [cnpjsEscolhidos, linhas, empresa.cnpj]);
  const daEmpresa = useMemo(() => linhasDaEmpresa(linhas, cnpjs, empresa.cnpj), [linhas, cnpjs, empresa.cnpj]);
  const periodo = periodoEscolhido ?? suggestPeriodEnd(daEmpresa, empresa.cnpj) ?? "";
  const boas = planilhas.filter((p) => !p.erro);
  const faltaColuna = boas.some((p) => missingRequired(p.layout.mapping).length > 0);

  async function receberPlanilhas(files: File[]) {
    setErro(null);
    const novas: PlanilhaLida[] = [];
    for (const f of files) {
      if ([...planilhas, ...novas].some((p) => p.file.name === f.name && p.file.size === f.size)) {
        setErro(`${f.name}: esta planilha já está na lista.`);
        continue;
      }
      setOcupado(`Lendo ${f.name}…`);
      novas.push(await lerPlanilha(f, colunasPreferidas()));
    }
    setOcupado(null);
    setPlanilhas((antes) => [...antes, ...novas]);
  }

  async function receberXmls(files: File[]) {
    setErro(null);
    const novos: XmlsLidos[] = [];
    for (const f of files) {
      if ([...xmls, ...novos].some((x) => x.file.name === f.name && x.file.size === f.size)) {
        setErro(`${f.name}: este arquivo já está na lista.`);
        continue;
      }
      setOcupado(`Lendo ${f.name}…`);
      novos.push(await lerXmls(f, (n, total) => setOcupado(`Lendo XMLs: ${n} de ${total}`)));
    }
    setOcupado(null);
    setXmls((antes) => [...antes, ...novos]);
  }

  function trocarLayout(id: string, novo: (p: PlanilhaLida) => SheetLayout, guardar: boolean) {
    setPlanilhas((antes) =>
      antes.map((p) => {
        if (p.id !== id) return p;
        const layout = novo(p);
        if (guardar) guardarColunas(mappingTitles(p.abas[layout.sheetIndex], layout.headerIndex, layout.mapping));
        return { ...p, layout, linhas: linhasDaPlanilha(p.abas, layout, p.file.name) };
      }),
    );
  }

  async function validar() {
    const maxDays = Number(prazo);
    const tolerance = Number(tolerancia);
    if (faltaColuna) return setErro("Escolha as colunas que faltam na planilha.");
    if (cnpjs.length === 0) return setErro("Marque pelo menos um CNPJ da planilha.");
    if (!periodo) return setErro("Escolha o último dia do período.");
    if (!Number.isInteger(maxDays) || maxDays < 1 || maxDays > 3650) return setErro("O prazo é um número de dias, de 1 em diante.");
    if (tolerancia.trim() === "" || !(tolerance >= 0)) return setErro("A tolerância é um valor em reais, de zero em diante.");
    setErro(null);
    setOcupado("Buscando as notas…");
    try {
      const janela = janelaDasNotas(daEmpresa, periodo, maxDays, hoje);
      const q = new URLSearchParams({ empresa: empresa.id, de: janela.de, ate: janela.ate, periodo });
      for (const o of outras) q.append("outra", o);
      const resp = await fetch(`/api/pro-frotas/notas?${q}`).catch(() => null);
      const corpo = (await resp?.json().catch(() => null)) as (NotasDoAcervo & { error?: string }) | null;
      if (!resp?.ok || !corpo?.notas) return setErro(corpo?.error ?? "Não deu para buscar as notas. Tente de novo.");
      const notas = [...corpo.notas, ...xmls.flatMap((x) => x.notas)];
      // Quem manda a nota de outro CNPJ (outra empresa escolhida ou XML enviado) quer que ela conte.
      const extraRecipients = [...new Set(notas.map((n) => n.recipientCnpj))].filter((c) => c !== "" && c !== empresa.cnpj);
      const r = validarNoConnect(
        daEmpresa,
        notas,
        { companyCnpj: empresa.cnpj, periodEnd: periodo, maxDays, tolerance, cnpjConversions: cnpjs.filter((c) => c !== empresa.cnpj).map((from) => ({ from, to: empresa.cnpj })), extraRecipients },
        xmls.flatMap((x) => x.eventos),
        corpo.jaCobradas,
      );
      setResultado({ r: { ...r, companyName: empresa.nome }, avisos: { semValor: corpo.semValor, cortado: corpo.cortado, semNotas: notas.length === 0 } });
      window.scrollTo(0, 0);
    } finally {
      setOcupado(null);
    }
  }

  if (resultado) {
    const { r, avisos } = resultado;
    return (
      <>
        {avisos.semNotas && (
          <Aviso tom="atencao" className="mb-4">
            O Connect não tem nenhuma NF-e recebida por esta empresa neste período, então toda nota da planilha ficou sem par. Confira se a busca de notas da empresa está ligada ou envie os XMLs.
          </Aviso>
        )}
        {avisos.semValor > 0 && (
          <Aviso tom="atencao" className="mb-4">
            {avisos.semValor === 1 ? "1 nota do Connect está sem o valor e ficou de fora. Ela pode" : `${avisos.semValor} notas do Connect estão sem o valor e ficaram de fora. Elas podem`} aparecer como não encontrada.
          </Aviso>
        )}
        {avisos.cortado && (
          <Aviso tom="atencao" className="mb-4">
            São notas demais neste período: só as primeiras 60 mil entraram. Diminua o prazo ou valide um período menor.
          </Aviso>
        )}
        <ResultadoProFrotas
          resultado={r}
          empresaId={empresa.id}
          poderes={poderes}
          jaSalva={salvas.includes(r.settings.periodEnd)}
          planilhas={boas.map((p) => p.file.name)}
          aoVoltar={() => setResultado(null)}
          aoSalvar={() => router.refresh()}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <SecaoDaTela titulo="Planilha da cobrança" descricao="O “Relatório Detalhamento da Cobrança” da Pro Frotas. Se o período veio em mais de um arquivo, envie todos.">
        <FileDropzone
          accept=".xlsx,.xls"
          maxSizeMb={30}
          multiple
          arquivos={planilhas.map((p) => naFila(p.id, p.file, p.erro))}
          onAdicionar={receberPlanilhas}
          onRemover={(id) => setPlanilhas((antes) => antes.filter((p) => p.id !== id))}
          desabilitado={ocupado !== null}
        />
        {boas.map((p) => (
          <ColunasDaPlanilha
            key={p.id}
            planilha={p}
            comNome={boas.length > 1}
            aoTrocarAba={(i) => trocarLayout(p.id, (x) => layoutForSheet(x.abas, i, colunasPreferidas()), false)}
            aoTrocarColuna={(campo, coluna) => trocarLayout(p.id, (x) => ({ ...x.layout, mapping: { ...x.layout.mapping, [campo]: coluna } }), true)}
          />
        ))}
      </SecaoDaTela>

      {linhas.length > 0 && (
        <SecaoDaTela titulo="O que conferir" descricao="As NF-e recebidas pela empresa já estão no Connect: não precisa baixar nem enviar XML.">
          <FieldGrid columns="sm:grid-cols-3">
            <CampoForm label="Último dia do período" htmlFor="pf-periodo" required dica="Vem do último abastecimento da planilha. Nota emitida depois deste dia é da próxima cobrança.">
              <CampoData id="pf-periodo" value={periodo} onChange={setPeriodoEscolhido} />
            </CampoForm>
            <CampoForm label="Prazo para a nota sair" htmlFor="pf-prazo" required dica="Nota emitida mais dias que isto depois do abastecimento é desconsiderada. É também até quando uma nota sem cobrança continua na lista.">
              <CampoNumero id="pf-prazo" min={1} max={3650} suffix="dias" value={prazo} onChange={(e) => setPrazo(e.target.value)} />
            </CampoForm>
            <CampoForm label="Tolerância no valor" htmlFor="pf-tolerancia" required dica="Diferença até este valor, em reais, conta como idêntica.">
              <CampoNumero id="pf-tolerancia" min={0} step={0.01} suffix="reais" value={tolerancia} onChange={(e) => setTolerancia(e.target.value)} />
            </CampoForm>
          </FieldGrid>

          <FormSection title="CNPJs da planilha que são desta empresa">
            <div className="flex flex-col gap-2">
              {cnpjsDaPlanilha.map((c) => (
                <Checkbox
                  key={c.cnpj}
                  label={`${formatCnpj(c.cnpj)}${c.name ? ` · ${c.name}` : ""}`}
                  helper={`${formatarNumero(c.lines, 0)} ${c.lines === 1 ? "lançamento" : "lançamentos"}${c.cnpj === empresa.cnpj ? ", o mesmo CNPJ do cadastro" : ""}`}
                  checked={cnpjs.includes(c.cnpj)}
                  onChange={(e) => setCnpjsEscolhidos(e.target.checked ? [...cnpjs, c.cnpj] : cnpjs.filter((x) => x !== c.cnpj))}
                />
              ))}
            </div>
            {!cnpjsDaPlanilha.some((c) => c.cnpj === empresa.cnpj) && (
              <Aviso tom="atencao" className="mt-3">
                A planilha não traz o CNPJ de {empresa.nome} ({formatCnpj(empresa.cnpj)}). Confira se ela é desta empresa; se for, os lançamentos marcados serão comparados com as notas dela.
              </Aviso>
            )}
          </FormSection>

          <BlocoRecolhivel titulo="Notas de fora (opcional)" resumo={outras.length + xmls.length > 0 ? `${outras.length + xmls.length} na conta` : "Nenhuma"}>
            <div className="flex flex-col gap-4">
              {outrasEmpresas.length > 0 && (
                <CampoForm label="Notas que saíram para outra empresa do escritório" htmlFor="pf-outras" helper="Entram na comparação, mas as que sobrarem não ficam como pendentes.">
                  <EscolhaMultipla id="pf-outras" opcoes={outrasEmpresas} valores={outras} onChange={setOutras} placeholder="Escolha a empresa" />
                </CampoForm>
              )}
              <FormSection title="XMLs que ainda não estão no Connect">
                <FileDropzone
                  accept=".zip,.xml"
                  maxSizeMb={400}
                  multiple
                  arquivos={xmls.map((x) => naFila(x.id, x.file, x.erro))}
                  onAdicionar={receberXmls}
                  onRemover={(id) => setXmls((antes) => antes.filter((x) => x.id !== id))}
                  desabilitado={ocupado !== null}
                />
                {xmls.some((x) => x.ilegiveis > 0) && (
                  <Aviso tom="atencao" className="mt-3">
                    {xmls.reduce((s, x) => s + x.ilegiveis, 0)} XML sem leitura: ficaram de fora.
                  </Aviso>
                )}
              </FormSection>
            </div>
          </BlocoRecolhivel>
        </SecaoDaTela>
      )}

      {erro && <Aviso>{erro}</Aviso>}
      {linhas.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          <EmpresaDoRegistro className="mr-auto" />
          <Button type="button" onClick={validar} loading={ocupado !== null} loadingLabel={ocupado ?? undefined}>
            Validar
          </Button>
        </div>
      )}
      {linhas.length === 0 && ocupado && (
        <p role="status" className="text-ui text-fg-muted">
          {ocupado}
        </p>
      )}
    </div>
  );
}

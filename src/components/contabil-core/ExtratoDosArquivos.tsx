"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Checkbox } from "@/components/ui/Checkbox";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { Aviso } from "@/components/ui/Aviso";
import { Selo } from "@/components/ui/Selo";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";
import { useToast } from "@/components/ui/Toast";
import { SearchableSelect, type Opcao } from "@/components/shared/SearchableSelect";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { formatInstantDate } from "@/lib/format";
import { tamanhoLegivel } from "@/lib/fluxos/arquivos";
import { DIAS_DO_PORTAL, MAX_NA_ESCOLHA, MAX_POR_VEZ, resumoDaImportacao, type ExtratoNosArquivos } from "@/lib/contabil-core/extratoDosArquivos";
import { extratosNosArquivosAction, importarDosArquivosAction, type RetornoDoArquivo } from "@/app/(app)/contabil-core/actions";

// Extrato tirado dos Arquivos, sem baixar (18/12/2026, FUN-1462): a janela "Importar dos Arquivos" e a
// lista curta do que o cliente mandou pelo portal. O servidor lê o arquivo de lá e o manda pela mesma
// importação do envio manual; aqui só se escolhe a conta e os arquivos, e cada um volta com o resultado.

type Situacao = { tipo: "importado"; texto: string } | { tipo: "ja"; texto: string } | { tipo: "confirmar"; texto: string } | { tipo: "erro"; texto: string };

function situacaoDe(r: RetornoDoArquivo): Situacao {
  if ("ok" in r) {
    const partes = [`${r.importadas} importada(s)`, `${r.duplicadas} já existia(m)`];
    if (r.rejeitadas) partes.push(`${r.rejeitadas} recusada(s) por valor suspeito`);
    return { tipo: "importado", texto: `${partes.join(", ")}.${r.alertaSaldo ? ` ${r.alertaSaldo}` : ""}` };
  }
  if (r.jaImportado) return { tipo: "ja", texto: r.error };
  if (r.precisaConfirmar) return { tipo: "confirmar", texto: r.error };
  return { tipo: "erro", texto: r.error };
}

const SELO: Record<Situacao["tipo"], { tom: "sucesso" | "neutro" | "atencao" | "perigo"; rotulo: string }> = {
  importado: { tom: "sucesso", rotulo: "Importado" },
  ja: { tom: "neutro", rotulo: "Já importado" },
  confirmar: { tom: "atencao", rotulo: "Confirme a conta" },
  erro: { tom: "perigo", rotulo: "Não importado" },
};

/** Importar um arquivo, com a confirmação da conta quando o servidor pede. */
function useImportarDosArquivos(empresaId: string) {
  const [situacoes, setSituacoes] = useState<Record<string, Situacao>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);

  async function importar(arquivoId: string, agenciaId: string, confirmar: boolean): Promise<Situacao> {
    setOcupado(arquivoId);
    const r = await importarDosArquivosAction(empresaId, agenciaId, arquivoId, confirmar).catch(
      (): RetornoDoArquivo => ({ error: "Não deu para importar o extrato. Tente de novo.", nome: null }),
    );
    setOcupado(null);
    const s = situacaoDe(r);
    setSituacoes((atual) => ({ ...atual, [arquivoId]: s }));
    return s;
  }

  return { situacoes, setSituacoes, ocupado, importar };
}

function DetalheDoArquivo({ item }: { item: ExtratoNosArquivos }) {
  return (
    <span className="block text-micro text-fg-muted">
      {item.pasta || "Arquivos"} · {formatInstantDate(new Date(item.enviadoEm))} · {tamanhoLegivel(item.tamanho)}
    </span>
  );
}

/** O resultado de um arquivo, com o "É desta conta" quando a conta do arquivo não pôde ser conferida inteira. */
function ResultadoDoArquivo({ situacao, ocupado, onConfirmar }: { situacao: Situacao; ocupado: boolean; onConfirmar: () => void }) {
  return (
    <span className="mt-1 flex flex-col gap-1">
      <span className="flex items-center gap-2">
        <Selo tom={SELO[situacao.tipo].tom}>{SELO[situacao.tipo].rotulo}</Selo>
      </span>
      <span className="text-micro text-fg-muted">{situacao.texto}</span>
      {situacao.tipo === "confirmar" && (
        <span>
          <Button type="button" size="sm" variant="secondary" onClick={onConfirmar} loading={ocupado} loadingLabel="Importando…">
            É desta conta: importar
          </Button>
        </span>
      )}
    </span>
  );
}

/** O botão e a janela "Importar dos Arquivos": a conta, a busca e a escolha de um ou mais extratos da pasta da empresa. */
export function ImportarDosArquivos({ empresaId, agencias }: { empresaId: string; agencias: Opcao[] }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setAberta(true)}>
        <FolderOpen size={14} aria-hidden /> Importar dos Arquivos
      </Button>
      {aberta && <JanelaDosArquivos empresaId={empresaId} agencias={agencias} onFechar={() => setAberta(false)} />}
    </>
  );
}

function JanelaDosArquivos({ empresaId, agencias, onFechar }: { empresaId: string; agencias: Opcao[]; onFechar: () => void }) {
  const base = useId();
  const router = useRouter();
  const toast = useToast();
  const [agenciaId, setAgenciaId] = useState(agencias.length === 1 ? agencias[0].value : "");
  const [busca, setBusca] = useState("");
  const [lista, setLista] = useState<{ carregando: boolean; erro: string | null; itens: ExtratoNosArquivos[]; temMais: boolean }>({ carregando: true, erro: null, itens: [], temMais: false });
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [importando, setImportando] = useState(false);
  const [mexeu, setMexeu] = useState(false);
  const { situacoes, ocupado, importar } = useImportarDosArquivos(empresaId);

  useEffect(() => {
    let vivo = true;
    const t = setTimeout(async () => {
      const r = await extratosNosArquivosAction(empresaId, busca).catch(() => ({ error: "Não deu para abrir os Arquivos. Tente de novo." }));
      if (!vivo) return;
      setLista("ok" in r ? { carregando: false, erro: null, itens: r.itens, temMais: r.temMais } : { carregando: false, erro: r.error, itens: [], temMais: false });
    }, 300);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [empresaId, busca]);

  function alternar(id: string, marcado: boolean) {
    setErro(null);
    setEscolhidos((atual) => (marcado ? [...atual, id] : atual.filter((x) => x !== id)));
  }

  async function importarEscolhidos() {
    setErro(null);
    if (!agenciaId) return setErro("Escolha a conta bancária do extrato.");
    if (escolhidos.length === 0) return setErro("Escolha pelo menos um arquivo.");
    setImportando(true);
    const contagem = { importados: 0, jaEstavam: 0, recusados: 0, aConfirmar: 0 };
    // Um de cada vez: cada arquivo passa pela importação inteira, e o próximo vê o que o anterior gravou.
    for (const id of escolhidos) {
      const s = await importar(id, agenciaId, false);
      if (s.tipo === "importado") contagem.importados++;
      else if (s.tipo === "ja") contagem.jaEstavam++;
      else if (s.tipo === "confirmar") contagem.aConfirmar++;
      else contagem.recusados++;
    }
    setImportando(false);
    setEscolhidos([]);
    setMexeu(true);
    if (contagem.importados) toast.success(resumoDaImportacao(contagem));
  }

  async function confirmar(id: string) {
    const s = await importar(id, agenciaId, true);
    if (s.tipo === "importado") {
      setMexeu(true);
      toast.success("Extrato importado.");
    }
  }

  function fechar() {
    if (mexeu) router.refresh();
    onFechar();
  }

  const cheio = escolhidos.length >= MAX_POR_VEZ;
  return (
    <Modal open onClose={fechar} title="Importar dos Arquivos" maxWidth="max-w-2xl">
      <div className="flex flex-col gap-3">
        <p className="text-ui text-fg-muted">
          Os extratos da pasta da empresa nos Arquivos (OFX, PDF ou planilha). O Connect lê o arquivo de lá, sem baixar, e importa como no envio do computador.
        </p>
        <CampoForm label="Conta bancária" htmlFor={`${base}-ag`} required>
          <SearchableSelect id={`${base}-ag`} name="agenciaId" options={agencias} defaultValue={agenciaId} onChange={setAgenciaId} placeholder="Escolha a conta" />
        </CampoForm>
        <CampoDeBusca compact aria-label="Buscar pelo nome do arquivo" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome do arquivo" />
        {lista.erro ? (
          <Aviso>{lista.erro}</Aviso>
        ) : lista.carregando ? (
          <p className="text-ui text-fg-muted">Carregando…</p>
        ) : lista.itens.length === 0 ? (
          <p className="text-ui text-fg-muted">{busca.trim() ? "Nenhum extrato com esse nome nos Arquivos da empresa." : "Nenhum extrato nos Arquivos da empresa."}</p>
        ) : (
          <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto" aria-label="Extratos nos Arquivos">
            {lista.itens.map((item) => {
              const situacao = situacoes[item.id];
              const marcado = escolhidos.includes(item.id);
              return (
                <li key={item.id} className="rounded-md border border-border p-3">
                  <Checkbox
                    id={`${base}-${item.id}`}
                    checked={marcado}
                    disabled={importando || item.jaImportado || situacao?.tipo === "importado" || (cheio && !marcado)}
                    onChange={(e) => alternar(item.id, e.target.checked)}
                    label={
                      <span className="flex flex-col">
                        <span className="flex flex-wrap items-center gap-2 text-ui font-medium text-fg">
                          {item.nome}
                          {item.jaImportado && <Selo tom="neutro">Já importado</Selo>}
                          {item.peloCliente && <Selo tom="marca">Enviado pelo cliente</Selo>}
                        </span>
                        <DetalheDoArquivo item={item} />
                      </span>
                    }
                  />
                  {situacao && <ResultadoDoArquivo situacao={situacao} ocupado={ocupado === item.id} onConfirmar={() => confirmar(item.id)} />}
                </li>
              );
            })}
          </ul>
        )}
        {lista.temMais && <p className="text-micro text-fg-muted">Mostrando os {MAX_NA_ESCOLHA} mais novos. Busque pelo nome para achar um mais antigo.</p>}
        {cheio && <p className="text-micro text-fg-muted">Até {MAX_POR_VEZ} arquivos de cada vez.</p>}
        {erro && (
          <p role="alert" className="text-helper text-danger">
            {erro}
          </p>
        )}
        <RodapeDaJanela>
          <Button type="button" variant="secondary" onClick={fechar}>
            Fechar
          </Button>
          <Button type="button" onClick={importarEscolhidos} loading={importando} loadingLabel="Importando…" disabled={escolhidos.length === 0}>
            {escolhidos.length > 1 ? `Importar ${escolhidos.length} arquivos` : "Importar"}
          </Button>
        </RodapeDaJanela>
      </div>
    </Modal>
  );
}

/**
 * O extrato que o cliente mandou pelo portal e ainda não foi importado (critério em
 * src/lib/contabil-core/extratoDosArquivos.ts): uma lista curta, com a conta em cima e um clique por arquivo.
 */
export function ExtratosDoClienteParaImportar({
  empresaId,
  agencias,
  itens,
  total,
}: {
  empresaId: string;
  agencias: Opcao[];
  itens: ExtratoNosArquivos[];
  total: number;
}) {
  const base = useId();
  const router = useRouter();
  const toast = useToast();
  const [agenciaId, setAgenciaId] = useState(agencias.length === 1 ? agencias[0].value : "");
  const [erro, setErro] = useState<string | null>(null);
  const { situacoes, ocupado, importar } = useImportarDosArquivos(empresaId);

  async function importarUm(id: string, confirmar: boolean) {
    setErro(null);
    if (!agenciaId) return setErro("Escolha a conta bancária do extrato.");
    const s = await importar(id, agenciaId, confirmar);
    if (s.tipo === "importado") {
      toast.success("Extrato importado.");
      router.refresh();
    }
  }

  if (itens.length === 0) return null;
  return (
    <ListaComTitulo
      titulo="Enviados pelo cliente para importar"
      contagem={total}
      rotuloDaContagem={total === 1 ? "1 extrato" : `${total} extratos`}
      dica={`Extratos que o cliente mandou pelo portal nos últimos ${DIAS_DO_PORTAL} dias e que ainda não entraram aqui: OFX, ou PDF e planilha com "extrato" no nome do arquivo ou da pasta.`}
      detalhe={total > itens.length ? `Mostrando ${itens.length}: os outros estão no "Importar dos Arquivos".` : undefined}
    >
      {(agencias.length > 1 || erro) && (
        <div className="flex flex-col gap-2 border-b border-border px-3 py-3">
          {agencias.length > 1 && (
            <div className="sm:w-1/2">
              <CampoForm label="Conta bancária" htmlFor={`${base}-ag`} required>
                <SearchableSelect id={`${base}-ag`} name="agenciaId" options={agencias} defaultValue={agenciaId} onChange={setAgenciaId} placeholder="Escolha a conta" />
              </CampoForm>
            </div>
          )}
          {erro && (
            <p role="alert" className="text-helper text-danger">
              {erro}
            </p>
          )}
        </div>
      )}
      <ul className="divide-y divide-border" aria-label="Extratos enviados pelo cliente">
        {itens.map((item) => {
          const situacao = situacoes[item.id];
          return (
            <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block text-ui font-medium text-fg">{item.nome}</span>
                <DetalheDoArquivo item={item} />
                {situacao && <ResultadoDoArquivo situacao={situacao} ocupado={ocupado === item.id} onConfirmar={() => importarUm(item.id, true)} />}
              </span>
              {!situacao && (
                <Button type="button" size="sm" variant="secondary" onClick={() => importarUm(item.id, false)} loading={ocupado === item.id} loadingLabel="Importando…" disabled={ocupado !== null}>
                  Importar
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </ListaComTitulo>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Download, FolderOpen } from "lucide-react";
import { BotaoDeOrdenar, CabecalhoQueOrdena } from "@/components/shared/CabecalhoQueOrdena";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { useNavegarSemRecarregar } from "@/components/shared/NavegacaoSemRecarregar";
import { Cartao, CartoesNoCelular, InfoDoCartao, TabelaNoDesktop } from "@/components/shared/ListaResponsiva";
import { formatarBytes } from "@/lib/fileSize";
import { formatCnpj, formatInstantDateTime } from "@/lib/format";
import { ARQUIVOS_POR_VEZ, ESPERA_DA_DIGITACAO_MS, MAXIMO_DE_ARQUIVOS, MINIMO_DO_TERMO, urlDaBusca } from "@/lib/drive/busca";
import { ordenarEmMemoria, proximaOrdem, type Ordem } from "@/lib/drive/ordem";
import { ROTULO_DAS_INTERNAS, dataRelativa, enderecoDoAchado, type ArquivoAchado } from "@/lib/drive/tela";
import { IconeDoArquivo } from "@/components/shared/IconeDoArquivo";

/**
 * A caixa da busca dos Arquivos, na tela inicial (09/11/2026). Desde 18/12/2026
 * (MEL-1476, decisão B1) filtra só empresas, pelo nome ou CNPJ: o arquivo em
 * todas as empresas tem página própria (`/arquivos/procurar`). Busca
 * sozinha 400 ms depois da última tecla — o Enter não espera — e navega sem
 * recarregar (`NavegacaoSemRecarregar`): a lista de antes fica esmaecida até a
 * nova chegar, e a caixa não perde o foco.
 *
 * Refinar o termo troca a entrada do histórico; entrar na busca e sair dela
 * criam uma, para o voltar do navegador levar de volta ao início dos Arquivos.
 */
export function CampoDaBuscaNosArquivos() {
  const caminho = usePathname();
  const params = useSearchParams();
  const query = params.toString();
  const naUrl = params.get("q") ?? "";
  const { ir } = useNavegarSemRecarregar();
  const [termo, setTermo] = useState(naUrl);
  // `enviado` é o termo que a URL tem ou vai ter: o último que esta caixa
  // mandou, ou o que chegou por fora. Quando a URL muda (`queryVista` é a
  // última que a caixa viu), o `q` igual ao mandado é eco da própria
  // digitação e não mexe na caixa — a pessoa pode ter digitado mais enquanto
  // a busca ia ao servidor. O que muda por fora (voltar do navegador, um link,
  // o filtro que saiu na frente da digitação) vale e reescreve a caixa.
  const [enviado, setEnviado] = useState(naUrl);
  const [queryVista, setQueryVista] = useState(query);
  if (query !== queryVista) {
    setQueryVista(query);
    if (naUrl !== enviado) {
      setEnviado(naUrl);
      setTermo(naUrl);
    }
  }

  function enviar(bruto: string) {
    const t = bruto.trim();
    if (t === enviado || (t.length > 0 && t.length < MINIMO_DO_TERMO)) return;
    setEnviado(t);
    ir(urlDaBusca(caminho, query, t), undefined, { substituir: t !== "" && enviado !== "" });
  }

  // A espera recomeça a cada tecla e a cada mudança da URL — assim o envio
  // sai sempre com a query da hora (o tipo escolhido no meio da digitação
  // vai junto) e não repete o que o Enter já mandou.
  useEffect(() => {
    const timer = setTimeout(() => enviar(termo), ESPERA_DA_DIGITACAO_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termo, enviado, query]);

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        // Do formulário, e não do estado: no "limpar" o envio vem antes de o
        // estado ser atualizado.
        enviar(String(new FormData(e.currentTarget).get("q") ?? ""));
      }}
    >
      <CampoDeBusca
        id="arquivos-busca-geral"
        name="q"
        compact
        value={termo}
        onChange={(e) => setTermo(e.target.value)}
        enviarAoLimpar
        maxLength={120}
        placeholder="Empresa ou CNPJ"
        aria-label="Filtrar as empresas pelo nome ou pelo CNPJ"
      />
    </form>
  );
}

const DATA: Intl.DateTimeFormatOptions = { dateStyle: "short" };
const DATA_E_HORA: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };
const ROTULO_CURTO_DO_VINCULO = { guia: "Guia", certidao: "Certidão" } as const;

/** Abrir no navegador (PDF, imagem) ou baixar — a mesma rota da lista da pasta. */
function enderecoDoArquivo(a: { id: string; previa: boolean }, baixar = false): string {
  return `/api/arquivos/${a.id}${a.previa && !baixar ? "?ver=1" : ""}`;
}

const COLUNAS_DOS_ACHADOS = [
  { chave: "nome", rotulo: "Arquivo" },
  { chave: "empresa", rotulo: "Empresa" },
  { chave: "pasta", rotulo: "Pasta" },
  { chave: "data", rotulo: "Modificado" },
  { chave: "tamanho", rotulo: "Tamanho" },
] as const;

function valorDoAchado(a: ArquivoAchado, coluna: string): string | number | null {
  if (coluna === "empresa") return a.empresa?.nome ?? ROTULO_DAS_INTERNAS;
  if (coluna === "pasta") return a.pastaRotulo;
  if (coluna === "data") return a.modificadoEm;
  if (coluna === "tamanho") return a.tamanho;
  return a.nome;
}

/**
 * Os arquivos achados na procura em todas as empresas (18/12/2026, MEL-1476,
 * B1). Chegam do mais novo ao mais velho; as colunas ordenam aqui mesmo, sem
 * procurar de novo (C1). Tabela no computador, cartões no celular, e o pé com
 * o "Mostrar mais" (de 50 em 50, até 200).
 */
export function ArquivosAchados({ itens, temMais, pagina, hoje }: { itens: ArquivoAchado[]; temMais: boolean; pagina: number; hoje: string }) {
  const [ordem, setOrdem] = useState<Ordem | null>(null);
  const linhas = ordenarEmMemoria(itens, ordem, valorDoAchado, (a) => a.nome);
  const sentidoDa = (chave: string) => (ordem?.por === chave ? ordem.sentido : chave === "data" && !ordem ? "desc" : null);
  const clicar = (chave: string) => setOrdem((atual) => proximaOrdem(atual ?? { por: "data", sentido: "desc" }, chave));
  const coluna = (chave: string, rotulo: string) => (
    <CabecalhoQueOrdena key={chave} rotulo={rotulo} sentido={sentidoDa(chave)} aoClicar={() => clicar(chave)} className="px-4 py-2.5 c41-a-esquerda" />
  );
  return (
    <>
      <TabelaNoDesktop padrao>
        <table className="w-full table-fixed min-w-[880px] text-ui">
          <colgroup>
            <col />
            <col className="w-[22%]" />
            <col className="w-[22%]" />
            <col className="w-[132px]" />
            <col className="w-[96px]" />
            <col className="w-[64px]" />
          </colgroup>
          <thead>
            <tr>
              {COLUNAS_DOS_ACHADOS.map((c) => coluna(c.chave, c.rotulo))}
              <th className="px-4 py-2.5">
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-surface">
            {linhas.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3 c41-a-esquerda">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <IconeDoArquivo nome={a.nome} />
                    <NomeDoArquivo a={a} className="truncate" />
                    {a.vinculo && (
                      <Selo tom="marca" className="shrink-0">
                        {ROTULO_CURTO_DO_VINCULO[a.vinculo]}
                      </Selo>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 c41-a-esquerda">
                  <EmpresaDoArquivo a={a} />
                </td>
                <td className="px-4 py-3 c41-a-esquerda">
                  {/* Duas linhas antes de cortar: o fim do caminho é a pasta
                      onde o arquivo está, e é ele que se procura. */}
                  <Link
                    href={enderecoDoAchado(a)}
                    data-dica={a.pastaRotulo}
                    className="block line-clamp-2 break-words text-fg-secondary hover:text-brand transition-colors"
                  >
                    {a.pastaRotulo}
                  </Link>
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-fg-secondary c41-a-esquerda" data-dica={formatInstantDateTime(new Date(a.modificadoEm), DATA_E_HORA)}>
                  {dataRelativa(a.modificadoEm, hoje).texto}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-fg-secondary c41-a-esquerda">{formatarBytes(a.tamanho)}</td>
                <td className="px-4 py-3 c41-a-esquerda">
                  <AcoesDoArquivo a={a} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>

      <div className="mb-2 flex justify-end md:hidden">
        <BotaoDeOrdenar opcoes={COLUNAS_DOS_ACHADOS.map((c) => ({ chave: c.chave, rotulo: c.rotulo, sentido: sentidoDa(c.chave), aoClicar: () => clicar(c.chave) }))} />
      </div>
      <CartoesNoCelular>
        {linhas.map((a) => (
          <Cartao key={a.id}>
            <div className="flex items-start gap-2.5">
              <IconeDoArquivo nome={a.nome} />
              <div className="min-w-0 flex-1">
                <NomeDoArquivo a={a} className="block break-words" />
                <InfoDoCartao>
                  {a.empresa?.nome ?? ROTULO_DAS_INTERNAS} ·{" "}
                  <Link href={enderecoDoAchado(a)} className="hover:text-brand">
                    {a.pastaRotulo}
                  </Link>
                </InfoDoCartao>
                <InfoDoCartao className="tabular-nums">
                  {formatInstantDateTime(new Date(a.modificadoEm), DATA_E_HORA)} · {formatarBytes(a.tamanho)}
                </InfoDoCartao>
                {a.vinculo && (
                  <Selo tom="marca" className="mt-1.5">
                    {ROTULO_CURTO_DO_VINCULO[a.vinculo]}
                  </Selo>
                )}
              </div>
              <AcoesDoArquivo a={a} grande />
            </div>
          </Cartao>
        ))}
      </CartoesNoCelular>

      {temMais && (
        // `p` filho direto do casco: no computador vira a faixa de baixo do
        // cartão (`.c41-casco > p`, globals.css).
        <p className="mt-3 md:mt-0 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-fs-2 text-fg-muted">
          {pagina * ARQUIVOS_POR_VEZ < MAXIMO_DE_ARQUIVOS ? (
            <>
              <span>Mostrando os {itens.length} mais recentes.</span>
              <MostrarMais parametro="pagina" leva={pagina} quantos={ARQUIVOS_POR_VEZ} />
            </>
          ) : (
            <span>
              Mostrando os {MAXIMO_DE_ARQUIVOS} mais recentes. Para achar o resto, junte mais uma palavra ao nome — o da empresa, por
              exemplo —, escolha a pasta ou um período.
            </span>
          )}
        </p>
      )}
    </>
  );
}

function NomeDoArquivo({ a, className }: { a: ArquivoAchado; className: string }) {
  return (
    <a
      href={enderecoDoArquivo(a)}
      target={a.previa ? "_blank" : undefined}
      rel="noreferrer"
      // A dica é o nome inteiro; o que o clique faz vai no nome acessível,
      // como na lista da pasta (auditoria de UX, 30/10/2026).
      data-dica={a.nome}
      aria-label={`${a.previa ? "Abrir" : "Baixar"} ${a.nome}`}
      className={`min-w-0 font-medium text-fg hover:text-brand transition-colors ${className}`}
    >
      {a.nome}
    </a>
  );
}

function EmpresaDoArquivo({ a }: { a: ArquivoAchado }) {
  if (!a.empresa) {
    return (
      <Link href="/arquivos/internas" className="block truncate text-fg-secondary hover:text-brand transition-colors">
        {ROTULO_DAS_INTERNAS}
      </Link>
    );
  }
  return (
    <>
      <Link href={`/arquivos/empresa/${a.empresa.id}`} className="block truncate text-fg hover:text-brand transition-colors">
        {a.empresa.nome}
      </Link>
      {a.empresa.cnpj && <span className="block text-micro text-fg-muted tabular-nums">{formatCnpj(a.empresa.cnpj)}</span>}
    </>
  );
}

function AcoesDoArquivo({ a, grande = false }: { a: ArquivoAchado; grande?: boolean }) {
  return (
    <MenuDeMaisAcoes fechaAoEscolher rotulo={`Ações do arquivo ${a.nome}`} size={grande ? "md" : "sm"}>
      <ItemDoMenu icone={<Download size={14} />} href={enderecoDoArquivo(a, true)} download>
        Baixar
      </ItemDoMenu>
      <ItemDoMenu icone={<FolderOpen size={14} />} href={enderecoDoAchado(a)}>
        Abrir a pasta
      </ItemDoMenu>
    </MenuDeMaisAcoes>
  );
}

/**
 * Mais uma leva na mesma lista (50 arquivos, 8 empresas), sem recarregar e sem
 * rolar: a pessoa continua de onde estava. Troca a entrada do histórico — é a
 * mesma busca, mais longa. `parametro` é o da URL que conta as levas da lista.
 *
 * São dois na tela desde 16/11/2026 (melhoria-716), e a transição é uma só
 * para a tela inteira: "Carregando…" fica só no que foi clicado — o outro
 * espera, desabilitado. O clique guarda a query em que saiu, e não um "estou
 * carregando": a lista troca no lugar, sem remontar este botão, e a marca
 * deixa de valer sozinha quando a URL muda.
 */
function MostrarMais({ parametro, leva, quantos }: { parametro: string; leva: number; quantos: number }) {
  const caminho = usePathname();
  const params = useSearchParams();
  const query = params.toString();
  const { ir, pendente } = useNavegarSemRecarregar();
  const [pedidoEm, setPedidoEm] = useState<string | null>(null);
  function irParaAProxima() {
    const q = new URLSearchParams(query);
    q.set(parametro, String(leva + 1));
    setPedidoEm(query);
    ir(`${caminho}?${q.toString()}`, undefined, { substituir: true });
  }
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onClick={irParaAProxima}
      loading={pendente && pedidoEm === query}
      disabled={pendente}
      loadingLabel="Carregando…"
    >
      Mostrar mais {quantos}
    </Button>
  );
}

/** O título de um grupo do resultado: uma faixa do cartão no computador; no celular, um título solto. */
function TituloDoGrupo({ children, comFioEmCima = false }: { children: React.ReactNode; comFioEmCima?: boolean }) {
  return (
    <h2 className={`mt-5 mb-2 min-w-0 break-words text-ui font-semibold text-fg md:m-0 md:border-b md:border-border md:px-4 md:py-2.5 ${comFioEmCima ? "md:border-t" : ""}`.trim()}>{children}</h2>
  );
}

/** Um anexo de outra tela achado pela busca (o tipo de `buscarNoDoConnect`, sem importar o servidor). */
export type AnexoDasTelasNaTela = {
  id: string;
  nome: string;
  contexto: string;
  origem: string;
  enviadoEm: string;
  enviadoPor: string | null;
  peloCliente: boolean;
  baixar: string;
  abrirNaOrigem: string | null;
  empresa: { id: string; nome: string } | null;
};

/**
 * Os anexos das outras telas com o termo no nome (17/12/2026): o contrato que
 * foi numa transferência, o comprovante de uma pendência. Eles moram na tela de
 * origem e aparecem na pasta "Do Connect" de cada empresa; aqui, sem precisar
 * saber de que empresa são. Baixar é pela rota da própria tela, que confere o
 * acesso de novo.
 */
export function AnexosDasTelasAchados({ itens, temMais, termo }: { itens: AnexoDasTelasNaTela[]; temMais: boolean; termo: string }) {
  if (itens.length === 0) return null;
  const onde = (a: AnexoDasTelasNaTela) =>
    a.abrirNaOrigem ? (
      <Link href={a.abrirNaOrigem} className="block line-clamp-2 break-words text-fg-secondary hover:text-brand transition-colors">
        {a.origem} › {a.contexto}
      </Link>
    ) : (
      <span className="block line-clamp-2 break-words text-fg-secondary">
        {a.origem} › {a.contexto}
      </span>
    );
  const empresa = (a: AnexoDasTelasNaTela) =>
    a.empresa ? (
      <Link href={`/arquivos/empresa/${a.empresa.id}?pasta=do-connect`} className="block truncate text-fg hover:text-brand transition-colors">
        {a.empresa.nome}
      </Link>
    ) : (
      <span className="text-fg-muted">—</span>
    );
  return (
    <>
      <TituloDoGrupo comFioEmCima>Nas outras telas do Connect</TituloDoGrupo>
      <TabelaNoDesktop padrao>
        <table className="w-full table-fixed text-ui">
          <colgroup>
            <col />
            <col className="w-1/5" />
            <col className="w-3/10" />
            <col className="w-32" />
          </colgroup>
          <thead>
            <tr>
              <th className="px-4 py-2.5 c41-a-esquerda">Arquivo</th>
              <th className="px-4 py-2.5 c41-a-esquerda">Empresa</th>
              <th className="px-4 py-2.5 c41-a-esquerda">Onde está</th>
              <th className="px-4 py-2.5 c41-a-esquerda">Enviado em</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-surface">
            {itens.map((a) => (
              <tr key={`${a.origem}-${a.id}`}>
                <td className="px-4 py-3 c41-a-esquerda">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <IconeDoArquivo nome={a.nome} />
                    <a href={a.baixar} className="truncate font-medium text-fg hover:text-brand transition-colors" data-dica="Baixar">
                      {a.nome}
                    </a>
                  </div>
                </td>
                <td className="px-4 py-3 c41-a-esquerda">{empresa(a)}</td>
                <td className="px-4 py-3 c41-a-esquerda">{onde(a)}</td>
                <td className="px-4 py-3 whitespace-nowrap text-fg-secondary c41-a-esquerda" data-dica={a.peloCliente ? "Enviado pelo cliente" : (a.enviadoPor ?? undefined)}>
                  {formatInstantDateTime(new Date(a.enviadoEm), DATA)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>
      <CartoesNoCelular>
        {itens.map((a) => (
          <Cartao key={`${a.origem}-${a.id}`}>
            <div className="flex items-start gap-2.5">
              <IconeDoArquivo nome={a.nome} />
              <div className="min-w-0 flex-1">
                <a href={a.baixar} className="block break-words font-medium text-fg hover:text-brand">
                  {a.nome}
                </a>
                <InfoDoCartao>{a.empresa?.nome ?? "—"}</InfoDoCartao>
                <InfoDoCartao>{onde(a)}</InfoDoCartao>
                <InfoDoCartao className="tabular-nums">{formatInstantDateTime(new Date(a.enviadoEm), DATA_E_HORA)}</InfoDoCartao>
              </div>
            </div>
          </Cartao>
        ))}
      </CartoesNoCelular>
      {temMais && (
        <p className="mt-3 md:mt-0 text-fs-2 text-fg-muted">
          Mostrando os mais recentes. Para achar o resto, junte mais uma palavra a “{termo}”, como o nome da empresa.
        </p>
      )}
    </>
  );
}

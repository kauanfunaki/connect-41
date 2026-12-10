import Link from "next/link";
import { Plus, Upload } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { REGRAS_MOVEIS, UFS, dataNoAno, ehRegraMovel } from "@/lib/dp2/feriados";
import { FERIADOS_DO_BRASIL } from "@/lib/dp2/feriadosDoBrasil";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { cadastrarFeriadoAction, excluirFeriadoAction, importarFeriadosAction } from "@/app/(app)/dp2/actions";
import { editarFeriadoLocalAction } from "@/app/(app)/dp2/acoes/configuracao";
import { JanelaDaConfiguracao, LinhaQueAbre, MenuDaLinha } from "@/app/(app)/dp2/configuracao/pecas";
import { casaComABusca } from "@/app/(app)/dp2/configuracao/endereco";
import { CamposDoFeriadoLocal, ImportarFeriados } from "./camposLocais";

export type ParametrosDosLocais = { ano: number; uf?: string; origem?: string; busca?: string; novo?: string; importar?: string; feriado?: string };

const br = (iso: string) => iso.split("-").reverse().join("/");

/**
 * Aba Locais de Configurações › Feriados (09/12/2026, MEL-1280, escolha
 * FER-L1): os feriados estaduais e municipais, por UF e município. Moravam na
 * Configuração da empresa do DP, que agora só os mostra em leitura ("Feriados
 * que valem aqui"): um cadastro por município serve a todas as empresas dele.
 * O dado continua o mesmo (Dp2Feriado), com a base pronta do Connect
 * (estaduais das 27 UFs e municipais das capitais) ao lado, em leitura.
 *
 * Quem grava é quem gravava feriado no DP (o DP com nível de agir na
 * Configuração da empresa); quem só vê o DP vê a lista sem os botões.
 */
export async function AbaLocais({ tenantId, p, grava, enderecoDaAba }: { tenantId: string; p: ParametrosDosLocais; grava: boolean; enderecoDaAba: (campos?: Record<string, string | undefined>) => string }) {
  const uf = p.uf && (UFS as readonly string[]).includes(p.uf) ? p.uf : null;
  const origem = p.origem === "cadastrados" || p.origem === "base" ? p.origem : null;
  const cadastrados = await getPrisma().dp2Feriado.findMany({ where: { tenantId, ...(uf ? { uf } : {}) }, orderBy: [{ uf: "asc" }, { municipio: "asc" }] });
  const linhas = [
    ...(origem === "base"
      ? []
      : cadastrados.map((f) => ({
          id: f.id as string | null,
          nome: f.nome,
          uf: f.uf,
          codMunicipioIbge: f.codMunicipioIbge,
          municipio: f.municipio,
          data: f.data ? f.data.toISOString().slice(0, 10) : null,
          fixo: f.fixo,
          regra: ehRegraMovel(f.regra) ? f.regra : null,
          lei: "",
        }))),
    ...(origem === "cadastrados" ? [] : FERIADOS_DO_BRASIL.filter((f) => !uf || f.uf === uf).map((f) => ({ ...f, id: null as string | null, municipio: f.municipio ?? null }))),
  ]
    .map((f) => ({ ...f, dataNoAno: dataNoAno(f, p.ano) }))
    .filter((f): f is typeof f & { dataNoAno: string } => f.dataNoAno !== null && casaComABusca(p.busca ?? "", f.nome, f.municipio, f.codMunicipioIbge))
    .sort((a, b) => a.uf.localeCompare(b.uf) || a.dataNoAno.localeCompare(b.dataNoAno));
  const aberto = p.feriado ? cadastrados.find((f) => f.id === p.feriado) : undefined;
  const fechar = enderecoDaAba({ uf: uf ?? undefined, origem: origem ?? undefined, q: p.busca });

  return (
    <>
      <CascoDaTabela
        contagem={contarItens(linhas.length, "feriado", "feriados")}
        busca={<DebouncedSearchInput paramName="q" placeholder="Buscar feriado ou município" aria-label="Buscar feriado ou município" className="w-full" />}
        filtros={
          <FiltrosDaTela
            naBarra
            campos={[
              { chave: "uf", rotulo: "UF", vazioLabel: "Todas", opcoes: UFS.map((u) => ({ value: u, label: u })) },
              {
                chave: "origem",
                rotulo: "Origem",
                vazioLabel: "Todas",
                opcoes: [
                  { value: "cadastrados", label: "Cadastrados pelo escritório" },
                  { value: "base", label: "Base do Connect" },
                ],
              },
              { chave: "ano", rotulo: "Ano", vazioLabel: String(new Date().getUTCFullYear()), sempreVisivel: true, opcoes: [p.ano - 1, p.ano + 1].map((a) => ({ value: String(a), label: String(a) })) },
            ]}
          />
        }
        acoes={
          grava && (
            <span className="inline-flex items-center gap-2">
              <Button href={enderecoDaAba({ uf: uf ?? undefined, origem: origem ?? undefined, q: p.busca, importar: "1" })} scroll={false} size="sm" variant="secondary">
                <Upload size={14} aria-hidden /> Importar
              </Button>
              <Button href={enderecoDaAba({ uf: uf ?? undefined, origem: origem ?? undefined, q: p.busca, novo: "1" })} scroll={false} size="sm">
                <Plus size={14} aria-hidden /> Novo feriado
              </Button>
            </span>
          )
        }
      >
        {linhas.length === 0 ? (
          <EmptyState title={p.busca ? "Nenhum feriado com essa busca" : "Nenhum feriado local"} description="Os estaduais e municipais somam aos nacionais no DSR, no vale-transporte e na contagem de dias das empresas da UF e do município." />
        ) : (
          <TabelaPadrao>
            <table className="w-full min-w-180">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Data em {p.ano}</th>
                  <th>Feriado</th>
                  <th className={COLUNA_PELO_CONTEUDO}>UF</th>
                  <th>Município</th>
                  <th>Origem</th>
                  <CabecalhoDeAcoes />
                </tr>
              </thead>
              <tbody>
                {linhas.map((f) => {
                  const href = f.id ? enderecoDaAba({ uf: uf ?? undefined, origem: origem ?? undefined, q: p.busca, feriado: f.id }) : null;
                  const celulas = (
                    <>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{br(f.dataNoAno)}</td>
                      <td>
                        {href && grava ? (
                          <Link href={href} scroll={false} className="font-medium text-fg hover:underline">
                            <TextoDaCelula largura="max-w-72">{f.nome}</TextoDaCelula>
                          </Link>
                        ) : (
                          <TextoDaCelula largura="max-w-72">{f.nome}</TextoDaCelula>
                        )}
                        {f.regra && <span className="block text-helper text-fg-muted">Móvel ({REGRAS_MOVEIS[f.regra].nome.toLowerCase()})</span>}
                      </td>
                      <td className={COLUNA_PELO_CONTEUDO}>{f.uf}</td>
                      <td>{f.codMunicipioIbge ? `${f.municipio ?? "—"} (${f.codMunicipioIbge})` : <span className="text-fg-muted">Estadual</span>}</td>
                      <td>{f.id ? "Cadastrado" : <span title={f.lei}>Base do Connect{f.lei ? ` · ${f.lei}` : ""}</span>}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>
                        {f.id && grava && (
                          <MenuDaLinha acao={excluirFeriadoAction} campos={{ id: f.id }} titulo="Excluir o feriado?" texto={`"${f.nome}" deixa de contar no DSR e no vale-transporte das empresas ${f.codMunicipioIbge ? "do município" : "da UF"}.`} />
                        )}
                      </td>
                    </>
                  );
                  const key = `${f.id ?? `${f.uf}-${f.codMunicipioIbge ?? ""}-${f.nome}`}-${f.dataNoAno}`;
                  return href && grava ? (
                    <LinhaQueAbre key={key} href={href}>
                      {celulas}
                    </LinhaQueAbre>
                  ) : (
                    <tr key={key} className="border-b border-border-soft">
                      {celulas}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>

      {grava && (p.novo === "1" || aberto) && (
        <JanelaDaConfiguracao
          titulo={aberto ? `Feriado: ${aberto.nome}` : "Novo feriado estadual ou municipal"}
          acao={aberto ? editarFeriadoLocalAction : cadastrarFeriadoAction}
          rotulo={aberto ? "Salvar alterações" : "Cadastrar feriado"}
          fecharHref={fechar}
        >
          {aberto && <input type="hidden" name="id" value={aberto.id} />}
          <CamposDoFeriadoLocal
            ufPadrao={uf ?? ""}
            feriado={
              aberto
                ? { nome: aberto.nome, uf: aberto.uf, codMunicipioIbge: aberto.codMunicipioIbge, municipio: aberto.municipio, data: aberto.data ? aberto.data.toISOString().slice(0, 10) : null, fixo: aberto.fixo, regra: aberto.regra }
                : undefined
            }
          />
        </JanelaDaConfiguracao>
      )}
      {grava && p.importar === "1" && (
        <JanelaDaConfiguracao titulo="Importar feriados" acao={importarFeriadosAction} rotulo="Importar as linhas válidas" fecharHref={fechar} largura="max-w-3xl">
          <ImportarFeriados />
        </JanelaDaConfiguracao>
      )}
    </>
  );
}

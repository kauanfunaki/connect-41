// A seção "Atestados e faltas" de DP › Colaboradores (08/12/2026, decisão do
// Kauan no DP único, MIG-1173: "é feito dentro do DP, precisa ter uma forma de
// verificar isso por lá"). A lista do período (a pílula de Período, o mês de
// hoje por padrão) e o lançamento. As regras estão em src/lib/dp2/ausencias.ts.
// Componente do servidor num arquivo próprio, como os Consignados.

import { Secao, TD, TH, TR } from "@/components/dp2/Secao";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { PilulaDePeriodo } from "@/components/shared/PilulasDeData";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { Button } from "@/components/ui/Button";
import { CampoData } from "@/components/ui/CampoData";
import { CampoForm } from "@/components/ui/CampoForm";
import { Checkbox } from "@/components/ui/Checkbox";
import { FileDropzoneField } from "@/components/ui/FileDropzoneField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Selo } from "@/components/ui/Selo";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { getPrisma } from "@/lib/prisma";
import { periodoPadraoDaLista, periodoPorExtensoDaAusencia, rotuloDaAusencia, TETO_DO_ARQUIVO_DO_ATESTADO_MB } from "@/lib/dp2/ausencias";
import { excluirAusenciaAction, registrarAusenciaAction } from "@/app/(app)/dp2/acoes/ausencias";

const ehData = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function AtestadosEFaltas({
  tenantId,
  companyId,
  podeAgir,
  semFolha = null,
  verCid,
  pessoas,
  hoje,
  de: dePedido,
  ate: atePedido,
}: {
  tenantId: string;
  companyId: string;
  podeAgir: boolean;
  /** Só pelo "Também em…" (08/12/2026, BUG-1273): o lançamento aparece desabilitado, com este motivo. */
  semFolha?: string | null;
  /** O CID é dado de saúde: só com a permissão de dados médicos. */
  verCid: boolean;
  /** Os colaboradores ativos com contrato no DP, para o lançamento. */
  pessoas: { id: string; name: string }[];
  hoje: string;
  de?: string;
  ate?: string;
}) {
  const padrao = periodoPadraoDaLista(hoje);
  const de = ehData(dePedido) ? dePedido : padrao.de;
  const ate = ehData(atePedido) && atePedido >= de ? atePedido : ehData(dePedido) ? de : padrao.ate;
  let lancamentos: { id: string; tipo: string; inicio: Date; fim: Date; abonada: boolean; cid: string | null; motivo: string | null; documentoId: string | null; person: { name: string } }[] = [];
  let disponivel = true;
  try {
    lancamentos = await getPrisma().dp2Ausencia.findMany({
      where: { tenantId, companyId, inicio: { lte: new Date(`${ate}T00:00:00Z`) }, fim: { gte: new Date(`${de}T00:00:00Z`) } },
      select: { id: true, tipo: true, inicio: true, fim: true, abonada: true, cid: true, motivo: true, documentoId: true, person: { select: { name: true } } },
      orderBy: [{ inicio: "desc" }, { createdAt: "desc" }],
      take: 300,
    });
  } catch (err) {
    // Sem a tabela (deploy antes da migration): a seção diz e o resto da tela abre.
    console.error("[dp2] atestados e faltas", err);
    disponivel = false;
  }

  return (
    <Secao
      titulo="Atestados e faltas"
      contagem={disponivel ? lancamentos.length : undefined}
      apoio="O atestado (período, CID e arquivo opcionais) e a falta do dia, abonada ou não. O atestado e a falta abonada não descontam e contam como ausência na Academia e no Meu dia. A falta injustificada entra como 1 dia na rubrica de faltas da competência do mês (o DSR da falta, se houver, lance na competência). Atestado de mais de 15 dias seguidos é afastamento: lance o S-2230 em DP › eSocial."
      acao={<PilulaDePeriodo de={de} ate={ate} nomeDe="ausDe" nomeAte="ausAte" />}
    >
      {!disponivel ? (
        <VazioDeSecao>Ainda não dá para lançar: falta atualizar o banco (migration).</VazioDeSecao>
      ) : lancamentos.length === 0 ? (
        <VazioDeSecao>Nenhum atestado ou falta em {periodoPorExtensoDaAusencia(de, ate)}.</VazioDeSecao>
      ) : (
        <TabelaPadrao className="mb-4">
          <table className="w-full min-w-3xl">
            <thead>
              <tr>
                <th className={TH}>Colaborador</th>
                <th className={TH}>Tipo</th>
                <th className={TH}>Período</th>
                <th className={TH}>CID</th>
                <th className={TH}>Motivo</th>
                <th className={TH}>
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lancamentos.map((l) => {
                const inicio = iso(l.inicio);
                const fim = iso(l.fim);
                const injustificada = l.tipo === "FALTA" && !l.abonada;
                return (
                  <tr key={l.id} className={TR}>
                    <td className={`${TD} align-middle`}>{l.person.name}</td>
                    <td className={`${TD} align-middle`}>
                      <Selo tom={injustificada ? "perigo" : l.tipo === "ATESTADO" ? "marca" : "neutro"}>{rotuloDaAusencia({ tipo: l.tipo, abonada: l.abonada, inicio, fim })}</Selo>
                    </td>
                    <td className={`${TD} align-middle tabular-nums`}>{periodoPorExtensoDaAusencia(inicio, fim)}</td>
                    <td className={`${TD} align-middle`}>{!l.cid ? <span className="text-fg-muted">—</span> : verCid ? l.cid : <span className="text-fg-muted">Restrito</span>}</td>
                    <td className={`${TD} align-middle max-w-72 truncate`} title={l.motivo ?? undefined}>
                      {l.motivo ?? <span className="text-fg-muted">—</span>}
                    </td>
                    <td className={TD}>
                      <span className="inline-flex gap-2">
                        {l.documentoId && (
                          <Button href={`/api/documents/${l.documentoId}`} variant="secondary" size="sm">
                            Atestado
                          </Button>
                        )}
                        {podeAgir && (
                          <FormularioDoDp2
                            acao={excluirAusenciaAction}
                            rotulo="Excluir"
                            rotuloEnviando="Excluindo…"
                            variante="secondary"
                            tamanho="sm"
                            confirmar={{
                              titulo: "Excluir o lançamento?",
                              texto: injustificada
                                ? "A falta sai da ficha e o dia sai da rubrica de faltas da competência (se ela não estiver fechada). Calcule a folha de novo."
                                : "Sai da ficha do colaborador e deixa de contar como ausência. O arquivo do atestado continua nos documentos da pessoa.",
                              rotulo: "Excluir",
                            }}
                          >
                            <input type="hidden" name="ausenciaId" value={l.id} />
                          </FormularioDoDp2>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
      {(podeAgir || semFolha) && disponivel && pessoas.length > 0 && (
        <FormularioDoDp2 acao={registrarAusenciaAction} rotulo="Lançar" rotuloEnviando="Lançando…" variante="secondary" bloqueado={podeAgir ? undefined : (semFolha ?? undefined)}>
          <input type="hidden" name="companyId" value={companyId} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <CampoForm label="Colaborador" htmlFor="au-personId">
              <Select id="au-personId" name="personId" defaultValue="" required>
                <option value="" disabled>
                  Escolha…
                </option>
                {pessoas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Tipo" htmlFor="au-tipo">
              <Select id="au-tipo" name="tipo" defaultValue="ATESTADO">
                <option value="ATESTADO">Atestado</option>
                <option value="FALTA">Falta</option>
              </Select>
            </CampoForm>
            <CampoForm label="Dia (ou primeiro dia do atestado)" htmlFor="au-inicio">
              <CampoData id="au-inicio" name="inicio" required />
            </CampoForm>
            <CampoForm label="Último dia do atestado" htmlFor="au-fim" dica="Só no atestado de mais de um dia. Em branco, é um dia só.">
              <CampoData id="au-fim" name="fim" />
            </CampoForm>
            <CampoForm label="CID" htmlFor="au-cid" dica="Só no atestado, se veio: uma letra e dois números (J11 ou M54.5). É dado de saúde: aparece só para quem tem a permissão de dados médicos.">
              <Input id="au-cid" name="cid" maxLength={8} autoComplete="off" />
            </CampoForm>
            <CampoForm label="Motivo" htmlFor="au-motivo" className="sm:col-span-1 lg:col-span-3" dica="Obrigatório na falta: explica o abono ou o desconto.">
              <Input id="au-motivo" name="motivo" maxLength={300} />
            </CampoForm>
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Checkbox id="au-abonada" name="abonada" label="Falta justificada ou abonada (não desconta)" helper="Só na falta. Sem marcar, a falta é injustificada: desconta 1 dia na competência do mês." />
            <CampoForm label="Arquivo do atestado" htmlFor="au-arquivo" dica="Opcional. Fica nos documentos da pessoa, com acesso só para quem tem a permissão de dados médicos.">
              <FileDropzoneField id="au-arquivo" name="arquivo" accept=".pdf,.jpg,.jpeg,.png,.webp" maxSizeMb={TETO_DO_ARQUIVO_DO_ATESTADO_MB} compacto convite="Anexar o atestado (PDF ou imagem)" />
            </CampoForm>
          </div>
        </FormularioDoDp2>
      )}
    </Secao>
  );
}

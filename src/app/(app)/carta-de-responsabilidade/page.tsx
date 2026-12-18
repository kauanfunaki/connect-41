import { CheckCheck, Clock, FileSignature } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { Aviso } from "@/components/ui/Aviso";
import { BotaoDoLote, ModeloDaCarta } from "@/components/contabil/onda2/Carta";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { formatCnpj, formatInstantDateTime } from "@/lib/format";
import { saoPauloParts } from "@/lib/agenda";
import { rotaDoEnvio } from "@/lib/envios/regras";
import { MODULO_CARTA, situacaoDaCarta, type SituacaoDaCarta, CARTAS_POR_LOTE } from "@/lib/contabil/carta/regras";
import { carteiraDoContabil, cartasDoExercicio, modeloDaCarta } from "@/lib/contabil/carta/servidor";
import { gerarCartas, guardarAceitas, restaurarModelo, salvarModelo } from "./actions";

export const dynamic = "force-dynamic";

const SITUACAO: Record<SituacaoDaCarta, { rotulo: string; tom: TomDoSelo }> = {
  sem_carta: { rotulo: "Sem carta", tom: "neutro" },
  aguardando: { rotulo: "Aguardando aceite", tom: "atencao" },
  aceita: { rotulo: "Aceita", tom: "sucesso" },
  guardada: { rotulo: "Aceita e guardada", tom: "sucesso" },
};

/**
 * Carta de responsabilidade (18/12/2026, FUN-1468): o modelo do escritório, a
 * geração em lote para a carteira do Contábil num exercício, o envio pelo
 * portal pedindo o aceite e a guarda das aceitas nos Arquivos. Receita 4
 * (faixa de totais) e 1 (lista).
 */
export default async function CartaDeResponsabilidadePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_CARTA);
  const params = await searchParams;
  const tenantId = ctx.tenantId!;
  const anoAtual = saoPauloParts(new Date()).year;
  const pedido = Number(params.exercicio);
  // O exercício padrão é o do ano anterior: a carta é do balanço que fecha agora.
  const exercicio = Number.isInteger(pedido) && pedido >= 2000 && pedido <= 2100 ? pedido : anoAtual - 1;

  const [carteira, cartas, modelo, podeAgir, podeGerir] = await Promise.all([
    carteiraDoContabil(tenantId),
    cartasDoExercicio(tenantId, exercicio),
    modeloDaCarta(tenantId),
    podeNoModulo(ctx, MODULO_CARTA, "agir"),
    podeNoModulo(ctx, MODULO_CARTA, "gerir"),
  ]);
  const porEmpresa = new Map(cartas.map((c) => [c.companyId, c]));
  const linhas = carteira.map((e) => {
    const c = porEmpresa.get(e.id) ?? null;
    return { empresa: e, carta: c, situacao: situacaoDaCarta(c ? { clientDocumentId: c.clientDocumentId, aceitaEm: c.aceite?.em ?? null, arquivoAssinadoId: c.arquivoAssinadoId } : null) };
  });
  const conta = (s: SituacaoDaCarta[]) => linhas.filter((l) => s.includes(l.situacao)).length;
  const semCarta = conta(["sem_carta"]);
  const aGuardar = conta(["aceita"]);
  const anos = Array.from({ length: 5 }, (_, i) => anoAtual - i);

  return (
    <PageContainer>
      <PageHeader
        title="Carta de responsabilidade"
        meta={`Exercício ${exercicio}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {podeGerir && <ModeloDaCarta titulo={modelo.titulo} texto={modelo.texto} personalizado={modelo.personalizado} action={salvarModelo} restaurar={restaurarModelo} />}
            {podeAgir && aGuardar > 0 && (
              <BotaoDoLote
                variante="secondary"
                rotulo="Guardar as aceitas"
                titulo={`Guardar ${aGuardar} carta(s) aceita(s)?`}
                descricao="Cada carta aceita vira um PDF com o registro do aceite, guardado na pasta Contábil da empresa nos Arquivos."
                action={guardarAceitas.bind(null, exercicio)}
              />
            )}
            {podeAgir && semCarta > 0 && (
              <BotaoDoLote
                rotulo="Gerar cartas"
                titulo={`Gerar as cartas do exercício ${exercicio}?`}
                descricao={`Para cada empresa da carteira sem carta (até ${CARTAS_POR_LOTE} por vez): o PDF vai para a pasta Contábil nos Arquivos e um envio pedindo o aceite é publicado no portal da empresa. Nenhum e-mail é enviado.`}
                action={gerarCartas.bind(null, exercicio)}
              />
            )}
          </div>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <FormularioDeFiltro action="/carta-de-responsabilidade" className="flex items-center gap-2">
          <Select name="exercicio" defaultValue={String(exercicio)} compact aria-label="Exercício" className="w-28">
            {anos.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Select>
          <Button type="submit" variant="secondary" size="sm">
            Aplicar
          </Button>
        </FormularioDeFiltro>
      </div>

      {!modelo.personalizado && (
        <Aviso tom="info" className="mb-4">
          As cartas saem com o texto padrão do Connect. Confira em “Modelo da carta” antes de gerar o lote.
        </Aviso>
      )}

      <FaixaDeTotais
        className="mb-4"
        itens={[
          { rotulo: "Carteira do Contábil", valor: String(linhas.length), icone: <FileSignature /> },
          { rotulo: "Sem carta", valor: String(semCarta), icone: <FileSignature />, tom: semCarta > 0 ? "text-fg-muted" : undefined },
          { rotulo: "Aguardando aceite", valor: String(conta(["aguardando"])), icone: <Clock />, tom: "text-warning-fg" },
          { rotulo: "Aceitas", valor: String(conta(["aceita", "guardada"])), icone: <CheckCheck />, tom: "text-success-fg", detalhe: aGuardar > 0 ? `${aGuardar} a guardar nos Arquivos` : undefined },
        ]}
      />

      <ListaComTitulo titulo="Empresas da carteira" contagem={linhas.length}>
        {linhas.length === 0 ? (
          <EmptyState icon={<FileSignature />} title="Nenhuma empresa na carteira do Contábil" description="A carteira é das empresas ativas com o serviço Contábil ativo no cadastro." />
        ) : (
          <TabelaPadrao className="rounded-t-none border-0">
            <table className="w-full">
              <thead>
                <tr>
                  <th>Empresa</th>
                  <th className={COLUNA_PELO_CONTEUDO}>CNPJ</th>
                  <th>Responsável</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Envio</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map(({ empresa, carta, situacao }) => (
                  <tr key={empresa.id}>
                    <td>
                      <TextoDaCelula linhas={2}>{empresa.nome}</TextoDaCelula>
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>{empresa.cnpj ? formatCnpj(empresa.cnpj) : <span className="text-fg-muted">—</span>}</td>
                    <td>{carta ? <TextoDaCelula linhas={2}>{carta.responsavel}</TextoDaCelula> : <span className="text-fg-muted">—</span>}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <Selo tom={SITUACAO[situacao].tom}>{SITUACAO[situacao].rotulo}</Selo>
                      {carta?.aceite && (
                        <span className="block text-helper text-fg-muted">
                          {carta.aceite.nome ?? "—"}, {formatInstantDateTime(carta.aceite.em)}
                        </span>
                      )}
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      {carta?.clientDocumentId ? (
                        <Button href={rotaDoEnvio(carta.clientDocumentId)} variant="link" size="sm">
                          Abrir envio
                        </Button>
                      ) : (
                        <span className="text-fg-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </ListaComTitulo>
    </PageContainer>
  );
}

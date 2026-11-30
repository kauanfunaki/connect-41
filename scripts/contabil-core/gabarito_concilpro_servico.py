"""Gabarito do serviço do ConcilPro (Bloco D, Fase D3b, 30/11/2026).

Plugin do pytest: roda os testes do original (dev41tech/contabil-core) do ConcilPro que não são do leitor
(`test_concilpro_auth.py`, `test_concilpro_empresa_scope.py`, `test_concilpro_export_lancamentos.py` e
`test_concilpro_correcoes.py`) e grava cada chamada das rotas de `src/api/v1/concilpro.py` (as consultas e as
exportações) e das funções puras que a suíte chama (`_calcular_posicao_fornecedor`, `_celula_texto_segura`,
`_is_open`): a entrada (as linhas do ConcilPro que a rota leu e os parâmetros) e a saída exata (a resposta, ou
o 404). Depois acrescenta, com semente fixa:
- PROCESSAMENTO (`_processar_arquivo_background`, do envio ao resultado gravado): o Razão já lido (o que
  `parsear_arquivo_razao`, a consolidação e a classificação devolvem) inventado, e os arquivos fictícios do
  gabarito da D3a (`concilpro/gabarito/`) lidos de verdade com a IA desligada. A saída é o que ficou gravado:
  o arquivo, os fornecedores e os lançamentos, depois da conciliação FIFO e da posição; ou o ERRO;
- ENVIO (`upload_arquivo`): o arquivo novo e o repetido em cada estado (PROCESSANDO com e sem fornecedores,
  CONCLUIDO com e sem, ERRO), com a resposta e o que ficou do arquivo e dos filhos;
- CONSULTAS E EXPORTAÇÕES em mundos inventados (duas empresas, arquivos, fornecedores, lançamentos e
  divergências), cada rota com os parâmetros de cada ramo;
- chamadas diretas de `_moeda`, `_saldo_anterior_assinado`, `_calcular_posicao_fornecedor`,
  `_converter_data_br` e `_celula_texto_segura`.
O porte em TypeScript repete tudo em `src/lib/contabil-core/concilpro/servico.test.ts`.

O ARQUIVO das exportações: o CSV e o TXT como texto (o UTF-8 com o BOM, decodificado); o XLSX lido de volta
pelo openpyxl (o título da folha, o valor de cada célula, o negrito, os formatos e, aqui, também a cor do
texto e do fundo do cabeçalho e a largura das colunas). O porte compara o CONTEÚDO, não os bytes.

COMO A SAÍDA É GRAVADA: a rota original roda num SQLite em memória montado só com a entrada; o processamento,
numa sessão síncrona com o `autocommit=False, autoflush=False` do `SyncSessionLocal` (o que faz a conciliação
do último fornecedor não ver os lançamentos dele, como na produção). As chamadas da suíte também rodam assim,
e o resultado tem de ser igual ao da suíte (senão o plugin aborta).

Onde o SQLite difere do PostgreSQL da produção, o banco montado faz como o PostgreSQL:
- `Numeric(15,2)` guarda o valor arredondado para 2 casas, meio para longe do zero, e recusa o que passa de
  13 dígitos inteiros ("numeric field overflow"); o texto mais longo que o `String(n)` é recusado;
- `ORDER BY valor_a_pagar DESC` põe o nulo primeiro;
- os empates das ordens (e a lista de divergências, que não tem ordem) saem na ordem de gravação (o id).

Uso, a partir da raiz do contabil-core (o `-I` ignora o PYTHONPATH, então o caminho do plugin entra pelo `-c`):
    GABARITO_DIR=<connect>/src/lib/contabil-core/concilpro/gabarito/servico \\
        python -I -B -W ignore -c "import sys; sys.path.insert(0, '<connect>/scripts/contabil-core'); import pytest; \\
        sys.exit(pytest.main(['-q', '-p', 'no:cacheprovider', '-p', 'gabarito_concilpro_servico', \\
        'tests/integration/test_concilpro_auth.py', 'tests/integration/test_concilpro_empresa_scope.py', \\
        'tests/integration/test_concilpro_export_lancamentos.py', 'tests/unit/test_concilpro_correcoes.py']))"
"""
from __future__ import annotations

import asyncio
import copy
import functools
import hashlib
import inspect
import io
import json
import os
import random
import re
import sys
import uuid
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

os.environ.setdefault("SECRET_KEY", "gabarito-local-sem-segredo-0123456789abcdef")
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gabarito_cruzamento import sanitizar_texto  # noqa: E402
from gabarito_revisao import _escrever_partes  # noqa: E402

_EM: dict = {"pg": False, "gerando": False}
_MUNDOS: dict[str, dict] = {}
_DA_SUITE: list[tuple[str, dict, dict]] = []
_PUROS_DA_SUITE: list[dict] = []
casos: list[dict] = []

AQUI = os.path.dirname(os.path.abspath(__file__))
PASTA_D3A = os.path.join(AQUI, "..", "..", "src", "lib", "contabil-core", "concilpro", "gabarito")
CENTAVO = Decimal("0.01")


# ─── Codificação ─────────────────────────────────────────────────────────────

def _din(v) -> str | None:
    return None if v is None else str(Decimal(str(v)).quantize(CENTAVO))


def _json(v):
    """A resposta da rota em JSON: Decimal vira o texto com 2 casas (o porte responde assim)."""
    if isinstance(v, dict):
        return {k: _json(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [_json(x) for x in v]
    if isinstance(v, Decimal):
        return _din(v)
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    return v


def despejo(conteudo: bytes) -> list[dict]:
    """A planilha como o Excel a vê (o `despejo` da D1), mais a cor do cabeçalho e a largura das colunas."""
    import openpyxl
    from openpyxl.utils import get_column_letter

    wb = openpyxl.load_workbook(io.BytesIO(conteudo))
    folhas = []
    for ws in wb.worksheets:
        linhas, negrito, formatos = [], [], []
        for linha in ws.iter_rows():
            valores = []
            for c in linha:
                v = c.value
                if c.font is not None and c.font.b:
                    negrito.append(c.coordinate)
                if c.number_format != "General":
                    formatos.append([c.coordinate, c.number_format])
                if isinstance(v, bool) or not (v is None or isinstance(v, (int, float, str))):
                    raise AssertionError(f"tipo inesperado na planilha: {type(v)}")
                valores.append(0 if isinstance(v, (int, float)) and v == 0 else v)
            while valores and valores[-1] is None:
                valores.pop()
            linhas.append(valores)
        while linhas and not linhas[-1]:
            linhas.pop()
        cabecalho = []
        for c in (linhas and ws[1]) or []:
            cor = c.font.color.rgb if c.font is not None and c.font.color is not None and isinstance(c.font.color.rgb, str) else None
            fundo = c.fill.fgColor.rgb if c.fill is not None and c.fill.fill_type and isinstance(c.fill.fgColor.rgb, str) else None
            cabecalho.append({"cor": cor[-6:] if cor else None, "fundo": fundo[-6:] if fundo else None, "preenchimento": c.fill.fill_type if c.fill is not None else None})
        larguras = [ws.column_dimensions[get_column_letter(i)].width if get_column_letter(i) in ws.column_dimensions else None
                    for i in range(1, ws.max_column + 1)]
        folhas.append({"titulo": ws.title, "linhas": linhas, "negrito": negrito, "formatos": formatos, "cabecalho": cabecalho,
                       "larguras": [float(x) if x else None for x in larguras]})
    return folhas


async def _resposta_async(r) -> dict:
    from fastapi.responses import StreamingResponse

    if isinstance(r, StreamingResponse):
        partes = []
        async for p in r.body_iterator:
            partes.append(p if isinstance(p, bytes) else p.encode())
        conteudo = b"".join(partes)
        tipo = r.media_type
        arquivo = {"planilha": despejo(conteudo)} if "spreadsheet" in tipo else {"texto": conteudo.decode("utf-8")}
        return {"arquivo": arquivo, "tipo": tipo, "disposicao": r.headers.get("content-disposition")}
    return {"corpo": _json(r)}


# ─── O PostgreSQL no SQLite ──────────────────────────────────────────────────

class ErroDoBanco(Exception):
    """O que o PostgreSQL recusaria e o SQLite aceita."""


def _instalar_pg() -> None:
    from sqlalchemy import event
    from sqlalchemy.engine import Engine
    from sqlalchemy.sql import sqltypes

    num0 = sqltypes.Numeric.bind_processor
    str0 = sqltypes.String.bind_processor

    def numeric_bind(self, dialect):
        p = num0(self, dialect)
        if dialect.name != "sqlite":
            return p
        escala = self.scale if self.scale is not None else 2
        precisao = self.precision or 15

        def proc(v):
            if _EM["pg"] and v is not None and not isinstance(v, bool):
                d = Decimal(str(v)).quantize(Decimal(1).scaleb(-escala), rounding=ROUND_HALF_UP)
                if abs(d) >= Decimal(10) ** (precisao - escala):
                    raise ErroDoBanco("numeric field overflow")
                v = d
            return p(v) if p else v
        return proc

    def string_bind(self, dialect):
        p = str0(self, dialect)
        if dialect.name != "sqlite" or not getattr(self, "length", None):
            return p
        n = self.length

        def proc(v):
            if _EM["pg"] and isinstance(v, str) and len(v) > n:
                raise ErroDoBanco(f"value too long for type character varying({n})")
            return p(v) if p else v
        return proc

    sqltypes.Numeric.bind_processor = numeric_bind
    sqltypes.String.bind_processor = string_bind

    @event.listens_for(Engine, "before_cursor_execute", retval=True)
    def _ordem(conn, cursor, sql, params, context, executemany):  # noqa: ARG001
        if not _EM["pg"] or conn.dialect.name != "sqlite":
            return sql, params
        sql = sql.replace("ORDER BY cp_fornecedor.valor_a_pagar DESC", "ORDER BY cp_fornecedor.valor_a_pagar DESC NULLS FIRST, cp_fornecedor.id")
        sql = re.sub(r"ORDER BY cp_lancamento\.data_lancamento, cp_fornecedor\.nome_fornecedor(?![,\w])",
                     "ORDER BY cp_lancamento.data_lancamento, cp_fornecedor.nome_fornecedor, cp_lancamento.id", sql)
        sql = re.sub(r"ORDER BY cp_lancamento\.data_lancamento(?![,\w])", "ORDER BY cp_lancamento.data_lancamento, cp_lancamento.id", sql)
        if "FROM cp_divergencia JOIN cp_fornecedor" in sql and "ORDER BY" not in sql:
            sql = re.sub(r"(LIMIT|OFFSET|$)", r" ORDER BY cp_divergencia.id \1", sql, count=1)
        if re.search(r"FROM cp_fornecedor\s+WHERE", sql) and "ORDER BY" not in sql and sql.lstrip().upper().startswith("SELECT"):
            sql = sql.rstrip() + " ORDER BY cp_fornecedor.id"
        return sql, params


# ─── O mundo (as linhas do ConcilPro) ─────────────────────────────────────────

_A = 0xA << 124
TENANT_ID = uuid.UUID(int=_A | 0x7E0)
EMPRESA_ID = uuid.UUID(int=_A | 0xE1)
OUTRA_ID = uuid.UUID(int=_A | 0xE2)
EMPRESA_CNPJ = "12.345.678/0001-95"
OUTRA_CNPJ = "98.765.432/0001-10"


def _dt(v):
    return datetime.fromisoformat(v) if v else None


def _d(v):
    return date.fromisoformat(v) if v else None


def _dec(v):
    return None if v is None else Decimal(v)


async def _montar(db, m: dict) -> None:
    from src.db.models import CpArquivo, CpConciliacao, CpDivergencia, CpFornecedor, CpLancamento, Empresa, Tenant

    db.add(Tenant(id=TENANT_ID, nome="Escritório do gabarito", cnpj="00.000.000/0001-00"))
    await db.flush()
    db.add(Empresa(id=EMPRESA_ID, tenant_id=TENANT_ID, razao_social="EMPRESA EXEMPLO LTDA", cnpj=EMPRESA_CNPJ, regime_tributario="simples_nacional"))
    db.add(Empresa(id=OUTRA_ID, tenant_id=TENANT_ID, razao_social="OUTRA EMPRESA LTDA", cnpj=OUTRA_CNPJ, regime_tributario="simples_nacional"))
    await db.flush()
    emp = lambda x: EMPRESA_ID if x["empresa"] == "esta" else OUTRA_ID  # noqa: E731
    # Pelo `insert` do Core, com todas as colunas: o nulo da entrada vai como NULL (o objeto do ORM trocaria o
    # nulo pelo `default` da coluna, e o mundo deixaria de ser o que a entrada diz).
    ins = lambda modelo, linhas: [db.execute(modelo.__table__.insert().values(**l)) for l in linhas]  # noqa: E731
    for coro in ins(CpArquivo, [dict(id=a["id"], empresa_id=emp(a), nome_arquivo=a["nome_arquivo"], hash_arquivo=a["hash_arquivo"],
                                     empresa=a.get("empresa_razao"), cnpj_empresa=a.get("cnpj_empresa"), total_fornecedores=a["total_fornecedores"],
                                     total_lancamentos=a["total_lancamentos"], data_inicio=_d(a["data_inicio"]), data_fim=_d(a["data_fim"]),
                                     status=a["status"], mensagem_erro=a["mensagem_erro"], created_at=_dt(a["created_at"])) for a in m["arquivos"]]):
        await coro
    for coro in ins(CpFornecedor, [dict(id=f["id"], empresa_id=emp(f), arquivo_origem_id=f["arquivo_id"], codigo_conta=f["codigo_conta"],
                                        conta_contabil=f["conta_contabil"], nome_fornecedor=f["nome_fornecedor"], cnpj=f["cnpj"],
                                        saldo_anterior=_dec(f["saldo_anterior"]), saldo_anterior_tipo=f["saldo_anterior_tipo"], total_debito=_dec(f["total_debito"]),
                                        total_credito=_dec(f["total_credito"]), saldo_final=_dec(f["saldo_final"]), saldo_final_tipo=f["saldo_final_tipo"],
                                        status_pagamento=f["status_pagamento"], valor_a_pagar=_dec(f["valor_a_pagar"]), qtd_nfs_pendentes=f["qtd_nfs_pendentes"],
                                        qtd_nfs_parciais=f["qtd_nfs_parciais"], divergencia_calculo=f["divergencia_calculo"], mensagem_erro=f["mensagem_erro"],
                                        created_at=datetime(2026, 1, 1), updated_at=datetime(2026, 1, 1)) for f in m["fornecedores"]]):
        await coro
    for coro in ins(CpLancamento, [dict(id=l["id"], empresa_id=emp(l), fornecedor_id=l["fornecedor_id"], data_lancamento=_d(l["data_lancamento"]), lote=l["lote"],
                                        historico=l["historico"], conta_partida=l["conta_partida"], valor_debito=_dec(l["valor_debito"]),
                                        valor_credito=_dec(l["valor_credito"]), saldo_apos_lancamento=_dec(l["saldo_apos_lancamento"]), saldo_tipo=l["saldo_tipo"],
                                        tipo_operacao=l["tipo_operacao"], numero_nf=l["numero_nf"], cnpj_historico=l.get("cnpj_historico"),
                                        valor_pago_parcial=_dec(l["valor_pago_parcial"]), valor_saldo=_dec(l["valor_saldo"]), status_pagamento=l["status_pagamento"],
                                        classificado_por_ia=l.get("classificado_por_ia", False), created_at=datetime(2026, 1, 1)) for l in m["lancamentos"]]):
        await coro
    for coro in ins(CpConciliacao, [dict(id=c["id"], empresa_id=emp(c), fornecedor_id=c["fornecedor_id"], lancamento_credito_id=c.get("lancamento_credito_id"),
                                         lancamento_debito_id=c.get("lancamento_debito_id"), valor_conciliado=Decimal(c["valor_conciliado"]),
                                         created_at=datetime(2026, 1, 1)) for c in m.get("conciliacoes", [])]):
        await coro
    for coro in ins(CpDivergencia, [dict(id=d["id"], empresa_id=emp(d), fornecedor_id=d["fornecedor_id"], lancamento_id=d.get("lancamento_id"), tipo=d["tipo"],
                                         severidade=d["severidade"], descricao=d["descricao"], diferenca=_dec(d["diferenca"]), resolvido=d["resolvido"],
                                         created_at=_dt(d["created_at"])) for d in m["divergencias"]]):
        await coro
    await db.flush()


async def _foto(db, empresa_id) -> dict:
    """As linhas do ConcilPro do banco da suíte, com a empresa da chamada como "esta"."""
    from sqlalchemy import select

    from src.db.models import CpArquivo, CpDivergencia, CpFornecedor, CpLancamento

    quem = lambda x: "esta" if x == empresa_id else "outra"  # noqa: E731
    m: dict = {"arquivos": [], "fornecedores": [], "lancamentos": [], "divergencias": []}
    for a in (await db.execute(select(CpArquivo).order_by(CpArquivo.id))).scalars():
        m["arquivos"].append({"id": a.id, "empresa": quem(a.empresa_id), "nome_arquivo": sanitizar_texto(a.nome_arquivo), "hash_arquivo": a.hash_arquivo,
                              "total_fornecedores": a.total_fornecedores, "total_lancamentos": a.total_lancamentos,
                              "data_inicio": a.data_inicio.isoformat() if a.data_inicio else None, "data_fim": a.data_fim.isoformat() if a.data_fim else None,
                              "status": a.status, "mensagem_erro": a.mensagem_erro,
                              "created_at": a.created_at.replace(microsecond=a.created_at.microsecond // 1000 * 1000).isoformat() if a.created_at else None})
    for f in (await db.execute(select(CpFornecedor).order_by(CpFornecedor.id))).scalars():
        m["fornecedores"].append({"id": f.id, "empresa": quem(f.empresa_id), "arquivo_id": f.arquivo_origem_id, "codigo_conta": f.codigo_conta,
                                  "conta_contabil": f.conta_contabil, "nome_fornecedor": sanitizar_texto(f.nome_fornecedor), "cnpj": f.cnpj,
                                  "saldo_anterior": _din(f.saldo_anterior), "saldo_anterior_tipo": f.saldo_anterior_tipo, "total_debito": _din(f.total_debito),
                                  "total_credito": _din(f.total_credito), "saldo_final": _din(f.saldo_final), "saldo_final_tipo": f.saldo_final_tipo,
                                  "status_pagamento": f.status_pagamento, "valor_a_pagar": _din(f.valor_a_pagar), "qtd_nfs_pendentes": f.qtd_nfs_pendentes,
                                  "qtd_nfs_parciais": f.qtd_nfs_parciais, "divergencia_calculo": f.divergencia_calculo, "mensagem_erro": f.mensagem_erro})
    for l in (await db.execute(select(CpLancamento).order_by(CpLancamento.id))).scalars():
        m["lancamentos"].append({"id": l.id, "empresa": quem(l.empresa_id), "fornecedor_id": l.fornecedor_id, "data_lancamento": l.data_lancamento.isoformat(),
                                 "lote": l.lote, "historico": sanitizar_texto(l.historico), "conta_partida": l.conta_partida, "valor_debito": _din(l.valor_debito),
                                 "valor_credito": _din(l.valor_credito), "saldo_apos_lancamento": _din(l.saldo_apos_lancamento), "saldo_tipo": l.saldo_tipo,
                                 "tipo_operacao": l.tipo_operacao, "numero_nf": l.numero_nf, "valor_pago_parcial": _din(l.valor_pago_parcial),
                                 "valor_saldo": _din(l.valor_saldo), "status_pagamento": l.status_pagamento})
    for d in (await db.execute(select(CpDivergencia).order_by(CpDivergencia.id))).scalars():
        m["divergencias"].append({"id": d.id, "empresa": quem(d.empresa_id), "fornecedor_id": d.fornecedor_id, "tipo": d.tipo, "severidade": d.severidade,
                                  "descricao": d.descricao, "diferenca": _din(d.diferenca), "resolvido": d.resolvido,
                                  "created_at": d.created_at.isoformat() if d.created_at else None})
    return m


# ─── As rotas no banco montado ───────────────────────────────────────────────

async def _rota(db, chamada: str, args: dict):
    from fastapi import BackgroundTasks, HTTPException, UploadFile

    from src.api.v1 import concilpro as R

    try:
        if chamada == "arquivos":
            r = await R.listar_arquivos(EMPRESA_ID, db)
        elif chamada == "status":
            r = await R.status_arquivo(EMPRESA_ID, args["arquivo_id"], db)
        elif chamada == "resumo":
            r = await R.obter_resumo(EMPRESA_ID, args["arquivo_id"], db)
        elif chamada == "fornecedores":
            r = await R.listar_fornecedores(EMPRESA_ID, args["arquivo_id"], args.get("status"), args.get("skip", 0), args.get("limit", 500), db)
        elif chamada == "detalhe":
            r = await R.obter_fornecedor_detalhado(EMPRESA_ID, args["fornecedor_id"], db)
        elif chamada == "fifo":
            r = await R.conciliacao_fifo_detalhada(EMPRESA_ID, args["fornecedor_id"], db)
        elif chamada == "divergencias":
            r = await R.listar_divergencias(EMPRESA_ID, args["arquivo_id"], db)
        elif chamada == "excel":
            r = await R.exportar_excel(EMPRESA_ID, args["arquivo_id"], args.get("tipo", "completo"), db)
        elif chamada == "lancamentos":
            r = await R.exportar_lancamentos_importacao(EMPRESA_ID, args["arquivo_id"], args.get("formato", "xlsx"), db)
        elif chamada == "upload":
            tarefas = BackgroundTasks()
            conteudo = args["conteudo"].encode("latin-1")
            r = await R.upload_arquivo(tarefas, EMPRESA_ID, UploadFile(file=io.BytesIO(conteudo), filename=args["nome"]), db)
            await db.flush()
            return {"corpo": _json(r), "tarefas": len(tarefas.tasks), "depois": await _foto(db, EMPRESA_ID)}
        else:
            raise AssertionError(chamada)
    except HTTPException as exc:
        return {"erro": {"status": exc.status_code, "detail": exc.detail}}
    return await _resposta_async(r)


async def _no_montado(chamada: str, mundo: dict, args: dict, pg: bool = True) -> dict:
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

    from src.db.functions import registrar_funcoes_sqlite
    from src.db.models import Base

    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    registrar_funcoes_sqlite(engine)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    try:
        async with async_sessionmaker(engine, expire_on_commit=False, autoflush=False)() as db:
            _EM["pg"] = pg
            await _montar(db, mundo)
            return await _rota(db, chamada, args)
    finally:
        _EM["pg"] = False
        await engine.dispose()


# ─── O processamento (`_processar_arquivo_background`) ───────────────────────

def _dados_python(d: dict) -> dict:
    """O Razão lido (JSON) como o leitor do original o devolve (Decimal, datetime)."""
    dt = lambda v: datetime.fromisoformat(v) if v else None  # noqa: E731
    return {
        "hash_arquivo": d["hash_arquivo"], "empresa": d["empresa"], "cnpj": d["cnpj"],
        "periodo_inicio": dt(d["periodo_inicio"]), "periodo_fim": dt(d["periodo_fim"]),
        "total_fornecedores": d["total_fornecedores"], "total_lancamentos": d["total_lancamentos"],
        "fornecedores": [{
            "codigo_conta": f["codigo_conta"], "conta_contabil": f["conta_contabil"], "nome_fornecedor": f["nome_fornecedor"],
            "saldo_anterior": Decimal(f["saldo_anterior"]), "saldo_anterior_tipo": f["saldo_anterior_tipo"],
            "total_debito": Decimal(f["total_debito"]), "total_credito": Decimal(f["total_credito"]),
            "lancamentos": [{
                "data_lancamento": dt(l["data_lancamento"]), "lote": l["lote"], "historico": l["historico"], "conta_partida": l["conta_partida"],
                "valor_debito": Decimal(l["valor_debito"]), "valor_credito": Decimal(l["valor_credito"]),
                "saldo_apos_lancamento": Decimal(l["saldo_apos_lancamento"]), "saldo_tipo": l["saldo_tipo"], "tipo_operacao": l["tipo_operacao"],
                "numero_nf": l["numero_nf"], "cnpj_historico": l["cnpj_historico"], "classificacao_incerta": l["classificacao_incerta"],
                "classificado_por_ia": l["classificado_por_ia"],
            } for l in f["lancamentos"]],
        } for f in d["fornecedores"]],
    }


def _processar(entrada: dict) -> dict:
    """Roda `_processar_arquivo_background` num SQLite síncrono e devolve o que ficou gravado."""
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    import src.api.v1.concilpro as M
    import src.domain.concilpro.ai_classifier as A
    import src.domain.concilpro.consolidador as C
    import src.domain.concilpro.parser as P
    from src.db.models import Base, CpArquivo, CpFornecedor, CpLancamento, Empresa, Tenant

    eng = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(eng)
    fabrica = sessionmaker(bind=eng, autocommit=False, autoflush=False)
    s = fabrica()
    s.add(Tenant(id=TENANT_ID, nome="Escritório do gabarito", cnpj="00.000.000/0001-00"))
    s.flush()
    s.add(Empresa(id=EMPRESA_ID, tenant_id=TENANT_ID, razao_social="EMPRESA EXEMPLO LTDA", cnpj=EMPRESA_CNPJ, regime_tributario="simples_nacional"))
    s.flush()
    s.add(CpArquivo(id=1, empresa_id=EMPRESA_ID, nome_arquivo="razao", hash_arquivo="0" * 64, status="PROCESSANDO", total_fornecedores=0, total_lancamentos=0))
    s.commit()
    s.close()

    originais = (M.SyncSessionLocal, P.parsear_arquivo_razao, C.consolidar_todos_fornecedores, A.classificar_lancamentos_incertos, A._get_client)
    M.SyncSessionLocal = lambda: fabrica()
    A._get_client = lambda: None  # a IA desligada (o porte também: nada vai à IA)
    if "dados" in entrada:
        dados = _dados_python(entrada["dados"])
        P.parsear_arquivo_razao = lambda _c: copy.deepcopy(dados)
        C.consolidar_todos_fornecedores = lambda d: d
        A.classificar_lancamentos_incertos = lambda _l: None
        conteudo = b"razao"
    else:
        with open(os.path.join(PASTA_D3A, entrada["arquivo"]), "rb") as f:
            conteudo = f.read()
    _EM["pg"] = True
    try:
        M._processar_arquivo_background(1, EMPRESA_ID, conteudo)
    finally:
        _EM["pg"] = False
        M.SyncSessionLocal, P.parsear_arquivo_razao, C.consolidar_todos_fornecedores, A.classificar_lancamentos_incertos, A._get_client = originais

    s = fabrica()
    try:
        a = s.get(CpArquivo, 1)
        saida = {"status": a.status, "mensagem_erro": a.mensagem_erro, "empresa": a.empresa, "cnpj_empresa": a.cnpj_empresa,
                 "data_inicio": a.data_inicio.isoformat() if a.data_inicio else None, "data_fim": a.data_fim.isoformat() if a.data_fim else None,
                 "total_fornecedores": a.total_fornecedores, "total_lancamentos": a.total_lancamentos, "fornecedores": []}
        for f in s.query(CpFornecedor).order_by(CpFornecedor.id):
            lancs = s.query(CpLancamento).filter(CpLancamento.fornecedor_id == f.id).order_by(CpLancamento.id).all()
            saida["fornecedores"].append({
                "codigo_conta": f.codigo_conta, "conta_contabil": f.conta_contabil, "nome_fornecedor": f.nome_fornecedor, "cnpj": f.cnpj,
                "saldo_anterior": _din(f.saldo_anterior), "saldo_anterior_tipo": f.saldo_anterior_tipo, "total_debito": _din(f.total_debito),
                "total_credito": _din(f.total_credito), "saldo_final": _din(f.saldo_final), "saldo_final_tipo": f.saldo_final_tipo,
                "status_pagamento": f.status_pagamento, "valor_a_pagar": _din(f.valor_a_pagar), "qtd_nfs_pendentes": f.qtd_nfs_pendentes,
                "qtd_nfs_parciais": f.qtd_nfs_parciais, "divergencia_calculo": f.divergencia_calculo, "mensagem_erro": f.mensagem_erro,
                "lancamentos": [{
                    "data_lancamento": l.data_lancamento.isoformat(), "lote": l.lote, "historico": l.historico, "conta_partida": l.conta_partida,
                    "valor_debito": _din(l.valor_debito), "valor_credito": _din(l.valor_credito), "saldo_apos_lancamento": _din(l.saldo_apos_lancamento),
                    "saldo_tipo": l.saldo_tipo, "tipo_operacao": l.tipo_operacao, "numero_nf": l.numero_nf, "cnpj_historico": l.cnpj_historico,
                    "valor_pago_parcial": _din(l.valor_pago_parcial), "valor_saldo": _din(l.valor_saldo), "status_pagamento": l.status_pagamento,
                    "classificado_por_ia": l.classificado_por_ia,
                } for l in lancs],
            })
        return saida
    finally:
        s.close()
        eng.dispose()


# ─── A suíte ─────────────────────────────────────────────────────────────────

_ROTAS = {
    "listar_arquivos": "arquivos", "status_arquivo": "status", "obter_resumo": "resumo", "listar_fornecedores": "fornecedores",
    "obter_fornecedor_detalhado": "detalhe", "conciliacao_fifo_detalhada": "fifo", "listar_divergencias": "divergencias",
    "exportar_excel": "excel", "exportar_lancamentos_importacao": "lancamentos",
}


def _espiao_da_rota(original, chamada: str):
    @functools.wraps(original)
    async def espiao(**kw):
        db = kw["db"]
        empresa_id = kw["empresa_id"]
        mundo = await _foto(db, empresa_id)
        args = {k: v for k, v in kw.items() if k in ("arquivo_id", "fornecedor_id", "status", "skip", "limit", "tipo", "formato")}
        try:
            r = await original(**kw)
        except Exception as exc:
            from fastapi import HTTPException
            if isinstance(exc, HTTPException):
                _DA_SUITE.append((chamada, {"mundo": mundo, "args": args}, {"erro": {"status": exc.status_code, "detail": exc.detail}}))
            raise
        if hasattr(r, "body_iterator"):
            partes = []
            async for p in r.body_iterator:
                partes.append(p if isinstance(p, bytes) else p.encode())
            conteudo = b"".join(partes)
            from fastapi.responses import StreamingResponse
            saida = await _resposta_async(StreamingResponse(io.BytesIO(conteudo), media_type=r.media_type, headers={"Content-Disposition": r.headers.get("content-disposition")}))
            _DA_SUITE.append((chamada, {"mundo": mundo, "args": args}, saida))
            return StreamingResponse(io.BytesIO(conteudo), media_type=r.media_type, headers={"Content-Disposition": r.headers.get("content-disposition")})
        _DA_SUITE.append((chamada, {"mundo": mundo, "args": args}, {"corpo": _json(r)}))
        return r

    espiao.__signature__ = inspect.signature(original, eval_str=True)
    return espiao


def pytest_configure(config):  # noqa: ARG001
    import src.api.v1.concilpro as M
    from src.domain.concilpro import conciliacao_intel as CI

    _instalar_pg()
    # O FastAPI 0.162 inclui os roteadores de forma preguiçosa (`_IncludedRouter`): as rotas que atendem são as
    # do roteador do módulo. Troca o `endpoint` (para quem reconstruir a rota) e o `dependant.call` (o que o
    # tratador já montado chama).
    espionadas = 0
    for rota in M.router.routes:
        nome = getattr(getattr(rota, "endpoint", None), "__name__", "")
        if nome in _ROTAS:
            espiao = _espiao_da_rota(rota.endpoint, _ROTAS[nome])
            rota.endpoint = espiao
            rota.dependant.call = espiao
            espionadas += 1
    if espionadas != len(_ROTAS):
        raise SystemExit(f"rotas do ConcilPro espionadas: {espionadas} de {len(_ROTAS)}")

    def puro(nome, f):
        @functools.wraps(f)
        def g(*a, **k):
            r = f(*a, **k)
            if _EM["gerando"]:
                return r
            _PUROS_DA_SUITE.append({"funcao": nome, "args": [_json(x) if not hasattr(x, "valor_saldo") else {"valor_saldo": _din(x.valor_saldo)} for x in a],
                                    "saida": _json(r)})
            return r
        return g

    M._calcular_posicao_fornecedor = puro("calcular_posicao_fornecedor", M._calcular_posicao_fornecedor)
    M._celula_texto_segura = puro("celula_texto_segura", M._celula_texto_segura)
    CI._is_open = puro("is_open", CI._is_open)


# ─── Casos inventados ─────────────────────────────────────────────────────────

NOMES = ["FORNECEDOR ALFA LTDA", "BETA COMÉRCIO DE PEÇAS", "gama serviços", "Gama Serviços", "DELTA & FILHOS", "  ÉPSILON TRANSPORTES",
         "=SOMA(A1:A2)", "+55 TELECOM", "-MENOS LTDA", "@ARROBA INFORMÁTICA", "ZETA, ETA E TETA", "ômega materiais", "IOTA\tTAB", "KAPA \"ASPAS\""]
HISTORICOS = ["COMPRA CONFORME NF 1234", "PAGAMENTO NF 1234", "SISPAG BOLETO BANCO 341", "=HYPERLINK(\"x\")", "-ESTORNO", "VALOR REF FGTS",
              "DEVOLUÇÃO DE MERCADORIA", "COMPRA; COM PONTO E VÍRGULA", "LINHA\nQUEBRADA", "  +ESPAÇO NA FRENTE", "BAIXA ADIANTAMENTO", ""]
TIPOS = ["COMPRA", "COMPRA", "COMPRA", "PAGAMENTO", "PAGAMENTO", "PAGAMENTO", "DEVOLUCAO", "DEBITO", "CREDITO", "OUTRO", "ADIANTAMENTO"]


def _valor(rng: random.Random, zero=0.15, casas=2) -> str:
    if rng.random() < zero:
        return "0" if rng.random() < 0.5 else "0.00"
    escolha = rng.random()
    if escolha < 0.15:
        v = Decimal(rng.choice(["100", "50", "25", "200", "1000"]))
    elif escolha < 0.9:
        v = Decimal(rng.randint(1, 500000)) / 100
    else:
        v = Decimal(rng.randint(1, 10 ** 9)) / 100
    if casas == 3:
        v = Decimal(rng.randint(1, 900000)) / 1000
    return str(v)


def _lancamento_lido(rng: random.Random, dia0: date, k: int) -> dict:
    tipo = rng.choice(TIPOS + [None]) if rng.random() < 0.97 else ("X" * 25)
    deb, cred = "0.00", "0.00"
    if tipo in ("PAGAMENTO", "DEBITO") or (tipo in ("OUTRO", None) and rng.random() < 0.5):
        deb = _valor(rng, 0.08, 3 if rng.random() < 0.06 else 2)
    else:
        cred = _valor(rng, 0.08, 3 if rng.random() < 0.06 else 2)
    if rng.random() < 0.05:
        deb, cred = _valor(rng, 0.0), _valor(rng, 0.0)
    dia = dia0 + timedelta(days=rng.choice([0, 0, 1, 2, 3, 5, 8, 13, 21]))
    return {
        "data_lancamento": f"{dia.isoformat()} 00:00:00",
        "lote": rng.choice(["", "123", "7459", "L" * 60, None]),
        "historico": rng.choice(HISTORICOS[:-1]) + (f" {k}" if rng.random() < 0.5 else ""),
        "conta_partida": rng.choice([None, "", "55", "1.1.B.banco", "9" * 25]),
        "valor_debito": deb, "valor_credito": cred,
        "saldo_apos_lancamento": _valor(rng, 0.2),
        "saldo_tipo": rng.choice(["C", "D", "", "CD"]),
        "tipo_operacao": tipo,
        "numero_nf": rng.choice([None, "", "1234", "99" * 30]),
        "cnpj_historico": rng.choice([None, None, "91.234.567/0001-00"]) if rng.random() > 0.03 else "91.234.567/0001-000",
        "classificacao_incerta": False,
        "classificado_por_ia": rng.random() < 0.2,
    }


def _razao_inventado(rng: random.Random, n: int) -> dict:
    dia0 = date(2026, rng.randint(1, 12), 1)
    fornecedores = []
    for i in range(rng.choice([0, 1, 1, 2, 3, 4, 6])):
        lancs = [_lancamento_lido(rng, dia0, k) for k in range(rng.choice([0, 1, 2, 3, 4, 6, 9]))]
        soma_d = sum((Decimal(l["valor_debito"]) for l in lancs), Decimal(0))
        soma_c = sum((Decimal(l["valor_credito"]) for l in lancs), Decimal(0))
        declarado = rng.random()
        if declarado < 0.4:
            td, tc = str(soma_d), str(soma_c)
        elif declarado < 0.6:
            td, tc = "0.00", "0.00"
        elif declarado < 0.8:
            td, tc = str(soma_d + Decimal(rng.choice(["0.01", "0.02", "10.00", "-5.00"]))), str(soma_c)
        else:
            td, tc = _valor(rng), _valor(rng)
        fornecedores.append({
            "codigo_conta": rng.choice([str(1000 + i), "12345678901234", "77"]),
            "conta_contabil": rng.choice(["2.1.1.01.0001", "2.1.1.01." + "9" * 60]),
            "nome_fornecedor": rng.choice(NOMES),
            "saldo_anterior": _valor(rng, 0.5, 3 if rng.random() < 0.05 else 2),
            "saldo_anterior_tipo": rng.choice(["C", "D", "", "d", "CD", " D"]),
            "total_debito": td, "total_credito": tc,
            "lancamentos": lancs,
        })
    return {
        "hash_arquivo": hashlib.sha256(f"razao-{n}".encode()).hexdigest(),
        "empresa": rng.choice(["EMPRESA EXEMPLO LTDA", "", "E" * 300 if rng.random() < 0.05 else "EMPRESA EXEMPLO LTDA"]),
        "cnpj": rng.choice(["12.345.678/0001-95", "", "12.345.678/0001-95-EXTRA" if rng.random() < 0.05 else "12.345.678/0001-95"]),
        "periodo_inicio": rng.choice([None, f"{dia0.isoformat()} 00:00:00"]),
        "periodo_fim": rng.choice([None, f"{(dia0 + timedelta(days=30)).isoformat()} 00:00:00"]),
        "total_fornecedores": len(fornecedores),
        "total_lancamentos": sum(len(f["lancamentos"]) for f in fornecedores),
        "fornecedores": fornecedores,
    }


def _razoes_fifo() -> list[dict]:
    """Casos à mão da conciliação FIFO: nota paga, parcial, adiantamento antes da compra, excedente, empates."""
    def L(dia, tipo, deb="0.00", cred="0.00", nf=None):
        return {"data_lancamento": f"2026-03-{dia:02d} 00:00:00", "lote": "1", "historico": f"{tipo} {dia}", "conta_partida": "55",
                "valor_debito": deb, "valor_credito": cred, "saldo_apos_lancamento": "0.00", "saldo_tipo": "C", "tipo_operacao": tipo,
                "numero_nf": nf, "cnpj_historico": None, "classificacao_incerta": False, "classificado_por_ia": False}

    def F(cod, lancs, sa="0.00", tipo=""):
        return {"codigo_conta": cod, "conta_contabil": "2.1.1", "nome_fornecedor": f"FORNECEDOR {cod}", "saldo_anterior": sa, "saldo_anterior_tipo": tipo,
                "total_debito": "0.00", "total_credito": "0.00", "lancamentos": lancs}

    cenarios = [
        [F("1", [L(1, "COMPRA", cred="100.00", nf="1"), L(5, "PAGAMENTO", deb="100.00")]), F("2", [])],
        [F("1", [L(1, "COMPRA", cred="100.00"), L(2, "COMPRA", cred="50.00"), L(5, "PAGAMENTO", deb="120.00")]), F("2", [])],
        [F("1", [L(5, "COMPRA", cred="100.00"), L(1, "PAGAMENTO", deb="30.00"), L(2, "PAGAMENTO", deb="30.00")]), F("2", [])],
        [F("1", [L(1, "COMPRA", cred="100.00"), L(1, "PAGAMENTO", deb="250.00"), L(9, "COMPRA", cred="80.00"), L(10, "COMPRA", cred="100.00")]), F("2", [])],
        [F("1", [L(3, "COMPRA", cred="10.00"), L(3, "COMPRA", cred="20.00"), L(3, "PAGAMENTO", deb="15.00"), L(3, "PAGAMENTO", deb="15.00")]), F("2", [])],
        [F("1", [L(1, "COMPRA", cred="0.00"), L(2, "PAGAMENTO", deb="5.00"), L(3, "COMPRA", cred="5.00")]), F("2", [])],
        [F("1", [L(1, "COMPRA", cred="10.005"), L(2, "PAGAMENTO", deb="10.005")]), F("2", [])],
        [F("1", [L(1, "PAGAMENTO", deb="40.00")]), F("2", [L(1, "COMPRA", cred="40.00")])],
        [F("1", [L(1, "COMPRA", cred="100.00"), L(2, "PAGAMENTO", deb="40.00")])],
        [F("1", [L(1, "COMPRA", cred="100.00"), L(2, "PAGAMENTO", deb="40.00")]), F("2", [L(1, "COMPRA", cred="100.00"), L(2, "PAGAMENTO", deb="40.00")])],
        [F("1", [], sa="10000", tipo="C"), F("2", [], sa="10000", tipo="D"), F("3", [])],
        [F("1", [L(1, "COMPRA", cred="0.00"), L(2, "PAGAMENTO", deb="0.00")])],
        [F("1", [L(1, "DEVOLUCAO", deb="30.00"), L(2, "COMPRA", cred="30.00"), L(3, "DEBITO", deb="30.00")]), F("2", [])],
        [F("1", [L(1, "COMPRA", cred="9999999999999.99")]), F("2", [])],
        [F("1", [L(1, "COMPRA", cred="10000000000000.00")]), F("2", [])],
        [F("1", [L(1, "COMPRA", cred="9999999999999.995")]), F("2", [])],
    ]
    saida = []
    for k, fs in enumerate(cenarios):
        for f in fs:
            f["total_debito"] = str(sum((Decimal(l["valor_debito"]) for l in f["lancamentos"]), Decimal(0)))
            f["total_credito"] = str(sum((Decimal(l["valor_credito"]) for l in f["lancamentos"]), Decimal(0)))
        saida.append({"hash_arquivo": f"fifo-{k}", "empresa": "EMPRESA EXEMPLO LTDA", "cnpj": "12.345.678/0001-95", "periodo_inicio": None, "periodo_fim": None,
                      "total_fornecedores": len(fs), "total_lancamentos": sum(len(f["lancamentos"]) for f in fs), "fornecedores": fs})
    return saida


_IDS = {"a": 0, "f": 0, "l": 0, "d": 0}


def _id(t: str) -> int:
    _IDS[t] += 1
    return _IDS[t]


def _mundo(rng: random.Random) -> dict:
    m: dict = {"arquivos": [], "fornecedores": [], "lancamentos": [], "divergencias": []}
    base = datetime(2026, 11, 1, 12, 0, 0)
    for empresa in ("esta", "outra"):
        for _ in range(rng.choice([1, 2, 3])):
            aid = _id("a")
            m["arquivos"].append({
                "id": aid, "empresa": empresa, "nome_arquivo": rng.choice(["razao.pdf", "Razão fornecedores.xlsx", "=MAL.xls"]),
                "hash_arquivo": hashlib.sha256(f"{aid}".encode()).hexdigest(),
                "total_fornecedores": rng.choice([None, 0, 3, 12]), "total_lancamentos": rng.choice([None, 0, 7, 40]),
                "data_inicio": rng.choice([None, "2026-01-01"]), "data_fim": rng.choice([None, "2026-01-31"]),
                "status": rng.choice(["CONCLUIDO", "CONCLUIDO", "ERRO", "PROCESSANDO"]),
                "mensagem_erro": rng.choice([None, "Não foi possível processar o arquivo. Tente novamente."]),
                "created_at": (base + timedelta(minutes=aid * 7, milliseconds=rng.choice([0, 123, 500]))).isoformat(timespec="milliseconds"),
            })
            for _ in range(rng.choice([0, 1, 3, 6, 9])):
                fid = _id("f")
                valor = rng.choice([None, "0.00", "100.00", "100.00", "-50.00", _valor(rng), _valor(rng)])
                m["fornecedores"].append({
                    "id": fid, "empresa": empresa, "arquivo_id": aid, "codigo_conta": str(rng.randint(1, 9999)), "conta_contabil": f"2.1.1.01.{fid:04d}",
                    "nome_fornecedor": rng.choice(NOMES), "cnpj": rng.choice([None, None, "91.234.567/0001-00", "-1"]),
                    "saldo_anterior": rng.choice([None, "0.00", _valor(rng)]), "saldo_anterior_tipo": rng.choice([None, "C", "D", ""]),
                    "total_debito": rng.choice([None, _valor(rng)]), "total_credito": rng.choice([None, _valor(rng)]),
                    "saldo_final": rng.choice([None, _valor(rng)]), "saldo_final_tipo": rng.choice([None, "C", "D", ""]),
                    "status_pagamento": rng.choice(["QUITADO", "EM_ABERTO", "EM_ABERTO", "ADIANTADO", "SEM_MOVIMENTO", None, "OUTRO"]),
                    "valor_a_pagar": valor, "qtd_nfs_pendentes": rng.choice([None, 0, 1, 4]), "qtd_nfs_parciais": rng.choice([None, 0, 2]),
                    "divergencia_calculo": rng.choice([True, False, False, None]), "mensagem_erro": rng.choice([None, "débito: PDF declara 10.00, lançamentos somam 9.00"]),
                })
                for _ in range(rng.choice([0, 1, 2, 4, 7])):
                    tipo = rng.choice(TIPOS + [None])
                    m["lancamentos"].append({
                        "id": _id("l"), "empresa": empresa, "fornecedor_id": fid,
                        "data_lancamento": (date(2026, 1, 1) + timedelta(days=rng.choice([0, 0, 1, 3, 7, 15]))).isoformat(),
                        "lote": rng.choice([None, "12", "L9"]), "historico": rng.choice(HISTORICOS),
                        "conta_partida": rng.choice([None, "55", "1.1.B.banco", "+9"]),
                        "valor_debito": rng.choice([None, "0.00", _valor(rng)]), "valor_credito": rng.choice([None, "0.00", _valor(rng)]),
                        "saldo_apos_lancamento": rng.choice([None, _valor(rng)]), "saldo_tipo": rng.choice([None, "C", "D"]), "tipo_operacao": tipo,
                        "numero_nf": rng.choice([None, "", "123", "4567"]), "valor_pago_parcial": rng.choice([None, "0.00", _valor(rng)]),
                        "valor_saldo": rng.choice([None, "0.00", "0.01", _valor(rng)]), "status_pagamento": rng.choice([None, "PAGO", "PARCIAL", "PENDENTE"]),
                    })
                for _ in range(rng.choice([0, 0, 1, 2])):
                    did = _id("d")
                    m["divergencias"].append({
                        "id": did, "empresa": empresa, "fornecedor_id": fid, "tipo": rng.choice(["SALDO", "VALOR_DIVERGENTE", "=X"]),
                        "severidade": rng.choice(["CRITICA", "ALTA", "MEDIA", "BAIXA", None]), "descricao": rng.choice(["Saldo não confere", "+dif"]),
                        "diferenca": rng.choice([None, "0.02", "-10.00", _valor(rng)]), "resolvido": rng.choice([False, False, True, None]),
                        "created_at": (base + timedelta(hours=did)).isoformat(timespec="milliseconds"),
                    })
    return m


def _registrar(m: dict) -> str:
    """Guarda o mundo uma vez (`servico-mundos.json`) e devolve a chave com que os casos o citam."""
    chave = hashlib.sha256(json.dumps(m, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]
    _MUNDOS.setdefault(chave, m)
    return chave


def _chamadas(rng: random.Random, m: dict) -> list[tuple[str, dict]]:
    esta = [a["id"] for a in m["arquivos"] if a["empresa"] == "esta"]
    outra = [a["id"] for a in m["arquivos"] if a["empresa"] == "outra"]
    fes = [f["id"] for f in m["fornecedores"] if f["empresa"] == "esta"]
    fou = [f["id"] for f in m["fornecedores"] if f["empresa"] == "outra"]
    cs: list[tuple[str, dict]] = [("arquivos", {})]
    for aid in esta + outra[:1] + [99999]:
        cs.append(("status", {"arquivo_id": aid}))
        cs.append(("resumo", {"arquivo_id": aid}))
        cs.append(("divergencias", {"arquivo_id": aid}))
        cs.append(("fornecedores", {"arquivo_id": aid}))
        for st in rng.sample(["QUITADO", "EM_ABERTO", "ADIANTADO", "SEM_MOVIMENTO", "", "OUTRO", "quitado"], 2):
            cs.append(("fornecedores", {"arquivo_id": aid, "status": st}))
        cs.append(("fornecedores", {"arquivo_id": aid, "skip": rng.choice([0, 1, 2]), "limit": rng.choice([0, 1, 2, 3, 500])}))
        cs.append(("excel", {"arquivo_id": aid, "tipo": rng.choice(["completo", "em_aberto", "divergencias"])}))
        cs.append(("lancamentos", {"arquivo_id": aid, "formato": rng.choice(["xlsx", "csv", "txt"])}))
    for fid in rng.sample(fes, min(len(fes), 4)) + fou[:1] + [99999]:
        cs.append(("detalhe", {"fornecedor_id": fid}))
        cs.append(("fifo", {"fornecedor_id": fid}))
    return cs


def _mundo_de_envio(rng: random.Random, status: str, total: int | None, conteudo: bytes) -> dict:
    m = _mundo(random.Random(rng.randint(0, 10 ** 9)))
    alvo = next(a for a in m["arquivos"] if a["empresa"] == "esta")
    alvo["hash_arquivo"] = hashlib.sha256(conteudo).hexdigest()
    alvo["status"] = status
    alvo["total_fornecedores"] = total
    return m


async def _casos_inventados() -> None:
    rng = random.Random(20261130)
    # Processamento: os Razões inventados, os da FIFO e os arquivos fictícios da D3a.
    for k in range(260):
        r = _razao_inventado(rng, k)
        casos.append({"tipo": "processar", "origem": "inventado", "entrada": {"dados": r}, "saida": _processar({"dados": r})})
    for r in _razoes_fifo():
        casos.append({"tipo": "processar", "origem": "inventado", "entrada": {"dados": r}, "saida": _processar({"dados": r})})
    for nome in sorted(os.listdir(PASTA_D3A)):
        if re.fullmatch(r"concilpro-[0-9a-f]{12}\.(pdf|zip|bin)", nome):
            casos.append({"tipo": "processar", "origem": "arquivo", "entrada": {"arquivo": nome}, "saida": _processar({"arquivo": nome})})
    # Envio: o novo e o repetido em cada estado.
    for status, total in [(None, None), ("PROCESSANDO", 3), ("PROCESSANDO", 0), ("PROCESSANDO", None), ("CONCLUIDO", 5), ("CONCLUIDO", 0),
                          ("CONCLUIDO", None), ("ERRO", 0), ("ERRO", 4)]:
        for _ in range(3):
            conteudo = f"%PDF-1.4 razão {rng.random()}".encode()
            m = _mundo_de_envio(rng, status or "CONCLUIDO", total, conteudo)
            if status is None:
                for a in m["arquivos"]:
                    a["hash_arquivo"] = hashlib.sha256(f"outro-{a['id']}".encode()).hexdigest()
            args = {"conteudo": conteudo.decode("latin-1"), "nome": rng.choice(["razao.pdf", "novo nome.pdf"])}
            casos.append({"tipo": "upload", "origem": "inventado", "entrada": {"mundo": _registrar(m), "args": args}, "saida": await _no_montado("upload", m, args)})
    # Consultas e exportações.
    for _ in range(40):
        m = _mundo(rng)
        chave = _registrar(m)
        for chamada, args in _chamadas(rng, m):
            casos.append({"tipo": chamada, "origem": "inventado", "entrada": {"mundo": chave, "args": args}, "saida": await _no_montado(chamada, m, args)})


def _casos_diretos() -> None:
    import src.api.v1.concilpro as M

    rng = random.Random(30112026)
    calc = getattr(M._calcular_posicao_fornecedor, "__wrapped__", M._calcular_posicao_fornecedor)
    seguro = getattr(M._celula_texto_segura, "__wrapped__", M._celula_texto_segura)
    valores = ["0", "0.00", "10000", "100", "-100", "0.005", "0.015", "-0.005", "40", "20", "12.345", "999.995", None]
    tipos = ["C", "D", "", None, "d", " D ", "X", "CD"]
    for _ in range(160):
        a = [rng.choice(valores), rng.choice(tipos), rng.choice(valores), rng.choice(valores), rng.choice([True, False])]
        r = calc(*[Decimal(x) if isinstance(x, str) and i in (0, 2, 3) else (0 if x is None and i in (0, 2, 3) else x) for i, x in enumerate(a)])
        casos.append({"tipo": "posicao", "origem": "direto", "entrada": a, "saida": _json(list(r))})
    for v in valores:
        casos.append({"tipo": "moeda", "origem": "direto", "entrada": v, "saida": str(M._moeda(Decimal(v) if v is not None else None))})
        for t in tipos:
            casos.append({"tipo": "saldo_anterior", "origem": "direto", "entrada": [v, t], "saida": str(M._saldo_anterior_assinado(Decimal(v) if v is not None else None, t))})
    for v in [None, "", "=x", "+x", "-x", "@x", "  =x", "\t+x", "x=", "'=x", "normal", "\n-x"]:
        casos.append({"tipo": "celula", "origem": "direto", "entrada": v, "saida": seguro(v)})
    for v in [None, "", "01/02/2026", "1/2/2026", "31/02/2026", "2026-02-01", "aa/bb/cccc", "01/02/26"]:
        r = M._converter_data_br(v)
        casos.append({"tipo": "data_br", "origem": "direto", "entrada": v, "saida": r.date().isoformat() if r else None})


def pytest_unconfigure(config):  # noqa: ARG001
    pasta = os.environ.get("GABARITO_DIR")
    if not pasta:
        return
    os.makedirs(pasta, exist_ok=True)

    async def tudo():
        for chamada, entrada, saida in _DA_SUITE:
            refeita = await _no_montado(chamada, entrada["mundo"], entrada["args"], pg=False)
            # O instante da suíte tem microssegundos; a entrada gravada, milissegundos (os do DATETIME(3) do Connect).
            saida = json.loads(re.sub(r'(T\d\d:\d\d:\d\d\.\d{3})\d{3}"', r'\g<1>000"', json.dumps(saida, ensure_ascii=False)).replace('.000000"', '"'))
            if refeita != saida:
                raise SystemExit(f"o banco montado não repetiu a suíte em {chamada}: {json.dumps(refeita)[:400]} × {json.dumps(saida)[:400]}")
            casos.append({"tipo": chamada, "origem": "suite", "entrada": {"mundo": _registrar(entrada["mundo"]), "args": entrada["args"]},
                          "saida": await _no_montado(chamada, entrada["mundo"], entrada["args"])})
        await _casos_inventados()

    _EM["gerando"] = True
    asyncio.run(tudo())
    for p in _PUROS_DA_SUITE:
        casos.append({"tipo": "puro_" + p["funcao"], "origem": "suite", "entrada": p["args"], "saida": p["saida"]})
    _casos_diretos()
    for i, c in enumerate(casos, start=1):
        c["id"] = i
    nomes = _escrever_partes(pasta, "servico", casos)
    with open(os.path.join(pasta, "servico-mundos.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(_MUNDOS, f, ensure_ascii=False, separators=(",", ":"))
    print(f"[gabarito concilpro serviço] suíte: {len(_DA_SUITE)} chamadas das rotas, {len(_PUROS_DA_SUITE)} das funções puras; {len(_MUNDOS)} mundos")
    contagem: dict[str, int] = {}
    for c in casos:
        contagem[f"{c['tipo']}/{c['origem']}"] = contagem.get(f"{c['tipo']}/{c['origem']}", 0) + 1
    print(f"\n[gabarito concilpro serviço] {len(casos)} casos em {', '.join(nomes)}")
    for k in sorted(contagem):
        print(f"  {k}: {contagem[k]}")

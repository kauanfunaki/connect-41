"""Razões de fornecedores INVENTADOS no Contábil Core local, para ensaiar a carga do ConcilPro (Fase D3b, 30/11/2026).

Roda depois de `povoar_core_local.py`, `povoar_conciliacao_local.py` e `povoar_documentos_local.py`, no mesmo
banco. Para cada uma das duas empresas inventadas, envia pelo PRÓPRIO original (a rota `upload_arquivo` de
`src/api/v1/concilpro.py` e o processamento em segundo plano `_processar_arquivo_background`, com a IA
desligada) a forma que a produção tem:

- um Razão em planilha (.xlsx montado aqui, como o `test_concilpro_planilha.py` monta) com cinco
  fornecedores: compras e pagamento com uma nota paga e outra parcial (EM_ABERTO), pagamento antes da compra
  (o adiantamento abatido na compra: QUITADO), pagamento maior que as compras (ADIANTADO), conta sem
  movimento (SEM_MOVIMENTO) e total declarado diferente da soma (`divergencia_calculo`);
- um Razão em PDF fictício do gabarito da D3a (`src/lib/contabil-core/concilpro/gabarito/`), lido pelas
  colunas (dois fornecedores, com lote e contrapartida);
- um PDF fictício que só a IA leria: CONCLUIDO com 0 fornecedores;
- um ZIP que não é planilha: ERRO, enviado duas vezes (a segunda reprocessa a mesma linha, como o original);

e, direto por SQL, o que o serviço do original não grava ou não deixa:
- `cp_conciliacao` (duas linhas: compra × pagamento e compra sem o pagamento) e `cp_divergencia` (três:
  resolvida, não resolvida e com `resolvido` nulo), que nenhum código do original grava;
- o que as travas do Connect recusariam: um arquivo com o status "CANCELADO" (com um fornecedor e um
  lançamento, que caem junto), um com o status nulo, e um com o hash do Razão em planilha em MAIÚSCULAS (o
  PostgreSQL aceita; o índice único do MySQL, que não diferencia maiúscula, não).

Recusa rodar fora de 127.0.0.1/localhost. Nenhum dado real: fornecedores, CNPJs (começam com 9) e arquivos
inventados; a IA não é chamada.

Uso, a partir da raiz do contabil-core, com as dependências dele e as migrations aplicadas:
    DATABASE_URL=postgresql+asyncpg://contabil:contabil@127.0.0.1:5435/contabil_dev \\
    python -I <connect>/scripts/contabil-core/povoar_concilpro_local.py
"""
import asyncio
import contextlib
import io
import logging
import os
import sys
from datetime import datetime
from urllib.parse import urlparse

url = os.environ.get("DATABASE_URL", "")
if urlparse(url.replace("+asyncpg", "")).hostname not in ("127.0.0.1", "localhost"):
    raise SystemExit("Só banco local.")
os.environ.setdefault("ENVIRONMENT", "development")
os.environ.setdefault("SECRET_KEY", "ensaio-local-sem-segredo-0123456789abcdef")
# A IA fica desligada: o bloco que só ela leria é descartado, como na produção sem a chave.
os.environ["OPENAI_API_KEY"] = ""
os.environ["ALLOW_FINANCIAL_DATA_TO_OPENAI"] = "false"
sys.path.insert(0, os.getcwd())
# O original escreve emoji no `print`; o console do Windows não os codifica.
sys.stdout.reconfigure(encoding="utf-8")
logging.disable(logging.WARNING)

import openpyxl  # noqa: E402
from fastapi import BackgroundTasks, HTTPException  # noqa: E402
from sqlalchemy import func, select, text  # noqa: E402
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine  # noqa: E402
from starlette.datastructures import UploadFile  # noqa: E402

from src.api.v1.concilpro import upload_arquivo  # noqa: E402
from src.db.models import CpArquivo, Empresa, Tenant  # noqa: E402

GABARITO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "src", "lib", "contabil-core", "concilpro", "gabarito")
PDF_PELAS_COLUNAS = "concilpro-dd0029d0e10f.pdf"  # dois fornecedores lidos pelas colunas
PDF_SO_COM_IA = "concilpro-020be09c72c8.pdf"  # nenhum bloco fecha sem a IA


def cnpj(base12: str) -> str:
    """CNPJ válido a partir de 12 dígitos inventados (os desta fase começam com 9)."""
    d = [int(c) for c in base12]
    for pesos in ([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]):
        r = sum(x * p for x, p in zip(d, pesos)) % 11
        d.append(0 if r < 2 else 11 - r)
    s = "".join(map(str, d))
    return f"{s[:2]}.{s[2:5]}.{s[5:8]}/{s[8:12]}-{s[12:]}"


# Layout do export: Data | Lote | Histórico | ... | Cta.C.Part. | Débito | Crédito | ... | Saldo
CABECALHO = ["Data", "Lote", "Histórico", "", "", "", "", "Cta.C.Part.", "Débito", "Crédito", "", "", "Saldo-Exercício"]


def linha(**campos) -> list:
    saida = [""] * 13
    for chave, indice in (("data", 0), ("lote", 1), ("historico", 2), ("cta", 7), ("debito", 8), ("credito", 9), ("saldo", 12)):
        if chave in campos:
            saida[indice] = campos[chave]
    return saida


def razao_xlsx(n: int) -> bytes:
    """O Razão de fornecedores em planilha, com o preâmbulo do relatório. `n` muda a empresa (o hash também)."""
    d = datetime
    blocos = [
        # Nota 1001 paga e 1002 parcial: EM_ABERTO, 300,00 a pagar.
        (9101, "2.1.3.01.0101", "FORNECEDOR ALFA INVENTADO LTDA", [
            linha(data=d(2026, 3, 1), lote=11, historico="COMPRAS CONFORME NF. Nº 1001", cta=609, credito=1000.00, saldo=-1000.00),
            linha(data=d(2026, 3, 5), lote=12, historico="COMPRAS CONFORME NF. Nº 1002", cta=609, credito=500.00, saldo=-1500.00),
            linha(data=d(2026, 3, 10), lote=13, historico="VLR REF PGTO FORNECEDOR ALFA", cta=1740, debito=1200.00, saldo=-300.00),
        ], (1200.00, 1500.00)),
        # Pagamento antes da compra: o adiantamento abate a nota (PAGO) e a conta fica QUITADO.
        (9102, "2.1.3.01.0102", "BETA SERVICOS FICTICIOS LTDA", [
            linha(data=d(2026, 3, 2), lote=21, historico="VLR REF PGTO ANTECIPADO BETA", cta=1740, debito=300.00, saldo=300.00),
            linha(data=d(2026, 3, 4), lote=22, historico="COMPRAS CONFORME NF. Nº 2001", cta=609, credito=300.00, saldo=0.00),
        ], (300.00, 300.00)),
        # Pagou mais do que comprou: ADIANTADO.
        (9103, "2.1.3.01.0103", "GAMA COMERCIO INVENTADO EIRELI", [
            linha(data=d(2026, 3, 3), lote=31, historico="COMPRAS CONFORME NF. Nº 3001", cta=609, credito=200.00, saldo=-200.00),
            linha(data=d(2026, 3, 8), lote=32, historico="VLR REF PGTO GAMA", cta=1740, debito=500.00, saldo=300.00),
        ], (500.00, 200.00)),
        # Só o saldo anterior zerado: SEM_MOVIMENTO.
        (9104, "2.1.3.01.0104", "DELTA TRANSPORTES FICTICIOS SA", [], (0, 0)),
        # O total impresso não fecha com a soma: `divergencia_calculo`.
        (9105, "2.1.3.01.0105", "EPSILON PECAS INVENTADAS LTDA", [
            linha(data=d(2026, 3, 6), lote=51, historico="COMPRAS CONFORME NF. Nº 5001", cta=609, credito=100.00, saldo=-100.00),
        ], (0, 150.00)),
    ]
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Razão"
    ws.append(["Empresa:", "", f"EMPRESA DO ENSAIO DO CONCILPRO {n}", "", "", "", "", "", "", "", "", "Folha:", "", 1])
    ws.append(["C.N.P.J.:", "", cnpj(f"9900000{n}0001")])
    ws.append(["Período:", "", "01/03/2026 - 31/03/2026"])
    ws.append([])
    ws.append(["RAZÃO"])
    ws.append([])
    ws.append(CABECALHO)
    for codigo, conta, nome, linhas, (debito, credito) in blocos:
        ws.append(["Conta:", codigo, conta, "", "", nome])
        ws.append(linha(historico="SALDO ANTERIOR", saldo=0.00))
        for li in linhas:
            ws.append(li)
        ws.append(["", "", "", "", "Total da conta:", "", "", "", debito, credito])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def zip_que_nao_e_planilha() -> bytes:
    import zipfile

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("leiame.txt", "nao sou o razao")
    return buf.getvalue()


async def main():
    engine = create_async_engine(url, echo=False)
    fabrica = async_sessionmaker(engine, expire_on_commit=False)

    async def enviar(empresa_id, nome: str, conteudo: bytes) -> str:
        """`POST /upload` do original, e o processamento em segundo plano logo depois, como o BackgroundTasks."""
        tarefas = BackgroundTasks()
        async with fabrica() as db:
            try:
                r = await upload_arquivo(tarefas, empresa_id, UploadFile(file=io.BytesIO(conteudo), filename=nome), db)
            except HTTPException as e:
                return f"{nome}: recusado ({e.status_code})"
        # O processamento do original é síncrono (psycopg2) e escreve emoji no `print`.
        with contextlib.redirect_stdout(io.StringIO()):
            for t in tarefas.tasks:
                t.func(*t.args, **t.kwargs)
        async with fabrica() as db:
            a = await db.get(CpArquivo, r["arquivo_id"])
            return f"{nome}: {a.status}, {a.total_fornecedores or 0} fornecedor(es)"

    async with fabrica() as db:
        tenant = (await db.execute(select(Tenant).where(Tenant.nome == "Escritório Fictício da Carga"))).scalar_one_or_none()
        if tenant is None:
            raise SystemExit("Rode antes o povoar_core_local.py, o povoar_conciliacao_local.py e o povoar_documentos_local.py.")
        ja = (await db.execute(
            select(func.count()).select_from(CpArquivo).join(Empresa, Empresa.id == CpArquivo.empresa_id).where(Empresa.tenant_id == tenant.id)
        )).scalar_one()
        if ja:
            raise SystemExit("ConcilPro já povoado. Recrie o banco para começar de novo.")
        empresas = (await db.execute(select(Empresa).where(Empresa.tenant_id == tenant.id).order_by(Empresa.created_at))).scalars().all()

    with open(os.path.join(GABARITO, PDF_PELAS_COLUNAS), "rb") as f:
        pdf_colunas = f.read()
    with open(os.path.join(GABARITO, PDF_SO_COM_IA), "rb") as f:
        pdf_so_ia = f.read()

    for n, empresa in enumerate(empresas, start=1):
        planilha = razao_xlsx(n)
        relatos = [
            await enviar(empresa.id, "razao-fornecedores-marco.xlsx", planilha),
            await enviar(empresa.id, "razao-fornecedores-pdf.pdf", pdf_colunas),
            await enviar(empresa.id, "razao-escaneado.pdf", pdf_so_ia),
            await enviar(empresa.id, "pacote.zip", zip_que_nao_e_planilha()),
            # O mesmo arquivo com ERRO: o original apaga o que havia e reprocessa a MESMA linha.
            await enviar(empresa.id, "pacote.zip", zip_que_nao_e_planilha()),
            # O mesmo arquivo CONCLUIDO com fornecedores: recusado ("Arquivo já foi importado anteriormente").
            await enviar(empresa.id, "razao-fornecedores-marco.xlsx", planilha),
        ]

        async with fabrica() as db:
            p = {"e": empresa.id}
            pt = {**p, "et": str(empresa.id)}
            # O que o original nunca grava: a conciliação compra × pagamento e as divergências.
            alfa = (await db.execute(text("SELECT id FROM cp_fornecedor WHERE empresa_id = :e AND codigo_conta = '9101'"), p)).scalar_one()
            compra = (await db.execute(text("SELECT id FROM cp_lancamento WHERE fornecedor_id = :f AND tipo_operacao = 'COMPRA' ORDER BY id LIMIT 1"), {"f": alfa})).scalar_one()
            pagamento = (await db.execute(text("SELECT id FROM cp_lancamento WHERE fornecedor_id = :f AND tipo_operacao = 'PAGAMENTO' ORDER BY id LIMIT 1"), {"f": alfa})).scalar_one()
            for credito, debito, valor, metodo in ((compra, pagamento, "1000.00", "AUTO_FIFO"), (compra, None, "0.01", "MANUAL")):
                await db.execute(text(
                    "INSERT INTO cp_conciliacao (empresa_id, fornecedor_id, lancamento_credito_id, lancamento_debito_id, valor_conciliado, metodo_match, confianca, observacao, created_at) "
                    "VALUES (:e, :f, :c, :d, CAST(:v AS numeric), :m, 90, 'conciliação inventada', now() AT TIME ZONE 'UTC')"
                ), {**p, "f": alfa, "c": credito, "d": debito, "v": valor, "m": metodo})
            for lanc, resolvido, diferenca in ((None, True, "10.00"), (compra, False, "-0.02"), (None, None, None)):
                await db.execute(text(
                    "INSERT INTO cp_divergencia (empresa_id, fornecedor_id, lancamento_id, tipo, severidade, descricao, valor_esperado, valor_encontrado, diferenca, resolvido, created_at) "
                    "VALUES (:e, :f, :l, 'SALDO_DIVERGENTE', 'MEDIA', 'divergência inventada', 100.00, 90.00, CAST(:dif AS numeric), :r, now() AT TIME ZONE 'UTC')"
                ), {**p, "f": alfa, "l": lanc, "r": resolvido, "dif": diferenca})

            # O que as travas do Connect recusariam (o serviço do original não deixa chegar assim).
            cancelado = (await db.execute(text(
                "INSERT INTO cp_arquivo (empresa_id, nome_arquivo, hash_arquivo, status, total_fornecedores, total_lancamentos, created_at) "
                "VALUES (:e, 'cancelado.xlsx', md5('cancelado' || :et) || md5('cancelado'), 'CANCELADO', 1, 1, now() AT TIME ZONE 'UTC') RETURNING id"
            ), pt)).scalar_one()
            orfao = (await db.execute(text(
                "INSERT INTO cp_fornecedor (empresa_id, arquivo_origem_id, codigo_conta, conta_contabil, nome_fornecedor, created_at, updated_at) "
                "VALUES (:e, :a, '9199', '2.1.3.01.0199', 'FORNECEDOR DO ARQUIVO CANCELADO', now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC') RETURNING id"
            ), {**p, "a": cancelado})).scalar_one()
            await db.execute(text(
                "INSERT INTO cp_lancamento (empresa_id, fornecedor_id, data_lancamento, historico, valor_debito, valor_credito, tipo_operacao, created_at) "
                "VALUES (:e, :f, '2026-03-15', 'COMPRA DO ARQUIVO CANCELADO', 0.00, 50.00, 'COMPRA', now() AT TIME ZONE 'UTC')"
            ), {**p, "f": orfao})
            await db.execute(text(
                "INSERT INTO cp_arquivo (empresa_id, nome_arquivo, hash_arquivo, status, created_at) "
                "VALUES (:e, 'sem-status.pdf', md5('sem-status' || :et) || md5('x'), NULL, now() AT TIME ZONE 'UTC')"
            ), pt)
            await db.execute(text(
                "INSERT INTO cp_arquivo (empresa_id, nome_arquivo, hash_arquivo, status, total_fornecedores, created_at) "
                "SELECT empresa_id, 'razao-em-maiusculas.xlsx', upper(hash_arquivo), 'CONCLUIDO', 0, now() AT TIME ZONE 'UTC' "
                "FROM cp_arquivo WHERE empresa_id = :e AND nome_arquivo = 'razao-fornecedores-marco.xlsx'"
            ), p)
            await db.commit()
        print(f"empresa {n}: " + "; ".join(relatos) + "; 2 conciliações e 3 divergências por SQL; 3 arquivos fora das travas (1 fornecedor e 1 lançamento caem junto)")
    await engine.dispose()


asyncio.run(main())

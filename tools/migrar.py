"""Converte a planilha antiga (ControlePagamento.xlsx) em web/seed.js (clientes + lançamentos).
Uso: python3 tools/migrar.py caminho/ControlePagamento.xlsx"""
import sys, json, re, openpyxl

src = sys.argv[1]
ws = openpyxl.load_workbook(src)["Contas"]
iso = lambda d: d.strftime("%Y-%m-%d") if d else ""
clientes, lancs = [], []
for i, r in enumerate(ws.iter_rows(min_row=7, max_row=ws.max_row, max_col=11, values_only=True), 1):
    if not r[2]:
        continue
    nome = re.sub(r"\s+", " ", str(r[2])).strip()
    n = len(clientes) + 1
    cid, lid = f"c{n:03d}", f"l{n:03d}"
    pago = r[6] or "NÃO"
    venc = r[4]
    atencao = (r[10] or "").strip()
    clientes.append(dict(
        id=cid, nome=nome, telefone="", email="",
        valor=float(r[3] or 0), diaVencimento=venc.day if venc else 10,
        observacao=(f"Anotação da planilha antiga (ATENÇÃO): {atencao}" if atencao else ""),
        ativo=True, isento=(pago == "GRATIS")))
    lancs.append(dict(
        id=lid, clienteId=cid, referencia="2026-11", valor=float(r[3] or 0),
        vencimento=iso(venc), forma=r[5] or "PIX", pago=pago,
        dataPagamento=iso(r[7]) if hasattr(r[7], "strftime") else "", obs=""))
clientes.sort(key=lambda c: c["nome"].lower())
seed = dict(clientes=clientes, lancamentos=lancs, config=dict(
    mensagemCobranca="Olá, {primeiro_nome}! Tudo bem? Passando para lembrar da mensalidade de {mes}, no valor de {valor}, com vencimento em {vencimento}. Qualquer dúvida é só me chamar. Obrigado!",
    diasAlerta=3))
open("web/seed.js", "w", encoding="utf-8").write(
    "/* Gerado por tools/migrar.py — dados de demonstração migrados da planilha antiga */\nwindow.SEED = "
    + json.dumps(seed, ensure_ascii=False, indent=1) + ";\n")
print(len(clientes), "clientes,", len(lancs), "lançamentos")
for l in lancs:
    if not l["vencimento"].startswith("2026-11"):
        print("ATENÇÃO vencimento fora de novembro:", next(c["nome"] for c in clientes if c["id"] == l["clienteId"]), l["vencimento"])

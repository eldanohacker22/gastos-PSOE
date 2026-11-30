#!/usr/bin/env python3
"""Une los ficheros de data/raw/*.json en public/data/gastos.json.

- Normaliza campos y descarta partidas sin importe (las de fecha sin confirmar
  se conservan con fecha null).
- Elimina duplicados (misma fecha + importe + concepto parecido, o mismo
  importe y concepto casi idéntico con fechas aproximadas).
- Si una partida aparece duplicada, conserva la que tenga fecha exacta y
  combina la marca "citado_por_vox" y la cita.
"""
import datetime as dt
import glob
import json
import os
import re
import sys
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")
OUT = os.path.join(ROOT, "public", "data", "gastos.json")
AJUSTES = os.path.join(ROOT, "data", "ajustes.json")

DESDE = "2022-10-01"
HASTA = "2026-11-30"

CATEGORIAS = {
    "Agua y saneamiento", "Género e igualdad", "Medio ambiente y clima",
    "Agricultura y ganadería", "Gobernanza y justicia", "Infraestructura y urbanismo",
    "Salud", "Educación", "Ayuda humanitaria", "Migración", "Derechos LGTBI",
    "Desarrollo económico", "Organismos internacionales", "Otros",
}
REGIONES = {"América Latina", "África", "Oriente Medio", "Asia", "Europa", "Global"}


def norm(s):
    s = unicodedata.normalize("NFD", str(s or "").lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9 ]+", " ", s).split()


def similar(a, b):
    wa, wb = set(norm(a)), set(norm(b))
    if not wa or not wb:
        return False
    return len(wa & wb) / min(len(wa), len(wb)) >= 0.6


def clean(it, origen):
    fecha = str(it.get("fecha") or "")[:10]
    try:
        dt.date.fromisoformat(fecha)
    except ValueError:
        fecha = None  # fecha sin confirmar: se conserva y se muestra aparte
    imp = it.get("importe")
    if isinstance(imp, str):
        imp = imp.replace(".", "").replace(",", ".").replace("€", "").strip()
        try:
            imp = float(imp)
        except ValueError:
            return None
    if not isinstance(imp, (int, float)) or imp <= 0:
        return None
    if fecha is not None and not (DESDE <= fecha <= HASTA):
        return None
    cat = it.get("categoria") or "Otros"
    if cat not in CATEGORIAS:
        cat = "Otros"
    reg = it.get("region") or "Global"
    if reg not in REGIONES:
        reg = "Global"

    def s(k, default=None):
        v = it.get(k)
        if v is None:
            return default
        v = str(v).strip()
        return v if v and v != "?" else default

    fuente = s("fuente")
    if fuente and not fuente.startswith("http"):
        fuente = None
    fuente2 = s("fuente2")
    if fuente2 and not fuente2.startswith("http"):
        fuente2 = None
    return {
        "fecha": fecha,
        "fecha_aprox": bool(it.get("fecha_aprox")) and fecha is not None,
        "concepto": s("concepto", "(sin título)"),
        "pais": s("pais", "Varios"),
        "region": reg,
        "beneficiario": s("beneficiario"),
        "importe": round(float(imp), 2),
        "instrumento": s("instrumento", "Otro"),
        "organo": s("organo"),
        "categoria": cat,
        "citado_por_vox": bool(it.get("citado_por_vox")),
        "cita": s("cita"),
        "fuente": fuente,
        "fuente2": fuente2 if fuente2 != fuente else None,
        "nota": s("nota"),
        "tipo": "aprobado",
        "_origen": origen,
    }


def is_dup(a, b):
    if abs(a["importe"] - b["importe"]) > 0.5:
        return False
    if a["fecha"] == b["fecha"]:
        return similar(a["concepto"], b["concepto"]) or a["pais"] == b["pais"]
    if a["fecha"] is None or b["fecha"] is None:
        return a["pais"] == b["pais"] and similar(a["concepto"], b["concepto"])
    # misma cantidad, mismo país y concepto parecido con fechas cercanas (<= 120 días)
    da, db = dt.date.fromisoformat(a["fecha"]), dt.date.fromisoformat(b["fecha"])
    return a["pais"] == b["pais"] and similar(a["concepto"], b["concepto"]) and abs((da - db).days) <= 120


def merge(a, b):
    def rank(x):
        return 2 if x["fecha"] is None else (1 if x["fecha_aprox"] else 0)
    keep, other = (a, b) if rank(a) <= rank(b) else (b, a)
    keep["citado_por_vox"] = keep["citado_por_vox"] or other["citado_por_vox"]
    keep["cita"] = keep["cita"] or other["cita"]
    if not keep["fuente2"] and other["fuente"] and other["fuente"] != keep["fuente"]:
        keep["fuente2"] = other["fuente"]
    keep["beneficiario"] = keep["beneficiario"] or other["beneficiario"]
    keep["nota"] = keep["nota"] or other["nota"]
    return keep


def main():
    items = []
    descartadas = 0
    for path in sorted(glob.glob(os.path.join(RAW, "*.json"))):
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict):
            data = data.get("items", [])
        for it in data:
            c = clean(it, os.path.basename(path))
            if c is None:
                descartadas += 1
                continue
            for i, prev in enumerate(items):
                if is_dup(prev, c):
                    items[i] = merge(prev, c)
                    break
            else:
                items.append(c)
    # Ajustes manuales
    with open(AJUSTES, encoding="utf-8") as f:
        aj = json.load(f)

    def match(it, r):
        return (it["fecha"] == r["fecha"] and abs(it["importe"] - r["importe"]) < 0.5
                and (r.get("pais") is None or it["pais"] == r["pais"]))

    usados = set()
    antes = len(items)
    for n, r in enumerate(aj.get("eliminar_duplicados", [])):
        nuevos = [it for it in items if not match(it, r)]
        if len(nuevos) < len(items):
            usados.add(("dup", n))
        items = nuevos
    for n, r in enumerate(aj.get("compromisos", [])):
        for it in items:
            if match(it, r):
                it["tipo"] = "compromiso"
                it["nota"] = (r["motivo"] + ". " + (it["nota"] or "")).strip()
                usados.add(("comp", n))
    sin_uso = [r for n, r in enumerate(aj.get("eliminar_duplicados", [])) if ("dup", n) not in usados]
    sin_uso += [r for n, r in enumerate(aj.get("compromisos", [])) if ("comp", n) not in usados]
    for r in sin_uso:
        print("AVISO: ajuste sin coincidencia:", r, file=sys.stderr)
    print(f"Duplicados eliminados por ajustes: {antes - len(items)}", file=sys.stderr)

    items.sort(key=lambda x: (x["fecha"] or "9999", -x["importe"]))
    for it in items:
        it.pop("_origen", None)
    out = {
        "meta": {
            "actualizado": dt.date.today().isoformat(),
            "periodo": [DESDE, HASTA],
            "nota": "Recopilación a partir de fuentes públicas enlazadas en cada partida; no es el listado oficial exhaustivo.",
            "total_aprobado": round(sum(i["importe"] for i in items if i["tipo"] == "aprobado"), 2),
            "total_compromisos": round(sum(i["importe"] for i in items if i["tipo"] == "compromiso"), 2),
            "partidas": len(items),
        },
        "items": items,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    m = out["meta"]
    print(f"{len(items)} partidas, aprobado {m['total_aprobado']:,.2f} €, compromisos {m['total_compromisos']:,.2f} €, descartadas {descartadas}", file=sys.stderr)


if __name__ == "__main__":
    main()

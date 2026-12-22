"""Derive store channels from reconciled vendor detail; all amounts are cents."""
import re
import unicodedata

LOCAL_KEYS = ("counter", "ml", "dist", "official")
EXCLUDED = {
    "MERCADO LIBRE GARZON", "MERCADO LIBRE 8 DE OCTUBRE",
    "FUNCIONARIOS", "INSTAGRAM", "FACEBOOK",
}

def normalize_name(value):
    text = unicodedata.normalize("NFKD", str(value or "").upper())
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = re.sub(r"[^A-Z0-9]+", " ", text).strip()
    return re.sub(r"\bMERCADOLIBRE\b", "MERCADO LIBRE", text)

def classify_name(value):
    name = normalize_name(value)
    if name == "MERCADO LIBRE PASO DE LA ARENA":
        return "ml"
    if name == "DISTRIBUCION":
        return "dist"
    if name in {"IMPORTADORES TIENDA OFICIAL", "TIENDA OFICIAL"}:
        return "official"
    if name in EXCLUDED or not name or name == "SIN VENDEDOR":
        return "other"
    # Unidentified marketplaces must not inflate counter or local ML.
    if re.match(r"^(MERCADO LIBRE|MELI)( |$)", name):
        return "other"
    return "counter"

def local_channels(record):
    sellers = record.get("sellers")
    total = record.get("sales")
    if not isinstance(sellers, list) or not sellers or type(total) is not int:
        return None
    result = dict.fromkeys((*LOCAL_KEYS, "other"), 0)
    for row in sellers:
        if not isinstance(row, dict) or type(row.get("sales")) is not int:
            return None
        result[classify_name(row.get("name"))] += row["sales"]
    if sum(result.values()) != total:
        return None
    # The report total includes every reconciled seller, even when their
    # channel is not part of the compact breakdown.
    return dict(channels=result, total=total,
                selectedTotal=sum(result[k] for k in LOCAL_KEYS))

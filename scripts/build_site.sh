#!/usr/bin/env bash
# Składa gotową stronę w katalogu _site:
#   /               strona główna z kafelkami (ten sam katalog repozytorium)
#   /przegladarka/  Przeglądarka programów lekowych (ten sam katalog repozytorium)
#   /kontrakty/     dashboard z repozytorium nfz-kontrakty-pl
#   /pacjenci/      dashboard z repozytorium PL-dashboard
#   /ceny/          ceny efektywne leków w programach lekowych (ten sam katalog repozytorium, ceny/)
#   /dynamika/      dynamika pacjentów w ośrodkach z repozytorium nfz-dynamika-pacjentow (dane z /pacjenci/data.json)
#   /konkursy/      konkursy NFZ na programy lekowe w 16 OW z repozytorium nfz_przetargi (scripts/build_site.py --shared)
#   /certyfikaty/   przeglądarka bazy certyfikatów INFARMA z repozytorium infarma-certyfikaty (katalog site/); bez kafelka, noindex
#   /refundacje/    procesy refundacyjne (AOTMiT, RP, KE, obwieszczenia) z repozytorium refundacje-monitor; bez kafelka, noindex
# Użycie: scripts/build_site.sh <katalog nfz-kontrakty-pl> <katalog PL-dashboard> [<katalog nfz-dynamika-pacjentow>] [<katalog nfz_przetargi>] [<katalog infarma-certyfikaty>] [<katalog refundacje-monitor>]
set -euo pipefail
K="${1:?podaj katalog nfz-kontrakty-pl}"; P="${2:?podaj katalog PL-dashboard}"; Y="${3:-}"; Z="${4:-}"; C="${5:-}"; R="${6:-}"
OUT="${OUT:-_site}"
rm -rf "$OUT"; mkdir -p "$OUT/assets" "$OUT/przegladarka" "$OUT/kontrakty/data" "$OUT/kontrakty/vendor" "$OUT/pacjenci"
cp index.html CNAME .nojekyll "$OUT/"
cp -r assets/. "$OUT/assets/"
cp -r przegladarka/. "$OUT/przegladarka/"
if [ -d ceny ]; then mkdir -p "$OUT/ceny"; cp -r ceny/. "$OUT/ceny/"; fi
cp "$K/index.html" "$OUT/kontrakty/"
cp "$K/vendor/xlsx.full.min.js" "$OUT/kontrakty/vendor/"
cp "$K/data/kontrakty.json" "$OUT/kontrakty/data/"
python3 - "$K/data/kontrakty.json" "$OUT/kontrakty/meta.json" <<'PY'
import json, sys
j = json.load(open(sys.argv[1], encoding="utf-8"))
m = j["meta"]
m["total"] = round(sum(r["Sumaryczna kwota kontraktu"] or 0 for r in j["rows"]), 2)
json.dump({k: m[k] for k in ("generated", "rows", "total")}, open(sys.argv[2], "w"))
PY
cp -r "$P"/. "$OUT/pacjenci/"
rm -rf "$OUT/pacjenci/.git" "$OUT/pacjenci/.github" "$OUT/pacjenci/README.md"
if [ -n "$Y" ] && [ -f "$Y/index.html" ]; then
  mkdir -p "$OUT/dynamika"
  cp -r "$Y"/. "$OUT/dynamika/"
  rm -rf "$OUT/dynamika/.git" "$OUT/dynamika/.github" "$OUT/dynamika/README.md"
else
  echo "Uwaga: brak katalogu nfz-dynamika-pacjentow – pomijam /dynamika/" >&2
fi
if [ -n "$Z" ] && [ -f "$Z/scripts/build_site.py" ]; then
  python3 "$Z/scripts/build_site.py" "$OUT/konkursy" --shared || echo "Uwaga: nie udało się złożyć /konkursy/" >&2
else
  echo "Uwaga: brak katalogu nfz_przetargi – pomijam /konkursy/" >&2
fi
if [ -n "$C" ] && [ -f "$C/site/index.html" ]; then
  mkdir -p "$OUT/certyfikaty"
  cp -r "$C/site/." "$OUT/certyfikaty/"
else
  echo "Uwaga: brak katalogu infarma-certyfikaty – pomijam /certyfikaty/" >&2
fi
if [ -n "$R" ] && [ -f "$R/scripts/build_site.py" ]; then
  python3 "$R/scripts/build_site.py" "$OUT/refundacje" --shared || echo "Uwaga: nie udało się złożyć /refundacje/" >&2
else
  echo "Uwaga: brak katalogu refundacje-monitor – pomijam /refundacje/" >&2
fi
echo "Złożono $OUT: $(find "$OUT" -type f | wc -l) plików, $(du -sh "$OUT" | cut -f1)"

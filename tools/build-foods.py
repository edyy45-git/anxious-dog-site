"""Rebuilds foodlog/foods.json from USDA's survey foods (FNDDS), which are public domain.

Download the "Survey (FNDDS)" JSON zip from https://fdc.nal.usda.gov/download-datasets, then run:
    python3 tools/build-foods.py path/to/FoodData_Central_survey_food_json_....zip

Each row: [name, calories, protein, carbs, fat (all per 100 g), [[portion, grams], ...], typical grams, 1 if general, fiber per 100 g]
"""
import json, re, sys, zipfile
from pathlib import Path

z = zipfile.ZipFile(sys.argv[1])
foods = json.loads(z.read(z.namelist()[0]))["SurveyFoods"]
rows, seen = [], set()
num = lambda v: int(v) if v == int(v) else v
for f in foods:
    cat = f.get("wweiaFoodCategory", {}).get("wweiaFoodCategoryDescription", "")
    if re.search(r"formula|human milk|baby|not included", cat, re.I):
        continue
    n = {x["nutrient"]["number"]: x.get("amount", 0) for x in f["foodNutrients"]}
    if "208" not in n:
        continue
    raw = f["description"]
    # NFS and "NS as to ..." mean "not specified": the everyday version of a food
    name = re.sub(r",?\s*\bNS as to [^,]*(, skin (not )?eaten)?", r"\1", raw)
    name = re.sub(r",?\s*\bNFS\b", "", name).strip(" ,")
    if name.lower() in seen:
        continue
    seen.add(name.lower())
    por, typical = [], 0
    for p in sorted(f.get("foodPortions", []), key=lambda p: p.get("sequenceNumber", 99)):
        d, g = p.get("portionDescription", ""), num(p["gramWeight"])
        if d == "Quantity not specified":
            typical = g
        elif d and g > 0:
            por.append([re.sub(r",?\s*\bNFS\b", "", d), g])
    rows.append([name] + [num(round(n.get(k, 0), 1)) for k in ("208", "203", "205", "204")] + [por, typical, int(name != raw), num(round(n.get("291") or 0, 1))])
out = Path(__file__).parent.parent / "foodlog" / "foods.json"
out.write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n")
print(len(rows), "foods,", out.stat().st_size, "bytes")

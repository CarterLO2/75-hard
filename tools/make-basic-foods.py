"""Builds data/basic-foods.json from the USDA FoodData Central "SR Legacy" CSV download.

Usage: python3 tools/make-basic-foods.py <folder with the unzipped CSV files>
Get the files from https://fdc.nal.usda.gov/download-datasets (SR Legacy, CSV).

Each food is [name, calories, protein, carbs, fat, [[serving, grams], ...]], with
nutrition per 100 g. The common foods come first: each line of
basic-food-names.txt is friendly name|USDA name|serving to offer first (optional).
"""
import collections, csv, json, pathlib, re, sys

here = pathlib.Path(__file__).parent
source = pathlib.Path(sys.argv[1])
read = lambda name: csv.DictReader(open(source / name, encoding='utf-8'))

SKIP = {'Baby Foods', 'American Indian/Alaska Native Foods'}
NUTRIENTS = {'1008': 0, '1003': 1, '1005': 2, '1004': 3}  # calories, protein, carbs, fat

categories = {r['id']: r['description'] for r in read('food_category.csv')}
nutrition = collections.defaultdict(lambda: [None] * 4)
for r in read('food_nutrient.csv'):
    if r['nutrient_id'] in NUTRIENTS and r['amount'] != '':
        nutrition[r['fdc_id']][NUTRIENTS[r['nutrient_id']]] = float(r['amount'])

NOTE = re.compile(r"\s*\(Includes foods for USDA's Food Distribution Program\)", re.I)
SIZE = re.compile(r'\s*\([^)]*"[^)]*\)')  # such as (7" to 7-7/8" long)
tidy = lambda n: int(n) if float(n).is_integer() else round(float(n), 2)
servings = collections.defaultdict(list)
for r in sorted(read('food_portion.csv'), key=lambda r: int(r['seq_num'] or 0)):
    label = SIZE.sub('', r['modifier'] or r['portion_description'])
    grams = float(r['gram_weight'] or 0)
    if not label or 'yield from' in label or grams <= 0 or len(label) > 45:
        continue
    servings[r['fdc_id']].append([f"{tidy(r['amount'] or 1)} {label}", tidy(grams)])

foods = {}
for r in read('food.csv'):
    values = nutrition[r['fdc_id']]
    if categories.get(r['food_category_id']) in SKIP or values[0] is None:
        continue
    name = NOTE.sub('', r['description'])
    foods[name.lower()] = [name, *[None if v is None else tidy(round(v, 1)) for v in values], servings[r['fdc_id']]]

common, missing = [], []
for line in (here / 'basic-food-names.txt').read_text().splitlines():
    name, original, *usual = line.split('|')
    food = foods.pop(original.lower(), None)
    if food:
        if usual:  # the serving to offer first
            if not any(label.startswith(usual[0]) for label, _ in food[5]):
                sys.exit(f'{name} has no serving "{usual[0]}"')
            food[5].sort(key=lambda s: not s[0].startswith(usual[0]))
        common.append([name, *food[1:5], food[5][:5]])
    else:
        missing.append(line)
if missing:
    sys.exit('No USDA food for:\n' + '\n'.join(missing))

out = here.parent / 'data' / 'basic-foods.json'
rest = sorted(([*f[:5], f[5][:5]] for f in foods.values()), key=lambda f: f[0].lower())
out.write_text(json.dumps({'common': len(common), 'foods': common + rest}, ensure_ascii=False, separators=(',', ':')))
print(len(common), 'common foods,', len(rest), 'others,', out.stat().st_size // 1024, 'KB')

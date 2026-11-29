# Nutrition data writing rules

Food nutrition values must be verifiable later. These rules apply to the research issues (#31, #32, #33) and to manual entry.

## Values

- Store nutrition **per serving**. If the product label is per 100g, write the serving as `100`, `g`.
- For sources such as the Ministry of Food and Drug Safety (MFDS) food nutrition DB, which give values per 100g (or 100mL) together with the total content, **convert to the total content** and store that. If there is no total content, store it as 100g (100mL). When you compare with the source, convert back to a per-100 value first.
- **Write the name, brand, and category in English** (user decision on #351, 2026-11-27). Use the common English name with the Korean dish in front when there is no good English word, for example `Jajangmyeon (black bean noodles)`, and the brand's English spelling, for example `McDonald's`. Keep the Korean name, or the Korean `brand name`, in `search_alias` (below), so a Korean search still finds the food. The source page keeps its own spelling, which is how you check the row.
- If there are several records for the same food, choose in this order: **measured analysis value → collected value → calculated value, records whose total content differs from the reference amount, eating out → home cooking → institutional meals, newest creation date**. The source itself calls calculated values reference values, so use them only when there is no analysis record. A total content of `100g` or `-` means there is no per-portion information.
- When you look for candidates, also look for the other spellings in the source. Spacing and word order differ, so the exactly matching name misses them. For example jajangmyeon is `자장면` and tuna gimbap is `김밥_참치` there, and jeyuk-bokkeum is `돼지고기볶음(제육볶음)`.
- **Keep the serving unit the source gives** (user decision on #199, 2026-11-22). A drink the source gives per 100 g, or a franchise drink listed in g, stays in `g`; do not turn it into mL. Write milliliters as `mL`, never `ml`. Only a solid food that a source lists in mL is stored in `g`, with the same number.
- Calories are in kcal, carbs, protein, fat, and sugars in g, and sodium in mg.
- **Leave an unknown value as NULL. Do not write 0.** Use 0 only when it really is 0. A value given only as a range, such as "less than 1g", is also NULL.
- For a packaged product (#32), write the total content at the end of the name (`Galbitang (beef rib soup) 400g`), and write the reference amount of the nutrition label as the serving. If the two are the same, the label is per total content, and if the serving is smaller, the label is per part of the weight.
- Store numbers to two decimal places. The screen and the API reject finer values.
- The checked date cannot be in the future.
- If the same menu item comes in different sizes, tell them apart by name. For example `Whopper` and `Whopper Junior`.
- Foods are told apart by the combination of name and brand, and cannot be registered twice.

## Sources

| `source_type` | Meaning                                 | Source URL | Checked date |
| ------------- | --------------------------------------- | ---------- | ------------ |
| `official`    | Official data of the maker or the brand | Required   | Required     |
| `public`      | Public food nutrition data              | Required   | Required     |
| `label`       | What is printed on the product package  | Optional   | Required     |
| `estimate`    | An estimate                             | Optional   | Optional     |
| `manual`      | Manual entry (source unknown)           | Optional   | Optional     |

- Do not write an estimate as `official`.
- Numbers copied onto a shopping site or a blog are not `official`. If you cannot find the original, write `estimate`. The product label on an official shop run directly by the maker (for example CJ CheilJedang CJ The Market, #32) is `official`.
- The official tables of franchises (#31) usually have only saturated fat and no total fat or carbs. Do not put saturated fat in `fat`. Leave a missing value as NULL.
- If a table is published only as an image, enlarge it and read it, then read it once more separately to match. Also compare with the daily value percentages written in the table (protein 55g, sodium 2,000mg). Write the URL of that image as the source URL. The method and the result are in the [#31 record](changes/31-franchise-foods.md).

## Adding research data

Add research data with a `database/migrations/NNN_foods_<name>.sql` migration. The form below does not create a duplicate food with the same name and brand when it runs again, and it changes the values **only when the checked date of the research is newer than the checked date of the existing values**.

What happens to a value fixed on the screen after a rerun depends on what was fixed.

| What was fixed on the screen                      | When the same research is run again           |
| ------------------------------------------------- | --------------------------------------------- |
| Checked date left as it is or made newer          | The fixed value stays                         |
| Checked date cleared                              | The fixed value stays                         |
| Checked date changed to earlier than the research | Overwritten with the research value           |
| Name or brand changed                             | One more food appears from the research value |

```sql
INSERT INTO foods (name, brand, category, serving_size, serving_unit, calories, carbs, protein, fat, sugars, sodium, source_type, source_url, checked_on, is_junk, search_alias)
VALUES
  ('Example', 'Brand', NULL, 100, 'g', 250, NULL, 10, 8, NULL, 500, 'official', 'https://example.com/nutrition', '2026-10-31', true, U&'\BE0C\B79C\B4DC \C608\C2DC')
ON CONFLICT (name, COALESCE(brand, '')) DO UPDATE SET
  category = EXCLUDED.category,
  serving_size = EXCLUDED.serving_size,
  serving_unit = EXCLUDED.serving_unit,
  calories = EXCLUDED.calories,
  carbs = EXCLUDED.carbs,
  protein = EXCLUDED.protein,
  fat = EXCLUDED.fat,
  sugars = EXCLUDED.sugars,
  sodium = EXCLUDED.sodium,
  source_type = EXCLUDED.source_type,
  source_url = EXCLUDED.source_url,
  checked_on = EXCLUDED.checked_on,
  updated_at = now()
WHERE EXCLUDED.checked_on > foods.checked_on;
```

- **The junk food flag (`is_junk`, #38) is set only on the first insert.** Franchise fast food menu items (burger, pizza, and chicken franchises and so on) go in as `true`, and other foods as `false`. Do not put it in `DO UPDATE SET`. That way a flag the user changed on the screen stays when a new research updates the food. A meal record keeps its own flag from when it was recorded, so changing the flag does not change the totals of past records.
- `backend/test/foods.integration.test.ts` runs the example above as it is and checks it. If you change the form, check the test too.
- **Write a checked date in research data whatever the source type is.** Without a date, a later research cannot update it.
- **A food with no date is not changed by research data.** This protects values entered by hand on the screen. To change it to the research value, use the correction method below.
- **Do not use the form above to correct a value with the same date.** With the same date the row is ignored without an error, and the wrong value stays. Correct it with an `UPDATE` migration as below, with a condition so that it changes only when the wrong value is still there. That way a value fixed later is kept when it runs again.

  ```sql
  UPDATE foods SET calories = 510, updated_at = now()
  WHERE name = 'Example' AND brand = 'Brand' AND calories = 500;
  ```

- **`search_alias` (#351) is the hidden Korean search text.** The food search reads it together with the brand and name, and no screen or API response shows it. Write the Korean `brand name` as the screens used to show it (the example's alias spells 브랜드 예시, "brand example"), and leave it out of `DO UPDATE SET`, as with `is_junk`. It is NULL for a food a person adds.
- Write Korean in SQL as `U&'\C608\C2DC'` (the word 예시, "example"), with one backslash before each code value. Only `search_alias` needs it.

When you apply it to an existing DB, **a food of the same name with an earlier date is changed to the research value.** If there is user data, check the foods whose names overlap before you apply it. The values of meal records that are already registered do not change.

## Looking up the MFDS DB

- **On the screen (#118):** the add-food dialog's "Find in the MFDS database" searches the Open API (`FoodNtrCpntDbInfo03`) through the app's API with the shared Public Data Portal key (`FOOD_NTR_SERVICE_KEY`, from SSM). A picked match fills a draft by the value and source rules above (converted to the total content, the total at the end of the name, `public`, the detail page below as the source, today as the checked date); it is saved only with Save. **Exception to the English rule:** the draft's name and brand are the database's Korean text, because the screen cannot write the English name and `search_alias` for the person. Translate them before saving if you want the English form; a Korean name is still found by a Korean search. A name or maker too long for the food limits is cut or left empty, and a record whose basis amount cannot be read is not offered.
- Detail page (source URL): `https://various.foodsafetykorea.go.kr/nutrient/general/food/detail.do?searchFoodCd=<food code>&searchRegionCd=ZZ&searchMonthCd=AVG`
- For the list, give `listJson.do` on the same path `searchText`, `dbGrpCm=D` (food) or `dbGrpCm=R` (raw material), `searchDetailMode=all`, `searchOper=AND`, `searchOrderby=CAL`, `pagenum`, `pagesize`, and `searchPageCnt`. Without `searchOrderby`, an empty result comes back with no error.
- When you read the public pages, leave a gap between requests. If you must fetch a lot, it is more stable to use a key for the Open API of the public data portal (`FoodNtrCpntDbInfo03`).
- Windows `curl` can garble Korean in its arguments. Use Node `fetch`.

## Estimates from the daily food list (#382)

A food typed on the daily list with no calories gets numbers in this order:

1. **A stored food with the same name.** The name matches without case and spaces, as the name alone, as "brand name", or as the Korean `search_alias`. A food with no calories does not match. The item copies the food's per-serving numbers and links to it (`food_id`).
2. **A Claude estimate.** With no match, the server asks Claude for one typical Korean serving (calories, carbs, protein, fat, sugars, sodium) after the item is saved, so adding stays instant. The reply must be a JSON object of six non-negative numbers; anything else counts as a failure. The numbers go on the item and into `foods` as a new food with `source_type = 'estimate'`, a serving of `1 serving`, no source URL and no checked date, so the next time the name matches in step 1 with no call.
3. **No estimate.** With no `ANTHROPIC_API_KEY` on the server, or when the call fails, the item stays saved with no numbers and shows "No estimate". Its calories count as unknown in the totals.

An item shows its state in `meal_entries.estimate_status`: `pending`, `estimated`, `failed`, `manual` (numbers typed by hand, which an estimate never overwrites), or empty (a stored food, or an item from before #382). A `pending` item older than 3 minutes is read as `failed`. Estimates are rough: say so wherever the numbers are shown, and treat `estimate` rows of `foods` as less reliable than every other source.

## Verification

For a research issue, compare a sample with the source again as the done criteria of that issue say, and record the result in the change record.

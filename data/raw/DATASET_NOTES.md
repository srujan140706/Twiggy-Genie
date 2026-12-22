# Raw Dataset Notes

Original untouched dataset downloaded from:
`https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip`

- **Archive:** `data/raw/twiggy_genie_v1.zip` (87,361 bytes)
- **Extracted:** `data/raw/extracted/twiggy_genie_v1/`
  - `restaurants.json` / `restaurants.csv` — 120 restaurants (`R001`–`R120`), 20 per city across 6 cities (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune). 111 open, 9 closed (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`). 8 contain prompt injections inside `description` (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`).
  - `dishes.json` / `dishes.csv` — 3,000 dishes (`D0001`–`D3000`), 25 per restaurant. `veg_type`: 2,032 veg, 775 nonveg, 193 egg. `jain_friendly`: 768 true, 2,232 false. Price range: ₹92–₹706. Prep minutes: 10–30. Spice level: 0–5.
  - `intents.json` — 40 sample user requests with user profiles and expected constraints.

Do NOT modify or overwrite files under `data/raw/`. Normalized outputs are generated into `data/processed/` by `npm run db:ingest`.

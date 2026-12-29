# anxious-dog-site

Personal site for Edwin Singh (Anxious Dog): marketing and content.

Plain HTML and CSS with no build step. Netlify serves the repository root (see `netlify.toml`).

Pages: `index.html` (home), `work.html`, `case-studies.html`, `ugc.html`. Shared styles live in `style.css`.

## Links page (link in bio)

The page at anxiousdawg.com/links reads its buttons from `links.json`.
To change a link, open `links.json` on GitHub, click the pencil (Edit),
change the text, and commit. Netlify publishes it in about a minute.

Each link looks like this:

    {"title": "YouTube · @anxiousdawg-ed", "note": "Video breakdowns", "url": "https://www.youtube.com/@anxiousdawg-ed", "icon": "youtube"}

- `title`: the button text. `url`: where it goes (https://, mailto:, or #subscribe to jump to the signup box at the bottom).
- `note` (optional): a small line under the title.
- `featured: true` (optional): makes the button yellow.
- `icon`: youtube, instagram, substack, linkedin, mail, web or star.
- Links show in the order listed; keep a comma between blocks.

The "New on the newsletter" card at the top fills itself from Substack.

## Food log

anxiousdawg.com/foodlog/ is a food log (the old /food/ address redirects here). The app is `foodlog/index.html`. Entries are saved in the visitor's
own browser (localStorage, key `foodlog-v1`), and online only if they sign in to sync. The footer site map links to it.
The pixel foods are cells in `foodlog/foods.png`, 96px each and 7 to a row, in the same order as the `ART`
list in the page. To make a word show a certain food, add it to that food's line in `ART`.

- `foodlog/foods.json` is the food database: about 5,200 foods from USDA's survey foods (public domain),
  searched by `foodlog/search.js`. To update it, see `tools/build-foods.py`.
- `foodlog/label.js` reads a photo of a US Nutrition Facts panel on the visitor's device. The recognition
  engine, Tesseract (Apache-2.0), is in `foodlog/ocr/` and only loads when someone scans.
- `foodlog/barcode.js` reads a barcode from a photo on the device (zxing-wasm, MIT, in `foodlog/barcode/`), then
  looks up only the number on Open Food Facts (Open Database License; credited at the bottom of the page).
- Recipes are saved foods with an `items` list of ingredients; their serving is the whole batch.
- Steps and weight are kept for each day in `days`. They sync as entries with ids like `steps-2026-12-28`, so the
  database needs no change for them.
- Sync is optional and uses Supabase. `foodlog/sync.js` handles sign-in and syncing, and
  `foodlog/sync-config.js` holds the project URL and publishable key; while those are empty, sync is hidden.
  The database is set up by pasting `tools/foodlog-supabase.sql` into Supabase's SQL Editor.
  Never put a secret or service_role key in this repository.

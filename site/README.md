# Astro Starter Kit: Blog

```sh
npm create astro@latest -- --template blog
```

> 🧑‍🚀 **Seasoned astronaut?** Delete this file. Have fun!

Features:

- ✅ Minimal styling (make it your own!)
- ✅ 100/100 Lighthouse performance
- ✅ SEO-friendly with canonical URLs and Open Graph data
- ✅ Sitemap support
- ✅ RSS Feed support
- ✅ Markdown & MDX support

## 🚀 Project Structure

Inside of your Astro project, you'll see the following folders and files:

```text
├── public/
├── src/
│   ├── assets/
│   ├── components/
│   ├── content/
│   ├── layouts/
│   └── pages/
├── astro.config.mjs
├── README.md
├── package.json
└── tsconfig.json
```

Astro looks for `.astro` or `.md` files in the `src/pages/` directory. Each page is exposed as a route based on its file name.

There's nothing special about `src/components/`, but that's where we like to put any Astro/React/Vue/Svelte/Preact components.

The `src/content/` directory contains "collections" of related Markdown and MDX documents. Use `getCollection()` to retrieve posts from `src/content/blog/`, and type-check your frontmatter using an optional schema. See [Astro's Content Collections docs](https://docs.astro.build/en/guides/content-collections/) to learn more.

Any static assets, like images, can be placed in the `public/` directory.

## 🧞 Commands

All commands are run from the root of the project, from a terminal:

| Command                   | Action                                           |
| :------------------------ | :----------------------------------------------- |
| `npm install`             | Installs dependencies                            |
| `npm run dev`             | Starts local dev server at `localhost:4321`      |
| `npm run build`           | Build your production site to `./dist/`          |
| `npm run preview`         | Preview your build locally, before deploying     |
| `npm run astro ...`       | Run CLI commands like `astro add`, `astro check` |
| `npm run astro -- --help` | Get help using the Astro CLI                     |

## 📥 Importing notes from Notion

Notion's **Markdown** export is lossy — it flattens toggles, columns, and callouts
(plain markdown can't express them). Notion's **HTML** export keeps them, so it's the
source we convert from.

`scripts/notion-to-mdx.mjs` (zero dependencies, pure Node) turns a Notion HTML export
into an Astro `.mdx` note that uses the components in `src/components/notion/`:

- Notion toggle (▸ dropdown) → `<Toggle summary="…">`
- Notion columns → `<Columns cols={n}><Column>…</Column></Columns>`
- Notion callout → `<Callout emoji="…">`
- Notion equations (inline + block) → `$…$` / `$$…$$`, rendered by KaTeX. A paragraph
  containing *only* an inline equation is promoted to display math, so wide matrices
  center and scroll instead of squishing.
- Notion images → copied into `src/assets/<slug>/` and rewritten to a relative
  path, so Astro's image pipeline optimizes them

### How to export from Notion

Open the page → `•••` menu → **Export** → Format: **HTML**, Include content: **Everything**.
Unzip it; the page's `.html` file is your input.

### How to run

Run from `site/`. The HTML file is the **first argument**:

```sh
node scripts/notion-to-mdx.mjs <export.html> [options]
```

Typical note import:

```sh
node scripts/notion-to-mdx.mjs "path/to/Notion Export.html" \
  --topic=economics --slug=against-platforms --date=2025-05-23 \
  --tags=prosperity-project
```

Add `--stdout` to preview the MDX without writing a file.

**Merging several Notion pages into one post:** pass more than one `.html` file. The
pages become "Part 1/2/3" sections (in argument order) under a contents list, and links
between them turn into in-page jumps. Give the combined post a `--title`:

```sh
node scripts/notion-to-mdx.mjs "notion-exports/vi-a/Private & Shared/Variational Inference 76dee385726140c0a2fe629e7f96c168.html" \
  "notion-exports/vi-a/Private & Shared/Variational Inference/Evidence Lower Bound cc223f4a890845aa860cbe20d43ca1cf.html" \
  "notion-exports/vi-b/Private & Shared/Autoencoders 7cc7dd401b2144998a6d9f6480028057.html" \
  --title="Variational Inference and Generative Modeling" --topic=machine-learning \
  --tags=variational-inference,generative-models,deep-learning \
  --hero=../../../assets/engineering-stockphoto.jpg --description="…"
```

| Option           | Default                                    | Notes                                             |
| :--------------- | :----------------------------------------- | :------------------------------------------------ |
| `--out=`         | `src/content/<collection>/<topic>/<slug>.mdx` | Explicit output path                           |
| `--collection=`  | `notes`                                    | `notes` \| `writing` \| `projects`                |
| `--topic=`       | parent dir of `--out`, else `misc`         | notes only                                        |
| `--slug=`        | slugified title                            | filename / URL slug                               |
| `--title=`       | Notion page title                          | override                                          |
| `--description=` | first paragraph                            | override                                          |
| `--date=`        | the page's `<time datetime>`, else today   | override the pubDate                              |
| `--tags=`        | none                                       | comma-separated; must match files in `content/tags/` |
| `--hero=`        | topic stock photo, else first page image   | heroImage path                                    |
| `--assets=`      | `src/assets/<slug>/`                       | where page images are copied                      |
| `--no-images`    | —                                          | skip copying images (leaves Notion's paths)       |
| `--stdout`       | —                                          | print instead of writing                          |

### Notes / caveats

- **Math needs KaTeX.** `astro.config.mjs` wires `remark-math` + `rehype-katex`, and
  `BlogPost.astro` imports `katex/dist/katex.min.css`. Without those, `$…$` renders as
  literal dollar signs.
- **Keep `katex` pinned to the version `rehype-katex` bundles** (currently `0.16.47` —
  check with `npm ls katex`, all three lines should say the same version). `rehype-katex`
  renders the HTML with its *own* nested katex, while the CSS import resolves to the
  *top-level* one. A mismatch silently breaks accents: 0.18 renamed `.accent` to
  `.katex-accent`, so `\vec` arrows lose `position: relative` and fall to the bottom of
  the glyph. Nothing errors — it just looks wrong.
- **The default heroImage is the page's first image**, which then appears twice (hero +
  body). Pass `--hero=` to point at something else.
- **Column ratios are dropped** — columns render equal-width and stack on mobile. If a
  column is still too tight (a wide matrix beside an image, say), unwrap that
  `<Columns>` block by hand in the `.mdx`. Re-running the converter restores it, since
  Notion's HTML says it's a 2-column list.
- **Toggles default to closed** (that's the point of a toggle). Add `open` in the MDX
  to expand one by default.
- **Don't leave raw exports under `src/content/`** — the collection globs `**/*.{md,mdx}`,
  so a stray frontmatter-less `.md` will break `npm run build`. Unzip exports into
  `notion-exports/` at the root of `site/` (git-ignored) and convert from there.
- After importing, run `npm run build` to catch any schema errors, then click through the
  note in `npm run dev`.

## 👀 Want to learn more?

Check out [our documentation](https://docs.astro.build) or jump into our [Discord server](https://astro.build/chat).

## Credit

This theme is based off of the lovely [Bear Blog](https://github.com/HermanMartinus/bearblog/).

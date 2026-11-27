#!/usr/bin/env node
/**
 * latex-to-mdx.mjs — convert a LaTeX project (e.g. an Overleaf zip) into an `.mdx`
 * file plus its figures, ready to render with KaTeX on the site.
 *
 * The heavy lifting is done by pandoc (must be installed: `brew install pandoc`).
 * Pandoc parses the LaTeX, expands \newcommand macros (\R → \mathbb{R}), numbers
 * theorem/definition environments, and turns \includegraphics into images. This
 * script then fixes the things that break or look wrong in MDX:
 *
 *   - `{` `}` `<` in plain text      → escaped (MDX would read them as JSX)
 *   - `$$…$$` in the middle of text  → moved onto its own lines (else it renders inline)
 *   - `<div class="definition">`     → `<div className="latex-env latex-definition">`
 *                                      (styled in src/styles/global.css)
 *   - `![image](figures/x.png)`      → `![x](./figures/x.png)`, and the file is copied
 *
 * Usage:
 *   node scripts/latex-to-mdx.mjs <project.zip | project-dir> --out=<dir> [options]
 *
 * Options:
 *   --out=<dir>           Where to write `report.mdx` and `figures/` (required)
 *   --main=<file.tex>     Main .tex file inside the project (default: the one with \documentclass)
 *   --title=<text>        Override the title from \title{}
 *   --description=<text>  Override the description (default: start of first paragraph)
 *
 * Example:
 *   node scripts/latex-to-mdx.mjs ../../My_Report.zip \
 *     --out=src/pages/projects/my-report/_report --title="My Report"
 *
 * Then import it from an .astro page:
 *   import Report, { frontmatter } from './_report/report.mdx';
 * (A folder starting with `_` is ignored by Astro's router, so it won't become a URL.)
 */

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// ─────────────────────────────────────────────────────────── args ──────────
const argv = process.argv.slice(2);
const input = argv.find((a) => !a.startsWith('--'));
const flags = Object.fromEntries(
	argv
		.filter((a) => a.startsWith('--'))
		.map((a) => {
			const [k, ...v] = a.slice(2).split('=');
			return [k, v.length ? v.join('=') : true];
		}),
);

if (!input || !flags.out) {
	console.error('Usage: node scripts/latex-to-mdx.mjs <project.zip | dir> --out=<dir> [--main=main.tex] [--title=..] [--description=..]');
	process.exit(1);
}

// ─────────────────────────────────────────────────── locate sources ──────────
let srcDir = path.resolve(input);
if (srcDir.endsWith('.zip')) {
	const tmp = mkdtempSync(path.join(os.tmpdir(), 'latex-to-mdx-'));
	execFileSync('unzip', ['-q', '-o', srcDir, '-d', tmp]);
	srcDir = tmp;
}

/** All files under dir (skips __MACOSX junk from macOS-made zips). */
function walk(dir) {
	return readdirSync(dir).flatMap((name) => {
		if (name === '__MACOSX' || name.startsWith('.')) return [];
		const p = path.join(dir, name);
		return statSync(p).isDirectory() ? walk(p) : [p];
	});
}
const allFiles = walk(srcDir);

let mainTex = flags.main ? path.join(srcDir, flags.main) : allFiles.find((f) => f.endsWith('.tex') && /\\documentclass/.test(readFileSync(f, 'utf8')));
if (!mainTex || !existsSync(mainTex)) {
	console.error('Could not find the main .tex file. Pass --main=<file.tex>.');
	process.exit(1);
}
const texDir = path.dirname(mainTex);

// ─────────────────────────────────────────────────────────── pandoc ──────────
// Plain pandoc markdown, minus the extensions that emit syntax MDX doesn't understand.
const FORMAT = 'markdown-raw_html-raw_attribute-fenced_divs-bracketed_spans-header_attributes-link_attributes-smart-citations';
const pandoc = (args) => execFileSync('pandoc', [path.basename(mainTex), '-f', 'latex', '--quiet', ...args], { cwd: texDir, encoding: 'utf8' });

// \section → <h2>, since the page title is already the <h1>.
let md = pandoc(['-t', FORMAT, '--wrap=none', '--shift-heading-level-by=1']);

// Title/author/date live in the preamble metadata, not the body; pull them with a tiny template.
const tmpl = path.join(mkdtempSync(path.join(os.tmpdir(), 'latex-to-mdx-tmpl-')), 'meta.txt');
writeFileSync(tmpl, '$title$\u0001$for(author)$$author$$sep$, $endfor$\u0001$date$\u0001$abstract$');
const [mTitle, mAuthors, mDate, mAbstract] = pandoc(['-t', 'plain', '--wrap=none', `--template=${tmpl}`]).split('\u0001').map((s) => s.trim());

// ───────────────────────────────────────────── MDX-safety pass ──────────
// Walk the text and copy math/code through untouched; escape JSX-significant
// characters everywhere else.
function mdxEscape(src) {
	let out = '';
	let i = 0;
	while (i < src.length) {
		const rest = src.slice(i);
		let m;
		if ((m = rest.match(/^```[\s\S]*?\n```/))) {
			out += m[0];
		} else if ((m = rest.match(/^\$\$([\s\S]+?)\$\$/))) {
			// Display math: give it its own block so remark-math renders it centered.
			out += `\n\n$$\n${m[1].trim()}\n$$\n\n`;
		} else if ((m = rest.match(/^\$(?!\s)((?:\\.|[^$\\])+?)\$/))) {
			out += m[0];
		} else if ((m = rest.match(/^`[^`\n]*`/))) {
			out += m[0];
		} else if ((m = rest.match(/^<\/?(div|span)\b[^>]*>/))) {
			out += m[0].replace(/\bclass="([^"]*)"/, (_, c) => `className="latex-env ${c.split(/\s+/).map((x) => `latex-${x}`).join(' ')}"`);
		} else if ((m = rest.match(/^\\./))) {
			out += m[0]; // already-escaped character (pandoc writes \$ \* \< etc.)
		} else if ('{}<'.includes(src[i])) {
			out += '\\' + src[i];
			i += 1;
			continue;
		} else {
			out += src[i];
			i += 1;
			continue;
		}
		i += m[0].length;
	}
	return out.replace(/\n{3,}/g, '\n\n');
}
md = mdxEscape(md);
// Spans are inline, so only divs (theorem environments) get the block styling.
md = md.replace(/<span className="latex-env /g, '<span className="');

// ─────────────────────────────────────────────────────────── figures ──────────
const outDir = path.resolve(flags.out);
mkdirSync(path.join(outDir, 'figures'), { recursive: true });
const IMG_EXTS = ['', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp'];
const warnings = [];

md = md.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (whole, alt, ref) => {
	// LaTeX lets you omit the extension and use \graphicspath, so search a bit.
	const candidates = IMG_EXTS.map((e) => path.join(texDir, ref + e));
	let found = candidates.find((c) => existsSync(c) && statSync(c).isFile());
	if (!found) found = allFiles.find((f) => IMG_EXTS.some((e) => path.basename(f) === path.basename(ref) + e));
	if (!found) {
		warnings.push(`figure not found: ${ref}`);
		return whole;
	}
	if (found.endsWith('.pdf')) warnings.push(`PDF figure can't be shown in a browser; convert to PNG/SVG: ${ref}`);
	const name = path.basename(found);
	copyFileSync(found, path.join(outDir, 'figures', name));
	const niceAlt = alt && alt !== 'image' ? alt : path.parse(name).name.replace(/[_-]+/g, ' ');
	return `![${niceAlt}](./figures/${name})`;
});

// ─────────────────────────────────────────────────────── frontmatter ──────────
const firstPara = md.split('\n\n').find((p) => /^[A-Za-z]/.test(p.trim())) ?? '';
const plain = (s) => s.replace(/\$[^$]*\$/g, '').replace(/[*_`\\]/g, '').replace(/\s+/g, ' ').trim();
let description = flags.description || plain(mAbstract || firstPara);
if (description.length > 200) description = description.slice(0, 197).replace(/\s+\S*$/, '') + '…';

const fm = {
	title: flags.title || mTitle || path.parse(mainTex).name,
	authors: mAuthors,
	date: mDate,
	description,
};
const yaml = Object.entries(fm)
	.filter(([, v]) => v)
	.map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
	.join('\n');

const header = `{/* Generated by scripts/latex-to-mdx.mjs from ${path.basename(input)}. Hand edits are fine — re-running the script overwrites them. */}`;
const outFile = path.join(outDir, 'report.mdx');
writeFileSync(outFile, `---\n${yaml}\n---\n\n${header}\n\n${md.trim()}\n`);

console.log(`Wrote ${path.relative(process.cwd(), outFile)} (+ ${readdirSync(path.join(outDir, 'figures')).length} figures)`);
for (const w of warnings) console.warn(`  warning: ${w}`);

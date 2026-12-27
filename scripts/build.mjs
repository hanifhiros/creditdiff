/**
 * build.mjs - bundles the browser app into one self-contained dist/index.html
 * (scripts, styles and demo fixtures inlined; works offline and from file://; optional film served alongside).
 *
 *   node scripts/build.mjs           production build
 *   node scripts/build.mjs --serve   rebuild on change and serve http://localhost:8000
 */
import * as esbuild from 'esbuild';
import { fileURLToPath } from 'node:url';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const portable = process.argv.includes('--portable');
const serve = process.argv.includes('--serve');
const root = new URL('../', import.meta.url);
const path = (p) => fileURLToPath(new URL(p, root));

/**
 * Inlines the bundle into web/index.html and keeps the HTML template under watch.
 * @type {import('esbuild').Plugin}
 */
const singleFile = {
  name: 'single-file',
  setup(build) {
    build.onLoad({ filter: /web[\\/]app\.js$/ }, async (args) => ({
      contents: await readFile(args.path, 'utf8'),
      loader: 'js',
      watchFiles: [path('web/index.html')],
    }));
    build.onEnd(async (result) => {
      if (result.errors.length) return;
      const output = (ext) => result.outputFiles.find((f) => f.path.endsWith(ext)).text;
      const html = (await readFile(path('web/index.html'), 'utf8'))
        .replace('<link rel="stylesheet" href="style.css">', () => `<style>${output('.css')}</style>`)
        .replace('<script type="module" src="app.js"></script>', () => `<script type="module">${output('.js').replaceAll('</script', '<\\/script')}</script>`);
      await mkdir(path('dist'), { recursive: true });
      // The hosted page can start without downloading the film. The portable copy travels alone.
      await copyFile(path('web/creditdiff-demo.mp4'), path('dist/creditdiff-demo.mp4'));
      if (portable) {
        const film = await readFile(path('web/creditdiff-demo.mp4'), 'base64');
        const single = html.replace('src="creditdiff-demo.mp4"', () => 'src="data:video/mp4;base64,' + film + '"');
        await writeFile(path('dist/CreditDiff_Neon_Studio.html'), single);
      }
      await writeFile(path('dist/index.html'), html);
      console.log(`dist/index.html (${Math.round(html.length / 1024)} kB)`);
    });
  },
};

/** @type {import('esbuild').BuildOptions} */
const options = {
  entryPoints: [path('web/app.js')],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  loader: { '.csv': 'text' },
  minify: !serve,
  legalComments: 'none',
  write: false,
  outdir: path('dist'),
  plugins: [singleFile],
};

if (serve) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: path('dist'), port: Number(process.env.PORT ?? 8000) });
  console.log(`CreditDiff running at http://localhost:${port}`);
} else {
  await esbuild.build(options);
}

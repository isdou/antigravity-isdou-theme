import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));
const entryJs = resolve(__dirname, 'src/app.js');
const entryCss = resolve(__dirname, 'src/styles.css');
const outHtml = resolve(__dirname, '../dist/project-board-app.html');

async function build() {
  const [jsResult, rawCss] = await Promise.all([
    esbuild.build({
      entryPoints: [entryJs],
      bundle: true,
      format: 'iife',
      platform: 'browser',
      target: ['es2022'],
      minify: true,
      sourcemap: false,
      write: false,
      define: {
        'process.env.NODE_ENV': '"production"',
      },
    }),
    readFile(entryCss, 'utf8'),
  ]);

  const cssResult = await esbuild.transform(rawCss, {
    loader: 'css',
    minify: true,
  });

  const jsCode = jsResult.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const cssCode = cssResult.code.replace(/<\/style/gi, '<\\/style');

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="color-scheme" content="light dark" />
<title>项目看板 · Project Board</title>
<style>${cssCode}</style>
</head>
<body>
<div id="app" class="pb-app"></div>
<script>${jsCode}</script>
</body>
</html>
`;

  await mkdir(dirname(outHtml), { recursive: true });
  await writeFile(outHtml, html, 'utf8');

  const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
  console.log(
    `[project-board-ui] Built ${outHtml} (${kb(Buffer.byteLength(html, 'utf8'))} total | JS ${kb(Buffer.byteLength(jsCode, 'utf8'))} | CSS ${kb(Buffer.byteLength(cssCode, 'utf8'))})`,
  );
}

build().catch((err) => {
  console.error('[project-board-ui] Build failed:', err);
  process.exit(1);
});

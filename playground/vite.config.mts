import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { marked } from 'marked';
import { defineConfig, type Plugin } from 'vite';

const repoRoot = resolve(import.meta.dirname, '..');
const repoUrl = 'https://github.com/RamonGebben/Gamepad-SDK';
const readmeId = 'virtual:readme';
const resolvedReadmeId = `\0${readmeId}`;

const pkg = JSON.parse(
  readFileSync(resolve(repoRoot, 'package.json'), 'utf8'),
) as { version: string };

// Renders README.md at build time, so the docs section never drifts from the README.
const readme = (): Plugin => ({
  name: 'gamepad-sdk-readme',
  resolveId: id => (id === readmeId ? resolvedReadmeId : undefined),
  load(id) {
    if (id !== resolvedReadmeId) return undefined;

    const path = resolve(repoRoot, 'README.md');
    this.addWatchFile(path);

    const markdown = readFileSync(path, 'utf8').replace(/^# .*\n/, '');
    const html = marked
      .parse(markdown, { async: false })
      // Relative links point into the repo, which isn't part of the site.
      .replace(/href="\.\/([^"]+)"/g, `href="${repoUrl}/blob/main/$1"`);

    return `export default ${JSON.stringify(html)};`;
  },
});

export default defineConfig({
  root: import.meta.dirname,
  // Relative base so the build works on GitHub Pages' /Gamepad-SDK/ path and locally.
  base: './',
  define: {
    __SDK_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [readme()],
  server: {
    open: true,
  },
  build: {
    outDir: resolve(repoRoot, 'dist-site'),
    emptyOutDir: true,
  },
});

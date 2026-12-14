// Builds site/demo.html: the real web page (src/ui.html) with the sample data of mock.js and the tour, in one file
// that runs in any browser without a server. Run it after a change to the page: bun site/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname;
const read = (path) => readFileSync(join(here, path), 'utf8');
let page = read('../src/ui.html');

const replace = (from, to) => {
  if (!page.includes(from)) throw new Error(`src/ui.html changed: "${from}" is not there`);
  page = page.replace(from, () => to);
};

const search =
  'A clickable demo of Rika AI Dev Kit, a developer toolkit for AI coding agents. It shows a dashboard of dev servers and checks, a task board, agent sessions with file claims, branch changes with diff and merge, and failed tests, on sample data, with a guided tour.';
replace('<title>Rika AI Dev Kit</title>', `<title>Rika AI Dev Kit demo</title>\n<meta name="claude:search" content="${search}">\n<script>\n${read('mock.js')}</script>`);
replace('</body>', `<style>\n${read('tour.css')}</style>\n<script>\n${read('tour.js')}</script>\n</body>`);
// Core: its prebuilt bundle inline (plugins/core: bun run build), on the simulator only.
const core = read('../plugins/core/build/core.js').replaceAll('</script', '<\\/script');
replace('</body>', `<script>window.RIKA_DEMO = true;\n${core}</script>\n</body>`);

writeFileSync(join(here, 'demo.html'), page);
console.log(`site/demo.html: ${Math.round(page.length / 1024)} KB`);

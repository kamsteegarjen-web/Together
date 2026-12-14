// Bundles the real app with the mock backend for local browser tests.
import { build } from '/opt/npm-tools/node_modules/esbuild/lib/main.js';
import fs from 'fs';
const root = new URL('..', import.meta.url).pathname;
const out = root + 'test/out';
fs.mkdirSync(out, { recursive: true });
await build({
  entryPoints: [root + 'src/main.tsx'],
  bundle: true, outfile: out + '/app.js', format: 'esm', jsx: 'automatic', minify: false, sourcemap: 'inline',
  nodePaths: ['/opt/npm-tools/node_modules'],
  define: {
    'import.meta.env.VITE_SUPABASE_URL': '"http://mock"',
    'import.meta.env.VITE_SUPABASE_ANON_KEY': '"mock"',
    'import.meta.env.PROD': 'false',
    'process.env.NODE_ENV': '"development"',
  },
  loader: { '.css': 'css' },
  plugins: [{
    name: 'mocks',
    setup(b) {
      b.onResolve({ filter: /^@supabase\/supabase-js$/ }, () => ({ path: root + 'test/mock-supabase.ts' }));
      b.onResolve({ filter: /^@fontsource/ }, () => ({ path: 'font', namespace: 'empty' }));
      b.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: '', loader: 'css' }));
    },
  }],
  logLevel: 'warning',
});
const html = fs.readFileSync(root + 'index.html', 'utf8')
  .replace('<script type="module" src="/src/main.tsx"></script>', '<link rel="stylesheet" href="/app.css"><script type="module" src="/app.js"></script>');
fs.writeFileSync(out + '/index.html', html);
fs.cpSync(root + 'public', out, { recursive: true });
console.log('built', fs.statSync(out + '/app.js').size, 'bytes');

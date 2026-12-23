process.env['NODE_ENV'] = 'development';
const [root, outDir] = process.argv.slice(2);
if (root === undefined || outDir === undefined) throw new Error('usage: node first-ten-build.ts <checkout> <out dir>');
process.chdir(root);
const { build } = await import(`${root}/node_modules/vite/dist/node/index.js`);
const from = Date.now();
await build({ root, mode: 'development', logLevel: 'error', build: { outDir, emptyOutDir: true, copyPublicDir: false, minify: false, sourcemap: false, reportCompressedSize: false } });
process.stderr.write(`built in ${((Date.now() - from) / 1000).toFixed(1)}s\n`);

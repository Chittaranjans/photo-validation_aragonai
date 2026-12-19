import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stub = path.join(root, 'scripts', 'empty-backend.js');

await build({
  entryPoints: [path.join(root, 'node_modules/@vladmandic/face-api/dist/face-api.esm-nobundle.js')],
  outfile: path.join(root, 'vendor/face-api.node.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  logLevel: 'warning',
  plugins: [
    {
      name: 'tfjs-node-pure-js',
      setup(b) {
        b.onResolve({ filter: /^@tensorflow\/tfjs\/dist\/index\.js$/ }, () => ({
          path: path.join(root, 'node_modules/@tensorflow/tfjs/dist/tf.node.js'),
        }));
        b.onResolve({ filter: /^@tensorflow\/tfjs-backend-(webgl|wasm)\/dist\/index\.js$/ }, () => ({ path: stub }));
      },
    },
  ],
});
console.log('Built vendor/face-api.node.cjs');

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const dist = path.resolve('dist'),
  walk = (dir) =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .flatMap((f) => (f.isDirectory() ? walk(path.join(dir, f.name)) : [path.join(dir, f.name)]));
const assets = [
  '/',
  '/icon.svg',
  '/manifest.webmanifest',
  ...['assets', 'icons', 'images', 'licenses'].flatMap((folder) =>
    walk(path.join(dist, folder)).map(
      (file) => '/' + path.relative(dist, file).replaceAll(path.sep, '/'),
    ),
  ),
];
const template = fs.readFileSync('public/sw.js', 'utf8'),
  digest = crypto.createHash('sha256').update(template);
for (const asset of assets.toSorted())
  digest
    .update(asset)
    .update(
      fs.readFileSync(
        asset === '/' ? path.join(dist, 'index.html') : path.join(dist, asset.slice(1)),
      ),
    );
const version = digest.digest('hex').slice(0, 12);
fs.writeFileSync(
  path.join(dist, 'sw.js'),
  template
    .replace('__BUILD_CACHE__', `goc-dep-${version}`)
    .replace('__PRECACHE_ASSETS__', JSON.stringify(assets)),
);
console.info(`PWA: ${assets.length} tài nguyên giao diện, phiên bản ${version}.`);

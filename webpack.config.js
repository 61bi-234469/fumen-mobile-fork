const CopyPlugin = require("copy-webpack-plugin");
const { GenerateSW } = require('workbox-webpack-plugin');
const webpack = require('webpack');

const path = require('path');
const { execFileSync } = require('child_process');
// GitHub Actionsへの移行に合わせて、ビルド番号は1000から開始する
const buildNumber = process.env.GITHUB_RUN_NUMBER
    ? parseInt(process.env.GITHUB_RUN_NUMBER) + 1000
    : undefined
// CI builds are stamped from the checked-out commit rather than the workflow run number.
// deploy.yml rebuilds main on every develop push; a per-run stamp would change the main bundle
// hash and sw.js, so production clients would re-download the bundle and see the update toast
// although the production source is unchanged. The commit count keeps the number increasing
// across builds; it needs the full history (fetch-depth: 0 in deploy.yml). The run number stays
// as the fallback.
const runGit = (args) => {
    try {
        const output = execFileSync('git', args, {
            cwd: __dirname,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
        return output !== '' ? output : undefined;
    } catch (e) {
        return undefined;
    }
};
const resolveCommitVersion = () => {
    const commit = runGit(['rev-parse', '--short=8', 'HEAD']);
    if (commit === undefined) {
        return undefined;
    }
    // A shallow clone would report a misleading count such as 1, so show the commit alone.
    const isShallow = runGit(['rev-parse', '--is-shallow-repository']) === 'true';
    const count = isShallow ? undefined : runGit(['rev-list', '--count', 'HEAD']);
    return count !== undefined ? `${count} (${commit})` : commit;
};
const version = buildNumber
    ? (resolveCommitVersion() || `${buildNumber}`)
    : `dev-${new Date().toISOString()}`;
const cacheId = 'fumen-mobile-fork';
const destDirectory = path.join(__dirname, 'dest')

// Keep in sync with THIRD_PARTY_LICENSES.md. Covers packages bundled into the JS output
// (check with `webpack --json`) and packages whose files are copied as-is.
const shippedPackageLicenses = [
    '@babel/runtime/LICENSE',
    '@haelp/teto/LICENSE.md',
    '@hyperapp/html/LICENSE.md',
    'hyperapp/LICENSE.md',
    'i18next/LICENSE',
    'i18next-browser-languagedetector/LICENSE',
    'konva/LICENSE',
    'lodash/LICENSE',
    'material-icons/LICENSE',
    'materialize-css/LICENSE',
    'tslib/LICENSE.txt',
    'workbox-core/LICENSE',
];

module.exports = (_env, argv = {}) => {
    const mode = argv.mode || 'production';
    const isDevelopment = mode === 'development';
    const isDebug = process.env.DEBUG_ON === undefined
        ? mode === 'development'
        : process.env.DEBUG_ON === 'true';
    // Ship both AI engines by default; allow explicit opt-out builds with SOLD_SLEAR_ENABLED=false.
    const soldSlearEnabled = process.env.SOLD_SLEAR_ENABLED === undefined
        ? true
        : process.env.SOLD_SLEAR_ENABLED === 'true';
    // help.html marks the Sold Slear credits with SOLD_SLEAR:BEGIN / END comments, either on their
    // own lines around a block or inline within a line.
    const transformHelpHtml = (content) => {
        const text = content.toString();
        return soldSlearEnabled
            ? text.replace(/^[ \t]*<!-- SOLD_SLEAR:(BEGIN|END) -->\r?\n/gm, '')
                .replace(/<!-- SOLD_SLEAR:(BEGIN|END) -->/g, '')
            : text.replace(/^[ \t]*<!-- SOLD_SLEAR:BEGIN -->[\s\S]*?<!-- SOLD_SLEAR:END -->\r?\n/gm, '')
                .replace(/<!-- SOLD_SLEAR:BEGIN -->[\s\S]*?<!-- SOLD_SLEAR:END -->/g, '');
    };

    // Development builds skip ts-loader's type check (two TypeScript programs, one per instance,
    // re-checked on every rebuild); `yarn typecheck` and CI still check types.
    // SKIP_TYPE_CHECK=true does the same for a production build. The dev-workflow e2e shards set it:
    // the check is more than half of their build time, while the unit job and deploy.yml's full
    // builds already check the same commit. Release builds must leave it unset.
    const skipTypeCheck = isDevelopment || process.env.SKIP_TYPE_CHECK === 'true';
    const tsLoader = (options = {}) => ({ loader: 'ts-loader', options: { ...options, transpileOnly: skipTypeCheck } });
    const workerTsLoader = tsLoader({ instance: 'worker', configFile: 'tsconfig.worker.json' });

    return {
    // Loader options (such as the env.ts replacements) are not part of the cache key, so key the
    // cache on the values they depend on. The dev version stamp may show an earlier build time.
    cache: isDevelopment
        ? {
            type: 'filesystem',
            version: JSON.stringify({ isDebug, soldSlearEnabled }),
            buildDependencies: { config: [__filename] },
        }
        : false,
    entry: {
        main: './src/actions.ts',
    },
    output: {
        filename: '[name].[contenthash:8].bundle.js',
        // Only the entry bundles referenced from index.html are content-hashed. Worker chunks keep
        // their fixed names: a tab still running the previous build asks for the names it was
        // built with, and GitHub Pages no longer serves a hashed name from an older deploy.
        chunkFilename: '[id].bundle.js',
        path: destDirectory,
        // 古い workbox / wasm / チャンクが dest に残って配信・E2E されないよう毎回消す。
        clean: true,
    },
    experiments: {
        asyncWebAssembly: true,
    },
    module: {
        rules: [
            {
                test: /env\.ts$/,
                loader: 'string-replace-loader',
                options: {
                    search: '###VERSION###',
                    replace: version,
                }
            },
            {
                test: /env\.ts$/,
                loader: 'string-replace-loader',
                options: {
                    search: '###DEBUG###',
                    replace: JSON.stringify(isDebug),
                }
            },
            {
                test: /cold_clear[\\/](ColdClearWrapper|cold_clear\.worker)\.ts$/,
                use: [workerTsLoader],
            },
            {
                test: /sold_slear[\\/]sold_slear\.worker\.ts$/,
                use: [workerTsLoader],
            },
            {
                test: /ttrm[\\/](ReplayWorkerWrapper|replay\.worker)\.ts$/,
                use: [workerTsLoader],
            },
            {
                test: /pc_finder[\\/](PcFinderWorkerWrapper|pc_finder\.worker)\.ts$/,
                use: [workerTsLoader],
            },
            {
                test: /cover_finder[\\/](CoverFinderWorkerWrapper|cover_finder\.worker)\.ts$/,
                use: [workerTsLoader],
            },
            {
                test: /\.tsx?$/,
                exclude: [
                    /cold_clear[\\/](ColdClearWrapper|cold_clear\.worker)\.ts$/,
                    /sold_slear[\\/]sold_slear\.worker\.ts$/,
                    /ttrm[\\/](ReplayWorkerWrapper|replay\.worker)\.ts$/,
                    /pc_finder[\\/](PcFinderWorkerWrapper|pc_finder\.worker)\.ts$/,
                    /cover_finder[\\/](CoverFinderWorkerWrapper|cover_finder\.worker)\.ts$/,
                ],
                use: [tsLoader({ compilerOptions: { module: 'esnext' } })],
            },
            {
                test: /\.css$/i,
                use: 'css-loader',
            },
        ]
    },
    optimization: {
        splitChunks: {
            name: 'vendor',
            // The PC and Cover finder workers keep their own copy of the few modules they share with the page;
            // otherwise they would load the whole vendor chunk before they could start
            chunks: chunk => chunk.name !== 'pc-finder-worker' && chunk.name !== 'cover-finder-worker',
        },
    },
    resolve: {
        extensions: ['.ts', '.tsx', '.js', '.jsx'],
        alias: {
            chalk: path.join(__dirname, 'src/lib/ttrm/chalk_stub.js'),
        },
    },
    plugins: [
        new webpack.DefinePlugin({
            __DEBUG__: JSON.stringify(isDebug),
            __SOLD_SLEAR_ENABLED__: JSON.stringify(soldSlearEnabled),
        }),
        new CopyPlugin({
            patterns: [
                {
                    from: path.join(__dirname, 'resources'),
                    to: destDirectory,
                    globOptions: { ignore: ['**/help.html'] },
                },
                {
                    from: path.join(__dirname, 'resources/help.html'),
                    to: destDirectory,
                    transform: transformHelpHtml,
                },
                {
                    from: path.join(__dirname, 'node_modules/materialize-css/dist/js/materialize.min.js'),
                    to: path.join(destDirectory, 'materialize'),
                },
                {
                    from: path.join(__dirname, 'node_modules/materialize-css/dist/css/materialize.min.css'),
                    to: path.join(destDirectory, 'materialize'),
                },
                {
                    from: path.join(__dirname, 'node_modules/material-icons/iconfont/filled.css'),
                    to: path.join(destDirectory, 'material-iconfont/filled.css'),
                },
                {
                    from: path.join(__dirname, 'node_modules/material-icons/iconfont/material-icons.woff2'),
                    to: path.join(destDirectory, 'material-iconfont/material-icons.woff2'),
                },
                {
                    from: path.join(__dirname, 'node_modules/material-icons/iconfont/material-icons.woff'),
                    to: path.join(destDirectory, 'material-iconfont/material-icons.woff'),
                },
                // License texts of the npm packages whose code or assets ship in dest/.
                // Kept under third_party/ so the service worker never precaches them.
                ...shippedPackageLicenses.map(file => ({
                    from: path.join(__dirname, 'node_modules', file),
                    to: path.join(destDirectory, 'third_party', 'npm', file),
                    toType: 'file',
                })),
                {
                    from: path.join(__dirname, 'LICENSE'),
                    to: destDirectory,
                },
                {
                    from: path.join(__dirname, 'THIRD_PARTY_LICENSES.md'),
                    to: destDirectory,
                },
                {
                    from: path.join(__dirname, 'third_party'),
                    to: path.join(destDirectory, 'third_party'),
                },
            ],
        }),
        // Rewrite index.html script tags to the content-hashed bundle filenames before GenerateSW
        // reads compilation assets, so HTTP caches (e.g. GitHub Pages max-age=600) never serve a
        // stale bundle against a refreshed HTML document.
        {
            apply(compiler) {
                compiler.hooks.thisCompilation.tap('InjectHashedBundlesPlugin', (compilation) => {
                    compilation.hooks.processAssets.tap({
                        name: 'InjectHashedBundlesPlugin',
                        stage: webpack.Compilation.PROCESS_ASSETS_STAGE_OPTIMIZE_TRANSFER - 20,
                    }, () => {
                        const indexAsset = compilation.getAsset('index.html');
                        if (!indexAsset) {
                            throw new Error('InjectHashedBundlesPlugin: index.html asset not found');
                        }
                        const mainEntry = compilation.entrypoints.get('main');
                        const entryFiles = mainEntry ? mainEntry.getFiles().filter(file => file.endsWith('.js')) : [];
                        const vendorFile = entryFiles.find(file => /^vendor\.[0-9a-f]+\.bundle\.js$/.test(file));
                        const mainFile = entryFiles.find(file => /^main\.[0-9a-f]+\.bundle\.js$/.test(file));
                        if (!vendorFile || !mainFile) {
                            throw new Error(
                                `InjectHashedBundlesPlugin: expected hashed vendor/main bundles, got: ${entryFiles.join(', ')}`
                            );
                        }
                        const html = indexAsset.source.source().toString();
                        const updated = html
                            .replace('<script src="vendor.bundle.js"></script>', `<script src="${vendorFile}"></script>`)
                            .replace('<script src="main.bundle.js"></script>', `<script src="${mainFile}"></script>`);
                        if (!updated.includes(`<script src="${vendorFile}"></script>`)
                            || !updated.includes(`<script src="${mainFile}"></script>`)) {
                            throw new Error('InjectHashedBundlesPlugin: failed to rewrite bundle script tags in index.html');
                        }
                        compilation.updateAsset('index.html', new webpack.sources.RawSource(updated));
                    });
                });
            },
        },
        new GenerateSW({
            cacheId: cacheId,
            swDest: 'sw.js',
            clientsClaim: true,
            skipWaiting: true,
            exclude: [
                /^(?:manual|release-notes|third_party)\//,
                // Keep manifest and apple-touch-icon assets available for offline installation.
                /^icons\/(?:favicon[-.]|ms-icon-|apple-icon(?:-precomposed)?\.png$)/,
                /\.wasm$/,
                /^(?:LICENSE|THIRD_PARTY_LICENSES\.md|vendor(?:\.[0-9a-f]+)?\.bundle\.js\.LICENSE\.txt)$/,
                /^(?:robots\.txt|sitemap\.xml|browserconfig\.xml|google47229da306c3f676\.html)$/,
                // Browsers fall back to the WOFF only when the WOFF2 cannot be used; runtime-cached below.
                /^material-iconfont\/material-icons\.woff$/,
            ],
            runtimeCaching: [{
                // The file name has no content hash, so refresh it in the background after a package upgrade.
                urlPattern: /\/material-iconfont\/material-icons\.woff$/,
                handler: 'StaleWhileRevalidate',
                options: {
                    cacheName: `${cacheId}-icon-font-fallback`,
                    expiration: {
                        // Production and /preview/ share the origin and this cache.
                        maxEntries: 2,
                    },
                },
            }, {
                urlPattern: /\.wasm$/,
                handler: 'CacheFirst',
                options: {
                    cacheName: `${cacheId}-wasm`,
                    expiration: {
                        // Cold Clear and Sold Slear, each with one previous version kept.
                        maxEntries: 4,
                        maxAgeSeconds: 30 * 24 * 60 * 60,
                    },
                },
            }],
        }),
    ]
    };
};

import * as fs from 'fs';
import * as path from 'path';

// resources/ はCopyPluginでそのままdest/へ配られる静的ファイルであり、ビルド時の検証が入らない。
// canonical/OGP/JSON-LDの重複やJSON・XMLの破損を検知するため、ファイル内容を直接検査する。

const productionUrl = 'https://61bi-234469.github.io/fumen-mobile-fork/';
const resources = path.join(__dirname, '..', '..', 'resources');
const manualSlugs = ['index', 'edit', 'input', 'tree', 'ai', 'io', 'replay', 'reference'];

const read = (...names: string[]): string => fs.readFileSync(path.join(resources, ...names), 'utf-8');

const count = (text: string, pattern: RegExp): number => (text.match(pattern) || []).length;

const relativeReferences = (html: string): string[] => {
    const pattern = /(?:href|src)="((?:\.\.\/|\.\/)[^"]*)"/g;
    const references: string[] = [];
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(html)) !== null) {
        references.push(match[1]);
    }
    return references;
};

const stripQueryAndHash = (reference: string): string => reference.split(/[?#]/)[0];

const sectionIds = (html: string): string[] =>
    (html.match(/<section\b[^>]*\bid="([^"]+)"/g) || [])
        .map(section => (section.match(/\bid="([^"]+)"/) as RegExpMatchArray)[1]);

const fragmentAnchors = (html: string): string[] =>
    (html.match(/href="#([^"]+)"/g) || [])
        .map(anchor => (anchor.match(/href="#([^"]+)"/) as RegExpMatchArray)[1]);

const pagePublicUrl = (lang: 'ja' | 'en', slug: string): string => {
    const prefix = lang === 'en' ? `${productionUrl}manual/en/` : `${productionUrl}manual/`;
    return slug === 'index' ? prefix : `${prefix}${slug}.html`;
};

const siblingLangHref = (lang: 'ja' | 'en', slug: string): string => {
    if (lang === 'ja') {
        return `./en/${slug}.html`;
    }
    return `../${slug}.html`;
};

const expectLocalReference = (
    html: string,
    manualFile: string,
    reference: string,
    expectedFile: string,
) => {
    expect(html).toContain(`href="${reference}"`);
    expect(path.resolve(path.dirname(manualFile), stripQueryAndHash(reference))).toBe(expectedFile);
};

describe('static SEO resources', () => {
    describe('index.html', () => {
        const html = read('index.html');

        test('declares each canonical and social metadata entry exactly once', () => {
            expect(count(html, /<link rel="canonical"/g)).toBe(1);
            expect(count(html, /property="og:title"/g)).toBe(1);
            expect(count(html, /property="og:description"/g)).toBe(1);
            expect(count(html, /property="og:url"/g)).toBe(1);
            expect(count(html, /property="og:image"/g)).toBe(1);
            expect(count(html, /property="og:locale"/g)).toBe(1);
            expect(count(html, /name="twitter:card"/g)).toBe(1);
            expect(count(html, /name="description"/g)).toBe(1);
            expect(count(html, /<link rel="manifest"/g)).toBe(1);
            expect(count(html, /application\/ld\+json/g)).toBe(1);
        });

        test('points canonical and OGP url at the production URL', () => {
            expect(html).toContain(`<link rel="canonical" href="${productionUrl}">`);
            expect(html).toContain(`<meta property="og:url" content="${productionUrl}">`);
        });

        test('has valid JSON-LD without price claims', () => {
            const matched = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
            expect(matched).not.toBeNull();

            const jsonLd = JSON.parse((matched as RegExpMatchArray)[1]);
            expect(jsonLd['@type']).toBe('WebApplication');
            expect(jsonLd.url).toBe(productionUrl);
            expect(jsonLd.inLanguage).toEqual(['ja', 'en']);

            // 派生元の明示は表示文面ではなく構造化データで機械可読にする
            expect(jsonLd.isBasedOn.url).toBe('https://knewjade.github.io/fumen-for-mobile/');

            // 「無料」表現を使わない方針のため、価格・無料に関する主張は構造化データにも含めない
            expect(jsonLd.offers).toBeUndefined();
            expect(jsonLd.isAccessibleForFree).toBeUndefined();
        });

        test('references icons that exist', () => {
            const icons = html.match(/(?:href|content)="(icons\/[^"]+)"/g) || [];
            expect(icons.length).toBeGreaterThan(0);
            for (const icon of icons) {
                const file = (icon.match(/"(icons\/[^"]+)"/) as RegExpMatchArray)[1];
                expect(fs.existsSync(path.join(resources, file))).toBe(true);
            }
        });
    });

    test('manifest.json is valid JSON with the approved metadata', () => {
        const manifest = JSON.parse(read('manifest.json'));

        expect(manifest.description).toBeTruthy();
        expect(manifest.id).toBe('./');
        expect(manifest.start_url).toBe('./');
        expect(manifest.scope).toBe('./');
        expect(manifest.categories).toEqual(['utilities', 'productivity']);
    });

    test('sitemap.xml lists all approved production and manual URLs', () => {
        const sitemap = read('sitemap.xml');

        expect(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
        expect(count(sitemap, /<urlset/g)).toBe(1);
        expect(count(sitemap, /<url>/g)).toBe(count(sitemap, /<\/url>/g));

        const locations = (sitemap.match(/<loc>([^<]+)<\/loc>/g) || [])
            .map(loc => (loc.match(/<loc>([^<]+)<\/loc>/) as RegExpMatchArray)[1]);
        const expected = [
            productionUrl,
            ...manualSlugs.map(slug => pagePublicUrl('ja', slug)),
            ...manualSlugs.map(slug => pagePublicUrl('en', slug)),
            `${productionUrl}release-notes/`,
            `${productionUrl}release-notes/en/`,
        ];
        expect(locations).toEqual(expected);
    });

    test('robots.txt sitemap URL matches the shipped sitemap', () => {
        const robots = read('robots.txt');

        expect(robots).toContain(`Sitemap: ${productionUrl}sitemap.xml`);
        expect(robots).toContain('Disallow: /fumen-mobile-fork/preview/');
        expect(fs.existsSync(path.join(resources, 'sitemap.xml'))).toBe(true);
    });

    test('help.html is excluded from search results and points at the manual', () => {
        const help = read('help.html');

        expect(help).toContain('<meta name="robots" content="noindex, follow">');
        expect(help).toContain(`<link rel="canonical" href="${productionUrl}manual/">`);
    });

    test('all Japanese and English manual pages declare valid canonical, OGP, and hreflang metadata', () => {
        for (const slug of manualSlugs) {
            const jaHtml = read('manual', `${slug}.html`);
            const enHtml = read('manual', 'en', `${slug}.html`);
            const jaUrl = pagePublicUrl('ja', slug);
            const enUrl = pagePublicUrl('en', slug);

            expect(count(jaHtml, /<html lang="ja">/g)).toBe(1);
            expect(count(jaHtml, /<link rel="canonical"/g)).toBe(1);
            expect(jaHtml).toContain(`<link rel="canonical" href="${jaUrl}">`);
            expect(jaHtml).toContain(`<meta property="og:url" content="${jaUrl}">`);
            expect(jaHtml).toContain('<meta property="og:locale" content="ja_JP">');
            expect(jaHtml).toContain('<meta property="og:locale:alternate" content="en_US">');
            expect(jaHtml).toContain(`<link rel="alternate" hreflang="ja" href="${jaUrl}">`);
            expect(jaHtml).toContain(`<link rel="alternate" hreflang="en" href="${enUrl}">`);
            expect(jaHtml).toContain(`<link rel="alternate" hreflang="x-default" href="${jaUrl}">`);
            expect(jaHtml).toContain(`href="${siblingLangHref('ja', slug)}"`);

            expect(count(enHtml, /<html lang="en">/g)).toBe(1);
            expect(count(enHtml, /<link rel="canonical"/g)).toBe(1);
            expect(enHtml).toContain(`<link rel="canonical" href="${enUrl}">`);
            expect(enHtml).toContain(`<meta property="og:url" content="${enUrl}">`);
            expect(enHtml).toContain('<meta property="og:locale" content="en_US">');
            expect(enHtml).toContain('<meta property="og:locale:alternate" content="ja_JP">');
            expect(enHtml).toContain(`<link rel="alternate" hreflang="ja" href="${jaUrl}">`);
            expect(enHtml).toContain(`<link rel="alternate" hreflang="en" href="${enUrl}">`);
            expect(enHtml).toContain(`<link rel="alternate" hreflang="x-default" href="${jaUrl}">`);
            expect(enHtml).toContain(`href="${siblingLangHref('en', slug)}"`);
        }

        const enIndex = read('manual', 'en', 'index.html');
        const enDescription = 'Learn how to create fumen data, organize pages, manage branches, analyze fields with AI, and play back TETR.IO replays in Fumen Mobile Fork.';
        expect(enIndex).toContain('<title>Fumen Mobile Fork User Manual</title>');
        expect(enIndex).toContain(`<meta name="description" content="${enDescription}">`);
        expect(enIndex).toContain(`<meta property="og:image" content="${productionUrl}manual/images/en/editor.png">`);
        expect(enDescription).toMatch(/^[\x00-\x7F]*$/);
    });

    test('all manual pages link to existing local documents, assets, and matching JP/EN screenshots', () => {
        const japaneseImagesDirectory = path.join(resources, 'manual', 'images');
        const englishImagesDirectory = path.join(resources, 'manual', 'images', 'en');
        const jaImages = new Set<string>();
        const enImages = new Set<string>();

        for (const slug of manualSlugs) {
            const japanesePath = path.join(resources, 'manual', `${slug}.html`);
            const englishPath = path.join(resources, 'manual', 'en', `${slug}.html`);
            const japanese = read('manual', `${slug}.html`);
            const english = read('manual', 'en', `${slug}.html`);

            for (const [html, manualFile] of [[japanese, japanesePath], [english, englishPath]] as const) {
                for (const reference of relativeReferences(html)) {
                    const targetPath = path.resolve(path.dirname(manualFile), stripQueryAndHash(reference));
                    expect(fs.existsSync(targetPath)).toBe(true);
                }
            }

            expectLocalReference(english, englishPath, '../../index.html', path.join(resources, 'index.html'));
            expectLocalReference(english, englishPath, '../../help.html', path.join(resources, 'help.html'));
            expectLocalReference(japanese, japanesePath, '../index.html', path.join(resources, 'index.html'));
            expectLocalReference(japanese, japanesePath, '../help.html', path.join(resources, 'help.html'));

            for (const ref of relativeReferences(japanese).filter(r => r.endsWith('.png'))) {
                const resolved = path.resolve(path.dirname(japanesePath), ref);
                expect(path.dirname(resolved)).toBe(japaneseImagesDirectory);
                jaImages.add(path.basename(resolved));
            }
            for (const ref of relativeReferences(english).filter(r => r.endsWith('.png'))) {
                const resolved = path.resolve(path.dirname(englishPath), ref);
                expect(path.dirname(resolved)).toBe(englishImagesDirectory);
                enImages.add(path.basename(resolved));
            }
        }

        expect(jaImages.size).toBe(19);
        expect(Array.from(enImages).sort()).toEqual(Array.from(jaImages).sort());
    });

    test('Japanese and English manual pages expose identical section anchors and valid fragment links', () => {
        for (const slug of manualSlugs) {
            const japanese = read('manual', `${slug}.html`);
            const english = read('manual', 'en', `${slug}.html`);

            expect(sectionIds(english)).toEqual(sectionIds(japanese));

            for (const manual of [japanese, english]) {
                const ids = (manual.match(/\bid="([^"]+)"/g) || [])
                    .map(attribute => (attribute.match(/id="([^"]+)"/) as RegExpMatchArray)[1]);
                for (const anchor of fragmentAnchors(manual)) {
                    expect(ids).toContain(anchor);
                }
            }
        }
    });

    test.each(['ja', 'en'])('offline search targets existing sections and FAQ answers in %s', (lang) => {
        const source = read('manual', `search-${lang}.js`);
        const json = source.slice(source.indexOf('=') + 1, source.lastIndexOf(';'));
        const entries: { href: string }[] = JSON.parse(json);
        const links = entries.map(entry => entry.href);
        expect(links).toContain('./ai.html#pc-finder');
        expect(links).toContain('./ai.html#cover');
        expect(links).toContain('./reference.html#faq-tree');
        for (const link of links) {
            const [file, anchor] = link.split('#');
            expect(read('manual', lang === 'en' ? 'en' : '', file)).toContain(`id="${anchor}"`);
        }
    });

    test('help.html links to both manuals', () => {
        const help = read('help.html');

        expect(help).toContain('<a href="./manual/index.html">');
        expect(help).toContain('<a href="./manual/en/index.html">');
    });
});

'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const plugin = require('../plugins/apkdl.js');
const { extractAssets, parseAppVersionBody, extractPackage, decodeB64Loose } =
    plugin._internal;

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/=+$/, '');
const varint2 = (n) => Buffer.from([(n & 0x7f) | 0x80, n >> 7]);
const latin1 = (s) => Buffer.from(s, 'latin1');

function makeUrl(ext, { title, versionName, versionCode, size, dev }) {
    const segment = b64(`dev=${dev}&t=${ext}&s=${size}&vn=${versionName}&vc=${versionCode}`);
    const fn = b64(`${title}_v${versionName}_apkpure.com.${ext}`);
    return (
        `https://download.pureapk.com/b/${ext.toUpperCase()}/Y29tLnRlcm11eF8xMThfYWU4YzBiMjQ` +
        `?_fn=${fn}&as=8935dc1121417384143fca13241ffe436b2ecead&ai=1017192277&at=1798143277` +
        `&_sa=ai%2Cat&k=4df879f01f7273e47a9d576d868bba7e6b30202d&_p=Y29tLnRlcm11eA` +
        `&c=1|TOOLS|${segment}&hot=1`
    );
}

function assetRow(kindToken, url) {
    // Real rows: kind token + varint URL length + URL (+ stray field bytes).
    return Buffer.concat([
        latin1(kindToken),
        varint2(Buffer.byteLength(url, 'latin1')),
        latin1(url),
        Buffer.from([0x52, 0x01]), // next protobuf field starts right after
    ]);
}

const latestUrl = makeUrl('apk', {
    title: 'Termux', versionName: '0.118.0', versionCode: 118, size: 101739523, dev: 'Fredrik%20Fornwall',
});
const oldUrl = makeUrl('xapk', {
    title: 'Termux', versionName: '0.101', versionCode: 101, size: 27355917, dev: 'Fredrik%20Fornwall',
});

// Fixture mirroring the real app_version protobuf-text shape: a TORRENT
// link appears before the APK asset and must be ignored.
const fixture = Buffer.concat([
    latin1('version_list\x12\x08Termux\x12\x08Termux"\x0bcom.termux*\x021182\x100.118.0:(e8754a2c614392071d27021bbcdfb8dda7e0711cA'),
    latin1('(518d8a049b31ee28e0df73e5fa21f386fc468888\x04TORRENT'),
    varint2(60),
    latin1('https://download.pureapk.com/b/TORRENT/Y29tLnRlcm11eF8xMThfqw'),
    assetRow('APKJ', latestUrl),
    latin1('0.101:(38a0f7d505fe18fec64fbf343ecaaaf310dbd799'),
    assetRow('XAPKJ', oldUrl),
]);

test('extractAssets finds APK/XAPK assets and skips the TORRENT link', () => {
    const assets = extractAssets(fixture.toString('latin1'));
    assert.equal(assets.length, 2);
    assert.equal(assets[0].ext, 'apk');
    assert.equal(assets[0].url, latestUrl);
    assert.equal(assets[1].ext, 'xapk');
    assert.equal(assets[1].url, oldUrl);
});

test('latest version is the default pick, with filename/size decoded from the URL', () => {
    const { latestVersion, selected } = parseAppVersionBody(fixture, null);
    assert.equal(latestVersion, '0.118.0');
    assert.equal(selected.url, latestUrl);
    assert.equal(selected.filename, 'Termux_v0.118.0_apkpure.com.apk');
    assert.equal(selected.size, 101739523);
    assert.equal(selected.versionName, '0.118.0');
    assert.equal(selected.versionCode, '118');
});

test('a requested older version selects the first asset after its row marker', () => {
    const { selected } = parseAppVersionBody(fixture, '0.101');
    assert.equal(selected.url, oldUrl);
    assert.equal(selected.ext, 'xapk');
    assert.equal(selected.filename, 'Termux_v0.101_apkpure.com.xapk');
});

test('an unknown version selects nothing but still reports the latest', () => {
    const { assets, latestVersion, selected } = parseAppVersionBody(fixture, '9.9.9');
    assert.equal(assets.length, 2);
    assert.equal(latestVersion, '0.118.0');
    assert.equal(selected, null);
});

test('a body with no assets (unknown package) parses to no assets', () => {
    const { assets, selected } = parseAppVersionBody(Buffer.from('not a protobuf', 'latin1'), null);
    assert.deepEqual(assets, []);
    assert.equal(selected, null);
});

test('decodeB64Loose handles unpadded values and a trailing junk char (len % 4 == 1)', () => {
    const full = b64('dev=Test&t=apk&s=12345&vn=1.2.3&vc=42');
    assert.equal(decodeB64Loose(full), 'dev=Test&t=apk&s=12345&vn=1.2.3&vc=42');
    // A stray protobuf byte can trail the value; when it makes the length
    // 1 mod 4 it cannot be real base64 data, so it is dropped.
    const even = b64('hello world!'); // 12 bytes -> 16 chars, no padding
    assert.equal(even.length % 4, 0);
    assert.equal(decodeB64Loose(`${even}X`), 'hello world!');
});

test('extractPackage accepts package names and app-page URLs', () => {
    assert.equal(extractPackage('com.whatsapp'), 'com.whatsapp');
    assert.equal(extractPackage('https://play.google.com/store/apps/details?id=com.termux&hl=en'), 'com.termux');
    assert.equal(extractPackage('https://m.apkpure.com/whatsapp-messenger/com.whatsapp'), 'com.whatsapp');
    assert.equal(
        extractPackage('https://apkpure.com/whatsapp-messenger/com.whatsapp/download/2649097002-APK?from=popup'),
        'com.whatsapp'
    );
    assert.equal(extractPackage('WhatsApp'), null);
    assert.equal(extractPackage(''), null);
});

test('plugin shape registers as the apk command', () => {
    assert.equal(plugin.name, 'apk');
    assert.equal(typeof plugin.execute, 'function');
    assert.ok(plugin.aliases.includes('apkdl'));
});

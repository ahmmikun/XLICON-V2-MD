'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const menu = require('../lib/menu');

const fakePlugin = (name, extra = {}) => ({
    name,
    description: `${name} description`,
    async execute() {},
    ...extra,
});

test('toSmallCaps renders the house unicode style', () => {
    assert.equal(menu.toSmallCaps('alive'), 'ᴀʟɪᴠᴇ');
    assert.equal(menu.toSmallCaps('AI'), 'ᴀɪ');
    assert.equal(menu.toSmallCaps('ai-search'), 'ᴀɪ-sᴇᴀʀᴄʜ');
    assert.equal(menu.toSmallCaps('MENU'), 'ᴍᴇɴᴜ');
});

test('collectPlugins dedupes registry aliases and sorts by name', () => {
    const ping = fakePlugin('ping', { aliases: ['speed'] });
    const registry = new Map([
        ['ping', ping],
        ['speed', ping],
        ['menu', fakePlugin('menu')],
        ['broken', { name: 'noexecute' }],
    ]);
    const plugins = menu.collectPlugins(registry);
    assert.deepEqual(plugins.map((p) => p.name), ['menu', 'ping']);
});

test('resolveCategory honours plugin.category, then the map, then general', () => {
    assert.equal(menu.resolveCategory({ name: 'ping', category: 'fun' }), 'fun');
    assert.equal(menu.resolveCategory({ name: 'ping', category: 'bogus' }), 'general');
    assert.equal(menu.resolveCategory({ name: 'tiktok' }), 'downloaders');
    assert.equal(menu.resolveCategory({ name: 'something-new' }), 'general');
});

test('owner-only plugins are hidden from non-owners in text and interactive menus', () => {
    const plugins = [fakePlugin('ping'), fakePlugin('exec'), fakePlugin('secret', { ownerOnly: true })];
    const base = { prefix: '.', user: 'Tester', date: '1 Jan', time: '10:00', uptime: '1m 2s' };

    const publicText = menu.buildMenuText(plugins, { ...base, isOwner: false });
    assert.ok(publicText.includes('ᴘɪɴɢ'));
    assert.ok(!publicText.includes('ᴇxᴇᴄ'));
    // Header always shows the bot owner; the owner *section* heading is what must hide.
    assert.ok(!publicText.includes('*ᴏᴡɴᴇʀ*'));

    const ownerText = menu.buildMenuText(plugins, { ...base, isOwner: true });
    assert.ok(ownerText.includes('ᴇxᴇᴄ'));
    assert.ok(ownerText.includes('*ᴏᴡɴᴇʀ*'));

    const publicSections = menu.buildInteractiveSections(plugins, { isOwner: false });
    const rowIds = publicSections.flatMap((s) => s.rows.map((r) => r.id));
    assert.deepEqual(rowIds, ['.ping']);
});

test('menu text keeps the unicode frame and footer', () => {
    const text = menu.buildMenuText([fakePlugin('ping')], { prefix: '.', user: 'Tester' });
    assert.ok(text.startsWith('┌─ム xʟɪᴄᴏɴ ᴍᴜʟᴛɪᴅᴇᴠɪᴄᴇ'));
    assert.ok(text.includes('│ ᪣ .ᴘɪɴɢ'));
    assert.ok(text.includes('╰─────────◆────────╯'));
    assert.ok(text.includes('> 「 𝙏𝙞𝙢𝙚 - 𝙏𝙞𝙢𝙚𝙡𝙚𝙨𝙨 」'));
});

test('image caption stays under the ~1024 char WhatsApp limit', () => {
    const plugins = Array.from({ length: 80 }, (_, i) => fakePlugin(`cmd${i}`));
    const caption = menu.buildMenuCaption(plugins, { user: 'A very long display name that keeps going' });
    assert.ok(caption.length < 1024, `caption length ${caption.length}`);
});

test('formatUptime compacts durations', () => {
    assert.equal(menu.formatUptime(5), '5s');
    assert.equal(menu.formatUptime(65), '1m 5s');
    assert.equal(menu.formatUptime(90061), '1d 1h 1m 1s');
});

test('cmdinfo looks up commands and aliases from the registry', async () => {
    const ping = fakePlugin('ping', { description: 'Check bot response speed', aliases: ['speed'] });
    global.BOT_PREFIX = '.';
    global.pluginRegistry = new Map([['ping', ping], ['speed', ping]]);

    const cmdinfo = require('../plugins/cmdinfo');
    const replies = [];
    const m = {
        react: async () => {},
        reply: async (text) => { replies.push(text); },
    };

    await cmdinfo.execute({}, m, ['speed']);
    assert.equal(replies.length, 1);
    assert.ok(replies[0].includes('.ping'));
    assert.ok(replies[0].includes('Check bot response speed'));
    assert.ok(replies[0].includes('speed'));

    await cmdinfo.execute({}, m, ['nope']);
    assert.ok(replies[1].includes('ɴᴏᴛ ғᴏᴜɴᴅ'));

    await cmdinfo.execute({}, m, []);
    assert.ok(replies[2].includes('ᴜsᴀɢᴇ'));
});

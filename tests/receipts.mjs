import assert from 'node:assert/strict';
import test from 'node:test';
import { receipts } from '../kvit/options.mjs';

const localText = { KI_NUR_BONS: 'an', BONERKENNUNG: 'paperless', KI_ANBIETER: 'aus' };
const disabled = { KI_NUR_BONS: 'an', BONERKENNUNG: 'aus', KI_ANBIETER: 'aus' };
const saved = {
    receipt_openai_key: 'openai-test', receipt_claude_key: 'claude-test',
    receipt_server_key: 'lokal-test', receipt_url: 'https://lesen.test/v1'
};

test('Paperless und eine leere Auswahl lesen nur Text trotz gespeicherter Anbieterdaten', () => {
    for (const receipt_provider of [undefined, null, '', ' ', 'Paperless']) {
        const result = receipts({ ...saved, receipt_provider, receipt_model: 'bild:7b' });
        assert.deepEqual(result.env, localText);
        assert.equal(result.warning, undefined);
    }
});

test('Aus deaktiviert die Erkennung, auch wenn Anbieterdaten gespeichert sind', () => {
    const result = receipts({ ...saved, receipt_provider: 'Aus' });
    assert.deepEqual(result.env, disabled);
    assert.equal(result.warning, undefined);
});

test('Unbekannte Werte schalten die Erkennung aus und erscheinen nicht in der Warnung', () => {
    for (const receipt_provider of ['privat', false, 0]) {
        const result = receipts({ ...saved, receipt_provider });
        assert.deepEqual(result.env, disabled);
        assert.match(result.warning, /App-Konfiguration/);
        assert.doesNotMatch(result.warning, /privat/);
    }
});

test('Nur der Schlüssel des gewählten Anbieters geht an den Server', () => {
    for (const provider of ['Claude', 'OpenAI']) {
        const name = provider.toLowerCase();
        assert.deepEqual(receipts({ ...saved, receipt_provider: provider }).env,
            { KI_NUR_BONS: 'an', BONERKENNUNG: 'auto', KI_ANBIETER: name, KI_SCHLUESSEL: name + '-test' });
    }
});

test('Eigener Server mit oder ohne Schlüssel und mit Modellwahl', () => {
    const local = { ...saved, receipt_provider: 'Eigener Server', receipt_model: '  bild:7b ' };
    const expected = { KI_NUR_BONS: 'an', BONERKENNUNG: 'auto', KI_ANBIETER: 'kompatibel', KI_ADRESSE: saved.receipt_url, KI_MODELL: 'bild:7b' };
    assert.deepEqual(receipts(local).env, { ...expected, KI_SCHLUESSEL: 'lokal-test' });
    assert.deepEqual(receipts({ ...local, receipt_server_key: '' }).env, expected);
});

test('Ohne Schlüssel liest Kvit nur Paperless-Text und nennt den gewählten Anbieter', () => {
    for (const provider of ['OpenAI', 'Claude']) {
        const result = receipts({ ...saved, receipt_provider: provider, ['receipt_' + provider.toLowerCase() + '_key']: ' ' });
        assert.deepEqual(result.env, localText);
        assert.match(result.warning, /Paperless-Text/);
        assert.match(result.warning, new RegExp(provider));
    }
});

test('Fehlerhafte Adresse oder Schlüssel erscheinen nie im Hinweis und Kvit liest nur Paperless-Text', () => {
    const local = { receipt_provider: 'Eigener Server' };
    const bad = [undefined, 'http://user:privat@lesen.test', 'file:///privat', 'https://lesen.test/?privat',
        'http://lesen.test:0', 'http://lesen.test/#privat', 'http://lesen.test/privat hier'];
    for (const options of [...bad.map(receipt_url => ({ ...local, receipt_url })),
        { ...local, ...saved, receipt_server_key: 'privat\nkaputt' },
        { ...saved, receipt_provider: 'OpenAI', receipt_openai_key: 'privat kaputt' }]) {
        const result = receipts(options);
        assert.deepEqual(result.env, localText);
        assert.match(result.warning, /Paperless-Text/);
        assert.match(result.warning, /Adresse|Schlüssel/);
        assert.doesNotMatch(result.warning, /privat|test/);
    }
});

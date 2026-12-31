import assert from 'node:assert/strict';
import test from 'node:test';
import { receipts } from '../kvit/options.mjs';

const disabled = { KI_NUR_BONS: 'an', KI_ANBIETER: 'aus' };
const saved = {
    receipt_openai_key: 'openai-test', receipt_claude_key: 'claude-test',
    receipt_server_key: 'lokal-test', receipt_url: 'https://lesen.test/v1'
};

test('Ohne Auswahl und nach dem Abschalten bleibt die Erkennung trotz gespeicherter Schlüssel aus', () => {
    for (const receipt_provider of [undefined, 'Aus', 'unbekannt']) {
        assert.deepEqual(receipts({ ...saved, receipt_provider }).env, disabled);
    }
});

test('Nur der Schlüssel des gewählten Anbieters geht an den Server', () => {
    for (const provider of ['Claude', 'OpenAI']) {
        const name = provider.toLowerCase();
        assert.deepEqual(receipts({ ...saved, receipt_provider: provider }).env,
            { KI_NUR_BONS: 'an', KI_ANBIETER: name, KI_SCHLUESSEL: name + '-test' });
    }
});

test('Eigener Server mit oder ohne Schlüssel und mit Modellwahl', () => {
    const local = { ...saved, receipt_provider: 'Eigener Server', receipt_model: '  bild:7b ' };
    const expected = { KI_NUR_BONS: 'an', KI_ANBIETER: 'kompatibel', KI_ADRESSE: saved.receipt_url, KI_MODELL: 'bild:7b' };
    assert.deepEqual(receipts(local).env, { ...expected, KI_SCHLUESSEL: 'lokal-test' });
    assert.deepEqual(receipts({ ...local, receipt_server_key: '' }).env, expected);
});

test('Ohne passenden Schlüssel bleibt die Cloud aus und die Meldung nennt den Anbieter', () => {
    for (const provider of ['OpenAI', 'Claude']) {
        const result = receipts({ ...saved, receipt_provider: provider, ['receipt_' + provider.toLowerCase() + '_key']: ' ' });
        assert.deepEqual(result.env, disabled);
        assert.match(result.warning, new RegExp(provider));
    }
});

test('Fehlerhafte Adresse oder Schlüssel erscheinen nie im Hinweis und lassen Kvit ohne Erkennung starten', () => {
    const local = { receipt_provider: 'Eigener Server' };
    const bad = [undefined, 'http://user:privat@lesen.test', 'file:///privat', 'https://lesen.test/?privat',
        'http://lesen.test:0', 'http://lesen.test/#privat', 'http://lesen.test/privat hier'];
    for (const options of [...bad.map(receipt_url => ({ ...local, receipt_url })),
        { ...local, ...saved, receipt_server_key: 'privat\nkaputt' }]) {
        const result = receipts(options);
        assert.deepEqual(result.env, disabled);
        assert.match(result.warning, /Adresse|Schlüssel/);
        assert.doesNotMatch(result.warning, /privat|test/);
    }
});

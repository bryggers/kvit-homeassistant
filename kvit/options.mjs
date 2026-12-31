export function address(value) {
    let url;
    try {
        url = new URL(value);
    } catch {
        return null;
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.port === '0' || url.search || url.hash || /\s/.test(value)) return null;
    return url;
}

const value = entry => typeof entry === 'string' ? entry.trim() : '';

// Nur den Schlüssel des gewählten Ziels weitergeben. Beim Wechsel bleiben die anderen Felder in Home Assistant gespeichert.
export function receipts(options) {
    const withoutAI = (mode, warning) => ({
        env: { KI_NUR_BONS: 'an', BONERKENNUNG: mode, KI_ANBIETER: 'aus' }, warning
    });
    const paperless = message => withoutAI('paperless', 'Die Bonerkennung nutzt nur Paperless-Text. ' + message);
    const provider = options.receipt_provider;
    if (provider == null || (typeof provider === 'string' && !provider.trim()) || provider === 'Paperless') {
        return withoutAI('paperless');
    }
    if (provider === 'Aus') return withoutAI('aus');
    const env = { KI_NUR_BONS: 'an', BONERKENNUNG: 'auto' };
    let key;
    if (provider === 'Eigener Server') {
        const url = value(options.receipt_url);
        if (!address(url)) return paperless('Trage unter „Adresse für Kassenbons“ eine HTTP- oder HTTPS-Adresse ohne Zugangsdaten ein.');
        env.KI_ANBIETER = 'kompatibel';
        env.KI_ADRESSE = url;
        key = value(options.receipt_server_key);
    } else if (provider === 'Claude' || provider === 'OpenAI') {
        env.KI_ANBIETER = provider.toLowerCase();
        key = value(provider === 'Claude' ? options.receipt_claude_key : options.receipt_openai_key);
        if (!key) return paperless('Trage in der App-Konfiguration den API-Schlüssel für ' + provider + ' ein.');
    } else {
        return withoutAI('aus', 'Die Bonerkennung ist aus. Prüfe in der App-Konfiguration die Auswahl unter „Kassenbons automatisch erkennen“.');
    }
    if (key && !/^[\x21-\x7e]{1,1000}$/.test(key)) return paperless('Kopiere den API-Schlüssel für Kassenbons erneut. Achte auf Leerzeichen und Zeilenumbrüche.');
    if (key) env.KI_SCHLUESSEL = key;
    const model = value(options.receipt_model);
    if (model) env.KI_MODELL = model;
    return { env };
}

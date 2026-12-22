// ==UserScript==
// @name         Wonker Loader
// @namespace    wonker-loader
// @version      1.0.1
// @description  Alle Wonker-Scripts in einem – aktualisiert sich über GitHub
// @author       Wonker Fabrics
// @icon         data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+PGRlZnM+PGxpbmVhckdyYWRpZW50IGlkPSJnIiB4MT0iMCIgeTE9IjAiIHgyPSIxIiB5Mj0iMSI+PHN0b3Agb2Zmc2V0PSIwIiBzdG9wLWNvbG9yPSIjZThjOTdhIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjOGE2ZjJlIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiByeD0iMTQiIGZpbGw9IiMwZDExMTciLz48cmVjdCB4PSIyIiB5PSIyIiB3aWR0aD0iNjAiIGhlaWdodD0iNjAiIHJ4PSIxMiIgZmlsbD0ibm9uZSIgc3Ryb2tlPSJ1cmwoI2cpIiBzdHJva2Utd2lkdGg9IjIiLz48cGF0aCBkPSJNMTIgMThIMjBMMjUgNDBMMzAgMjRIMzRMMzkgNDBMNDQgMThINTJMNDMgNDhIMzZMMzIgMzRMMjggNDhIMjFaIiBmaWxsPSJ1cmwoI2cpIi8+PC9zdmc+
// @match        https://*.die-staemme.de/*
// @match        https://*.staemme.ch/*
// @match        https://*.tribalwars.net/*
// @match        https://*.tribalwars.co.uk/*
// @match        https://*.tribalwars.us/*
// @match        https://*.tribalwars.nl/*
// @match        https://*.plemiona.pl/*
// @match        https://twforge.net/*
// @connect      api.github.com
// @connect      ds-ultimate.de
// @connect      discord.com
// @connect      discordapp.com
// @connect      twforge.net
// @connect      staemmedb.de
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_addValueChangeListener
// @grant        GM_removeValueChangeListener
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        GM_setClipboard
// @grant        GM_addStyle
// @grant        GM_openInTab
// @grant        GM_notification
// @grant        unsafeWindow
// @run-at       document-end
// @updateURL    https://raw.githubusercontent.com/Real19k/wonker-loader/main/wonker-loader.user.js
// @downloadURL  https://raw.githubusercontent.com/Real19k/wonker-loader/main/wonker-loader.user.js
// ==/UserScript==

/* ============================================================================
   Wonker Loader
   Holt die Wonker-Scripts aus einem privaten GitHub-Repo, hält sie aktuell und
   startet sie. Der Loader selbst enthält keine Scripts und darf öffentlich liegen.
   Ohne gültigen Schlüssel lädt und startet er nichts.

   Automatisch gebaut aus "_bau/loader.quelle.js" – dort ändern, nicht hier.

   Ablauf bei jedem Seitenaufruf:
     1. Eingeschaltete Scripts starten sofort aus dem Tampermonkey-Speicher.
        GitHub darf also auch mal nicht erreichbar sein.
     2. Im Hintergrund wird höchstens alle 10 Minuten manifest.json geprüft.
        Geänderte Scripts werden geladen, per SHA-256 geprüft und gespeichert.
        Sie gelten ab dem nächsten Laden der Seite.
     3. Lehnt GitHub den Schlüssel zweimal hintereinander ab, ist der Zugang
        gesperrt: Die gespeicherten Scripts werden gelöscht, Einstellungen bleiben.
   ============================================================================ */

/* Startet ein Script mit eigenem GM-Speicher. Steht absichtlich außerhalb des
   Loaders und ohne 'use strict': eval sieht so dieselbe Umgebung wie ein einzeln
   installiertes Script, aber keine internen Variablen des Loaders. */
function wonkerLoaderStart(GM, GM_info, GM_getValue, GM_setValue, GM_deleteValue, GM_listValues,
    GM_addValueChangeListener, GM_removeValueChangeListener, GM_xmlhttpRequest, GM_registerMenuCommand,
    GM_unregisterMenuCommand, GM_setClipboard, GM_addStyle, GM_openInTab, GM_notification) {
    eval(arguments[15]);
}

(function () {
    'use strict';

    const VERSION = '1.0.1';
    const REPO = 'Real19k/wonker-scripts';        // privates Repo mit den Scripts
    const LOADER_URL = 'https://raw.githubusercontent.com/Real19k/wonker-loader/main/wonker-loader.user.js';     // öffentlich, nur dieser Loader
    const ZWEIG = 'main';
    const PRUEF_ABSTAND = 10 * 60e3;    // so oft wird nach Updates geschaut
    const NOCHMAL_NACH = 2 * 60e3;      // nach einem Fehler früher erneut versuchen

    const IST_OBEN = (() => { try { return window.top === window.self; } catch (e) { return false; } })();
    const LOG = (...a) => console.log('%c[Wonker Loader]', 'color:#c1a264;font-weight:bold', ...a);
    const WARN = (...a) => console.warn('[Wonker Loader]', ...a);

    /* ------------------------------------------------------------------ *
     *  Speicher
     *  wl:…          gehört dem Loader
     *  s:<id>:<key>  gehört dem jeweiligen Script
     * ------------------------------------------------------------------ */
    const lies = (k, d) => { const v = GM_getValue('wl:' + k); return v === undefined || v === null ? d : v; };
    const merke = (k, v) => GM_setValue('wl:' + k, v);

    const manifest = () => lies('manifest', null);
    const alleScripts = () => (manifest() || {}).scripts || [];
    const istAn = (id) => !!lies('an', {})[id];
    const schalte = (id, an) => { const a = lies('an', {}); a[id] = !!an; merke('an', a); };
    const code = (id) => lies('code:' + id, null);     // { sha, version, text }

    function protokoll(text, fehler) {
        const p = lies('protokoll', []);
        // Dieselbe Meldung nicht alle paar Minuten wiederholen
        if (p[0] && p[0].text === text) p[0].t = Date.now();
        else p.unshift({ t: Date.now(), text, fehler: !!fehler });
        merke('protokoll', p.slice(0, 30));
        (fehler ? WARN : LOG)(text);
    }

    /* ------------------------------------------------------------------ *
     *  GitHub
     * ------------------------------------------------------------------ */
    function hole(pfad, schluessel) {
        const url = 'https://api.github.com/repos/' + REPO + '/contents/' + pfad.split('/').map(encodeURIComponent).join('/') +
            '?ref=' + encodeURIComponent(ZWEIG);
        const headers = {
            Authorization: 'Bearer ' + (schluessel || lies('token', '')),
            Accept: 'application/vnd.github.raw+json', 'Cache-Control': 'no-cache',
        };
        return new Promise((ok, nein) => {
            GM_xmlhttpRequest({
                method: 'GET', url, headers, anonymous: true, timeout: 30000,
                onload: (r) => {
                    if (r.status === 200) return ok(String(r.responseText).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'));
                    // 401: Schlüssel gelöscht oder abgelaufen · 404: Schlüssel gilt nicht (mehr) für dieses Repo
                    if (r.status === 401 || r.status === 404) {
                        const e = new Error(r.status === 401 ? 'Schlüssel ist ungültig, abgelaufen oder gesperrt' : 'Schlüssel hat keinen Zugriff auf ' + pfad);
                        e.abgelehnt = true;
                        return nein(e);
                    }
                    nein(new Error('GitHub antwortet mit HTTP ' + r.status + ' bei ' + pfad));
                },
                onerror: () => nein(new Error('GitHub nicht erreichbar')),
                ontimeout: () => nein(new Error('GitHub antwortet nicht (Zeitüberschreitung)')),
            });
        });
    }

    async function manifestHolen(schluessel) {
        const m = JSON.parse(await hole('manifest.json', schluessel));
        if (!m || !Array.isArray(m.scripts)) throw new Error('manifest.json ist unvollständig');
        return m;
    }

    const hatZugang = () => !!lies('token', '') && !lies('gesperrt', false);

    function sperre(grund) {
        merke('gesperrt', true);
        GM_listValues().filter(k => /^wl:(code|lib):/.test(k)).forEach(k => GM_deleteValue(k));
        protokoll('Zugang gesperrt: ' + grund, true);
    }

    /** Neuen Schlüssel prüfen und erst dann speichern. */
    async function meldeAn(schluessel) {
        // Klassische Token geben Schreibrechte auf ALLE Repos – die gehören nie in fremde Browser
        if (/^gh[pousr]_/.test(schluessel)) throw new Error('Das ist ein klassischer GitHub-Token mit viel zu vielen Rechten. Bitte einen „Fine-grained“-Token nehmen.');
        if (!/^github_pat_\w+$/.test(schluessel)) throw new Error('Das ist kein Schlüssel. Er beginnt mit github_pat_');
        const m = await manifestHolen(schluessel);
        merke('token', schluessel);
        merke('gesperrt', false);
        merke('abgelehnt', 0);
        merke('manifest', m);
        protokoll('Zugang freigeschaltet');
        naechstesMal(PRUEF_ABSTAND, '');
        for (const s of m.scripts) if (istAn(s.id)) await aktualisiere(s);
    }

    function naechstesMal(in_ms, fehler, unterwegs) {
        merke('geprueft', { t: Date.now(), fehler, unterwegs: !!unterwegs });
        merke('naechste', Date.now() + in_ms);
    }

    async function sha256(text) {
        const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
        return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
    }

    async function holeGeprueft(eintrag) {
        const text = await hole(eintrag.datei);
        if (await sha256(text) === eintrag.sha) return text;
        // Kann direkt nach dem Hochladen passieren: Liste schon neu, Datei noch alt
        const e = new Error('Neue Fassung von ' + (eintrag.name || eintrag.datei) + ' ist noch unterwegs – nächster Versuch in 2 Minuten');
        e.unterwegs = true;
        throw e;
    }

    /** Lädt Script und Bibliotheken, falls sich etwas geändert hat. true = neue Fassung gespeichert. */
    async function aktualisiere(s) {
        for (const lib of s.libs || []) {
            const alt = lies('lib:' + lib.datei, null);
            if (!alt || alt.sha !== lib.sha) merke('lib:' + lib.datei, { sha: lib.sha, text: await holeGeprueft(lib) });
        }
        const alt = code(s.id);
        if (alt && alt.sha === s.sha) return false;
        merke('code:' + s.id, { sha: s.sha, version: s.version, text: await holeGeprueft(s) });
        protokoll(!alt ? s.name + ' ' + s.version + ' geladen'
            : alt.version === s.version ? s.name + ' ' + s.version + ' neu geladen (Inhalt geändert)'
                : s.name + ' ' + alt.version + ' → ' + s.version);
        return true;
    }

    let laeuft = null;
    function pruefe(sofort) {
        if (laeuft) return laeuft;
        if (!hatZugang() || (!sofort && Date.now() < lies('naechste', 0))) return Promise.resolve();
        merke('naechste', Date.now() + PRUEF_ABSTAND);      // andere Tabs prüfen in der Zeit nicht
        laeuft = (async () => {
            const fehler = [];
            try {
                const m = await manifestHolen();            // prüft zugleich, ob der Schlüssel noch gilt
                merke('abgelehnt', 0);
                if (sofort || lies('auto', true)) {
                    const bekannt = alleScripts().map(s => s.id);
                    merke('manifest', m);
                    if (bekannt.length) m.scripts.filter(s => !bekannt.includes(s.id)).forEach(s => protokoll('Neues Script verfügbar: ' + s.name));
                    for (const s of m.scripts) {
                        if (!istAn(s.id)) continue;
                        try { await aktualisiere(s); } catch (e) { fehler.push(e); }
                    }
                }
            } catch (e) {
                fehler.push(e);
                if (e.abgelehnt) {
                    // Erst beim zweiten Mal sperren, damit eine kurze GitHub-Störung nichts abschaltet
                    const n = lies('abgelehnt', 0) + 1;
                    merke('abgelehnt', n);
                    if (n >= 2) sperre(e.message);
                }
            }
            const erster = fehler.find(e => !e.unterwegs) || fehler[0];
            naechstesMal(erster ? NOCHMAL_NACH : PRUEF_ABSTAND, erster ? erster.message : '', erster && erster.unterwegs);
            if (erster && !erster.unterwegs && hatZugang()) protokoll(erster.message, true);
        })().finally(() => { laeuft = null; menueTitel(); zeichne(); });
        zeichne();
        return laeuft;
    }

    /* ------------------------------------------------------------------ *
     *  Passt ein Script zur Seite? (@match / @include / @exclude)
     * ------------------------------------------------------------------ */
    function muster(p, istMatch) {
        if (!istMatch && /^\/.+\/$/.test(p)) { try { return new RegExp(p.slice(1, -1)); } catch (e) { return /$^/; } }
        let r = p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
        if (istMatch) r = r.replace(/^\.\*:\/\//, 'https?://').replace(/:\/\/\.\*\\\./, '://(?:[^/]*\\.)?');
        return new RegExp('^' + r + '$');
    }
    function passt(s) {
        const u = location.href.split('#')[0];
        const treffer = (liste, istMatch) => (liste || []).some(p => muster(p, istMatch).test(u));
        return !treffer(s.exclude, false) && (treffer(s.match, true) || treffer(s.include, false));
    }

    /* ------------------------------------------------------------------ *
     *  Scripts starten
     * ------------------------------------------------------------------ */
    const zustand = {};     // id → { art: 'laeuft' | 'fehler', sha, text }
    const befehle = {};     // id → [{ nr, titel, fn }]
    let befehlNr = 0;

    function gmFuer(s) {
        const vor = 's:' + s.id + ':';
        const g = {
            GM_getValue: (k, d) => GM_getValue(vor + k, d),
            GM_setValue: (k, v) => GM_setValue(vor + k, v),
            GM_deleteValue: (k) => GM_deleteValue(vor + k),
            GM_listValues: () => GM_listValues().filter(k => k.startsWith(vor)).map(k => k.slice(vor.length)),
            GM_addValueChangeListener: (k, fn) => GM_addValueChangeListener(vor + k, (_, alt, neu, fern) => fn(k, alt, neu, fern)),
            GM_removeValueChangeListener: (id) => GM_removeValueChangeListener(id),
            GM_xmlhttpRequest: (d) => GM_xmlhttpRequest(d),
            GM_setClipboard: (...a) => GM_setClipboard(...a),
            GM_addStyle: (css) => GM_addStyle(css),
            GM_openInTab: (...a) => GM_openInTab(...a),
            GM_notification: (...a) => GM_notification(...a),
            // Menüpunkte erscheinen im Loader-Fenster beim Script, nicht im Tampermonkey-Menü
            GM_registerMenuCommand: (titel, fn) => {
                const nr = ++befehlNr;
                (befehle[s.id] = befehle[s.id] || []).push({ nr, titel: String(titel), fn });
                zeichne();
                return nr;
            },
            GM_unregisterMenuCommand: (nr) => { befehle[s.id] = (befehle[s.id] || []).filter(b => b.nr !== nr); zeichne(); },
        };
        // Nur geben, was das Script per @grant verlangt – Scripts fragen das mit typeof ab
        const erlaubt = new Set((s.grant || []).map(n => n.replace(/^GM\./, 'GM_').replace('xmlHttpRequest', 'xmlhttpRequest')));
        for (const k of Object.keys(g)) if (!erlaubt.has(k)) g[k] = undefined;
        const info = {
            script: { name: s.name, version: s.version, namespace: s.namespace || '', description: s.beschreibung || '' },
            scriptHandler: 'Tampermonkey',
            version: (typeof GM_info !== 'undefined' && GM_info.version) || '',
        };
        const GM = { info };
        for (const k of Object.keys(g)) {
            if (g[k]) GM[k === 'GM_xmlhttpRequest' ? 'xmlHttpRequest' : k.slice(3)] = async (...a) => g[k](...a);
        }
        return [GM, info, g.GM_getValue, g.GM_setValue, g.GM_deleteValue, g.GM_listValues, g.GM_addValueChangeListener,
            g.GM_removeValueChangeListener, g.GM_xmlhttpRequest, g.GM_registerMenuCommand, g.GM_unregisterMenuCommand,
            g.GM_setClipboard, g.GM_addStyle, g.GM_openInTab, g.GM_notification];
    }

    function fehlerIn(s, e) {
        const csp = e && (e.name === 'EvalError' || /unsafe-eval|Content Security Policy/i.test(e.message || ''));
        zustand[s.id] = { art: 'fehler', text: csp ? 'Diese Seite verbietet nachgeladene Scripts' : String((e && e.message) || e) };
        console.error('[Wonker Loader] Fehler in "' + s.name + '":', e);
        zeichne();
    }

    document.addEventListener('wonker-loader-fehler', (ev) => {
        try {
            const d = JSON.parse(ev.detail);
            const s = alleScripts().find(x => x.id === d.id);
            if (s) fehlerIn(s, new Error(d.text));
        } catch (e) { /* fremdes Ereignis */ }
    });

    function starte(s) {
        const c = code(s.id);
        if (!c) return;
        const libs = (s.libs || []).map(l => (lies('lib:' + l.datei, {}) || {}).text || '').join('\n;\n');
        const datei = '\n//# sourceURL=wonker-loader/' + encodeURIComponent(s.datei);
        zustand[s.id] = { art: 'laeuft', sha: c.sha };
        try {
            if (s.seite) {
                // @grant none: läuft wie gewohnt direkt in der Spielseite
                const el = document.createElement('script');
                el.textContent = 'try{' + libs + '\n;(function(){' + c.text + '\n}).call(window)}catch(e){' +
                    'console.error("[Wonker Loader]",e);document.dispatchEvent(new CustomEvent("wonker-loader-fehler",{detail:JSON.stringify({id:' +
                    JSON.stringify(s.id) + ',text:String(e&&e.message||e)})}))}' + datei;
                (document.head || document.documentElement).appendChild(el);
                el.remove();
            } else {
                wonkerLoaderStart.call(window, ...gmFuer(s), libs + '\n;(function(){' + c.text + '\n}).call(this)' + datei);
            }
        } catch (e) { fehlerIn(s, e); }
    }

    function starteAlle() {
        if (!hatZugang()) return;
        for (const s of alleScripts()) {
            if (!istAn(s.id) || !passt(s) || (s.noframes && !IST_OBEN)) continue;
            if (s.runAt === 'document-end' || s.runAt === 'document-start') starte(s);
            else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(() => starte(s), 0), { once: true });
            else setTimeout(() => starte(s), 0);
        }
    }

    /* ------------------------------------------------------------------ *
     *  Einstellungen aus einem Tampermonkey-Export übernehmen
     *  Export-ZIP: "<Name>.user.js", "<Name>.storage.json", "<Name>.options.json"
     * ------------------------------------------------------------------ */
    async function entpacke(buf) {
        const v = new DataView(buf), dateien = {};
        let e = buf.byteLength - 22;
        while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
        if (e < 0) throw new Error('Das ist keine gültige ZIP-Datei');
        let p = v.getUint32(e + 16, true);
        for (let n = v.getUint16(e + 10, true); n > 0; n--) {
            const art = v.getUint16(p + 10, true), laenge = v.getUint32(p + 20, true);
            const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), kl = v.getUint16(p + 32, true);
            const start = v.getUint32(p + 42, true);
            const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nl));
            p += 46 + nl + xl + kl;
            if (!/\.(user\.js|storage\.json|options\.json)$/.test(name)) continue;
            const ab = start + 30 + v.getUint16(start + 26, true) + v.getUint16(start + 28, true);
            const roh = new Blob([new Uint8Array(buf, ab, laenge)]);
            const strom = art === 8 ? roh.stream().pipeThrough(new DecompressionStream('deflate-raw')) : roh.stream();
            dateien[name.split('/').pop()] = await new Response(strom).text();
        }
        return dateien;
    }

    // Tampermonkey stellt jedem Wert seinen Typ voran: s=Text n=Zahl b=ja/nein o=Objekt
    function tmWert(v) {
        if (typeof v !== 'string') return v;
        const rest = v.slice(1);
        switch (v[0]) {
            case 's': return rest;
            case 'n': return Number(rest);
            case 'b': return rest === 'true';
            case 'o': try { return JSON.parse(rest); } catch (e) { return undefined; }
            default: return undefined;
        }
    }

    async function uebernimm(fileListe) {
        const dateien = {};
        for (const f of fileListe) {
            if (/\.zip$/i.test(f.name)) Object.assign(dateien, await entpacke(await f.arrayBuffer()));
            else dateien[f.name] = await f.text();
        }
        const funde = [];
        for (const base of new Set(Object.keys(dateien).map(n => n.replace(/\.(user\.js|storage\.json|options\.json)$/, '')))) {
            const quelle = dateien[base + '.user.js'] || '';
            const name = (quelle.match(/^\s*\/\/\s*@name\s+(.+?)\s*$/m) || [])[1] || base.replace(/ \(\d+\)$/, '');
            const s = alleScripts().find(x => x.name === name);
            if (!s) continue;
            let sp = {}, op = {};
            try { sp = JSON.parse(dateien[base + '.storage.json'] || '{}'); } catch (e) { /* leer */ }
            try { op = JSON.parse(dateien[base + '.options.json'] || '{}'); } catch (e) { /* leer */ }
            funde.push({ s, quelle, daten: sp.data || {}, ts: sp.ts || 0, an: !!(op.settings && op.settings.enabled) });
        }
        // Liegt ein Script doppelt im Export, gewinnt das eingeschaltete bzw. neuere
        funde.sort((a, b) => (a.an - b.an) || (a.ts - b.ts));
        const bericht = {};
        for (const f of funde) {
            let n = 0;
            for (const [k, roh] of Object.entries(f.daten)) {
                const w = tmWert(roh);
                if (w !== undefined) { GM_setValue('s:' + f.s.id + ':' + k, w); n++; }
            }
            // Fest im alten Script eingetragener Discord-Webhook: im Repo steht er nicht mehr
            if (f.s.webhookSpeicher && !GM_getValue('s:' + f.s.id + ':' + f.s.webhookSpeicher)) {
                const w = f.quelle.match(/https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+/);
                if (w) { GM_setValue('s:' + f.s.id + ':' + f.s.webhookSpeicher, w[0]); n++; }
            }
            bericht[f.s.id] = { name: f.s.name, werte: n, an: f.an };
        }
        return bericht;
    }

    /* ------------------------------------------------------------------ *
     *  Fenster
     * ------------------------------------------------------------------ */
    let wurzel = null, neuLaden = false, meldung = '', importiert = null, einstellungenOffen = false, schluesselZeigen = false, umzugOffen = false;

    const CSS = `
:host{all:initial}
*{box-sizing:border-box;font-family:system-ui,"Segoe UI",Roboto,sans-serif}
.f{position:fixed;right:16px;top:60px;z-index:2147483000;width:400px;max-width:calc(100vw - 32px);max-height:calc(100vh - 80px);display:flex;flex-direction:column;
 background:#0d1117;color:#e6e1d5;border:1px solid #3a3322;border-radius:10px;box-shadow:0 12px 36px rgba(0,0,0,.6);font-size:13px;line-height:1.4}
.k{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid #262b34}
.w{width:30px;height:30px;border:2px solid #c1a264;border-radius:7px;color:#e0c07a;font-weight:800;font-size:16px;display:flex;align-items:center;justify-content:center;flex:none}
.t{font-weight:700;color:#e0c07a;font-size:14px}.g{color:#9aa3af;font-size:12px}.d{flex:1;min-width:0}
button{font:inherit;cursor:pointer;color:#e6e1d5;background:#1b212b;border:1px solid #343c49;border-radius:6px;padding:5px 10px}
button:hover{border-color:#c1a264}button:focus-visible,input:focus-visible{outline:2px solid #e0c07a;outline-offset:1px}
button.h{background:#c1a264;border-color:#c1a264;color:#15120a;font-weight:700}button:disabled{opacity:.5;cursor:default}
button.x{background:none;border:0;font-size:20px;line-height:1;color:#9aa3af;padding:2px 6px}
.i{overflow-y:auto;scrollbar-width:thin;scrollbar-color:#343c49 transparent}
.z{display:flex;align-items:flex-start;gap:10px;padding:10px 14px;border-bottom:1px solid #1c222b}
.n{font-weight:600}.v{color:#9aa3af;font-weight:400;margin-left:5px;font-size:12px}
.b{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}.b button{font-size:12px;padding:3px 8px}
.gut{color:#6fcf8a}.rot{color:#ff8f85}.gelb{color:#f0c262}
.s{appearance:none;width:34px;height:19px;border-radius:10px;background:#343c49;position:relative;cursor:pointer;flex:none;margin:1px 0 0}
.s::after{content:"";position:absolute;left:2px;top:2px;width:15px;height:15px;border-radius:50%;background:#aab2bd;transition:left .12s}
.s:checked{background:#c1a264}.s:checked::after{left:17px;background:#15120a}
.a{padding:12px 14px;border-bottom:1px solid #1c222b}.a p{margin:0 0 8px}.a ol{margin:0 0 10px;padding-left:20px}.a li{margin-bottom:4px}
.r{display:flex;align-items:center;gap:8px;margin-bottom:10px}.r>span{flex:1}
input[type=password]{font:inherit;flex:1;min-width:0;background:#161b22;border:1px solid #343c49;border-radius:6px;color:#e6e1d5;padding:5px 8px}
.u{display:flex;align-items:center;gap:10px;padding:10px 14px;background:#2b230f;color:#f0c262;border-top:1px solid #5a4818;border-radius:0 0 10px 10px}.u span{flex:1}
.p{font-size:12px;color:#9aa3af;margin:0;padding:0;list-style:none}.p li{margin-bottom:3px}`;

    function h(tag, eig, ...kinder) {
        const el = document.createElement(tag);
        for (const [k, v] of Object.entries(eig || {})) {
            if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
            else if (k in el) el[k] = v;
            else el.setAttribute(k, v);
        }
        el.append(...kinder.flat().filter(x => x !== null && x !== undefined && x !== false && x !== ''));
        return el;
    }

    const vor = (t) => {
        const m = Math.round((Date.now() - t) / 60e3);
        return m < 1 ? 'gerade eben' : m < 60 ? 'vor ' + m + ' min' : m < 1440 ? 'vor ' + Math.round(m / 60) + ' h' : new Date(t).toLocaleDateString('de-DE');
    };

    const neuer = (a, b) => {
        const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
        for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
        return false;
    };

    async function einschalten(ids, an) {
        ids.forEach(id => { schalte(id, an); if (!an) GM_deleteValue('wl:code:' + id); });
        neuLaden = true;
        if (an) {
            merke('eingerichtet', true);
            meldung = 'Lade Scripts …'; zeichne();
            const fehler = [];
            for (const s of alleScripts().filter(x => ids.includes(x.id))) {
                try { await aktualisiere(s); } catch (e) { fehler.push(e.message); protokoll(e.message, true); }
            }
            meldung = fehler[0] || '';
        }
        menueTitel(); zeichne();
    }

    function zeile(s) {
        const an = istAn(s.id), z = zustand[s.id], c = code(s.id);
        let text = ['g', s.beschreibung || ''];
        if (z && z.art === 'fehler') text = ['rot', 'Fehler: ' + z.text];
        else if (an && !c) text = ['gelb', 'Noch nicht geladen'];
        else if (z && c && z.sha !== c.sha) text = ['gelb', 'Version ' + c.version + ' geladen – gilt nach dem Neuladen'];
        else if (z) text = ['gut', 'Läuft auf dieser Seite'];
        const ohneWebhook = an && s.webhookSpeicher && !GM_getValue('s:' + s.id + ':' + s.webhookSpeicher);
        return h('div', { className: 'z' },
            h('input', { type: 'checkbox', className: 's', checked: an, 'aria-label': s.name, onchange: (e) => einschalten([s.id], e.target.checked) }),
            h('div', { className: 'd' },
                h('div', { className: 'n' }, s.name, h('span', { className: 'v' }, (c && an ? c.version : s.version))),
                h('div', { className: text[0] }, text[1]),
                ohneWebhook && h('div', { className: 'gelb' }, 'Kein Discord-Webhook gesetzt – es kommen keine Meldungen an.'),
                (befehle[s.id] || []).length > 0 && h('div', { className: 'b' }, befehle[s.id].map(b =>
                    h('button', { onclick: () => { try { b.fn(); } catch (e) { fehlerIn(s, e); } } }, b.titel.replace(s.name + ':', '').trim())))));
    }

    function importKnopf(titel, haupt) {
        const feld = h('input', { type: 'file', multiple: true, accept: '.zip,.json,.js', style: 'display:none' });
        feld.addEventListener('change', async () => {
            try {
                importiert = await uebernimm(feld.files);
                const l = Object.values(importiert);
                meldung = l.length ? 'Übernommen: ' + l.map(x => x.name + ' (' + x.werte + ')').join(', ')
                    : 'In der Datei war kein Wonker-Script.';
                if (l.length) protokoll('Einstellungen von ' + l.length + ' Scripts übernommen');
            } catch (e) { meldung = 'Import fehlgeschlagen: ' + e.message; }
            zeichne();
        });
        return [feld, h('button', { className: haupt ? 'h' : '', onclick: () => feld.click() }, titel)];
    }

    /** Nur beim ersten Mal: verschwindet, sobald ein Script eingeschaltet ist. */
    function ersteSchritte() {
        return h('div', { className: 'a' },
            h('p', {}, 'Schalte ein, was du brauchst, und lade die Seite neu.'),
            h('div', { className: 'b' },
                h('button', { onclick: () => einschalten(alleScripts().map(s => s.id), true) }, 'Alle einschalten'),
                h('button', { 'aria-expanded': String(umzugOffen), onclick: () => { umzugOffen = !umzugOffen; zeichne(); } }, 'Ich hatte die Scripts schon einzeln')),
            umzugOffen && umzug());
    }

    function umzug() {
        return h('div', { style: 'margin-top:12px' },
            h('ol', {},
                h('li', {}, 'Tampermonkey-Übersicht → Hilfsmittel: als ZIP exportieren, dabei den Haken für den Script-Speicher setzen.'),
                h('li', {}, 'Die ZIP hier auswählen. API-Keys, Webhooks und Einstellungen kommen mit.'),
                h('li', {}, 'Alte Wonker-Scripts in Tampermonkey ausschalten, sonst läuft alles doppelt.')),
            importKnopf('ZIP auswählen', true));
    }

    /** Nach einem Import: mit einem Klick dieselben Scripts wie vorher einschalten. */
    function wieVorher() {
        const ids = Object.keys(importiert || {}).filter(id => importiert[id].an && !istAn(id));
        return ids.length > 0 && h('div', { className: 'b' },
            h('button', { className: 'h', onclick: () => einschalten(ids, true) }, ids.length + ' wie vorher einschalten'));
    }

    function schluesselFeld() {
        const feld = h('input', { type: 'password', placeholder: 'github_pat_…', autocomplete: 'off', 'aria-label': 'Zugangsschlüssel' });
        const los = async () => {
            const wert = feld.value.trim();
            if (!wert) return;
            feld.value = ''; meldung = 'Prüfe Schlüssel …'; zeichne();
            try { await meldeAn(wert); meldung = 'Schlüssel gespeichert.'; schluesselZeigen = false; neuLaden = alleScripts().some(s => istAn(s.id)); }
            catch (e) { meldung = e.message; }
            menueTitel(); zeichne();
        };
        feld.addEventListener('keydown', (e) => { if (e.key === 'Enter') los(); });
        return h('div', { className: 'r' }, feld, h('button', { className: 'h', onclick: los }, 'Freischalten'));
    }

    function anmeldung() {
        const g = lies('gesperrt', false);
        return h('div', { className: 'a' },
            h('p', { className: 'n' }, g ? 'Dein Zugang ist gesperrt oder abgelaufen' : 'Zugangsschlüssel eingeben'),
            h('p', { className: 'g' }, g ? 'Die Scripts laufen erst mit einem neuen Schlüssel wieder. Deine Einstellungen sind noch da.'
                : 'Den Schlüssel bekommst du von der Person, die dir den Loader gegeben hat.'),
            schluesselFeld());
    }

    function einstellungen() {
        return h('div', { className: 'a' },
            h('label', { className: 'r' }, h('span', {}, 'Automatisch aktualisieren'),
                h('input', { type: 'checkbox', className: 's', checked: lies('auto', true), onchange: (e) => { merke('auto', e.target.checked); zeichne(); } })),
            h('div', { className: 'r' }, h('span', {}, 'Einstellungen aus Tampermonkey-Export (ZIP)'), importKnopf('Auswählen')),
            h('div', { className: 'r' }, h('span', {}, 'Zugangsschlüssel'),
                h('button', { onclick: () => { schluesselZeigen = !schluesselZeigen; zeichne(); } }, 'Ändern')),
            schluesselZeigen && schluesselFeld(),
            h('p', { className: 'n' }, 'Verlauf'),
            h('ul', { className: 'p' }, lies('protokoll', []).slice(0, 12).map(p =>
                h('li', { className: p.fehler ? 'rot' : '' }, new Date(p.t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + '  ' + p.text))));
    }

    function loaderUpdate() {
        const l = (manifest() || {}).loader;
        if (!l || !neuer(l.version, VERSION)) return null;
        return h('div', { className: 'z' },
            h('div', { className: 'd gelb' }, 'Neuer Wonker Loader ' + l.version + ' verfügbar.'),
            h('button', { onclick: () => GM_openInTab(LOADER_URL, { active: true }) }, 'Installieren'));
    }

    function zeichne() {
        if (!wurzel) return;
        const g = lies('geprueft', null), liste = alleScripts();
        const zugang = hatZugang();
        const status = !zugang ? [lies('gesperrt', false) ? 'rot' : 'g', lies('gesperrt', false) ? 'Gesperrt' : 'Noch nicht freigeschaltet']
            : laeuft ? ['g', 'Suche nach Updates …']
            : !g ? ['g', 'Noch nicht geprüft']
                : g.fehler ? [g.unterwegs ? 'gelb' : 'rot', g.fehler]
                    : ['g', 'Zuletzt geprüft ' + vor(g.t) + (lies('auto', true) ? '' : ' · automatisch aus')];
        const alt = wurzel.querySelector('.i'), oben = alt ? alt.scrollTop : 0;
        const tippt = wurzel.activeElement && wurzel.activeElement.type === 'password' && wurzel.activeElement.value;
        if (tippt) return;      // Eingabe nicht wegwerfen
        wurzel.replaceChildren(h('style', {}, CSS), h('div', { className: 'f', role: 'dialog', 'aria-label': 'Wonker Loader' },
            h('div', { className: 'k' }, h('div', { className: 'w' }, 'W'),
                h('div', { className: 'd' }, h('div', { className: 't' }, 'Wonker Loader', h('span', { className: 'v' }, VERSION)), h('div', { className: status[0] }, status[1])),
                zugang && h('button', { disabled: !!laeuft, onclick: () => { meldung = ''; pruefe(true); } }, 'Aktualisieren'),
                h('button', { className: 'x', 'aria-label': 'Schließen', onclick: schliesse }, '×')),
            h('div', { className: 'i' },
                meldung && h('div', { className: 'a gelb' }, meldung, wieVorher()),
                !zugang && anmeldung(),
                zugang && loaderUpdate(),
                zugang && !lies('eingerichtet', false) && !liste.some(s => istAn(s.id)) && ersteSchritte(),
                zugang && liste.map(zeile),
                zugang && h('div', { className: 'a' }, h('button', { onclick: () => { einstellungenOffen = !einstellungenOffen; zeichne(); } },
                    einstellungenOffen ? 'Einstellungen ausblenden' : 'Einstellungen')),
                zugang && einstellungenOffen && einstellungen()),
            neuLaden && h('div', { className: 'u' }, h('span', {}, 'Änderungen gelten nach dem Neuladen.'),
                h('button', { className: 'h', onclick: () => location.reload() }, 'Neu laden'))));
        wurzel.querySelector('.i').scrollTop = oben;
    }

    function oeffne() {
        if (wurzel) return;
        const wirt = document.createElement('div');
        wirt.id = 'wonker-loader';
        // Tastenkürzel des Spiels sollen beim Tippen im Fenster nicht auslösen
        for (const e of ['keydown', 'keyup', 'keypress']) wirt.addEventListener(e, (ev) => ev.stopPropagation());
        document.body.appendChild(wirt);
        wurzel = wirt.attachShadow({ mode: 'open' });
        zeichne();
    }
    function schliesse() { if (wurzel) { wurzel.host.remove(); wurzel = null; } }

    let menueNr = null;
    function menueTitel() {
        const n = alleScripts().filter(s => istAn(s.id)).length;
        try { if (menueNr !== null) GM_unregisterMenuCommand(menueNr); } catch (e) { /* ältere Tampermonkey */ }
        menueNr = GM_registerMenuCommand(hatZugang() ? 'Scripts & Einstellungen (' + n + ' an)' : 'Schlüssel eingeben', oeffne);
    }

    /* ------------------------------------------------------------------ *
     *  Los
     * ------------------------------------------------------------------ */
    starteAlle();
    if (!IST_OBEN) return;
    menueTitel();
    // Nur einmal von selbst aufgehen: beim ersten Start und wenn der Zugang wegfällt
    const zeigeAnmeldung = () => {
        const grund = lies('gesperrt', false) ? 'gesperrt' : 'neu';
        if (hatZugang() || lies('gezeigt', '') === grund) return;
        merke('gezeigt', grund);
        oeffne();
    };
    if (hatZugang()) GM_deleteValue('wl:gezeigt');
    zeigeAnmeldung();
    pruefe(false).then(zeigeAnmeldung);
    setInterval(() => pruefe(false).then(zeigeAnmeldung), 60e3);
})();

// ==UserScript==
// @name         Wonker Loader
// @namespace    wonker-loader
// @version      1.4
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

/* Läuft im Worker, siehe starteFern(). Stellt einem Script dort nach, was es von der Seite braucht: ein einfaches
   document, dessen Änderungen der Loader auf der echten Seite nachzieht, und einen GM-Speicher, der mitgeführt wird. */
function wonkerLoaderFern(selbst, start) {
    'use strict';
    const speicher = new Map(start.gm), lokal = new Map(start.lokal), lauscher = [], knoten = [], tabs = [], fragen = [];
    let post = null, frageNr = 0;
    const sende = (...a) => {
        if (!post) { post = []; Promise.resolve().then(() => { const p = post; post = null; selbst.postMessage(p); }); }
        post.push(a);
    };
    class Knoten {
        constructor(tag) {
            this.nr = knoten.push(this) - 1;
            this.werte = {}; this.kinder = []; this.eltern = null; this.hoerer = {};
            if (tag) sende('neu', this.nr, tag);
        }
        get firstChild() { return this.kinder[0] || null; }
        get parentNode() { return this.eltern; }
        get textContent() { return this.werte.textContent || ''; }
        set textContent(t) {
            if (this.werte.textContent === String(t) && !this.kinder.length) return;
            this.kinder.forEach(k => { k.eltern = null; });
            this.kinder = [];
            sende('wert', this.nr, 'textContent', this.werte.textContent = String(t));
        }
        contains(k) { while (k && k !== this) k = k.eltern; return !!k; }
        insertBefore(k, vor) {
            k.remove();
            const i = vor ? this.kinder.indexOf(vor) : -1;
            this.kinder.splice(i < 0 ? this.kinder.length : i, 0, k);
            k.eltern = this;
            sende('rein', this.nr, k.nr, i < 0 ? -1 : vor.nr);
            return k;
        }
        appendChild(k) { return this.insertBefore(k, null); }
        append(...a) { a.forEach(k => this.appendChild(k instanceof Knoten ? k : dokument.createTextNode(k))); }
        remove() {
            if (!this.eltern) return;
            this.eltern.kinder.splice(this.eltern.kinder.indexOf(this), 1);
            this.eltern = null;
            sende('raus', this.nr);
        }
        setAttribute(k, v) { sende('merkmal', this.nr, k, String(v)); }
        addEventListener(art, fn) {
            if (!this.hoerer[art]) { this.hoerer[art] = []; sende('hoere', this.nr, art); }
            this.hoerer[art].push(fn);
        }
        removeEventListener(art, fn) { this.hoerer[art] = (this.hoerer[art] || []).filter(f => f !== fn); }
        melde(art, e) { (this.hoerer[art] || []).slice().forEach(f => f.call(this, e)); }
    }
    for (const k of ['id', 'className', 'title', 'type', 'src', 'href', 'target', 'rel', 'disabled', 'checked', 'value', 'min', 'max', 'step', 'placeholder', 'htmlFor']) {
        Object.defineProperty(Knoten.prototype, k, {
            get() { return this.werte[k] === undefined ? '' : this.werte[k]; },
            set(v) { if (this.werte[k] !== v) sende('wert', this.nr, k, this.werte[k] = v); },
        });
    }
    const macheStil = (el) => new Proxy({}, {
        get: (o, k) => o[k] === undefined ? '' : o[k],
        set: (o, k, v) => { if (o[k] !== v) sende('stil', el.nr, k, o[k] = v); return true; },
    });
    const bau = (tag) => { const k = new Knoten(tag); k.style = macheStil(k); return k; };
    const dokument = new Knoten(null), koerper = new Knoten(null);      // Nummer 0 und 1, gibt es auf der Seite schon
    dokument.body = koerper; koerper.eltern = dokument;
    dokument.readyState = 'complete';
    dokument.hidden = start.verdeckt;
    dokument.createElement = bau;
    dokument.createTextNode = (t) => { const k = bau('#text'); k.textContent = t; return k; };
    dokument.getElementById = dokument.querySelector = () => null;
    dokument.querySelectorAll = () => [];

    const ort = { reload: () => sende('neuladen') };
    const setzeOrt = (a) => { const u = new URL(a); for (const k of ['href', 'origin', 'protocol', 'host', 'hostname', 'pathname', 'search', 'hash']) ort[k] = u[k]; };
    setzeOrt(start.adresse);

    const oeffne = (art, url, opt) => {
        const t = { closed: false, close: () => sende('tabzu', nr) }, nr = tabs.push(t) - 1;
        sende('tab', nr, art, String(url), opt || null);
        return t;
    };
    const setze = (k, v) => { speicher.set(k, v); sende('gm', k, v); };
    const gm = {
        GM_getValue: (k, d) => speicher.has(k) ? speicher.get(k) : d,
        GM_setValue: setze,
        GM_deleteValue: (k) => { speicher.delete(k); sende('gmweg', k); },
        GM_listValues: () => [...speicher.keys()],
        GM_addValueChangeListener: (k, fn) => lauscher.push([k, fn]) - 1,
        GM_removeValueChangeListener: (nr) => { delete lauscher[nr]; },
        GM_openInTab: (url, opt) => oeffne('gm', url, typeof opt === 'object' ? opt : null),
        GM_notification: (o) => sende('melden', typeof o === 'object' ? { title: o.title, text: o.text, timeout: o.timeout } : { text: String(o) }),
    };
    const fenster = {
        document: dokument, location: ort, indexedDB: selbst.indexedDB, crypto: selbst.crypto, closed: false,
        fetch: (url, o) => selbst.fetch(new URL(url, ort.href).href, o),
        open: (url) => oeffne('fenster', url),
        addEventListener: () => {}, removeEventListener: () => {},
        localStorage: {
            get length() { return lokal.size; },
            key: (i) => [...lokal.keys()][i] || null,
            getItem: (k) => lokal.has(k) ? lokal.get(k) : null,
            setItem: () => { throw new Error('hier nur lesbar'); }, removeItem: () => {},
        },
        // Für Scripts, die etwas aus der Seite brauchen: Angaben aus allen Treffern lesen und deren Aussehen ändern.
        wonkerFern: {
            lies: (auswahl, felder) => new Promise(ok => { fragen[++frageNr] = ok; sende('lies', frageNr, auswahl, felder); }),
            stil: (auswahl, liste) => sende('stile', auswahl, liste),
        },
    };
    fenster.window = fenster.self = fenster;

    selbst.onmessage = (ev) => {
        const [art, a, b, c] = ev.data;
        if (art === 'ereignis') {
            const k = knoten[a];
            if (!k) return;
            if (c) Object.assign(k.werte, c);
            k.melde(b, { type: b, target: k, preventDefault() {}, stopPropagation() {} });
        } else if (art === 'antwort') {
            if (fragen[a]) { fragen[a](b); delete fragen[a]; }
        } else if (art === 'tab') {
            if (tabs[a]) tabs[a].closed = true;
        } else if (art === 'stand') {
            wartet = false;
            if (a.adresse !== ort.href) setzeOrt(a.adresse);
            dokument.hidden = a.verdeckt;
            a.lokal.forEach(([k, v]) => v === null ? lokal.delete(k) : lokal.set(k, v));
            a.gm.forEach(([k, v, weg]) => {
                const alt = speicher.get(k);
                if (weg) speicher.delete(k); else speicher.set(k, v);
                lauscher.forEach(l => l && l[0] === k && l[1](k, alt, weg ? undefined : v, true));
            });
        }
    };
    // Der Takt liegt hier: im Hintergrund bremst der Browser die Seite, einen Worker nicht.
    let wartet = false;
    setInterval(() => { if (!wartet) { wartet = true; sende('stand'); } }, 300);
    const erlaubt = new Set(start.erlaubt);
    for (const k of Object.keys(gm)) if (!erlaubt.has(k)) gm[k] = undefined;
    return { fenster, gm, info: start.info, bereit: () => sende('bereit') };
}

(function () {
    'use strict';

    const VERSION = '1.4';
    const LOGO = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+PGRlZnM+PGxpbmVhckdyYWRpZW50IGlkPSJnIiB4MT0iMCIgeTE9IjAiIHgyPSIxIiB5Mj0iMSI+PHN0b3Agb2Zmc2V0PSIwIiBzdG9wLWNvbG9yPSIjZThjOTdhIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjOGE2ZjJlIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiByeD0iMTQiIGZpbGw9IiMwZDExMTciLz48cmVjdCB4PSIyIiB5PSIyIiB3aWR0aD0iNjAiIGhlaWdodD0iNjAiIHJ4PSIxMiIgZmlsbD0ibm9uZSIgc3Ryb2tlPSJ1cmwoI2cpIiBzdHJva2Utd2lkdGg9IjIiLz48cGF0aCBkPSJNMTIgMThIMjBMMjUgNDBMMzAgMjRIMzRMMzkgNDBMNDQgMThINTJMNDMgNDhIMzZMMzIgMzRMMjggNDhIMjFaIiBmaWxsPSJ1cmwoI2cpIi8+PC9zdmc+';
    const REPO = 'Real19k/wonker-scripts';        // privates Repo mit den Scripts
    const LOADER_URL = 'https://raw.githubusercontent.com/Real19k/wonker-loader/main/wonker-loader.user.js';     // öffentlich, nur dieser Loader
    const ZWEIG = 'main';
    const PRUEF_ABSTAND = 10 * 60e3;    // so oft wird nach Updates geschaut
    const NOCHMAL_NACH = 2 * 60e3;      // nach einem Fehler früher erneut versuchen

    const PAGE = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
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
                        const e = new Error(r.status === 401 ? 'Token ist ungültig, abgelaufen oder gesperrt' : 'Token hat keinen Zugriff auf ' + pfad);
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
    async function meldeAn(eingabe) {
        // Nutzer sehen „W-Loader-…“, GitHub nimmt nur seine eigene Schreibweise an
        const schluessel = eingabe.replace(/^W-Loader-(?:github_pat_)?/i, 'github_pat_');
        // Klassische Token geben Schreibrechte auf ALLE Repos – die gehören nie in fremde Browser
        if (/^gh[pousr]_/.test(schluessel)) throw new Error('Das ist ein klassischer GitHub-Token mit viel zu vielen Rechten. Bitte einen „Fine-grained“-Token nehmen.');
        if (!/^github_pat_\w+$/.test(schluessel)) throw new Error('Das ist kein gültiger Token. Er beginnt mit W-Loader-');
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

    const istSperre = (e) => !!e && (e.name === 'EvalError' || /unsafe-eval|Content Security Policy/i.test(e.message || ''));

    function fehlerIn(s, e) {
        zustand[s.id] = { art: 'fehler', text: istSperre(e) ? 'Diese Seite verbietet nachgeladene Scripts' : String((e && e.message) || e) };
        console.error('[Wonker Loader] Fehler in "' + s.name + '":', e);
        zeichne();
        // Außerhalb des Spiels gibt es keinen Loader-Knopf: dort stünde der Fehler sonst nirgends
        if (IST_OBEN && !imSpiel() && !aufSpielserver()) hinweisBox(s.name + ' läuft hier nicht: ' + zustand[s.id].text);
    }
    const aufSpielserver = () => /(^|\.)(die-staemme\.de|staemme\.ch|tribalwars\.(net|co\.uk|us|nl)|plemiona\.pl)$/.test(location.hostname);

    function hinweisBox(text) {
        const b = document.createElement('div');
        b.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:99999;max-width:340px;padding:9px 12px;border-radius:8px;cursor:pointer;' +
            'background:#161b22;color:#f0883e;border:1px solid #8a6f2e;font:12px/1.45 Roboto,Arial,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.45)';
        b.textContent = 'Wonker Loader: ' + text;
        b.title = 'Klicken zum Schließen';
        b.addEventListener('click', () => b.remove());
        document.body.appendChild(b);
    }

    /* Manche Seiten (twforge.net) verbieten eval. Erlaubt ist dort aber ein Worker, und dessen Code darf aus einem Text
     * kommen. Das Script läuft dann im Worker; ein nachgestelltes document meldet hierher, was auf der Seite zu tun ist.
     * Nur für Scripts, die mit wenig Seite auskommen: Knöpfe, Felder, Texte, GM-Speicher, Tabs öffnen, fetch. */
    function starteFern(s, quelltext) {
        const vor = 's:' + s.id + ':', g = gmFuer(s), info = g[1];
        const gleich = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
        const gmStand = () => new Map(GM_listValues().filter(k => k.startsWith(vor)).map(k => [k.slice(vor.length), GM_getValue(k)]));
        const lokalStand = () => {
            const m = new Map();
            try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); m.set(k, localStorage.getItem(k)); } } catch (e) { /* gesperrt */ }
            return m;
        };
        let gm = gmStand(), lokal = lokalStand();
        const start = { gm: [...gm], lokal: [...lokal], adresse: location.href, verdeckt: document.hidden, info,
            erlaubt: (s.grant || []).map(n => n.replace(/^GM\./, 'GM_')) };
        const namen = ['window', 'self', 'unsafeWindow', 'document', 'location', 'localStorage', 'fetch', 'GM_info'];
        const gmNamen = ['GM_getValue', 'GM_setValue', 'GM_deleteValue', 'GM_listValues', 'GM_addValueChangeListener',
            'GM_removeValueChangeListener', 'GM_openInTab', 'GM_notification'];
        const text = '(function(){const F=(' + wonkerLoaderFern + ')(self,' + JSON.stringify(start) + '),f=F.fenster;(function(' + namen.concat(gmNamen).join(',') + '){' +
            quelltext + '\n}).call(f,f,f,f,f.document,f.location,f.localStorage,f.fetch,F.info,' + gmNamen.map(n => 'F.gm.' + n).join(',') + ');F.bereit();})();';
        const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
        const arbeiter = new Worker(url);
        const el = [document, document.body], tabs = [];
        let bereit = false;
        const scheitert = (t) => { if (!bereit) { arbeiter.terminate(); fehlerIn(s, new Error(t)); } else WARN(s.name + ':', t); };
        arbeiter.onerror = (e) => { e.preventDefault(); scheitert(e.message || 'Diese Seite verbietet nachgeladene Scripts'); };

        const tue = {
            bereit: () => { bereit = true; URL.revokeObjectURL(url); LOG(s.name + ' läuft hier im Worker, weil die Seite nachgeladene Scripts verbietet.'); },
            neu: (nr, tag) => { el[nr] = tag === '#text' ? document.createTextNode('') : document.createElement(tag); },
            wert: (nr, k, v) => { el[nr][k] = v; },
            merkmal: (nr, k, v) => el[nr].setAttribute(k, v),
            stil: (nr, k, v) => { el[nr].style[k] = v; },
            rein: (nr, kind, vorNr) => el[nr].insertBefore(el[kind], vorNr < 0 ? null : el[vorNr]),
            raus: (nr) => el[nr].remove(),
            // Nur dass etwas geschah, dazu Haken und Inhalt eigener Felder – nie, was auf der Seite getippt wird
            hoere: (nr, art) => el[nr].addEventListener(art, () => {
                const e = el[nr];
                arbeiter.postMessage(['ereignis', nr, art, nr > 1 && 'value' in e ? { value: e.value, checked: !!e.checked } : null]);
            }, nr === 0),
            gm: (k, v) => { gm.set(k, v); GM_setValue(vor + k, v); },
            gmweg: (k) => { gm.delete(k); GM_deleteValue(vor + k); },
            tab: (nr, art, adresse, opt) => {
                let t = null;
                try { if (g[13]) t = GM_openInTab(adresse, opt || { active: true, insert: true, setParent: true }); } catch (e) { t = null; }
                if (!t) try { t = window.open(adresse, '_blank'); } catch (e) { t = null; }
                tabs[nr] = t;
                if (!t) arbeiter.postMessage(['tab', nr]);
            },
            tabzu: (nr) => { try { if (tabs[nr]) tabs[nr].close(); } catch (e) { /* schon zu */ } },
            melden: (o) => GM_notification(o),
            neuladen: () => location.reload(),
            lies: (nr, auswahl, felder) => arbeiter.postMessage(['antwort', nr, [...document.querySelectorAll(auswahl)].map(z => {
                const o = {};
                for (const f of Object.keys(felder)) {
                    const x = felder[f][0] ? z.querySelector(felder[f][0]) : z;
                    o[f] = !x ? null : felder[f][1] ? x.getAttribute(felder[f][1]) : x.textContent;
                }
                return o;
            })]),
            stile: (auswahl, liste) => [...document.querySelectorAll(auswahl)].forEach((z, i) => { if (liste[i]) Object.assign(z.style, liste[i]); }),
            stand: () => {
                const neuGm = gmStand(), neuLokal = lokalStand(), dGm = [], dLokal = [];
                neuGm.forEach((v, k) => { if (!gm.has(k) || !gleich(gm.get(k), v)) dGm.push([k, v, false]); });
                gm.forEach((v, k) => { if (!neuGm.has(k)) dGm.push([k, null, true]); });
                neuLokal.forEach((v, k) => { if (lokal.get(k) !== v) dLokal.push([k, v]); });
                lokal.forEach((v, k) => { if (!neuLokal.has(k)) dLokal.push([k, null]); });
                gm = neuGm; lokal = neuLokal;
                arbeiter.postMessage(['stand', { gm: dGm, lokal: dLokal, adresse: location.href, verdeckt: document.hidden }]);
            },
        };
        arbeiter.onmessage = (ev) => ev.data.forEach(([art, ...a]) => {
            try { tue[art](...a); } catch (e) { WARN(s.name + ' (' + art + '):', e); }
        });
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
                const quelltext = libs + '\n;(function(){' + c.text + '\n}).call(this)';
                try { wonkerLoaderStart.call(window, ...gmFuer(s), quelltext + datei); } catch (e) {
                    if (!istSperre(e) || imSpiel()) throw e;
                    starteFern(s, quelltext);
                }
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
     *  Discord-Webhooks
     *  Jedes Script speichert seinen Webhook selbst. Wo, steht in s.webhook (aus _bau/config.json, Erklärung in bauen.js).
     *  wl:webhooks      { id: { wert, t } }                   im Reiter eingetragen, gilt für alle Welten
     *  wl:webhookStand  { server: { id: { t, davor, um } } }  welche Eintragung auf dieser Welt schon übernommen ist
     *  Wer den Webhook danach im Script selbst ändert, behält diese Änderung – bis zur nächsten Eintragung im Reiter.
     * ------------------------------------------------------------------ */
    const WEBHOOK = /^https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+\/?(?:\?\S*)?$/;
    const VERALTET_MS = 60 * 60e3;
    const imSpiel = () => !!(PAGE.game_data && PAGE.game_data.world);

    function webhookOrte(s) {
        const server = location.hostname.split('.')[0];
        return s.webhook.map(ort => {
            const [art, name, feld] = ort.split(' ');
            const k = name.replace('<server>', server).replace('<welt>', PAGE.game_data.world);
            return art === 'gm'
                ? { feld, roh: GM_getValue('s:' + s.id + ':' + k) || '', schreibe: (v) => GM_setValue('s:' + s.id + ':' + k, v) }
                : { feld, roh: localStorage.getItem(k) || '', schreibe: (v) => localStorage.setItem(k, v) };
        });
    }

    /** Der Webhook, den das Script gerade benutzt. Außerhalb des Spiels: der zuletzt eingetragene. */
    function webhookVon(s) {
        if (!imSpiel()) return (lies('webhooks', {})[s.id] || {}).wert || '';
        const o = webhookOrte(s).find(x => x.roh);
        if (!o || !o.feld) return o ? String(o.roh) : '';
        try { return String(o.feld.split('.').reduce((x, f) => (x || {})[f], JSON.parse(o.roh)) || ''); } catch (e) { return ''; }
    }

    function setzeWebhook(s, wert) {
        const orte = webhookOrte(s), da = orte.filter(o => o.roh);
        // Nur vorhandene Speicher ändern: ein neu angelegter würde bei Wonker Farm die echten Einstellungen verdecken
        for (const o of da.length ? da : orte) {
            if (!o.feld) { o.schreibe(wert); continue; }
            const daten = JSON.parse(o.roh || '{}'), weg = o.feld.split('.'), letztes = weg.pop();
            let ziel = daten;
            for (const f of weg) ziel = ziel[f] = ziel[f] || {};
            ziel[letztes] = wert;
            o.schreibe(JSON.stringify(daten));
        }
    }

    /** Eingetragene Webhooks in die Scripts dieser Welt übernehmen – läuft vor dem Start der Scripts. */
    function webhooksAbgleichen() {
        const soll = lies('webhooks', {});
        if (!imSpiel() || !Object.keys(soll).length) return;
        const stand = lies('webhookStand', {});
        for (const s of alleScripts()) {
            const e = s.webhook && soll[s.id];
            if (!e) continue;
            const server = s.webhook.some(o => o.includes('<')) ? location.hostname.split('.')[0] : '*';
            const st = (stand[server] || {})[s.id], neu = !st || st.t !== e.t, ist = webhookVon(s);
            // Ein Tab, der beim Eintragen schon offen war, schreibt mit seinen Einstellungen auch den alten Webhook zurück
            if (!neu && (ist !== st.davor || Date.now() - st.um > VERALTET_MS)) continue;
            try {
                if (ist !== e.wert) setzeWebhook(s, e.wert);
                if (neu) {
                    (stand[server] = stand[server] || {})[s.id] = { t: e.t, davor: ist, um: Date.now() };
                    merke('webhookStand', stand);
                }
            } catch (err) { protokoll('Webhook für ' + s.name + ' nicht übernommen: ' + err.message, true); }
        }
    }

    /** Testnachricht an einen Webhook. Liefert [Farbe, Text] für die Anzeige. */
    function testeWebhook(url, s) {
        const gd = PAGE.game_data || {}, wo = [gd.world, gd.player && gd.player.name].filter(Boolean).join(' · ');
        return new Promise(ok => GM_xmlhttpRequest({
            method: 'POST', url, anonymous: true, timeout: 15000, headers: { 'Content-Type': 'application/json' },
            data: JSON.stringify({ username: 'Wonker Loader', allowed_mentions: { parse: [] },
                content: '✅ Test: Meldungen von **' + s.name + '**' + (wo ? ' (' + wo + ')' : '') + ' kommen hier an.' }),
            onload: (r) => ok(r.status >= 200 && r.status < 300 ? ['gut', '✓ Testnachricht gesendet, schau in Discord nach.']
                : r.status === 401 || r.status === 404 ? ['rot', 'Diesen Webhook gibt es in Discord nicht (mehr).']
                    : r.status === 429 ? ['gelb', 'Zu viele Nachrichten, bitte kurz warten.'] : ['rot', 'Discord antwortet mit HTTP ' + r.status]),
            onerror: () => ok(['rot', 'Discord ist nicht erreichbar.']),
            ontimeout: () => ok(['rot', 'Discord antwortet nicht.']),
        }));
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
            const s = alleScripts().find(x => x.name === name || x.frueher === name);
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
    let wurzel = null, neuLaden = false, meldung = '', importiert = null, schluesselZeigen = false, umzugOffen = false;
    let reiter = 'scripts', suche = '';
    const auf = {};     // id → 'hilfe' | 'menue': aufgeklappter Bereich unter dem Script
    const entwurf = {}, probe = {};     // Webhooks: id → noch nicht gespeicherte Eingabe / [Farbe, Text] unter dem Feld
    let fuerAlle = '', webhooksZeigen = false, gespeichert = '';

    const CSS = `
:host{all:initial}
*{box-sizing:border-box;font-family:system-ui,"Segoe UI",Roboto,sans-serif}
.f{position:fixed;right:var(--r,16px);top:var(--y,56px);z-index:2147483000;width:680px;max-width:calc(100vw - 32px);max-height:calc(100vh - var(--y,56px) - 16px);display:flex;flex-direction:column;
 background:#0d1117;color:#e6e1d5;border:1px solid #3a3322;border-radius:14px;box-shadow:0 14px 44px rgba(0,0,0,.65);font-size:13px;line-height:1.4;overflow:hidden}
.f.schmal{width:400px}
.k{display:flex;align-items:center;gap:14px;padding:14px 16px;border-bottom:1px solid #262b34;background:#11161e;cursor:move;user-select:none;touch-action:none}
.w{width:44px;height:44px;border:2px solid #c1a264;border-radius:10px;color:#e0c07a;font-weight:800;font-size:22px;display:flex;align-items:center;justify-content:center;flex:none}
.t{font-weight:700;color:#e0c07a;font-size:17px;line-height:1.2;margin-bottom:3px}.d{flex:1;min-width:0}
.m{display:grid;grid-template-columns:auto 1fr;gap:0 10px;font-size:12px;color:#9aa3af}.m b{color:#e6e1d5;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kr{display:flex;flex-direction:column;align-items:flex-end;gap:6px}
.pi{border:1px solid #7d6a3d;color:#e0c07a;border-radius:999px;padding:2px 11px;font-size:12px;font-weight:600;white-space:nowrap}
button{font:inherit;cursor:pointer;color:#e6e1d5;background:#1b212b;border:1px solid #343c49;border-radius:7px;padding:5px 11px;white-space:nowrap}
button:hover{border-color:#c1a264}button:focus-visible,input:focus-visible{outline:2px solid #e0c07a;outline-offset:1px}
button.h{background:#c1a264;border-color:#c1a264;color:#15120a;font-weight:700}button:disabled{opacity:.5;cursor:default}
button.x{background:none;border:0;font-size:22px;line-height:1;color:#9aa3af;padding:2px 6px}button.x:hover{color:#fff}
.ta{display:flex;flex-wrap:wrap;gap:4px;margin:12px 14px 0;padding:4px;border:1px solid #262b34;border-radius:10px;background:#11161e}
.ta button{flex:1;background:none;border-color:transparent;color:#9aa3af;padding:7px;border-radius:7px}
.ta button[aria-selected=true]{background:#1f2530;border-color:#7d6a3d;color:#e0c07a;font-weight:700}
.st{display:flex;align-items:center;gap:10px;margin:10px 14px 0;padding:5px 6px 5px 12px;border:1px solid #262b34;border-radius:9px;font-size:12px}
.st span{flex:1;min-width:0}.st button{padding:3px 10px}
.i{overflow-y:auto;padding:10px 14px 14px;scrollbar-width:thin;scrollbar-color:#343c49 transparent}
.a{margin-bottom:10px;padding:12px 14px;border:1px solid #262b34;border-radius:10px;background:#11161e}
.a p{margin:0 0 8px}.a p:last-child{margin-bottom:0}.a ol{margin:0 0 10px;padding-left:20px}.a li{margin-bottom:4px}
.su{display:flex;gap:8px;margin-bottom:10px}
input[type=search],input[type=password],input[type=text]{font:inherit;flex:1;min-width:0;background:#161b22;border:1px solid #343c49;border-radius:7px;color:#e6e1d5;padding:7px 10px}
input::placeholder{color:#8791a0;-webkit-text-security:none}
input.zu{-webkit-text-security:disc}
.wh{padding:9px 0;border-top:1px solid #262b34}.wh:last-child{padding-bottom:0}
.wh .zr{margin-bottom:5px}.wh .zr .n{flex:none}.wh small{flex:1;min-width:0;font-size:12px;color:#9aa3af}
.wh .r+.me{margin:5px 0 0}
.sp{display:flex;gap:10px;align-items:flex-start}.sp>div{flex:1;min-width:0;display:flex;flex-direction:column;gap:10px}
.gr{border:1px solid #262b34;border-radius:10px;background:#11161e;padding:4px 0}
.gk{display:flex;align-items:center;gap:8px;padding:7px 12px}
.gk>button{flex:1;display:flex;align-items:center;gap:8px;min-width:0;background:none;border:0;padding:0;font-weight:700;text-align:left}
.gk i{font-style:normal;color:#9aa3af;font-size:9px;width:9px}.gk small{font-size:11px;color:#9aa3af}
.z{padding:6px 12px}.zr{display:flex;align-items:center;gap:7px;min-height:24px}
.pt{width:7px;height:7px;border-radius:50%;background:#3d4654;flex:none}
.pt.an{background:none;box-shadow:inset 0 0 0 1.5px #c1a264}.pt.gut{background:#5fd07f;box-shadow:0 0 7px #5fd07f}.pt.rot{background:#ff7a6e}.pt.gelb{background:#f0c262}
.n{font-weight:600}.zr .n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500;color:#aeb6c1}.zr .n.an{color:#f2ede1;font-weight:600}
.zr button{height:22px;padding:0 9px;font-size:12px;border-radius:999px}
.zr button.q{width:22px;padding:0;color:#e0c07a;border-color:#7d6a3d;background:none;font-weight:700}
.zr button[aria-expanded=true]{background:#c1a264;border-color:#c1a264;color:#15120a}
.me{font-size:12px;margin:3px 0 2px 14px}
.hi{margin:6px 0 4px 14px;padding:9px 11px;border-radius:8px;background:#1a202a;font-size:12px;color:#c3cad4}
.v{color:#9aa3af;margin-top:4px}.g{color:#9aa3af}
.b{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.b:first-child{margin-top:0}.b button{font-size:12px;padding:3px 9px}
.gut{color:#6fcf8a}.rot{color:#ff8f85}.gelb{color:#f0c262}
.pt.gut,.pt.rot,.pt.gelb{color:transparent}
.s{appearance:none;width:34px;height:19px;border-radius:10px;background:#343c49;position:relative;cursor:pointer;flex:none;margin:0}
.s::after{content:"";position:absolute;left:2px;top:2px;width:15px;height:15px;border-radius:50%;background:#aab2bd}
.s:checked{background:#c1a264}.s:checked::after{left:17px;background:#15120a}
.r{display:flex;align-items:center;gap:8px;min-height:30px}.r+.r{margin-top:8px}.r>span{flex:1}
.u{display:flex;align-items:center;gap:10px;padding:10px 16px;background:#2b230f;color:#f0c262;border-top:1px solid #5a4818}.u span{flex:1}
.p{font-size:12px;color:#c3cad4;margin:0;padding:0;list-style:none}.p li{display:flex;gap:12px;padding:4px 0}.p time{color:#9aa3af;flex:none}
@media(max-width:620px){.sp{flex-direction:column;align-items:stretch}.k{gap:10px}}`;

    function h(tag, eig, ...kinder) {
        const el = document.createElement(tag);
        for (const [k, v] of Object.entries(eig || {})) {
            if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
            else if (k !== 'list' && k in el) el[k] = v;
            else el.setAttribute(k, v);
        }
        el.append(...kinder.flat(3).filter(x => x !== null && x !== undefined && x !== false && x !== ''));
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

    // Adresse im Spiel; "t" ist die Kennung der Urlaubsvertretung und muss mit
    function gehe(ziel) {
        const alt = new URLSearchParams(location.search), gd = PAGE.game_data || {};
        const dorf = (gd.village && gd.village.id) || alt.get('village');
        location.href = '/game.php?' + (dorf ? 'village=' + dorf + '&' : '') + ziel + (alt.get('t') ? '&t=' + encodeURIComponent(alt.get('t')) : '');
    }

    const kurz = (s) => s.name.replace(/^Wonker /, '');
    const befehlTitel = (s, b) => b.titel.replace(s.name + ':', '').trim();
    const rufe = (s, b) => { try { b.fn(); } catch (e) { fehlerIn(s, e); } };

    function zeile(s) {
        const an = istAn(s.id), z = zustand[s.id], c = code(s.id), menue = befehle[s.id] || [];
        let punkt = an ? 'an' : '', titel = an ? 'An, auf dieser Seite nichts zu tun' : 'Aus', hinweis = null;
        if (z && z.art === 'fehler') { punkt = 'rot'; titel = 'Fehler'; hinweis = ['rot', 'Fehler: ' + z.text]; }
        else if (an && !c) { punkt = 'gelb'; titel = 'Noch nicht geladen'; hinweis = ['gelb', titel]; }
        else if (an && z && z.sha !== c.sha) { punkt = 'gelb'; titel = 'Neue Version wartet'; hinweis = ['gelb', 'Version ' + c.version + ' gilt nach dem Neuladen']; }
        else if (an && z) { punkt = 'gut'; titel = 'Läuft auf dieser Seite'; }
        const ohneWebhook = an && s.webhookSpeicher && !GM_getValue('s:' + s.id + ':' + s.webhookSpeicher);
        const klappe = (art) => () => { auf[s.id] = auf[s.id] === art ? '' : art; zeichne(); };
        const fenster = s.oeffnet && menue.find(b => befehlTitel(s, b) === s.oeffnet);
        return h('div', { className: 'z' },
            h('div', { className: 'zr' },
                h('span', { className: 'pt ' + punkt, title: titel, role: 'img', 'aria-label': titel }),
                h('span', { className: 'n' + (an ? ' an' : ''), title: s.name }, kurz(s)),
                menue.length > 0 && h('button', { 'data-k': 'm' + s.id, 'aria-expanded': String(auf[s.id] === 'menue'), onclick: klappe('menue') }, 'Menü'),
                h('button', { className: 'q', 'data-k': 'q' + s.id, 'aria-label': 'Hilfe zu ' + s.name, 'aria-expanded': String(auf[s.id] === 'hilfe'), onclick: klappe('hilfe') }, '?'),
                (s.ziel || fenster) && h('button', { title: fenster ? 'Fenster öffnen' : 'Zur passenden Seite', 'aria-label': s.name + ' öffnen',
                    onclick: () => fenster ? rufe(s, fenster) : gehe(s.ziel) }, '→'),
                h('input', { type: 'checkbox', className: 's', 'data-k': 's' + s.id, checked: an, 'aria-label': s.name, onchange: (e) => einschalten([s.id], e.target.checked) })),
            hinweis && h('div', { className: 'me ' + hinweis[0] }, hinweis[1]),
            ohneWebhook && h('div', { className: 'me gelb' }, 'Kein Discord-Webhook gesetzt. Trag ihn unter „Benachrichtigungen“ ein.'),
            auf[s.id] === 'hilfe' && h('div', { className: 'hi' }, s.beschreibung || 'Keine Beschreibung vorhanden.',
                h('div', { className: 'v' }, 'Version ' + (c && an ? c.version : s.version) + ' · ' + titel)),
            auf[s.id] === 'menue' && menue.length > 0 && h('div', { className: 'hi' }, h('div', { className: 'b' }, menue.map(b =>
                h('button', { onclick: () => rufe(s, b) }, befehlTitel(s, b))))));
    }

    function gruppe(name, scripts, alle) {
        const zu = lies('zu', {}), offen = !!suche || !zu[name], n = alle.filter(s => istAn(s.id)).length;
        return h('section', { className: 'gr' },
            h('div', { className: 'gk' },
                h('button', { 'data-k': 'g' + name, 'aria-expanded': String(offen), onclick: () => { zu[name] = !zu[name]; merke('zu', zu); zeichne(); } },
                    h('i', {}, offen ? '▼' : '▶'), name),
                h('small', {}, n + '/' + alle.length + ' aktiv'),
                h('input', { type: 'checkbox', className: 's', 'data-k': 'a' + name, checked: n === alle.length, 'aria-label': 'Alle in ' + name,
                    onchange: (e) => einschalten(alle.map(s => s.id), e.target.checked) })),
            offen && scripts.map(zeile));
    }

    function scriptListe(liste) {
        const q = suche.trim().toLowerCase(), gruppen = new Map();
        for (const s of liste) {
            const g = s.gruppe || 'Weitere';
            if (!gruppen.has(g)) gruppen.set(g, []);
            gruppen.get(g).push(s);
        }
        // Zwei Spalten: jede Gruppe kommt in die Spalte, die gerade kürzer ist
        const spalten = [[], []], hoehe = [0, 0];
        for (const [name, alle] of gruppen) {
            const treffer = alle.filter(s => !q || (s.name + ' ' + name + ' ' + (s.beschreibung || '')).toLowerCase().includes(q));
            if (!treffer.length) continue;
            const i = hoehe[1] < hoehe[0] ? 1 : 0;
            spalten[i].push(gruppe(name, treffer, alle));
            hoehe[i] += alle.length + 1.5;
        }
        const ids = liste.map(s => s.id);
        return [
            h('div', { className: 'su' },
                h('input', { type: 'search', 'data-k': 'suche', value: suche, placeholder: 'Script suchen …', 'aria-label': 'Script suchen', oninput: (e) => { suche = e.target.value; zeichne(); } }),
                h('button', { onclick: () => einschalten(ids, true) }, 'Alle an'),
                h('button', { onclick: () => einschalten(ids, false) }, 'Alle aus')),
            spalten[0].length ? h('div', { className: 'sp' }, spalten.map(sp => h('div', {}, sp)))
                : h('div', { className: 'a g' }, 'Kein Script passt zu „' + suche.trim() + '“.')];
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
        const feld = h('input', { type: 'password', placeholder: 'Token einfügen', autocomplete: 'off', 'aria-label': 'Token' });
        const los = async () => {
            const wert = feld.value.trim();
            if (!wert) return;
            feld.value = ''; meldung = 'Prüfe Token …'; zeichne();
            try { await meldeAn(wert); meldung = 'Token gespeichert.'; schluesselZeigen = false; neuLaden = alleScripts().some(s => istAn(s.id)); }
            catch (e) { meldung = e.message; }
            menueTitel(); zeichne();
        };
        feld.addEventListener('keydown', (e) => { if (e.key === 'Enter') los(); });
        return h('div', { className: 'r' }, feld, h('button', { className: 'h', onclick: los }, 'Freischalten'));
    }

    function anmeldung() {
        const g = lies('gesperrt', false);
        return h('div', { className: 'a' },
            h('p', { className: 'n' }, g ? 'Dein Zugang ist gesperrt oder abgelaufen' : 'Zugang freischalten'),
            h('p', { className: 'g' }, g ? 'Die Scripts laufen erst mit einem neuen Token wieder. Deine Einstellungen sind noch da.'
                : 'Den Token bekommst du von der Person, die dir den Loader gegeben hat. Er beginnt mit W-Loader-'),
            schluesselFeld());
    }

    const UNGUELTIG = ['rot', 'Das ist keine Discord-Webhook-URL.'];
    const wertVon = (s) => s.id in entwurf ? entwurf[s.id] : webhookVon(s);
    const ungespeichert = () => alleScripts().filter(s => s.webhook && s.id in entwurf);

    function speichereWebhooks() {
        const offen = ungespeichert(), falsch = offen.filter(s => entwurf[s.id] && !WEBHOOK.test(entwurf[s.id]));
        falsch.forEach(s => { probe[s.id] = UNGUELTIG; });
        if (!falsch.length) {
            const soll = lies('webhooks', {}), t = Date.now();
            offen.forEach(s => { soll[s.id] = { wert: entwurf[s.id], t }; });
            merke('webhooks', soll);
            webhooksAbgleichen();
            for (const s of offen) {
                if (webhookVon(s) === entwurf[s.id]) delete entwurf[s.id];
                else probe[s.id] = ['rot', 'Konnte nicht gespeichert werden, siehe Verlauf.'];
            }
            if (!ungespeichert().length) { fuerAlle = ''; gespeichert = '✓ Gespeichert' + (imSpiel() ? '' : ', gilt ab der nächsten Spielseite'); }
            if (imSpiel() && offen.some(s => istAn(s.id))) neuLaden = true;
        }
        zeichne();
    }

    function benachrichtigungen(liste) {
        const mit = liste.filter(s => s.webhook);
        if (!mit.length) return h('div', { className: 'a g' }, 'Kein Script sendet Meldungen an Discord.');
        const feld = (k, name, platzhalter, wert, setze) => h('input', { type: 'text', className: webhooksZeigen ? '' : 'zu', 'data-k': 'w' + k, value: wert, spellcheck: false, autocomplete: 'off',
            placeholder: platzhalter, 'aria-label': name, oninput: (e) => { setze(e.target.value.trim()); gespeichert = ''; zeichne(); } });
        const setze = (id, wert) => { entwurf[id] = wert; delete probe[id]; };
        const teste = async (s) => {
            const url = wertVon(s), gut = WEBHOOK.test(url);
            probe[s.id] = gut ? ['g', 'Sende …'] : UNGUELTIG;
            zeichne();
            if (!gut) return;
            const ergebnis = await testeWebhook(url, s);
            if (wertVon(s) === url) probe[s.id] = ergebnis;
            zeichne();
        };
        return h('div', { className: 'a' },
            h('p', { className: 'g' }, 'Hier trägst du die Discord-Webhooks für deine Scripts ein. Sie gelten für alle Welten in diesem Browser. Was gemeldet wird, stellst du im jeweiligen Script ein.'),
            h('div', { className: 'r' },
                feld('alle', 'Ein Webhook für alle Scripts', 'Ein Webhook für alle Scripts …', fuerAlle, (w) => { fuerAlle = w; }),
                h('button', { 'data-k': 'wueberall', disabled: !fuerAlle, onclick: () => { mit.forEach(s => setze(s.id, fuerAlle)); gespeichert = ''; zeichne(); } }, 'Überall eintragen')),
            h('div', { className: 'r', style: 'margin:8px 0' },
                h('span', { className: 'gut' }, gespeichert),
                h('button', { 'data-k': 'wzeigen', onclick: () => { webhooksZeigen = !webhooksZeigen; zeichne(); } }, webhooksZeigen ? 'Webhooks verbergen' : 'Webhooks anzeigen')),
            mit.map(s => {
                const wert = wertVon(s), neu = s.id in entwurf, titel = neu ? 'Noch nicht gespeichert' : wert ? 'Webhook eingetragen' : 'Kein Webhook';
                return h('div', { className: 'wh' },
                    h('div', { className: 'zr' },
                        h('span', { className: 'pt ' + (neu ? 'gelb' : wert ? 'gut' : ''), title: titel, role: 'img', 'aria-label': titel }),
                        h('span', { className: 'n an' }, kurz(s)),
                        h('small', {}, (istAn(s.id) ? '' : 'Script ist aus · ') + (s.meldet || ''))),
                    h('div', { className: 'r' },
                        feld(s.id, 'Webhook für ' + s.name, 'https://discord.com/api/webhooks/…', wert, (w) => setze(s.id, w)),
                        h('button', { 'data-k': 'wt' + s.id, disabled: !wert, 'aria-label': 'Testnachricht für ' + s.name, onclick: () => teste(s) }, 'Testen')),
                    probe[s.id] && h('div', { className: 'me ' + probe[s.id][0] }, probe[s.id][1]));
            }));
    }

    function einstellungen() {
        return h('div', { className: 'a' },
            h('label', { className: 'r' }, h('span', {}, 'Automatisch aktualisieren'),
                h('input', { type: 'checkbox', className: 's', 'data-k': 'auto', checked: lies('auto', true), onchange: (e) => { merke('auto', e.target.checked); zeichne(); } })),
            h('div', { className: 'r' }, h('span', {}, 'Einstellungen aus Tampermonkey-Export (ZIP)'), importKnopf('Auswählen')),
            h('div', { className: 'r' }, h('span', {}, 'Token'),
                h('button', { onclick: () => { schluesselZeigen = !schluesselZeigen; zeichne(); } }, schluesselZeigen ? 'Abbrechen' : 'Ändern')),
            schluesselZeigen && schluesselFeld());
    }

    function verlauf() {
        const l = lies('protokoll', []);
        return h('div', { className: 'a' }, l.length ? h('ul', { className: 'p' }, l.map(p => h('li', {},
            h('time', {}, new Date(p.t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })),
            h('span', { className: p.fehler ? 'rot' : '' }, p.text)))) : h('p', { className: 'g' }, 'Noch keine Einträge.'));
    }

    function statuszeile() {
        const g = lies('geprueft', null);
        const aktuell = alleScripts().every(s => !istAn(s.id) || (code(s.id) || {}).sha === s.sha);
        const [art, text] = laeuft ? ['g', 'Suche nach Updates …']
            : !g ? ['g', 'Noch nicht geprüft']
                : g.fehler ? [g.unterwegs ? 'gelb' : 'rot', g.fehler]
                    : !lies('auto', true) ? ['gelb', 'Automatische Updates sind aus · geprüft ' + vor(g.t)]
                        : aktuell ? ['gut', '✓ Alles aktuell · geprüft ' + vor(g.t)] : ['g', 'Geprüft ' + vor(g.t)];
        return h('div', { className: 'st' }, h('span', { className: art }, text),
            h('button', { 'data-k': 'pruefen', disabled: !!laeuft, onclick: () => { meldung = ''; pruefe(true); } }, 'Aktualisieren'));
    }

    function kopf(zugang, liste) {
        const gd = PAGE.game_data || {}, l = (manifest() || {}).loader;
        const angaben = [['Account', gd.player && gd.player.name], ['Welt', gd.world], ['Version', VERSION]].filter(x => x[1]);
        return h('div', { className: 'k', title: 'Ziehen: Fenster verschieben · Doppelklick: zurück an den alten Platz' }, h('div', { className: 'w', 'aria-hidden': 'true' }, 'W'),
            h('div', { className: 'd' }, h('div', { className: 't' }, 'Wonker Loader'),
                h('div', { className: 'm' }, angaben.map(([a, b]) => [h('span', {}, a), h('b', {}, b)]))),
            h('div', { className: 'kr' },
                zugang && h('span', { className: 'pi' }, liste.filter(s => istAn(s.id)).length + '/' + liste.length + ' aktiv'),
                zugang && l && neuer(l.version, VERSION) && h('button', { className: 'h', onclick: () => GM_openInTab(LOADER_URL, { active: true }) }, 'Update ' + l.version + ' installieren')),
            h('button', { className: 'x', 'aria-label': 'Schließen', onclick: schliesse }, '×'));
    }

    function zeichne() {
        if (!wurzel) return;
        const fokus = wurzel.activeElement;
        if (fokus && fokus.type === 'password' && fokus.value) return;      // Eingabe nicht wegwerfen
        const merkmal = fokus && fokus.getAttribute('data-k'), stelle = fokus && /^(?:search|text)$/.test(fokus.type) ? fokus.selectionStart : null;
        const alt = wurzel.querySelector('.i'), oben = alt && alt.dataset.reiter === reiter ? alt.scrollTop : 0;
        const liste = alleScripts(), zugang = hatZugang();
        const inhalt = !zugang ? anmeldung()
            : reiter === 'benachrichtigungen' ? benachrichtigungen(liste)
            : reiter === 'einstellungen' ? einstellungen()
                : reiter === 'verlauf' ? verlauf()
                    : [!lies('eingerichtet', false) && !liste.some(s => istAn(s.id)) && ersteSchritte(), scriptListe(liste)];
        const tab = (id, text) => h('button', { role: 'tab', 'data-k': 't' + id, 'aria-selected': String(reiter === id), onclick: () => { reiter = id; zeichne(); } }, text);
        wurzel.replaceChildren(h('style', {}, CSS), h('div', { className: 'f' + (zugang ? '' : ' schmal'), role: 'dialog', 'aria-label': 'Wonker Loader' },
            kopf(zugang, liste),
            zugang && h('div', { className: 'ta', role: 'tablist' }, tab('scripts', '🧩 Scripts'), tab('benachrichtigungen', '🔔 Benachrichtigungen'), tab('einstellungen', '⚙️ Einstellungen'), tab('verlauf', '📜 Verlauf')),
            zugang && statuszeile(),
            h('div', { className: 'i', 'data-reiter': reiter }, meldung && h('div', { className: 'a gelb' }, meldung, wieVorher()), inhalt),
            zugang && ungespeichert().length > 0
                ? h('div', { className: 'u' }, h('span', {}, ungespeichert().some(s => (probe[s.id] || [])[0] === 'rot') ? 'Nicht gespeichert: Bitte die Felder mit rotem Hinweis prüfen.' : 'Webhooks sind noch nicht gespeichert.'),
                    h('button', { className: 'h', 'data-k': 'wspeichern', onclick: speichereWebhooks }, 'Speichern'))
                : neuLaden && h('div', { className: 'u' }, h('span', {}, 'Änderungen gelten nach dem Neuladen.'),
                    h('button', { className: 'h', onclick: () => location.reload() }, 'Neu laden'))));
        platziere();
        wurzel.querySelector('.i').scrollTop = oben;
        const wieder = merkmal && [...wurzel.querySelectorAll('[data-k]')].find(e => e.getAttribute('data-k') === merkmal);
        if (wieder) { wieder.focus({ preventScroll: true }); if (stelle !== null) wieder.setSelectionRange(stelle, stelle); }
    }

    /* Fenster an der Kopfzeile verschieben. "platz" ist der Abstand zum rechten und zum oberen Rand. */
    let platz = null;
    function platziere() {
        if (!wurzel) return;
        const stil = wurzel.host.style;
        if (!platz) { stil.removeProperty('--r'); stil.removeProperty('--y'); return; }
        // Immer ganz sichtbar, auch wenn das Browserfenster inzwischen kleiner ist
        const grenze = (v, max) => Math.round(Math.max(0, Math.min(v, max)));
        const r = grenze(platz.r, document.documentElement.clientWidth - wurzel.querySelector('.f').offsetWidth), y = grenze(platz.y, innerHeight - 360);
        stil.setProperty('--r', r + 'px'); stil.setProperty('--y', y + 'px');
        return { r, y };
    }
    function verschiebbar(wirt) {
        let zug = null;
        wurzel.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 || !e.target.closest('.k') || e.target.closest('button')) return;
            const f = wurzel.querySelector('.f').getBoundingClientRect();
            zug = { x: e.clientX, y: e.clientY, r: document.documentElement.clientWidth - f.right, oben: f.top, aktiv: false };
        });
        wirt.addEventListener('pointermove', (e) => {
            if (!zug) return;
            const dx = e.clientX - zug.x, dy = e.clientY - zug.y;
            if (!zug.aktiv) {
                if (Math.hypot(dx, dy) < 4) return;     // ein Klick ist noch kein Ziehen
                zug.aktiv = true;
                wirt.setPointerCapture(e.pointerId);
            }
            platz = { r: zug.r - dx, y: zug.oben + dy };
            platz = platziere();
        });
        const ende = () => { if (zug && zug.aktiv) merke('platz', platz); zug = null; };
        wirt.addEventListener('pointerup', ende);
        wirt.addEventListener('pointercancel', ende);
        wurzel.addEventListener('dblclick', (e) => {
            if (!e.target.closest('.k') || e.target.closest('button')) return;
            platz = null;
            GM_deleteValue('wl:platz');
            platziere();
        });
    }
    window.addEventListener('resize', platziere);

    function oeffne() {
        if (wurzel) return;
        const wirt = document.createElement('div');
        wirt.id = 'wonker-loader';
        // Tastenkürzel des Spiels sollen beim Tippen im Fenster nicht auslösen
        for (const e of ['keydown', 'keyup', 'keypress']) wirt.addEventListener(e, (ev) => ev.stopPropagation());
        document.body.appendChild(wirt);
        wurzel = wirt.attachShadow({ mode: 'open' });
        platz = lies('platz', null);
        verschiebbar(wirt);
        zeichne();
    }
    function schliesse() { if (wurzel) { wurzel.host.remove(); wurzel = null; } }

    /* Logo in der Menüleiste des Spiels, direkt vor "Übersichten". Der Rahmen kommt über die Spielklasse
     * "menu-item". "Raus!" hängt sich ganz nach vorne, steht also immer links davon. */
    let knopf = null;
    function menueKnopf() {
        const reihe = document.getElementById('menu_row');
        if (!reihe || !LOGO || document.getElementById('wonker-loader-knopf')) return;
        const punkte = [...reihe.children].filter(td => td.classList.contains('menu-item') && !td.querySelector('#option_link'));
        const vor = punkte.find(td => td.querySelector(':scope > a[href*="screen=overview_villages"]')) || punkte[0];
        const bild = document.createElement('img');
        bild.src = LOGO; bild.alt = 'Wonker Loader';
        // Manche Spielseiten geben Bildern eigene Größen, deshalb fest am Element
        bild.style.cssText = 'display:inline-block!important;width:18px!important;height:18px!important;max-width:none!important;' +
            'margin:0!important;padding:0!important;border:0!important;float:none!important;vertical-align:top!important;position:relative!important;top:-2px!important';
        knopf = document.createElement('a');
        knopf.href = '#';
        knopf.append(bild);
        knopf.addEventListener('click', (e) => { e.preventDefault(); if (wurzel) schliesse(); else oeffne(); });
        const td = document.createElement('td');
        td.id = 'wonker-loader-knopf'; td.className = 'menu-item';
        td.append(knopf);
        reihe.insertBefore(td, vor || null);
    }

    let menueNr = null;
    function menueTitel() {
        const n = alleScripts().filter(s => istAn(s.id)).length;
        if (knopf) knopf.title = 'Wonker Loader: ' + (hatZugang() ? n + (n === 1 ? ' Script an' : ' Scripts an') : 'Token einfügen');
        try { if (menueNr !== null) GM_unregisterMenuCommand(menueNr); } catch (e) { /* ältere Tampermonkey */ }
        menueNr = GM_registerMenuCommand(hatZugang() ? 'Scripts & Einstellungen (' + n + ' an)' : 'Token einfügen', oeffne);
    }

    /* ------------------------------------------------------------------ *
     *  Los
     * ------------------------------------------------------------------ */
    webhooksAbgleichen();
    starteAlle();
    if (!IST_OBEN) return;
    menueKnopf();
    menueTitel();
    // Nur einmal von selbst aufgehen: beim ersten Start und wenn der Zugang wegfällt
    const zeigeAnmeldung = () => {
        const grund = lies('gesperrt', false) ? 'gesperrt' : 'neu';
        if (hatZugang() || lies('gezeigt', '') === grund) return;
        merke('gezeigt', grund);
        oeffne();
    };
    if (hatZugang()) GM_deleteValue('wl:gezeigt');
    // Neuer Loader: gleich die passende Script-Liste holen
    if (lies('loader', '') !== VERSION) { merke('loader', VERSION); merke('naechste', 0); }
    zeigeAnmeldung();
    pruefe(false).then(zeigeAnmeldung);
    setInterval(() => pruefe(false).then(zeigeAnmeldung), 60e3);
})();

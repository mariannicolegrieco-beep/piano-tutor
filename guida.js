// === GUIDA INTERATTIVA CON RICERCA (guida.js) ===
(function () {
    const sezioniGuida = [
        {
            titolo: "🎹 Collegare la tastiera digitale (MIDI)",
            parole: "midi tastiera digitale cavo usb collegamento",
            testo: "Collega la tastiera digitale al PC o iPad con il cavo USB, poi clicca sul pulsante MIDI in alto. Il microfono si spegnerà in automatico per evitare interferenze e i tasti risponderanno all'istante."
        },
        {
            titolo: "🎤 Usare il microfono sul pianoforte acustico",
            parole: "microfono pianoforte verticale acustico suono sento",
            testo: "Appoggia l'iPad o il telefono sul leggio del pianoforte e clicca sul pulsante Mic. Suona a note singole in una stanza silenziosa: in alto vedrai la nota rilevata in tempo reale."
        },
        {
            titolo: "▶️ Studio, Cascata e 🔊 Ascolta",
            parole: "cascata play avvia ascolta melodia errore rosso",
            testo: "Premi Avvia per far scendere le note: la cascata ti aspetta quando tocca la tastiera. Se sbagli tasto sentirai un avviso e il tasto diventerà rosso. Premi 🔊 Ascolta per sentire l'intero brano suonato dall'app."
        },
        {
            titolo: "👐 Scelta Mani, BPM e Metronomo",
            parole: "mani destra sinistra entrambe velocita bpm metronomo vista",
            testo: "Usa il tasto Mani per esercitarti solo con la Destra (verde) o la Sinistra (arancione): l'altra mano verrà suonata in automatico. Regola i BPM per rallentare i passaggi difficili."
        },
        {
            titolo: "☁️ Caricare spartiti e Cloud PC ↔ iPad",
            parole: "spartito xml musicxml mxl carica cloud sincronizzazione elimina",
            testo: "Carica qualsiasi spartito in formato .xml, .musicxml o .mxl dal pulsante apposito. Se hai effettuato l'accesso, gli spartiti caricati su PC compariranno in automatico anche su iPad e viceversa."
        },
        {
            titolo: "📲 Installare come App a tutto schermo",
            parole: "installa app ipad safari android chrome windows mac icona",
            testo: "Su iPad (Safari): tocca Condividi -> Aggiungi alla schermata Home. Su Android (Chrome): menu ⋮ -> Installa app. Su PC Windows/Mac (Chrome/Edge): clicca l'icona di installazione a destra nella barra degli indirizzi."
        },
        {
            titolo: "🎼 Dove scaricare spartiti e file MIDI (.mid)",
            parole: "scaricare spartiti musescore openscore imslp pdf foto midi mid bitmidi kunstderfuge convertire xml musicxml mxl filetype google tab stampante ritagliare",
            testo: "L'app legge direttamente file <strong>MusicXML</strong> (<code>.mxl</code>, <code>.musicxml</code>, <code>.xml</code>) e <strong>MIDI</strong> (<code>.mid</code>, <code>.midi</code>). Ecco come procurarseli gratis:<br><br><strong>1. File MIDI diretti (Metodo più veloce per brani famosi e classica):</strong><br>• Scarica gratuitamente il file <code>.mid</code> da portali come <em>BitMidi</em> (bitmidi.com) o <em>Kunstderfuge</em> (kunstderfuge.com).<br>• Caricalo direttamente con <strong>📂 Carica Spartito</strong>: l'app genera in automatico spartito a due mani, tempo e cascata.<br><br><strong>2. Musica classica in MusicXML:</strong><br>Scaricali gratis da <em>IMSLP.org</em>, <em>OpenScore</em> o <em>MuseScore.com</em> (filtrando per <em>Public Domain</em>) in formato <code>.mxl</code>.<br><br><strong>3. Da PDF o foto:</strong><br>• Cerca su Google: <code>Titolo Brano Autore piano -tab filetype:pdf</code>.<br>• Se è un libro intero, isolane solo le pagine del brano con <strong>Stampa &rarr; Salva come PDF &rarr; Pagine personalizzate</strong>.<br>• Aprilo nel programma gratuito <em>MuseScore Studio</em> (musescore.org) &rarr; <strong>File &rarr; Importa PDF</strong>, poi esportalo in <strong>MusicXML (.mxl)</strong>."
        }
    ];

    function creaGuida() {
        if (document.getElementById('modale-guida')) return;

        const overlay = document.createElement('div');
        overlay.id = 'modale-guida';
        overlay.style.cssText = "display:none;position:fixed;inset:0;background:rgba(15,23,42,0.82);z-index:9999;align-items:center;justify-content:center;padding:16px;";

        overlay.innerHTML = `
            <div style="background:#1e293b;color:#f8fafc;width:100%;max-width:620px;max-height:85vh;border-radius:14px;border:1px solid #334155;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 40px rgba(0,0,0,0.5);">
                <div style="padding:14px 18px;background:#0f172a;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #334155;">
                    <strong style="font-size:17px;">📘 Guida Rapida Piano Tutor</strong>
                    <button id="chiudi-guida" style="background:#ef4444;color:white;border:none;border-radius:8px;padding:5px 11px;font-weight:bold;cursor:pointer;">✕ Chiudi</button>
                </div>
                <div style="padding:12px 18px;border-bottom:1px solid #334155;">
                    <input id="cerca-guida" type="text" placeholder="🔍 Cerca (es. microfono, MIDI, spartito, PDF, mani)..." style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#f8fafc;font-size:14px;">
                </div>
                <div id="lista-guida" style="padding:14px 18px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;"></div>
            </div>
        `;
        document.body.appendChild(overlay);

        const listaEl = overlay.querySelector('#lista-guida');
        const inputCerca = overlay.querySelector('#cerca-guida');

        function renderizzaSchede(filtro) {
            const q = (filtro || "").toLowerCase().trim();
            const filtrate = sezioniGuida.filter(s =>
                !q || s.titolo.toLowerCase().includes(q) || s.testo.toLowerCase().includes(q) || s.parole.includes(q)
            );
            listaEl.innerHTML = filtrate.length === 0
                ? `<p style="color:#94a3b8;text-align:center;margin:20px 0;">Nessun risultato trovato per "${filtro}".</p>`
                : filtrate.map(s => `
                    <div style="background:#0f172a;padding:12px 14px;border-radius:10px;border:1px solid #334155;">
                        <div style="font-weight:bold;font-size:15px;margin-bottom:5px;color:#38bdf8;">${s.titolo}</div>
                        <div style="font-size:13.5px;line-height:1.45;color:#e2e8f0;">${s.testo}</div>
                    </div>
                `).join('');
        }

        renderizzaSchede("");

        window.apriGuidaPiano = function () {
            overlay.style.display = 'flex';
            inputCerca.value = "";
            renderizzaSchede("");
            setTimeout(() => inputCerca.focus(), 50);
        };

        overlay.querySelector('#chiudi-guida').addEventListener('click', () => {
            overlay.style.display = 'none';
        });

        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) overlay.style.display = 'none';
        });

        inputCerca.addEventListener('input', (e) => {
            renderizzaSchede(e.target.value);
        });
    }

    window.addEventListener('load', () => setTimeout(creaGuida, 200));
})();

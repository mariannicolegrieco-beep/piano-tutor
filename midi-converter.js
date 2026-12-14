// === CONVERTITORE NATIVO MIDI (.mid) -> MUSICXML CON RILEVAMENTO MISURA (100% OFFLINE) ===
window.convertiMidiInMusicXML = async function (arrayBuffer, nomeFile) {
    const view = new DataView(arrayBuffer);
    let pos = 0;

    function readStr(len) {
        let s = "";
        for (let i = 0; i < len; i++) s += String.fromCharCode(view.getUint8(pos++));
        return s;
    }
    function readU32() { const v = view.getUint32(pos); pos += 4; return v; }
    function readU16() { const v = view.getUint16(pos); pos += 2; return v; }
    function readU8() { return view.getUint8(pos++); }
    function readVarLen() {
        let val = 0, b;
        do {
            b = readU8();
            val = (val << 7) | (b & 0x7f);
        } while (b & 0x80);
        return val;
    }

    if (readStr(4) !== "MThd") {
        throw new Error("File MIDI non valido (intestazione MThd mancante).");
    }
    const headerLen = readU32();
    readU16(); // format
    const numTracks = readU16();
    const ppq = readU16();
    pos = 8 + headerLen;

    let tempoMicrosec = 500000; // default 120 BPM
    let timeSigBeats = 4;       // numeratore (es. 3 in 3/4)
    let timeSigBeatType = 4;    // denominatore (es. 4 in 3/4)
    const tutteLeNote = [];

    for (let t = 0; t < numTracks; t++) {
        if (pos + 8 > view.byteLength) break;
        const chunkType = readStr(4);
        const chunkLen = readU32();
        const fineTraccia = pos + chunkLen;
        if (chunkType !== "MTrk") {
            pos = fineTraccia;
            continue;
        }

        let tickCorrente = 0;
        let runningStatus = 0;
        const noteAperte = new Map();

        while (pos < fineTraccia) {
            const delta = readVarLen();
            tickCorrente += delta;
            let status = readU8();

            if (status < 0x80) {
                pos--;
                status = runningStatus;
            } else if (status < 0xf0) {
                runningStatus = status;
            }

            const tipo = status & 0xf0;
            const canale = status & 0x0f;

            if (tipo === 0x90) { // Note On
                const nota = readU8();
                const vel = readU8();
                if (canale === 9) continue;
                const chiave = `${canale}_${nota}`;
                if (vel > 0) {
                    noteAperte.set(chiave, tickCorrente);
                } else if (noteAperte.has(chiave)) {
                    const start = noteAperte.get(chiave);
                    noteAperte.delete(chiave);
                    tutteLeNote.push({ midi: nota, ticks: start, durationTicks: Math.max(Math.round(ppq / 8), tickCorrente - start) });
                }
            } else if (tipo === 0x80) { // Note Off
                const nota = readU8();
                readU8();
                if (canale === 9) continue;
                const chiave = `${canale}_${nota}`;
                if (noteAperte.has(chiave)) {
                    const start = noteAperte.get(chiave);
                    noteAperte.delete(chiave);
                    tutteLeNote.push({ midi: nota, ticks: start, durationTicks: Math.max(Math.round(ppq / 8), tickCorrente - start) });
                }
            } else if (tipo === 0xa0 || tipo === 0xb0 || tipo === 0xe0) {
                pos += 2;
            } else if (tipo === 0xc0 || tipo === 0xd0) {
                pos += 1;
            } else if (status === 0xff) { // Meta event
                const metaType = readU8();
                const len = readVarLen();
                if (metaType === 0x51 && len === 3) {
                    tempoMicrosec = (view.getUint8(pos) << 16) | (view.getUint8(pos + 1) << 8) | view.getUint8(pos + 2);
                } else if (metaType === 0x58 && len >= 2) {
                    timeSigBeats = view.getUint8(pos);
                    timeSigBeatType = Math.pow(2, view.getUint8(pos + 1));
                }
                pos += len;
            } else if (status === 0xf0 || status === 0xf7) {
                const len = readVarLen();
                pos += len;
            }
        }
        pos = fineTraccia;
    }

    if (tutteLeNote.length === 0) {
        throw new Error("Nessuna nota pianistica trovata nel file MIDI.");
    }

    tutteLeNote.sort((a, b) => a.ticks - b.ticks || a.midi - b.midi);

    const titolo = (nomeFile || "Brano MIDI").replace(/\.(mid|midi)$/i, "").replace(/[_-]+/g, " ");
    const tempoBpm = Math.round(60000000 / tempoMicrosec) || 120;
    const divisions = 24;

    const nomiNote = [
        { step: "C", alter: 0 }, { step: "C", alter: 1 },
        { step: "D", alter: 0 }, { step: "D", alter: 1 },
        { step: "E", alter: 0 },
        { step: "F", alter: 0 }, { step: "F", alter: 1 },
        { step: "G", alter: 0 }, { step: "G", alter: 1 },
        { step: "A", alter: 0 }, { step: "A", alter: 1 },
        { step: "B", alter: 0 }
    ];

    function midiToPitchXML(numeroMidi) {
        const oct = Math.floor(numeroMidi / 12) - 1;
        const info = nomiNote[numeroMidi % 12];
        const alterTag = info.alter !== 0 ? `<alter>${info.alter}</alter>` : "";
        return `<pitch><step>${info.step}</step>${alterTag}<octave>${oct}</octave></pitch>`;
    }

    function durataTipo(divDur) {
        if (divDur >= divisions * 3.5) return { dur: divisions * 4, type: "whole" };
        if (divDur >= divisions * 1.75) return { dur: divisions * 2, type: "half" };
        if (divDur >= divisions * 0.85) return { dur: divisions, type: "quarter" };
        if (divDur >= divisions * 0.4) return { dur: Math.round(divisions / 2), type: "eighth" };
        return { dur: Math.max(1, Math.round(divisions / 4)), type: "16th" };
    }

    const quartiPerBattuta = timeSigBeats * (4 / timeSigBeatType);
    const ticksPerBattuta = Math.max(1, Math.round(ppq * quartiPerBattuta));
    const maxDivBattuta = Math.max(1, Math.round(divisions * quartiPerBattuta));

    const stepQuant = Math.max(1, Math.round(ppq / 4));
    const gruppiMap = new Map();
    tutteLeNote.forEach(n => {
        const tickQuant = Math.round(n.ticks / stepQuant) * stepQuant;
        if (!gruppiMap.has(tickQuant)) gruppiMap.set(tickQuant, []);
        gruppiMap.get(tickQuant).push(n);
    });

    const ticksOrdinati = Array.from(gruppiMap.keys()).sort((a, b) => a - b);
    const maxTick = ticksOrdinati[ticksOrdinati.length - 1] + ppq;
    const numBattute = Math.max(1, Math.ceil(maxTick / ticksPerBattuta));

    let xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>${titolo.replace(/[<>&]/g, "")}</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">`;

    for (let m = 0; m < numBattute; m++) {
        const inizioBattuta = m * ticksPerBattuta;
        const fineBattuta = (m + 1) * ticksPerBattuta;
        xml += `\n    <measure number="${m + 1}">`;
        if (m === 0) {
            xml += `
      <attributes>
        <divisions>${divisions}</divisions>
        <key><fifths>0</fifths></key>
        <time><beats>${timeSigBeats}</beats><beat-type>${timeSigBeatType}</beat-type></time>
        <staves>2</staves>
        <clef number="1"><sign>G</sign><line>2</line></clef>
        <clef number="2"><sign>F</sign><line>4</line></clef>
      </attributes>
      <direction placement="above"><sound tempo="${tempoBpm}"/></direction>`;
        }

        for (let staff = 1; staff <= 2; staff++) {
            if (staff === 2) xml += `\n      <backup><duration>${maxDivBattuta}</duration></backup>`;
            let cursoreDiv = 0;

            ticksOrdinati.forEach(t => {
                if (t < inizioBattuta || t >= fineBattuta) return;
                const noteNelTick = gruppiMap.get(t).filter(n => staff === 1 ? n.midi >= 60 : n.midi < 60);
                if (noteNelTick.length === 0) return;

                const posDiv = Math.min(maxDivBattuta - 1, Math.round(((t - inizioBattuta) / ppq) * divisions));
                if (posDiv > cursoreDiv) {
                    const pausaDiv = posDiv - cursoreDiv;
                    const pInfo = durataTipo(pausaDiv);
                    xml += `\n      <note><rest/><duration>${pausaDiv}</duration><voice>${staff}</voice><type>${pInfo.type}</type><staff>${staff}</staff></note>`;
                    cursoreDiv = posDiv;
                }

                const rawDiv = Math.round((noteNelTick[0].durationTicks / ppq) * divisions);
                const dInfo = durataTipo(Math.min(rawDiv, maxDivBattuta - cursoreDiv));

                noteNelTick.forEach((nota, i) => {
                    const chordTag = i > 0 ? "<chord/>" : "";
                    xml += `\n      <note>${chordTag}${midiToPitchXML(nota.midi)}<duration>${dInfo.dur}</duration><voice>${staff}</voice><type>${dInfo.type}</type><staff>${staff}</staff></note>`;
                });
                cursoreDiv += dInfo.dur;
            });

            if (cursoreDiv < maxDivBattuta) {
                const resto = maxDivBattuta - cursoreDiv;
                const rInfo = durataTipo(resto);
                xml += `\n      <note><rest/><duration>${resto}</duration><voice>${staff}</voice><type>${rInfo.type}</type><staff>${staff}</staff></note>`;
            }
        }
        xml += `\n    </measure>`;
    }

    xml += `\n  </part>\n</score-partwise>`;
    return xml;
};

const contenitoreTastiera = document.getElementById('tastiera');
const testoStato = document.getElementById('stato-connessione');
const btnMidi = document.getElementById('btn-midi');
const btnMic = document.getElementById('btn-mic');
const btnPlay = document.getElementById('btn-play');
const btnReset = document.getElementById('btn-reset');
const btnIndietro = document.getElementById('btn-indietro');
const btnAvanti = document.getElementById('btn-avanti');
const btnMani = document.getElementById('btn-mani');
const btnVista = document.getElementById('btn-vista');
const inputSpartito = document.getElementById('input-spartito');
const areaPrincipale = document.getElementById('area-principale');
const areaSpartito = document.getElementById('area-spartito');
const osmdContainer = document.getElementById('osmd-container');
const messaggioGuida = document.getElementById('messaggio-guida');
const canvas = document.getElementById('canvas-cascata');
const ctx = canvas.getContext('2d');

const mappaTasti = {};
let audioCtx = null;
let osmd = null;

// Stato dello studio e riproduzione
let modalitaMani = 'ENTRAMBE'; // 'ENTRAMBE', 'D', 'S'
let modalitaVista = 0; // 0 = Completa, 1 = Pagina Intera, 2 = Solo Cascata
let bpmAttuale = 100;
let metronomoAttivo = false;
let timerMetronomo = null;
let battitoMetronomo = 0;

let passiSpartito = Array.of();
let indicePassoCorrente = 0;
let noteInAttesa = Array.of();

let inRiproduzione = false;
let modalitaAscolto = false;
let tempoCorrente = 0;
let ultimoTimestamp = 0;
let tastiErroreAttivi = {};

// Crea automaticamente il pulsante "Ascolta" accanto a btnPlay
let btnAscolta = document.getElementById('btn-ascolta');
if (!btnAscolta && btnPlay && btnPlay.parentElement) {
    btnAscolta = document.createElement('button');
    btnAscolta.id = 'btn-ascolta';
    btnAscolta.className = btnPlay.className;
    btnAscolta.textContent = "🔊 Ascolta";
    btnAscolta.title = "Ascolta l'intera melodia senza suonarla";
    btnPlay.insertAdjacentElement('afterend', btnAscolta);
}

async function richiediResetPassword() {
    const campoEmail = document.getElementById("auth-email");
    const email = prompt("Inserisci l'email con cui ti sei registrato:", campoEmail ? campoEmail.value : "");
    if (!email) return;
    try {
                const urlReset = "https://" + "granata" + ".pythonanywhere.com" + "/api/piano-richiedi-reset";
        const res = await fetch(urlReset, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: email.trim() })
        });
        const dati = await res.json();
        if (dati.ok) {
            alert("Richiesta inviata! L'amministratore ha ricevuto l'avviso su Telegram e ti fornirà a breve la nuova password.");
        } else {
            alert(dati.errore || "Email non trovata.");
        }
    } catch (e) {
        alert("Impossibile contattare il server.");
    }
}

// 1. PULSANTI VISTA E SCELTA MANI
btnVista.addEventListener('click', () => {
    modalitaVista = (modalitaVista + 1) % 3;
    areaPrincipale.classList.remove('solo-spartito', 'solo-cascata');

    if (modalitaVista === 0) {
        btnVista.textContent = "📖 Vista: Completa";
    } else if (modalitaVista === 1) {
        btnVista.textContent = "📄 Vista: Pagina Intera";
        areaPrincipale.classList.add('solo-spartito');
    } else {
        btnVista.textContent = "🎹 Vista: Solo Cascata";
        areaPrincipale.classList.add('solo-cascata');
    }

    setTimeout(() => {
        adattaDimensioniCanvas();
        if (osmd) osmd.render();
        disegnaCascata();
    }, 60);
});

btnMani.addEventListener('click', () => {
    if (modalitaMani === 'ENTRAMBE') {
        modalitaMani = 'D';
        btnMani.textContent = "👉 Mani: Solo Destra";
    } else if (modalitaMani === 'D') {
        modalitaMani = 'S';
        btnMani.textContent = "👈 Mani: Solo Sinistra";
    } else {
        modalitaMani = 'ENTRAMBE';
        btnMani.textContent = "👐 Mani: Entrambe";
    }
    preparaPassoCorrente();
    disegnaCascata();
});

// 2. CARICAMENTO DI QUALSIASI FILE MUSICXML (.xml, .musicxml, .mxl)
inputSpartito.addEventListener('change', (evento) => {
    const file = evento.target.files.item(0);
    if (!file) return;

    const nomePulito = file.name.replace(/\.(xml|musicxml|mxl)$/i, '');
    testoStato.textContent = "Caricamento di " + file.name + "...";
    const reader = new FileReader();

    reader.onload = async (e) => {
        const contenuto = e.target.result;
        await caricaSpartitoInOSMD(contenuto);

        // Salva subito nel menu rapido (se ci sta) e soprattutto sul Cloud
        try {
            let recenti = JSON.parse(localStorage.getItem('pianoTutorRecenti') || '[]');
            recenti = recenti.filter(r => r.nome !== nomePulito);
            recenti.unshift({ nome: nomePulito, xml: contenuto });
            if (recenti.length > 20) recenti = recenti.slice(0, 20);
            try {
                localStorage.setItem('pianoTutorRecenti', JSON.stringify(recenti));
            } catch (quotaErr) {
                // Se il file è grande (es. >500 KB), tiene in localStorage solo l'ultimo brano
                localStorage.setItem('pianoTutorRecenti', JSON.stringify([{ nome: nomePulito, xml: contenuto }]));
            }
            if (typeof aggiornaMenuRecenti === 'function') aggiornaMenuRecenti();
            const sel = document.getElementById('selectBranoPronto');
            if (sel) sel.value = 'RECENTE_0';
        } catch (err) {
            console.warn("Memoria locale piena, uso il Cloud:", err);
        }

        // Salva sul Cloud PythonAnywhere (funziona anche per file grandi!)
        const emailUtente = localStorage.getItem('pianoTutorEmail') || sessionStorage.getItem('pianoTutorEmail');
        if (emailUtente) {
            try {
                await fetch("https://" + "granata" + ".pythonanywhere.com" + "/api/piano-salva-spartito", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ email: emailUtente, titolo: nomePulito, contenuto: contenuto })
                });
            } catch (cloudErr) {
                console.warn("Errore salvataggio cloud:", cloudErr);
            }
        }
    };

    if (file.name.toLowerCase().endsWith('.mxl')) {
        reader.readAsBinaryString(file);
    } else {
        reader.readAsText(file);
    }
});

// 3. COSTRUZIONE TASTIERA (88 TASTI)
function creaTastiera() {
    const noteConDiesis = Array.of(1, 3, 6, 8, 10);
    let numeroTastiBianchi = 0;

    for (let midi = 21; midi <= 108; midi++) {
        if (!noteConDiesis.includes(midi % 12)) {
            numeroTastiBianchi++;
        }
    }

    let bianchiInseriti = 0;
    for (let midi = 21; midi <= 108; midi++) {
        const isNero = noteConDiesis.includes(midi % 12);
        const tasto = document.createElement('div');
        tasto.dataset.midi = midi;

        if (!isNero) {
            tasto.className = 'tasto-bianco';
            contenitoreTastiera.appendChild(tasto);
            bianchiInseriti++;
        } else {
            tasto.className = 'tasto-nero';
            const posizionePercentuale = (bianchiInseriti / numeroTastiBianchi) * 100;
            tasto.style.left = posizionePercentuale + '%';
            contenitoreTastiera.appendChild(tasto);
        }

        tasto.addEventListener('mousedown', () => { gestisciNotaPremuta(midi); suonaNotaSintetica(midi, 0.45); });
        tasto.addEventListener('mouseup', () => gestisciNotaRilasciata(midi));
        tasto.addEventListener('mouseleave', () => gestisciNotaRilasciata(midi));

        mappaTasti[midi] = tasto;
    }
}

function suonaNotaSintetica(midi, durataSec) {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    const volumeBilanciato = Math.max(0.05, Math.min(0.4, 0.4 - ((midi - 21) / 87) * 0.32));
    gain.gain.setValueAtTime(volumeBilanciato, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + durataSec);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + durataSec);
}

// 4. MOTORE SPARTITO PROFESSIONALE (OSMD) E SINCRONIZZAZIONE
async function inizializzaOSMD() {
    if (typeof opensheetmusicdisplay === 'undefined') {
        osmdContainer.innerHTML = "<p style='color:red; padding:20px;'>Libreria spartiti non caricata. Controlla la connessione internet e ricarica la pagina.</p>";
        return;
    }

    osmdContainer.style.width = areaSpartito.clientWidth + "px";

    osmd = new opensheetmusicdisplay.OpenSheetMusicDisplay(osmdContainer, {
        autoResize: false,
        backend: "svg",
        drawingParameters: "compacttight",
        followCursor: true
    });
    await caricaSpartitoInOSMD(spartitoMusicXMLDemo);
}

async function caricaSpartitoInOSMD(contenutoXml) {
    try {
        testoStato.textContent = "Disegno spartito...";
        osmdContainer.style.width = "100%";
        await osmd.load(contenutoXml);
        osmd.zoom = 0.85;
        osmd.render();
        estraiPassiDaOSMD();
        vaiAlPasso(0);
        testoStato.textContent = "Spartito pronto (" + passiSpartito.length + " passi)";
    } catch (errore) {
        osmdContainer.innerHTML = "<p style='color:red; padding:20px;'>Errore spartito: " + errore.message + "</p>";
        testoStato.textContent = "Errore spartito";
    }
}

function estraiPassiDaOSMD() {
    passiSpartito = Array.of();
    const cursore = osmd.cursor;
    cursore.reset();

    let indice = 0;
    let tempoAccumulato = 1.5;

    while (!cursore.Iterator.EndReached) {
        const voci = cursore.Iterator.CurrentVoiceEntries;
        const noteDelPasso = Array.of();

        voci.forEach(voce => {
            const staffObj = voce.ParentStaff;
            const staffNum = staffObj ? (staffObj.IdInMusicSheet ?? staffObj.id ?? staffObj.StaffNumber ?? 0) : 0;

            voce.Notes.forEach(nota => {
                if (!nota.isRest() && nota.Pitch) {
                    const midi = nota.halfTone + 12;
                    const mano = (staffNum === 1 || (staffNum === 2 && staffObj?.IdInMusicSheet === undefined) || midi < 60) ? 'S' : 'D';
                    const durata = nota.Length ? nota.Length.RealValue * 2.0 : 0.5;
                    const dito = (nota.Fingering && nota.Fingering.value) ? nota.Fingering.value : null;
                    noteDelPasso.push({
                        midi: midi,
                        mano: mano,
                        durata: Math.max(0.25, durata),
                        suonata: false,
                        autoSuonata: false,
                        dito: dito
                    });
                }
            });
        });
        if (noteDelPasso.length > 0) {
            Array.of('D', 'S').forEach(m => {
                const noteMano = noteDelPasso.filter(x => x.mano === m).sort((a, b) => a.midi - b.midi);
                noteMano.forEach((item, idx) => {
                    if (!item.dito) {
                        const pos = item.midi % 12;
                        if (noteMano.length > 1) {
                            item.dito = m === 'D' ? (idx === 0 ? 1 : (idx === noteMano.length - 1 ? 5 : idx + 2)) : (idx === 0 ? 5 : (idx === noteMano.length - 1 ? 1 : Math.max(2, 5 - idx)));
                        } else {
                            item.dito = m === 'D' ? (Array.of(0, 5).includes(pos) ? 1 : (Array.of(2, 7).includes(pos) ? 2 : 3)) : (Array.of(0, 5).includes(pos) ? 5 : (Array.of(2, 7).includes(pos) ? 4 : 3));
                        }
                    }
                });
            });

            const durataMinimaPasso = Math.min(...noteDelPasso.map(n => n.durata));
            passiSpartito.push({
                indice: indice,
                tempoInizio: tempoAccumulato,
                note: noteDelPasso
            });
            tempoAccumulato += Math.max(0.45, durataMinimaPasso);
            indice++;
        }
        cursore.next();
    }

    cursore.reset();
    cursore.show();
}
function vaiAlPasso(nuovoIndice) {
    if (passiSpartito.length === 0) return;
    indicePassoCorrente = Math.max(0, Math.min(passiSpartito.length - 1, nuovoIndice));

    const cursore = osmd.cursor;
    cursore.reset();
    for (let i = 0; i < indicePassoCorrente; i++) {
        cursore.next();
    }
    cursore.show();

    passiSpartito.forEach((passo, idx) => {
        passo.note.forEach(n => {
            n.suonata = idx < indicePassoCorrente;
            n.autoSuonata = false;
        });
    });

    const passoAttuale = passiSpartito.at(indicePassoCorrente);
    tempoCorrente = Math.max(0, passoAttuale.tempoInizio - 1.2);
    preparaPassoCorrente();
    centraCursoreOrizzontalmente();
    disegnaCascata();
}

function preparaPassoCorrente() {
    pulisciTastiSuggeriti();
    noteInAttesa = Array.of();

    if (indicePassoCorrente >= passiSpartito.length) return;
    const passo = passiSpartito.at(indicePassoCorrente);

    passo.note.forEach(nota => {
        if (nota.suonata) return;
        const manoAttiva = (modalitaMani === 'ENTRAMBE' || modalitaMani === nota.mano);

        if (manoAttiva && !modalitaAscolto) {
            noteInAttesa.push(nota);
            if (mappaTasti[nota.midi]) {
                mappaTasti[nota.midi].classList.add('suggerito-' + nota.mano);
            }
        } else if (!manoAttiva && !nota.autoSuonata) {
            nota.autoSuonata = true;
            nota.suonata = true;
            suonaNotaSintetica(nota.midi, Math.min(0.6, nota.durata));
        }
    });

    if (!modalitaAscolto && noteInAttesa.length === 0 && indicePassoCorrente < passiSpartito.length - 1 && inRiproduzione) {
        setTimeout(() => {
            if (inRiproduzione && !modalitaAscolto) {
                indicePassoCorrente++;
                osmd.cursor.next();
                centraCursoreOrizzontalmente();
                preparaPassoCorrente();
            }
        }, Math.round(350 * (100 / bpmAttuale)));
    }
}

function centraCursoreOrizzontalmente() {
    if (!osmd || !osmd.cursor || !osmd.cursor.cursorElement) return;
    const elCursore = osmd.cursor.cursorElement;
    const rectCursore = elCursore.getBoundingClientRect();
    const rectArea = areaSpartito.getBoundingClientRect();

    if (rectCursore.bottom > rectArea.bottom - 20 || rectCursore.top < rectArea.top + 20) {
        areaSpartito.scrollTop += (rectCursore.top - rectArea.top - 40);
    }
}

btnIndietro.addEventListener('click', () => {
    vaiAlPasso(indicePassoCorrente - 1);
});

btnAvanti.addEventListener('click', () => {
    vaiAlPasso(indicePassoCorrente + 1);
});

// 5. MOTORE DELLA CASCATA SINCRONIZZATO CON OSMD + MODALITÀ ASCOLTO
function adattaDimensioniCanvas() {
    canvas.width = canvas.parentElement.clientWidth;
    canvas.height = canvas.parentElement.clientHeight;
}
window.addEventListener('resize', () => {
    adattaDimensioniCanvas();
    disegnaCascata();
});

btnPlay.addEventListener('click', () => {
    if (modalitaAscolto) {
        modalitaAscolto = false;
        if (btnAscolta) btnAscolta.textContent = "🔊 Ascolta";
    }
    inRiproduzione = !inRiproduzione;
    btnPlay.textContent = inRiproduzione ? "⏸️ Pausa" : "▶️ Riprendi";
    messaggioGuida.style.display = "none";
    ultimoTimestamp = performance.now();
    if (inRiproduzione) {
        preparaPassoCorrente();
        requestAnimationFrame(cicloAnimazione);
    }
});

if (btnAscolta) {
    btnAscolta.addEventListener('click', () => {
        if (inRiproduzione && !modalitaAscolto) {
            inRiproduzione = false;
            btnPlay.textContent = "▶️ Avvia";
        }

        if (indicePassoCorrente >= passiSpartito.length - 1 && !modalitaAscolto) {
            vaiAlPasso(0);
            tempoCorrente = 0;
        }

        modalitaAscolto = !modalitaAscolto;
        inRiproduzione = modalitaAscolto;
        btnAscolta.textContent = modalitaAscolto ? "⏹️ Ferma Ascolto" : "🔊 Ascolta";
        btnPlay.textContent = "▶️ Avvia";
        messaggioGuida.style.display = "none";

        if (modalitaAscolto) {
            pulisciTastiSuggeriti();
            noteInAttesa = Array.of();
            ultimoTimestamp = performance.now();
            testoStato.textContent = "Ascolto melodia in corso...";
            requestAnimationFrame(cicloAnimazione);
        } else {
            testoStato.textContent = "Ascolto interrotto.";
            preparaPassoCorrente();
            disegnaCascata();
        }
    });
}

btnReset.addEventListener('click', () => {
    inRiproduzione = false;
    modalitaAscolto = false;
    btnPlay.textContent = "▶️ Avvia";
    if (btnAscolta) btnAscolta.textContent = "🔊 Ascolta";
    messaggioGuida.style.display = "block";
    areaSpartito.scrollLeft = 0;
    vaiAlPasso(0);
    tempoCorrente = 0;
    disegnaCascata();
});
function cicloAnimazione(timestamp) {
    if (!inRiproduzione) return;
    const fattoreVelocita = bpmAttuale / 100;
    const deltaSecondi = ((timestamp - ultimoTimestamp) / 1000) * fattoreVelocita;
    ultimoTimestamp = timestamp;

    const passoAttuale = passiSpartito.at(indicePassoCorrente);

    if (modalitaAscolto) {
        tempoCorrente += deltaSecondi;

        if (passoAttuale && tempoCorrente >= passoAttuale.tempoInizio) {
            passoAttuale.note.forEach(nota => {
                if (!nota.suonata) {
                    nota.suonata = true;
                    suonaNotaSintetica(nota.midi, Math.min(0.8, nota.durata));
                    if (mappaTasti[nota.midi]) {
                        mappaTasti[nota.midi].classList.add('premuto');
                        setTimeout(() => {
                            if (mappaTasti[nota.midi]) mappaTasti[nota.midi].classList.remove('premuto');
                        }, Math.min(500, nota.durata * 700));
                    }
                }
            });

            if (indicePassoCorrente < passiSpartito.length - 1) {
                indicePassoCorrente++;
                osmd.cursor.next();
                centraCursoreOrizzontalmente();
            } else {
                setTimeout(() => {
                    inRiproduzione = false;
                    modalitaAscolto = false;
                    if (btnAscolta) btnAscolta.textContent = "🔊 Ascolta";
                    testoStato.textContent = "Ascolto terminato!";
                }, 600);
            }
        }
    } else {
        if (!passoAttuale || tempoCorrente < passoAttuale.tempoInizio) {
            tempoCorrente += deltaSecondi;
            if (passoAttuale && tempoCorrente >= passoAttuale.tempoInizio) {
                tempoCorrente = passoAttuale.tempoInizio;
                preparaPassoCorrente();
            }
        }
    }

    disegnaCascata();
    requestAnimationFrame(cicloAnimazione);
}

function pulisciTastiSuggeriti() {
    Object.values(mappaTasti).forEach(t => {
        t.classList.remove('suggerito-D', 'suggerito-S');
    });
}

function disegnaCascata() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const velocitaPixelAlSecondo = 175;
    const rectCanvas = canvas.getBoundingClientRect();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
    ctx.lineWidth = 1;
    Object.values(mappaTasti).forEach(tasto => {
        if (tasto.classList.contains('tasto-bianco')) {
            const x = tasto.getBoundingClientRect().left - rectCanvas.left;
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
        }
    });

    passiSpartito.forEach((passo, idx) => {
        if (idx < indicePassoCorrente) return;

        const distanzaInSecondi = passo.tempoInizio - tempoCorrente;
        const yFondo = canvas.height - (distanzaInSecondi * velocitaPixelAlSecondo);

        passo.note.forEach(nota => {
            if (nota.suonata) return;

            const altezzaBlocco = Math.max(18, nota.durata * velocitaPixelAlSecondo);
            const yCima = yFondo - altezzaBlocco;
            const manoAttiva = (modalitaMani === 'ENTRAMBE' || modalitaMani === nota.mano);

            if (yFondo > 0 && yCima < canvas.height) {
                const tastoTarget = mappaTasti[nota.midi];
                if (tastoTarget) {
                    const rectTasto = tastoTarget.getBoundingClientRect();
                    const x = rectTasto.left - rectCanvas.left + 2;
                    const larghezza = rectTasto.width - 4;

                    if (!manoAttiva) {
                        ctx.fillStyle = "rgba(166, 173, 200, 0.25)";
                    } else if (!modalitaAscolto && idx === indicePassoCorrente && tempoCorrente >= passo.tempoInizio - 0.05) {
                        ctx.fillStyle = "#f9e2af";
                    } else {
                        ctx.fillStyle = nota.mano === 'D' ? "#22c55e" : "#f97316";
                    }

                    const yDisegno = Math.min(yCima, canvas.height - altezzaBlocco);
                    ctx.beginPath();
                    ctx.roundRect(x, yDisegno, larghezza, altezzaBlocco, 6);
                    ctx.fill();

                    if (nota.dito && manoAttiva) {
                        ctx.fillStyle = "#0f172a";
                        ctx.font = "bold 13px sans-serif";
                        ctx.textAlign = "center";
                        ctx.textBaseline = "middle";
                        ctx.fillText(nota.dito, x + larghezza / 2, yDisegno + altezzaBlocco / 2);
                    }
                }
            }
        });
    });

    Object.entries(mappaTasti).forEach(([midiKey, tasto]) => {
        if (!tastiErroreAttivi[midiKey]) {
            tasto.style.backgroundColor = "";
        }
        const vecchioNum = tasto.querySelector(".num-dito-tasto");
        if (vecchioNum) vecchioNum.remove();
    });

    const passoAttuale = passiSpartito[indicePassoCorrente];
    if (passoAttuale && !modalitaAscolto) {
        passoAttuale.note.forEach(nota => {
            const manoAttiva = (modalitaMani === 'ENTRAMBE' || modalitaMani === nota.mano);
            if (!manoAttiva || nota.suonata) return;
            const tasto = mappaTasti[nota.midi];
            if (!tasto || tastiErroreAttivi[nota.midi]) return;

            tasto.style.backgroundColor = nota.mano === 'D' ? "#22c55e" : "#f97316";

            if (nota.dito) {
                const badge = document.createElement("span");
                badge.className = "num-dito-tasto";
                badge.textContent = nota.dito;
                badge.style.cssText = "position:absolute;bottom:8px;left:50%;transform:translateX(-50%);background:rgba(255,255,255,0.9);color:#0f172a;font-weight:bold;font-size:13px;padding:1px 5px;border-radius:4px;pointer-events:none;";
                tasto.appendChild(badge);
            }
        });
    }
}
// 6. GESTIONE NOTE PREMUTE, SUONO ERRORE, MIDI E MICROFONO
function suonaErrore() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, audioCtx.currentTime);
    osc.frequency.linearRampToValueAtTime(75, audioCtx.currentTime + 0.22);
    gain.gain.setValueAtTime(0.22, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.25);
}

function mostraErroreSulTasto(midi) {
    suonaErrore();
    const tasto = mappaTasti[midi];
    if (!tasto) return;

    tastiErroreAttivi[midi] = true;
    tasto.style.backgroundColor = '#ef4444';
    setTimeout(() => {
        delete tastiErroreAttivi[midi];
        tasto.style.backgroundColor = '';
        disegnaCascata();
    }, 400);
}

function gestisciNotaPremuta(midi) {
    if (modalitaAscolto) return;

    const passoAttuale = passiSpartito.at(indicePassoCorrente);
    const notaRaggiungibile = passoAttuale && (tempoCorrente >= passoAttuale.tempoInizio - 0.35);

    if (passoAttuale && noteInAttesa.length > 0 && notaRaggiungibile) {
        const notaTrovata = noteInAttesa.find(n => n.midi === midi && !n.suonata);

        if (notaTrovata) {
            if (mappaTasti[midi]) {
                mappaTasti[midi].style.backgroundColor = '';
                mappaTasti[midi].classList.add('premuto');
                mappaTasti[midi].classList.remove('suggerito-D', 'suggerito-S');
            }
            notaTrovata.suonata = true;
            noteInAttesa = noteInAttesa.filter(n => n !== notaTrovata);

            if (noteInAttesa.length === 0) {
                if (indicePassoCorrente < passiSpartito.length - 1) {
                    indicePassoCorrente++;
                    osmd.cursor.next();
                    centraCursoreOrizzontalmente();
                    preparaPassoCorrente();
                } else {
                    inRiproduzione = false;
                    btnPlay.textContent = "▶️ Avvia";
                    testoStato.textContent = "Brano completato! Ottimo lavoro!";
                }
            }
            disegnaCascata();
        } else {
            mostraErroreSulTasto(midi);
        }
    } else {
        if (inRiproduzione && passoAttuale && noteInAttesa.length > 0) {
            const faParteDelPasso = noteInAttesa.some(n => n.midi === midi);
            if (!faParteDelPasso) {
                mostraErroreSulTasto(midi);
                return;
            }
        }
        if (mappaTasti[midi]) {
            mappaTasti[midi].classList.add('premuto');
        }
    }
}

function gestisciNotaRilasciata(midi) {
    if (mappaTasti[midi]) {
        mappaTasti[midi].classList.remove('premuto');
    }
}

function spegniMicrofonoSeAttivo() {
    if (ascoltoMicAttivo) {
        ascoltoMicAttivo = false;
        if (window.streamMicCorrente) {
            window.streamMicCorrente.getTracks().forEach(t => t.stop());
            window.streamMicCorrente = null;
        }
        if (ultimaNotaMic) {
            gestisciNotaRilasciata(ultimaNotaMic);
            ultimaNotaMic = null;
        }
        btnMic.classList.remove("attivo");
    }
}

btnMidi.addEventListener('click', async () => {
    if (!navigator.requestMIDIAccess) {
        testoStato.textContent = "Il tuo browser non supporta il MIDI. Usa Chrome o Edge.";
        return;
    }

    spegniMicrofonoSeAttivo();

    try {
        const midiAccess = await navigator.requestMIDIAccess();
        const inputs = Array.from(midiAccess.inputs.values());

        if (inputs.length === 0) {
            testoStato.textContent = "Nessuna tastiera rilevata. Controlla il cavo USB.";
            return;
        }

        inputs.forEach(input => {
            input.onmidimessage = gestisciMessaggioMidi;
        });

        btnMidi.classList.add('attivo');
        testoStato.textContent = "Collegato a: " + inputs.at(0).name;
    } catch (errore) {
        testoStato.textContent = "Errore collegamento MIDI: " + errore.message;
    }
});

let ultimaNotaMidiTime = {};

function gestisciMessaggioMidi(messaggio) {
    if (!messaggio.data || messaggio.data.length < 3) return;
    const status = messaggio.data.at(0);
    if (status >= 240) return;

    const comando = status & 0xf0;
    const notaMidi = messaggio.data.at(1);
    const velocita = messaggio.data.at(2);

    if (notaMidi < 21 || notaMidi > 108) return;

    if (comando === 144 && velocita > 0) {
        const ora = performance.now();
        if (ultimaNotaMidiTime[notaMidi] && (ora - ultimaNotaMidiTime[notaMidi]) < 45) return;
        ultimaNotaMidiTime[notaMidi] = ora;

        gestisciNotaPremuta(notaMidi);
    } else if (comando === 128 || (comando === 144 && velocita === 0)) {
        gestisciNotaRilasciata(notaMidi);
    }
}
let ascoltoMicAttivo = false;
let ultimaNotaMic = null;
let notaCandidataMic = null;
let conteggioStabilitaMic = 0;
let ultimoRmsMic = 0;
let ultimoTempoNotaMic = 0;

btnMic.addEventListener('click', async () => {
    if (ascoltoMicAttivo) {
        spegniMicrofonoSeAttivo();
        testoStato.textContent = "Microfono disattivato.";
        return;
    }

    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false
            }
        });
        window.streamMicCorrente = stream;
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === "suspended") await audioCtx.resume();

        const sorgente = audioCtx.createMediaStreamSource(stream);

        const filtroPassaBasso = audioCtx.createBiquadFilter();
        filtroPassaBasso.type = 'lowpass';
        filtroPassaBasso.frequency.setValueAtTime(1500, audioCtx.currentTime);
        filtroPassaBasso.Q.setValueAtTime(0.7, audioCtx.currentTime);

        const analizzatore = audioCtx.createAnalyser();
        analizzatore.fftSize = 4096;

        sorgente.connect(filtroPassaBasso);
        filtroPassaBasso.connect(analizzatore);

        ascoltoMicAttivo = true;
        notaCandidataMic = null;
        conteggioStabilitaMic = 0;
        ultimoRmsMic = 0;
        btnMic.classList.add('attivo');
        testoStato.textContent = "Microfono attivo: suona una nota sul piano!";

        const nomiNote = Array.of('Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si');
        const buffer = new Float32Array(analizzatore.fftSize);

        function analizzaSuono() {
            if (!ascoltoMicAttivo) return;
            analizzatore.getFloatTimeDomainData(buffer);
            const risultato = rilevaFrequenzaEVolume(buffer, audioCtx.sampleRate);

            if (risultato.frequenza !== -1) {
                const midiEsatto = 12 * (Math.log(risultato.frequenza / 440) / Math.log(2)) + 69;
                let notaMidi = Math.round(midiEsatto);

                // Se il pianoforte acustico è leggermente calante/crescente (entro 0.65 semitoni dalla nota attesa), allinea alla nota attesa
                if (typeof noteInAttesa !== 'undefined' && noteInAttesa.length > 0) {
                    const vicinaAttesa = noteInAttesa.find(n => !n.suonata && Math.abs(midiEsatto - n.midi) <= 0.65);
                    if (vicinaAttesa) {
                        notaMidi = vicinaAttesa.midi;
                    }
                }

                // Rileva se c'è stato un nuovo colpo sul tasto (aumento improvviso di volume rispetto alla coda sonora)
                const nuovoAttacco = (risultato.rms > ultimoRmsMic * 1.45) && (risultato.rms > 0.012);
                if (nuovoAttacco) {
                    ultimaNotaMic = null;
                    conteggioStabilitaMic = 0;
                }

                if (notaMidi >= 21 && notaMidi <= 108) {
                    if (notaMidi === notaCandidataMic) {
                        conteggioStabilitaMic++;
                        const ora = performance.now();
                        if (conteggioStabilitaMic >= 2 && (notaMidi !== ultimaNotaMic || (nuovoAttacco && ora - ultimoTempoNotaMic > 180))) {
                            const nomeNota = nomiNote[notaMidi % 12] + (Math.floor(notaMidi / 12) - 1);
                            testoStato.textContent = "🎤 Sento: " + nomeNota;
                            if (ultimaNotaMic) gestisciNotaRilasciata(ultimaNotaMic);
                            gestisciNotaPremuta(notaMidi);
                            ultimaNotaMic = notaMidi;
                            ultimoTempoNotaMic = ora;
                        }
                    } else {
                        notaCandidataMic = notaMidi;
                        conteggioStabilitaMic = 1;
                    }
                }
            } else {
                notaCandidataMic = null;
                conteggioStabilitaMic = 0;
                if (ultimaNotaMic) {
                    gestisciNotaRilasciata(ultimaNotaMic);
                    ultimaNotaMic = null;
                }
            }

            ultimoRmsMic = risultato.rms;
            requestAnimationFrame(analizzaSuono);
        }

        analizzaSuono();
    } catch (errore) {
        testoStato.textContent = "Permesso microfono negato o non disponibile.";
    }
});

function rilevaFrequenzaEVolume(buffer, sampleRate) {
    let rms = 0;
    for (let i = 0; i < buffer.length; i++) {
        const valore = buffer.at(i);
        rms += valore * valore;
    }
    rms = Math.sqrt(rms / buffer.length);
    if (rms < 0.008) return { frequenza: -1, rms: rms };

    let r1 = 0, r2 = buffer.length - 1, soglia = 0.2;
    for (let i = 0; i < buffer.length / 2; i++) {
        if (Math.abs(buffer.at(i)) < soglia) { r1 = i; break; }
    }
    for (let i = 1; i < buffer.length / 2; i++) {
        if (Math.abs(buffer.at(buffer.length - i)) < soglia) { r2 = buffer.length - i; break; }
    }

    const bufTagliato = buffer.slice(r1, r2);
    if (bufTagliato.length < 32) return { frequenza: -1, rms: rms };

    const c = new Array(bufTagliato.length).fill(0);
    for (let i = 0; i < bufTagliato.length; i++) {
        for (let j = 0; j < bufTagliato.length - i; j++) {
            c[i] = c[i] + bufTagliato.at(j) * bufTagliato.at(j + i);
        }
    }

    let d = 0;
    while (c[d] > c[d + 1]) d++;
    let maxval = -1, maxpos = -1;
    for (let i = d; i < bufTagliato.length; i++) {
        if (c[i] > maxval) { maxval = c[i]; maxpos = i; }
    }
    if (maxpos <= 0) return { frequenza: -1, rms: rms };

    const periodoOttavaInferiore = maxpos * 2;
    if (periodoOttavaInferiore < c.length && c[periodoOttavaInferiore] > maxval * 0.72) {
        maxpos = periodoOttavaInferiore;
    }

    return { frequenza: sampleRate / maxpos, rms: rms };
}

// Avvio iniziale
creaTastiera();
adattaDimensioniCanvas();
inizializzaOSMD();

function suonaClickMetronomo(accento) {
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accento ? 1000 : 750, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.25, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.06);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.06);
}

function aggiornaMetronomo() {
    if (timerMetronomo) clearInterval(timerMetronomo);
    if (!metronomoAttivo) return;
    const intervalloMs = (60 / bpmAttuale) * 1000;
    battitoMetronomo = 0;
    suonaClickMetronomo(true);
    timerMetronomo = setInterval(() => {
        battitoMetronomo = (battitoMetronomo + 1) % 4;
        suonaClickMetronomo(battitoMetronomo === 0);
    }, intervalloMs);
}

async function applicaNuovoSpartito(xmlTesto) {
    if (typeof caricaSpartitoInOSMD === 'function') {
        await caricaSpartitoInOSMD(xmlTesto);
    } else if (typeof osmd !== 'undefined' && osmd) {
        await osmd.load(xmlTesto);
        osmd.render();
    }
}

const selectBrano = document.getElementById('selectBranoPronto');
const btnEliminaBrano = document.getElementById('btnEliminaBrano');

function getBraniBaseVisibili() {
    if (typeof libreriaBrani === 'undefined') return [];
    const nascosti = JSON.parse(localStorage.getItem('pianoTutorBaseNascosti') || '[]');
    return Object.keys(libreriaBrani).filter(titolo => !nascosti.includes(titolo));
}

function aggiornaStatoCestino() {
    if (!btnEliminaBrano || !selectBrano) return;
    btnEliminaBrano.style.display = selectBrano.options.length > 1 ? 'inline-block' : 'none';
}

if (btnEliminaBrano) {
    btnEliminaBrano.addEventListener('click', async () => {
        const val = selectBrano.value;
        if (val.startsWith('RECENTE_')) {
            const idx = parseInt(val.replace('RECENTE_', ''), 10);
            const recenti = JSON.parse(localStorage.getItem('pianoTutorRecenti') || '[]');
            recenti.splice(idx, 1);
            localStorage.setItem('pianoTutorRecenti', JSON.stringify(recenti));
        } else {
            const nascosti = JSON.parse(localStorage.getItem('pianoTutorBaseNascosti') || '[]');
            if (!nascosti.includes(val)) nascosti.push(val);
            localStorage.setItem('pianoTutorBaseNascosti', JSON.stringify(nascosti));
        }

        aggiornaMenuRecenti();

        if (selectBrano.options.length > 0) {
            const nuovoVal = selectBrano.options.value;
            selectBrano.value = nuovoVal;
            if (nuovoVal.startsWith('RECENTE_')) {
                const recenti = JSON.parse(localStorage.getItem('pianoTutorRecenti') || '[]');
                if (recenti) await applicaNuovoSpartito(recenti.xml);
            } else if (typeof libreriaBrani !== 'undefined' && libreriaBrani[nuovoVal]) {
                await applicaNuovoSpartito(libreriaBrani[nuovoVal]);
            }
        }
    });
}

function aggiornaMenuRecenti() {
    if (!selectBrano) return;
    const recenti = JSON.parse(localStorage.getItem('pianoTutorRecenti') || '[]');
    const baseVisibili = getBraniBaseVisibili();
    selectBrano.innerHTML = '';

    baseVisibili.forEach(titolo => {
        const opt = document.createElement('option');
        opt.value = titolo;
        opt.textContent = '🎵 ' + titolo;
        selectBrano.appendChild(opt);
    });

    recenti.forEach((brano, idx) => {
        const opt = document.createElement('option');
        opt.value = 'RECENTE_' + idx;
        opt.textContent = '⭐ ' + brano.nome;
        selectBrano.appendChild(opt);
    });
    aggiornaStatoCestino();
}

if (selectBrano) {
    aggiornaMenuRecenti();
    selectBrano.addEventListener('change', async (e) => {
        const val = e.target.value;
        aggiornaStatoCestino();
        const mappaVecchi = {
            perElisa: "Per Elisa - L. van Beethoven",
            innoAllaGioia: "Inno alla Gioia - L. van Beethoven",
            minuettoBach: "Minuetto in Sol Maggiore - J.S. Bach"
        };
        if (val.startsWith('RECENTE_')) {
            const idx = parseInt(val.replace('RECENTE_', ''), 10);
            const recenti = JSON.parse(localStorage.getItem('pianoTutorRecenti') || '[]');
            if (recenti[idx]) await applicaNuovoSpartito(recenti[idx].xml);
        } else if (typeof libreriaBrani !== 'undefined') {
            const chiave = mappaVecchi[val] || val;
            if (libreriaBrani[chiave]) await applicaNuovoSpartito(libreriaBrani[chiave]);
        }
    });
     if (selectBrano.options.length > 0 && selectBrano.value.startsWith('RECENTE_')) {
        setTimeout(() => selectBrano.dispatchEvent(new Event('change')), 600);
    }   
}

const inputFileSpartito = document.getElementById('input-spartito');
if (inputFileSpartito) {
    inputFileSpartito.addEventListener('change', (e) => {
        const file = e.target.files.item(0);
        if (!file) return;
        const nomePulito = file.name.replace(/\.(xml|musicxml|mxl)$/i, '');
        const isMxl = /\.mxl$/i.test(file.name);
        const reader = new FileReader();

        reader.onload = (ev) => {
            const contenuto = ev.target.result;
            const valido = (typeof contenuto === 'string') && (
                contenuto.includes('<score-partwise') ||
                contenuto.includes('<score-timewise') ||
                contenuto.startsWith('data:')
            );
            if (valido) {
                try {
                    let recenti = JSON.parse(localStorage.getItem('pianoTutorRecenti') || '[]');
                    recenti = recenti.filter(r => r.nome !== nomePulito);
                    recenti.unshift({ nome: nomePulito, xml: contenuto });
                    if (recenti.length > 30) recenti = recenti.slice(0, 30);
                    localStorage.setItem('pianoTutorRecenti', JSON.stringify(recenti));
                    aggiornaMenuRecenti();
                    if (selectBrano) selectBrano.value = 'RECENTE_0';
                } catch (err) {
                    console.warn('File troppo grande per la memoria rapida del browser');
                }
            }
        };

        if (isMxl) {
            reader.readAsDataURL(file);
        } else {
            reader.readAsText(file);
        }
    });
}

const sliderVelocita = document.getElementById('sliderVelocita');
const testoBpm = document.getElementById('testoBpm');
if (sliderVelocita && testoBpm) {
    sliderVelocita.addEventListener('input', (e) => {
        bpmAttuale = parseInt(e.target.value, 10);
        testoBpm.textContent = bpmAttuale + ' BPM';
        if (metronomoAttivo) aggiornaMetronomo();
    });
}

const btnMetronomo = document.getElementById('btnMetronomo');
if (btnMetronomo) {
    btnMetronomo.addEventListener('click', () => {
        metronomoAttivo = !metronomoAttivo;
        btnMetronomo.textContent = metronomoAttivo ? '🥁 Metro: ON' : '🥁 Metro: OFF';
        btnMetronomo.style.background = metronomoAttivo ? '#0284c7' : '';
        aggiornaMetronomo();
    });
}

const URL_API_PIANO = "https://" + "granata" + ".pythonanywhere.com" + "/api/piano-auth";
let modalitaRegistrazione = false;

const schermataLogin = document.getElementById("schermata-login");
const campoNome = document.getElementById("campo-nome");
const btnInviaAuth = document.getElementById("btn-invia-auth");
const linkSwitchAuth = document.getElementById("link-switch-auth");
const testoSwitchAuth = document.getElementById("testo-switch-auth");
const msgAuth = document.getElementById("msg-auth");
const btnAdmin = document.getElementById("btn-pannello-admin");
const btnLogout = document.getElementById("btn-logout-piano");

if (linkSwitchAuth) {
    linkSwitchAuth.addEventListener("click", (e) => {
        e.preventDefault();
        modalitaRegistrazione = !modalitaRegistrazione;
        campoNome.style.display = modalitaRegistrazione ? "block" : "none";
        btnInviaAuth.textContent = modalitaRegistrazione ? "Crea Account" : "Accedi";
        testoSwitchAuth.textContent = modalitaRegistrazione ? "Hai già un account?" : "Non hai un account?";
        linkSwitchAuth.textContent = modalitaRegistrazione ? "Accedi" : "Registrati";
        msgAuth.textContent = "";
    });
}

async function controllaSessioneUtente() {
    const salvato = JSON.parse(localStorage.getItem("pianoTutorUtente") || "null");
    if (!salvato || !salvato.email) return;
    try {
        const res = await fetch(URL_API_PIANO, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ azione: "verifica", email: salvato.email })
        });
        const data = await res.json();
        if (data.ok) {
            schermataLogin.style.display = "none";
            if (data.is_admin && btnAdmin) btnAdmin.style.display = "inline-block";
        } else {
            localStorage.removeItem("pianoTutorUtente");
        }
    } catch (err) {
        console.warn("Verifica server non riuscita:", err);
    }
}

if (btnInviaAuth) {
    btnInviaAuth.addEventListener("click", async () => {
        msgAuth.textContent = "Connessione in corso...";
        const payload = {
            azione: modalitaRegistrazione ? "registra" : "login",
            nome: document.getElementById("auth-nome").value,
            email: document.getElementById("auth-email").value,
            password: document.getElementById("auth-password").value
        };
        try {
            const res = await fetch(URL_API_PIANO, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.ok) {
                localStorage.setItem("pianoTutorUtente", JSON.stringify({ email: data.email, nome: data.nome }));
                schermataLogin.style.display = "none";
                if (data.is_admin && btnAdmin) btnAdmin.style.display = "inline-block";
            } else {
                msgAuth.textContent = data.errore || "Errore di accesso.";
            }
        } catch (err) {
            msgAuth.textContent = "Impossibile contattare il server.";
        }
    });
}

if (btnLogout) {
    btnLogout.addEventListener("click", () => {
        localStorage.removeItem("pianoTutorUtente");
        location.reload();
    });
}

controllaSessioneUtente();

// === SINCRONIZZAZIONE SPARTITI CLOUD (PC <-> IPAD) ===
(function () {
    const API_BASE = "https://" + "granata" + ".pythonanywhere.com" + "/api";

    function getEmailUtente() {
        try {
            const u = JSON.parse(localStorage.getItem("pianoTutorUtente") || "null");
            return u && u.email ? u.email.trim().toLowerCase() : "";
        } catch (e) {
            return "";
        }
    }

    async function scaricaSpartitiCloud() {
        const email = getEmailUtente();
        if (!email) return;
        try {
            const res = await fetch(API_BASE + "/piano-spartiti", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email })
            });
            const dati = await res.json();
            if (dati.ok && Array.isArray(dati.spartiti)) {
                const lista = dati.spartiti.map(s => ({ id: s.id, nome: s.titolo, xml: s.contenuto }));
                localStorage.setItem("pianoTutorRecenti", JSON.stringify(lista));
                if (typeof aggiornaMenuRecenti === "function") aggiornaMenuRecenti();
            }
        } catch (e) {
            console.warn("Errore sync cloud:", e);
        }
    }

    async function salvaSpartitoSulCloud(titolo, xmlTesto) {
        const email = getEmailUtente();
        if (!email || !titolo || !xmlTesto) return;
        try {
            await fetch(API_BASE + "/piano-salva-spartito", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, titolo, contenuto: xmlTesto })
            });
        } catch (e) {
            console.warn("Errore salvataggio cloud:", e);
        }
    }

    const inputFile = document.getElementById("input-spartito");
    if (inputFile) {
        inputFile.addEventListener("change", (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const nomePulito = file.name.replace(/\.(xml|musicxml|mxl)$/i, "");
            setTimeout(async () => {
                const recenti = JSON.parse(localStorage.getItem("pianoTutorRecenti") || "[]");
                const trovato = recenti.find(r => r && r.nome === nomePulito);
                if (trovato && trovato.xml) {
                    await salvaSpartitoSulCloud(trovato.nome, trovato.xml);
                    await scaricaSpartitiCloud();
                }
            }, 800);
        });
    }

    const btnElimina = document.getElementById("btnEliminaBrano");
    if (btnElimina) {
        btnElimina.addEventListener("click", async () => {
            const email = getEmailUtente();
            const sel = document.getElementById("selectBranoPronto");
            if (!email || !sel) return;
            const val = sel.value;
            if (val && val.startsWith("RECENTE_")) {
                const idx = parseInt(val.replace("RECENTE_", ""), 10);
                const recenti = JSON.parse(localStorage.getItem("pianoTutorRecenti") || "[]");
                if (recenti[idx] && recenti[idx].id) {
                    await fetch(API_BASE + "/piano-elimina-spartito", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ email, id: recenti[idx].id })
                    });
                }
            }
        }, true);
    }

    window.addEventListener("load", () => {
        setTimeout(scaricaSpartitiCloud, 700);
    });
})();

 // === GUIDA INTERATTIVA CON RICERCA ===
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
            titolo: "📄 Caricare spartiti e Cloud PC ↔ iPad",
            parole: "spartito xml musicxml mxl carica cloud sincronizzazione elimina",
            testo: "Carica qualsiasi spartito in formato .xml, .musicxml o .mxl dal pulsante apposito. Se hai effettuato l'accesso, gli spartiti caricati su PC compariranno in automatico anche su iPad e viceversa."
        },
        {
            titolo: "📲 Installare come App a tutto schermo",
            parole: "installa app ipad safari android chrome windows mac icona",
            testo: "Su iPad (Safari): tocca Condividi -> Aggiungi alla schermata Home. Su Android (Chrome): menu ⋮ -> Installa app. Su PC Windows/Mac (Chrome/Edge): clicca l'icona di installazione a destra nella barra degli indirizzi."
        }
    ];

        function creaGuida() {
        const btnEsci = document.getElementById('btn-logout-piano');
        const refBtn = btnEsci || document.getElementById('btn-ascolta') || document.getElementById('btn-play');
        if (!refBtn || !refBtn.parentElement || document.getElementById('btn-guida')) return;

        const btnGuida = document.createElement('button');
        btnGuida.id = 'btn-guida';
        btnGuida.className = refBtn.className;
        btnGuida.textContent = "❓ Guida";
        btnGuida.title = "Apri le istruzioni e cerca funzioni";
        if (btnEsci) {
            btnEsci.insertAdjacentElement('beforebegin', btnGuida);
        } else {
            refBtn.insertAdjacentElement('afterend', btnGuida);
        }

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
                    <input id="cerca-guida" type="text" placeholder="🔍 Cerca (es. microfono, MIDI, spartito, iPad, mani)..." style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#f8fafc;font-size:14px;">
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

        btnGuida.addEventListener('click', () => {
            overlay.style.display = 'flex';
            inputCerca.value = "";
            renderizzaSchede("");
            setTimeout(() => inputCerca.focus(), 50);
        });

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

    window.addEventListener('load', () => setTimeout(creaGuida, 300));
})();
 
// === RICERCA RAPIDA BRANI NEL MENU A TENDINA ===
(function () {
    function inizializzaRicercaBrani() {
             const select = document.getElementById('selectBranoPronto');
     if (!select || !select.parentElement || document.getElementById('cerca-brano-input')) return;

     select.style.minWidth = '200px';
     select.style.maxWidth = '260px';
     select.style.color = '#f8fafc';
     select.style.backgroundColor = '#0f172a';

     const inputFiltro = document.createElement('input');
     inputFiltro.id = 'cerca-brano-input';
     inputFiltro.type = 'search';
     inputFiltro.placeholder = '🔍 Cerca...';
     inputFiltro.title = 'Filtra i brani nella lista';
     inputFiltro.style.cssText = 'padding:5px 8px;border-radius:6px;border:1px solid #475569;background:#0f172a;color:#f8fafc;font-size:13px;width:105px;margin-right:4px;';

        select.insertAdjacentElement('beforebegin', inputFiltro);

        function applicaFiltroBrani() {
            const q = inputFiltro.value.toLowerCase().trim();
            let primaCorrispondenza = null;
            let conteggioVisibili = 0;

            Array.from(select.options).forEach(opt => {
                const match = !q || opt.textContent.toLowerCase().includes(q);
                opt.hidden = !match;
                if (match) {
                    conteggioVisibili++;
                    if (!primaCorrispondenza) primaCorrispondenza = opt;
                }
            });

            if (primaCorrispondenza && select.selectedOptions[0]?.hidden) {
                select.value = primaCorrispondenza.value;
            }
        }

        inputFiltro.addEventListener('input', applicaFiltroBrani);

        inputFiltro.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                applicaFiltroBrani();
                select.dispatchEvent(new Event('change'));
            }
        });

        // Se si apre il menu o cambia la lista (es. sync cloud), mantiene il filtro attivo
        select.addEventListener('focus', applicaFiltroBrani);
    }

    window.addEventListener('load', () => setTimeout(inizializzaRicercaBrani, 400));
})();
// === OCCHIOLINO MOSTRA/NASCONDI PASSWORD ===
(function () {
    function aggiungiOcchiolinoPassword() {
        const inputPass = document.getElementById('auth-password');
        if (!inputPass || !inputPass.parentElement || document.getElementById('btn-occhio-pass')) return;

        const wrapper = document.createElement('div');
        wrapper.style.cssText = 'position:relative;display:flex;align-items:center;width:100%;';
        inputPass.parentElement.insertBefore(wrapper, inputPass);
        wrapper.appendChild(inputPass);

        inputPass.style.paddingRight = '38px';

        const btnOcchio = document.createElement('button');
        btnOcchio.id = 'btn-occhio-pass';
        btnOcchio.type = 'button';
       btnOcchio.textContent = '🙈';
        btnOcchio.title = 'Mostra o nascondi password';
        btnOcchio.style.cssText = 'position:absolute;right:8px;background:transparent;border:none;cursor:pointer;font-size:17px;padding:4px;line-height:1;';

        btnOcchio.addEventListener('click', () => {
            const visibile = inputPass.type === 'text';
            inputPass.type = visibile ? 'password' : 'text';
            btnOcchio.textContent = visibile ? '🙈' : '🐵';
        });

        wrapper.appendChild(btnOcchio);
    }

    window.addEventListener('load', () => setTimeout(aggiungiOcchiolinoPassword, 200));
})();
// === PANNELLO ADMIN INTERNO (SENZA NUOVE FINESTRE O BARRE BIANCHE) ===
(function () {
     function collegaAdminInterno() {
     const btnUtenti = document.getElementById('btn-pannello-admin') || Array.from(document.querySelectorAll('button, a')).find(el => el.textContent && el.textContent.includes('Utenti'));
     if (!btnUtenti || btnUtenti.dataset.modalePronta) return;
     btnUtenti.dataset.modalePronta = "1";
     btnUtenti.removeAttribute('onclick');
     btnUtenti.onclick = null;

        const urlAdmin = "https://" + "granata" + ".pythonanywhere.com" + "/piano-admin";

        btnUtenti.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopImmediatePropagation();

            let overlay = document.getElementById('modale-admin-interna');
            if (!overlay) {
                overlay = document.createElement('div');
                overlay.id = 'modale-admin-interna';
                overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.88);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;';
                overlay.innerHTML = `
                    <div style="background:#0f172a;width:100%;max-width:900px;height:88vh;border-radius:14px;border:1px solid #334155;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.6);">
                        <div style="padding:12px 18px;background:#1e293b;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #334155;">
                            <strong style="color:white;font-size:16px;">👑 Gestione Utenti Piano Tutor</strong>
                            <button id="chiudi-modale-admin" type="button" style="background:#ef4444;color:white;border:none;border-radius:8px;padding:7px 14px;font-weight:bold;cursor:pointer;">✕ Chiudi e Torna a Piano Tutor</button>
                        </div>
                        <iframe id="iframe-admin-piano" src="${urlAdmin}" style="flex:1;width:100%;border:none;background:#0f172a;"></iframe>
                    </div>
                `;
                document.body.appendChild(overlay);

                overlay.querySelector('#chiudi-modale-admin').addEventListener('click', () => {
                    overlay.style.display = 'none';
                });
                overlay.addEventListener('click', (ev) => {
                    if (ev.target === overlay) overlay.style.display = 'none';
                });
            } else {
                overlay.querySelector('#iframe-admin-piano').src = urlAdmin;
                overlay.style.display = 'flex';
            }
        }, true);
    }

    window.addEventListener('load', () => setTimeout(collegaAdminInterno, 300));
})();

// === PULSANTE RIPRISTINA BRANI BASE ===
(function () {
    function creaTastoRipristinaBase() {
        const btnCestino = document.getElementById('btnEliminaBrano');
        if (!btnCestino || !btnCestino.parentElement || document.getElementById('btn-ripristina-base')) return;

        const btnRipristina = document.createElement('button');
        btnRipristina.id = 'btn-ripristina-base';
        btnRipristina.type = 'button';
        btnRipristina.textContent = '↺ Brani base';
        btnRipristina.title = 'Mostra di nuovo i brani base predefiniti';
        btnRipristina.style.cssText = 'padding:5px 9px;border-radius:6px;border:1px solid #475569;background:#1e293b;color:#38bdf8;font-size:12px;font-weight:bold;cursor:pointer;margin-left:4px;';

        function aggiornaVisibilita() {
            const nascosti = JSON.parse(localStorage.getItem('pianoTutorBaseNascosti') || '[]');
            btnRipristina.style.display = nascosti.length > 0 ? 'inline-block' : 'none';
        }

        btnRipristina.addEventListener('click', () => {
            localStorage.removeItem('pianoTutorBaseNascosti');
            if (typeof aggiornaMenuRecenti === 'function') aggiornaMenuRecenti();
            aggiornaVisibilita();
        });

        btnCestino.addEventListener('click', () => setTimeout(aggiornaVisibilita, 100));
        btnCestino.insertAdjacentElement('afterend', btnRipristina);
        aggiornaVisibilita();
    }

    window.addEventListener('load', () => setTimeout(creaTastoRipristinaBase, 500));
})();

// === SINCRONIZZAZIONE CLOUD, SEPARAZIONE ACCOUNT E ULTIMO BRANO ===
(function () {
    const API_BASE = "https://" + "granata" + ".pythonanywhere.com";
    let ultimaEmailSincronizzata = "";

    function getEmailAttiva() {
        const diretto = localStorage.getItem('pianoTutorEmail') || sessionStorage.getItem('pianoTutorEmail');
        if (diretto && diretto.includes('@')) return diretto.trim().toLowerCase();

        for (const storage of [localStorage, sessionStorage]) {
            for (let i = 0; i < storage.length; i++) {
                const k = storage.key(i);
                if (!k || k.startsWith('pianoTutorRecenti') || k.startsWith('pianoTutorUltimo')) continue;
                const val = storage.getItem(k) || '';
                const match = val.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
                if (match) return match.trim().toLowerCase();
            }
        }
        return '';
    }

    function chiaveRecenti(email) {
        return email ? ('pianoTutorRecenti_' + email) : 'pianoTutorRecenti_ospite';
    }

    function chiaveUltimoBrano(email) {
        return email ? ('pianoTutorUltimoBrano_' + email) : 'pianoTutorUltimoBrano_ospite';
    }

    async function scaricaSpartitiDalCloud(email) {
        if (!email) return;
        try {
            const res = await fetch(API_BASE + "/api/piano-spartiti", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: email })
            });
            const data = await res.json();
            const listaCloud = data.spartiti || [];

            if (Array.isArray(listaCloud)) {
                const formattati = listaCloud
                    .filter(s => s && (s.titolo || s.nome) && (s.contenuto || s.xml))
                    .map(s => ({
                        id: s.id,
                        nome: s.titolo || s.nome,
                        xml: s.contenuto || s.xml
                    }));

                try {
                    localStorage.setItem(chiaveRecenti(email), JSON.stringify(formattati));
                } catch (e) {
                    if (formattati.length > 0) {
                        localStorage.setItem(chiaveRecenti(email), JSON.stringify(formattati.slice(0, 5)));
                    }
                }
                localStorage.setItem('pianoTutorRecenti', localStorage.getItem(chiaveRecenti(email)) || '[]');
                if (typeof aggiornaMenuRecenti === 'function') aggiornaMenuRecenti();
                ripristinaUltimoBrano(email);
            }
        } catch (err) {
            console.warn("Errore scaricamento spartiti dal cloud:", err);
        }
    }

    function ripristinaUltimoBrano(email) {
        const sel = document.getElementById('selectBranoPronto');
        if (!sel || sel.options.length === 0) return;

        const titoloSalvato = localStorage.getItem(chiaveUltimoBrano(email));
        let opzioneTrovata = null;

        if (titoloSalvato) {
            opzioneTrovata = Array.from(sel.options).find(o => o.textContent.includes(titoloSalvato) || o.value === titoloSalvato);
        }
        if (!opzioneTrovata) {
            opzioneTrovata = Array.from(sel.options).find(o => o.value.startsWith('RECENTE_')) || sel.options[0];
        }

        if (opzioneTrovata && sel.value !== opzioneTrovata.value) {
            sel.value = opzioneTrovata.value;
            sel.dispatchEvent(new Event('change'));
        }
    }

    // Salva sul cloud anche quando si carica uno spartito dal PC (usando getEmailAttiva!)
    const inp = document.getElementById('inputSpartito');
    if (inp) {
        inp.addEventListener('change', (ev) => {
            const file = ev.target.files && ev.target.files.item(0);
            const email = getEmailAttiva();
            if (!file || !email) return;

            const nomePulito = file.name.replace(/\.(xml|musicxml|mxl)$/i, '');
            localStorage.setItem(chiaveUltimoBrano(email), nomePulito);

            const r = new FileReader();
            r.onload = async (e) => {
                const contenuto = e.target.result;
                try {
                    await fetch(API_BASE + "/api/piano-salva-spartito", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ email: email, titolo: nomePulito, contenuto: contenuto })
                    });
                    setTimeout(() => scaricaSpartitiDalCloud(email), 400);
                } catch (err) {}
            };
            if (file.name.toLowerCase().endsWith('.mxl')) r.readAsBinaryString(file);
            else r.readAsText(file);
        });
    }

    // Quando cambi brano dal menu a tendina, memorizza l'ultimo brano per questo utente
    const selMenu = document.getElementById('selectBranoPronto');
    if (selMenu) {
        selMenu.addEventListener('change', () => {
            const email = getEmailAttiva();
            const opt = selMenu.options[selMenu.selectedIndex];
            if (email && opt) {
                const nomePulito = opt.textContent.replace(/^[🎵⭐]\s*/, '').trim();
                localStorage.setItem(chiaveUltimoBrano(email), nomePulito);
            }
        });
    }

    // Quando clicchi sul cestino rosso, elimina SOLO dal tuo account (locale + Cloud)
    const btnCestino = document.getElementById('btnEliminaBrano');
    if (btnCestino) {
        btnCestino.addEventListener('click', () => {
            const email = getEmailAttiva();
            const sel = document.getElementById('selectBranoPronto');
            if (!email || !sel) return;

            const val = sel.value;
            if (val && val.startsWith('RECENTE_')) {
                const idx = parseInt(val.replace('RECENTE_', ''), 10);
                const listaAttuale = JSON.parse(localStorage.getItem(chiaveRecenti(email)) || '[]');
                const branoDaEliminare = listaAttuale[idx];

                if (branoDaEliminare && branoDaEliminare.id) {
                    fetch(API_BASE + "/api/piano-elimina-spartito", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ email: email, id: branoDaEliminare.id })
                    }).catch(() => {});
                }
            }

            setTimeout(() => {
                const aggiornata = localStorage.getItem('pianoTutorRecenti') || '[]';
                localStorage.setItem(chiaveRecenti(email), aggiornata);
            }, 150);
        }, true);
    }

    // Controlla costantemente l'utente loggato per separare al 100% i profili
    setInterval(() => {
        const emailCorrente = getEmailAttiva();
        if (!emailCorrente) {
            if (ultimaEmailSincronizzata !== "") {
                ultimaEmailSincronizzata = "";
                localStorage.setItem('pianoTutorRecenti', '[]');
                if (typeof aggiornaMenuRecenti === 'function') aggiornaMenuRecenti();
            }
            return;
        }

        if (emailCorrente !== ultimaEmailSincronizzata) {
            ultimaEmailSincronizzata = emailCorrente;
            const cacheLocale = localStorage.getItem(chiaveRecenti(emailCorrente)) || '[]';
            localStorage.setItem('pianoTutorRecenti', cacheLocale);
            if (typeof aggiornaMenuRecenti === 'function') aggiornaMenuRecenti();
            scaricaSpartitiDalCloud(emailCorrente);
        }
    }, 600);
})();

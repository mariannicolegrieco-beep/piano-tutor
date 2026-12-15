// === MOTORE DI DITEGGIATURA PIANISTICA ANATOMICA (diteggiatura.js) ===
window.calcolaDiteggiaturaBrano = function (passiSpartito) {
    if (!Array.isArray(passiSpartito) || passiSpartito.length === 0) return;

    const tastiNeri = new Set([1, 3, 6, 8, 10]);
    function isNero(midi) {
        return tastiNeri.has(((midi % 12) + 12) % 12);
    }

    const spanComodo = {
        "1-2": 5, "1-3": 8, "1-4": 10, "1-5": 12,
        "2-3": 4, "2-4": 6, "2-5": 9,
        "3-4": 3, "3-5": 6,
        "4-5": 4
    };

    function getSpan(d1, d2) {
        if (d1 === d2) return 0;
        const a = Math.min(d1, d2);
        const b = Math.max(d1, d2);
        return spanComodo[`${a}-${b}`] || 4;
    }

    function assegnaAccordo(noteOrdinate, mano) {
        const n = noteOrdinate.length;
        const spanTotale = noteOrdinate[n - 1].midi - noteOrdinate[0].midi;
        const isDestra = (mano === 'D');
        let dita = [];

        if (n === 2) {
            if (spanTotale <= 2) {
                dita = isDestra ? Array.of(2, 3) : Array.of(3, 2);
            } else if (spanTotale <= 4) {
                dita = isDestra ? Array.of(1, 3) : Array.of(3, 1);
            } else if (spanTotale <= 7) {
                dita = isDestra ? Array.of(1, 4) : Array.of(4, 1);
            } else {
                dita = isDestra ? Array.of(1, 5) : Array.of(5, 1);
            }
        } else if (n === 3) {
            if (spanTotale <= 5) {
                dita = isDestra ? Array.of(1, 2, 4) : Array.of(4, 2, 1);
            } else if (spanTotale <= 9) {
                dita = isDestra ? Array.of(1, 3, 5) : Array.of(5, 3, 1);
            } else {
                dita = isDestra ? Array.of(1, 2, 5) : Array.of(5, 2, 1);
            }
        } else if (n === 4) {
            dita = isDestra ? Array.of(1, 2, 3, 5) : Array.of(5, 3, 2, 1);
        } else {
            dita = isDestra ? Array.of(1, 2, 3, 4, 5) : Array.of(5, 4, 3, 2, 1);
        }

        // Evita pollice su tasto nero negli accordi a 2 note se possibile
        if (n === 2 && isNero(noteOrdinate[0].midi) && isDestra && spanTotale <= 5) {
            dita = Array.of(2, 4);
        }
        if (n === 2 && isNero(noteOrdinate[1].midi) && !isDestra && spanTotale <= 5) {
            dita = Array.of(4, 2);
        }

        noteOrdinate.forEach((nota, idx) => {
            if (!nota.dito) {
                nota.dito = dita[Math.min(idx, dita.length - 1)];
            }
        });
    }

    function costoTransizione(midi1, dito1, midi2, dito2, mano) {
        const delta = mano === 'D' ? (midi2 - midi1) : (midi1 - midi2);
        const diffDito = dito2 - dito1;
        const dist = Math.abs(delta);
        let costo = 0;

        if (isNero(midi2) && delta !== 0) {
            if (dito2 === 1) costo += 12;
            else if (dito2 === 5) costo += 7;
        }

        if (delta === 0) {
            return costo + (dito1 === dito2 ? 0.5 : 6.0);
        }

        if (diffDito === 0) {
            return costo + (dist >= 12 ? 14 : (18 + dist * 2));
        }

        if ((delta > 0 && diffDito > 0) || (delta < 0 && diffDito < 0)) {
            const maxComodo = getSpan(dito1, dito2);
            const passoDita = Math.abs(diffDito);
            const ideale = passoDita * 1.7;
            costo += Math.abs(dist - ideale) * 1.1;

            if (dist > maxComodo) {
                costo += (dist - maxComodo) * 7;
            }
            if ((dito1 === 3 && dito2 === 4) || (dito1 === 4 && dito2 === 3)) costo += 1.0;
            if ((dito1 === 4 && dito2 === 5) || (dito1 === 5 && dito2 === 4)) costo += 1.5;
        } else {
            if (delta > 0 && dito2 === 1 && (dito1 === 2 || dito1 === 3 || dito1 === 4) && dist <= 4) {
                costo += isNero(midi1) && !isNero(midi2) ? 2.0 : 3.5;
            } else if (delta < 0 && dito1 === 1 && (dito2 === 2 || dito2 === 3 || dito2 === 4) && dist <= 4) {
                costo += !isNero(midi1) && isNero(midi2) ? 2.0 : 3.5;
            } else {
                costo += 22 + dist * 2.5;
            }
        }

        return costo;
    }

    ['D', 'S'].forEach(mano => {
        const eventi = [];
        passiSpartito.forEach(passo => {
            const noteMano = passo.note
                .filter(n => n.mano === mano)
                .sort((a, b) => a.midi - b.midi);
            if (noteMano.length === 0) return;

            if (noteMano.length > 1) {
                assegnaAccordo(noteMano, mano);
                const notaGuida = mano === 'D' ? noteMano[noteMano.length - 1] : noteMano[0];
                eventi.push({
                    nota: notaGuida,
                    tutteNote: noteMano,
                    fissa: true,
                    isAccordo: true
                });
            } else {
                const singola = noteMano[0];
                eventi.push({
                    nota: singola,
                    tutteNote: [singola],
                    fissa: Boolean(singola.dito),
                    isAccordo: false
                });
            }
        });

        if (eventi.length === 0) return;

        const N = eventi.length;
        const dp = Array.from({ length: N }, () => Array(6).fill(Infinity));
        const parent = Array.from({ length: N }, () => Array(6).fill(0));

        const prima = eventi[0];
        for (let d = 1; d <= 5; d++) {
            if (prima.fissa && Number(prima.nota.dito) !== d) continue;
            let costoInit = 0;
            if (isNero(prima.nota.midi) && (d === 1 || d === 5)) costoInit += 8;
            if (d === 4) costoInit += 1.0;
            if (d === 5) costoInit += 2.0;
            dp[0][d] = costoInit;
        }

        for (let i = 1; i < N; i++) {
            const prev = eventi[i - 1];
            const curr = eventi[i];
            for (let d2 = 1; d2 <= 5; d2++) {
                if (curr.fissa && Number(curr.nota.dito) !== d2) continue;
                for (let d1 = 1; d1 <= 5; d1++) {
                    if (dp[i - 1][d1] === Infinity) continue;

                    let cTrans = Infinity;

                    if (prev.isAccordo) {
                        prev.tutteNote.forEach(notaAcc => {
                            const costoCandidato = costoTransizione(notaAcc.midi, notaAcc.dito, curr.nota.midi, d2, mano);
                            if (costoCandidato < cTrans) {
                                cTrans = costoCandidato;
                            }
                        });
                        cTrans *= 0.6;
                    } else {
                        cTrans = costoTransizione(prev.nota.midi, d1, curr.nota.midi, d2, mano);
                        if (curr.isAccordo) cTrans *= 0.6;
                    }

                    const c = dp[i - 1][d1] + cTrans;
                    if (c < dp[i][d2]) {
                        dp[i][d2] = c;
                        parent[i][d2] = d1;
                    }
                }
            }
        }

        let migliorDitoFinale = 1;
        let minCosto = Infinity;
        for (let d = 1; d <= 5; d++) {
            if (dp[N - 1][d] < minCosto) {
                minCosto = dp[N - 1][d];
                migliorDitoFinale = d;
            }
        }

        let ditoCorrente = migliorDitoFinale;
        for (let i = N - 1; i >= 0; i--) {
            if (!eventi[i].fissa) {
                eventi[i].nota.dito = ditoCorrente;
            }
            ditoCorrente = parent[i][ditoCorrente] || 1;
        }
    });
};

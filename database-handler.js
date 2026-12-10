// database-handler.js

const xlsx = require('xlsx');

module.exports = function(db) {
    return {
        getElever(sok = '') {
            try {
                const query = `SELECT elev_id, navn, klasse FROM elever WHERE navn LIKE ? ORDER BY navn LIMIT 10`;
                return db.prepare(query).all(sok + '%');
            } catch (error) {
                console.error("Feil i getElever:", error);
                return { error: error.message };
            }
        },
        getFaggrupper(sok = '') {
            try {
                const query = `SELECT DISTINCT faggruppe_navn FROM tilrettelegginger WHERE faggruppe_navn LIKE ? ORDER BY faggruppe_navn LIMIT 10`;
                return db.prepare(query).all(`%${sok}%`);
            } catch (error) {
                console.error("Feil i getFaggrupper:", error);
                return { error: error.message };
            }
        },
        getElevById(id) {
            try {
                const elev = db.prepare('SELECT * FROM elever WHERE elev_id = ?').get(id);
                if (!elev) {
                    return { error: 'Elev ikke funnet.' };
                }
                const tilrettelegginger = db.prepare('SELECT * FROM tilrettelegginger WHERE elev_id = ? ORDER BY faggruppe_navn').all(id);
                return { ...elev, tilrettelegginger };
            } catch (error) {
                console.error("Feil i getElevById:", error);
                return { error: error.message };
            }
        },
        getFaggruppeDetails(faggruppeNavn) {
            try {
                return db.prepare('SELECT fagnavn, lærer FROM tilrettelegginger WHERE faggruppe_navn = ? LIMIT 1').get(faggruppeNavn);
            } catch (error) {
                console.error(`Feil i getFaggruppeDetails:`, error);
                return { error: error.message };
            }
        },
        getEleverForFaggruppe(faggruppeNavn) {
            try {
                const søk = String(faggruppeNavn ?? '').trim();
                const baseSelect = `
                    SELECT t.tilrettelegging_id, e.elev_id, e.navn, e.klasse, t.faggruppe_navn,
                           t.ekstra_tid, t.skjermet_plass, t.opplest_oppgave, t.kommentar, t.lærer
                    FROM elever e
                    JOIN tilrettelegginger t ON e.elev_id = t.elev_id`;

                // Prøv eksakt treff først, fall tilbake til delstrengssøk hvis ingen eksakte treff
                let elever = db.prepare(`${baseSelect} WHERE t.faggruppe_navn = ? ORDER BY e.navn`).all(søk);
                if (elever.length === 0) {
                    elever = db.prepare(`${baseSelect} WHERE t.faggruppe_navn LIKE ? ORDER BY t.faggruppe_navn, e.navn`).all(`%${søk}%`);
                }

                // Finn faktisk faggruppenavn, rom og lærer
                const funnetFaggruppeNavn = elever.length > 0 ? elever[0].faggruppe_navn : søk;
                const parts = funnetFaggruppeNavn.split(' ');
                const rom = parts.length > 1 ? parts[0] : 'Ikke spesifisert';
                const lærer = elever.length > 0 && elever[0].lærer ? elever[0].lærer : 'Ikke spesifisert';

                return { elever, rom, lærer };
            } catch (error) {
                console.error(`Feil i getEleverForFaggruppe:`, error);
                return { error: error.message };
            }
        },
        addElev({ navn, klasse }) {
            try {
                const rensetNavn = String(navn ?? '').trim();
                const rensetKlasse = String(klasse ?? '').trim().toUpperCase();
                if (!rensetNavn) {
                    return { error: 'Navn kan ikke være tomt.' };
                }
                const result = db.prepare('INSERT INTO elever (navn, klasse) VALUES (?, ?)').run(rensetNavn, rensetKlasse);
                return { id: result.lastInsertRowid, navn: rensetNavn, klasse: rensetKlasse };
            } catch (error) {
                console.error(`Feil i addElev:`, error);
                return { error: error.message };
            }
        },
        deleteElev(id) {
            try {
                const result = db.prepare('DELETE FROM elever WHERE elev_id = ?').run(id);
                return { changes: result.changes };
            } catch (error) {
                console.error(`Feil i deleteElev:`, error);
                return { error: error.message };
            }
        },
        addTilrettelegging(data) {
            try {
                const elev_id = data?.elev_id;
                const faggruppe_navn = String(data?.faggruppe_navn ?? '').trim();
                const fagnavn = String(data?.fagnavn ?? '').trim();
                const lærer = String(data?.lærer ?? '').trim();
                if (!elev_id || !faggruppe_navn) {
                    return { error: 'Elev og faggruppenavn er påkrevd.' };
                }
                const existing = db.prepare('SELECT tilrettelegging_id FROM tilrettelegginger WHERE elev_id = ? AND faggruppe_navn = ?').get(elev_id, faggruppe_navn);
                if (existing) {
                    return { error: 'Eleven er allerede registrert i denne faggruppen.' };
                }
                const stmt = db.prepare(`INSERT INTO tilrettelegginger (elev_id, faggruppe_navn, fagnavn, lærer, ekstra_tid, skjermet_plass, opplest_oppgave, kommentar) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
                const result = stmt.run(elev_id, faggruppe_navn, fagnavn, lærer, 0, 0, 0, "");
                return { id: result.lastInsertRowid };
            } catch (error) {
                console.error(`Feil i addTilrettelegging:`, error);
                return { error: error.message };
            }
        },
        deleteTilrettelegging(id) {
            try {
                const result = db.prepare('DELETE FROM tilrettelegginger WHERE tilrettelegging_id = ?').run(id);
                return { changes: result.changes };
            } catch (error) {
                console.error(`Feil i deleteTilrettelegging:`, error);
                return { error: error.message };
            }
        },
        updateTilrettelegging(id, data) {
            try {
                const existing = db.prepare('SELECT * FROM tilrettelegginger WHERE tilrettelegging_id = ?').get(id);
                if (!existing) {
                    return { error: 'Tilrettelegging ikke funnet.' };
                }
                const faggruppe_navn = data.faggruppe_navn !== undefined
                    ? String(data.faggruppe_navn ?? '').trim()
                    : existing.faggruppe_navn;
                if (!faggruppe_navn) {
                    return { error: 'Faggruppenavn kan ikke være tomt.' };
                }
                if (faggruppe_navn !== existing.faggruppe_navn) {
                    const duplicate = db.prepare(
                        'SELECT tilrettelegging_id FROM tilrettelegginger WHERE elev_id = ? AND faggruppe_navn = ? AND tilrettelegging_id != ?'
                    ).get(existing.elev_id, faggruppe_navn, id);
                    if (duplicate) {
                        return { error: 'Eleven er allerede registrert i denne faggruppen.' };
                    }
                }
                const fagnavn = data.fagnavn !== undefined ? String(data.fagnavn ?? '').trim() : existing.fagnavn;
                const lærer = data.lærer !== undefined ? String(data.lærer ?? '').trim() : existing.lærer;
                const ekstra_tid = data.ekstra_tid !== undefined ? (data.ekstra_tid ? 1 : 0) : existing.ekstra_tid;
                const skjermet_plass = data.skjermet_plass !== undefined ? (data.skjermet_plass ? 1 : 0) : existing.skjermet_plass;
                const opplest_oppgave = data.opplest_oppgave !== undefined ? (data.opplest_oppgave ? 1 : 0) : existing.opplest_oppgave;
                const kommentar = data.kommentar !== undefined ? data.kommentar : existing.kommentar;

                const stmt = db.prepare(`
                    UPDATE tilrettelegginger
                    SET faggruppe_navn = ?, fagnavn = ?, lærer = ?,
                        ekstra_tid = ?, skjermet_plass = ?, opplest_oppgave = ?, kommentar = ?
                    WHERE tilrettelegging_id = ?
                `);
                const result = stmt.run(faggruppe_navn, fagnavn, lærer, ekstra_tid, skjermet_plass, opplest_oppgave, kommentar, id);
                return { changes: result.changes };
            } catch (error) {
                console.error(`Feil i updateTilrettelegging:`, error);
                return { error: error.message };
            }
        },
        renameFaggruppe({ oldName, newName }) {
            try {
                const gammeltNavn = String(oldName ?? '').trim();
                const nyttNavn = String(newName ?? '').trim();
                if (!gammeltNavn || !nyttNavn) {
                    return { error: 'Faggruppenavn kan ikke være tomt.' };
                }
                if (gammeltNavn === nyttNavn) {
                    return { success: true, changes: 0, newName: nyttNavn };
                }

                const renameTransaction = db.transaction(() => {
                    const countOld = db.prepare('SELECT COUNT(*) AS c FROM tilrettelegginger WHERE faggruppe_navn = ?').get(gammeltNavn).c;
                    if (countOld === 0) {
                        return { error: 'Fant ingen oppføringer for denne faggruppen.' };
                    }
                    const overlap = db.prepare(`
                        SELECT 1 FROM tilrettelegginger a
                        JOIN tilrettelegginger b ON a.elev_id = b.elev_id
                        WHERE a.faggruppe_navn = ? AND b.faggruppe_navn = ?
                        LIMIT 1
                    `).get(gammeltNavn, nyttNavn);
                    if (overlap) {
                        return { error: 'Kan ikke endre navn fordi én eller flere elever allerede finnes i målfaggruppen.' };
                    }
                    const result = db.prepare('UPDATE tilrettelegginger SET faggruppe_navn = ? WHERE faggruppe_navn = ?').run(nyttNavn, gammeltNavn);
                    return { success: true, changes: result.changes, newName: nyttNavn };
                });

                return renameTransaction();
            } catch (error) {
                console.error(`Feil i renameFaggruppe:`, error);
                return { error: error.message };
            }
        },
        bulkUpdateTilrettelegginger(elevId, { field, value }) {
            try {
                const tillatteFelter = ['ekstra_tid', 'skjermet_plass', 'opplest_oppgave'];
                if (!tillatteFelter.includes(field)) throw new Error('Ugyldig felt for oppdatering.');
                const query = `UPDATE tilrettelegginger SET ${field} = ? WHERE elev_id = ?`;
                const result = db.prepare(query).run(value ? 1 : 0, elevId);
                return { changes: result.changes };
            } catch (error) {
                console.error(`Feil i bulkUpdateTilrettelegginger:`, error);
                return { error: error.message };
            }
        },
        bulkUpdateKommentar(elevId, { kommentar }) {
            try {
                const query = `UPDATE tilrettelegginger SET kommentar = ? WHERE elev_id = ?`;
                const result = db.prepare(query).run(kommentar, elevId);
                return { changes: result.changes };
            } catch (error) {
                console.error(`Feil i bulkUpdateKommentar:`, error);
                return { error: error.message };
            }
        },
        updateElev(id, { navn, klasse }) {
            try {
                const rensetNavn = String(navn ?? '').trim();
                const rensetKlasse = String(klasse ?? '').trim().toUpperCase();
                if (!rensetNavn || !rensetKlasse) {
                    return { error: 'Navn og klasse kan ikke være tomme.' };
                }
                const formatertNavn = rensetNavn
                    .split(/\s+/)
                    .map(n => n.charAt(0).toUpperCase() + n.slice(1).toLowerCase())
                    .join(' ');
                const stmt = db.prepare('UPDATE elever SET navn = ?, klasse = ? WHERE elev_id = ?');
                const result = stmt.run(formatertNavn, rensetKlasse, id);
                return { changes: result.changes };
            } catch (error) {
                console.error(`Feil i updateElev:`, error);
                return { error: error.message };
            }
        },
        clearAllData() {
            try {
                const clearTransaction = db.transaction(() => {
                    db.prepare('DELETE FROM tilrettelegginger').run();
                    db.prepare('DELETE FROM elever').run();
                    try { db.prepare("DELETE FROM sqlite_sequence WHERE name IN ('elever', 'tilrettelegginger')").run(); } catch (e) { /* Ignorer hvis tabell ikke finnes */ }
                });
                clearTransaction();
                return { success: true, message: 'All elevdata er slettet.' };
            } catch (error) {
                console.error(`Feil i clearAllData:`, error);
                return { error: error.message };
            }
        },
        importExcelData(filePath) {
            try {
                if (!filePath || typeof filePath !== 'string') {
                    return { error: 'Ugyldig filsti for import.' };
                }
                const workbook = xlsx.readFile(filePath);
                const sheetName = workbook.SheetNames[0];
                const sheet = workbook.Sheets[sheetName];
                const data = xlsx.utils.sheet_to_json(sheet, { header: 1, defval: "" });
                if (data.length < 2) { return { error: 'Excel-filen er tom eller har feil format.' }; }
                const dataRows = data.slice(1);
                const insertElev = db.prepare('INSERT INTO elever (navn, klasse) VALUES (?, ?)');
                const findElev = db.prepare('SELECT elev_id FROM elever WHERE navn = ? AND klasse = ?');
                const findTilrettelegging = db.prepare('SELECT tilrettelegging_id FROM tilrettelegginger WHERE elev_id = ? AND faggruppe_navn = ?');
                const insertTilrettelegging = db.prepare('INSERT INTO tilrettelegginger (elev_id, faggruppe_navn, fagnavn, lærer, kommentar) VALUES (?, ?, ?, ?, ?)');
                let insertedCount = 0;
                let skippedDuplicates = 0;
                const importTransaction = db.transaction(() => {
                    for (const row of dataRows) {
                        const navn = String(row[0] ?? '').trim();
                        const klasse = String(row[1] ?? '').trim();
                        const fagnavn = String(row[2] ?? '').trim();
                        const laerer = String(row[3] ?? '').trim();
                        const faggruppe = String(row[4] ?? '').trim();
                        if (!navn || !klasse || !faggruppe) { continue; }
                        let elev = findElev.get(navn, klasse);
                        if (!elev) {
                            const result = insertElev.run(navn, klasse);
                            elev = { elev_id: result.lastInsertRowid };
                        }
                        const existing = findTilrettelegging.get(elev.elev_id, faggruppe);
                        if (existing) {
                            skippedDuplicates++;
                            continue;
                        }
                        insertTilrettelegging.run(elev.elev_id, faggruppe, fagnavn, laerer, '');
                        insertedCount++;
                    }
                });
                importTransaction();
                const duplicateInfo = skippedDuplicates > 0 ? ` (${skippedDuplicates} duplikater hoppet over)` : '';
                return { success: true, message: `${insertedCount} rader ble importert${duplicateInfo}.` };
            } catch (error) {
                console.error('Feil under import fra Excel:', error);
                return { error: 'Kunne ikke importere filen. Sjekk at formatet er riktig og at filen ikke er åpen i Excel.' };
            }
        }
    };
};
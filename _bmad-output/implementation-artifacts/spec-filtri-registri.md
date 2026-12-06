---
title: Risposta ai filtri negli elenchi del dashboard
type: performance
status: done
baseline_commit: af92d666c96e37b4e605ea63e7112d7063ba634b
created: 2026-12-06
---

<frozen-after-approval>

## Obiettivo

Un operatore che cambia filtro vede la nuova selezione completa senza attendere letture indipendenti. La Contabilità pubblicata resta la base della prova. La decisione di rilasciare si prende per pagina sui tempi effettivi della UI.

## Criteri

- Nel Registro voli l’elenco, la pagina effettiva, i totali dell’intera selezione, la visibilità delle azioni e gli export restano coerenti. Il filtro conserva il velivolo del deep link anche fuori dalla prima pagina del selettore. Le viste per ruolo rispettano lo stesso perimetro del server.
- In Scadenze cambiare categoria, tipo o persona ricalcola anche le fasce. Catalogo, scelte del selettore, tariffa e riepilogo globale conservano il proprio significato. La vista personale resta personale. PDF ed Excel in entrambi i registri coprono l’intero insieme filtrato entro i limiti esistenti.
- Restano validi refresh, link diretto, Indietro/Avanti, focus, stati vuoti, errori e aggiornamento dopo una scrittura. Due filtri in rapida successione devono mostrare i dati dell’ultimo filtro.
- Su un banco sintetico isolato, confrontare i primi cambi e i ripetuti con lo stesso browser, build ottimizzate, dati, filtri e profilo di rete. Misurare per la ricerca sia il ritardo intenzionale di digitazione, sia il tempo dopo la richiesta. Conservare solo cambi con guadagno concreto e ripetibile.
- Inventariare anche le pagine secondarie e distinguere dati indipendenti, letture collegate ai risultati e filtri già locali. Nessuna modifica a prodotti o dati ospitati; pubblicazione della sola Preview protetta dopo esito verde.

</frozen-after-approval>

## Piano

1. Misurare gli ingressi reali dei due registri sul commit di base, includendo la stabilità delle righe e degli aggregati. Individuare i dati caricati inutilmente su Flotta, Piloti e le altre liste.
2. Preparare un candidato reversibile sui due registri. Preferire le primitive di navigazione esistenti e dati circoscritti alla pagina. Riutilizzare i servizi autorizzati. Nessuno stato globale condiviso tra utenti.
3. Provare l’interfaccia prima e dopo, confrontare semantica dei risultati ed entrambi i formati scaricati, controllare visibilità per ruolo, salvataggi, navigazione concorrente e bookmark.
4. Decidere separatamente per pagina, eseguire i gate sul tree selezionato e la review BMAD indipendente, quindi verificare ref e Preview.


## Inventario sulla base

| Pagina | Cosa dipende dalla selezione | Lavoro potenzialmente separabile |
| --- | --- | --- |
| Registro voli | Righe, paginazione, KPI e totali su tutti i voli filtrati, esportazioni e stato vuoto per ruolo | Marchio dell’aviosuperficie e quattro letture per i selettori del gestore |
| Scadenze amministrative | Righe, paginazione, contatori delle finestre per categoria/tipo/persona, dettagli Currency ed export | Catalogo tipi, elenco persone, tariffa quota e riepilogo globale |
| Le mie scadenze | Elenco personale risolto dal server | Nessun filtro o paginazione del registro amministrativo |
| Flotta | Velivoli della pagina, prezzi, prenotazioni e ore per i relativi identificativi | Totale flotta attiva e lista dei velivoli fermi, già letti in parallelo con l’elenco |
| Piloti e allievi | Persone filtrate, account, voli, stato dei documenti e currency per gli identificativi della pagina | Conteggi globali delle persone e dei profili sospesi, già letti in parallelo con altri dati di pagina |
| Pianificazione | Calendario, lista, richieste pendenti, selezione velivolo e azioni per ruolo | Un cambio della sola tabella lascerebbe informazioni correlate su una selezione diversa |
| Scheda persona | Periodo e pagina dell’estratto e i suoi allegati | Dati persona, scadenze, saldo e voli recenti; la vecchia URL dell’estratto reindirizza alla scheda |
| Il mio conto | Movimenti filtrati ed export dello stesso periodo | Lettura indipendente del saldo personale |
| Saldi negativi | Elenco, conteggio e pagina provengono dallo stesso lettore | Il modulo di ricerca in GET effettua una navigazione browser completa |
| Report e classifiche | Tutti i grafici e i conteggi del periodo o la pagina della classifica | Il lettore aggregato e il lettore della classifica sono già specifici della vista |
| Istruttori, compensi personali, impostazioni, panoramica | Nessun registro filtrato e paginato che corrisponda ai due candidati primari; alcune ricerche selezionano un elemento di un modulo | I controlli locali e i selettori dedicati conservano le rispettive funzioni |

## Prove sulla base e revisione del primo candidato

Il banco usa PostgreSQL 16 locale, build Next ottimizzata e Chromium, con 24 voli e 20 scadenze persistite. Il tempo termina quando sono visibili sia le righe ordinate attese sia i conteggi della selezione. Le letture SQL sono misurate in passaggi separati dal cronometro. Per la ricerca testuale il periodo di attesa previsto dal controllo viene rilevato a parte.

Sulla base, il primo filtro per tipo di volo fa 23 letture, la finestra Scadenze ne fa 13. La scheda persona ne fa 23 al cambio periodo, Il mio conto 7. Flotta passa da quattro a cinque velivoli includendo l'archiviato. Il cambio di giornata di Pianificazione passa da tre a sei prenotazioni. Una ricerca in Saldi negativi trasferisce un nuovo documento da circa 115 kB.

Nel primo esperimento gli elenchi dei selettori sono rimasti nel layout condiviso tra navigazioni. Due prove negative sulla base hanno trovato nella risposta anche identificativi di catalogo estranei al filtro. La revisione indipendente ha individuato un limite di quell'esperimento: dopo un aggiornamento in un'altra scheda, un pilota o velivolo appena creato o la nuova quota associativa potevano restare invisibili. L'accettazione comprende quindi la corrispondenza tra importo proposto, disponibilità delle azioni, nomi e stato correnti anche dopo tali aggiornamenti.

## Misure sulle pagine senza un aggiornamento parziale rilasciabile

- **Flotta.** Il filtro «includi archiviati» modifica l'elenco e le letture per i velivoli mostrati. I primi cambi e i ripetuti su viewport touch hanno impiegato 67 e 59,5 ms in loopback. Nel confronto A/B a dati uguali, omettere soltanto i conteggi indipendenti ha fatto risparmiare 0,88–1,90 ms nel servizio, a seconda del filtro.
- **Piloti e allievi.** Con il filtro archiviati le mediane touch sono 79 e 70,5 ms. Omettere i soli conteggi indipendenti vale 0,69–1,44 ms nel servizio. Il confronto alternato dei due lettori di Flotta e Piloti comprende 128 esecuzioni. In nessuna delle due pagine è dimostrato un miglioramento visibile che giustifichi trattenere quei conteggi.
- **Pianificazione.** La selezione del giorno passa da tre a sei prenotazioni nel banco. Cambiano calendario, occupazione, richieste e lista. Il primo cambio e i ripetuti hanno richiesto 94 e 83 ms su touch in loopback, 186 e 168,5 ms con latenza browser configurata a 120 ms.
- **Il mio conto.** Il cambio periodo del titolare esegue sette letture e trasferisce 6,4–6,9 kB. Su touch le mediane sono 61 e 60,5 ms. Il perimetro personale è stabilito dal server; il suo percorso rimane separato dalla scheda amministrativa.
- **Report e classifiche.** Il periodo modifica il riepilogo rappresentato dai grafici, la paginazione della classifica chiama il suo lettore dedicato. Panoramica, Istruttori, Compensi personali e Impostazioni non hanno una lista analoga che ricarichi un secondo insieme di dati indipendenti. Queste conclusioni derivano dalla lettura dei percorsi; non è stato attribuito un risparmio in millisecondi.

## Verifiche funzionali

Il confronto dell'intera selezione comprende 12 file scaricati e riaperti. Nel Registro voli le due pagine (20 + 4 righe) corrispondono ai 24 voli ordinati dell'Excel e del PDF di due pagine. In Scadenze le dieci voci Currency corrispondono a tipo, data e stato nel PDF compatto e nel foglio di calcolo. Le prove hanno coperto anche gli export dopo Indietro/Avanti, il ruolo personale e i risultati vuoti. In entrambi i registri una risposta precedente trattenuta non ha sostituito la selezione più recente. Dopo una risposta temporanea 503 il recupero della pagina ha conservato il filtro richiesto.

Saldi negativi conserva il documento in Chromium con JavaScript attivo e usa lo stesso form GET localizzato. Indietro e Avanti ripristinano il testo cercato e le righe attese. A JavaScript spento è stato verificato il contratto dell'HTML e la risposta GET. La shell in streaming tiene il modulo nascosto sia sulla base sia sul candidato; un clic interattivo a JavaScript spento non è stato dimostrato.

## Risultati per i due registri e Saldi negativi

Le misure seguenti sono mediane in millisecondi dal gesto alla vista corretta. «Primo» è il primo gesto su una pagina già caricata in un nuovo contesto autenticato. «Ripetuti» indica i successivi cambi nello stesso contesto.

| Pagina, gesto e condizioni | Prima, primo / ripetuti | Dopo, primo / ripetuti |
| --- | ---: | ---: |
| Registro voli, tipo volo, touch, PostgreSQL su trasporto locale con RTT misurato di circa 6,6 ms | 246 / 215 | 152,5 / 126,5 |
| Scadenze, finestra, touch, stesso banco PostgreSQL | 157 / 145 | 92 / 86 |
| Saldi negativi, invio ricerca, desktop, PostgreSQL diretto e browser loopback | 156 / 139 | 56 / 55,5 |
| Saldi negativi, invio ricerca, desktop, PostgreSQL diretto e latenza browser 120 ms | 221 / 224 | 152 / 155,5 |

Il confronto in ordine inverso ha confermato la direzione. Sul secondo blocco touch il Registro voli misura 244 / 214,5 sulla base contro 143 / 121 sul candidato, Scadenze 161,5 / 145 contro 89,5 / 125. Per il trasporto PostgreSQL i quattro blocchi A-B-B-A comprendono 128 navigazioni: su Registro voli il risparmio osservato nelle diverse condizioni è 85,5–115 ms, su Scadenze 20–127,5 ms. Il ritardo programmato è applicato ai pacchetti TCP sui due sensi in loopback; comprende il normale comportamento del pool e dello stack TCP. Non è una misura della distanza dal database della Preview.

Con PostgreSQL direttamente collegato e latenza browser impostata a 120 ms, il miglioramento nei due registri si conferma in entrambi gli ordini in due sole delle otto combinazioni per ciascuna pagina. Nel primo blocco touch i cambi di tipo ripetuti nel Registro passano da 195 a 190 ms, i cambi di finestra in Scadenze da 163 a 163,5 ms. Il ritardo prima della ricerca testuale rimane di circa 400 ms; lo scarto misurato per quelle ricerche riguarda l'elaborazione successiva.

La pagina invia al browser righe, contatori, link e impronta dei selettori. Per verificarla, il server legge in una query i soli campi delle liste limitate che la pagina può mostrare. Un cambiamento dei valori provoca la rilettura dei controlli. Il Registro passa da 23 a 9 letture, Scadenze da 13 a 6. In Saldi negativi la ricerca passa da un documento di circa 115 kB più una risposta della pagina a una risposta da circa 4,5 kB. Il miglioramento è presente in entrambe le sequenze di misura anche a database diretto.

## Decisione sulla Scheda persona

Il confronto dal modulo periodo su Chromium ha mantenuto i 9 o 7 movimenti previsti, il saldo generale e i saldi di apertura e chiusura. Nel confronto con PostgreSQL tra 6,66 e 6,70 ms di RTT misurato, la base e il candidato su desktop hanno impiegato rispettivamente 207 / 185,5 e 116 / 115,5 ms (primo / ripetuti). Su touch le mediane sono 219,5 / 196 sulla base e 93 / 105 sul candidato. Una conferma A→B con RTT misurato prima e dopo ciascuna coppia (6,52–6,82 ms) ha richiesto, per i due periodi, 223 / 221 contro 90 / 84 ms su desktop e 217 / 191 contro 96 / 81 ms su touch. Queste ultime sono singole osservazioni per periodo. Sono esclusi dal confronto a parità di latenza il primo blocco della base a 9,66 ms e quello che mostrava una deriva finale a 10,42 ms. I due periodi passano da 20.410 e 19.827 byte a 8.531 e 7.948. Le letture passano soltanto da 23 a 21, perché il server continua a controllare anche la freschezza dei dati del dossier. Con PostgreSQL diretto e 120 ms di latenza browser, nel primo confronto desktop il primo filtro passa da 167 a 168 ms e i ripetuti da 169,5 a 165 ms.

Una variazione dei soli dati della stessa persona conserva la bozza. Un cambio di identità o di permessi la rimuove. Il collaudo ha usato una rettifica sintetica da 1,05 € per provocare un aggiornamento completo e ha verificato la scomparsa delle azioni del precedente operatore. I quattro file PDF/XLSX aggiuntivi della Scheda sono stati riaperti su desktop e touch dopo il cambio periodo e il ritorno nella cronologia.

Sono approvati Registro voli, Scadenze, Saldi negativi e Scheda persona. Le prove hanno distinto la fase di ricerca con attesa intenzionale, il tempo fino alle righe visibili e le condizioni del collegamento al DB. Il browser ospitato di questo task ha restituito `Browser Use could not read requirements` aprendo la Preview di confronto. I tempi riportati sono sintetici; il test mobile usa Chromium touch e non un iPhone fisico.

## Gate e riesame finale

Sull'albero applicativo `6e44197f0a5a8a67838356b034294498d1073475`, `npm run gates` su build pulita termina con codice 0: lint, TypeScript, 2.528 test unitari e build. Il primo passaggio dopo lo spostamento della pagina ha trovato un riferimento alla vecchia route in `.next/types/validator.ts` (TS2307 e TS2344, codice 1). Rigenerare gli output della build sullo stesso sorgente ha eliminato il riferimento. La suite browser mirata del medesimo albero ha completato 38 esecuzioni, 34 scenari distinti, zero retry e zero skip. Quattro ripetizioni erano previste nelle selezioni sovrapposte. Non è stata lanciata l'intera suite Playwright del repository.

La review BMAD indipendente ha richiesto la rivalidazione di quota, selettori e riepilogo, la conservazione del focus durante il refresh e la rimozione delle bozze dopo un cambio del perimetro autorizzato. Due revisori indipendenti hanno approvato la correzione. Le controprove sulla prima variante hanno rilevato il selettore Scadenze e la matricola obsoleti. Fra i problemi del banco risolti: lettura tardiva di uno stream RSC già scartato dal browser; import assente di un helper Playwright (TS2304); attesa per un clic nel modulo nascosto dalla shell senza JavaScript sia prima sia dopo. I dati sui tempi provengono da esecuzioni separate dai test che creavano o modificavano fixture.

## Suggested Review Order

**Dati correnti dei registri**

- Riunisce in una lettura autorizzata le opzioni visibili e la loro impronta.
  [registry-reference.service.ts:44](../../src/server/services/registry-reference.service.ts#L44)

- Aggiorna selezione e totali del Registro, compreso il velivolo fuori elenco.
  [page.tsx:115](../../src/app/%5Blocale%5D/dashboard/logbook/page.tsx#L115)

- Mantiene correnti fasce, quota e persone applicabili alla selezione.
  [page.tsx:94](../../src/app/%5Blocale%5D/dashboard/expiries/page.tsx#L94)

- Conserva focus e bozze mentre si aggiornano riferimenti della stessa persona.
  [registry-reference-refresh.tsx:16](../../src/app/%5Blocale%5D/dashboard/registry-reference-refresh.tsx#L16)

**Ricerca dei saldi negativi**

- Invia la ricerca localizzata con GET mantenendo il documento corrente.
  [page.tsx:49](../../src/app/%5Blocale%5D/dashboard/billing/negative-balances/page.tsx#L49)

**Estratto nella scheda persona**

- Separa l’estratto paginato dai pannelli e verifica identità e permessi sul server.
  [page.tsx:19](../../src/app/%5Blocale%5D/dashboard/people/%5Bid%5D/%28dossier%29/page.tsx#L19)

- Elimina le bozze quando cambia il perimetro autorizzato.
  [dossier-reference.tsx:15](../../src/app/%5Blocale%5D/dashboard/people/%5Bid%5D/dossier-reference.tsx#L15)

**Regressioni**

- Controlla il nome del velivolo fuori elenco dopo un nuovo filtro.
  [flights.spec.ts:457](../../e2e/flights.spec.ts#L457)

- Confronta il catalogo aggiornato, le righe e il focus della ricerca.
  [expiry-dashboard.spec.ts:241](../../e2e/expiry-dashboard.spec.ts#L241)

- Copre cronologia, documento e contratto GET dei saldi negativi.
  [billing-global.spec.ts:147](../../e2e/billing-global.spec.ts#L147)

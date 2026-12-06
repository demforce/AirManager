---
title: Esportazione dell’intero periodo delle transazioni di Contabilità
type: feature
created: 2026-12-06
status: done
baseline_commit: 4b2000249693ce9cb27abb587acc0c4a7982f025
---

<frozen-after-approval>

In Contabilità entrambi i download del menu Transazioni devono comprendere l’intera selezione confermata. Valgono i limiti inclusivi di 5.000 righe per PDF e 10.000 per Excel. Dal e Al sono inclusivi sulla data valuta. Tipo, persona, categoria e non attribuiti mantengono il significato della tabella. Senza filtri si esportano tutti i movimenti consultabili. Una selezione troppo ampia produce un messaggio che chiede di restringere i filtri. Permessi, ordine tra le due fonti, segni, stati, etichette, modello del report, Report di cassa ed estratti personali conservano i rispettivi contratti.

</frozen-after-approval>

## Piano e criteri

- Verificare dalla seconda o terza pagina che il vecchio menu produce soltanto le righe mostrate. Registrare i risultati sintetici.
- Costruire i due link dai soli filtri applicati. Mantenere il menu disponibile solo quando la tabella conferma l’esito e mantenere i comportamenti di errore, Indietro/Avanti e richieste sorpassate.
- Aggiungere la lettura di export protetta da finance.manage con gli stessi predicati, normalizzazione e ordine della lista. Controllare la capienza prima del rendering e limitare il lavoro per periodi enormi. Con modifiche concorrenti, leggere una selezione coerente. Tenere distinta la rotta storica che richiede esplicitamente una pagina e la sua impronta, per i client già aperti.
- Riaprire PDF/XLSX, confrontare righe e ordine attraverso più pagine e con intervallo vuoto, limiti, filtri combinati, cronologia e Report di cassa separato. Eseguire gate sul candidato e revisione indipendente prima della Preview protetta.

## Verifica funzionale e volume

La controprova sulla base ha prodotto PDF ed Excel contenenti soltanto le tre righe visibili su 23 (test Playwright, exit 1). Lo stesso test sul candidato riapre entrambi gli allegati e trova le 23 identità nell’ordine atteso. Il secondo banco PostgreSQL 16 dispone di 48 movimenti consultabili dopo la deduplicazione dei movimenti gemelli. Da pagina 2 desktop in italiano e pagina 3 touch in inglese entrambi i formati contengono 48 righe. Il browser ha scaricato 12 coppie di file e il PDF di cassa del periodo. Confrontati campi, segni, stato e ordine, tipo e persona con data esatta, categoria, non attribuiti, limiti di data singoli e selezione vuota. La prova di cassa verifica il suo report aggregato separato.

Con A lenta e B già confermata, gli export contengono le 16 righe di B. Verificate anche le 16 righe dopo Indietro, le 30 dopo Avanti e le 30 dopo recupero da una risposta temporanea 503. Le prove di cronologia usano due sequenze: come prima, aprire il menu sovrapposto dopo Indietro crea una nuova voce di cronologia e sostituisce il ramo Avanti. L’effetto è stato osservato in Chromium già all’apertura del menu, prima della scelta del file. Durante il caricamento e l’errore il menu resta indisponibile. Sette casi Playwright tracciati hanno esito positivo senza retry/skip, compresa la riconciliazione dopo scrittura. Per entrambi i formati i normali controlli delle sessioni sintetiche hanno dato 401 senza sessione e 403 per il pilota. Il test unitario verifica che il diniego preceda l’apertura dello snapshot. I client della vecchia API esplicita di pagina conservano la verifica dell’impronta.

Benchmark locale, una richiesta per misura su build Next ottimizzata, sessione Chromium autorizzata, PostgreSQL sintetico. Tempo dalla richiesta HTTP fino all’ultimo byte. Descrizioni da 46 a 500 caratteri con movimenti di conto e di cassa.

| Documento | Movimenti | Byte completi | Tempo |
| --- | ---: | ---: | ---: |
| PDF del periodo | 5.000 | 2.048.418 | 5,295 s |
| Excel del periodo | 10.000 | 555.569 | 3,225 s |
| Excel con descrizioni Unicode diverse di 500 caratteri | 10.000 | 10.934.123 | 4,371 s |

5.001 righe in PDF e 10.001 in Excel hanno restituito 422 EXPORT_TOO_LARGE rispettivamente in 34 e 32 ms, con messaggio localizzato e senza allegato. Sotto soglia il server termina il rendering prima di inviare i byte in blocchi da 64 KiB. In locale anche il file da 10,9 MB è stato ricevuto intero e riaperto. Il limite documentato di Vercel per le risposte non in streaming è 4,5 MB. Il comportamento e le durate delle richieste di volume sono stati misurati solo sul banco locale. [Vercel Functions limits](https://vercel.com/docs/functions/limitations#request-body-size)

Il PDF ha 673 pagine A4. Per tutte sono stati controllati intestazioni, piè di pagina, posizione del testo e ordine dei 5.000 identificativi iniziali e finali. Ispezione visiva delle pagine 1, 337 e 673. ExcelJS ha letto tutte le righe e le otto colonne di entrambi i fogli; Calc ha riaperto l’Excel misto. La larghezza esistente di 18 caratteri consente di leggere la descrizione lunga per intero espandendo la colonna o dalla barra della formula. Il primo tentativo di analisi PDF ha usato un interprete senza PyMuPDF. La verifica sul medesimo file con l’interprete attrezzato è terminata con exit 0.

## Gate e revisione

Il primo `npm run gates` ha trovato TS2345 nel tipo opzionale del conteggio Prisma e sette test con mock di posta eseguiti con il flag di spegnimento del banco. Corretto il tipo e ripristinata per il comando la configurazione standard dei gate, conservando il blocco di rete loopback e il blocco dei trasporti SMTP. Lint, TypeScript, 2.540 test unitari e build superati. Il riesame indipendente BMAD ha fatto aggiornare due precedenti test di sola pagina, mantenendo la copertura del contratto storico e dello storno durante la riconciliazione. Approvati codice e test sull’albero `b0258f14dcbbaa4d1c5871c06ac9f78daf1c6c7d`. Il collaudo browser riguarda i percorsi modificati. Safari su iPhone fisico e download voluminosi su Vercel restano fuori dalle misure.

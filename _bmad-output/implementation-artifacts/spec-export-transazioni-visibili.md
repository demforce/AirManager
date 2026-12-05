---
title: Esportare la pagina visibile di Contabilità
type: feature
status: done
created: 2026-12-05
baseline_commit: 2a563e761824d0fdf4f6dbff48a916a44e51ffd7
---

<frozen-after-approval>

## Intento

Dal menu Esporta della tabella Transazioni si devono ottenere lo stesso elenco in PDF e in Excel. Il registro include sia i movimenti di conto (per esempio ricavi da voli) sia quelli di cassa. Il PDF aggregato delle sole entrate e uscite di cassa resta raggiungibile nell’area Cassa per categoria, con il suo periodo e i suoi totali.

## Criteri di accettazione

- Dati più di 20 movimenti, quando si esporta dalla prima o dalla seconda pagina, entrambi i documenti contengono solo le righe mostrate su quella pagina e nello stesso ordine. Sono comprese le otto colonne informative e le diciture pertinenti, con importi numerici nel foglio.
- Dati filtri applicati per data, persona, tipo, categoria o movimenti non attribuiti, quando si scarica un file, i dati corrispondono alla vista applicata. Un filtro ancora in modifica segue il comportamento della tabella. Una vista valida e vuota esporta le intestazioni. Un intervallo applicato non valido non produce un allegato.
- Data una modifica concorrente che cambia le righe visualizzate o i loro valori, quando il server rilegge la pagina, evita di scaricare un file diverso e indica di aggiornare. Dopo la riconciliazione il menu segue la pagina effettiva. I dati sono letti dal server con lo stesso permesso di Contabilità.
- In italiano e in inglese il PDF usa testata e piè di pagina comuni, intestazioni leggibili e descrizioni integrali. Il foglio è apribile e conserva importi, segni, metodo e stato. Lo scaricamento rimane nativo.
- Su telefono e desktop il menu contiene i due formati Transazioni. Il PDF Report di cassa ha un link separato e continua a funzionare con periodi espliciti e predefiniti, anche quando la cassa è vuota.

</frozen-after-approval>

## Lavoro e verifiche

- [x] Collegare entrambi i formati al lettore autorizzato della pagina visibile, verificando una impronta delle righe al momento del download. Conservare il contratto dell’API Excel completa per i chiamanti precedenti.
- [x] Usare una proiezione comune per PDF e XLSX, con traduzioni della tabella e segno dal punto di vista del club; mantenere titolo, marchio e paginazione standard.
- [x] Collegare le due voci di Esporta alla vista effettiva e spostare il link al PDF di cassa presso Cassa per categoria. Preservare focus, accesso al caso vuoto e disposizione mobile.
- [x] Verificare browser, foglio decodificato, PDF estratto e renderizzato, casi vuoti/filtrati/modificati, permessi, test esistenti, build e riesame indipendente.

Base verificata. Contabilità usa pagine da 20 con precedente/successiva, attraverso listTransactions. I quattro conteggi e letture concorrenti del servizio esistente permettono che una seconda interrogazione osservi modifiche successive. Verificare che la proiezione corrisponda alla vista prima di generare il documento. Il collaudo su dispositivo fisico del salvataggio Safari resta separato.

Sul candidato `54b4290f`, Chromium ha misurato **34,84 px** di altezza per il link «Report di cassa (PDF)» su telefono. Le due regressioni di `e2e/mobile-billing.spec.ts` (righe 681 e 1043) richiedono almeno 44 px. La correzione applica un’altezza minima di 44 px a quel link nel media query mobile di Contabilità. Sul codice corretto il link misura 44 px e si attiva anche da tastiera.


## Collaudo e revisione

Sulla base, la seconda pagina mostrava 20 movimenti su 48. L’Excel esportava 48 righe e il PDF rappresentava la sola cassa. Il collaudo del candidato ha scaricato PDF e XLSX dal menu in 12 scenari IT/EN su Chromium desktop e touch. Identità, ordine e valori corrispondono nelle otto colonne. Sono state rilette le celle Excel e ispezionate le 13 pagine PDF A4, comprese le descrizioni lunghe. Coperti tre pagine da 20, 20 e 8 righe, vista vuota, filtri, storno, permessi, aggiornamento concorrente e riconciliazione. Il report di cassa conserva le uscite con segno negativo e il suo netto.

Sul tree applicativo `a5c359b0d4346056207cea1e44fe09468536e7c0`, `npm run gates` ha superato lint, TypeScript, 2.524 test in 101 file e build. Sul tree `1b84dd389165f2bbdd2ed80a9d2d54c50697d20b`, diverso solo per la precondizione del test del Registro voli pilota, sono passati di nuovo TypeScript, il lint del file e 55 test browser pertinenti (6 cassa, 20 Contabilità, 26 mobile, 3 export). Nessun retry o skip nel run finale. Il primo run mobile aveva segnalato due volte il link di 34,84 px e un timeout nel Registro voli senza righe del pilota. La controprova sulla base ha confermato il comportamento previsto del menu quando il registro è vuoto senza filtri. Il test ora raggiunge la normale vista filtrata ed esercita le stesse asserzioni. Sul banco sono stati verificati anche un pilota con un volo e un registro interamente vuoto. Un primo confronto ausiliario con la cassa assumeva erroneamente uscite positive; la verifica corretta ha confermato il contratto originario. I risultati riguardano Chromium e PostgreSQL isolati.

La revisione BMAD indipendente ha verificato permessi, paginazione, formato dei dati ed esportazioni obsolete. Sono stati corretti i valori ARIA, il messaggio bilingue per tornare alla tabella, la dimensione del link e il test permanente che estrae la sola riga attesa dalla seconda pagina dei due allegati.

## Ordine di lettura per la revisione

1. `src/app/[locale]/dashboard/billing/billing-console.tsx:285` costruisce le due destinazioni dalla vista effettiva; alla riga 1143 si trova il PDF di cassa separato.
2. `src/server/services/exports.service.ts:414` rilegge la pagina autorizzata e controlla l’impronta prima di generare gli allegati.
3. `e2e/cash-report.spec.ts:148` apre PDF e foglio della seconda pagina e verifica il rifiuto di una vista obsoleta.

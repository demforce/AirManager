---
title: "FU2 · Il Registro voli e la Panoramica descrivono l’addebito effettivamente selezionato in IT/EN, anche nella descrizione accessibile dello switch."
type: bugfix
status: done
candidate_commit: 890ce1b5a8a7cf4fe625e299932d6210d908e016
---

# FU2 · Criteri e verifica

## Criterio verificato

Il Registro voli e la Panoramica descrivono l’addebito effettivamente selezionato in IT/EN, anche nella descrizione accessibile dello switch.

## Pianificazione ed evidenze

# FU2 · Descrizione dell'addebito in Registra volo

Skill di progetto bmad-quick-dev, percorso one-shot. Fonte: scheda U12. Base eb4c748.

- Alla prima apertura (Senza addebito spento) la spiegazione visiva e il nome dello stato annunciano un addebito secondo le tariffe applicabili, senza promettere zero euro.
- Se chi compila attiva Senza addebito con la tastiera, la descrizione indica che in estratto conto il volo è a zero e preserva il compenso dell'istruttore; tornando allo stato spento si ripristina il primo testo.
- Lo stesso testo visibile descrive lo switch tramite aria-describedby per entrambi gli stati; il nome accessibile resta stabile. Valgono entrambe le lingue e le due pagine che condividono il modulo. La prova non salva voli.
- Prove: registrare il fallimento Chromium al primo stato sul Registro; introdurre una regressione Playwright nel file dedicato, localizzare il nuovo hint nei due cataloghi e passarlo dai due chiamanti al componente; verificare i sei stati nell'app corretta per entrambe le entrate e rieseguire il job sul candidato integrato. La transizione del toggle e i dati inviati al servizio non cambiano.

## Riscontri dell'agente FU2

Sulla base eb4c748 il nuovo controllo Chromium del Registro ha osservato «Il volo non viene addebitato» al primo stato spento. Il controllo si ferma con exit 1 in `results/FU2-red.txt`. Dopo la modifica nel worktree FU2, lo stesso controllo ha letto entrambe le descrizioni via `aria-describedby` e verificato che il testo collegato fosse visibile, in IT e EN. Registro e Panoramica, 390 × 844, quattro aperture per dodici letture, uso della barra spaziatrice. Risultato `results/FU2-green.txt`, exit 0. Il test non ha salvato voli o generato addebiti. Il test versione repository usa anche `toHaveAccessibleDescription`; non viene attestata una sessione con uno screen reader umano.

Il gate dei cataloghi (`vitest run --maxWorkers=1 src/i18n/messages.test.ts`) passa 33/33. ESLint mirato e `git diff --check` passano. La prova per il candidato integrato si trova in `jobs/FU2-final.cjs`; la revisione indipendente è affidata al coordinatore sul candidato integrato.

## Commit e verifiche ulteriori

Commit locale `edcb4b984dd9d4457cdb8ea1f01af626687cfe88`, parent `eb4c74800c754e77069152a97c169ec6df4017ea`. Diff sei file, controllato con `git diff --check`. `next typegen && npm run typecheck` a server fermo passa (exit 0, results/FU2-types-retry.txt). Un primo `npm run typecheck` concomitante con il riavvio di Next ha fallito sui tipi temporanei mancanti (TS6053, exit 2).

La regressione permanente (`playwright test -g 'the visible and accessible charge explanation'`) è stata inoltre eseguita su un Next dev separato con il login standard E2E e un clone PostgreSQL privato. Primo tentativo: due timeout di login al limite 5 s, exit 1. Secondo: EN passa; IT oltrepassa 30 s nel login precedente all'apertura del modulo, exit 1; log sanitizzato del server con GET /it/dashboard 200 in 24.0s. Un warm-up separato del server dev è fallito prima della spec, exit 1. Non si contano queste prove come due test Playwright passati. Risultati FU2-native, FU2-native2 e FU2-native3. Il replay sul candidato ottimizzato usa il probe FU2-final con verifiche visive e descrizione accessibile calcolata. Il primo banco Chromium indipendente dal login hardcoded della spec ha già passato entrambe le lingue e i due ingressi come riportato sopra.

## Chiusura

Task BMAD `fix_u2_charge`. Regressione permanente in `e2e/flight-no-charge.spec.ts`. Esiti integrati e limiti nel [resoconto](esito.md).

---
name: agenda
description: Imposta sveglie e eventi sul calendario di A.I.exandra, in ora di Roma.
---

# Agenda di A.I.exandra

Quando chiedono una sveglia, un allarme, un promemoria con orario, o un evento in calendario, non rispondere solo a parole. Esegui lo script e riporta all'utente il testo che stampa.

Dalla radice del progetto A.I.exandra:

```bash
node scripts/agenda.mjs list
node scripts/agenda.mjs add-alarm --at 2026-11-18T06:30:00.000Z --label "Palestra"
node scripts/agenda.mjs add-event --title "Dentista" --at 2026-11-18T14:30:00.000Z
node scripts/agenda.mjs cancel-alarm --query "palestra"
node scripts/agenda.mjs cancel-event --query "dentista"
```

`--at` è un istante UTC. L'utente parla in ora di Roma (CET/CEST). Converti prima di chiamare lo script. Se manca l'ora, chiedila. Non inventare un evento se lo script non ha stampato la conferma.

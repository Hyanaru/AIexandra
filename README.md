# Casa

Assistente sul portatile con RTX 3050 da 4 GB. La chat parla con Qwen 2.5 3B tramite Ollama, in locale. Sveglie e calendario stanno sul PC. WhatsApp e Telegram passano da OpenClaw, così dal telefono raggiungi lo stesso assistente senza tenere aperta la pagina.

Il portatile deve restare acceso. Una sveglia qui non è la sveglia di Android: arriva nella chat, e su Telegram o WhatsApp se li hai collegati.

## Avvio su Windows

Installa [Node.js 22](https://nodejs.org/) e [Ollama](https://ollama.com/). Poi, in PowerShell, nella cartella del progetto:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\avvia.ps1
```

Lo script crea `.env`, stampa il codice di accesso, scarica `qwen2.5:3b` e apre la porta 47821. Sul portatile apri `http://127.0.0.1:47821`. Se cambi `APP_TOKEN`, riavvia il programma: il codice viene letto a ogni richiesta.

Dal telefono, sulla stessa Wi-Fi, usa l’indirizzo che compare nella scheda Agenda, per esempio `http://192.168.1.20:47821`. Inserisci il codice di `APP_TOKEN`.

## Dal di fuori di casa

WhatsApp e Telegram non hanno bisogno di una porta sul router: il portatile esce lui verso i loro server.

La pagina web, da fuori casa, sì. Nel router inoltra solo TCP 47821 verso l’IP fisso del portatile. Non inoltrare la porta 18789 di OpenClaw: quel gateway può eseguire comandi. Tieni un `APP_TOKEN` lungo e non pubblicare il link.

## Frasi che esegue subito

- `sveglia alle 7:30`
- `sveglia tra 15 minuti`
- `sveglia alle 7 di sera per la palestra`
- `che sveglie ho`
- `cancella la sveglia delle 7:30`
- `aggiungi evento dentista domani alle 15:30`
- `metti in calendario riunione venerdì alle 10`
- `cosa ho oggi`
- `elimina evento dentista`
- `manda un whatsapp a +393331234567 dicendo arrivo tra dieci minuti`
- `scrivi su telegram a @marco: porto il pane`

Le altre frasi vanno a Qwen. Il contesto è 4096 token: sui 4 GB di VRAM un contesto da 64k non ci sta.

Il calendario del telefono può iscriversi a `http://IP-DEL-PC:47821/api/calendar.ics?token=IL_CODICE`.

## Telegram

1. Su Telegram apri `@BotFather`, crea un bot, copia il token.
2. Scrivi al bot `/start`, poi scopri il tuo id con `@userinfobot`.
3. In `.env`:

```
TELEGRAM_BOT_TOKEN=il-token
TELEGRAM_ALLOWED_USER_IDS=il-tuo-id
TELEGRAM_TRANSPORT=direct
```

4. Riavvia Casa. Scrivi al bot come nella pagina.

`direct` fa il polling dentro Casa. Se poi attivi lo stesso bot anche in OpenClaw, uno dei due smette di ricevere. In quel caso metti `TELEGRAM_TRANSPORT=openclaw`.

Il bot Telegram scrive solo a chi ha già aperto la chat con lui. Per scrivere a un numero qualsiasi usa WhatsApp.

## WhatsApp con OpenClaw

OpenClaw tiene la sessione WhatsApp sul portatile, con un QR. Meglio un numero dedicato. Con il tuo numero personale funziona la chat con te stesso.

```powershell
npm install -g openclaw
node scripts/configura-openclaw.mjs
openclaw plugins install @openclaw/whatsapp
openclaw channels login --channel whatsapp
openclaw gateway
```

In `.env`, `WHATSAPP_ALLOW_FROM` è il tuo numero `+39...`. `WHATSAPP_NOTIFY_TO` è il numero che riceve le sveglie.

Dalla chat: `manda un whatsapp a +393331234567 dicendo arrivo tra dieci minuti`.

Da WhatsApp, dopo il QR, scrivi allo stesso assistente: `sveglia alle 7` o `aggiungi evento dentista domani alle 15:30`. OpenClaw usa le skill in `skills/` e lo script `scripts/agenda.mjs`, così l’agenda è la stessa della pagina.

## Hardware

`qwen2.5:3b` pesa circa 1,9 GB e resta sulla RTX 3050. Non alzare `OLLAMA_NUM_CTX` sopra 4096 se la scheda ha 4 GB. Chiudi il browser pesante prima di caricare il modello. Tieni l’alimentatore collegato.

## Sviluppo

```bash
npm test
npm run dev
```

La dev server ascolta su `0.0.0.0:47821`.

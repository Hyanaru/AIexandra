# A.I.exandra

Dashboard sul portatile con RTX 3050 da 4 GB. La chat parla con Qwen 2.5 3B tramite Ollama, in locale. Sveglie e calendario stanno sul PC. WhatsApp e Telegram passano da OpenClaw.

Il portatile deve restare acceso e collegato all’alimentatore. Una sveglia di A.I.exandra non è la sveglia di Android: arriva nella dashboard e, se li hai collegati, su Telegram o WhatsApp.

La cartella del progetto su questo PC è:

```text
C:\percorso\AIexandra
```

I comandi qui sotto usano quel percorso. La finestra di PowerShell che avvia il programma va lasciata aperta.

## Cosa sa fare

- Risponde in italiano con Qwen 2.5 3B, sul portatile, senza inviare la chat a un servizio esterno.
- Crea, elenca e cancella sveglie. All’ora prevista scrive in dashboard e, se configurati, su Telegram e WhatsApp.
- Crea, elenca e cancella eventi di calendario, in ora di Roma.
- Pubblica il calendario su `/api/calendar.ics`, così il telefono può iscriversi.
- Invia un WhatsApp o un messaggio Telegram quando glielo chiedi in chat.
- Riceve le stesse richieste da Telegram e, con OpenClaw, da WhatsApp.
- Si apre dal telefono sulla stessa Wi-Fi, porta 47821, dopo il codice `APP_TOKEN`.
- Legge le note del vault Obsidian e, se glielo chiedi, ne scrive di nuove in `obsidian\Memoria`.

Frasi che esegue subito, senza passare dal modello:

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
- `ricorda che domani porto il pane`
- `scrivi una nota Spesa: latte e pane`
- `cosa ricordi`

Le altre frasi vanno a Qwen.

## 1. Installa i programmi, una volta sola

1. Installa [Node.js 22](https://nodejs.org/). Chiudi e riapri PowerShell, poi controlla:

```powershell
node -v
npm -v
```

2. Installa [Ollama](https://ollama.com/). Chiudi e riapri PowerShell, poi controlla:

```powershell
ollama --version
```

## 2. Controlla la cartella

```powershell
cd "C:\percorso\AIexandra"
dir package.json
```

Deve comparire `package.json`. Se PowerShell dice che il percorso non esiste, crea la cartella sul Desktop e mettici i file del progetto prima di continuare. OneDrive a volte blocca i file mentre sincronizza: se `npm install` fallisce con un errore di file in uso, metti in pausa la sincronizzazione di quella cartella e rilancia.

## 3. Crea il file .env

Il file esempio è `.env.example`, nella stessa cartella. Non contiene segreti veri.

```powershell
cd "C:\percorso\AIexandra"
Copy-Item .env.example .env
notepad .env
```

Salva e chiudi il Blocco note. Come minimo cambia `APP_TOKEN`: è il codice della dashboard. Le altre variabili hanno già un valore usabile per l’avvio solo con Ollama. Telegram e WhatsApp si compilano nei passi 6 e 7.

| Variabile | A cosa serve | Valore per partire |
| --- | --- | --- |
| `APP_TOKEN` | Codice di accesso a dashboard e calendario. Obbligatorio. | Una stringa lunga tua, non quella dell’esempio. |
| `OLLAMA_HOST` | Dove risponde Ollama. | `http://127.0.0.1:11434` |
| `OLLAMA_MODEL` | Modello locale. | `qwen2.5:3b` |
| `OLLAMA_NUM_CTX` | Memoria di contesto. Su 4 GB di VRAM resta 4096. | `4096` |
| `PORT` | Porta della dashboard. | `47821` |
| `TZ` | Fuso di sveglie ed eventi. | `Europe/Rome` |
| `AIEXANDRA_DATA_PATH` | File JSON di sveglie, eventi e messaggi. | `C:/percorso/AIexandra/data/aiexandra.json` |
| `TELEGRAM_BOT_TOKEN` | Token del bot, da `@BotFather`. Vuoto se non usi Telegram. | vuoto |
| `TELEGRAM_ALLOWED_USER_IDS` | Id numerici autorizzati, separati da virgola. | vuoto |
| `TELEGRAM_TRANSPORT` | `direct` lo legge A.I.exandra. `openclaw` lo legge OpenClaw. | `direct` |
| `TELEGRAM_INBOX` | Cartella in cui il bot salva i file ricevuti. Vuota: cartella `Telegram` del progetto. | vuoto |
| `WHATSAPP_NOTIFY_TO` | Numero che riceve le sveglie, con prefisso. | vuoto |
| `WHATSAPP_ALLOW_FROM` | Numero autorizzato a scrivere all’assistente. | vuoto |
| `OPENCLAW_BIN` | Comando di OpenClaw. | `openclaw` |
| `OPENCLAW_GATEWAY_TOKEN` | Codice del gateway OpenClaw. Se lo lasci vuoto, `scripts\configura-openclaw.mjs` ne scrive uno. | vuoto |

Se cambi `APP_TOKEN` o un’altra variabile, ferma la finestra con Ctrl+C e rilancia lo script del passo 4. Il programma legge `.env` all’avvio.

## 4. Primo avvio e avvii successivi

```powershell
powershell -ExecutionPolicy Bypass -File "C:\percorso\AIexandra\scripts\avvia.ps1"
```

Lo script entra in quella cartella, crea `.env` dal file esempio se manca, installa le dipendenze, scarica `qwen2.5:3b`, apre la porta TCP 47821 nel firewall di Windows e avvia la dashboard. La prima volta il download del modello richiede alcuni minuti.

Quando in finestra compare l’avvio di Next, sul portatile apri:

```text
http://aiexandra.it
```

Una parola sola, senza punto, il browser la manda alla ricerca. `aiexandra.it` è il nome locale: sul PC va scritto una volta nel file hosts, sul telefono il DNS del Wi-Fi deve essere l’indirizzo del PC, per esempio `192.168.1.190`. In Android disattiva anche il DNS privato. Mentre A.I.exandra è spenta, rimetti il DNS del telefono su Automatico, altrimenti la rete non risolve più i siti. `http://127.0.0.1:47821` resta valido.

Inserisci il valore di `APP_TOKEN`. Per spegnere A.I.exandra, nella finestra di PowerShell premi Ctrl+C. Per riaccenderla, rilancia lo stesso comando.

Se lo script dice che Ollama non è nel PATH, installa Ollama, apri una PowerShell nuova e rilancia. Se il telefono non si collega, rilancia lo script da una PowerShell aperta come amministratore, così può creare la regola firewall `A.I.exandra 47821`.

## 5. Dal telefono

Nella scheda Agenda compare un indirizzo del tipo `http://192.168.1.20:47821`. Aprilo dal telefono e inserisci lo stesso `APP_TOKEN`. Per questo indirizzo, telefono e portatile devono essere sulla stessa rete.

Fuori casa serve Tailscale. Sul portatile, alla prima apertura, accedi con un account Tailscale. Sul telefono installa l’app Tailscale e accedi con lo stesso account. Con l’app accesa apri `http://aiexandra.it`: il nome punta al portatile attraverso Tailscale. Resta visibile solo ai dispositivi di quell’account, e chiede comunque `APP_TOKEN`.

Il calendario del telefono può iscriversi a:

```text
http://IP-DEL-PC:47821/api/calendar.ics?token=IL_TUO_APP_TOKEN
```

Sostituisci IP e codice. Il link contiene il codice di accesso: non inviarlo in una chat.

## 6. Telegram

1. Su Telegram apri `@BotFather`, invia `/newbot`, scegli nome e username, copia il token.
2. Apri una chat con il bot appena creato e invia `/start`.
3. Apri `@userinfobot` e copia il tuo id numerico.
4. In `.env` compila:

```text
TELEGRAM_BOT_TOKEN=il-token-di-botfather
TELEGRAM_ALLOWED_USER_IDS=il-tuo-id
TELEGRAM_TRANSPORT=direct
```

5. Ferma A.I.exandra con Ctrl+C e rilancia `scripts\avvia.ps1`.
6. Scrivi al bot le stesse frasi della dashboard, per esempio `sveglia alle 7:30`.
7. File, foto, video e vocali inviati al bot finiscono sul PC. Senza `TELEGRAM_INBOX` la cartella è `AIexandra\Telegram`. Telegram consente al bot di scaricare al massimo 20 MB.

`direct` fa il polling dentro A.I.exandra. Se lo stesso bot è attivo anche in OpenClaw, uno dei due smette di ricevere. In quel caso metti `TELEGRAM_TRANSPORT=openclaw` e tieni acceso il gateway. Il bot scrive solo a chi ha già aperto la chat con lui. Per scrivere a un numero qualsiasi usa WhatsApp.

## 7. Obsidian

Il vault è la cartella `obsidian` del progetto. Qwen, nelle risposte libere, legge le note Markdown che ci trova. Per scriverne una: `ricorda che domani porto il pane`, oppure `scrivi una nota Spesa: latte e pane`. I file nuovi stanno in `obsidian\Memoria` e compaiono in Obsidian. `cosa ricordi` e `leggi la nota Spesa` usano quei file, senza far inventare il testo a Qwen.

## 8. Google Calendar

Il collegamento si fa dal PC, su `http://127.0.0.1:47821`, con il pulsante Collega Google Calendar. Se la schermata di consenso OAuth resta in stato Test, Google revoca il permesso dopo 7 giorni e gli inviti smettono di partire. Per evitarlo, in Google Cloud passa il pubblico da Test a In produzione. L’app può restare non verificata: all’accesso si preme Avanzate e si continua.

## 9. WhatsApp, con OpenClaw

WhatsApp non parte da solo. Serve OpenClaw, un QR e un numero. Meglio un numero dedicato. Con il tuo numero personale puoi usare la chat con te stesso.

In una seconda finestra di PowerShell:

```powershell
cd "C:\percorso\AIexandra"
npm install -g openclaw
node scripts/configura-openclaw.mjs
openclaw plugins install @openclaw/whatsapp
openclaw channels login --channel whatsapp
openclaw gateway
```

Al login compare un QR: aprilo da WhatsApp sul telefono, Dispositivi collegati, Collega un dispositivo. Lascia aperta anche questa finestra.

Poi in `.env`:

```text
WHATSAPP_ALLOW_FROM=+39XXXXXXXXXX
WHATSAPP_NOTIFY_TO=+39XXXXXXXXXX
```

`WHATSAPP_ALLOW_FROM` è il numero autorizzato a comandare l’assistente. `WHATSAPP_NOTIFY_TO` è il numero che riceve le sveglie. Riavvia A.I.exandra dopo averli scritti.

Dalla dashboard: `manda un whatsapp a +393331234567 dicendo arrivo tra dieci minuti`.

Da WhatsApp, dopo il QR, puoi scrivere `sveglia alle 7` o `aggiungi evento dentista domani alle 15:30`. OpenClaw usa le skill in `skills/` e lo script `scripts\agenda.mjs`, così l’agenda è la stessa della dashboard.

## Da fuori casa

WhatsApp e Telegram non hanno bisogno di una porta sul router: il portatile esce lui verso i loro server.

La pagina web, da fuori casa, sì. Nel router inoltra solo TCP 47821 verso l’IP fisso del portatile. Non inoltrare la porta 18789 di OpenClaw: quel gateway può eseguire comandi. Tieni un `APP_TOKEN` lungo e non pubblicare il link.

## Hardware

`qwen2.5:3b` pesa circa 1,9 GB e resta sulla RTX 3050. Non alzare `OLLAMA_NUM_CTX` sopra 4096 se la scheda ha 4 GB. Chiudi il browser pesante prima di caricare il modello.

## Sviluppo

Dalla cartella del progetto:

```powershell
npm test
npm run dev
```

Il dev server ascolta su `0.0.0.0:47821`.

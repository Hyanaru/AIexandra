---
name: messaggi
description: Invia un messaggio WhatsApp o Telegram tramite OpenClaw.
---

# Messaggi WhatsApp e Telegram

Per scrivere a qualcuno, usa il comando OpenClaw. Non dire di aver inviato il messaggio se il comando fallisce.

WhatsApp, numero con prefisso internazionale:

```bash
openclaw message send --channel whatsapp --target +393331234567 --message "Arrivo tra dieci minuti"
```

Telegram, chat id oppure @nomeutente di qualcuno che ha già aperto il bot:

```bash
openclaw message send --channel telegram --target 123456789 --message "Porto il pane"
```

Se il comando dice che il canale non è collegato, spiega che WhatsApp si collega con `openclaw channels login --channel whatsapp` e che il gateway deve essere avviato.

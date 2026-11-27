export async function askOllama(text, history, agendaSummary, memory = "", env = process.env) {
  const host = (env.OLLAMA_HOST || "http://127.0.0.1:11434").replace(/\/$/, "");
  const model = env.OLLAMA_MODEL || "qwen2.5:3b";
  const numCtx = Number(env.OLLAMA_NUM_CTX || 4096);
  const messages = [
    {
      role: "system",
      content: [
        "Sei A.I.exandra, l'assistente sul portatile. Rispondi in italiano, in frasi brevi.",
        `Il modello è ${model}, in locale tramite Ollama. Non inventare sveglie o eventi: se ti chiedono di impostarli e non li vedi già nell'agenda, di' di ripetere la frase con l'ora, per esempio «sveglia alle 7:30» o «aggiungi evento dentista domani alle 15».`,
        "Per scrivere su WhatsApp serve OpenClaw collegato con il QR. Per Telegram il bot risponde a chi gli scrive.",
        "La memoria è il vault Obsidian. Usa solo le note qui sotto, non inventarne. Per salvarne una, l'utente scrive «ricorda che …» oppure «scrivi una nota Nome: testo».",
        memory ? `Note nel vault:\n${memory}` : "Note nel vault: nessuna.",
        agendaSummary ? `Agenda attuale:\n${agendaSummary}` : "Agenda attuale: vuota.",
      ].join("\n"),
    },
    ...history.slice(-8).map((message) => ({ role: message.role, content: message.text })),
    { role: "user", content: text },
  ];

  let response;
  try {
    response = await fetch(`${host}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        options: { num_ctx: numCtx, temperature: 0.4, num_predict: 400 },
      }),
    });
  } catch {
    throw new Error(
      `Ollama non risponde su ${host}. Avvia Ollama sul portatile e scarica il modello con: ollama pull ${model}`,
    );
  }
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Ollama ha risposto ${response.status}. ${body.slice(0, 280)}`);
  }
  const payload = await response.json();
  const content = payload?.message?.content?.trim();
  if (!content) throw new Error("Ollama ha risposto senza testo.");
  return content;
}

export async function ollamaHealthy(env = process.env) {
  const host = (env.OLLAMA_HOST || "http://127.0.0.1:11434").replace(/\/$/, "");
  const model = env.OLLAMA_MODEL || "qwen2.5:3b";
  try {
    const response = await fetch(`${host}/api/tags`);
    if (!response.ok) return { ok: false, model, host };
    const payload = await response.json();
    const names = (payload.models || []).map((item) => item.name);
    const pulled = names.some((name) => name === model || name.startsWith(`${model}:`));
    return { ok: true, model, host, pulled, names };
  } catch {
    return { ok: false, model, host, pulled: false, names: [] };
  }
}

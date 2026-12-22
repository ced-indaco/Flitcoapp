import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const app = express();
app.use(express.json({ limit: "2mb" }));

interface AciLookupRequest {
  marca?: string;
  modello?: string;
  allestimento?: string;
  alimentazione?: string;
  anno?: number | string;
  kmAnnui?: number;
  potenzaCv?: number | string;
  cilindrata?: number | string;
}

app.post("/api/aci-cost", async (req, res) => {
  const body = (req.body || {}) as AciLookupRequest;
  const marca = String(body.marca || "").trim();
  const modello = String(body.modello || "").trim();
  const allestimento = String(body.allestimento || "").trim();
  const alimentazione = String(body.alimentazione || "").trim();
  const anno = body.anno ? Number(body.anno) : undefined;
  const kmAnnui = body.kmAnnui ? Number(body.kmAnnui) : 15000;
  const potenzaCv = body.potenzaCv ? String(body.potenzaCv).trim() : "";
  const cilindrata = body.cilindrata ? String(body.cilindrata).trim() : "";

  if (!marca || !modello) {
    res.status(400).json({
      error: "Specificare almeno marca e modello del veicolo per consultare le tabelle ACI.",
    });
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error:
        "Chiave API non configurata sul server. Verifica le impostazioni in Settings > Secrets.",
    });
    return;
  }

  try {
    const vehicleDesc = [
      `${marca} ${modello}`,
      allestimento,
      alimentazione ? `alimentazione ${alimentazione}` : "",
      anno ? `anno ${anno}` : "",
      cilindrata ? `cilindrata ${cilindrata} cc` : "",
      potenzaCv ? `potenza ${potenzaCv} CV` : "",
    ]
      .filter(Boolean)
      .join(", ");

    const prompt = [
      `Cerca il costo chilometrico ufficiale dalle Tabelle ACI ("Costi chilometrici" pubblicate su aci.it, servizi.aci.it o Gazzetta Ufficiale / Motorizzazione) per il seguente veicolo: ${vehicleDesc}.`,
      `Fascia di percorrenza richiesta: ${kmAnnui} km/anno (se disponibile nelle tabelle ufficiali fringe benefit o calcolo costi chilometrici ACI).`,
      `Restituisci esclusivamente i dati trovati nelle fonti ufficiali con il costo per chilometro in euro (numero decimale con punto, es. 0.4823), l'anno della tabella ACI, la quota fissa e variabile se reperibili, il nome esatto della voce ACI corrispondente, l'URL ufficiale ACI/fonte e una breve nota esplicativa in italiano.`,
      `Se il modello esatto non compare verbatim, indica la versione più vicina presente nelle tabelle ACI specificandolo chiaramente nella nota.`,
    ].join("\n");

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: prompt,
      tools: [{ type: "google_search" }],
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            costoPerKm: {
              type: "number",
              description: "Costo chilometrico ACI in euro al km (es. 0.4825). Usa 0 se non reperito.",
            },
            quotaFissaPerKm: {
              type: "number",
              description: "Quota fissa annua rapportata a km se disponibile, altrimenti 0.",
            },
            quotaVariabilePerKm: {
              type: "number",
              description: "Quota variabile (carburante/manutenzione/pneumatici) per km se disponibile, altrimenti 0.",
            },
            voceAci: {
              type: "string",
              description: "Denominazione della versione veicolo nelle tabelle ACI.",
            },
            annoTabella: {
              type: "integer",
              description: "Anno di riferimento della tabella ACI (es. 2025 o 2026).",
            },
            fasciaKm: {
              type: "integer",
              description: "Percorrenza annua di riferimento in km (es. 15000).",
            },
            fonteTitolo: {
              type: "string",
              description: "Titolo della fonte ufficiale consultata (es. Tabelle ACI 2025 - aci.it).",
            },
            fonteUrl: {
              type: "string",
              description: "URL della fonte ufficiale se disponibile.",
            },
            nota: {
              type: "string",
              description: "Breve nota in italiano sulla corrispondenza modello/versione e sulla validità del valore.",
            },
          },
          required: ["costoPerKm", "voceAci", "annoTabella", "fasciaKm", "fonteTitolo", "nota"],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || "";
    if (!rawText) {
      res.status(502).json({
        error: "Risposta vuota durante la consultazione delle tabelle ACI.",
      });
      return;
    }

    const parsed = JSON.parse(rawText) as {
      costoPerKm: number;
      quotaFissaPerKm?: number;
      quotaVariabilePerKm?: number;
      voceAci: string;
      annoTabella: number;
      fasciaKm: number;
      fonteTitolo: string;
      fonteUrl?: string;
      nota: string;
    };

    const sources: Array<{ url: string; title?: string }> = [];
    const seenUrls = new Set<string>();
    for (const step of interaction.steps ?? []) {
      if (step.type === "model_output") {
        for (const block of step.content ?? []) {
          if (block.type === "text") {
            for (const ann of block.annotations ?? []) {
              if (ann.type === "url_citation" && ann.url && !seenUrls.has(ann.url)) {
                seenUrls.add(ann.url);
                sources.push({ url: ann.url, title: ann.title });
              }
            }
          }
        }
      }
    }

    if (parsed.fonteUrl && !seenUrls.has(parsed.fonteUrl)) {
      sources.unshift({ url: parsed.fonteUrl, title: parsed.fonteTitolo });
    }

    res.json({
      ...parsed,
      sources,
      aggiornatoIl: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Errore ricerca ACI:", message);
    if (message.includes("RESOURCE_EXHAUSTED") || message.includes("429")) {
      res.status(429).json({
        error:
          "Quota di richieste temporaneamente esaurita per il servizio di ricerca ACI. Riprova tra qualche istante.",
      });
      return;
    }
    res.status(502).json({
      error: `Impossibile recuperare il costo chilometrico ACI: ${message}`,
    });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`FLITCO server attivo su http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Errore avvio server:", err);
  process.exit(1);
});

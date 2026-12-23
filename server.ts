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
app.use("/api/ocr-document", express.json({ limit: "6mb" }));
app.use("/api/ocr-insurance", express.json({ limit: "6mb" }));
app.use(express.json({ limit: "2mb" }));

app.get("/favicon.ico", (_req, res) => {
  const iconPath = path.resolve(__dirname, "public/assets/aistudio/flitco_icona_dark_49692607.png");
  if (fs.existsSync(iconPath)) {
    res.sendFile(iconPath);
    return;
  }
  res.status(204).end();
});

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

interface OcrDocumentRequest {
  imageBase64?: string;
  mimeType?: string;
  hintTipo?: "rifornimento" | "officina";
}

const ALLOWED_OCR_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_OCR_BASE64_LENGTH = 4_500_000;

function nullableString(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === "null" || trimmed.toLowerCase() === "n/d") return null;
  return trimmed.slice(0, maxLen);
}

function nullableNumber(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < min || value > max) return null;
  return Math.round(value * 100) / 100;
}

function normalizeIsoDate(value: unknown): string | null {
  const s = nullableString(value, 32);
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const itMatch = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (itMatch) {
    const dd = itMatch[1].padStart(2, "0");
    const mm = itMatch[2].padStart(2, "0");
    const yyyy = itMatch[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  return null;
}

app.post("/api/ocr-document", async (req, res) => {
  const body = (req.body || {}) as OcrDocumentRequest;
  const rawInput = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
  const hintTipo =
    body.hintTipo === "officina"
      ? "officina"
      : body.hintTipo === "rifornimento"
        ? "rifornimento"
        : undefined;

  if (!rawInput) {
    res.status(400).json({ error: "Nessuna immagine caricata per la lettura OCR." });
    return;
  }

  let mimeType = typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
  let base64Data = rawInput;

  const dataUrlMatch = rawInput.match(/^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1].toLowerCase();
    base64Data = dataUrlMatch[2].replace(/\s+/g, "");
  } else {
    base64Data = rawInput.replace(/\s+/g, "");
  }

  if (!ALLOWED_OCR_MIME_TYPES.has(mimeType)) {
    res.status(400).json({
      error: "Formato immagine non supportato. Usa un file JPG, PNG o WebP.",
    });
    return;
  }

  if (!base64Data || base64Data.length > MAX_OCR_BASE64_LENGTH || !/^[A-Za-z0-9+/=]+$/.test(base64Data)) {
    res.status(400).json({
      error: "Immagine non valida o troppo pesante (massimo ~3 MB).",
    });
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: "Servizio OCR non disponibile sul server (variabile GEMINI_API_KEY mancante).",
    });
    return;
  }

  try {
    const prompt = [
      "Analizza questa immagine di uno scontrino carburante o di una fattura/ricevuta officina italiana.",
      hintTipo ? `Suggerimento utente sul tipo documento: ${hintTipo}.` : "",
      "REGOLE TASSATIVE:",
      "1. Estrai SOLO i dati chiaramente leggibili nell'immagine.",
      "2. NON inventare, NON stimare e NON dedurre mai valori mancanti o illeggibili.",
      "3. Per ogni campo testuale non leggibile o assente restituisci stringa vuota \"\".",
      "4. Per ogni campo numerico non leggibile o assente restituisci -1.",
      "5. Formato data richiesto: YYYY-MM-DD (se presente solo parziale o illeggibile, restituisci \"\").",
      "6. Importo totale in euro comprensivo di IVA. IVA in euro (importo imposta), oppure aliquotaIva se esplicitamente indicata (es. 22).",
      "7. Targa veicolo in maiuscolo senza spazi inutili se visibile (es. FM809YF), altrimenti \"\".",
      "8. Se si tratta di carburante, estrai anche i litri (numero decimale). Se è una fattura officina senza carburante, usa -1 per litri.",
    ]
      .filter(Boolean)
      .join("\n");

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: [
        { type: "image", mime_type: mimeType as "image/jpeg" | "image/png" | "image/webp", data: base64Data },
        { type: "text", text: prompt },
      ],
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            tipoDocumento: {
              type: "string",
              enum: ["rifornimento", "officina"],
              description: "Classificazione del documento caricato.",
            },
            data: {
              type: "string",
              description: "Data del documento in formato YYYY-MM-DD, oppure \"\" se non leggibile.",
            },
            importo: {
              type: "number",
              description: "Importo totale in euro IVA inclusa, oppure -1 se non leggibile.",
            },
            litri: {
              type: "number",
              description: "Litri di carburante erogati, oppure -1 se assente/non applicabile/illeggibile.",
            },
            iva: {
              type: "number",
              description: "Importo IVA in euro se leggibile, oppure -1 se assente/illeggibile.",
            },
            aliquotaIva: {
              type: "number",
              description: "Aliquota IVA percentuale (es. 22), oppure -1 se assente/illeggibile.",
            },
            targa: {
              type: "string",
              description: "Targa del veicolo se stampata/visibile, altrimenti \"\".",
            },
            fornitore: {
              type: "string",
              description: "Nome stazione di servizio o officina se leggibile, altrimenti \"\".",
            },
            km: {
              type: "number",
              description: "Chilometraggio se riportato sul documento, altrimenti -1.",
            },
            note: {
              type: "string",
              description: "Breve sintesi dei lavori o carburante letto, oppure \"\" se non leggibile.",
            },
          },
          required: ["tipoDocumento", "data", "importo", "litri", "iva", "aliquotaIva", "targa", "fornitore", "km", "note"],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || "";
    if (!rawText) {
      res.status(502).json({
        error: "Il servizio OCR non ha restituito risultati leggibili.",
      });
      return;
    }

    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    const tipoDocumento: "rifornimento" | "officina" =
      parsed.tipoDocumento === "officina"
        ? "officina"
        : parsed.tipoDocumento === "rifornimento"
          ? "rifornimento"
          : hintTipo || "rifornimento";

    const rawTarga = nullableString(parsed.targa, 20);
    const targa = rawTarga ? rawTarga.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) || null : null;

    const kmNum = nullableNumber(parsed.km, 0, 2_000_000);

    res.json({
      tipoDocumento,
      data: normalizeIsoDate(parsed.data),
      importo: nullableNumber(parsed.importo, 0, 200_000),
      litri: nullableNumber(parsed.litri, 0, 2_000),
      iva: nullableNumber(parsed.iva, 0, 100_000),
      aliquotaIva: nullableNumber(parsed.aliquotaIva, 0, 100),
      targa,
      fornitore: nullableString(parsed.fornitore, 160),
      km: kmNum !== null ? Math.round(kmNum) : null,
      note: nullableString(parsed.note, 600),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Errore OCR documento:", message);
    if (message.includes("RESOURCE_EXHAUSTED") || message.includes("429")) {
      res.status(429).json({
        error: "Quota OCR temporaneamente esaurita. Riprova tra qualche istante.",
      });
      return;
    }
    res.status(502).json({
      error: "Impossibile analizzare l'immagine del documento. Puoi comunque inserire i dati manualmente.",
    });
  }
});

interface OcrInsuranceRequest {
  imageBase64?: string;
  mimeType?: string;
}

const VALID_POLICY_TYPES = new Set([
  "RCA",
  "RCA + Furto/Incendio",
  "Kasko Completa",
  "Mini Kasko",
]);

const VALID_FRAZIONAMENTI = new Set(["Annuale", "Semestrale", "Trimestrale"]);

app.post("/api/ocr-insurance", async (req, res) => {
  const body = (req.body || {}) as OcrInsuranceRequest;
  const rawInput = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";

  if (!rawInput) {
    res.status(400).json({ error: "Nessuna immagine caricata per la lettura della vetrofania." });
    return;
  }

  let mimeType = typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
  let base64Data = rawInput;

  const dataUrlMatch = rawInput.match(/^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1].toLowerCase();
    base64Data = dataUrlMatch[2].replace(/\s+/g, "");
  } else {
    base64Data = rawInput.replace(/\s+/g, "");
  }

  if (!ALLOWED_OCR_MIME_TYPES.has(mimeType)) {
    res.status(400).json({
      error: "Formato immagine non supportato. Usa un file JPG, PNG o WebP.",
    });
    return;
  }

  if (!base64Data || base64Data.length > MAX_OCR_BASE64_LENGTH || !/^[A-Za-z0-9+/=]+$/.test(base64Data)) {
    res.status(400).json({
      error: "Immagine non valida o troppo pesante (massimo ~3 MB).",
    });
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: "Servizio di lettura vetrofania non disponibile sul server (variabile GEMINI_API_KEY mancante).",
    });
    return;
  }

  try {
    const prompt = [
      "Analizza questa immagine di una vetrofania / contrassegno / certificato di assicurazione auto italiana.",
      "REGOLE TASSATIVE:",
      "1. Estrai SOLO i dati chiaramente leggibili nell'immagine.",
      "2. NON inventare, NON stimare e NON dedurre mai valori mancanti o illeggibili.",
      "3. Per ogni campo testuale non leggibile o assente restituisci stringa vuota \"\".",
      "4. Per premioAnnuo se non leggibile o assente restituisci -1.",
      "5. Formato date richiesto: YYYY-MM-DD (se solo mese/anno o illeggibile, restituisci \"\").",
      "6. Targa in maiuscolo senza spazi (es. FM809YF), numeroPolizza senza spazi superflui.",
      "7. tipologia: scegli tra \"RCA\", \"RCA + Furto/Incendio\", \"Kasko Completa\", \"Mini Kasko\", oppure \"\" se non chiaramente indicata.",
      "8. frazionamento: scegli tra \"Annuale\", \"Semestrale\", \"Trimestrale\", oppure \"\" se non indicato.",
    ].join("\n");

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: [
        { type: "image", mime_type: mimeType as "image/jpeg" | "image/png" | "image/webp", data: base64Data },
        { type: "text", text: prompt },
      ],
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            targa: {
              type: "string",
              description: "Targa veicolo in maiuscolo se visibile, altrimenti \"\".",
            },
            compagnia: {
              type: "string",
              description: "Nome della compagnia assicurativa, oppure \"\" se illeggibile.",
            },
            numeroPolizza: {
              type: "string",
              description: "Numero polizza assicurativa, oppure \"\" se illeggibile.",
            },
            tipologia: {
              type: "string",
              description: "Una tra: RCA, RCA + Furto/Incendio, Kasko Completa, Mini Kasko, oppure \"\".",
            },
            dataInizio: {
              type: "string",
              description: "Data decorrenza in formato YYYY-MM-DD, oppure \"\" se illeggibile.",
            },
            dataScadenza: {
              type: "string",
              description: "Data scadenza copertura in formato YYYY-MM-DD, oppure \"\" se illeggibile.",
            },
            premioAnnuo: {
              type: "number",
              description: "Premio annuo in euro se riportato, altrimenti -1.",
            },
            massimale: {
              type: "string",
              description: "Massimale se riportato (es. 10.000.000 €), altrimenti \"\".",
            },
            frazionamento: {
              type: "string",
              description: "Annuale, Semestrale o Trimestrale se leggibile, altrimenti \"\".",
            },
            note: {
              type: "string",
              description: "Brevi annotazioni utili lette sulla vetrofania/certificato (es. contraente, carta verde, periodo di copertura), altrimenti \"\".",
            },
          },
          required: [
            "targa",
            "compagnia",
            "numeroPolizza",
            "tipologia",
            "dataInizio",
            "dataScadenza",
            "premioAnnuo",
            "massimale",
            "frazionamento",
            "note",
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || "";
    if (!rawText) {
      res.status(502).json({
        error: "Il servizio OCR non ha restituito risultati leggibili per la vetrofania.",
      });
      return;
    }

    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    const rawTarga = nullableString(parsed.targa, 20);
    const targa = rawTarga ? rawTarga.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) || null : null;
    const rawNumero = nullableString(parsed.numeroPolizza, 80);
    const numeroPolizza = rawNumero ? rawNumero.toUpperCase().replace(/\s+/g, "") : null;
    const rawTipo = nullableString(parsed.tipologia, 40);
    const tipologia = rawTipo && VALID_POLICY_TYPES.has(rawTipo) ? rawTipo : null;
    const rawFraz = nullableString(parsed.frazionamento, 24);
    const frazionamento = rawFraz && VALID_FRAZIONAMENTI.has(rawFraz) ? rawFraz : null;

    res.json({
      targa,
      compagnia: nullableString(parsed.compagnia, 120),
      numeroPolizza,
      tipologia,
      dataInizio: normalizeIsoDate(parsed.dataInizio),
      dataScadenza: normalizeIsoDate(parsed.dataScadenza),
      premioAnnuo: nullableNumber(parsed.premioAnnuo, 0, 100_000),
      massimale: nullableString(parsed.massimale, 60),
      frazionamento,
      note: nullableString(parsed.note, 600),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Errore OCR vetrofania:", message);
    if (message.includes("RESOURCE_EXHAUSTED") || message.includes("429")) {
      res.status(429).json({
        error: "Quota OCR temporaneamente esaurita. Riprova tra qualche istante.",
      });
      return;
    }
    res.status(502).json({
      error: "Impossibile analizzare la foto della vetrofania. Puoi comunque inserire i dati manualmente.",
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

import type { LeadTier } from "./types";
import type { RawScrapedBusiness, WebsiteSignals } from "./apify";

export interface EnrichedScrapedBusiness {
  index: number;
  business: RawScrapedBusiness;
  signals: WebsiteSignals;
}

export interface QualifiedLeadOutput {
  index: number;
  tier: LeadTier;
  fit_score: number;
  contact_name: string;
  contact_role: string;
  trigger_note: string;
  proof_client: string;
  ai_rationale: string;
}

function getGeminiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ""
  ).trim();
}

function getOpenAiKey(): string {
  return (process.env.OPENAI_API_KEY || "").trim();
}

export function getConfiguredAiProvider(): "gemini" | "openai" | null {
  if (getGeminiKey()) return "gemini";
  if (getOpenAiKey()) return "openai";
  return null;
}

function inferNameFromEmail(email: string): string {
  if (!email || !email.includes("@")) return "Leadership Team";
  const local = email.split("@")[0].toLowerCase();
  const generic = new Set([
    "info",
    "contact",
    "hello",
    "sales",
    "support",
    "admin",
    "office",
    "team",
    "marketing",
    "frontdesk",
    "appointments",
    "intake",
  ]);
  if (generic.has(local)) return "Leadership Team";
  const parts = local
    .split(/[._-]+/)
    .filter((p) => p.length > 1 && !/^\d+$/.test(p));
  if (parts.length === 0) return "Leadership Team";
  return parts
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

function fallbackProofClient(vertical: string, category: string): string {
  const v = `${vertical} ${category}`.toLowerCase();
  if (v.includes("solar") || v.includes("energy") || v.includes("hvac")) {
    return "ATMA Energy";
  }
  if (
    v.includes("medical") ||
    v.includes("clinic") ||
    v.includes("ortho") ||
    v.includes("health") ||
    v.includes("dental") ||
    v.includes("spa")
  ) {
    return "Guadalupe Regional Medical Center";
  }
  if (
    v.includes("bank") ||
    v.includes("finance") ||
    v.includes("law") ||
    v.includes("attorney") ||
    v.includes("insurance")
  ) {
    return "RBFCU";
  }
  return "MK Marlow";
}

function buildSystemPrompt(vertical: string): string {
  return `You are the B2B outbound research strategist for Media Bar Productions in San Antonio, TX (commercial video production, brand films, project showcases, recruiting videos, and event/gala coverage — $5k–$25k engagements).
You are evaluating scraped local businesses in the "${vertical}" vertical to qualify them for cold outreach.

For EACH business in the input array, return an object in the JSON array "leads" with:
- "index": exact integer index from input
- "tier": "A" (80-100: established local B2B/high-ticket organization, strong reviews, clear brand film, project showcase, recruiting, or event video opportunity), "B" (60-79: solid fit), or "C" (0-59: franchise/national chain, tiny solo shop, or weak fit)
- "fit_score": integer 0 to 100
- "contact_name": infer a realistic person's name ONLY if clearly present in the email address (e.g. sarah.jones@ -> "Sarah Jones"); otherwise use "Leadership Team"
- "contact_role": short role like "Owner / Managing Partner" or "Marketing Lead"
- "trigger_note": a crisp, natural 6-14 word 3x3 research hook that reads cleanly after "quick question re: " and "Noticed " (no quotes, no trailing period). Example: "your 240+ 5-star reviews in San Antonio & commercial project portfolio" or "your Stone Oak orthopedic practice growth & video-free homepage"
- "proof_client": pick the single best local proof client from: "MK Marlow" (construction/industrial/B2B), "RBFCU" (corporate/financial/healthcare/regional brands), "Alamo Heights School Foundation" (events/galas/nonprofits/education), "ATMA Energy" (solar/home services/trades), "Guadalupe Regional Medical Center" (medical/healthcare/clinics/med spas)
- "ai_rationale": 1 concise sentence explaining the score and commercial video production opportunity (brand film, project showcase, recruiting, or event coverage).

Return ONLY valid JSON of the shape: { "leads": [ ... ] }.`;
}

const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-flash-latest",
  "gemini-2.5-flash",
] as const;

async function callGemini(
  systemPrompt: string,
  userPayload: string
): Promise<QualifiedLeadOutput[]> {
  const apiKey = getGeminiKey();
  let lastError = "Gemini request failed.";

  for (const model of GEMINI_MODELS) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPayload }] }],
          generationConfig: {
            temperature: 0.3,
            responseMimeType: "application/json",
          },
        }),
        cache: "no-store",
      }
    );

    const data = (await res.json().catch(() => ({}))) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      lastError = data.error?.message || `Gemini (${model}) failed (${res.status}).`;
      continue;
    }

    const rawText = (data.candidates?.[0]?.content?.parts?.[0]?.text || "")
      .replace(/^```json\s*/i, "")
      .replace(/```\s*$/i, "")
      .trim();
    const parsed = JSON.parse(rawText) as { leads?: QualifiedLeadOutput[] };
    return Array.isArray(parsed.leads) ? parsed.leads : [];
  }

  throw new Error(lastError);
}

async function callOpenAi(
  systemPrompt: string,
  userPayload: string
): Promise<QualifiedLeadOutput[]> {
  const apiKey = getOpenAiKey();
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.3,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPayload },
      ],
    }),
    cache: "no-store",
  });

  const data = (await res.json().catch(() => ({}))) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new Error(
      data.error?.message || `OpenAI API failed (${res.status}).`
    );
  }

  const rawText = data.choices?.[0]?.message?.content || "";
  const parsed = JSON.parse(rawText) as { leads?: QualifiedLeadOutput[] };
  return Array.isArray(parsed.leads) ? parsed.leads : [];
}

function buildHeuristicFallback(
  items: EnrichedScrapedBusiness[],
  vertical: string
): QualifiedLeadOutput[] {
  return items.map(({ index, business, signals }) => {
    const score = Math.min(
      95,
      50 +
        (business.reviewsCount >= 50 ? 20 : business.reviewsCount >= 15 ? 10 : 0) +
        (!signals.hasHomepageVideo ? 15 : 0) +
        (signals.foundEmail ? 10 : 0)
    );
    const tier: LeadTier = score >= 80 ? "A" : score >= 62 ? "B" : "C";
    return {
      index,
      tier,
      fit_score: score,
      contact_name: inferNameFromEmail(signals.foundEmail),
      contact_role: "Owner / Marketing Lead",
      trigger_note:
        business.reviewsCount > 0
          ? `your ${business.reviewsCount}+ Google reviews in ${business.city || "San Antonio"} & local reputation`
          : `your ${business.category || vertical} footprint in ${business.city || "San Antonio"}`,
      proof_client: fallbackProofClient(vertical, business.category),
      ai_rationale: signals.hasHomepageVideo
        ? "Established local organization with existing video presence; strong fit for upgraded commercial brand film, recruiting, or event coverage."
        : "Established local organization with no detected homepage video — strong fit for a Media Bar brand film or project showcase.",
    };
  });
}

export async function qualifyLeadsWithAi(
  items: EnrichedScrapedBusiness[],
  vertical: string
): Promise<{
  results: Map<number, QualifiedLeadOutput>;
  providerUsed: "gemini" | "openai" | "heuristic";
}> {
  if (items.length === 0) {
    return { results: new Map(), providerUsed: "heuristic" };
  }

  const systemPrompt = buildSystemPrompt(vertical);
  const compactInput = items.map(({ index, business, signals }) => ({
    index,
    company: business.company,
    category: business.category,
    city: business.city,
    rating: business.rating,
    reviewsCount: business.reviewsCount,
    website: business.website,
    pageTitle: signals.pageTitle,
    metaDescription: signals.metaDescription,
    hasHomepageVideo: signals.hasHomepageVideo,
    email: signals.foundEmail,
    linkedinUrl: signals.foundLinkedIn,
  }));

  const userPayload = JSON.stringify({ leads: compactInput });

  let rawOutputs: QualifiedLeadOutput[] | null = null;
  let providerUsed: "gemini" | "openai" | "heuristic" = "heuristic";

  if (getGeminiKey()) {
    try {
      rawOutputs = await callGemini(systemPrompt, userPayload);
      providerUsed = "gemini";
    } catch {
      rawOutputs = null;
    }
  }

  if (!rawOutputs && getOpenAiKey()) {
    try {
      rawOutputs = await callOpenAi(systemPrompt, userPayload);
      providerUsed = "openai";
    } catch {
      rawOutputs = null;
    }
  }

  const fallbackMap = new Map(
    buildHeuristicFallback(items, vertical).map((r) => [r.index, r])
  );

  const results = new Map<number, QualifiedLeadOutput>(fallbackMap);

  if (rawOutputs) {
    for (const out of rawOutputs) {
      if (typeof out.index !== "number" || !fallbackMap.has(out.index)) {
        continue;
      }
      const fb = fallbackMap.get(out.index)!;
      const tier: LeadTier =
        out.tier === "A" || out.tier === "B" || out.tier === "C"
          ? out.tier
          : fb.tier;
      const fitScore =
        typeof out.fit_score === "number"
          ? Math.max(0, Math.min(100, Math.round(out.fit_score)))
          : fb.fit_score;

      results.set(out.index, {
        index: out.index,
        tier,
        fit_score: fitScore,
        contact_name: (out.contact_name || fb.contact_name).trim(),
        contact_role: (out.contact_role || fb.contact_role).trim(),
        trigger_note: (out.trigger_note || fb.trigger_note).trim(),
        proof_client: (out.proof_client || fb.proof_client).trim(),
        ai_rationale: (out.ai_rationale || fb.ai_rationale).trim(),
      });
    }
  }

  return { results, providerUsed };
}

export interface RewriteEmailInput {
  company: string;
  contactName: string;
  contactRole: string;
  triggerNote: string;
  proofClient: string;
  notes: string;
  channel: string;
  currentSubject: string;
  currentBody: string;
  instruction: string;
}

export async function rewriteOutreachEmailWithAi(
  input: RewriteEmailInput
): Promise<{ subject: string; body: string; provider: "gemini" | "openai" }> {
  const systemPrompt = `You write genuine, warm, human B2B outreach messages for Ruben Garcia, founder of Media Bar Productions in San Antonio, TX (commercial video production, brand films, project showcases, recruiting videos, and event/gala coverage).

Style rules:
- Sound like a real local San Antonio business owner typing a short, normal email from his phone. NEVER sound like a cold-email marketer or AI.
- NEVER use em dashes (—) or en dashes (–) anywhere. Use periods or commas instead.
- No buzzwords or AI filler ("synergy", "elevate", "skyrocket", "dominate", "unlock", "game-changer", "high-impact", "impressive momentum", "flagship", "cluttering your inbox", "close the loop").
- Short paragraphs (1-2 sentences each), plain text, direct and human.
- Follow the user's custom instruction closely.
- Keep the sign-off simple (e.g. "Best,\nRuben Garcia\nMedia Bar Productions" or "Thanks,\nRuben"). Never use "— Ruben".
- Return ONLY valid JSON with keys: { "subject": "...", "body": "..." }.`;

  const userPayload = JSON.stringify({
    prospect: {
      company: input.company,
      contactName: input.contactName,
      contactRole: input.contactRole,
      triggerNote: input.triggerNote,
      localProofClient: input.proofClient,
      notes: input.notes,
    },
    channel: input.channel,
    currentSubject: input.currentSubject,
    currentBody: input.currentBody,
    instruction: input.instruction,
  });

  let lastError = "";
  const geminiKey = getGeminiKey();

  if (geminiKey) {
    for (const model of GEMINI_MODELS) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
            geminiKey
          )}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [{ role: "user", parts: [{ text: userPayload }] }],
              generationConfig: {
                temperature: 0.65,
                responseMimeType: "application/json",
              },
            }),
            cache: "no-store",
          }
        );

        const data = (await res.json().catch(() => ({}))) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
          error?: { message?: string };
        };

        if (!res.ok) {
          lastError = `Gemini (${model}) error ${res.status}: ${
            data.error?.message || "request failed"
          }`;
          continue;
        }

        const rawText = (
          data.candidates?.[0]?.content?.parts?.[0]?.text || ""
        )
          .replace(/^```json\s*/i, "")
          .replace(/```\s*$/i, "")
          .trim();

        if (!rawText) {
          lastError = `Gemini (${model}) returned an empty response.`;
          continue;
        }

        const parsed = JSON.parse(rawText) as {
          subject?: string;
          body?: string;
        };
        if (parsed.body) {
          return {
            subject: (parsed.subject || input.currentSubject).trim(),
            body: parsed.body.trim(),
            provider: "gemini",
          };
        }
        lastError = `Gemini (${model}) response did not include a body field.`;
      } catch (err) {
        lastError =
          err instanceof Error
            ? `Gemini (${model}): ${err.message}`
            : `Gemini (${model}) request failed.`;
      }
    }
  }

  if (getOpenAiKey()) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getOpenAiKey()}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.65,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPayload },
        ],
      }),
      cache: "no-store",
    });

    const data = (await res.json().catch(() => ({}))) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      throw new Error(
        data.error?.message || `OpenAI API failed (${res.status}).`
      );
    }

    const rawText = data.choices?.[0]?.message?.content || "";
    const parsed = JSON.parse(rawText) as { subject?: string; body?: string };
    if (parsed.body) {
      return {
        subject: (parsed.subject || input.currentSubject).trim(),
        body: parsed.body.trim(),
        provider: "openai",
      };
    }
  }

  if (lastError) {
    throw new Error(lastError);
  }

  throw new Error(
    "No AI provider key found. Set GEMINI_API_KEY (or OPENAI_API_KEY) in Vercel Environment Variables and redeploy."
  );
}

export interface ResearchCompanyResult {
  triggerNote: string;
  proofClient: string;
  provider: "gemini" | "openai";
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = (raw || "")
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}

export async function researchCompanyHookWithAi(input: {
  company: string;
  email?: string;
  contactRole?: string;
}): Promise<ResearchCompanyResult> {
  const company = input.company.trim();
  const domain =
    input.email && input.email.includes("@")
      ? input.email.split("@")[1]?.trim() || ""
      : "";

  const systemPrompt = `You help Ruben Garcia at Media Bar Productions (a San Antonio video production studio) write a short, natural, factual personalization note about a local organization.

Rules:
- Use real facts about the company (what they do in San Antonio, a recent project, new location, community work, annual event, or strong local reputation).
- Return a crisp 6-14 word phrase that reads naturally right after "I saw " (lowercase start, no quotes, no trailing period, NO em dashes, NO hype words).
  Good examples:
  - "your commercial construction projects around San Antonio"
  - "your new Stone Oak clinic and patient reviews"
  - "your upcoming annual gala in San Antonio"
- Also pick the single best local proof client from:
  "MK Marlow" (construction/industrial/B2B)
  "RBFCU" (corporate/financial/healthcare/regional brands)
  "Alamo Heights School Foundation" (events/galas/nonprofits/education)
  "ATMA Energy" (solar/home services/trades)
  "Guadalupe Regional Medical Center" (medical/clinics/healthcare)
- Return ONLY valid JSON: { "triggerNote": "...", "proofClient": "..." }.`;

  const userPrompt = `Research this organization in or near San Antonio, TX and return the JSON:
Company: ${company}${domain ? `\nEmail domain: ${domain}` : ""}${
    input.contactRole ? `\nContact role: ${input.contactRole}` : ""
  }`;

  const geminiKey = getGeminiKey();
  let lastError = "";

  if (geminiKey) {
    // First try Gemini with live Google Search grounding
    for (const model of GEMINI_MODELS) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
            geminiKey
          )}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [{ role: "user", parts: [{ text: userPrompt }] }],
              tools: [{ google_search: {} }],
              generationConfig: { temperature: 0.2 },
            }),
            cache: "no-store",
          }
        );

        const data = (await res.json().catch(() => ({}))) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
          error?: { message?: string };
        };

        if (!res.ok) {
          lastError = data.error?.message || `Gemini (${model}) failed (${res.status})`;
          continue;
        }

        const rawText = (data.candidates?.[0]?.content?.parts || [])
          .map((p) => p.text || "")
          .join("\n")
          .trim();

        const parsed = extractJsonObject(rawText);
        if (parsed && typeof parsed.triggerNote === "string" && parsed.triggerNote.trim()) {
          return {
            triggerNote: parsed.triggerNote
              .trim()
              .replace(/[—–]/g, ",")
              .replace(/\.$/, ""),
            proofClient:
              typeof parsed.proofClient === "string" && parsed.proofClient.trim()
                ? parsed.proofClient.trim()
                : "MK Marlow",
            provider: "gemini",
          };
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Gemini search failed.";
      }
    }
  }

  if (getOpenAiKey()) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getOpenAiKey()}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      cache: "no-store",
    });

    const data = (await res.json().catch(() => ({}))) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };

    if (res.ok) {
      const parsed = extractJsonObject(data.choices?.[0]?.message?.content || "");
      if (parsed && typeof parsed.triggerNote === "string" && parsed.triggerNote.trim()) {
        return {
          triggerNote: parsed.triggerNote
            .trim()
            .replace(/[—–]/g, ",")
            .replace(/\.$/, ""),
          proofClient:
            typeof parsed.proofClient === "string" && parsed.proofClient.trim()
              ? parsed.proofClient.trim()
              : "MK Marlow",
          provider: "openai",
        };
      }
    }
  }

  throw new Error(
    lastError ||
      "Could not research company automatically. Make sure GEMINI_API_KEY is configured."
  );
}

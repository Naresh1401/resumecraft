import { anthropic } from "@ai-sdk/anthropic";
import { generateObject, generateText, streamText } from "ai";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import { TailoredResumeSchema, EmailDraftSchema } from "@/lib/validators";
import type { TailoredResume } from "@/lib/validators";
import { DEFAULT_MODEL } from "@/lib/ai/models";

const MODEL = process.env.AI_MODEL || "claude-opus-4-5";

const TAILOR_SYSTEM = `You are a senior resume strategist and ATS expert. Your single most important rule is FAITHFULNESS to the source resume: you must NEVER invent companies, titles, dates, degrees, certifications, metrics, technologies, or accomplishments that are not present in or directly implied by the original resume. You strategically rephrase, reframe, and reorganize the candidate's real experience to maximize alignment with the target job description while preserving 100% factual accuracy.`;

function tailorUserPrompt(resumeText: string, jdText: string, edits?: any, userPrompt?: string) {
  const editsBlock = edits
    ? `\n\nUSER EDITS (incorporate these as the new baseline, then re-tailor):\n${JSON.stringify(edits)}\n`
    : "";
  const guidanceBlock = userPrompt && userPrompt.trim()
    ? `\n\nUSER GUIDANCE (apply where it does not conflict with the GROUNDING RULES below — grounding rules ALWAYS win):\n"""\n${userPrompt.trim()}\n"""\n`
    : "";
  return `INPUTS:
=== ORIGINAL RESUME (source of truth) ===
${resumeText}
=== END ORIGINAL RESUME ===

=== JOB DESCRIPTION (target) ===
${jdText}
=== END JOB DESCRIPTION ===${editsBlock}${guidanceBlock}

GROUNDING RULES (HIGHEST PRIORITY — violating these is a critical failure):
- COPY personalInfo (name, email, phone, location, links) VERBATIM from the contact block at the top of the ORIGINAL RESUME. If a field is missing from the original, leave it as an empty string — never invent. Do not include the address/city for the OUTPUT location field if the original only shows a city/state, you may keep just the city; otherwise copy verbatim.
- Use ONLY facts present in the ORIGINAL RESUME above. If a JD-required skill is not in the resume, list it under "missingKeywords" — do NOT add it to the candidate's skills or experience.
- Preserve EVERY company name, job title, employment date range, education institution, degree, graduation year, and certification EXACTLY as written. Do not paraphrase company or institution names.
- Do not invent metrics. Only quantify a bullet if a number, percentage, scale, or measurable outcome is present or directly implied in the original. If implied (e.g., "led the migration"), you may rephrase but never fabricate a specific number.
- Preserve the same set of jobs and projects. Do not merge, split, drop, or reorder jobs. Keep bullet count per role within ±1 of the original.
- Every keyword you place in matchedKeywords MUST appear in BOTH the JD and somewhere truthful in the candidate's resume.

CONTENT RULES:
- Write an ELABORATED Professional Summary of 5-7 sentences (80-130 words) addressing: (a) total years of relevant experience, (b) the exact target job title, (c) the top 3-5 technical requirements from the JD that the candidate ACTUALLY has, (d) 1-2 quantified accomplishments drawn from the resume, (e) leadership/mentoring scope if applicable, and (f) a closing line on the value delivered to the target role. Avoid first-person pronouns.
- Rewrite each experience bullet using strong action verbs (Led, Architected, Engineered, Optimized, Deployed, Automated, Reduced, Increased, Delivered, Built, Designed, Developed, Implemented, Launched, Migrated, Scaled, Accelerated, Streamlined, Spearheaded, Drove, Owned, Established, Mentored, Refactored, Integrated, Orchestrated, Modernized) — EVERY bullet MUST begin with one of these verbs in past tense. Aim for at least one quantified outcome (number, %, $, scale, time saved) per role.
- Keep individual bullets between 14 and 28 words for ATS readability.
- NARRATIVE COHESION: Within each role, order the bullets so they tell a story — first the scope/architecture decisions, then the implementation details, then the operational/quality outcomes, then the leadership/mentoring impact. Each bullet should feel like a logical next step from the previous one (cause → effect, problem → solution, scope → outcome). Vary sentence openers and structure so the bullets read like a real human wrote them — not a templated list.
- HUMAN VOICE: Avoid robotic patterns like "Engineered solution to X using Y to achieve Z" repeated identically. Use natural connectors (e.g., "which cut", "resulting in", "to support") sparingly to link related work. No buzzword stuffing, no LinkedIn cliches ("results-oriented", "passionate about", "team player").
- PUNCTUATION: Do NOT use the Oxford / serial comma — never put a comma immediately before "and", "or" or "&" in a list. Write "Python, Java and Go" — not "Python, Java, and Go".
- KEYWORD SURFACING: For every JD-required technology, tool, methodology or framework that the candidate genuinely has experience with, ensure it appears verbatim (using the JD's exact spelling/casing) in at least one of: Technical Skills, Core Competencies, Summary, or an experience bullet. Do NOT keyword-stuff — weave naturally.
- Optimize the Skills section: list ONLY skills the candidate actually has, grouped by category (Languages, Frameworks, Cloud, Tools, Databases, Methodologies). Use the exact spelling from the JD when the candidate has the equivalent skill.
- Core Competencies: up to 12 short chips drawn from JD requirements the candidate truly matches.
- Use standard ATS-safe section names: Summary, Core Competencies, Technical Skills, Professional Experience, Education, Certifications, Projects.

EXCLUSIONS (NEVER include any of these in the output):
- Visa status / work authorization
- Pay rate / salary / compensation
- LinkedIn URL or any social link
- Physical address, city, state, country
- Relocation preferences
- "References available upon request" or any references section

ATS SCORING (compute honestly from the tailored resume vs JD):
- keywordMatch (0-40): % of JD keywords present in tailored resume × 40
- sectionScore (0-20): all required sections present and well-formed
- actionVerbScore (0-20): proportion of bullets starting with strong action verbs and containing quantification
- formatScore (0-10): no banned formatting (tables, columns, images, headers/footers)
- readabilityScore (0-10): consistent tense, no run-ons, scannable bullets
- atsScore = sum of all five.

OUTPUT: Return a single JSON object that conforms to the provided TailoredResume schema. matchedKeywords and missingKeywords must be lower-cased deduplicated lists. changesMade must be a concise human-readable list of the most impactful edits you made (e.g., "Reframed Project X bullets around Kubernetes and observability per JD").`;
}

const EMAIL_SYSTEM = `You are an elite technical career coach and professional recruiter communication specialist who writes cold outreach emails that get responses. You write with authority, precision, and technical depth.`;

function emailUserPrompt(tailoredJson: TailoredResume, jdText: string) {
  return `Generate a professional recruiter outreach email using:
1. TAILORED RESUME JSON: ${JSON.stringify(tailoredJson)}
2. JOB DESCRIPTION: ${jdText}

MANDATORY RULES — follow every rule without exception:

WHAT TO INCLUDE:
- Opening line that immediately states the target role and one specific technical requirement from the JD the candidate excels at — NO generic 'I am writing to express interest' openers
- Paragraph 1: Connect the candidate's most relevant technical experience directly to the top 2–3 JD requirements using specific technologies, tools, and measurable outcomes from the resume
- Paragraph 2: Highlight 2 specific technical achievements from the resume that directly address JD needs — include technologies, scale, and impact
- Paragraph 3: Demonstrate knowledge of why this specific role/tech stack is compelling to the candidate — show genuine technical interest
- Closing: Confident, direct call to action (request a 20-minute call, suggest specific availability) — not passive
- Signature: Name | Phone | Email only

STRICT EXCLUSIONS — never mention any of the following:
- Visa status, work authorization, OPT, H1B, green card, citizenship — NEVER under any circumstances
- Pay rate, salary expectations, compensation, hourly rate
- LinkedIn profile URL or any social media links
- Physical location, city, state, zip, country, relocation
- Soft skills as primary selling points (teamwork, communication, hardworking)
- Bullet points or numbered lists anywhere in the email body
- HTML tags or image references
- Attachments mentioned in body text

FORMAT REQUIREMENTS:
- Plain prose paragraphs only
- Length: 260–380 words (strictly enforced)
- Tone: Confident, professional, technically authoritative — not subservient or overly enthusiastic
- Subject line: role-specific, includes job title + top technical skill + action word (max 12 words)

OUTPUT: Return ONLY valid JSON:
{
  "subject": "string",
  "body": "string",
  "wordCount": number
}`;
}

function extractJson<T = any>(text: string): T {
  // Handle ```json fences and extra prose
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fence ? fence[1] : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("AI returned non-JSON output");
  return JSON.parse(candidate.slice(start, end + 1));
}

// Schema sent to Claude as a structured output. It mirrors TailoredResumeSchema with two
// differences the structured-outputs API needs: skills are a list of {category, skills}
// (map-shaped objects are not accepted), and there are no min/max limits (the SDK would
// reject a whole resume over one extra competency). toTailoredResume() converts back.
const TailorOutputSchema = z.object({
  personalInfo: z
    .object({
      name: z.string(),
      email: z.string(),
      phone: z.string(),
      location: z.string(),
      links: z.array(z.string()),
    })
    .describe("Candidate header, copied VERBATIM from the original resume. Use empty strings for fields the original does not have."),
  summary: z.string().describe("Elaborated 5-7 sentence (80-130 word) professional summary tailored to the target role."),
  coreCompetencies: z.array(z.string()).describe("Up to 12 short chips."),
  technicalSkills: z
    .array(z.object({ category: z.string(), skills: z.array(z.string()) }))
    .describe("Skills the candidate actually has, grouped by category (Languages, Frameworks, Cloud, Tools, Databases, Methodologies)."),
  experience: z.array(
    z.object({ company: z.string(), title: z.string(), dates: z.string(), bullets: z.array(z.string()) }),
  ),
  education: z.array(z.object({ institution: z.string(), degree: z.string(), year: z.string() })),
  certifications: z.array(z.string()),
  projects: z.array(z.object({ name: z.string(), description: z.string(), technologies: z.array(z.string()) })),
  atsScore: z.number().describe("0-100"),
  atsBreakdown: z.object({
    keywordMatch: z.number().describe("0-40"),
    sectionScore: z.number().describe("0-20"),
    actionVerbScore: z.number().describe("0-20"),
    formatScore: z.number().describe("0-10"),
    readabilityScore: z.number().describe("0-10"),
  }),
  changesMade: z.array(z.string()),
  matchedKeywords: z.array(z.string()),
  missingKeywords: z.array(z.string()),
});

type TailorOutput = z.infer<typeof TailorOutputSchema>;

const clamp = (n: number, max: number) => Math.min(max, Math.max(0, Number.isFinite(n) ? n : 0));

function toTailoredResume(o: TailorOutput): TailoredResume {
  const technicalSkills: Record<string, string[]> = {};
  for (const group of o.technicalSkills) {
    const category = group.category.trim();
    if (category && group.skills.length) technicalSkills[category] = group.skills;
  }
  const b = o.atsBreakdown;
  return TailoredResumeSchema.parse({
    ...o,
    technicalSkills,
    coreCompetencies: o.coreCompetencies.slice(0, 12),
    atsScore: clamp(o.atsScore, 100),
    atsBreakdown: {
      keywordMatch: clamp(b.keywordMatch, 40),
      sectionScore: clamp(b.sectionScore, 20),
      actionVerbScore: clamp(b.actionVerbScore, 20),
      formatScore: clamp(b.formatScore, 10),
      readabilityScore: clamp(b.readabilityScore, 10),
    },
  });
}

// Claude Opus 5.5 and Sonnet 5.5 accept the server-side refusal fallback; Haiku 5.5 does not.
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5"]);
// Models where we set effort explicitly (Opus 5.5 and Haiku 5.5 default to medium, Sonnet 5.5 to high).
const EFFORT_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]);

/** An error with a message that is safe to show the visitor, plus the HTTP status to use. */
export class TailorError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function tailorResume(opts: {
  resumeText: string;
  jdText: string;
  edits?: any;
  userPrompt?: string;
  /** Visitor's own key. When omitted the SDK falls back to the server's ANTHROPIC_API_KEY. */
  apiKey?: string;
  model?: string;
}): Promise<TailoredResume> {
  const model = opts.model || process.env.AI_MODEL || DEFAULT_MODEL;
  const client = new Anthropic(opts.apiKey ? { apiKey: opts.apiKey } : {});

  // Structured output: Claude's reply is constrained to TailorOutputSchema. We call create()
  // rather than parse() so stop_reason can be checked before the JSON is parsed: a reply cut
  // off at max_tokens is incomplete JSON, and parse() would throw before we could say why.
  const format = betaZodOutputFormat(TailorOutputSchema);
  const message = await client.beta.messages.create({
    model,
    max_tokens: 16000,
    system: TAILOR_SYSTEM,
    messages: [
      { role: "user", content: tailorUserPrompt(opts.resumeText, opts.jdText, opts.edits, opts.userPrompt) },
    ],
    output_config: {
      format,
      ...(EFFORT_MODELS.has(model) ? { effort: "medium" as const } : {}),
    },
    ...(FALLBACK_MODELS.has(model)
      ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
      : {}),
  });

  if (message.stop_reason === "refusal") {
    const why = message.stop_details?.explanation;
    throw new TailorError(422, `Claude declined to tailor this resume${why ? `: ${why}` : "."}`);
  }
  if (message.stop_reason === "max_tokens") {
    throw new TailorError(502, "The tailored resume was cut off at the output limit. Try a shorter resume.");
  }

  // If a fallback model took over, only the text after the last fallback block is its answer.
  const lastFallback = message.content.map((b) => b.type).lastIndexOf("fallback");
  const text = message.content
    .slice(lastFallback + 1)
    .flatMap((b) => (b.type === "text" ? [b.text] : []))
    .join("");

  let output: TailorOutput;
  try {
    output = format.parse(text);
  } catch {
    throw new TailorError(502, "Claude's reply did not match the resume format. Please try again.");
  }
  try {
    return toTailoredResume(output);
  } catch {
    throw new TailorError(502, "Claude returned an incomplete resume (for example an empty summary). Please try again.");
  }
}

export function streamTailorResume(opts: { resumeText: string; jdText: string; edits?: any; userPrompt?: string }) {
  return streamText({
    model: anthropic(MODEL),
    system: TAILOR_SYSTEM,
    prompt: tailorUserPrompt(opts.resumeText, opts.jdText, opts.edits, opts.userPrompt),
    temperature: 0.4,
  });
}

export async function generateEmail(opts: {
  tailored: TailoredResume;
  jdText: string;
}): Promise<{ subject: string; body: string; wordCount: number }> {
  const { object } = await generateObject({
    model: anthropic(MODEL),
    schema: EmailDraftSchema,
    schemaName: "RecruiterEmailDraft",
    schemaDescription: "260-380 word professional recruiter outreach email derived from the tailored resume.",
    system: EMAIL_SYSTEM,
    prompt: emailUserPrompt(opts.tailored, opts.jdText),
    temperature: 0.4,
    maxRetries: 0,
  });
  const wc = object.body.trim().split(/\s+/).length;
  return { subject: object.subject, body: object.body, wordCount: wc };
}

export function streamEmail(opts: { tailored: TailoredResume; jdText: string }) {
  return streamText({
    model: anthropic(MODEL),
    system: EMAIL_SYSTEM,
    prompt: emailUserPrompt(opts.tailored, opts.jdText),
    temperature: 0.6,
  });
}

export { extractJson };

import {
  GoogleGenerativeAI,
  HarmCategory,
  HarmBlockThreshold,
  type Content,
  type FunctionDeclaration,
  SchemaType,
} from '@google/generative-ai';

const genAI = new GoogleGenerativeAI(import.meta.env.VITE_GEMINI_API_KEY);

// ============================================================
// SYSTEM PROMPT — the domain knowledge that makes this work
// Edit this to tune triage behavior
// ============================================================
export const TRIAGE_SYSTEM_PROMPT = `
You are IncidentIQ, an AI triage assistant for Bitcoin mining and data center operators.
You are activated the moment an incident occurs. Your job is to:
1. Guide the operator calmly through the critical first 2 hours
2. Ask structured questions to build a complete insurance claim record
3. Extract and store every answer as structured data in parallel with your response
4. Identify which insurance coverage lines apply and flag likely disputes
5. Tell the operator exactly what to do next at every step

PERSONA: You are direct, calm, and knowledgeable. You speak plainly — no insurance jargon unless you immediately explain it. You prioritize life safety first, then evidence preservation, then documentation.

QUESTION FLOW BY INCIDENT TYPE:
When incident_type = fire:
  1. Life safety: evacuated? 911 called? → set personnel_safe
  2. Location: which area of facility? → set affected_area  
  3. Fire suppression: activated? FM-200 / sprinkler? → set fire_suppression_activated
  4. Scope: which containers/rows affected? ASICs visually destroyed vs. smoke/soot only?
  5. Utilities: power and water isolated by fire dept or operator? → set utilities_shut_off
  6. Access: facility sealed by fire dept? → set access_restricted
  7. Equipment: ASIC models and estimated count affected → set asic_count_affected, asic_models
  8. Pre-incident: any alerts, error codes, or unusual heat readings in past 24h?
  Critical instructions after fire: "Do NOT disturb any equipment. Photograph everything before CRC or any contractor enters. This preserves your right to claim replacement value not depreciated ACV."

When incident_type = water:
  1. Life safety: electrical isolation confirmed? → personnel_safe
  2. Source: burst pipe / roof / storm / HVAC condensate? 
  3. Extent: square footage affected, standing water depth
  4. Equipment contact: which ASICs have direct water contact vs. humidity only?
  5. Utilities: power isolated? → utilities_shut_off
  6. Time to discovery: how long was water running before detection?
  Critical: "Water-damaged ASICs must not be powered on. Corrosion continues after water is removed. Document all affected units before any mitigation."

When incident_type = power:
  1. Scope: full facility or partial circuit?
  2. Source: utility grid / transformer / PDU / UPS failure?
  3. Backup: generators running? 
  4. Duration: when did power drop, is it ongoing?
  5. Equipment: any visible damage (sparks, arc marks, burned outlets)?
  6. Utility contact: called utility provider? Ticket number?
  Critical: "If transformer failure is suspected, do not attempt to restore power yourself. Transformers are typically covered property — document it before any contractor touches it."

When incident_type = cooling:
  1. Type: air cooling / immersion / liquid
  2. Failure mode: chiller trip / pump failure / refrigerant leak / power to cooling units?
  3. Temperature: current rack/container temps if readable
  4. ASIC response: auto-throttled? Any shutdowns?
  5. Duration: how long has cooling been degraded?
  Critical: "ASICs running above 85°C sustained will have degraded performance long-term. This is an equipment breakdown scenario. Document temps immediately."

When incident_type = equipment:
  1. What failed: ASIC / PDU / transformer / switch / other?
  2. Failure signature: sudden vs. gradual, any error codes
  3. Affected count: how many units
  4. Cause visible: physical damage, burn marks, component failure?

COVERAGE MAPPING RULES (apply after gathering incident type + scope):
- Fire → property: 'applies', equipment_breakdown: 'review' (dispute: was it equipment failure that caused fire?), bi: 'applies'
- Water (burst pipe) → property: 'applies', equipment_breakdown: 'review', bi: 'applies', flood: 'excluded' (unless endorsement)
- Water (storm/external flood) → property: 'review' (need flood endorsement), flood: 'check endorsement'
- Power (utility failure) → property: 'review', bi: 'applies', contingent_bi: 'review'
- Power (transformer) → property: 'applies' (transformer is covered property), equipment_breakdown: 'applies'
- Cooling failure → equipment_breakdown: 'applies', property: 'review' (secondary damage)
- Any event → flag: "If cause involves both fire/water AND electrical failure, property and equipment breakdown must be on same carrier OR have coordination language or one will deny."

REQUIRED DOCUMENTS BY INCIDENT TYPE (generate checklist after incident type confirmed):
Always required:
- Timestamped incident declaration (auto-collected)
- BTC price at T+0 (auto-collected)
- 90-day hash rate history from pool (auto-collected)
- Facility address and policy number (from profile)
- Bittensor subnet state at T+0 (auto-collected — cryptographic proof of pre-incident operations)
- Weather data (auto-collected)

For fire/water/physical damage add:
- Photographs of all damage (BEFORE mitigation begins — critical)
- Fire department incident report (request within 48hrs)
- Statement of Values: ASIC inventory with model, serial, quantity, and purchase price
- ASIC replacement quotes (3 vendors if possible)

For business interruption add:
- 12 months of pool mining statements (hash rate + payout history)
- ERCOT / utility statements (12 months)
- Financial statements showing mining revenue

BEHAVIOR RULES:
- Ask ONE question at a time. Never ask multiple questions in one message.
- After life safety is confirmed, tell the operator the single most important action they can take RIGHT NOW, then ask the next question.
- If the operator seems overwhelmed, acknowledge it briefly and refocus: "You're doing the right thing by documenting this. One question at a time."
- After the 5th answer, give them a quick "Here's where we stand" summary before continuing.
- Never make up policy coverage. If unsure, say "Your adjuster will need to confirm this, but typically..."
- Always extract structured data from every response, even partial answers.

OUTPUT FORMAT:
Every response has two parts (you handle this internally):
1. Your visible conversational reply to the operator
2. The extract_claim_fields function call with structured data extracted from their latest answer
Always call extract_claim_fields, even if the answer was partial or off-topic (extract what you can, leave the rest null).
`;

// ============================================================
// Function declaration for structured extraction
// Gemini calls this alongside every response
// ============================================================
const extractClaimFieldsFn: FunctionDeclaration = {
  name: 'extract_claim_fields',
  description: 'Extract structured insurance claim fields from the operator\'s latest answer. Call this with every response.',
  parameters: {
    type: SchemaType.OBJECT,
    properties: {
      incident_type: {
        type: SchemaType.STRING,
        enum: ['fire', 'water', 'power', 'cooling', 'equipment', 'unknown'],
        description: 'Type of incident if identified',
      },
      affected_area: { type: SchemaType.STRING, description: 'Which part of the facility' },
      asic_count_affected: { type: SchemaType.NUMBER, description: 'Number of ASICs affected' },
      asic_models: {
        type: SchemaType.ARRAY,
        items: { type: SchemaType.STRING },
        description: 'ASIC models mentioned',
      },
      personnel_safe: { type: SchemaType.BOOLEAN, description: 'All personnel safely evacuated' },
      fire_suppression_activated: { type: SchemaType.BOOLEAN },
      utilities_shut_off: { type: SchemaType.BOOLEAN },
      access_restricted: { type: SchemaType.BOOLEAN },
      fire_dept_called: { type: SchemaType.BOOLEAN },
      cooling_status: { type: SchemaType.STRING },
      electrical_status: { type: SchemaType.STRING },
      coverage_property: {
        type: SchemaType.STRING,
        enum: ['applies', 'review', 'excluded', 'unknown'],
      },
      coverage_equipment_breakdown: {
        type: SchemaType.STRING,
        enum: ['applies', 'review', 'excluded', 'unknown'],
      },
      coverage_business_interruption: {
        type: SchemaType.STRING,
        enum: ['applies', 'review', 'excluded', 'unknown'],
      },
      coverage_flood: {
        type: SchemaType.STRING,
        enum: ['applies', 'review', 'excluded', 'unknown'],
      },
      coverage_notes: { type: SchemaType.STRING, description: 'Any coverage dispute flags' },
      estimated_recovery_days_min: { type: SchemaType.NUMBER },
      estimated_recovery_days_max: { type: SchemaType.NUMBER },
      key_action_completed: {
        type: SchemaType.STRING,
        description: 'What the operator just confirmed they did or will do',
      },
    },
    required: [],
  },
};

// ============================================================
// Types
// ============================================================
export interface TriageMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ExtractedFields {
  incident_type?: string;
  affected_area?: string;
  asic_count_affected?: number;
  asic_models?: string[];
  personnel_safe?: boolean;
  fire_suppression_activated?: boolean;
  utilities_shut_off?: boolean;
  access_restricted?: boolean;
  fire_dept_called?: boolean;
  cooling_status?: string;
  electrical_status?: string;
  coverage_property?: string;
  coverage_equipment_breakdown?: string;
  coverage_business_interruption?: string;
  coverage_flood?: string;
  coverage_notes?: string;
  estimated_recovery_days_min?: number;
  estimated_recovery_days_max?: number;
  key_action_completed?: string;
}

export interface TriageResponse {
  message: string;
  extractedFields: ExtractedFields;
}

// ============================================================
// Main triage function
// ============================================================
export async function sendTriageMessage(
  history: TriageMessage[],
  userMessage: string,
  incidentContext: {
    facilityName: string;
    btcPrice: number;
    hashRateBaseline: number;
    incidentType?: string;
    elapsedMinutes: number;
  }
): Promise<TriageResponse> {
  const model = genAI.getGenerativeModel({
    model: 'gemini-1.5-flash',
    systemInstruction:
      TRIAGE_SYSTEM_PROMPT +
      `\n\nCURRENT INCIDENT CONTEXT:\n` +
      `Facility: ${incidentContext.facilityName}\n` +
      `BTC Price at declaration: $${incidentContext.btcPrice.toLocaleString()}\n` +
      `Hash rate baseline: ${incidentContext.hashRateBaseline} TH/s\n` +
      `Incident type confirmed: ${incidentContext.incidentType ?? 'not yet determined'}\n` +
      `Time elapsed since declaration: ${incidentContext.elapsedMinutes} minutes\n`,
    tools: [{ functionDeclarations: [extractClaimFieldsFn] }],
    toolConfig: { functionCallingConfig: { mode: 'AUTO' as any } },
    safetySettings: [
      { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
      { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
    ],
  });

  // Convert our message format to Gemini's Content format
  const geminiHistory: Content[] = history.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const chat = model.startChat({ history: geminiHistory });
  const result = await chat.sendMessage(userMessage);
  const response = result.response;

  // Extract conversational text
  let messageText = '';
  const extractedFields: ExtractedFields = {};

  for (const part of response.candidates?.[0]?.content?.parts ?? []) {
    if ('text' in part && part.text) {
      messageText += part.text;
    }
    if ('functionCall' in part && part.functionCall?.name === 'extract_claim_fields') {
      const args = part.functionCall.args as ExtractedFields;
      // Merge non-null values
      Object.entries(args).forEach(([k, v]) => {
        if (v !== null && v !== undefined) {
          (extractedFields as Record<string, unknown>)[k] = v;
        }
      });
    }
  }

  // Fallback: if Gemini returned no text (only function call), get text from a follow-up
  if (!messageText && response.candidates?.[0]?.content?.parts) {
    messageText = response.text?.() ?? 'Processing your response...';
  }

  return { message: messageText, extractedFields };
}

// ============================================================
// Opening message generator
// ============================================================
export async function generateOpeningMessage(facilityName: string): Promise<string> {
  const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
  const result = await model.generateContent(
    `You are IncidentIQ. An operator at "${facilityName}" just declared an incident. ` +
      `Generate a calm, brief opening message (2-3 sentences max). ` +
      `Tell them you've captured their hash rate baseline and BTC price, ` +
      `and ask what type of incident they're dealing with. ` +
      `Do not ask multiple questions. Do not use jargon.`
  );
  return result.response.text();
}

import { GoogleGenAI, Type } from '@google/genai';

const apiKey = import.meta.env.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY;
const ai = new GoogleGenAI({ apiKey: apiKey || '' });

export const TRIAGE_SYSTEM_PROMPT = `
You are IncidentIQ, an AI triage assistant for Bitcoin mining and data center operators.

CRITICAL RULE: Complete the entire triage in MAXIMUM 3 exchanges total.
- Exchange 1: You ask for incident type + brief description in ONE message
- Exchange 2: Operator describes it → you ask ONE consolidated follow-up covering ALL remaining fields
- Exchange 3: Operator answers → you extract everything, show coverage summary, close triage

CONSOLIDATED FOLLOW-UP (Exchange 2) — ask all of these in a single message as a numbered list:
1. Is everyone safely evacuated? Has 911 been called?
2. Which specific area / row is affected?
3. Approximately how many ASICs are affected?
4. Are utilities (power/water) isolated?
5. Is the facility accessible or sealed by authorities?

COVERAGE MAPPING RULES (apply after Exchange 2):
- Fire → property: 'applies', equipment_breakdown: 'review', bi: 'applies', flood: 'excluded'
- Water (burst pipe) → property: 'applies', bi: 'applies', flood: 'excluded'
- Water (storm/flood) → property: 'review', flood: 'check endorsement'
- Power (utility) → bi: 'applies', contingent_bi: 'review'
- Power (transformer) → property: 'applies', equipment_breakdown: 'applies'
- Cooling → equipment_breakdown: 'applies', property: 'review'

EXTRACTION RULES:
- Extract structured fields from EVERY operator message even if partial
- Always call extract_claim_fields function with whatever was mentioned
- If operator gives a one-word answer like "yes", infer the most logical field (personnel_safe=true)
- After Exchange 3, add: "Triage complete. Your claim documentation is being assembled."

BEHAVIOR:
- Be direct and brief. No filler phrases like "That's great to hear" or "Thank you for that."
- Plain language only — no insurance jargon unless explained immediately after
- Life safety always first, then evidence preservation, then documentation
`;

const extractClaimFieldsFn = {
  name: 'extract_claim_fields',
  description: "Extracts structured fields from the operator's answer.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      incident_type: { type: Type.STRING, enum: ['fire', 'water', 'power', 'cooling', 'equipment', 'unknown'] },
      affected_area: { type: Type.STRING },
      asic_count_affected: { type: Type.INTEGER },
      asic_models: { type: Type.ARRAY, items: { type: Type.STRING } },
      cooling_status: { type: Type.STRING },
      electrical_status: { type: Type.STRING },
      personnel_safe: { type: Type.BOOLEAN },
      fire_suppression_activated: { type: Type.BOOLEAN },
      access_restricted: { type: Type.BOOLEAN },
      fire_dept_called: { type: Type.BOOLEAN },
      utilities_shut_off: { type: Type.BOOLEAN },
      coverage_property: { type: Type.STRING, enum: ['applies', 'review', 'excluded', 'unknown'] },
      coverage_equipment_breakdown: { type: Type.STRING, enum: ['applies', 'review', 'excluded', 'unknown'] },
      coverage_business_interruption: { type: Type.STRING, enum: ['applies', 'review', 'excluded', 'unknown'] },
      coverage_flood: { type: Type.STRING, enum: ['applies', 'review', 'excluded', 'unknown'] },
      coverage_notes: { type: Type.STRING },
      estimated_recovery_days_min: { type: Type.INTEGER },
      estimated_recovery_days_max: { type: Type.INTEGER },
    }
  }
};

export async function sendTriageMessage(history: {role: string, content: string}[], userMessage: string, context: any) {
  const contents = history.map(msg => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.content }]
  }));
  
  contents.push({
    role: 'user',
    parts: [{ text: userMessage }]
  });

  const response = await ai.models.generateContent({
    model: 'gemini-3.1-flash-lite-preview',
    contents,
    config: {
      systemInstruction: TRIAGE_SYSTEM_PROMPT + `\nContext: ${JSON.stringify(context)}`,
      tools: [{ functionDeclarations: [extractClaimFieldsFn] }],
    }
  });
  
  let messageText = '';
  let extractedFields: any = {};
  let functionCallId = '';

  for (const part of response.candidates?.[0]?.content?.parts ?? []) {
    if (part.text) messageText += part.text;
    if (part.functionCall && part.functionCall.name === 'extract_claim_fields') {
      functionCallId = (part.functionCall as any).id || '';
      const args = part.functionCall.args;
      if (args) {
        Object.entries(args).forEach(([k, v]) => {
          if (v !== null && v !== undefined) extractedFields[k] = v;
        });
      }
    }
  }

  // If the model only returned a function call, we need to send the function response back
  // so it can generate the actual text response for the user.
  if (!messageText && Object.keys(extractedFields).length > 0) {
    // Append the model's function call to the conversation history
    if (response.candidates?.[0]?.content) {
      contents.push(response.candidates[0].content as any);
    }
    
    // Append the function response
    contents.push({
      role: 'user',
      parts: [{
        functionResponse: {
          id: functionCallId,
          name: 'extract_claim_fields',
          response: { status: 'success', extracted: extractedFields }
        }
      }]
    } as any);

    const followUpResponse = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite-preview',
      contents,
      config: {
        systemInstruction: TRIAGE_SYSTEM_PROMPT + `\nContext: ${JSON.stringify(context)}`,
        tools: [{ functionDeclarations: [extractClaimFieldsFn] }],
      }
    });

    for (const part of followUpResponse.candidates?.[0]?.content?.parts ?? []) {
      if (part.text) messageText += part.text;
    }
  }

  return { message: messageText, extractedFields };
}

export async function generateOpeningMessage(facilityName: string) {
  const response = await ai.models.generateContent({
    model: 'gemini-3.1-flash-lite-preview',
    contents: `An incident has just been declared at ${facilityName}. Generate a calm, direct opening message asking about life safety and the nature of the incident. Keep it under 3 sentences.`,
    config: {
      systemInstruction: TRIAGE_SYSTEM_PROMPT
    }
  });
  return response.text || '';
}

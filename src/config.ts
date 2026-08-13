import dotenv from "dotenv";
dotenv.config();

const bool = (v: string | undefined) => v === "1" || v === "true";

export const config = {
  localMode: bool(process.env.LOCAL_MODE),
  simMode: bool(process.env.SIM_MODE),
  mockLlm: bool(process.env.MOCK_LLM),

  mongoUri: bool(process.env.LOCAL_MODE)
    ? process.env.LOCAL_MONGODB_URI ?? "mongodb://127.0.0.1:27717/?directConnection=true"
    : process.env.MONGODB_URI ?? "",
  mongoDb: process.env.MONGODB_DB ?? "redial",

  port: Number(process.env.PORT ?? 3000),
  publicBaseUrl: (process.env.PUBLIC_BASE_URL ?? "").replace(/\/$/, ""),

  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID ?? "",
    authToken: process.env.TWILIO_AUTH_TOKEN ?? "",
    gymNumber: process.env.GYM_NUMBER ?? "",
    callerNumber: process.env.CALLER_NUMBER ?? "",
  },

  elevenLabsApiKey: process.env.ELEVENLABS_API_KEY ?? "",
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? "",
  anthropicModel: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5",
};

export function requireForTelephony(): void {
  const t = config.twilio;
  const missing = [
    ["TWILIO_ACCOUNT_SID", t.accountSid],
    ["TWILIO_AUTH_TOKEN", t.authToken],
    ["GYM_NUMBER", t.gymNumber],
    ["CALLER_NUMBER", t.callerNumber],
    ["PUBLIC_BASE_URL", config.publicBaseUrl],
  ].filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) {
    throw new Error(`Telephony not configured; missing: ${missing.join(", ")} (set SIM_MODE=1 to run without Twilio)`);
  }
}

import { GymPool, GymNode } from "../db/schema.js";

/**
 * Four pre-tested Gym topologies (design §5). 3 levels deep; every pool keeps
 * the same goal reachable ("pharmacist" / a human) so replay+repair always has
 * a target. Pool B moves the pharmacist branch (the SHUFFLE divergence bait).
 * One branch is speech-driven (utterance edge), one branch is Hindi.
 * SHUFFLE randomness is bounded to these rehearsed members — never improvised.
 */
export const GYM_POOLS: Record<GymPool, Record<string, GymNode>> = {
  A: {
    root: {
      say: "Thanks for calling Bayline Pharmacy. Press 1 for refills. Press 2 for store hours and location. Press 3 to speak with a pharmacist. Press 4 for Hindi. Or say refills at any time.",
      options: { "1": "refills", "2": "hours", "3": "pharm", "4": "hindi" },
      utterances: { refills: "refills" },
    },
    refills: {
      say: "Refills menu. Press 1 to refill by prescription number. Press 2 for refill status. Press 0 to return to the main menu.",
      options: { "1": "refillRx", "2": "refillStatus", "0": "root" },
    },
    refillRx: {
      say: "Please enter your prescription number followed by the pound key.",
      terminal: "dead-end",
    },
    refillStatus: {
      say: "Your most recent refill is ready for pickup. Goodbye.",
      terminal: "dead-end",
    },
    hours: {
      say: "We are open nine A M to nine P M, seven days a week, at 14 2 2 Harrison Street. Press 0 for the main menu.",
      options: { "0": "root" },
    },
    pharm: {
      say: "Connecting you to a pharmacist. Press 1 for medication questions. Press 2 for vaccine appointments.",
      options: { "1": "pharmMed", "2": "pharmVax" },
    },
    pharmMed: {
      say: "Pharmacy, this is Dana. How can I help you today?",
      terminal: "human",
    },
    pharmVax: {
      say: "Vaccine desk, how can I help?",
      terminal: "human",
    },
    hindi: {
      say: "Namaste. Refill ke liye ek dabaayen. Pharmacist se baat karne ke liye do dabaayen.",
      lang: "hi-IN",
      options: { "1": "refills", "2": "pharmMed" },
    },
  },

  // Pool B — the classic SHUFFLE: pharmacist moved from 3 to 2, refills reworded.
  B: {
    root: {
      say: "Thanks for calling Bayline Pharmacy. Our menu has changed. Press 1 for prescription refills and status. Press 2 to speak with a pharmacist. Press 3 for store hours. Press 4 for Hindi.",
      options: { "1": "refills", "2": "pharm", "3": "hours", "4": "hindi" },
      utterances: { refills: "refills" },
    },
    refills: {
      say: "Prescription services. Press 1 to refill by prescription number. Press 2 to check the status of a refill. Press 0 for the main menu.",
      options: { "1": "refillRx", "2": "refillStatus", "0": "root" },
    },
    refillRx: {
      say: "Please enter your prescription number followed by the pound key.",
      terminal: "dead-end",
    },
    refillStatus: {
      say: "Your most recent refill is ready for pickup. Goodbye.",
      terminal: "dead-end",
    },
    hours: {
      say: "We are open nine A M to nine P M every day, at 14 2 2 Harrison Street. Press 0 for the main menu.",
      options: { "0": "root" },
    },
    pharm: {
      say: "Pharmacist services. Press 1 for medication questions. Press 2 for vaccine appointments.",
      options: { "1": "pharmMed", "2": "pharmVax" },
    },
    pharmMed: {
      say: "Pharmacy, this is Dana. How can I help you today?",
      terminal: "human",
    },
    pharmVax: {
      say: "Vaccine desk, how can I help?",
      terminal: "human",
    },
    hindi: {
      say: "Namaste. Refill ke liye ek dabaayen. Pharmacist se baat karne ke liye do dabaayen.",
      lang: "hi-IN",
      options: { "1": "refills", "2": "pharmMed" },
    },
  },

  // Pool C — same structure as A but rewritten prompts (tests the "reworded same menu" band).
  C: {
    root: {
      say: "You have reached Bayline Pharmacy. For refills, press 1. For hours and directions, press 2. To talk to a pharmacist, press 3. Hindi ke liye, press 4. You can also just say refills.",
      options: { "1": "refills", "2": "hours", "3": "pharm", "4": "hindi" },
      utterances: { refills: "refills" },
    },
    refills: {
      say: "Refills. To refill using your prescription number, press 1. To hear refill status, press 2. Main menu, press 0.",
      options: { "1": "refillRx", "2": "refillStatus", "0": "root" },
    },
    refillRx: {
      say: "Enter the prescription number, then the pound key.",
      terminal: "dead-end",
    },
    refillStatus: {
      say: "Your refill is ready for pickup. Goodbye.",
      terminal: "dead-end",
    },
    hours: {
      say: "Open nine to nine, every day, 14 2 2 Harrison Street. Press 0 to go back.",
      options: { "0": "root" },
    },
    pharm: {
      say: "To reach a pharmacist: press 1 for medication questions, press 2 for vaccines.",
      options: { "1": "pharmMed", "2": "pharmVax" },
    },
    pharmMed: {
      say: "Pharmacy, Dana speaking. How can I help?",
      terminal: "human",
    },
    pharmVax: {
      say: "Vaccine desk, how can I help?",
      terminal: "human",
    },
    hindi: {
      say: "Namaste. Refill ke liye ek dabaayen. Pharmacist se baat karne ke liye do dabaayen.",
      lang: "hi-IN",
      options: { "1": "refills", "2": "pharmMed" },
    },
  },

  // Pool D — deeper restructure: pharmacist buried one level deeper behind "member services".
  D: {
    root: {
      say: "Thanks for calling Bayline Pharmacy. Press 1 for prescriptions. Press 2 for member services. Press 3 for store information. Press 4 for Hindi.",
      options: { "1": "refills", "2": "member", "3": "hours", "4": "hindi" },
      utterances: { refills: "refills" },
    },
    refills: {
      say: "Prescriptions. Press 1 to refill by prescription number. Press 2 for refill status. Press 0 for the main menu.",
      options: { "1": "refillRx", "2": "refillStatus", "0": "root" },
    },
    refillRx: {
      say: "Please enter your prescription number followed by the pound key.",
      terminal: "dead-end",
    },
    refillStatus: {
      say: "Your most recent refill is ready for pickup. Goodbye.",
      terminal: "dead-end",
    },
    member: {
      say: "Member services. Press 1 to speak with a pharmacist. Press 2 for billing.",
      options: { "1": "pharm", "2": "billing" },
    },
    billing: {
      say: "Billing is available Monday through Friday. Goodbye.",
      terminal: "dead-end",
    },
    hours: {
      say: "We are open nine A M to nine P M daily at 14 2 2 Harrison Street. Press 0 for the main menu.",
      options: { "0": "root" },
    },
    pharm: {
      say: "Pharmacist line. Press 1 for medication questions. Press 2 for vaccine appointments.",
      options: { "1": "pharmMed", "2": "pharmVax" },
    },
    pharmMed: {
      say: "Pharmacy, this is Dana. How can I help you today?",
      terminal: "human",
    },
    pharmVax: {
      say: "Vaccine desk, how can I help?",
      terminal: "human",
    },
    hindi: {
      say: "Namaste. Refill ke liye ek dabaayen. Pharmacist se baat karne ke liye do dabaayen.",
      lang: "hi-IN",
      options: { "1": "refills", "2": "pharmMed" },
    },
  },
};

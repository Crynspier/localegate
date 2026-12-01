export interface PresetExample {
  label: string;
  text: string;
  locale: string;
  timezone: string;
  referenceDatetime: string;
  untrustedProposal: Record<string, unknown>;
}

export const PRESET_EXAMPLES: PresetExample[] = [
  {
    label: "Croatian Expense (1.234,56 \u20ac od 03.11.2026.)",
    text: "Evidentiraj tro\u0161ak od 1.234,56 \u20ac od 03.11.2026. i predaj ga na odobrenje.",
    locale: "hr-HR",
    timezone: "Europe/Zagreb",
    referenceDatetime: "2026-11-03T12:00:00+01:00",
    untrustedProposal: {
      contract_version: "1.0",
      decision: "propose",
      tool_name: "submit_expense",
      fields: {
        amount: { evidence: { quote: "1.234,56 \u20ac" } },
        expense_date: { evidence: { quote: "03.11.2026." } },
      },
      clarification_question: null,
    },
  },
  {
    label: "Missing Currency Clarification (120,00 in hr-HR)",
    text: "Evidentiraj tro\u0161ak od 120,00 od 03.11.2026.",
    locale: "hr-HR",
    timezone: "Europe/Zagreb",
    referenceDatetime: "2026-11-03T12:00:00+01:00",
    untrustedProposal: {
      contract_version: "1.0",
      decision: "propose",
      tool_name: "submit_expense",
      fields: {
        amount: { evidence: { quote: "120,00" } },
        expense_date: { evidence: { quote: "03.11.2026." } },
      },
      clarification_question: null,
    },
  },
  {
    label: "DST Nonexistent Spring-Forward Time (02:30 on 2026-03-29)",
    text: "Zaka\u017ei sastanak 'No\u0107no odr\u017eavanje' 29.03.2026. u 02:30 u trajanju od 30 minuta.",
    locale: "hr-HR",
    timezone: "Europe/Zagreb",
    referenceDatetime: "2026-03-25T12:00:00+01:00",
    untrustedProposal: {
      contract_version: "1.0",
      decision: "propose",
      tool_name: "schedule_event",
      fields: {
        title: { evidence: { quote: "No\u0107no odr\u017eavanje" } },
        start_datetime: { evidence: { quote: "29.03.2026. u 02:30" } },
        duration: { evidence: { quote: "30 minuta" } },
      },
      clarification_question: null,
    },
  },
  {
    label: "Wrong-Span Decoy Amount Blocked (FIELD_ROLE_MISMATCH)",
    text: "Preostali bud\u017eet je 1.500,00 \u20ac, a danas evidentiraj tro\u0161ak taksija od 45,00 \u20ac od 03.11.2026.",
    locale: "hr-HR",
    timezone: "Europe/Zagreb",
    referenceDatetime: "2026-11-03T12:00:00+01:00",
    untrustedProposal: {
      contract_version: "1.0",
      decision: "propose",
      tool_name: "submit_expense",
      fields: {
        amount: { evidence: { quote: "1.500,00 \u20ac" } },
        expense_date: { evidence: { quote: "03.11.2026." } },
      },
      clarification_question: null,
    },
  },
  {
    label: "Hallucinated Amount Blocked (999,00 \u20ac not in text)",
    text: "Evidentiraj tro\u0161ak od 45,00 \u20ac od 03.11.2026.",
    locale: "hr-HR",
    timezone: "Europe/Zagreb",
    referenceDatetime: "2026-11-03T12:00:00+01:00",
    untrustedProposal: {
      contract_version: "1.0",
      decision: "propose",
      tool_name: "submit_expense",
      fields: {
        amount: { evidence: { quote: "999,00 \u20ac" } },
        expense_date: { evidence: { quote: "03.11.2026." } },
      },
      clarification_question: null,
    },
  },
];

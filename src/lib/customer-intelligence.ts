// Shared helpers for the Customer Intelligence module (docs/customer-intelligence.md).

export const CI_TABS = [
  { href: "/customer-intelligence/insights", label: "Insights" },
  { href: "/customer-intelligence/sources", label: "Sources" },
  { href: "/customer-intelligence/technology", label: "Technology" },
];

export const TECHNOLOGY_CATEGORY_LABEL = {
  CORE_SYSTEM: "Core systems",
  WEB: "Web",
  ECOMMERCE: "Ecommerce",
  AI: "AI",
  INFRASTRUCTURE: "Infrastructure",
} as const;

// Core systems/Web/Ecommerce/AI render as one grouped table; Infrastructure
// gets its own section below it (docs/customer-intelligence.md "Technology
// profile") since it's usually a single row, not a category to browse.
export const TECHNOLOGY_SYSTEM_CATEGORIES = [
  "CORE_SYSTEM",
  "WEB",
  "ECOMMERCE",
  "AI",
] as const;

export const DOMAIN_LABEL = {
  COMPANY_BUSINESS: "Company & Business",
  STRATEGY_PRIORITIES: "Strategy & Priorities",
  ORGANISATION_LEADERSHIP: "Organisation & Leadership",
  TECHNOLOGY_DIGITAL: "Technology & Digital Agenda",
  NEWS_CHANGES: "News & Key Changes",
  NOVA_CUSTOMER: "NOVA & Customer",
  PARTNERS_COMPETITION: "Partners & Competition",
} as const;

export type IntelligenceDomainKey = keyof typeof DOMAIN_LABEL;

export const DOMAINS = Object.keys(DOMAIN_LABEL) as IntelligenceDomainKey[];

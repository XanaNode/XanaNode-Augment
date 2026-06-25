// XanaNode canonical type colors — matches the Hugo/Electron design system
export const nodeColors: Record<string, string> = {
  concept:      "bg-[rgba(145,242,166,0.14)] text-[#91f2a6] border-[rgba(145,242,166,0.26)]",
  claim:        "bg-[rgba(255,107,107,0.12)] text-[#ff6b6b] border-[rgba(255,107,107,0.3)]",
  person:       "bg-[rgba(139,211,255,0.15)] text-[#8bd3ff] border-[rgba(139,211,255,0.28)]",
  source:       "bg-[rgba(255,159,122,0.14)] text-[#ff9f7a] border-[rgba(255,159,122,0.28)]",
  observation:  "bg-[rgba(239,71,111,0.12)] text-[#ef476f] border-[rgba(239,71,111,0.3)]",
  essay:        "bg-[rgba(245,158,195,0.14)] text-[#f59ec3] border-[rgba(245,158,195,0.28)]",
  trail:        "bg-[rgba(251,133,0,0.12)] text-[#fb8500] border-[rgba(251,133,0,0.3)]",
  project:      "bg-[rgba(255,209,102,0.14)] text-[#ffd166] border-[rgba(255,209,102,0.28)]",
  organization: "bg-[rgba(240,171,252,0.12)] text-[#f0abfc] border-[rgba(240,171,252,0.3)]",
  media:        "bg-[rgba(85,214,190,0.12)] text-[#55d6be] border-[rgba(85,214,190,0.3)]",
  event:        "bg-[rgba(245,158,11,0.12)] text-[#f59e0b] border-[rgba(245,158,11,0.3)]",
  place:        "bg-[rgba(132,204,22,0.12)] text-[#84cc16] border-[rgba(132,204,22,0.3)]",
  technology:   "bg-[rgba(6,182,212,0.12)] text-[#06b6d4] border-[rgba(6,182,212,0.3)]",
  publication:  "bg-[rgba(167,139,250,0.12)] text-[#a78bfa] border-[rgba(167,139,250,0.3)]",
  community:    "bg-[rgba(251,146,60,0.12)] text-[#fb923c] border-[rgba(251,146,60,0.3)]",
  relationship: "bg-[rgba(236,72,153,0.12)] text-[#ec4899] border-[rgba(236,72,153,0.3)]",
  revision:     "bg-[rgba(148,163,184,0.12)] text-[#94a3b8] border-[rgba(148,163,184,0.26)]",
  schema:       "bg-[rgba(226,232,240,0.08)] text-[#e2e8f0] border-[rgba(226,232,240,0.2)]",
  // legacy / augment-specific
  question:     "bg-[rgba(85,214,190,0.12)] text-[#55d6be] border-[rgba(85,214,190,0.3)]",
  fragment:     "bg-[rgba(148,163,184,0.12)] text-[#94a3b8] border-[rgba(148,163,184,0.26)]",
  knowledge_gap:"bg-[rgba(255,107,107,0.12)] text-[#ff6b6b] border-[rgba(255,107,107,0.3)]",
  hypothesis:   "bg-[rgba(6,182,212,0.12)] text-[#06b6d4] border-[rgba(6,182,212,0.3)]",
};

export function getNodeColor(type: string | undefined | null): string {
  if (!type) return "bg-[rgba(148,163,184,0.1)] text-[#94a3b8] border-[rgba(148,163,184,0.2)]";
  return nodeColors[type.toLowerCase()] ?? "bg-[rgba(148,163,184,0.1)] text-[#94a3b8] border-[rgba(148,163,184,0.2)]";
}

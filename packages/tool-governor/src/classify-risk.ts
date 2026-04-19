export type ToolRiskLevel = "safe" | "moderate" | "risky" | "destructive";

const ACTION_RISK_MAP: Record<string, ToolRiskLevel> = {
  read_file: "safe",
  grep_search: "safe",
  repo_intelligence_query: "moderate",
  language_intelligence_query: "moderate",
  patch_preview_generation: "moderate",
  run_verification_command: "moderate",
  open_page: "moderate",
  inspect_page: "moderate",
  run_browser_verification: "moderate",
  write_file: "risky",
  apply_patch: "destructive"
};

export function classifyRisk(action: string): ToolRiskLevel {
  if (action.startsWith("write_file_remediation:")) {
    return "risky";
  }
  return ACTION_RISK_MAP[action] ?? "moderate";
}

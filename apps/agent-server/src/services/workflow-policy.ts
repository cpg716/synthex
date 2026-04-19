import type {
  BrowserVerificationInput,
  ControlModelTaskClassification,
  VerificationPolicyDecision,
  VerificationRequirement,
  WorkflowKind,
  WorkflowProfile
} from "@local-cursor/shared";

function isUiTask(task: string): boolean {
  return /\b(ui|ux|frontend|page|screen|layout|component|browser)\b/i.test(task);
}

function requirementToReason(kind: "terminal" | "browser", value: VerificationRequirement): string {
  if (value === "required") {
    return `${kind} verification is required by workflow policy.`;
  }
  if (value === "optional") {
    return `${kind} verification is optional for this workflow.`;
  }
  return `${kind} verification is skipped for this workflow.`;
}

function baseProfile(workflow: WorkflowKind): WorkflowProfile {
  switch (workflow) {
    case "investigation":
    case "review":
      return {
        name: workflow,
        autonomyLevel: "conservative",
        applyMode: "preview_only",
        executionBudget: {
          maxSteps: 1,
          allowGrep: false,
          allowExtraFileRead: false
        },
        verificationDefaults: {
          terminal: "optional",
          browser: "skipped"
        },
        reasons: ["Workflow is analysis-oriented and remains preview-first."]
      };

    case "bugfix":
    case "test_fix":
      return {
        name: workflow,
        autonomyLevel: "balanced",
        applyMode: "approval_gated",
        executionBudget: {
          maxSteps: 2,
          allowGrep: true,
          allowExtraFileRead: true
        },
        verificationDefaults: {
          terminal: "required",
          browser: "optional"
        },
        reasons: ["Fix-oriented workflow expects stronger verification before confidence is high."]
      };

    case "refactor":
      return {
        name: workflow,
        autonomyLevel: "balanced",
        applyMode: "approval_gated",
        executionBudget: {
          maxSteps: 2,
          allowGrep: true,
          allowExtraFileRead: true
        },
        verificationDefaults: {
          terminal: "required",
          browser: "optional"
        },
        reasons: ["Refactor workflow expects regression checks after apply."]
      };

    case "feature":
    default:
      return {
        name: workflow,
        autonomyLevel: "balanced",
        applyMode: "approval_gated",
        executionBudget: {
          maxSteps: 2,
          allowGrep: true,
          allowExtraFileRead: true
        },
        verificationDefaults: {
          terminal: "optional",
          browser: "optional"
        },
        reasons: ["Feature workflow balances apply capabilities with bounded verification."]
      };
  }
}

export function resolveWorkflowProfile(input: {
  classification: ControlModelTaskClassification;
  workflowOverride?: WorkflowKind;
}): WorkflowProfile {
  const workflow = input.workflowOverride ?? input.classification.workflow;
  const profile = baseProfile(workflow);
  if (input.workflowOverride && input.workflowOverride !== input.classification.workflow) {
    return {
      ...profile,
      reasons: [
        ...profile.reasons,
        `Workflow override applied (${input.workflowOverride}) instead of classifier result (${input.classification.workflow}).`
      ]
    };
  }
  return profile;
}

export function resolveVerificationPolicy(input: {
  profile: WorkflowProfile;
  task: string;
  verificationCommand?: string;
  browserVerification?: BrowserVerificationInput;
}): VerificationPolicyDecision {
  let terminal: VerificationRequirement = input.profile.verificationDefaults.terminal;
  let browser: VerificationRequirement = input.profile.verificationDefaults.browser;
  const reasons = [...input.profile.reasons];
  const hasVerificationCommand = Boolean(input.verificationCommand?.trim());
  const hasBrowserVerification = Boolean(input.browserVerification?.url?.trim());
  const uiTask = isUiTask(input.task);

  if (!hasVerificationCommand && terminal === "required") {
    reasons.push("Terminal verification is required but no command is currently configured.");
  }
  if (!hasBrowserVerification && browser === "required") {
    reasons.push("Browser verification is required but no browser URL is currently configured.");
  }
  if (hasBrowserVerification && uiTask && browser === "optional") {
    browser = "required";
    reasons.push("Task appears UI-oriented; browser verification was promoted to required.");
  }
  if (!hasBrowserVerification && browser === "optional") {
    browser = "skipped";
    reasons.push("Browser verification is optional and no URL was provided.");
  }
  if (!hasVerificationCommand && terminal === "optional") {
    terminal = "skipped";
    reasons.push("Terminal verification is optional and no command was provided.");
  }

  return {
    workflow: input.profile.name,
    terminal,
    browser,
    applyMode: input.profile.applyMode,
    autonomyLevel: input.profile.autonomyLevel,
    reasons: [
      ...reasons,
      requirementToReason("terminal", terminal),
      requirementToReason("browser", browser)
    ]
  };
}

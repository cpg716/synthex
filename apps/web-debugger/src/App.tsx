import { useRef, useState, type CSSProperties, type FormEvent, type ReactNode, type RefObject } from "react";
import type { PlanResponse, SessionAttempt, SessionTimelineEvent } from "./api/client";
import {
  applyRemediationPreview,
  decideApproval,
  getAgentServerBaseUrl,
  getSessionAttempts,
  getSessionResult,
  getSessionTimeline,
  listPendingApprovals,
  rePreviewUnresolved,
  requestPlan,
  requestRemediationReapproval,
  resumeSession
} from "./api/client";
import {
  buildApplySummary,
  buildHistoryFilterOptions,
  buildHistorySummary,
  buildSummaryCards,
  buildTimelineStory,
  buildVerificationSummary,
  compactPath,
  countHistoryHighlights,
  createDefaultHistoryFilter,
  filterHistory,
  historyFilterHasValue,
  toneForStatus,
  type EventJumpTarget,
  type HistoryFilterCategory,
  type HistoryFilterState,
  type DebuggerTone
} from "./presentation";

type PendingApproval = Awaited<ReturnType<typeof listPendingApprovals>>["pendingApprovals"][number];

const pageStyle: CSSProperties = {
  background: "linear-gradient(180deg, #f7f9fc 0%, #eef3fb 100%)",
  color: "#0f172a",
  minHeight: "100vh",
  padding: 24,
  fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
};

const cardStyle: CSSProperties = {
  background: "#ffffff",
  border: "1px solid #dbe5f0",
  borderRadius: 16,
  padding: 18,
  boxShadow: "0 10px 30px rgba(15, 23, 42, 0.06)"
};

const mutedTextStyle: CSSProperties = {
  color: "#475569",
  margin: 0
};

const rawPreStyle: CSSProperties = {
  whiteSpace: "pre-wrap",
  overflowX: "auto",
  background: "#0f172a",
  color: "#e2e8f0",
  borderRadius: 12,
  padding: 14,
  fontSize: 12,
  lineHeight: 1.45
};

function tonePalette(tone: DebuggerTone): { background: string; color: string; border: string } {
  switch (tone) {
    case "success":
      return { background: "#e8f7ef", color: "#166534", border: "#b9e7c8" };
    case "warning":
      return { background: "#fff6e8", color: "#9a6700", border: "#f4d08c" };
    case "danger":
      return { background: "#fdecec", color: "#b42318", border: "#f0b1ab" };
    case "info":
      return { background: "#e9f2ff", color: "#1d4ed8", border: "#bfd5ff" };
    default:
      return { background: "#eef2f7", color: "#334155", border: "#d5dde8" };
  }
}

function StatusPill({ label, tone }: { label: string; tone: DebuggerTone }) {
  const palette = tonePalette(tone);
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        borderRadius: 999,
        border: `1px solid ${palette.border}`,
        background: palette.background,
        color: palette.color,
        fontSize: 12,
        fontWeight: 700,
        textTransform: "capitalize"
      }}
    >
      {label}
    </span>
  );
}

function Section({
  title,
  subtitle,
  children,
  sectionId,
  sectionRef,
  highlighted = false
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  sectionId?: string;
  sectionRef?: RefObject<HTMLElement | null>;
  highlighted?: boolean;
}) {
  return (
    <section
      id={sectionId}
      ref={sectionRef}
      style={{
        ...cardStyle,
        borderColor: highlighted ? "#1d4ed8" : "#dbe5f0",
        boxShadow: highlighted ? "0 0 0 3px rgba(29, 78, 216, 0.16), 0 10px 30px rgba(15, 23, 42, 0.06)" : cardStyle.boxShadow
      }}
    >
      <div style={{ marginBottom: 16 }}>
        <h2 style={{ margin: 0, fontSize: 20 }}>{title}</h2>
        {subtitle && <p style={{ ...mutedTextStyle, marginTop: 6 }}>{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function SummaryCard({ label, value, detail, tone }: { label: string; value: string; detail: string; tone: DebuggerTone }) {
  return (
    <div
      style={{
        ...cardStyle,
        padding: 16,
        display: "grid",
        gap: 8
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: "#64748b" }}>
          {label}
        </p>
        <StatusPill label={tone} tone={tone} />
      </div>
      <p style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{value}</p>
      <p style={mutedTextStyle}>{detail}</p>
    </div>
  );
}

function ActionChip({
  label,
  onClick,
  tone = "neutral",
  active = false
}: {
  label: string;
  onClick: () => void;
  tone?: DebuggerTone;
  active?: boolean;
}) {
  const palette = tonePalette(tone);
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        borderRadius: 999,
        border: `1px solid ${palette.border}`,
        background: active ? palette.background : "#ffffff",
        color: palette.color,
        padding: "6px 12px",
        fontSize: 12,
        fontWeight: 700,
        cursor: "pointer"
      }}
    >
      {label}
    </button>
  );
}

function RawDetails({
  label,
  data,
  defaultOpen = false,
  open,
  sectionId,
  sectionRef,
  highlighted = false
}: {
  label: string;
  data: unknown;
  defaultOpen?: boolean;
  open?: boolean;
  sectionId?: string;
  sectionRef?: RefObject<HTMLDivElement | null>;
  highlighted?: boolean;
}) {
  return (
    <div
      id={sectionId}
      ref={sectionRef}
      style={{
        marginTop: 10,
        borderRadius: 12,
        boxShadow: highlighted ? "0 0 0 3px rgba(29, 78, 216, 0.12)" : "none"
      }}
    >
      <details open={open ?? defaultOpen}>
        <summary style={{ cursor: "pointer", fontWeight: 700, color: "#1e293b" }}>{label}</summary>
        <pre style={{ ...rawPreStyle, marginTop: 10 }}>{JSON.stringify(data, null, 2)}</pre>
      </details>
    </div>
  );
}

function KeyValue({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: "#64748b" }}>{label}</p>
      <div style={{ fontSize: 14, lineHeight: 1.5 }}>{value}</div>
    </div>
  );
}

function safeList(values: string[] | undefined | null): string {
  return values && values.length > 0 ? values.map((value) => compactPath(value)).join(", ") : "none";
}

async function copyText(value: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
  }
}

export default function App() {
  const [sessionId, setSessionId] = useState("");
  const [repoPath, setRepoPath] = useState("");
  const [entryFile, setEntryFile] = useState("");
  const [task, setTask] = useState("");
  const [workflowProfile, setWorkflowProfile] = useState<"" | "investigation" | "bugfix" | "refactor" | "feature" | "test_fix" | "review">("");
  const [verificationCommand, setVerificationCommand] = useState("");
  const [browserVerificationUrl, setBrowserVerificationUrl] = useState("");
  const [result, setResult] = useState<PlanResponse | null>(null);
  const [pendingApprovals, setPendingApprovals] = useState<PendingApproval[]>([]);
  const [timeline, setTimeline] = useState<SessionTimelineEvent[]>([]);
  const [attempts, setAttempts] = useState<SessionAttempt[]>([]);
  const [resumeMessage, setResumeMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilterState>(createDefaultHistoryFilter);
  const [highlightedSection, setHighlightedSection] = useState<EventJumpTarget["sectionId"] | null>(null);
  const verificationSectionRef = useRef<HTMLElement | null>(null);
  const focusedVerificationSectionRef = useRef<HTMLDivElement | null>(null);
  const applyRemediationSectionRef = useRef<HTMLElement | null>(null);
  const executionTraceRef = useRef<HTMLDivElement | null>(null);
  const contextTraceRef = useRef<HTMLDivElement | null>(null);
  const toolGovernorAuditRef = useRef<HTMLDivElement | null>(null);

  async function runWithErrorHandling(action: () => Promise<void>) {
    try {
      setErrorMessage("");
      await action();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unexpected debugger error.");
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await runWithErrorHandling(async () => {
        const res = await requestPlan({
          sessionId: sessionId || undefined,
          repoPath,
          task,
          workflowProfile: workflowProfile || undefined,
          entryFile: entryFile || undefined,
          verificationCommand: verificationCommand || undefined,
          browserVerification: browserVerificationUrl ? { url: browserVerificationUrl } : undefined
        });
        setResult(res);
        if (res.sessionId) {
          setSessionId(res.sessionId);
        }
        setPendingApprovals(res.pendingApproval ? [res.pendingApproval] : []);
        setTimeline(res.recentHistory?.timeline ?? []);
        setAttempts(res.recentHistory?.attempts ?? []);
        setHistoryFilter(createDefaultHistoryFilter());
        setResumeMessage("");
      });
    } finally {
      setLoading(false);
    }
  }

  async function refreshApprovals() {
    if (!sessionId) {
      return;
    }
    await runWithErrorHandling(async () => {
      const approvals = await listPendingApprovals(sessionId);
      setPendingApprovals(approvals.pendingApprovals);
    });
  }

  async function refreshLatestResult() {
    if (!sessionId) {
      return;
    }
    await runWithErrorHandling(async () => {
      const latest = await getSessionResult(sessionId);
      if (latest.latestResult) {
        setResult(latest.latestResult);
      }
      setTimeline(latest.recentHistory?.timeline ?? []);
      setAttempts(latest.recentHistory?.attempts ?? []);
    });
  }

  async function refreshHistory() {
    if (!sessionId) {
      return;
    }
    await runWithErrorHandling(async () => {
      const [timelineResponse, attemptResponse] = await Promise.all([
        getSessionTimeline(sessionId),
        getSessionAttempts(sessionId)
      ]);
      setTimeline(timelineResponse.timeline);
      setAttempts(attemptResponse.attempts);
    });
  }

  async function onDecision(approvalId: string, decision: "approve" | "deny" | "cancel") {
    if (!sessionId) {
      return;
    }
    await runWithErrorHandling(async () => {
      await decideApproval(sessionId, approvalId, decision);
      const [approvals, latest] = await Promise.all([
        listPendingApprovals(sessionId),
        getSessionResult(sessionId)
      ]);
      setPendingApprovals(approvals.pendingApprovals);
      if (latest.latestResult) {
        setResult(latest.latestResult);
      }
      setTimeline(latest.recentHistory?.timeline ?? []);
      setAttempts(latest.recentHistory?.attempts ?? []);
    });
  }

  async function onResume() {
    if (!sessionId) {
      return;
    }
    await runWithErrorHandling(async () => {
      const resumed = await resumeSession(sessionId, {
        verificationCommand: verificationCommand || undefined,
        browserVerification: browserVerificationUrl ? { url: browserVerificationUrl } : undefined
      });
      setResumeMessage(resumed.message);
      if (resumed.latestResult) {
        setResult(resumed.latestResult);
      }
      setTimeline(resumed.recentHistory?.timeline ?? []);
      setAttempts(resumed.recentHistory?.attempts ?? []);
      const approvals = await listPendingApprovals(sessionId);
      setPendingApprovals(approvals.pendingApprovals);
    });
  }

  async function onRePreviewUnresolved() {
    if (!sessionId) {
      return;
    }
    await runWithErrorHandling(async () => {
      const response = await rePreviewUnresolved(sessionId);
      setResumeMessage(response.message);
      if (response.latestResult) {
        setResult(response.latestResult);
      }
      setTimeline(response.recentHistory?.timeline ?? []);
      setAttempts(response.recentHistory?.attempts ?? []);
    });
  }

  async function onRequestRemediationApproval(filePath: string) {
    if (!sessionId) {
      return;
    }
    await runWithErrorHandling(async () => {
      const response = await requestRemediationReapproval(sessionId, filePath);
      setResumeMessage(response.message);
      if (response.latestResult) {
        setResult(response.latestResult);
      }
      setPendingApprovals(response.pendingApprovals as PendingApproval[]);
      setTimeline(response.recentHistory?.timeline ?? []);
      setAttempts(response.recentHistory?.attempts ?? []);
    });
  }

  async function onApplyRemediationFile(filePath: string) {
    if (!sessionId) {
      return;
    }
    await runWithErrorHandling(async () => {
      const response = await applyRemediationPreview(sessionId, filePath);
      setResumeMessage(response.message);
      if (response.latestResult) {
        setResult(response.latestResult);
      }
      setPendingApprovals(response.pendingApprovals as PendingApproval[]);
      setTimeline(response.recentHistory?.timeline ?? []);
      setAttempts(response.recentHistory?.attempts ?? []);
    });
  }

  const summaryCards = buildSummaryCards(result, pendingApprovals, attempts, timeline);
  const verificationSummary = buildVerificationSummary(result);
  const applySummary = buildApplySummary(result, pendingApprovals);
  const historySummary = buildHistorySummary(attempts, timeline);
  const timelineStory = buildTimelineStory(timeline, attempts);
  const historyOptions = buildHistoryFilterOptions(timelineStory, attempts);
  const filteredHistory = filterHistory(timelineStory, attempts, historyFilter);
  const historyHighlights = countHistoryHighlights(timelineStory);

  function setCategoryFilter(category: HistoryFilterCategory) {
    setHistoryFilter((current) => ({
      ...current,
      category
    }));
  }

  function setAttemptFilter(attemptNumber: number | "all") {
    setHistoryFilter((current) => ({
      ...current,
      attemptNumber
    }));
  }

  function setFileFilter(file: string | "all") {
    setHistoryFilter((current) => ({
      ...current,
      file
    }));
  }

  function setStatusFilter(status: string | "all") {
    setHistoryFilter((current) => ({
      ...current,
      status
    }));
  }

  function jumpToTarget(target: EventJumpTarget) {
    setHighlightedSection(target.sectionId);
    const refMap: Record<EventJumpTarget["sectionId"], HTMLElement | null> = {
      "verification-summary": verificationSectionRef.current,
      "focused-remediation-verification": focusedVerificationSectionRef.current,
      "apply-remediation": applyRemediationSectionRef.current,
      "raw-execution-trace": executionTraceRef.current,
      "raw-context-trace": contextTraceRef.current,
      "raw-tool-governor-audit": toolGovernorAuditRef.current
    };
    const node = refMap[target.sectionId];
    if (node) {
      node.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <div style={pageStyle}>
      <div style={{ maxWidth: 1200, margin: "0 auto", display: "grid", gap: 24 }}>
        <header style={{ display: "grid", gap: 8 }}>
          <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: "#64748b" }}>
            Synthex v1 Debugger
          </p>
          <h1 style={{ margin: 0, fontSize: 36 }}>Debugger, History, and Verification</h1>
          <p style={{ ...mutedTextStyle, maxWidth: 780 }}>
            A compact view over workflow decisions, verification, apply/remediation state, and session history.
            Human-readable summaries come first, with raw detail available where you need it.
          </p>
          <p style={{ ...mutedTextStyle, maxWidth: 780 }}>
            Connected agent-server: <code>{getAgentServerBaseUrl()}</code>
          </p>
        </header>

        {errorMessage && (
          <div style={{ ...cardStyle, borderColor: "#f0b1ab", background: "#fff7f7" }}>
            <p style={{ margin: 0, fontWeight: 700, color: "#b42318" }}>Debugger action failed</p>
            <p style={{ ...mutedTextStyle, marginTop: 8 }}>{errorMessage}</p>
          </div>
        )}

        <Section title="Run a Session" subtitle="Start a new task or continue an existing session from the same debugger surface.">
          <form onSubmit={onSubmit} style={{ display: "grid", gap: 12 }}>
            <input value={sessionId} onChange={(e) => setSessionId(e.target.value)} placeholder="Session ID (optional)" />
            <input value={repoPath} onChange={(e) => setRepoPath(e.target.value)} placeholder="Repo path" />
            <input value={entryFile} onChange={(e) => setEntryFile(e.target.value)} placeholder="Entry file (optional)" />
            <textarea value={task} onChange={(e) => setTask(e.target.value)} placeholder="Task" rows={5} />
            <select value={workflowProfile} onChange={(e) => setWorkflowProfile(e.target.value as typeof workflowProfile)}>
              <option value="">Workflow Profile: Auto</option>
              <option value="investigation">investigation</option>
              <option value="bugfix">bugfix</option>
              <option value="refactor">refactor</option>
              <option value="feature">feature</option>
              <option value="test_fix">test_fix</option>
              <option value="review">review</option>
            </select>
            <input
              value={verificationCommand}
              onChange={(e) => setVerificationCommand(e.target.value)}
              placeholder="Verification command (optional)"
            />
            <input
              value={browserVerificationUrl}
              onChange={(e) => setBrowserVerificationUrl(e.target.value)}
              placeholder="Browser verification URL (optional, localhost only)"
            />
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button type="submit" disabled={loading}>{loading ? "Running..." : "Run"}</button>
              {sessionId && <button type="button" onClick={refreshLatestResult}>Refresh Latest Result</button>}
            </div>
          </form>
        </Section>

        {sessionId && (
          <Section title="Session" subtitle="Current session reference, quick actions, and the latest status message.">
            <div style={{ display: "grid", gap: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
                <div style={{ display: "grid", gap: 4 }}>
                  <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: "#64748b" }}>Session ID</p>
                  <code style={{ fontSize: 14 }}>{sessionId}</code>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" onClick={() => copyText(sessionId)}>Copy Session ID</button>
                  <button type="button" onClick={refreshApprovals}>Refresh Approvals</button>
                  <button type="button" onClick={refreshHistory}>Refresh History</button>
                  <button type="button" onClick={onResume}>Resume Session</button>
                  {result?.rePreviewAvailable && (
                    <button type="button" onClick={onRePreviewUnresolved}>Re-preview Unresolved Files</button>
                  )}
                </div>
              </div>
              {resumeMessage && (
                <div style={{ ...cardStyle, padding: 14, background: "#f8fbff" }}>
                  <p style={{ margin: 0, fontWeight: 700 }}>Latest action</p>
                  <p style={{ ...mutedTextStyle, marginTop: 6 }}>{resumeMessage}</p>
                </div>
              )}
            </div>
          </Section>
        )}

        {result && (
          <>
            <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
              {summaryCards.map((card) => (
                <button
                  key={card.label}
                  type="button"
                  onClick={() => {
                    if (card.label === "Verification") {
                      setCategoryFilter("verification");
                    } else if (card.label === "Apply") {
                      setCategoryFilter("apply");
                    } else if (card.label === "Remediation") {
                      setCategoryFilter("remediation");
                    } else if (card.label === "Approvals") {
                      setCategoryFilter("approval");
                    } else if (card.label === "History") {
                      setHistoryFilter(createDefaultHistoryFilter());
                    }
                  }}
                  style={{ all: "unset", cursor: ["Verification", "Apply", "Remediation", "Approvals", "History"].includes(card.label) ? "pointer" : "default" }}
                >
                  <SummaryCard {...card} />
                </button>
              ))}
            </div>

            {pendingApprovals.length > 0 && (
              <Section title="Pending Approvals" subtitle="Approval scopes are shown compactly first, with raw detail hidden behind expanders.">
                <div style={{ display: "grid", gap: 12 }}>
                  {pendingApprovals.map((approval) => (
                    <div key={approval.id} style={{ ...cardStyle, padding: 14, display: "grid", gap: 10 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <StatusPill label={approval.status} tone={toneForStatus(approval.status)} />
                          <StatusPill label={approval.scope ?? "session_patch"} tone="info" />
                          <span style={{ fontWeight: 700 }}>{approval.patchFileCount ?? 1} file(s)</span>
                        </div>
                        <code style={{ fontSize: 12 }}>{approval.id}</code>
                      </div>
                      <p style={{ margin: 0 }}>{approval.reason}</p>
                      <p style={mutedTextStyle}><strong>Primary target:</strong> {compactPath(approval.targetFilePath)}</p>
                      <p style={mutedTextStyle}><strong>Files:</strong> {safeList(approval.targetFilePaths ?? [approval.targetFilePath])}</p>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <button type="button" onClick={() => onDecision(approval.id, "approve")}>Approve</button>
                        <button type="button" onClick={() => onDecision(approval.id, "deny")}>Deny</button>
                        <button type="button" onClick={() => onDecision(approval.id, "cancel")}>Cancel</button>
                      </div>
                      <RawDetails label="Raw approval detail" data={approval} />
                    </div>
                  ))}
                </div>
              </Section>
            )}

            <Section title="Workflow and Control Model" subtitle="Workflow/profile, orchestration decisions, and why the current bounded path was chosen.">
              <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
                <div style={cardStyle}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12 }}>
                    <h3 style={{ margin: 0, fontSize: 16 }}>Workflow Profile</h3>
                    <StatusPill label={result.workflowProfile?.name ?? "unknown"} tone="info" />
                  </div>
                  <div style={{ display: "grid", gap: 12 }}>
                    <KeyValue label="Autonomy" value={result.workflowProfile?.autonomyLevel ?? "unknown"} />
                    <KeyValue label="Apply Mode" value={result.workflowProfile?.applyMode?.replace("_", " ") ?? "unknown"} />
                    <KeyValue label="Execution Budget" value={`${result.workflowProfile?.executionBudget.maxSteps ?? 0} steps · grep ${result.workflowProfile?.executionBudget.allowGrep ? "on" : "off"} · extra reads ${result.workflowProfile?.executionBudget.allowExtraFileRead ? "on" : "off"}`} />
                    <KeyValue label="Reason" value={result.workflowProfile?.reasons?.[0] ?? "No workflow reason recorded."} />
                  </div>
                </div>

                <div style={cardStyle}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12 }}>
                    <h3 style={{ margin: 0, fontSize: 16 }}>Control Model Decisions</h3>
                    <StatusPill label={result.controlModel?.selectedWorkflow ?? "n/a"} tone="neutral" />
                  </div>
                  <div style={{ display: "grid", gap: 12 }}>
                    <KeyValue label="Autonomy Summary" value={result.controlModel?.autonomyHints?.summary ?? "No autonomy summary."} />
                    <KeyValue label="Context Pruning" value={result.controlModel?.contextPruning?.summary ?? "No context pruning summary."} />
                    <KeyValue label="Retry Strategy" value={result.controlModel?.retryStrategy?.summary ?? "No retry strategy recorded."} />
                    <KeyValue label="Refinement" value={result.controlModel?.refinementDecision?.summary ?? "No refinement decision recorded."} />
                    <KeyValue label="Escalation" value={result.controlModel?.escalationDecision?.summary ?? "No escalation decision recorded."} />
                  </div>
                </div>

                <div style={cardStyle}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12 }}>
                    <h3 style={{ margin: 0, fontSize: 16 }}>Task Shape</h3>
                    <StatusPill label={result.classification?.workflow ?? "n/a"} tone="info" />
                  </div>
                  <div style={{ display: "grid", gap: 12 }}>
                    <KeyValue label="Classification" value={result.classification?.rationale ?? "No classification rationale."} />
                    <KeyValue label="Prompt Shape" value={result.promptShape?.rewrittenTask ?? "No rewritten task available."} />
                    <KeyValue label="Suggested Tools" value={result.promptShape?.suggestedTools?.join(", ") || "none"} />
                    <KeyValue label="Likely Targets" value={safeList(result.promptShape?.likelyTargets)} />
                  </div>
                </div>
              </div>
              <RawDetails label="Raw workflow + control detail" data={{
                classification: result.classification,
                promptShape: result.promptShape,
                controlModel: result.controlModel,
                plan: result.plan
              }} />
            </Section>

            <Section
              title="Verification Summary"
              subtitle="What verification mode ran, why that mode was chosen, what evidence mattered, and whether more action is blocked."
              sectionId="verification-summary"
              sectionRef={verificationSectionRef}
              highlighted={highlightedSection === "verification-summary"}
            >
              <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
                <div
                  id="focused-remediation-verification"
                  ref={focusedVerificationSectionRef}
                  style={{
                    ...cardStyle,
                    borderColor: highlightedSection === "focused-remediation-verification" ? "#1d4ed8" : "#dbe5f0",
                    boxShadow: highlightedSection === "focused-remediation-verification" ? "0 0 0 3px rgba(29, 78, 216, 0.12)" : cardStyle.boxShadow
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12 }}>
                    <h3 style={{ margin: 0, fontSize: 16 }}>Unified Verification</h3>
                    <StatusPill label={verificationSummary.status} tone={verificationSummary.tone} />
                  </div>
                  <div style={{ display: "grid", gap: 12 }}>
                    <KeyValue label="Selected Mode" value={verificationSummary.selectedMode} />
                    <KeyValue label="Summary" value={verificationSummary.summary} />
                    <KeyValue label="Why This Mode" value={verificationSummary.rationale} />
                    <KeyValue label="Evidence" value={verificationSummary.evidence} />
                    <KeyValue label="More Action Blocked" value={result.moreActionBlocked ? "yes" : "no"} />
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <ActionChip
                      label="Show verification events"
                      tone="info"
                      onClick={() => setCategoryFilter("verification")}
                      active={historyFilter.category === "verification"}
                    />
                  </div>
                </div>

                <div style={cardStyle}>
                  <h3 style={{ marginTop: 0, fontSize: 16 }}>Terminal / Browser Status</h3>
                  <div style={{ display: "grid", gap: 12 }}>
                    <KeyValue label="Terminal" value={result.unifiedVerification?.terminal ? `${result.unifiedVerification.terminal.status} · ${result.unifiedVerification.terminal.summary}` : "No terminal record"} />
                    <KeyValue label="Browser" value={result.unifiedVerification?.browser ? `${result.unifiedVerification.browser.status} · ${result.unifiedVerification.browser.summary}` : "No browser record"} />
                    <KeyValue label="Policy" value={result.unifiedVerification?.policyDecision?.reasons?.[0] ?? "No policy reason recorded."} />
                    <KeyValue label="Signals" value={result.selectedVerificationSignals?.join(" | ") || "none"} />
                  </div>
                </div>

                <div style={cardStyle}>
                  <h3 style={{ marginTop: 0, fontSize: 16 }}>Focused Remediation Verification</h3>
                  {result.remediation?.remediationFiles.some((item) => item.followUp.verification)
                    ? (
                      <div style={{ display: "grid", gap: 12 }}>
                        {result.remediation.remediationFiles
                          .filter((item) => item.followUp.verification)
                          .map((item) => (
                            <div key={`${item.filePath}-verification`} style={{ border: "1px solid #dbe5f0", borderRadius: 12, padding: 12 }}>
                              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                                <strong>{compactPath(item.filePath)}</strong>
                                <StatusPill label={item.followUp.verification?.status ?? "unknown"} tone={toneForStatus(item.followUp.verification?.status ?? "unknown")} />
                              </div>
                              <p style={{ marginBottom: 0 }}>{item.followUp.verification?.summary}</p>
                              <p style={mutedTextStyle}><strong>Mode:</strong> {item.followUp.verification?.selectedMode ?? "unknown"} · <strong>Resolved:</strong> {item.followUp.verification?.resolved ? "yes" : "no"}</p>
                              <p style={mutedTextStyle}><strong>Hint Summary:</strong> {item.followUp.verification?.verificationHintSummary ?? "none"}</p>
                              <p style={mutedTextStyle}><strong>Why:</strong> {item.followUp.verification?.selectionReason ?? "none"}</p>
                              <p style={mutedTextStyle}><strong>Evidence:</strong> {item.followUp.verification?.evidenceSummary ?? "none"}</p>
                              {item.followUp.verification?.selectedVerificationHints && (
                                <p style={mutedTextStyle}>
                                  <strong>Hints:</strong> workspace {item.followUp.verification.selectedVerificationHints.workspaceScope ?? "none"} · language {item.followUp.verification.selectedVerificationHints.fileLanguage} · related {safeList(item.followUp.verification.selectedVerificationHints.relatedFiles)}
                                </p>
                              )}
                              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                                <ActionChip
                                  label="Show this file"
                                  tone="info"
                                  onClick={() => setFileFilter(compactPath(item.filePath))}
                                  active={historyFilter.file === compactPath(item.filePath)}
                                />
                                <ActionChip
                                  label="Show verification history"
                                  tone="info"
                                  onClick={() => setCategoryFilter("verification")}
                                  active={historyFilter.category === "verification"}
                                />
                              </div>
                              <RawDetails label={`Raw verification detail for ${compactPath(item.filePath)}`} data={item.followUp.verification} />
                            </div>
                          ))}
                      </div>
                    )
                    : <p style={mutedTextStyle}>No file-scoped remediation verification has been recorded yet.</p>}
                </div>
              </div>
              <RawDetails label="Raw verification detail" data={{
                unifiedVerification: result.unifiedVerification,
                terminalVerification: result.verificationResult,
                browserVerification: result.browserVerificationResult
              }} />
            </Section>

            <Section
              title="Apply and Remediation"
              subtitle="Make it obvious what succeeded, what failed, what still needs attention, and whether the issue is resolved now."
              sectionId="apply-remediation"
              sectionRef={applyRemediationSectionRef}
              highlighted={highlightedSection === "apply-remediation"}
            >
              <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
                <div style={cardStyle}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12 }}>
                    <h3 style={{ margin: 0, fontSize: 16 }}>Apply Summary</h3>
                    <StatusPill label={applySummary.status} tone={applySummary.tone} />
                  </div>
                  <div style={{ display: "grid", gap: 12 }}>
                    <KeyValue label="Summary" value={applySummary.summary} />
                    <KeyValue label="Applied" value={String(applySummary.appliedCount)} />
                    <KeyValue label="Unresolved" value={String(applySummary.unresolvedCount)} />
                    <KeyValue label="Resolved Remediation" value={String(applySummary.resolvedCount)} />
                    <KeyValue label="Next Action" value={applySummary.nextAction} />
                  </div>
                  <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <ActionChip label="Show apply events" tone="info" onClick={() => setCategoryFilter("apply")} active={historyFilter.category === "apply"} />
                    <ActionChip label="Show remediation events" tone="warning" onClick={() => setCategoryFilter("remediation")} active={historyFilter.category === "remediation"} />
                  </div>
                </div>

                <div style={cardStyle}>
                  <h3 style={{ marginTop: 0, fontSize: 16 }}>Focused Re-preview</h3>
                  {result.rePreviewResult
                    ? (
                      <div style={{ display: "grid", gap: 12 }}>
                        <KeyValue label="Summary" value={result.rePreviewResult.summary} />
                        <KeyValue label="Targets" value={safeList(result.rePreviewResult.targetFilePaths)} />
                        <KeyValue label="Patch Entries" value={String(result.rePreviewResult.patchPreview.filePatches?.length ?? 0)} />
                      </div>
                    )
                    : <p style={mutedTextStyle}>No focused re-preview has been generated for this session.</p>}
                </div>
              </div>

              <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
                {result.remediation
                  ? result.remediation.remediationFiles.map((item) => (
                    <div key={item.filePath} style={{ ...cardStyle, padding: 16, display: "grid", gap: 10 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <button type="button" onClick={() => setFileFilter(compactPath(item.filePath))} style={{ all: "unset", fontWeight: 700, cursor: "pointer" }}>{compactPath(item.filePath)}</button>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <StatusPill label={item.followUp.resolved ? "resolved" : "needs attention"} tone={item.followUp.resolved ? "success" : "warning"} />
                          <StatusPill label={item.conflictKind ?? "skipped"} tone={item.conflictKind ? "warning" : "neutral"} />
                        </div>
                      </div>
                      <p style={{ margin: 0 }}>{item.explanation}</p>
                      <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
                        <KeyValue label="Refusal Reason" value={item.refusalReason} />
                        <KeyValue label="Suggested Next Step" value={item.suggestedNextStep} />
                        <KeyValue label="Approval State" value={item.followUp.approval.summary} />
                        <KeyValue label="Second Apply" value={item.followUp.applyOutcome?.summary ?? "Not attempted"} />
                      </div>
                      {item.evidenceSummary && <p style={mutedTextStyle}><strong>Evidence:</strong> {item.evidenceSummary}</p>}
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <ActionChip
                          label="Show this file in history"
                          tone="warning"
                          onClick={() => setFileFilter(compactPath(item.filePath))}
                          active={historyFilter.file === compactPath(item.filePath)}
                        />
                        <ActionChip
                          label="Show remediation history"
                          tone="warning"
                          onClick={() => setCategoryFilter("remediation")}
                          active={historyFilter.category === "remediation"}
                        />
                        {item.followUp.approval.status === "not_requested" && item.followUp.approval.allowed && (
                          <button type="button" onClick={() => onRequestRemediationApproval(item.filePath)}>
                            Request File Approval
                          </button>
                        )}
                        {item.followUp.secondApplyAllowed && (
                          <button type="button" onClick={() => onApplyRemediationFile(item.filePath)}>
                            Apply Focused File
                          </button>
                        )}
                      </div>
                      {item.followUp.sourcePatch && (
                        <RawDetails label={`Focused patch for ${compactPath(item.filePath)}`} data={item.followUp.sourcePatch} />
                      )}
                      {item.followUp.applyOutcome && (
                        <RawDetails label={`Second apply detail for ${compactPath(item.filePath)}`} data={item.followUp.applyOutcome} />
                      )}
                    </div>
                  ))
                  : <p style={mutedTextStyle}>No remediation guidance recorded. This usually means apply either has not run yet or finished cleanly.</p>}
              </div>

              <RawDetails label="Raw apply + remediation detail" data={{
                patchApplyResult: result.patchApplyResult,
                remediation: result.remediation,
                rePreviewResult: result.rePreviewResult
              }} />
            </Section>

            <Section title="Timeline and History" subtitle="A bounded story of what happened first, where approvals happened, and where verification/remediation changed course.">
              <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                <button type="button" onClick={() => setAttemptFilter("all")} style={{ all: "unset", cursor: "pointer" }}><SummaryCard label="Attempts" value={String(historySummary.attemptCount)} detail={historySummary.latestAttempt} tone="neutral" /></button>
                <button type="button" onClick={() => setHistoryFilter(createDefaultHistoryFilter())} style={{ all: "unset", cursor: "pointer" }}><SummaryCard label="Timeline Events" value={String(historySummary.timelineCount)} detail={historySummary.latestEvent} tone="neutral" /></button>
                <button type="button" onClick={() => setCategoryFilter("approval")} style={{ all: "unset", cursor: "pointer" }}><SummaryCard label="Approvals" value={String(historySummary.approvalCount)} detail="Approval request/decision events" tone={historySummary.approvalCount > 0 ? "info" : "neutral"} /></button>
                <button type="button" onClick={() => setCategoryFilter("remediation")} style={{ all: "unset", cursor: "pointer" }}><SummaryCard label="Remediations" value={String(historySummary.remediationCount)} detail="Re-preview, remediation, and second-apply events" tone={historySummary.remediationCount > 0 ? "warning" : "neutral"} /></button>
                <button type="button" onClick={() => setCategoryFilter("verification")} style={{ all: "unset", cursor: "pointer" }}><SummaryCard label="Verification Events" value={String(historySummary.verificationCount)} detail="Terminal, browser, and aggregate verification events" tone={historySummary.verificationCount > 0 ? "info" : "neutral"} /></button>
              </div>

              <div style={{ ...cardStyle, marginTop: 16, padding: 16, display: "grid", gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 16 }}>Filter and Drill-down</h3>
                    <p style={{ ...mutedTextStyle, marginTop: 6 }}>
                      Narrow the history slice by category, attempt, file, or status. Summary cards, attempts, and file badges jump here directly.
                    </p>
                  </div>
                  {historyFilterHasValue(historyFilter) && (
                    <button type="button" onClick={() => setHistoryFilter(createDefaultHistoryFilter())}>Clear Filters</button>
                  )}
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <ActionChip label="All events" onClick={() => setCategoryFilter("all")} active={historyFilter.category === "all"} />
                  {historyOptions.categories.map((option) => (
                    <ActionChip
                      key={option.value}
                      label={`${option.label} (${option.count})`}
                      onClick={() => setCategoryFilter(option.value)}
                      active={historyFilter.category === option.value}
                      tone={option.value === "remediation" ? "warning" : option.value === "verification" || option.value === "approval" ? "info" : "neutral"}
                    />
                  ))}
                </div>
                <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                  <label style={{ display: "grid", gap: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Attempt</span>
                    <select value={String(historyFilter.attemptNumber)} onChange={(event) => setAttemptFilter(event.target.value === "all" ? "all" : Number(event.target.value))}>
                      <option value="all">All attempts</option>
                      {historyOptions.attempts.map((option) => (
                        <option key={option.value} value={option.value}>{option.label} ({option.count})</option>
                      ))}
                    </select>
                  </label>
                  <label style={{ display: "grid", gap: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>File</span>
                    <select value={historyFilter.file} onChange={(event) => setFileFilter(event.target.value)}>
                      <option value="all">All files</option>
                      {historyOptions.files.map((option) => (
                        <option key={option.value} value={option.value}>{option.label} ({option.count})</option>
                      ))}
                    </select>
                  </label>
                  <label style={{ display: "grid", gap: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Status</span>
                    <select value={historyFilter.status} onChange={(event) => setStatusFilter(event.target.value)}>
                      <option value="all">All statuses</option>
                      {historyOptions.statuses.map((option) => (
                        <option key={option.value} value={option.value}>{option.label} ({option.count})</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div style={{ display: "grid", gap: 6 }}>
                  <p style={{ margin: 0, fontWeight: 700 }}>{filteredHistory.summary}</p>
                  <p style={mutedTextStyle}>
                    History spans {historyHighlights.categoryCount} categories, {historyHighlights.fileCount} files, and {historyHighlights.attemptCount} attempts.
                  </p>
                </div>
              </div>

              <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
                {filteredHistory.attempts.length === 0
                  ? <p style={mutedTextStyle}>No attempts recorded yet.</p>
                  : filteredHistory.attempts.slice().reverse().map((attempt) => (
                    <div key={attempt.id} style={{ ...cardStyle, padding: 14, display: "grid", gap: 10 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <StatusPill label={attempt.status} tone={toneForStatus(attempt.status)} />
                          <button type="button" onClick={() => setAttemptFilter(attempt.attemptNumber)} style={{ all: "unset", fontWeight: 700, cursor: "pointer" }}>Attempt {attempt.attemptNumber}</button>
                        </div>
                        <span style={{ color: "#64748b", fontSize: 13 }}>{attempt.trigger}</span>
                      </div>
                      <p style={{ margin: 0 }}>{attempt.outcome}</p>
                      <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
                        <KeyValue label="Reason" value={attempt.reason} />
                        <KeyValue label="Refinement" value={attempt.refinementSummary ?? "none"} />
                        <KeyValue label="Remediation" value={attempt.remediationSummary ?? "none"} />
                        <KeyValue label="Verification" value={attempt.remediationVerificationSummary ?? "none"} />
                      </div>
                      {attempt.blockedReason && <p style={mutedTextStyle}><strong>Blocked:</strong> {attempt.blockedReason}</p>}
                      <details>
                        <summary style={{ cursor: "pointer", fontWeight: 700 }}>Attempt detail</summary>
                        <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
                          <p style={mutedTextStyle}><strong>Started:</strong> {attempt.startedAt}</p>
                          <p style={mutedTextStyle}><strong>Updated:</strong> {attempt.updatedAt}</p>
                          {attempt.completedAt && <p style={mutedTextStyle}><strong>Completed:</strong> {attempt.completedAt}</p>}
                          <p style={mutedTextStyle}><strong>Event IDs:</strong> {attempt.eventIds.join(", ") || "none"}</p>
                          <p style={mutedTextStyle}><strong>Trace refs:</strong> {attempt.traceIds.join(", ") || "none"}</p>
                        </div>
                      </details>
                    </div>
                  ))}
              </div>

              <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
                {filteredHistory.timeline.length === 0
                  ? <p style={mutedTextStyle}>No timeline events recorded yet.</p>
                  : filteredHistory.timeline.map((event, index) => (
                    <div key={event.id} style={{ display: "grid", gap: 10, gridTemplateColumns: "24px 1fr" }}>
                      <div style={{ display: "grid", justifyItems: "center" }}>
                        <div style={{ width: 12, height: 12, borderRadius: 999, background: tonePalette(toneForStatus(event.category)).border, marginTop: 8 }} />
                        {index < filteredHistory.timeline.length - 1 && <div style={{ width: 2, minHeight: 48, background: "#dbe5f0", marginTop: 6 }} />}
                      </div>
                      <div style={{ ...cardStyle, padding: 14, display: "grid", gap: 8 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                            <StatusPill label={event.category} tone={toneForStatus(event.category)} />
                            <StatusPill label={event.status} tone={toneForStatus(event.status)} />
                            <strong style={{ textTransform: "capitalize" }}>{event.title}</strong>
                          </div>
                          <span style={{ color: "#64748b", fontSize: 13 }}>{event.timestamp}</span>
                        </div>
                        <p style={{ margin: 0 }}>{event.summary}</p>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                          <button type="button" onClick={() => setAttemptFilter(event.attemptNumber ?? "all")} style={{ all: "unset", color: "#475569", cursor: "pointer", fontWeight: 700 }}>{event.attemptLabel}</button>
                          {event.files.map((file) => (
                            <ActionChip key={`${event.id}-${file}`} label={file} tone="info" onClick={() => setFileFilter(file)} active={historyFilter.file === file} />
                          ))}
                          {event.jumpTarget && (
                            <ActionChip
                              label={`Jump: ${event.jumpTarget.label}`}
                              tone={event.jumpTarget.kind === "remediation" ? "warning" : event.jumpTarget.kind === "audit" ? "neutral" : "info"}
                              onClick={() => jumpToTarget(event.jumpTarget!)}
                              active={highlightedSection === event.jumpTarget.sectionId}
                            />
                          )}
                        </div>
                        {event.jumpTarget && (
                          <p style={mutedTextStyle}>
                            <strong>Jump target:</strong> {event.jumpTarget.summary}
                          </p>
                        )}
                        <details>
                          <summary style={{ cursor: "pointer", fontWeight: 700 }}>Event detail</summary>
                          <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
                            <p style={mutedTextStyle}><strong>Trace refs:</strong> {event.traceIds.join(", ") || "none"}</p>
                            {Object.keys(event.payload).length > 0 && <pre style={rawPreStyle}>{JSON.stringify(event.payload, null, 2)}</pre>}
                          </div>
                        </details>
                      </div>
                    </div>
                  ))}
              </div>
            </Section>

            <Section title="Raw Detail" subtitle="The human-readable summary comes first, but raw snapshots remain available for audits and debugging.">
              <RawDetails label="Classification" data={result.classification} />
              <RawDetails label="Prompt Shape" data={result.promptShape} />
              <RawDetails label="Plan" data={result.plan} />
              <RawDetails label="Patch Preview" data={result.patchPreview} />
              <RawDetails
                label="Execution Trace"
                data={result.executionTrace}
                sectionId="raw-execution-trace"
                sectionRef={executionTraceRef}
                open={highlightedSection === "raw-execution-trace"}
                highlighted={highlightedSection === "raw-execution-trace"}
              />
              <RawDetails
                label="Context Trace"
                data={result.contextTrace}
                sectionId="raw-context-trace"
                sectionRef={contextTraceRef}
                open={highlightedSection === "raw-context-trace"}
                highlighted={highlightedSection === "raw-context-trace"}
              />
              <RawDetails
                label="Tool Governor Audit"
                data={result.toolGovernorAudit}
                sectionId="raw-tool-governor-audit"
                sectionRef={toolGovernorAuditRef}
                open={highlightedSection === "raw-tool-governor-audit"}
                highlighted={highlightedSection === "raw-tool-governor-audit"}
              />
            </Section>
          </>
        )}
      </div>
    </div>
  );
}

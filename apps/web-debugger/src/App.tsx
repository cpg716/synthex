import { useState } from "react";
import {
  applyRemediationPreview,
  decideApproval,
  getSessionResult,
  getSessionAttempts,
  getSessionTimeline,
  listPendingApprovals,
  rePreviewUnresolved,
  requestRemediationReapproval,
  requestPlan,
  resumeSession
} from "./api/client";

export default function App() {
  const [sessionId, setSessionId] = useState("");
  const [repoPath, setRepoPath] = useState("");
  const [entryFile, setEntryFile] = useState("");
  const [task, setTask] = useState("");
  const [workflowProfile, setWorkflowProfile] = useState<"" | "investigation" | "bugfix" | "refactor" | "feature" | "test_fix" | "review">("");
  const [verificationCommand, setVerificationCommand] = useState("");
  const [browserVerificationUrl, setBrowserVerificationUrl] = useState("");
  const [result, setResult] = useState<any>(null);
  const [pendingApprovals, setPendingApprovals] = useState<any[]>([]);
  const [timeline, setTimeline] = useState<any[]>([]);
  const [attempts, setAttempts] = useState<any[]>([]);
  const [resumeMessage, setResumeMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await requestPlan({
        sessionId: sessionId || undefined,
        repoPath,
        task,
        workflowProfile: workflowProfile || undefined,
        entryFile: entryFile || undefined,
        verificationCommand: verificationCommand || undefined,
        browserVerification: browserVerificationUrl
          ? {
              url: browserVerificationUrl
            }
          : undefined
      });
      setResult(res);
      if (res.sessionId) {
        setSessionId(res.sessionId);
      }
      if (res.pendingApproval) {
        setPendingApprovals([res.pendingApproval]);
      }
      setTimeline(res.recentHistory?.timeline ?? []);
      setAttempts(res.recentHistory?.attempts ?? []);
    } finally {
      setLoading(false);
    }
  }

  async function refreshApprovals() {
    if (!sessionId) {
      return;
    }
    const approvals = await listPendingApprovals(sessionId);
    setPendingApprovals(approvals.pendingApprovals);
  }

  async function refreshLatestResult() {
    if (!sessionId) {
      return;
    }
    const latest = await getSessionResult(sessionId);
    if (latest.latestResult) {
      setResult(latest.latestResult);
    }
    setTimeline(latest.recentHistory?.timeline ?? []);
    setAttempts(latest.recentHistory?.attempts ?? []);
  }

  async function refreshHistory() {
    if (!sessionId) {
      return;
    }
    const [timelineResponse, attemptResponse] = await Promise.all([
      getSessionTimeline(sessionId),
      getSessionAttempts(sessionId)
    ]);
    setTimeline(timelineResponse.timeline);
    setAttempts(attemptResponse.attempts);
  }

  async function onDecision(approvalId: string, decision: "approve" | "deny" | "cancel") {
    if (!sessionId) {
      return;
    }
    await decideApproval(sessionId, approvalId, decision);
    await refreshApprovals();
    await refreshLatestResult();
  }

  async function onResume() {
    if (!sessionId) {
      return;
    }
    const resumed = await resumeSession(sessionId, {
      verificationCommand: verificationCommand || undefined,
      browserVerification: browserVerificationUrl
        ? {
            url: browserVerificationUrl
          }
        : undefined
    });
    setResumeMessage(resumed.message);
    if (resumed.latestResult) {
      setResult(resumed.latestResult);
    }
    setTimeline(resumed.recentHistory?.timeline ?? []);
    setAttempts(resumed.recentHistory?.attempts ?? []);
    await refreshApprovals();
    await refreshHistory();
  }

  async function onRePreviewUnresolved() {
    if (!sessionId) {
      return;
    }
    const response = await rePreviewUnresolved(sessionId);
    setResumeMessage(response.message);
    if (response.latestResult) {
      setResult(response.latestResult);
    }
    setTimeline(response.recentHistory?.timeline ?? []);
    setAttempts(response.recentHistory?.attempts ?? []);
    await refreshHistory();
  }

  async function onRequestRemediationApproval(filePath: string) {
    if (!sessionId) {
      return;
    }
    const response = await requestRemediationReapproval(sessionId, filePath);
    setResumeMessage(response.message);
    if (response.latestResult) {
      setResult(response.latestResult);
    }
    setPendingApprovals(response.pendingApprovals as any[]);
    setTimeline(response.recentHistory?.timeline ?? []);
    setAttempts(response.recentHistory?.attempts ?? []);
    await refreshHistory();
  }

  async function onApplyRemediationFile(filePath: string) {
    if (!sessionId) {
      return;
    }
    const response = await applyRemediationPreview(sessionId, filePath);
    setResumeMessage(response.message);
    if (response.latestResult) {
      setResult(response.latestResult);
    }
    setPendingApprovals(response.pendingApprovals as any[]);
    setTimeline(response.recentHistory?.timeline ?? []);
    setAttempts(response.recentHistory?.attempts ?? []);
    await refreshHistory();
  }

  return (
    <div style={{ padding: 24, fontFamily: "sans-serif", maxWidth: 1000 }}>
      <h1>Synthex Debugger</h1>
      <form onSubmit={onSubmit} style={{ display: "grid", gap: 12, marginBottom: 24 }}>
        <input value={sessionId} onChange={(e) => setSessionId(e.target.value)} placeholder="Session ID (optional)" />
        <input value={repoPath} onChange={(e) => setRepoPath(e.target.value)} placeholder="Repo path" />
        <input value={entryFile} onChange={(e) => setEntryFile(e.target.value)} placeholder="Entry file (optional)" />
        <textarea value={task} onChange={(e) => setTask(e.target.value)} placeholder="Task" rows={6} />
        <select value={workflowProfile} onChange={(e) => setWorkflowProfile(e.target.value as any)}>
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
          placeholder="Verification command (optional, e.g. pnpm -w typecheck)"
        />
        <input
          value={browserVerificationUrl}
          onChange={(e) => setBrowserVerificationUrl(e.target.value)}
          placeholder="Browser verification URL (optional, localhost only)"
        />
        <button type="submit" disabled={loading}>{loading ? "Running..." : "Run"}</button>
      </form>

      {sessionId && (
        <section style={{ marginBottom: 24 }}>
          <h2>Session</h2>
          <pre>{sessionId}</pre>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={refreshApprovals}>Refresh Approvals</button>
            <button type="button" onClick={refreshHistory}>Refresh History</button>
            <button type="button" onClick={onResume}>Resume Session</button>
            {result?.rePreviewAvailable && (
              <button type="button" onClick={onRePreviewUnresolved}>Re-preview Unresolved Files</button>
            )}
          </div>
          {resumeMessage && <pre>{resumeMessage}</pre>}
        </section>
      )}

      {pendingApprovals.length > 0 && (
        <section style={{ marginBottom: 24 }}>
          <h2>Pending Approvals</h2>
          <pre>{JSON.stringify(pendingApprovals, null, 2)}</pre>
          {pendingApprovals.map((approval) => (
            <p key={`${approval.id}-scope`}>
              <strong>Scope:</strong> {approval.patchFileCount ?? approval.targetFilePaths?.length ?? 1} file(s)
              {" · "}
              <strong>Kind:</strong> {approval.scope ?? "session_patch"}
            </p>
          ))}
          {pendingApprovals.map((approval) => (
            <div key={approval.id} style={{ display: "flex", gap: 8, marginBottom: 8 }}>
              <button type="button" onClick={() => onDecision(approval.id, "approve")}>Approve</button>
              <button type="button" onClick={() => onDecision(approval.id, "deny")}>Deny</button>
              <button type="button" onClick={() => onDecision(approval.id, "cancel")}>Cancel</button>
            </div>
          ))}
        </section>
      )}

      {result && (
        <div style={{ display: "grid", gap: 24 }}>
          <section>
            <h2>Recent Attempts</h2>
            {attempts.length === 0
              ? <p>No attempts recorded yet.</p>
              : (
                <div style={{ display: "grid", gap: 12 }}>
                  {attempts.slice().reverse().map((attempt) => (
                    <div key={attempt.id} style={{ border: "1px solid #ddd", borderRadius: 8, padding: 12 }}>
                      <p><strong>Attempt #{attempt.attemptNumber}</strong> · {attempt.status}</p>
                      <p><strong>Trigger:</strong> {attempt.trigger}</p>
                      <p><strong>Reason:</strong> {attempt.reason}</p>
                      <p><strong>Outcome:</strong> {attempt.outcome}</p>
                      <p><strong>Refinement:</strong> {attempt.refinementSummary ?? "none"}</p>
                      <p><strong>Refinement Input:</strong> {attempt.refinementInputSummary ?? "none"}</p>
                      <p><strong>Escalation:</strong> {attempt.escalationSummary ?? "none"}</p>
                      <p><strong>Remediation:</strong> {attempt.remediationSummary ?? "none"}</p>
                      <p><strong>Re-preview:</strong> {attempt.rePreviewSummary ?? "none"}</p>
                      <p><strong>Verification Hints:</strong> {attempt.remediationVerificationHintSummary ?? "none"}</p>
                      <p><strong>Remediation Verification:</strong> {attempt.remediationVerificationSummary ?? "none"}</p>
                      {attempt.blockedReason && <p><strong>Blocked Reason:</strong> {attempt.blockedReason}</p>}
                      <p><strong>Started:</strong> {attempt.startedAt}</p>
                      <p><strong>Updated:</strong> {attempt.updatedAt}</p>
                      {attempt.completedAt && <p><strong>Completed:</strong> {attempt.completedAt}</p>}
                      <p><strong>Events:</strong> {attempt.eventIds.length} · <strong>Trace refs:</strong> {attempt.traceIds.join(", ") || "none"}</p>
                    </div>
                  ))}
                </div>
              )}
          </section>

          <section>
            <h2>Timeline</h2>
            {timeline.length === 0
              ? <p>No timeline events recorded yet.</p>
              : (
                <div style={{ display: "grid", gap: 12 }}>
                  {timeline.slice().reverse().map((event) => (
                    <div key={event.id} style={{ borderLeft: "4px solid #333", padding: "8px 12px", background: "#fafafa" }}>
                      <p><strong>{event.type}</strong> · {event.timestamp}</p>
                      <p>{event.summary}</p>
                      <p><strong>Attempt:</strong> {event.attemptNumber ?? "n/a"}</p>
                      <p><strong>Trace refs:</strong> {event.traceIds.join(", ") || "none"}</p>
                      {Object.keys(event.payload ?? {}).length > 0 && (
                        <pre>{JSON.stringify(event.payload, null, 2)}</pre>
                      )}
                    </div>
                  ))}
                </div>
              )}
          </section>

          <section>
            <h2>Classification</h2>
            <pre>{JSON.stringify(result.classification, null, 2)}</pre>
          </section>

          <section>
            <h2>Prompt Shape</h2>
            <pre>{JSON.stringify(result.promptShape, null, 2)}</pre>
          </section>

          <section>
            <h2>Control Model</h2>
            <p><strong>Selected Workflow:</strong> {result.controlModel?.selectedWorkflow ?? "n/a"}</p>
            <p><strong>Autonomy Summary:</strong> {result.controlModel?.autonomyHints?.summary ?? "No autonomy summary."}</p>
            <p><strong>Context Pruning:</strong> {result.controlModel?.contextPruning?.summary ?? "No context pruning summary."}</p>
            <p><strong>Retry Summary:</strong> {result.controlModel?.retryStrategy?.summary ?? "No retry strategy."}</p>
            <p><strong>Refinement Decision:</strong> {result.controlModel?.refinementDecision?.summary ?? "No refinement decision."}</p>
            <p><strong>Refinement Input:</strong> {result.controlModel?.targetedRefinement?.refinementInputSummary ?? "No targeted refinement input."}</p>
            <p><strong>Localization:</strong> {result.controlModel?.targetedRefinement?.localizationSummary ?? "No precision localization summary."}</p>
            <p><strong>Refinement Context:</strong> {result.controlModel?.targetedRefinement?.refinementContextSummary ?? "No targeted refinement context."}</p>
            <p><strong>Escalation Decision:</strong> {result.controlModel?.escalationDecision?.summary ?? "No escalation decision."}</p>
            <p><strong>Refinement Attempted:</strong> {result.refinementAttempted ? "yes" : "no"}</p>
            <p><strong>More Action Blocked:</strong> {result.moreActionBlocked ? "yes" : "no"}</p>
            <p><strong>Selected Verification Signals:</strong> {result.selectedVerificationSignals?.join(" | ") || "none"}</p>
            <p><strong>Implicated Files:</strong> {result.implicatedFiles?.join(", ") || "none"}</p>
            {result.localizedTargets?.length > 0 && (
              <div>
                <strong>Localized Targets</strong>
                <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                  {result.localizedTargets.map((item: any, index: number) => (
                    <div key={`${item.filePath}-${item.startLine}-${index}`} style={{ border: "1px solid #ddd", borderRadius: 8, padding: 10 }}>
                      <p><strong>{item.filePath}</strong> · {item.startLine ?? "?"}-{item.endLine ?? item.startLine ?? "?"}{item.approximate ? " approx" : ""}</p>
                      <p>{item.summary}</p>
                      <p><strong>Confidence:</strong> {item.confidence}</p>
                      <pre>{item.snippet}</pre>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {result.evidenceToSnippetLinks?.length > 0 && (
              <div>
                <strong>Evidence Links</strong>
                <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                  {result.evidenceToSnippetLinks.map((item: any, index: number) => (
                    <div key={`${item.evidenceKind}-${index}`} style={{ border: "1px solid #ddd", borderRadius: 8, padding: 10 }}>
                      <p><strong>{item.evidenceKind}</strong> → {item.filePath}:{item.startLine ?? "?"}-{item.endLine ?? item.startLine ?? "?"}</p>
                      <p>{item.summary}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {result.selectedEvidence?.length > 0 && (
              <div>
                <strong>Selected Evidence</strong>
                <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                  {result.selectedEvidence.map((item: any, index: number) => (
                    <div key={`${item.kind}-${index}`} style={{ border: "1px solid #ddd", borderRadius: 8, padding: 10 }}>
                      <p><strong>{item.kind}</strong> · {item.source}</p>
                      <p>{item.summary}</p>
                      <p><strong>Files:</strong> {item.filePaths?.join(", ") || "none"}</p>
                      <p><strong>Trace refs:</strong> {item.traceIds?.join(", ") || "none"}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <pre>{JSON.stringify(result.controlModel, null, 2)}</pre>
          </section>

          <section>
            <h2>Plan</h2>
            <pre>{JSON.stringify(result.plan, null, 2)}</pre>
          </section>

          <section>
            <h2>Patch Preview</h2>
            <pre>{JSON.stringify(result.patchPreview, null, 2)}</pre>
            {result.patchPreview?.filePatches?.length > 0 && (
              <div>
                <strong>Preview Files</strong>
                <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                  {result.patchPreview.filePatches.map((item: any, index: number) => (
                    <div key={`${item.filePath}-${index}`} style={{ border: "1px solid #ddd", borderRadius: 8, padding: 10 }}>
                      <p><strong>{item.filePath}</strong> · confidence {item.confidence}</p>
                      <p>{item.rationale}</p>
                      <p><strong>Before</strong></p>
                      <pre>{item.beforeSnippet}</pre>
                      <p><strong>After</strong></p>
                      <pre>{item.afterSnippet}</pre>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section>
            <h2>Apply Result</h2>
            {result.patchApplyResult
              ? (
                <div style={{ display: "grid", gap: 8 }}>
                  <p><strong>Summary:</strong> {result.patchApplyResult.summary}</p>
                  <p><strong>Applied:</strong> {result.patchApplyResult.filesApplied.join(", ") || "none"}</p>
                  <p><strong>Skipped:</strong> {result.patchApplyResult.filesSkipped.join(", ") || "none"}</p>
                  {result.patchApplyResult.results.map((item: any, index: number) => (
                    <div key={`${item.filePath}-${index}`} style={{ border: "1px solid #ddd", borderRadius: 8, padding: 10 }}>
                      <p><strong>{item.filePath}</strong> · {item.status}</p>
                      <p>{item.reason}</p>
                      <p><strong>Matches:</strong> {item.matchCount ?? "n/a"} · <strong>Confidence:</strong> {item.confidence}</p>
                    </div>
                  ))}
                </div>
              )
              : <p>No apply result recorded yet.</p>}
          </section>

          <section>
            <h2>Remediation</h2>
            {result.remediation
              ? (
                <div style={{ display: "grid", gap: 8 }}>
                  <p><strong>Summary:</strong> {result.remediation.summary}</p>
                  <p><strong>Applied Successfully:</strong> {result.remediation.filesApplied.join(", ") || "none"}</p>
                  <p><strong>Still Needing Attention:</strong> {result.remediation.unresolvedFiles.join(", ") || "none"}</p>
                  <p><strong>Focused Re-preview:</strong> {result.remediation.rePreviewAvailable ? "available" : "not available"}</p>
                  <p><strong>Re-preview Reason:</strong> {result.remediation.rePreviewReason ?? "none"}</p>
                  {result.remediation.remediationFiles.map((item: any, index: number) => (
                    <div key={`${item.filePath}-${index}`} style={{ border: "1px solid #ddd", borderRadius: 8, padding: 10 }}>
                      <p><strong>{item.filePath}</strong> · {item.conflictKind ?? "skipped"}</p>
                      <p><strong>Reason:</strong> {item.refusalReason}</p>
                      <p><strong>Explanation:</strong> {item.explanation}</p>
                      <p><strong>Next Step:</strong> {item.suggestedNextStep}</p>
                      <p><strong>Re-preview Allowed:</strong> {item.rePreviewAllowed ? "yes" : "no"}</p>
                      <p><strong>Focused Patch:</strong> {item.followUp?.sourcePatch ? "available" : "missing"}</p>
                      <p><strong>Approval State:</strong> {item.followUp?.approval?.status ?? "unknown"}</p>
                      <p><strong>Approval Summary:</strong> {item.followUp?.approval?.summary ?? "none"}</p>
                      <p><strong>Second Apply Allowed:</strong> {item.followUp?.secondApplyAllowed ? "yes" : "no"}</p>
                      <p><strong>Resolved:</strong> {item.followUp?.resolved ? "yes" : "no"}</p>
                      <p><strong>Follow-up Rationale:</strong> {item.followUp?.rationale ?? "none"}</p>
                      {item.evidenceSummary && <p><strong>Evidence:</strong> {item.evidenceSummary}</p>}
                      {item.followUp?.sourcePatch && (
                        <div>
                          <p><strong>Focused Patch Preview</strong></p>
                          <pre>{JSON.stringify(item.followUp.sourcePatch, null, 2)}</pre>
                        </div>
                      )}
                      {item.followUp?.applyOutcome && (
                        <div>
                          <p><strong>Second Apply Outcome:</strong> {item.followUp.applyOutcome.summary}</p>
                          <pre>{JSON.stringify(item.followUp.applyOutcome, null, 2)}</pre>
                        </div>
                      )}
                      {item.followUp?.verification && (
                        <div>
                          <p><strong>Focused Re-Verification:</strong> {item.followUp.verification.summary}</p>
                          <p><strong>Status:</strong> {item.followUp.verification.status}</p>
                          <p><strong>Selected Mode:</strong> {item.followUp.verification.selectedMode}</p>
                          <p><strong>Modes:</strong> {item.followUp.verification.modesUsed.join(", ") || "none"}</p>
                          <p><strong>Resolved:</strong> {item.followUp.verification.resolved ? "yes" : "no"}</p>
                          <p><strong>Verification Hint Summary:</strong> {item.followUp.verification.verificationHintSummary ?? "none"}</p>
                          <p><strong>Selection Reason:</strong> {item.followUp.verification.selectionReason ?? "none"}</p>
                          {item.followUp.verification.selectedVerificationHints && (
                            <div>
                              <p><strong>Selected Verification Hints</strong></p>
                              <p><strong>Workspace Scope:</strong> {item.followUp.verification.selectedVerificationHints.workspaceScope ?? "none"}</p>
                              <p><strong>Language:</strong> {item.followUp.verification.selectedVerificationHints.fileLanguage}</p>
                              <p><strong>Suggested Modes:</strong> {item.followUp.verification.selectedVerificationHints.suggestedModes.join(", ") || "none"}</p>
                              <p><strong>UI Preference:</strong> {item.followUp.verification.selectedVerificationHints.uiVerificationPreference}</p>
                              <p><strong>Selected Terminal Command:</strong> {item.followUp.verification.selectedVerificationHints.selectedTerminalCommand ?? "none"}</p>
                              <p><strong>Typecheck Hint:</strong> {item.followUp.verification.selectedVerificationHints.likelyTypecheckCommand ?? "none"}</p>
                              <p><strong>Lint Hint:</strong> {item.followUp.verification.selectedVerificationHints.likelyLintCommand ?? "none"}</p>
                              <p><strong>Test Hint:</strong> {item.followUp.verification.selectedVerificationHints.likelyTestCommand ?? "none"}</p>
                              <p><strong>Related Files:</strong> {item.followUp.verification.selectedVerificationHints.relatedFiles.join(", ") || "none"}</p>
                              <p><strong>Confidence:</strong> {item.followUp.verification.selectedVerificationHints.confidence}</p>
                            </div>
                          )}
                          {item.followUp.verification.evidenceSummary && (
                            <p><strong>Verification Evidence:</strong> {item.followUp.verification.evidenceSummary}</p>
                          )}
                          <pre>{JSON.stringify(item.followUp.verification, null, 2)}</pre>
                        </div>
                      )}
                      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                        {item.followUp?.approval?.status === "not_requested" && item.followUp?.approval?.allowed && (
                          <button type="button" onClick={() => onRequestRemediationApproval(item.filePath)}>
                            Request File Approval
                          </button>
                        )}
                        {item.followUp?.secondApplyAllowed && (
                          <button type="button" onClick={() => onApplyRemediationFile(item.filePath)}>
                            Apply Focused File
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )
              : <p>No remediation guidance recorded.</p>}
          </section>

          <section>
            <h2>Focused Re-preview</h2>
            {result.rePreviewResult
              ? (
                <div style={{ display: "grid", gap: 8 }}>
                  <p><strong>Summary:</strong> {result.rePreviewResult.summary}</p>
                  <p><strong>Targets:</strong> {result.rePreviewResult.targetFilePaths.join(", ") || "none"}</p>
                  <pre>{JSON.stringify(result.rePreviewResult.patchPreview, null, 2)}</pre>
                </div>
              )
              : <p>No focused re-preview recorded yet.</p>}
          </section>

          <section>
            <h2>Verification Result</h2>
            <pre>{JSON.stringify(result.verificationResult, null, 2)}</pre>
          </section>

          <section>
            <h2>Browser Verification Result</h2>
            <pre>{JSON.stringify(result.browserVerificationResult, null, 2)}</pre>
          </section>

          <section>
            <h2>Workflow Profile</h2>
            <pre>{JSON.stringify(result.workflowProfile, null, 2)}</pre>
          </section>

          <section>
            <h2>Unified Verification</h2>
            <p><strong>Status:</strong> {result.unifiedVerification?.overallStatus ?? "not_run"}</p>
            <p><strong>Decision:</strong> {result.unifiedVerification?.verificationDecision ?? "not_run"}</p>
            <p><strong>Summary:</strong> {result.unifiedVerification?.summary ?? "No unified verification available."}</p>
            <pre>{JSON.stringify(result.unifiedVerification, null, 2)}</pre>
          </section>

          <section>
            <h2>Execution Trace</h2>
            <pre>{JSON.stringify(result.executionTrace, null, 2)}</pre>
          </section>

          <section>
            <h2>Context Trace</h2>
            <pre>{JSON.stringify(result.contextTrace, null, 2)}</pre>
          </section>

          <section>
            <h2>Tool Governor Audit</h2>
            <pre>{JSON.stringify(result.toolGovernorAudit, null, 2)}</pre>
          </section>
        </div>
      )}
    </div>
  );
}

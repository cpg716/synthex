import { useState } from "react";
import { decideApproval, listPendingApprovals, requestPlan, resumeSession } from "./api/client";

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

  async function onDecision(approvalId: string, decision: "approve" | "deny" | "cancel") {
    if (!sessionId) {
      return;
    }
    await decideApproval(sessionId, approvalId, decision);
    await refreshApprovals();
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
    await refreshApprovals();
  }

  return (
    <div style={{ padding: 24, fontFamily: "sans-serif", maxWidth: 1000 }}>
      <h1>Local Cursor Debugger</h1>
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
            <button type="button" onClick={onResume}>Resume Session</button>
          </div>
          {resumeMessage && <pre>{resumeMessage}</pre>}
        </section>
      )}

      {pendingApprovals.length > 0 && (
        <section style={{ marginBottom: 24 }}>
          <h2>Pending Approvals</h2>
          <pre>{JSON.stringify(pendingApprovals, null, 2)}</pre>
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
            <h2>Classification</h2>
            <pre>{JSON.stringify(result.classification, null, 2)}</pre>
          </section>

          <section>
            <h2>Prompt Shape</h2>
            <pre>{JSON.stringify(result.promptShape, null, 2)}</pre>
          </section>

          <section>
            <h2>Plan</h2>
            <pre>{JSON.stringify(result.plan, null, 2)}</pre>
          </section>

          <section>
            <h2>Patch Preview</h2>
            <pre>{JSON.stringify(result.patchPreview, null, 2)}</pre>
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

import { useState } from "react";
import { requestPlan } from "./api/client";

export default function App() {
  const [repoPath, setRepoPath] = useState("");
  const [entryFile, setEntryFile] = useState("");
  const [task, setTask] = useState("");
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await requestPlan({
        repoPath,
        task,
        entryFile: entryFile || undefined
      });
      setResult(res);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ padding: 24, fontFamily: "sans-serif", maxWidth: 1000 }}>
      <h1>Local Cursor Debugger</h1>
      <form onSubmit={onSubmit} style={{ display: "grid", gap: 12, marginBottom: 24 }}>
        <input value={repoPath} onChange={(e) => setRepoPath(e.target.value)} placeholder="Repo path" />
        <input value={entryFile} onChange={(e) => setEntryFile(e.target.value)} placeholder="Entry file (optional)" />
        <textarea value={task} onChange={(e) => setTask(e.target.value)} placeholder="Task" rows={6} />
        <button type="submit" disabled={loading}>{loading ? "Running..." : "Run"}</button>
      </form>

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

export interface ZedAgentManifest {
  name: string;
  version: string;
  description: string;
  capabilities: string[];
}

export function createAgentManifest(): ZedAgentManifest {
  return {
    name: "local-cursor-zed-adapter",
    version: "0.0.1",
    description: "Bridge between Zed ACP/editor context and local-cursor agent-server session/task APIs.",
    capabilities: [
      "task_session_start_or_continue",
      "approval_list",
      "approval_decide",
      "session_resume",
      "result_mapping",
      "editor_context_handoff",
      "acp_runtime_request_routing",
      "acp_update_event_emission"
    ]
  };
}

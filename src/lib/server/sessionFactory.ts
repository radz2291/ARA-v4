/**
 * Session Factory
 *
 * Creates and configures Pi SDK sessions with the appropriate extension hooks.
 * Returns the mutable agentRef alongside the session so the caller (conversationMachine)
 * can store it in context — no WeakMap needed.
 */

import {
  createAgentSession,
  SessionManager as PiSessionManager,
  AuthStorage,
  ModelRegistry,
  DefaultResourceLoader,
  type AgentSession,
  type ExtensionAPI,
  type BeforeAgentStartEvent,
} from '@mariozechner/pi-coding-agent';
import { loadAgentSystemPromptByName } from '$lib/server/agents';
import type { AgentMessage } from '@mariozechner/pi-agent-core';

// ============================================================
// PUBLIC API
// ============================================================

export interface SessionWithRef {
  session: AgentSession;
  agentRef: { current: string | null };
}

/**
 * Create an SDK session with an optional agent.
 * Returns { session, agentRef } — the agentRef is captured by the Pi extension
 * factory AND returned to the caller for storage in conversationMachine context.
 */
export async function createSdkSession(agentName?: string | null): Promise<SessionWithRef> {
  const agentRef = { current: agentName ?? null };

  const agentExtensionFactory = (pi: ExtensionAPI): void => {
    pi.on('before_agent_start', (event: BeforeAgentStartEvent) => {
      const currentAgent = agentRef.current;
      if (!currentAgent) return {};

      const systemPrompt = loadAgentSystemPromptByName(currentAgent, process.cwd());
      if (!systemPrompt) {
        console.warn(`[SessionFactory] Agent "${currentAgent}" has no SYSTEM.md, using default`);
        return {};
      }

      console.log(
        `[SessionFactory] Injecting agent "${currentAgent}" system prompt (${systemPrompt.length} chars)`,
      );

      return {
        systemPrompt: `${event.systemPrompt}\n\n---\n\n# Agent: ${currentAgent}\n\n${systemPrompt}`,
      };
    });
  };

  const loader = new DefaultResourceLoader({
    cwd: process.cwd(),
    extensionFactories: [agentExtensionFactory],
  });
  await loader.reload();

  const { session } = await createAgentSession({
    sessionManager: PiSessionManager.create(process.cwd()),
    authStorage: AuthStorage.create(),
    modelRegistry: new ModelRegistry(AuthStorage.create()),
    resourceLoader: loader,
  });

  return { session, agentRef };
}

/**
 * Create a session by resuming from an existing session on disk.
 * Scans session entries for persisted agent (ara_agent custom entry).
 */
export async function resumeSdkSession(sessionPath: string): Promise<{
  session: AgentSession;
  agentRef: { current: string | null };
  historyMessages: AgentMessage[];
  agent: string | null;
}> {
  const sessionMgr = PiSessionManager.open(sessionPath);
  const history = sessionMgr.buildSessionContext();
  const loader = new DefaultResourceLoader({ cwd: process.cwd() });
  await loader.reload();

  // Scan the branch path (leaf→root) for the last agent entry.
  // Two sources: 1) ARA 'ara_agent' entries (from ARA UI SET_AGENT or create)
  //              2) Pi SDK 'agent-change' entries (from Pi CLI /agent command)
  let persistedAgent: string | null = null;
  const branchEntries = sessionMgr.getBranch();
  for (let i = branchEntries.length - 1; i >= 0; i--) {
    const entry = branchEntries[i];
    if (entry.type === 'custom') {
      const customType = (entry as any).customType;
      // ARA-written entry (highest priority — most recent UI action)
      if (customType === 'ara_agent' && (entry as any).data?.agent != null) {
        persistedAgent = (entry as any).data.agent;
        break;
      }
      // Pi SDK-written entry (from /agent command in Pi CLI sessions)
      if (customType === 'agent-change' && (entry as any).data?.agentName != null) {
        persistedAgent = (entry as any).data.agentName;
        break;
      }
    }
  }

  const agentRef = { current: persistedAgent };

  // Build extension factory that injects the persisted agent's system prompt
  const agentExtensionFactory = persistedAgent
    ? (pi: ExtensionAPI): void => {
        pi.on('before_agent_start', (event: BeforeAgentStartEvent) => {
          const currentAgent = agentRef.current;
          if (!currentAgent) return {};

          const systemPrompt = loadAgentSystemPromptByName(currentAgent, process.cwd());
          if (!systemPrompt) {
            console.warn(`[SessionFactory] Agent "${currentAgent}" has no SYSTEM.md, using default`);
            return {};
          }

          console.log(
            `[SessionFactory] Injecting agent "${currentAgent}" system prompt (${systemPrompt.length} chars)`,
          );

          return {
            systemPrompt: `${event.systemPrompt}\n\n---\n\n# Agent: ${currentAgent}\n\n${systemPrompt}`,
          };
        });
      }
    : undefined;

  const extensionFactories = agentExtensionFactory ? [agentExtensionFactory] : [];

  const loader2 = new DefaultResourceLoader({
    cwd: process.cwd(),
    extensionFactories,
  });
  await loader2.reload();

  const { session } = await createAgentSession({
    sessionManager: sessionMgr,
    authStorage: AuthStorage.create(),
    modelRegistry: new ModelRegistry(AuthStorage.create()),
    resourceLoader: loader2,
  });

  return { session, agentRef, historyMessages: history.messages, agent: persistedAgent };
}

/**
 * Create a session by branching from an existing session file.
 */
export async function branchSdkSession(sourcePath: string, agentName?: string | null): Promise<SessionWithRef> {
  const agentRef = { current: agentName ?? null };

  const forked = PiSessionManager.forkFrom(sourcePath, process.cwd());
  const loader = new DefaultResourceLoader({ cwd: process.cwd() });
  await loader.reload();

  const { session } = await createAgentSession({
    sessionManager: forked,
    authStorage: AuthStorage.create(),
    modelRegistry: new ModelRegistry(AuthStorage.create()),
    resourceLoader: loader,
  });

  return { session, agentRef };
}

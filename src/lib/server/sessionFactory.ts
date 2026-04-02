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
 */
export async function resumeSdkSession(sessionPath: string): Promise<{
  session: AgentSession;
  agentRef: { current: string | null };
  historyMessages: AgentMessage[];
}> {
  const sessionMgr = PiSessionManager.open(sessionPath);
  const history = sessionMgr.buildSessionContext();
  const loader = new DefaultResourceLoader({ cwd: process.cwd() });
  await loader.reload();

  const agentRef = { current: null };

  const { session } = await createAgentSession({
    sessionManager: sessionMgr,
    authStorage: AuthStorage.create(),
    modelRegistry: new ModelRegistry(AuthStorage.create()),
    resourceLoader: loader,
  });

  return { session, agentRef, historyMessages: history.messages };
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

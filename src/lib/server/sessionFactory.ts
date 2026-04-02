/**
 * Session Factory
 *
 * Creates and configures Pi SDK sessions with the appropriate extension hooks.
 * Extracted from sessionManagerMachine — the machine calls these, it doesn't
 * define them inline.
 *
 * The WeakMap for agent refs is still module-level (acknowledged §8.4 violation).
 * Phase 2 decomposition eliminates it by moving the ref into conversationMachine context.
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

// ============================================================
// AGENT REF STORAGE (temporary — eliminated in Phase 2)
// ============================================================

/**
 * Mutable agent ref stored outside the session object.
 * Keyed by AgentSession identity — no `as any` escape hatch on the session.
 */
const sessionAgentRefs = new WeakMap<AgentSession, { current: string | null }>();

// ============================================================
// PUBLIC API
// ============================================================

/**
 * Update the agent for an existing session without recreating it.
 */
export function updateSessionAgent(session: AgentSession, agentName: string | null): void {
  const agentRef = sessionAgentRefs.get(session);
  if (agentRef) {
    agentRef.current = agentName;
    console.log(`[SessionFactory] Updated session agent ref to "${agentName}"`);
  }
}

/**
 * Get the current agent name for a session.
 */
export function getSessionAgent(session: AgentSession): string | null {
  return sessionAgentRefs.get(session)?.current ?? null;
}

/**
 * Create an SDK session with an optional agent.
 * Configures Pi extension hooks for system prompt injection.
 */
export async function createSdkSession(agentName?: string | null): Promise<AgentSession> {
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

  sessionAgentRefs.set(session, agentRef);
  return session;
}

/**
 * Create a session by resuming from an existing session on disk.
 */
export async function resumeSdkSession(sessionPath: string): Promise<{
  session: AgentSession;
  historyMessages: import('@mariozechner/pi-agent-core').AgentMessage[];
}> {
  const sessionMgr = PiSessionManager.open(sessionPath);
  const history = sessionMgr.buildSessionContext();
  const loader = new DefaultResourceLoader({ cwd: process.cwd() });
  await loader.reload();

  const { session } = await createAgentSession({
    sessionManager: sessionMgr,
    authStorage: AuthStorage.create(),
    modelRegistry: new ModelRegistry(AuthStorage.create()),
    resourceLoader: loader,
  });

  return { session, historyMessages: history.messages };
}

/**
 * Create a session by branching from an existing session file.
 */
export async function branchSdkSession(sourcePath: string): Promise<AgentSession> {
  const forked = PiSessionManager.forkFrom(sourcePath, process.cwd());
  const loader = new DefaultResourceLoader({ cwd: process.cwd() });
  await loader.reload();

  const { session } = await createAgentSession({
    sessionManager: forked,
    authStorage: AuthStorage.create(),
    modelRegistry: new ModelRegistry(AuthStorage.create()),
    resourceLoader: loader,
  });

  return session;
}

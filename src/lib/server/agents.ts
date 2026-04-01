/**
 * Agent Discovery and Loading
 * 
 * Ported from multi-agent extension. Scans ~/.pi/agent/agents/ and .pi/agents/
 * for agent directories containing AGENT.yaml + SYSTEM.md.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { load as loadYaml } from 'js-yaml';
import { getAgentDir } from '@mariozechner/pi-coding-agent';

// ============================================================
// TYPES
// ============================================================

export interface AgentConfig {
  name: string;
  category: string;
  description: string;
  provider?: string;
  model?: string;
  thinkingLevel?: string;
  tools?: string[];
  context?: string[];
  resources?: { skills?: string[]; protocols?: string[]; knowledge?: string[] };
}

export interface AgentInfo {
  name: string;
  category: string;
  description: string;
  source: 'global' | 'project';
  basePath: string;
  systemPath: string | undefined;
}

// ============================================================
// AGENT CACHE
// ============================================================

let cachedAgents: AgentInfo[] | null = null;
let cachedCwd: string | null = null;

// ============================================================
// AGENT DISCOVERY
// ============================================================

/**
 * Scan a directory for agents. Supports flat or category subdirectories:
 *   agents/category/agent-name/AGENT.yaml
 *   agents/agent-name/AGENT.yaml
 */
function scanDirectory(basePath: string, source: AgentInfo['source']): AgentInfo[] {
  const agents: AgentInfo[] = [];

  if (!existsSync(basePath)) return agents;

  let entries;
  try {
    entries = readdirSync(basePath, { withFileTypes: true });
  } catch {
    return agents;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;

    const subPath = join(basePath, entry.name);

    // Check if this directory IS an agent (has AGENT.yaml)
    if (existsSync(join(subPath, 'AGENT.yaml')) || existsSync(join(subPath, 'config.yaml'))) {
      const agent = loadAgent(subPath, source);
      if (agent) agents.push(agent);
    } else {
      // Treat as category, scan subdirectories
      try {
        const subEntries = readdirSync(subPath, { withFileTypes: true });
        for (const subEntry of subEntries) {
          if (!subEntry.isDirectory()) continue;
          const agent = loadAgent(join(subPath, subEntry.name), source);
          if (agent) agents.push(agent);
        }
      } catch {
        // Ignore unreadable directories
      }
    }
  }

  return agents;
}

/**
 * Load a single agent from its directory.
 */
function loadAgent(agentPath: string, source: AgentInfo['source']): AgentInfo | null {
  // Try AGENT.yaml first, then config.yaml
  const configPath = existsSync(join(agentPath, 'AGENT.yaml'))
    ? join(agentPath, 'AGENT.yaml')
    : existsSync(join(agentPath, 'config.yaml'))
    ? join(agentPath, 'config.yaml')
    : null;

  if (!configPath) return null;

  // Parse config
  let config: AgentConfig;
  try {
    const content = readFileSync(configPath, 'utf-8');
    config = loadYaml(content) as AgentConfig;
  } catch (err) {
    console.error(`[Agents] Failed to parse ${configPath}:`, err);
    return null;
  }

  // Validate required fields
  if (!config.name || !config.category || !config.description) {
    console.error(`[Agents] ${agentPath} missing required fields (name, category, description)`);
    return null;
  }

  // Find SYSTEM.md
  const systemPath = join(agentPath, 'SYSTEM.md');
  const altSystemPath = join(agentPath, 'system.md');
  const systemFilePath = existsSync(systemPath)
    ? systemPath
    : existsSync(altSystemPath)
    ? altSystemPath
    : undefined;

  return {
    name: config.name,
    category: config.category,
    description: config.description,
    source,
    basePath: agentPath,
    systemPath: systemFilePath,
  };
}

/**
 * Discover all agents from global and project locations.
 * Project agents override global agents with the same name.
 * Results are cached per cwd.
 */
export function discoverAgents(cwd: string): AgentInfo[] {
  // Return cache if same cwd
  if (cachedAgents && cachedCwd === cwd) return cachedAgents;

  const agents: AgentInfo[] = [];
  const seenNames = new Set<string>();

  // Global agents: ~/.pi/agent/agents/
  const globalPath = join(getAgentDir(), 'agents');
  const globalAgents = scanDirectory(globalPath, 'global');
  for (const agent of globalAgents) {
    if (!seenNames.has(agent.name)) {
      agents.push(agent);
      seenNames.add(agent.name);
    }
  }

  // Project agents: .pi/agents/
  const projectPath = join(cwd, '.pi', 'agents');
  const projectAgents = scanDirectory(projectPath, 'project');
  for (const agent of projectAgents) {
    if (seenNames.has(agent.name)) {
      // Project overrides global
      const index = agents.findIndex(a => a.name === agent.name);
      if (index >= 0) agents[index] = agent;
    } else {
      agents.push(agent);
      seenNames.add(agent.name);
    }
  }

  cachedAgents = agents;
  cachedCwd = cwd;
  return agents;
}

/** Invalidate the agent cache (e.g., after agent directories change) */
export function invalidateAgentCache(): void {
  cachedAgents = null;
  cachedCwd = null;
}

/**
 * Load SYSTEM.md content for an agent by name.
 * Uses cached discoverAgents for the lookup.
 */
export function loadAgentSystemPromptByName(agentName: string, cwd: string): string | null {
  const agents = discoverAgents(cwd);
  const agent = agents.find(a => a.name === agentName);
  if (!agent) return null;
  return loadAgentSystemPrompt(agent);
}

/**
 * Load SYSTEM.md content for a given agent.
 */
export function loadAgentSystemPrompt(agent: AgentInfo): string | null {
  if (!agent.systemPath || !existsSync(agent.systemPath)) return null;

  try {
    return readFileSync(agent.systemPath, 'utf-8');
  } catch (err) {
    console.error(`[Agents] Failed to load system prompt for ${agent.name}:`, err);
    return null;
  }
}

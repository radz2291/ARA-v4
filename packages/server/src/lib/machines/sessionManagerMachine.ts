/**
 * Session Manager Machine
 * 
 * Simplified version that directly manages SDK sessions.
 */

import { setup, assign } from 'xstate';
import type { SessionManagerContext, SessionManagerEvent } from './types';
import type { SessionInfo, AgentInfo, LibraryItem, AgentMessage } from '@ara-v4/shared';
import { WebSocket } from 'ws';
import * as fs from 'fs';
import * as path from 'path';
import { homedir } from 'os';
import {
  createAgentSession,
  SessionManager as PiSessionManager,
  AuthStorage,
  ModelRegistry,
  DefaultResourceLoader,
  type AgentSession,
} from '@mariozechner/pi-coding-agent';

const PI_AGENT_DIR = path.join(homedir(), '.pi', 'agent');

// Conversation state with SDK session
interface ConversationEntry {
  id: string;
  title: string;
  cwd: string;
  createdAt: Date;
  sdkSession: AgentSession | null;
  messages: AgentMessage[];
  clients: Set<WebSocket>;
  streaming: boolean;
  currentText: string;
  currentThinking: string;
}

// Extended context with conversation entries
interface ExtendedContext extends SessionManagerContext {
  conversationEntries: Map<string, ConversationEntry>;
}

// Generate unique ID
const generateId = () => crypto.randomUUID();

// Send JSON message to WebSocket
const sendToClient = (ws: WebSocket, message: any) => {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(message));
  }
};

// Broadcast to all clients of a conversation
const broadcastToConversation = (entry: ConversationEntry, message: any) => {
  const data = JSON.stringify({ ...message, conversationId: entry.id });
  entry.clients.forEach(ws => {
    if (ws.readyState === 1) {
      ws.send(data);
    }
  });
};

// Convert SDK message to our format
const convertSdkMessage = (msg: any): AgentMessage => ({
  id: msg.id ?? generateId(),
  role: msg.role,
  content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content),
  timestamp: new Date().toISOString(),
  thinking: msg.thinking,
});

// Handle SDK events and broadcast to clients
const handleSdkEvent = (entry: ConversationEntry, event: any) => {
  switch (event.type) {
    case 'message_update':
      if (event.assistantMessageEvent?.type === 'text_delta') {
        entry.currentText += event.assistantMessageEvent.delta;
        broadcastToConversation(entry, {
          type: 'text_delta',
          delta: event.assistantMessageEvent.delta,
        });
      }
      if (event.assistantMessageEvent?.type === 'thinking_delta') {
        entry.currentThinking += event.assistantMessageEvent.delta;
        broadcastToConversation(entry, {
          type: 'thinking_delta',
          delta: event.assistantMessageEvent.delta,
        });
      }
      break;
      
    case 'tool_execution_start':
      broadcastToConversation(entry, {
        type: 'tool_execution_start',
        toolCallId: event.toolCallId,
        toolName: event.toolName,
        parameters: event.parameters,
      });
      break;
      
    case 'tool_execution_end':
      broadcastToConversation(entry, {
        type: 'tool_execution_end',
        toolCallId: event.toolCallId,
        result: { isError: event.isError, content: event.result },
      });
      break;
      
    case 'message_start':
      broadcastToConversation(entry, { type: 'message_start' });
      break;
      
    case 'message_end':
      entry.streaming = false;
      broadcastToConversation(entry, { type: 'message_end' });
      break;
      
    case 'agent_start':
      broadcastToConversation(entry, { type: 'agent_start' });
      break;
      
    case 'agent_end':
      entry.streaming = false;
      if (entry.sdkSession) {
        entry.messages = entry.sdkSession.messages.map(convertSdkMessage);
      }
      broadcastToConversation(entry, { 
        type: 'agent_end', 
        messages: entry.messages 
      });
      break;
  }
};

// Create SDK session
const createSdkSession = async (cwd: string): Promise<AgentSession> => {
  const authStorage = AuthStorage.create();
  const modelRegistry = new ModelRegistry(authStorage);
  
  const { session } = await createAgentSession({
    sessionManager: PiSessionManager.inMemory(),
    authStorage,
    modelRegistry,
    resourceLoader: new DefaultResourceLoader({ cwd }),
    thinkingLevel: 'medium',
  });
  
  return session;
};

// Scan Pi sessions directory for history
const scanHistorySessions = (): SessionInfo[] => {
  const sessionsDir = path.join(PI_AGENT_DIR, 'sessions');
  if (!fs.existsSync(sessionsDir)) return [];
  
  const sessions: SessionInfo[] = [];
  
  const scanDir = (dir: string) => {
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          scanDir(fullPath);
        } else if (entry.name.endsWith('.jsonl')) {
          try {
            const content = fs.readFileSync(fullPath, 'utf-8');
            const lines = content.trim().split('\n');
            let messageCount = 0;
            let firstMessage = '';
            let cwd = process.cwd();
            
            for (const line of lines) {
              try {
                const parsed = JSON.parse(line);
                if (parsed.type === 'header') cwd = parsed.cwd ?? cwd;
                if (parsed.type === 'user' || parsed.type === 'assistant') {
                  messageCount++;
                  if (!firstMessage && parsed.content) {
                    firstMessage = (typeof parsed.content === 'string' ? parsed.content : JSON.stringify(parsed.content)).slice(0, 100);
                  }
                }
              } catch {}
            }
            
            const stat = fs.statSync(fullPath);
            sessions.push({
              id: path.basename(entry.name, '.jsonl'),
              path: fullPath,
              firstMessage,
              messageCount,
              cwd,
              createdAt: stat.birthtime.toISOString(),
              updatedAt: stat.mtime.toISOString(),
            });
          } catch {}
        }
      }
    } catch {}
  };
  
  scanDir(sessionsDir);
  return sessions.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
};

// Scan agents directory
const scanAgents = (): AgentInfo[] => {
  const agentsDir = path.join(PI_AGENT_DIR, 'agents');
  if (!fs.existsSync(agentsDir)) return [];
  
  const agents: AgentInfo[] = [];
  try {
    const entries = fs.readdirSync(agentsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const agentPath = path.join(agentsDir, entry.name);
      const systemPath = path.join(agentPath, 'SYSTEM.md');
      let description = '';
      if (fs.existsSync(systemPath)) {
        const content = fs.readFileSync(systemPath, 'utf-8');
        const lines = content.split('\n').filter(l => l.trim() && !l.startsWith('#'));
        description = lines[0]?.slice(0, 200) ?? '';
      }
      agents.push({ name: entry.name, description, path: agentPath });
    }
  } catch {}
  return agents;
};

// Scan library
const scanLibrary = (): { skills: LibraryItem[]; prompts: LibraryItem[] } => {
  const skillsDir = path.join(PI_AGENT_DIR, 'skills');
  const promptsDir = path.join(PI_AGENT_DIR, 'prompts');
  const skills: LibraryItem[] = [];
  const prompts: LibraryItem[] = [];
  
  if (fs.existsSync(skillsDir)) {
    try {
      const entries = fs.readdirSync(skillsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const skillPath = path.join(skillsDir, entry.name);
        const skillMd = path.join(skillPath, 'SKILL.md');
        if (fs.existsSync(skillMd)) {
          const content = fs.readFileSync(skillMd, 'utf-8');
          const description = content.split('\n').find(l => l.trim() && !l.startsWith('#')) ?? '';
          skills.push({ name: entry.name, description: description.slice(0, 200), path: skillPath, type: 'skill' });
        }
      }
    } catch {}
  }
  
  if (fs.existsSync(promptsDir)) {
    try {
      const entries = fs.readdirSync(promptsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.name.endsWith('.md')) continue;
        const promptPath = path.join(promptsDir, entry.name);
        const content = fs.readFileSync(promptPath, 'utf-8');
        const description = content.split('\n').find(l => l.trim() && !l.startsWith('#')) ?? '';
        prompts.push({ name: entry.name.replace('.md', ''), description: description.slice(0, 200), path: promptPath, type: 'prompt' });
      }
    } catch {}
  }
  
  return { skills, prompts };
};

// Store conversation entries outside of XState context for async operations
const conversationStore = new Map<string, ConversationEntry>();

export const sessionManagerMachine = setup({
  types: {
    context: {} as ExtendedContext,
    events: {} as SessionManagerEvent,
  },
  actions: {
    createConversation: ({ context, event }) => {
      if (event.type !== 'CREATE_CONVERSATION') return;
      
      if (conversationStore.size >= context.maxConversations) {
        sendToClient(event.ws, { type: 'ERROR', message: 'Maximum conversations reached' });
        return;
      }
      
      const id = generateId();
      const config = event.config ?? {};
      const cwd = config.cwd ?? process.cwd();
      
      const entry: ConversationEntry = {
        id,
        title: 'New Chat',
        cwd,
        createdAt: new Date(),
        sdkSession: null,
        messages: [],
        clients: new Set([event.ws]),
        streaming: false,
        currentText: '',
        currentThinking: '',
      };
      
      conversationStore.set(id, entry);
      
      sendToClient(event.ws, {
        type: 'CONVERSATION_CREATED',
        conversation: { id, title: entry.title, createdAt: entry.createdAt.toISOString(), cwd },
      });
      
      // Create SDK session asynchronously
      createSdkSession(cwd).then(sdkSession => {
        entry.sdkSession = sdkSession;
        sdkSession.subscribe((sdkEvent) => handleSdkEvent(entry, sdkEvent));
      }).catch(err => {
        broadcastToConversation(entry, { type: 'ERROR', message: `Failed to create SDK session: ${err.message}` });
      });
    },
    
    disposeConversation: ({ event }) => {
      if (event.type !== 'DISPOSE_CONVERSATION') return;
      const entry = conversationStore.get(event.conversationId);
      if (entry) {
        entry.sdkSession?.dispose();
        conversationStore.delete(event.conversationId);
      }
    },
    
    sendMessage: ({ event }) => {
      if (event.type !== 'SEND_MESSAGE') return;
      const entry = conversationStore.get(event.conversationId);
      if (!entry?.sdkSession) {
        sendToClient(event.ws, { type: 'ERROR', message: 'Conversation not found or not ready' });
        return;
      }
      
      entry.clients.add(event.ws);
      
      const userMessage: AgentMessage = {
        id: generateId(),
        role: 'user',
        content: event.text,
        timestamp: new Date().toISOString(),
      };
      entry.messages.push(userMessage);
      
      broadcastToConversation(entry, { type: 'CONVERSATION_STATE', messages: entry.messages });
      
      if (entry.title === 'New Chat') {
        entry.title = event.text.slice(0, 50) + (event.text.length > 50 ? '...' : '');
      }
      
      entry.streaming = true;
      entry.currentText = '';
      entry.currentThinking = '';
      
      entry.sdkSession.prompt(event.text, { images: event.images }).catch(err => {
        broadcastToConversation(entry, { type: 'ERROR', message: `Failed: ${err.message}` });
        entry.streaming = false;
      });
    },
    
    abortConversation: ({ event }) => {
      if (event.type !== 'ABORT') return;
      const entry = conversationStore.get(event.conversationId);
      if (entry?.sdkSession) {
        entry.sdkSession.abort();
        entry.streaming = false;
      }
    },
    
    handleDisconnect: ({ event }) => {
      if (event.type !== 'CLIENT_DISCONNECTED') return;
      conversationStore.forEach(entry => entry.clients.delete(event.ws));
    },
    
    sendHistoryList: ({ context, event }) => {
      if (event.type !== 'LIST_HISTORY') return;
      sendToClient(event.ws, { type: 'HISTORY_LIST', sessions: context.historySessions });
    },
    
    loadHistory: ({ context, event }) => {
      if (event.type !== 'LOAD_HISTORY') return;
      const session = context.historySessions.find((s: any) => s.id === event.sessionId);
      if (!session) {
        sendToClient(event.ws, { type: 'ERROR', message: 'Session not found' });
        return;
      }
      
      try {
        const content = fs.readFileSync((session as any).path, 'utf-8');
        const lines = content.trim().split('\n');
        const messages: AgentMessage[] = [];
        
        for (const line of lines) {
          try {
            const parsed = JSON.parse(line);
            if (parsed.type === 'user' || parsed.type === 'assistant') {
              messages.push({
                id: parsed.id ?? generateId(),
                role: parsed.type,
                content: typeof parsed.content === 'string' ? parsed.content : JSON.stringify(parsed.content),
                timestamp: parsed.timestamp ?? new Date().toISOString(),
              });
            }
          } catch {}
        }
        
        sendToClient(event.ws, { type: 'HISTORY_LOADED', session, messages });
      } catch (err: any) {
        sendToClient(event.ws, { type: 'ERROR', message: `Failed to load: ${err.message}` });
      }
    },
    
    sendAgentsList: ({ context, event }) => {
      if (event.type !== 'LIST_AGENTS') return;
      sendToClient(event.ws, { type: 'AGENTS_LIST', agents: context.agents });
    },
    
    sendLibraryList: ({ context, event }) => {
      if (event.type !== 'LIST_LIBRARY') return;
      sendToClient(event.ws, { type: 'LIBRARY_LIST', skills: context.library.skills, prompts: context.library.prompts });
    },
    
    scanResources: assign({
      historySessions: () => scanHistorySessions(),
      agents: () => scanAgents(),
      library: () => scanLibrary(),
    }),
  },
  guards: {
    canCreateMore: () => conversationStore.size < 20,
  },
}).createMachine({
  id: 'session-manager',
  initial: 'ready',
  context: {
    conversations: new Map(),
    maxConversations: 20,
    historySessions: [],
    agents: [],
    library: { skills: [], prompts: [] },
    conversationEntries: new Map(),
  },
  states: {
    ready: {
      entry: ['scanResources'],
      on: {
        CREATE_CONVERSATION: { guard: 'canCreateMore', actions: ['createConversation'] },
        DISPOSE_CONVERSATION: { actions: ['disposeConversation'] },
        SEND_MESSAGE: { actions: ['sendMessage'] },
        ABORT: { actions: ['abortConversation'] },
        CLIENT_DISCONNECTED: { actions: ['handleDisconnect'] },
        LIST_HISTORY: { actions: ['sendHistoryList'] },
        LOAD_HISTORY: { actions: ['loadHistory'] },
        LIST_AGENTS: { actions: ['sendAgentsList'] },
        LIST_LIBRARY: { actions: ['sendLibraryList'] },
        SCAN_RESOURCES: { actions: ['scanResources'] },
      },
    },
  },
});

export type SessionManagerMachine = typeof sessionManagerMachine;

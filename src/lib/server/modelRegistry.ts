/**
 * Model Registry
 *
 * Singleton model registry accessor — an initialization root per §8.4.
 * Created once in websocket.ts, provides model listing for LIST_MODELS requests.
 *
 * Justification: singleton, read-only (no growth), explicit lifecycle tied to server process.
 */

import { ModelRegistry, AuthStorage } from '@mariozechner/pi-coding-agent';
import type { ModelInfo } from '$lib/shared/types';

// ============================================================
// SINGLETON (initialization root per §8.4)
// ============================================================

let registry: ModelRegistry | null = null;

/**
 * Get or create the singleton ModelRegistry.
 */
export function getModelRegistry(): ModelRegistry {
  if (!registry) {
    registry = new ModelRegistry(AuthStorage.create());
    console.log('[ModelRegistry] Created singleton');
  }
  return registry;
}

/**
 * Get available models as ModelInfo[] for client consumption.
 * Only returns models that have auth configured.
 */
export function getAvailableModels(): ModelInfo[] {
  const reg = getModelRegistry();
  const available = reg.getAvailable();
  return available.map((model) => ({
    id: model.id,
    provider: model.provider,
    name: model.name,
    thinkingSupported: model.reasoning,
  }));
}

/**
 * Find a specific model by provider and modelId.
 */
export function findModel(provider: string, modelId: string) {
  return getModelRegistry().find(provider, modelId);
}

/**
 * Cleanup function for server shutdown.
 */
export function shutdown() {
  registry = null;
  console.log('[ModelRegistry] Singleton cleared');
}

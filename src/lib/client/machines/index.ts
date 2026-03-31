/**
 * Client XState Machines
 * 
 * Re-exports all client-side machines for easy imports.
 */

export { appMachine } from './appMachine';
export type { AppContext, AppEvent, Theme } from './appMachine';

export { chatMachine } from './chatMachine';
export type { ChatContext, ChatEvent } from './chatMachine';

export { sidebarMachine } from './sidebarMachine';
export type { SidebarContext, SidebarEvent, SidebarSection } from './sidebarMachine';

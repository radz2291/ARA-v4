# ARA - Advanced Resolution Agent

A web-based chat interface for Pi CLI, built with SvelteKit and XState.

## Features

- 🚀 Real-time streaming chat
- 🤖 Multi-conversation support
- 🎨 Dark mode UI
- 🔌 WebSocket-based communication

## Development

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build
```

## Architecture

- **Frontend**: SvelteKit + Svelte 5
- **State Management**: XState v5
- **Styling**: TailwindCSS
- **Backend**: Pi SDK
- **Communication**: WebSocket

## Project Structure

```
src/
├── lib/
│   ├── client/           # Client-side code
│   │   ├── components/   # Svelte components
│   │   └── stores/       # Svelte stores
│   ├── server/           # Server-side code
│   │   └── machines/     # XState machines
│   └── shared/           # Shared types
└── routes/               # SvelteKit routes
```

## Status

Currently in development. See [completion-checklist.md](../../custom-spec/03.2/completion-checklist.md) for progress.

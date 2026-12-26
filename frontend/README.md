# Matsui Customer Support Web Client

React and TypeScript chat interface for the Matsui AI Customer Support Agent. The client provides a synthetic customer selector, conversation history, new conversations, chat messaging, and Markdown rendering for assistant responses.

## Requirements

- Node.js and npm.
- The Express backend running at `http://localhost:3000`.

## Run locally

From this directory:

```bash
npm install
npm run dev
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173`). The Vite development server proxies `/api` requests to the backend at `http://localhost:3000`.

Start the backend separately from the repository root:

```bash
npm install
npm run dev
```

## Build and lint

```bash
npm run build
npm run lint
```

`npm run build` runs the TypeScript project build and creates the production Vite bundle in `dist/`.

## Demo customer context

The UI contains three synthetic customer accounts. Selecting one sets the `x-customer-id` header for API requests. This is a demo-only customer switcher, **not authentication**. The header can be changed by a client and must not be used as a production tenant security boundary.

## Main source files

- `src/App.tsx` — customer selection, conversation list, chat screen, and UI state.
- `src/services/api.ts` — API client; attaches `x-customer-id` and calls the agent conversation endpoints.
- `src/components/MarkdownMessage.tsx` — renders assistant Markdown.
- `src/types.ts` — client-side API and view types.
- `vite.config.ts` — local `/api` proxy configuration.

The client does not directly call Vertex AI or PostgreSQL. All model calls, retrieval, data access, conversation persistence, and action confirmation are handled by the backend.

# Service adapters

This internal workspace contains the local browser (`/service`) and native macOS
(`/mac`) service transports. The shared store, draft/outbox/frontend journal and
React subscription hook are public exports of `@openpane/react/store` and
`@openpane/react/store-react`. See `packages/react/STORE.md` for their contract.
The adapters import the shared failure vocabulary and never create another journal.

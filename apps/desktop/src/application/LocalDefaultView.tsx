import { Button, Surface, Text } from '@openpane/react/primitives';
export function LocalDefaultView() {
  return <div className="landing-grid">
    <section className="introduction" aria-labelledby="welcome-title">
      <Text variant="label">YOUR AGENTS. YOUR WORKSPACE.</Text>
      <Text variant="title" as="h1" id="welcome-title">A home for your conversations.</Text>
      <Text variant="muted">OpenPane brings your existing agents into a workspace you can make your own.</Text>
      <Surface className="connection-card">
        <div className="connection-heading"><span className="status-dot" /><Text as="h2" variant="label">No host connected</Text></div>
        <Text>Connect to the local Codex host on this Mac to open your conversations.</Text>
        <Button className="connect-host" onClick={() => window.location.assign('http://127.0.0.1:7140/browser.html')}>Connect to local Codex</Button>
        <Text variant="muted">Start the OpenPane Codex host first, then connect. Keep the host running while you work.</Text>
      </Surface>
    </section>
    <aside className="workspace-notes" aria-label="About this build">
      <div className="note-number">01</div>
      <Text as="h2" variant="label">Built around your agents</Text>
      <Text variant="muted">The local host uses your existing Codex installation and serves your conversations directly to this Mac.</Text>
      <div className="note-divider" />
      <div className="note-number">02</div>
      <Text as="h2" variant="label">A workspace you can change</Text>
      <Text variant="muted">Custom layouts can arrange your conversation and tools. Recovery controls belong to the app and remain outside the conversation view.</Text>
      <div className="build-label">LOCAL CODEX WORKSPACE</div>
    </aside>
  </div>;
}

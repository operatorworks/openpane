import type { DisplayPublication, VerifiedMcpAppReference } from '@openpane/contracts';
import { ConversationSurface } from './Surface.js';
import type { DispatchSurfaceAction } from './Surface.js';

type SurfacePresentation = { readonly kind: 'a2ui'; readonly publication: DisplayPublication }
  | { readonly kind: 'mcp-app-unavailable'; readonly reference: VerifiedMcpAppReference; readonly output: string };

export function SurfaceContent({ entry, dispatch }: { readonly entry: SurfacePresentation; readonly dispatch?: DispatchSurfaceAction | undefined }) {
  if (entry.kind === 'a2ui') return <ConversationSurface publication={entry.publication} dispatch={dispatch} />;
  const { reference, output } = entry;
  return <section key={JSON.stringify([reference.serverId, reference.toolName, reference.resourceUri])} className="a2ui-surface" aria-label="MCP App">
    <p role="status">MCP App unavailable</p>
    <p>{output}</p>
  </section>;
}

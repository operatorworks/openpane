import type { DisplayPublication, VerifiedMcpAppReference } from '@openpane/contracts';
import { ConversationSurface } from './Surface.js';
import type { DispatchSurfaceAction } from './Surface.js';

type SurfaceContentProps =
  | { readonly entry: { readonly kind: 'a2ui'; readonly publication: DisplayPublication }; readonly dispatch?: DispatchSurfaceAction | undefined }
  | { readonly entry: { readonly kind: 'mcp-app-unavailable'; readonly reference: VerifiedMcpAppReference; readonly output: string }; readonly dispatch?: never };

export function SurfaceContent({ entry, dispatch }: SurfaceContentProps) {
  if (entry.kind === 'a2ui') return <ConversationSurface publication={entry.publication} dispatch={dispatch} />;
  const { reference, output } = entry;
  return <section key={JSON.stringify([reference.serverId, reference.toolName, reference.resourceUri])} className="a2ui-surface" aria-label="MCP App">
    <p role="status">MCP App unavailable</p>
    <p>{output}</p>
  </section>;
}

import type { ExperienceV2 } from '@openpane/core';
import { Component, useState, type ReactNode } from 'react';
import { Button, Surface, Text, ThemeScope } from '../primitives/desktop.js';

import { palettes, type Appearance, type ThemeColors } from '@openpane/core/tokens';

type ContentState = { readonly kind: 'ready' } | { readonly kind: 'failed' };

type ContentBoundaryProps = { readonly children: ReactNode; readonly revision: number };

export class ContentBoundary extends Component<ContentBoundaryProps, ContentState> {
  override state: ContentState = { kind: 'ready' };

  static getDerivedStateFromError(): ContentState {
    return { kind: 'failed' };
  }

  override componentDidUpdate(previous: Readonly<ContentBoundaryProps>) {
    if (this.state.kind === 'failed' && previous.revision !== this.props.revision) this.setState({ kind: 'ready' });
  }

  override render() {
    if (this.state.kind === 'failed') {
      return <Surface className="landing" role="alert">
        <Text variant="title" as="h1">This view could not load.</Text>
        <Text>Your recovery controls are still available. Restore the default view to continue.</Text>
      </Surface>;
    }
    return this.props.children;
  }
}

function DefaultView() { return <section className="landing"><Text as="h1" variant="title">Conversation workspace</Text><Text>Connect a conversation source to begin.</Text></section>; }

export function DesktopShell({ onReload, brand, experience, contentPalette, appearance, onRestoreAppearance, children, defaultView, settingsView, extensionsView, workspaceOpen = false, composed = false, protectedContent, navigation, activeView, onRestore, restoreMode = 'remount', status, buildLabel }: {
  readonly onReload?: (() => void) | undefined;
  readonly brand?: ReactNode;
  readonly experience?: ExperienceV2 | undefined;
  readonly contentPalette?: Readonly<Record<Appearance, ThemeColors>> | undefined;
  readonly appearance?: Appearance | undefined;
  readonly onRestoreAppearance?: () => void;
  readonly children?: ReactNode;
  readonly defaultView?: ReactNode;
  readonly settingsView?: ReactNode;
  readonly extensionsView?: ReactNode;
  /** An extension workspace owns the area right of the rail, so the sidebar column collapses. */
  readonly workspaceOpen?: boolean;
  readonly composed?: boolean;
  readonly protectedContent?: ReactNode;
  readonly navigation?: ReactNode;
  readonly activeView?: 'home' | 'chats' | 'extensions' | 'settings';
  readonly onRestore?: () => void;
  readonly restoreMode?: 'remount' | 'managed';
  readonly status?: ReactNode;
  readonly buildLabel?: string;
}) {
  const [view, setView] = useState<{ readonly kind: 'initial' } | { readonly kind: 'default'; readonly revision: number }>({ kind: 'initial' });
  const boundaryKey = restoreMode === 'managed' ? 0 : view.kind === 'initial' ? 0 : view.revision;
  const revision = view.kind === 'initial' ? 0 : view.revision;
  const showSettings = settingsView !== undefined && activeView === 'settings';
  const showExtensions = extensionsView !== undefined && activeView === 'extensions';
  return <ThemeScope density={experience?.theme.density ?? 'comfortable'} variants={experience?.theme} appearance={appearance} className={`desktop-shell${composed ? ' composed-shell' : ''}`} data-openpane-part="main" data-workspace-view={activeView} data-workspace-open={showExtensions && workspaceOpen ? 'true' : undefined}>
    <header className="shell-header" data-openpane-part="header">
      <div className="brand" data-openpane-part="caption"><span className="brand-mark" aria-hidden="true">a</span><strong data-openpane-part="caption-title">{brand ?? 'Workspace'}</strong><span className="platform-label">Desktop</span></div>
      <details className="recovery-menu"><summary>View options</summary><nav aria-label="Recovery controls">
        <Button tone="secondary" onClick={() => { onRestore?.(); setView((current) => ({ kind: 'default', revision: current.kind === 'default' ? current.revision + 1 : 1 })); }}>Restore default view</Button>
        {onRestoreAppearance && <Button tone="secondary" onClick={onRestoreAppearance}>Restore default appearance</Button>}
        <Button tone="secondary" disabled={!onReload} title={onReload ? undefined : 'Reload is unavailable in this embedding'} onClick={onReload}>Reload app</Button>
      </nav></details>
    </header>
    {navigation}
    {protectedContent}
    <main id="main-content">
      <div className="shell-view" data-shell-destination="home" hidden={showSettings || showExtensions}>
        <ContentBoundary key={boundaryKey} revision={revision}>
          <ThemeScope palette={contentPalette ?? palettes} className="content-theme">{view.kind === 'initial' ? children ?? defaultView ?? <DefaultView /> : defaultView ?? <DefaultView />}</ThemeScope>
        </ContentBoundary>
      </div>
      {settingsView !== undefined && <div className="shell-view" data-shell-destination="settings" hidden={!showSettings}>
        <ContentBoundary key={`settings-${boundaryKey}`} revision={revision}>{settingsView}</ContentBoundary>
      </div>}
      {extensionsView !== undefined && <div className="shell-view" data-shell-destination="extensions" hidden={!showExtensions}>
        <ContentBoundary key={`extensions-${boundaryKey}`} revision={revision}>{extensionsView}</ContentBoundary>
      </div>}
    </main>
    <footer className="shell-footer"><span className="footer-status">{status ?? 'Disconnected'}</span><span>{buildLabel ?? 'Local app · No host connection'}</span></footer>
  </ThemeScope>;
}

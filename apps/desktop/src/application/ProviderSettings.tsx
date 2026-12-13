import type { ApplicationSnapshot } from '@openpane/react/application/application-controller';
export function providerSettings(app: ApplicationSnapshot) {
const pi = app.host.kind === 'ready' ? app.host.metadata.agents.find(agent => 'runtime' in agent && agent.runtime.engine === 'pi') : undefined;
return <>      <section className="settings-section" aria-label="Pi and OpenCode Go"><h2>Pi and OpenCode Go</h2>
        <p>OpenPane includes a compatible Pi runtime. Your installed Pi command is separate and is not required for this chat.</p>
        <p data-openpane-part="status" role="status">{pi?.availability.kind === 'ready' ? 'Pi is configured for GLM 5.3 through OpenCode Go.'
          : pi?.availability.kind === 'unavailable' ? pi.availability.reason
          : 'This host does not offer Pi. Start OpenPane with ./openpane to include Pi, or ./openpane --agent pi for Pi only.'}</p>
        {pi && <><a className="settings-link" href="/setup/pi">Open secure Pi setup</a>
          <p>In the Mac app, setup opens a separate protected window. Your API key is saved in macOS Keychain. Return here and select Reconnect after setup.</p>
          <p>In a browser, reopen this host with the OpenPane Mac app to use protected setup. You can also supply OPENCODE_GO_API_KEY in the host environment.</p></>}
        <p>Pi supports text chat, saved conversations, and Stop. Tools and file access are unavailable in this integration.</p>
      </section>

</>;
}

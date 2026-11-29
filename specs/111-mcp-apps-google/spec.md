# 111 — Views that open in a real host; Google, GitHub and Linear first

_29 Nov 2026, asked by the author: « Assure-toi que les MCP marchent réellement… on se focalise sur
Google, avec GitHub et Linear. Est-ce que les MCP Apps ou views marchent ? Fais attention à cela. »_

## Step back

Not a new module: the views of decision 0006 (MCP Apps, `ui://jarvis/*`) and the Connexions screen
of spec 110. Nothing changes in the domain.

## What was broken: no view ever drew in a host

The views greeted the host with `clientInfo` and `capabilities`; the specification (2026-01-26)
asks for `appInfo` and `appCapabilities`, both required. A host checks the message against the
specification, refuses it, and — waiting for `ui/notifications/initialized` — never sends the
tool's result. The view stayed on « … ». Its error was swallowed; the tests only read the HTML.

```
view                                   host (AppBridge)
 │ ui/initialize {appInfo, appCapabilities, protocolVersion}
 │ ─────────────────────────────────────► checked against the specification
 │ ◄───────────────────────────────────── {hostContext: theme, locale…}
 │ ui/notifications/initialized
 │ ─────────────────────────────────────► oninitialized
 │ ◄───────────── ui/notifications/tool-input, tool-result ─ draws
 │ tools/call (undo, show_entry, page…) ─► the server's tools, through the host
 │ ui/open-link {url} ───────────────────► the host opens it (the frame may not open windows)
 │ ui/notifications/size-changed ────────► the frame follows its height
```

## What changes

- **The handshake** as the specification writes it (`apps/api/src/views/base.ts`).
- **An address in a view** (a cell of a page, a link of a document) opens through the host
  (`ui/open-link`): in a host's sandboxed frame, `target="_blank"` opens nothing.
- **The Connexions screen offers** Google Drive, Gmail, Google Agenda (servers of tools and
  services read by Jarvis), GitHub and Linear — the ones checked end to end. The rest of the
  catalogue stays on the server; a connection she already has is always shown (`OFFERED` in
  `Settings.tsx`).

## The servers checked, for real (29 Nov 2026)

| Server                              | Checked                                                            |
| ----------------------------------- | ------------------------------------------------------------------ |
| `drivemcp.googleapis.com/mcp/v1`    | answers; 15 tools; OAuth by `accounts.google.com`                  |
| `gmailmcp.googleapis.com/mcp/v1`    | answers; 30 tools                                                  |
| `calendarmcp.googleapis.com/mcp/v1` | answers; 9 tools                                                   |
| `api.githubcopilot.com/mcp/`        | with a token: a session, 49 tools                                  |
| `mcp.linear.app/mcp`                | Jarvis registers itself (dynamic registration, PKCE), its page     |
| Google's authorization from Jarvis  | accepted (`resource`, PKCE, `offline`) — on the production address |

Google's client must list every address it sends her back to, per domain: on 29 Nov 2026 only
`https://jarvis.kete.digital/api/connectors/callback` was listed, so nothing Google could finish on
next. To list, on the client used by Jarvis: `/api/connectors/callback`,
`/api/connections/oauth/callback`, `/auth/callback/google`, for `next.jarvis.kete.digital` and
`jarvis.kete.digital`.

## Proof

`apps/e2e/tests/mcp-apps.spec.ts`: the protocol's own host (`AppBridge`,
`@modelcontextprotocol/ext-apps` 1.7.5) loads each of the five views in a frame that may only run
scripts. Before the fix the three drawing tests failed (nothing drawn); after it, each view
completes the handshake, the dashboard draws, the entry undoes through `tools/call`, the page opens
an address through `ui/open-link` — 8 tests. `gestures-2.spec.ts`: only Google, GitHub and Linear
are offered, at three widths. `apps/api/tests/{views,documents}.test.ts` pass.

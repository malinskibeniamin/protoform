# Optional UI SDK enhancements

Keep the canonical Base UI catalog and AutoForm. These additions use UI SDK `0.1.0-beta.25`;
there is no parallel control catalog, new form contract, or automatic agent session.
Import `@ui-sdk/core/layer.css` before Tailwind on SDK pages. It declares the SDK cascade layer
and preserves server-rendered hidden content before hydration; no SDK default theme is installed.

## Install

Install the canonical `protoform-shadcn` or `protoform-shadcn-tanstack` bundle first, then:

```sh
bunx shadcn@latest add @protoform/protoform-sdk-enhancements
```

Import `Rating`/`RatingStar`, `AsyncOptionCombobox`, or `PreferenceSelect` from your configured
UI alias's `sdk/` directory. Async options and preferences reuse the existing native
Combobox and Select; Base UI keeps ownership of keyboard, focus, selection, and popup behavior.
Rating is a distinct primitive composed with public core behaviors and React rendering parts.
Preferences use only explicitly supplied storage and must be enabled by the app.

The standard bundles install no SDK dependencies. Enhancements reuse your configured
`cn` utility rather than replacing it. Choose only the extras you need:

| Registry item                       | What it adds                                                             |
| ----------------------------------- | ------------------------------------------------------------------------ |
| `@protoform/ui-sdk-hooks`           | Example using enhancements, shortcuts, and hints. No agent bridge.       |
| `@protoform/protoform-ui-sdk-agent` | Standalone `createAgentSession` helper. Only `@ui-sdk/core` is required. |
| `@protoform/ui-sdk-agent-workbench` | Rating demo with both enhancements and the bridge.                       |

Both demos use the canonical controls. If you previously relied on enhancements to
install the session helper, add `@protoform/protoform-ui-sdk-agent` explicitly.

## Localized number stepping

Pass `createNumberTextStepper(locale)` from `sdk/number-text` as `stepNumberText` to the
existing `Input` with `type="number"` and `showStepControls`. UI SDK parses and formats
the localized draft; the existing buttons and input change events still drive editing.
Invalid text stays untouched. Use a localized string for the initial value.

This opt-in mode uses a text input with a decimal keyboard hint. Change events and
native form submission carry the displayed string; parse and validate it at the
application boundary rather than relying on native number constraints. Without the
callback, the ordinary number field keeps its existing behavior and has no SDK import.

## Agent boundary

`createAgentSession` requires an application authorization policy. Steps marked
`data-agent-confirm` are denied unless a separate human-confirmation callback approves.
Create the session before mounting the controls and dispose it when disabling access.
No import starts a session, registers WebMCP tools, or connects an LLM.

The workbench loads its session on demand. **Cancel activation** keeps access off even if
the download finishes later. **Enable local agent** keeps the tools in-page.
**Enable WebMCP agent** requests registration of snapshot, query, and act in a supported
browser. The workbench registers the SDK's tool schemas with one abort signal. It waits for
all three registrations before accepting calls. If any fails, it revokes the rest and stays
off. Stopping cancels pending approval, revokes the tools, and clears the sample, history,
and diagnostics.

**Reads are page-wide.** Only enable WebMCP where all exposed SDK content is safe to share.
Use `data-agent-hidden` to exclude a control and `data-agent-secret` for write-only values.
The workbench scopes writes, history, and observations to the sample. The SDK can set only
its ratings; it cannot change ordinary Base UI controls or save. Approval shows the exact
proposed rating, including when undo would clear it.

In your own app, `history.within` limits recording, not reads, subscriptions, or writes.
Check the target and arguments in `allow` and filter observations separately.

History restores UI values, never network effects. Source-specific undo preserves later human
edits; reverting a staged preview restores its captured values and may overwrite later edits.
Historical changes still require application authorization and confirmation. Cross-library
modal/shortcut coordination remains application-owned.

The shipped package docs and skill match the installed beta. No core internals are imported.
Native shadcn-derived source and MIT provenance stay unchanged in `SHADCN_COMPONENTS.md`.

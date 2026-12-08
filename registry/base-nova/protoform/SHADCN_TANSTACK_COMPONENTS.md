# TanStack UI bundle provenance

`@protoform/protoform-shadcn-tanstack` is the recommended full UI bundle for new applications.
It retains the shared controls and composition examples from the canonical shadcn bundle,
but replaces the Recharts chart module with `TanStackChart` under `components/ui/chart-tanstack`.
The Recharts module, its exports, and its dependency are not installed by this variant.

The shared controls originate from the pinned shadcn Base UI and UI SDK Nova registries.
They use the same source pins and adaptations as `protoform-shadcn`.
The chart digest and Recharts API contracts in that document apply only to the fallback, not this variant.
The upstream MIT notice is installed alongside this file as `shadcn-MIT.txt`; preserve it when copying controls.

The TanStack wrapper is Protoform-authored source, not a copy of the shadcn Recharts implementation.
It imports the pinned `@tanstack/charts` dependency and preserves its native typed definition and callback API.
Recharts JSX is not a compatible input. The React SVG adapter loads lazily; no other framework adapter is imported.

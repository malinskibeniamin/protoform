# Experimental JavaScript presentation rules

`protoform-quickjs` is an opt-in source registry item for JavaScript form rules, complementing Protoform's existing CEL support. Neither basic Protoform nor future MCP/A2A input adapters require this item.

Status: **experimental**, verified with Chromium and Vite. This is not a security certification or universal bundler-support claim. Use only application-reviewed rules, not arbitrary server or model-generated code.

## Prefer CEL by default

Keep Protoform's existing CEL `visibleWhen` and `disabledWhen` rules for ordinary conditions. They require no QuickJS installation or worker coordination. For example, `form.delivery == true` already expresses conditional address visibility.

Opt into QuickJS when a reviewed JavaScript policy benefits from procedural logic. The [order review integration](../examples/quickjs/README.md) accumulates duplicate line-item quantities using a `Map` before deciding whether to show a backorder note and disable a dispatch reference. CEL can express equivalent policy; the benefit here is maintaining an explicit JavaScript algorithm, not additional validation or authorization. No general JavaScript module loader or automatic host-library reuse is provided.

## Install

With the `@protoform` registry configured in `components.json`:

```sh
bunx shadcn@latest add @protoform/protoform-quickjs
```

This installs editable `lib/quickjs` source and `quickjs-emscripten-core@0.32.0` plus `@jitl/quickjs-wasmfile-release-sync@0.32.0`. It does not install React or AutoForm. Install your preferred AutoForm item separately. Existing items do not depend on QuickJS.

## Evaluate a complete rule

```ts
import { evaluateQuickJsInWorker } from "@/lib/quickjs/client";
import { quickJsFieldConfig } from "@/lib/quickjs/presentation";

const controller = new AbortController();
const presentation = await evaluateQuickJsInWorker(
  {
    fields: ["accountType", "companyName", "personalName"],
    values: { accountType: "business" },
    source: `form => ({ fields: {
      companyName: { visible: form.accountType === "business" },
      personalName: { visible: form.accountType === "personal" }
    } })`,
  },
  { signal: controller.signal },
);

const fieldConfig = quickJsFieldConfig(presentation, {
  companyName: { label: "Company name" },
  personalName: { label: "Personal name" },
});
// Supply fieldConfig to your existing <AutoForm fieldConfig={fieldConfig} ... />.
```

The host owns the `fields` allowlist. Derive it from your schema, not the generated script or current values: an unset field is still a valid field. Values accept strings, finite numbers, booleans, null, arrays, and plain objects. Undefined object members are omitted; undefined array entries, sparse arrays, dates, raw bytes, bigint, protobuf messages, accessors, cycles, and reserved properties are rejected. Unknown top-level inputs and output fields are rejected, never silently ignored.

The function expression runs inside QuickJS, not browser `eval`. Values and optional field metadata are recursively frozen in the guest. Return only `{ fields: { fieldName: { visible?: boolean, disabled?: boolean } } }`. Async functions, malformed source, value mutations, and unsupported output properties fail. Omitted fields/properties add no restrictions. Pass only a complete script; an open token stream is not executable input.

## Bind Protoform values

`createQuickJsFormRequest` derives presentation targets from a parsed Protoform schema, including unset fields. The required `valueFields` selection controls which top-level values reach the guest. This does not install a protobuf provider or change validation.

Given your existing provider and current form values:

```ts
import { createQuickJsFormRequest } from "@/lib/quickjs/bindings";
import { createQuickJsController } from "@/lib/quickjs/controller";

const controller = createQuickJsController();
const request = createQuickJsFormRequest({
  schema: provider.parseSchema(),
  values: currentFormValues,
  valueFields: ["accountType"], // Explicit exposure; never include credentials.
  rule: {
    id: "account-fields",
    version: "1",
    source: `(form, fields) => ({ fields: {
      companyName: {
        visible: form.accountType === "business",
        disabled: fields.companyName.type !== "string"
      }
    } })`,
  },
});
await controller.update(request);
```

The optional second guest argument is a field-name dictionary containing only `{ type: string, required: boolean }`. No labels, hints, custom data, descriptors, or host callbacks are exposed. Low-level requests can supply `fieldInfo`; existing one-argument scalar rules remain compatible. Metadata changes invalidate the controller's accepted snapshot just like rule/catalog changes.

Use **form values**, not protobuf JSON. For an existing protobuf message, use your installed provider's `protoToFormValues(schema, message)` first. The binding reuses that conversion rather than inventing a second encoding:

- Field keys follow Protoform's parsed schema, not protobuf JSON names.
- Enums remain numeric; 64-bit integers are decimal strings; bytes are base64 strings.
- Explicit `false`, `0`, empty strings, and null are retained. Unset object members are absent.
- Oneofs retain `{ case, value }`; an unset oneof becomes `{}`.
- Repeated fields remain arrays; maps retain Protoform's `[{ key, value }]` form shape; nested messages remain nested form objects.
- Well-known types retain the provider's form representation, including datetime-local timestamp strings. This is not a lossless wire or timestamp codec.

Selecting an object exposes its entire subtree. Project out nested secrets in the host before binding. Nested values are readable, but presentation targets remain top-level: no dotted/indexed field policies or value writes are supported. The binding does not validate the protobuf message or authorize submission.

## Controller for reviewed rules

Prefer `createQuickJsController` over manually coordinating worker promises. It is framework-independent and adds no React dependency:

```ts
import { createQuickJsController } from "@/lib/quickjs/controller";

const controller = createQuickJsController(); // One per mounted form/input request.
const rule = { id: "account-fields", version: "1", source: reviewedSource };
const request = { rule, fields: schemaFieldNames, values: scalarSnapshot };
await controller.update(request);
const state = controller.getSnapshot();
const fieldConfig = quickJsFieldConfig(state.presentation, originalBaseConfig);

// After current schema validation; pass CURRENT values, fields, and rule.
await controller.submit(currentRequest, (validatedSnapshot) => sendToHost(validatedSnapshot));
// When the form/request owner is destroyed:
controller.dispose();
```

The host selects `rule` from its reviewed, versioned catalog. An ID/version is identity metadata, **not proof of approval**. Do not construct it from unreviewed server or streamed model code. The low-level evaluator remains available, but this release does not certify arbitrary hostile-code execution.

- Call `update` synchronously from every input, rule, or schema-change handler, before awaiting anything. It immediately blocks submission and cancels old work. Never rely solely on a later React effect or debounce. If deferring evaluation, call `invalidate()` immediately first.
- Only the newest evaluation can become `ready`. Stale successes/failures are discarded even if an evaluator ignores cancellation.
- `getSnapshot()` is a stable, frozen external-store snapshot. React can subscribe using `useSyncExternalStore(controller.subscribe, controller.getSnapshot)`. The **host owns controller lifetime**: dispose it on unmount/request replacement; create a fresh controller when remounting. Do not reuse a disposed instance, including across Strict Mode effect setup/cleanup replays.
- `idle`, `pending`, `error`, and `disposed` block `submit`. `submit` also compares the current values, field catalog, source, and rule ID/version with the accepted snapshot, and rejects concurrent submissions. Pass the actual current snapshot, not a captured stale request.
- Catch submission/transport failures in your host UI. Evaluation failures set `state.error` to a safe message; render it with a retry action that calls `update(currentRequest)` again. No automatic retries of external side effects.
- While pending/failed, retain values and the last accepted presentation for the same rule/catalog. A changed rule/catalog clears old policies. Block submission and show pending/error UI; do not interpret cleared policies as authorization.
- `submit` passes a deep copy of the evaluated form snapshot. Validate and project the actual tool payload in the host. Do not add secrets to the sandbox snapshot just to use this guard.
- Disposal cancels evaluation, **not an already-issued tool/network call**. The host owns network cancellation, idempotency, and whether a failed call is safe to retry.

Always compose against the original base config, not the previously generated config. The helper preserves other field settings and combines restrictions: a script cannot unhide a host-hidden field or enable a host-disabled field. Existing CEL visibility, immutable, and deprecated-field handling still applies.

### Hidden values and validation

Hidden values are retained locally. The controller does not remove them from submission or change schema validation: hidden required fields can still invalidate a form. The host must define payload projection and branch clearing explicitly. Do not use visibility as authorization. Validate submissions on the server.

The [order review example](../examples/quickjs/README.md) keeps host drafts and credentials outside the selected rule snapshot. Its presentation does not reserve stock or authorize dispatch. MCP continuation belongs in a separate adapter; none ships here.

## Execution and failure boundary

- Each evaluation has its own worker, WASM module/memory, and QuickJS runtime. The evaluator registers the runtime in a QuickJS disposal scope before creating the context, so a context-creation exception also releases the runtime; the client terminates the worker after success, failure, abort, or timeout. Prefer the worker client, never the evaluator on the UI thread.
- No host functions or module loader are installed in the guest. It has no DOM, fetch, filesystem, or credentials. The worker itself loads bundled WASM; this is distinct from granting the guest network access.
- Guest execution has a 50 ms cooperative deadline measured from context readiness, an 8 MiB QuickJS heap setting, and a 256 KiB stack setting. These are best-effort engine settings, not total browser-memory or host-stack guarantees.
- A fresh `WebAssembly.Memory` starts at 16 MiB and has a separate **32 MiB maximum** (256 and 512 WASM pages). This bounds that module's linear memory independently of QuickJS allocation accounting. It does not bound browser/process memory, host strings, compilation, worker overhead, or concurrent evaluations across forms.
- A host timer terminates the worker after 5 seconds, including startup and WASM loading. `timeoutMs` accepts 1–10000 ms. Browser scheduling/background throttling can delay timers; this is not a real-time deadline.
- Source, combined serialized values/field metadata, and serialized output are limited to 16,384 UTF-16 code units; at most 200 explicit fields. Input traversal allows at most 16 levels below the value/metadata roots and 2,000 visited nodes in total. Output size is checked after guest serialization and before returning its result.
- Invalid output is rejected as a whole. Guest exceptions are not returned with stack traces or input values.
- Schema-valid output can still be logically wrong. Review generated rules and do not send secrets into the snapshot.

### Resource-limit evidence and remaining risks

The pinned QuickJS 0.32.0 runtime has open reports of [under-enforced heap accounting and host-stack overflow](https://github.com/justjake/quickjs-emscripten/issues/275), and [WASM abort during out-of-memory cleanup](https://github.com/justjake/quickjs-emscripten/issues/257). We do not claim to fix those upstream defects. The separate linear-memory cap uses the version's supported `newVariant(..., { wasmMemory })` API, not the unreleased `maxMemoryBytes` option proposed in [upstream PR 283](https://github.com/justjake/quickjs-emscripten/pull/283).

The Chromium evaluator suite instantiates real WASM modules and verifies that their actual memories are independent and reject growth past 32 MiB. Browser tests reject an infinite loop, a bounded 40 MiB buffer attempt, and recursion, then successfully evaluate another rule in a fresh worker. These checks demonstrate those failure/recovery paths, not exhaustive denial-of-service resistance. No large allocation stress payloads or browser/process memory ceilings are certified. Review this boundary again before enabling unreviewed code.

## Bundlers and CSP

The default client uses `new Worker(new URL("./worker.ts", import.meta.url), { type: "module" })`. Vite's development and production worker bundling are exercised by verification. Other frameworks may require a custom worker entry or asset setup; pass `createWorker` to override construction. Never fall back to evaluating on the UI thread.

Serve worker and WASM assets under your application's CSP. Test your deployment's `worker-src`, script/WASM compilation policy, asset base path, and cold-start latency. Restrict approved asset origins instead of broadly relaxing CSP.

## Verify

```sh
bun run test:unit registry/base-nova/protoform/lib/quickjs
bun run test:integration registry/base-nova/protoform/lib/quickjs/presentation.integration.test.tsx
bun run test:quickjs
bun run registry:build
bun run registry:smoke
bun run registry:consumer-smoke
```

This registry implementation replaces the original standalone experiment. No MCP, A2A, or WebMCP adapter ships in this item. MCP continuation examples are deferred to a separately scoped follow-up.

Upstream runtime API: https://github.com/justjake/quickjs-emscripten

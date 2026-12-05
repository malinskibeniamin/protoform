import { create } from '@bufbuild/protobuf';
import RELEASE_SYNC from '@jitl/quickjs-wasmfile-release-sync';
import { PresenceMatrixSchema } from '../../../../../conformance/gen/protoform/conformance/v1/conformance_pb';
import { evaluateQuickJs } from './evaluator';

declare const { expect, jest, test }: typeof import('bun:test');

const quickJs = await import('quickjs-emscripten-core');

async function withGuestClock<T>(evaluate: () => Promise<T>, now = () => 0): Promise<T> {
  const clock = jest.spyOn(performance, 'now').mockImplementation(now);
  try {
    return await evaluate();
  } finally {
    clock.mockRestore();
  }
}

test.each([
  { elapsed: 49, expected: { status: 'fulfilled', value: { total: { visible: true } } } },
  {
    elapsed: 50,
    expected: { status: 'rejected', reason: new Error('Script failed, exceeded resources, or is incomplete') },
  },
])('the real guest deadline at $elapsed ms matches $expected.status', async ({ elapsed, expected }) => {
  let clockReads = 0;
  const [result] = await Promise.allSettled([
    withGuestClock(
      () =>
        evaluateQuickJs({
          fields: ['total'],
          source:
            '() => {let total=0;for(let i=0;i<10000;i++) total+=i;return {fields:{total:{visible:total===49995000}}}}',
          values: {},
        }),
      () => {
        clockReads += 1;
        return clockReads === 1 ? 0 : elapsed;
      }
    ),
  ]);
  expect(result).toStrictEqual(expected);
  expect(clockReads).toBeGreaterThan(1);
});

test('context startup does not consume the guest execution budget', async () => {
  const QuickJS = await quickJs.newQuickJSWASMModuleFromVariant(RELEASE_SYNC);
  const runtime = QuickJS.newRuntime();
  const createContext = runtime.newContext.bind(runtime);
  let elapsed = 0;
  const clock = jest.spyOn(performance, 'now').mockImplementation(() => elapsed);
  const createModule = jest.spyOn(quickJs, 'newQuickJSWASMModuleFromVariant').mockResolvedValue(QuickJS);
  const createRuntime = jest.spyOn(QuickJS, 'newRuntime').mockReturnValue(runtime);
  const contextStartup = jest.spyOn(runtime, 'newContext').mockImplementation((...args) => {
    const context = createContext(...args);
    elapsed = 100;
    return context;
  });
  try {
    await Promise.resolve(
      expect(evaluateQuickJs({ fields: [], source: '() => ({fields:{}})', values: {} })).resolves.toStrictEqual({})
    );
  } finally {
    contextStartup.mockRestore();
    createRuntime.mockRestore();
    createModule.mockRestore();
    clock.mockRestore();
  }
});

test('each evaluation has independent WASM memory that cannot grow past 32 MiB', async () => {
  const instantiate = quickJs.newQuickJSWASMModuleFromVariant;
  const memories: WebAssembly.Memory[] = [];
  const createModule = jest.spyOn(quickJs, 'newQuickJSWASMModuleFromVariant').mockImplementation(async (...args) => {
    const module = await instantiate(...args);
    memories.push(module.getWasmMemory());
    return module;
  });
  try {
    const results = await withGuestClock(() =>
      Promise.all(
        Array.from({ length: 2 }, () => evaluateQuickJs({ fields: [], source: '() => ({fields:{}})', values: {} }))
      )
    );
    expect(results).toStrictEqual([{}, {}]);
    expect(new Set(memories).size).toBe(2);
    for (const memory of memories) {
      const pagesPastCap = 513 - memory.buffer.byteLength / 65_536;
      expect(() => memory.grow(pagesPastCap)).toThrow(RangeError);
    }
  } finally {
    createModule.mockRestore();
  }
});

test('disposes the runtime if guest context creation fails', async () => {
  const module = await quickJs.newQuickJSWASMModuleFromVariant(RELEASE_SYNC);
  const runtime = module.newRuntime();
  const createModule = jest.spyOn(quickJs, 'newQuickJSWASMModuleFromVariant').mockResolvedValue(module);
  const createRuntime = jest.spyOn(module, 'newRuntime').mockReturnValue(runtime);
  const createContext = jest.spyOn(runtime, 'newContext').mockImplementation(() => {
    throw new Error('Context allocation failed');
  });
  try {
    await Promise.resolve(
      expect(evaluateQuickJs({ fields: [], source: '() => ({fields:{}})', values: {} })).rejects.toThrow(
        'Context allocation failed'
      )
    );
    expect(runtime.alive).toBe(false);
  } finally {
    createContext.mockRestore();
    createRuntime.mockRestore();
    createModule.mockRestore();
    if (runtime.alive) {
      runtime.dispose();
    }
  }
});

test('evaluates explicit schema fields, including fields without current values', async () => {
  expect(
    await withGuestClock(() =>
      evaluateQuickJs({
        fields: ['kind', 'company'],
        source: 'form => ({fields:{company:{visible: form.kind === "business"}}})',
        values: { kind: 'business' },
      })
    )
  ).toStrictEqual({ company: { visible: true } });
});

test.each([
  '() => ({fields:{invented:{visible:true}}})',
  '() => ({fields:{company:{value:"changed"}}})',
  '() => ({fields:{company:{disabled:"yes"}}})',
  '() => {while(true){}}',
  '() => {const a=[]; while(true) a.push(new Array(100000).fill(1))}',
  '() => {fetch("https://example.com"); return {fields:{}}}',
  '(form) => {form.kind="personal"; return {fields:{}}}',
  '(form) => ({',
  'async () => ({fields:{}})',
])('rejects unsafe or invalid rule %s', async (source) => {
  await Promise.resolve(
    expect(evaluateQuickJs({ fields: ['company', 'kind'], source, values: { kind: 'business' } })).rejects.toThrow()
  );
});

test.each([Number.POSITIVE_INFINITY, new Date(), new Uint8Array([1]), 1n].map((kind) => ({ kind })))(
  'rejects non-JSON inputs',
  async ({ kind }) => {
    await Promise.resolve(
      expect(evaluateQuickJs({ fields: ['kind'], source: '() => ({fields:{}})', values: { kind } })).rejects.toThrow()
    );
  }
);

test.each([
  'form => {form.kind[0].name = "mutated"; return {fields:{}}}',
  'form => {form.kind.push({name:"new"}); return {fields:{}}}',
])('nested guest snapshots cannot be mutated: %s', async (source) => {
  await Promise.resolve(
    expect(evaluateQuickJs({ fields: ['kind'], source, values: { kind: [{ name: 'original' }] } })).rejects.toThrow()
  );
});

test('field metadata is frozen in the guest', async () => {
  await Promise.resolve(
    expect(
      evaluateQuickJs({
        fields: ['kind'],
        fieldInfo: { kind: { type: 'string', required: false } },
        source: '(form, fields) => {fields.kind.required = true; return {fields:{}}}',
        values: {},
      })
    ).rejects.toThrow()
  );
});

test('nested snapshot limits reject live objects, unsafe properties, cycles, and oversized trees', async () => {
  const unsafeKeys: unknown = JSON.parse('{"__proto__":{"polluted":true}}');
  const circular: Record<string, unknown> = {};
  circular['self'] = circular;
  let deep: unknown = 'leaf';
  for (let index = 0; index < 20; index += 1) {
    deep = { child: deep };
  }
  await Promise.all(
    [
      { child: new Date() },
      { child: Number.NaN },
      create(PresenceMatrixSchema),
      unsafeKeys,
      circular,
      deep,
      Array.from({ length: 2001 }, () => null),
      ['x'.repeat(17_000)],
      [undefined],
    ].map(async (kind) => {
      await Promise.resolve(
        expect(evaluateQuickJs({ fields: ['kind'], source: '() => ({fields:{}})', values: { kind } })).rejects.toThrow()
      );
    })
  );
  expect(
    await withGuestClock(() =>
      evaluateQuickJs({
        fields: ['kind'],
        source: 'form => ({fields:{kind:{visible: form.kind.nil === null && !("unset" in form.kind)}}})',
        values: { kind: { nil: null, unset: undefined, empty: [], nested: {} } },
      })
    )
  ).toStrictEqual({ kind: { visible: true } });
});

test.each([
  { fields: ['company', 'company'], values: {} },
  { fields: ['__proto__'], values: {} },
  { fields: ['company'], values: { unknown: 'value' } },
  { fields: ['company'], values: { company: 'x'.repeat(17_000) } },
])('rejects invalid host contracts', async (request) => {
  await Promise.resolve(expect(evaluateQuickJs({ ...request, source: '() => ({fields:{}})' })).rejects.toThrow());
});

test('a guest runtime cannot leave globals for the next evaluation', async () => {
  await withGuestClock(async () => {
    await evaluateQuickJs({ fields: [], source: '() => {globalThis.leaked = true;return {fields:{}}}', values: {} });
    await Promise.resolve(
      expect(
        evaluateQuickJs({
          fields: [],
          source: '() => {if(typeof leaked !== "undefined") throw Error("leak"); return {fields:{}}}',
          values: {},
        })
      ).resolves.toStrictEqual({})
    );
  });
});

test.each(
  [
    { unknown: undefined },
    { kind: { type: 'string', required: true, extra: undefined } },
    { kind: { type: 'invalid type', required: true } },
    { kind: { type: 'string', required: 'yes' } },
  ].map((fieldInfo) => ({ fieldInfo }))
)('rejects unknown or malformed field metadata %j', async ({ fieldInfo }) => {
  await Promise.resolve(
    expect(
      evaluateQuickJs({ fields: ['kind'], source: '() => ({fields:{}})', values: {}, fieldInfo })
    ).rejects.toThrow()
  );
});

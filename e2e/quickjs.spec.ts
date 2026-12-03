import type { PlaywrightFixture } from '@rstest/playwright';
import { beforeEach, expect, test } from '@rstest/playwright';

beforeEach<PlaywrightFixture>(async ({ page }) => {
  await page.goto('/e2e/fixtures/quickjs.html');
});

test('real WASM worker rejects runaway code, bounded memory pressure, and recursion, then recovers', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { evaluateQuickJsInWorker } = globalThis.window.__protoformQuickJs;
    const request = {
      fields: ['kind', 'company'],
      source: 'form => ({fields:{company:{visible:form.kind === "business"}}})',
      values: { kind: 'business' },
    };
    const first = await evaluateQuickJsInWorker(request);
    let responsive = false;
    const frame = new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        responsive = true;
        resolve();
      });
    });
    const rejected = await Promise.all(
      [
        '() => {while(true){}}',
        '() => {const data = new ArrayBuffer(40 * 1024 * 1024); return {fields:{company:{visible:data.byteLength > 0}}}}',
        '() => {const recurse = () => recurse() + 1; return {fields:{company:{visible:recurse() > 0}}}}',
      ].map((source) =>
        evaluateQuickJsInWorker({ ...request, source })
          .then(() => false)
          .catch(() => true)
      )
    );
    await frame;
    const recovered = await evaluateQuickJsInWorker({ ...request, values: { kind: 'personal' } });
    return { first, recovered, rejected, responsive };
  });
  expect(result).toStrictEqual({
    first: { company: { visible: true } },
    recovered: { company: { visible: false } },
    rejected: [true, true, true],
    responsive: true,
  });
});

test('cancellation and watchdog terminate unfinished workers', async ({ page }) => {
  const messages = await page.evaluate(async () => {
    const { evaluateQuickJsInWorker } = globalThis.window.__protoformQuickJs;
    const request = { fields: [], source: '() => ({fields:{}})', values: {} };
    const controller = new AbortController();
    const running = evaluateQuickJsInWorker(request, { signal: controller.signal });
    controller.abort();
    const cancelled = await running
      .then(() => 'unexpected success')
      .catch((error: unknown) => {
        if (!(error instanceof Error)) {
          throw error;
        }
        return error.message;
      });
    const timedOut = await evaluateQuickJsInWorker(request, {
      createWorker: () => {
        const url = URL.createObjectURL(new Blob(['onmessage = () => {};'], { type: 'text/javascript' }));
        const worker = new Worker(url);
        URL.revokeObjectURL(url);
        return worker;
      },
      timeoutMs: 25,
    })
      .then(() => 'unexpected success')
      .catch((error: unknown) => {
        if (!(error instanceof Error)) {
          throw error;
        }
        return error.message;
      });
    return [cancelled, timedOut];
  });
  expect(messages).toStrictEqual(['QuickJS evaluation cancelled', 'QuickJS worker timed out']);
});

test('controller preserves drafts through repeated worker failures and gates exact-snapshot submission', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { createQuickJsController } = globalThis.window.__protoformQuickJs;
    const controller = createQuickJsController();
    const request = {
      fields: ['kind', 'company'],
      rule: { id: 'company', source: 'form => ({fields:{company:{visible:form.kind === "business"}}})', version: '1' },
      values: { company: 'Human draft', kind: 'business' },
    };
    const submitted: unknown[] = [];
    let blocked = 0;
    try {
      await controller.update(request);
      const running = controller.update({ ...request, values: { ...request.values, kind: 'personal' } });
      try {
        await controller.submit(request, (values) => {
          submitted.push(values);
        });
      } catch {
        blocked += 1;
      }
      await running;
      try {
        await controller.submit(request, (values) => {
          submitted.push(values);
        });
      } catch {
        blocked += 1;
      }
      const states: string[] = [];
      const evaluateState = async (source: string) => {
        await controller.update({ ...request, rule: { ...request.rule, source } });
        states.push(controller.getSnapshot().status);
      };
      await evaluateState('() => {while(true){}}');
      await evaluateState(request.rule.source);
      await evaluateState('() => ({');
      await evaluateState(request.rule.source);
      await controller.submit(request, (values) => {
        submitted.push(values);
      });
      return { blocked, states, submitted };
    } finally {
      controller.dispose();
    }
  });
  expect(result).toStrictEqual({
    blocked: 2,
    states: ['error', 'ready', 'error', 'ready'],
    submitted: [{ company: 'Human draft', kind: 'business' }],
  });
});

test('form bindings cross the real worker with nested values, metadata, and failure recovery', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { createQuickJsFormRequest, createQuickJsController } = globalThis.window.__protoformQuickJs;
    const request = createQuickJsFormRequest({
      schema: {
        fields: [
          { key: 'company', type: 'string', required: false },
          { key: 'contact', type: 'oneof', required: true },
          { key: 'identifiers', type: 'array', required: false },
          { key: 'secret', type: 'string', required: false },
        ],
      },
      rule: {
        id: 'bound-form',
        version: '1',
        source: `(form, fields) => ({fields:{company:{visible:
          fields.company.type === "string" && form.contact.case === "email" &&
          form.identifiers[0] === "9007199254740993" && !("secret" in form)
        }}})`,
      },
      valueFields: ['contact', 'identifiers'],
      values: {
        contact: { case: 'email', value: 'forms@example.com' },
        identifiers: ['9007199254740993'],
        secret: 'host-only',
      },
    });
    const controller = createQuickJsController();
    try {
      await controller.update(request);
      const first = controller.getSnapshot().presentation;
      await controller.update({
        ...request,
        rule: { ...request.rule, source: 'form => {form.identifiers.push("changed"); return {fields:{}}}' },
      });
      const failure = controller.getSnapshot().status;
      await controller.update(request);
      const submitted = await controller.submit(request, (values) => values);
      return { first, failure, submitted, status: controller.getSnapshot().status };
    } finally {
      controller.dispose();
    }
  });
  expect(result).toStrictEqual({
    first: { company: { visible: true } },
    failure: 'error',
    status: 'ready',
    submitted: { contact: { case: 'email', value: 'forms@example.com' }, identifiers: ['9007199254740993'] },
  });
});

test('order review aggregates duplicate lines against form-shaped inventory in the real worker', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { createQuickJsFormRequest, createQuickJsController, orderReviewRule, quickJsFieldConfig } =
      globalThis.window.__protoformQuickJs;
    const values = {
      backorderNote: 'Retain this draft',
      customerToken: 'host-only',
      lines: [
        { sku: 'BOOK-1', quantity: 2 },
        { sku: 'BOOK-1', quantity: 2 },
      ],
      stock: [{ key: 'BOOK-1', value: 3 }],
    };
    const request = createQuickJsFormRequest({
      rule: orderReviewRule,
      schema: {
        fields: [
          { key: 'backorderNote', type: 'string', required: false },
          { key: 'dispatchReference', type: 'string', required: false },
          { key: 'customerToken', type: 'string', required: false },
          { key: 'lines', type: 'array', required: true },
          { key: 'stock', type: 'map', required: true },
        ],
      },
      valueFields: ['lines', 'stock'],
      values,
    });
    const controller = createQuickJsController();
    try {
      await controller.update(request);
      const shortage = quickJsFieldConfig(controller.getSnapshot().presentation);
      const available = { ...request, values: { ...request.values, stock: [{ key: 'BOOK-1', value: 4 }] } };
      await controller.update(available);
      const covered = quickJsFieldConfig(controller.getSnapshot().presentation);
      await controller.update({
        ...available,
        values: { ...available.values, lines: [{ sku: 'UNKNOWN', quantity: 1 }] },
      });
      const failure = controller.getSnapshot().status;
      await controller.update(available);
      return {
        shortage,
        covered,
        failure,
        status: controller.getSnapshot().status,
        submitted: await controller.submit(available, (snapshot) => snapshot),
        draft: values.backorderNote,
      };
    } finally {
      controller.dispose();
    }
  });
  expect(result).toStrictEqual({
    shortage: { backorderNote: {}, dispatchReference: { inputProps: { disabled: true } } },
    covered: { backorderNote: { customData: { hidden: true } }, dispatchReference: {} },
    failure: 'error',
    status: 'ready',
    submitted: {
      lines: [
        { sku: 'BOOK-1', quantity: 2 },
        { sku: 'BOOK-1', quantity: 2 },
      ],
      stock: [{ key: 'BOOK-1', value: 4 }],
    },
    draft: 'Retain this draft',
  });
});

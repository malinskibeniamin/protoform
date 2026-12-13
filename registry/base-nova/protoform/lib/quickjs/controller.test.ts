import { captureRejectionMessage } from '../core/rejection.test-utils';
import type { QuickJsOptions } from './client';
import type { QuickJsPresentation } from './contract';
import { isRecord } from './contract';
import type { ReviewedQuickJsRequest } from './controller';
import { createQuickJsController } from './controller';

declare const { expect, test }: typeof import('bun:test');

const request: ReviewedQuickJsRequest = {
  fields: ['kind', 'company'],
  rule: {
    id: 'account-fields',
    source: "form => ({fields:{company:{visible:form.kind === 'business'}}})",
    version: '1',
  },
  values: { company: 'Acme', kind: 'business' },
};

function deferred<T>() {
  let resolvePromise!: (value: T) => void;
  let rejectPromise!: (error: Error) => void;
  const promise = new Promise<T>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });
  return { promise, reject: rejectPromise, resolve: resolvePromise };
}

test('only the latest revision can enable submission, even when cancellation is ignored', async () => {
  const first = deferred<QuickJsPresentation>();
  const second = deferred<QuickJsPresentation>();
  const signals: Array<AbortSignal | undefined> = [];
  const controller = createQuickJsController({
    evaluate: (_request, options?: QuickJsOptions) => {
      signals.push(options?.signal);
      return signals.length === 1 ? first.promise : second.promise;
    },
  });
  const old = controller.update(request);
  const latestRequest = { ...request, values: { ...request.values, kind: 'personal' } };
  const latest = controller.update(latestRequest);
  expect(signals[0]?.aborted).toBe(true);
  let calls = 0;
  expect(
    await captureRejectionMessage(
      controller.submit(latestRequest, () => {
        calls += 1;
      })
    )
  ).toContain('not ready');
  second.resolve({ company: { visible: false } });
  await latest;
  first.resolve({ company: { visible: true } });
  await old;
  expect(controller.getSnapshot().presentation).toStrictEqual({ company: { visible: false } });
  expect(
    await captureRejectionMessage(
      controller.submit(request, () => {
        calls += 1;
      })
    )
  ).toContain('changed');
  await controller.submit(latestRequest, (values) => {
    calls += 1;
    expect(values).toStrictEqual(latestRequest.values);
  });
  expect(calls).toBe(1);
  controller.dispose();
});

test('submission is blocked if a synchronous subscriber changes values during notification', async () => {
  const controller = createQuickJsController({ evaluate: () => Promise.resolve({}) });
  await controller.update(request);
  controller.subscribe(() => {
    if (controller.getSnapshot().submitting && controller.getSnapshot().status === 'ready') {
      controller.invalidate();
    }
  });
  let called = false;
  expect(
    await captureRejectionMessage(
      controller.submit(request, () => {
        called = true;
      })
    )
  ).toContain('changed');
  expect(called).toBe(false);
  controller.dispose();
});

test('failures retain accepted presentation, block submission, and recover only after retry', async () => {
  const outcomes = [
    () => Promise.resolve({ company: { visible: false } }),
    () => Promise.reject(new Error('private source and values')),
    () => Promise.resolve({ company: { visible: false } }),
  ];
  const controller = createQuickJsController({
    evaluate: () => {
      const next = outcomes.shift();
      if (!next) {
        throw new Error('Unexpected evaluation');
      }
      return next();
    },
  });
  await controller.update(request);
  await controller.update(request);
  expect(controller.getSnapshot()).toMatchObject({ presentation: { company: { visible: false } }, status: 'error' });
  expect(controller.getSnapshot().error).not.toContain('private');
  expect(await captureRejectionMessage(controller.submit(request, () => undefined))).toContain('not ready');
  await controller.update(request);
  expect(controller.getSnapshot().status).toBe('ready');
  controller.dispose();
});

test('invalidation blocks streaming gaps; disposal aborts work and ignores late failures', async () => {
  const pending = deferred<QuickJsPresentation>();
  let signal: AbortSignal | undefined;
  const controller = createQuickJsController({
    evaluate: (_request, options) => {
      signal = options?.signal;
      return pending.promise;
    },
  });
  let notifications = 0;
  const unsubscribe = controller.subscribe(() => {
    notifications += 1;
  });
  const running = controller.update(request);
  controller.invalidate();
  expect(signal?.aborted).toBe(true);
  expect(await captureRejectionMessage(controller.submit(request, () => undefined))).toContain('not ready');
  controller.dispose();
  const before = notifications;
  pending.reject(new Error('obsolete'));
  await running;
  expect(notifications).toBe(before);
  expect(controller.getSnapshot().status).toBe('disposed');
  expect(await captureRejectionMessage(controller.update(request))).toContain('disposed');
  unsubscribe();
});

test('concurrent submissions are rejected and action failure does not leave a permanent lock', async () => {
  const action = deferred<undefined>();
  const controller = createQuickJsController({ evaluate: () => Promise.resolve({}) });
  await controller.update(request);
  const first = controller.submit(request, () => action.promise);
  await controller.update(request);
  expect(await captureRejectionMessage(controller.submit(request, () => undefined))).toContain('not ready');
  action.reject(new Error('tool unavailable'));
  expect(await captureRejectionMessage(first)).toContain('tool unavailable');
  expect(controller.getSnapshot().submitting).toBe(false);
  await controller.submit(request, () => undefined);
  controller.dispose();
});

test('schema and rule revisions clear obsolete policies; malformed input fails closed', async () => {
  const controller = createQuickJsController({ evaluate: () => Promise.resolve({ company: { visible: false } }) });
  await controller.update(request);
  const changed = { ...request, fields: ['kind'], rule: { ...request.rule, version: '2' } };
  await controller.update({ ...changed, values: { kind: 'business' } });
  expect(controller.getSnapshot()).toMatchObject({ presentation: {}, status: 'error' });
  expect(await captureRejectionMessage(controller.submit(request, () => undefined))).toContain('not ready');
  await controller.update({ ...request, rule: { ...request.rule, version: '' } });
  expect(controller.getSnapshot().status).toBe('error');
  controller.dispose();
});

test('external mutation cannot alter the accepted snapshot or presentation', async () => {
  const controller = createQuickJsController({ evaluate: () => Promise.resolve({ company: { visible: false } }) });
  const mutable = structuredClone(request);
  await controller.update(mutable);
  mutable.values['company'] = 'Changed';
  expect(Object.isFrozen(controller.getSnapshot())).toBe(true);
  expect(Object.isFrozen(controller.getSnapshot().presentation['company'])).toBe(true);
  expect(await captureRejectionMessage(controller.submit(mutable, () => undefined))).toContain('changed');
  await controller.submit(request, (values) => {
    expect(values['company']).toBe('Acme');
    values['company'] = 'local';
  });
  await controller.submit(request, (values) => {
    expect(values['company']).toBe('Acme');
  });
  controller.dispose();
});

test('disposal from a subscription cannot start another worker', async () => {
  let evaluations = 0;
  const controller = createQuickJsController({
    evaluate: () => {
      evaluations += 1;
      return Promise.resolve({});
    },
  });
  controller.subscribe(() => {
    if (controller.getSnapshot().status === 'pending') {
      controller.dispose();
    }
  });
  await controller.update(request);
  expect(evaluations).toBe(0);
  expect(controller.getSnapshot().status).toBe('disposed');
});

test('returning to A after B does not reuse the first A while the final revision is pending', async () => {
  const first = deferred<QuickJsPresentation>();
  const middle = deferred<QuickJsPresentation>();
  const final = deferred<QuickJsPresentation>();
  const jobs = [first, middle, final];
  const controller = createQuickJsController({
    evaluate: () => {
      const job = jobs.shift();
      if (!job) {
        throw new Error('Unexpected evaluation');
      }
      return job.promise;
    },
  });
  const a = controller.update(request);
  const b = controller.update({ ...request, values: { ...request.values, kind: 'personal' } });
  const backToA = controller.update(request);
  first.resolve({ company: { visible: true } });
  await a;
  expect(controller.getSnapshot().status).toBe('pending');
  expect(await captureRejectionMessage(controller.submit(request, () => undefined))).toContain('not ready');
  final.resolve({ company: { visible: true } });
  await backToA;
  middle.reject(new Error('obsolete B'));
  await b;
  expect(controller.getSnapshot()).toMatchObject({
    error: null,
    presentation: { company: { visible: true } },
    status: 'ready',
  });
  controller.dispose();
});

test('nested snapshots compare by content and action copies cannot change accepted values', async () => {
  const controller = createQuickJsController({ evaluate: () => Promise.resolve({}) });
  const nested = { ...request, values: { kind: 'business', company: { name: 'Acme', active: true } } };
  try {
    await controller.update(nested);
    const reordered = { ...nested, values: { company: { active: true, name: 'Acme' }, kind: 'business' } };
    await controller.submit(reordered, (values) => {
      const { company } = values;
      if (!isRecord(company)) {
        throw new Error('Expected company object');
      }
      company['name'] = 'action-local';
    });
    await controller.submit(nested, (values) => {
      expect(values).toStrictEqual({ kind: 'business', company: { name: 'Acme', active: true } });
    });
    nested.values.company.name = 'changed';
    expect(await captureRejectionMessage(controller.submit(nested, () => undefined))).toContain('changed');
  } finally {
    controller.dispose();
  }
});

test('metadata changes invalidate submission and clear old presentation before evaluation finishes', async () => {
  const latest = deferred<QuickJsPresentation>();
  let calls = 0;
  const controller = createQuickJsController({
    evaluate: () => {
      calls += 1;
      return calls === 1 ? Promise.resolve({ company: { visible: false } }) : latest.promise;
    },
  });
  const original = { ...request, fieldInfo: { company: { type: 'string', required: false } } };
  const changed = { ...request, fieldInfo: { company: { type: 'string', required: true } } };
  try {
    await controller.update(original);
    expect(await captureRejectionMessage(controller.submit(changed, () => undefined))).toContain('changed');
    const updating = controller.update(changed);
    expect(controller.getSnapshot()).toMatchObject({ status: 'pending', presentation: {} });
    latest.resolve({ company: { disabled: true } });
    await updating;
    await controller.submit(changed, () => undefined);
  } finally {
    controller.dispose();
  }
});

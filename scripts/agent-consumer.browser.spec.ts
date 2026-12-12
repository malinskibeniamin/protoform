import { expect } from '@rstest/playwright';
import type { Route } from 'playwright';
import { verifyAgentWorkbench } from './agent-workbench-journey';
import { reliabilityBaseURL } from './e2e-context';
import { test } from './e2e-test';

const sessionModule = '**/agent-workbench-session.tsx*';
const withWebMcp = test.extend({ playwright: { launchOptions: { args: ['--enable-features=WebMCP'] } } });

withWebMcp('Chromium discovers and runs only the explicitly enabled session', async ({ page }) => {
  await page.goto(`${reliabilityBaseURL}/agent.html`);
  const browserTools = (command: 'list' | 'requestApproval' = 'list') =>
    page.evaluate(async (operation) => {
      interface Tool {
        name: string;
      }
      const host: Document & {
        modelContext?: {
          getTools: () => Promise<Tool[]>;
          executeTool: (tool: Tool, input: unknown) => Promise<unknown>;
        };
      } = document;
      const context = host.modelContext;
      if (context === undefined) {
        throw new Error('Expected Chromium WebMCP support');
      }
      const list = await context.getTools();
      const act = list.find((tool) => tool.name === 'act');
      if (operation === 'requestApproval' && act !== undefined) {
        await context.executeTool(act, { steps: [{ ref: 'Approval level', action: 'setValue', args: [3] }] });
      }
      return list.map((tool) => tool.name).toSorted((left, right) => left.localeCompare(right));
    }, command);
  await expect(page.getByRole('button', { name: 'Enable WebMCP agent' })).toBeVisible();
  expect(await browserTools()).toStrictEqual([]);
  await page.getByRole('button', { name: 'Enable WebMCP agent' }).click();
  await expect(page.getByRole('status', { name: 'Agent status' })).toHaveText('WebMCP agent enabled.');
  expect(await browserTools()).toStrictEqual(['act', 'query', 'snapshot']);
  const change = browserTools('requestApproval');
  const dialog = page.getByRole('dialog', { name: 'Approve agent action' });
  await expect(dialog).toContainText('Set Approval level to 3 of 5 stars?');
  await dialog.getByRole('button', { name: 'Approve action' }).click();
  await change;
  const approval = page.getByRole('radiogroup', { name: 'Approval level' });
  await expect(approval.getByRole('radio', { name: '3 of 5 stars' })).toBeChecked();
  await page.getByRole('button', { name: 'Disable agent' }).click();
  await expect.poll(() => browserTools()).toStrictEqual([]);
});

test('cancelled activation and local sessions never register WebMCP tools', async ({ page }) => {
  await page.addInitScript(() => {
    const registrations: string[] = [];
    Reflect.set(globalThis.window, 'agentTestRegistrations', registrations);
    Object.defineProperty(document, 'modelContext', {
      configurable: true,
      value: {
        registerTool(tool: { name: string }) {
          registrations.push(tool.name);
        },
      },
    });
  });
  const download = Promise.withResolvers<Route>();
  await page.route(sessionModule, (route) => download.resolve(route), { times: 1 });
  await page.goto(`${reliabilityBaseURL}/agent.html`);
  await page.getByRole('button', { name: 'Enable WebMCP agent' }).click();
  const blocked = await download.promise;
  const status = page.getByRole('status', { name: 'Agent status' });
  try {
    await expect(status).toHaveText('Loading agent…');
    const cancel = page.getByRole('button', { name: 'Cancel activation' });
    await expect(cancel).toBeVisible();
    await expect(cancel).toBeFocused();
    await cancel.press('Enter');
    await expect(status).toHaveText('Agent access is off.');
  } finally {
    await blocked.continue();
  }
  await verifyAgentWorkbench(page);
  expect(await page.evaluate((): unknown => Reflect.get(globalThis.window, 'agentTestRegistrations'))).toStrictEqual(
    []
  );
});

test('unsupported WebMCP stays off and the local agent is still usable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(document, 'modelContext', { configurable: true, value: undefined });
  });
  await page.goto(`${reliabilityBaseURL}/agent.html`);
  await page.getByRole('button', { name: 'Enable WebMCP agent' }).click();
  await expect(page.getByRole('alert')).toContainText('WebMCP is unavailable');
  await expect(page.getByRole('radiogroup')).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Agent status' })).toHaveText('Agent access is off.');
  await page.getByRole('button', { name: 'Enable local agent' }).click();
  await expect(page.getByRole('radiogroup', { name: 'Review confidence' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the session loads only on request and a failed download leaves access off', async ({ page }) => {
  let requested = false;
  await page.route(sessionModule, (route) => {
    requested = true;
    return route.abort();
  });
  await page.goto(`${reliabilityBaseURL}/agent.html`);
  const enable = page.getByRole('button', { name: 'Enable local agent' });
  await expect(enable).toBeEnabled();
  expect(requested).toBe(false);
  await enable.click();
  await expect(page.getByRole('alert')).toContainText('Could not load the agent');
  expect(requested).toBe(true);
  await expect(page.getByRole('status', { name: 'Agent status' })).toHaveText('Agent access is off.');
  await expect(page.getByRole('radiogroup')).toHaveCount(0);
  await page.unroute(sessionModule);
  await page.reload();
  await enable.click();
  await expect(page.getByRole('radiogroup', { name: 'Review confidence' })).toBeVisible();
});

for (const failure of ['throw', 'reject']) {
  test(`a WebMCP registration failure (${failure}) rolls back the whole session`, async ({ page }) => {
    await page.addInitScript((mode) => {
      const registered: string[] = [];
      Reflect.set(globalThis.window, 'agentTestRegistrations', registered);
      Object.defineProperty(document, 'modelContext', {
        configurable: true,
        value: {
          registerTool({ name }: { name: string }, { signal }: { signal: AbortSignal }) {
            if (name === 'query') {
              if (mode === 'throw') {
                throw new TypeError('Registration failed');
              }
              return Promise.reject(new Error('Permission denied'));
            }
            registered.push(name);
            signal.addEventListener('abort', () => registered.splice(registered.indexOf(name), 1), { once: true });
            return Promise.resolve();
          },
        },
      });
    }, failure);
    await page.goto(`${reliabilityBaseURL}/agent.html`);
    await page.getByRole('button', { name: 'Enable WebMCP agent' }).click();
    await expect(page.getByRole('alert')).toContainText('Could not register all WebMCP tools');
    await expect(page.getByRole('radiogroup')).toHaveCount(0);
    expect(await page.evaluate((): unknown => Reflect.get(globalThis.window, 'agentTestRegistrations'))).toStrictEqual(
      []
    );
    await page.getByRole('button', { name: 'Enable local agent' }).click();
    await expect(page.getByRole('status', { name: 'Agent status' })).toHaveText('Local agent enabled.');
  });
}

test('installed WebMCP opt-in invokes SDK tools with policy and unregisters on disable', async ({ page }) => {
  await page.addInitScript(() => {
    const tools = new Map<string, { execute: (input: unknown) => unknown }>();
    Reflect.set(globalThis.window, 'agentTestTools', tools);
    Object.defineProperty(document, 'modelContext', {
      configurable: true,
      value: {
        async registerTool(
          tool: { name: string; execute: (input: unknown) => unknown },
          { signal }: { signal: AbortSignal }
        ) {
          await Promise.resolve();
          if (!signal.aborted) {
            tools.set(tool.name, tool);
            signal.addEventListener('abort', () => tools.delete(tool.name), { once: true });
          }
        },
      },
    });
  });
  await page.goto(`${reliabilityBaseURL}/agent.html`);
  const names = () =>
    page.evaluate(() => {
      const tools: unknown = Reflect.get(globalThis.window, 'agentTestTools');
      if (!(tools instanceof Map)) {
        throw new TypeError('Tool registry missing');
      }
      return [...tools.keys()].filter((key: unknown) => typeof key === 'string');
    });
  const call = (name: string, input: unknown) =>
    page.evaluate(
      ({ name: toolName, input: args }): unknown => {
        const tools: unknown = Reflect.get(globalThis.window, 'agentTestTools');
        const tool: unknown = tools instanceof Map ? tools.get(toolName) : undefined;
        if (!(typeof tool === 'object' && tool !== null && 'execute' in tool && typeof tool.execute === 'function')) {
          throw new Error('Tool is not registered');
        }
        const controller = new AbortController();
        Reflect.set(globalThis.window, 'agentTestController', controller);
        const result: unknown = Reflect.apply(tool.execute, tool, [args, { signal: controller.signal }]);
        return result;
      },
      { name, input }
    );
  const set = (ref: string, value: number | string) =>
    call('act', { steps: [{ ref, action: 'setValue', args: [value] }] });
  expect(await names()).toStrictEqual([]);
  await page.getByRole('button', { name: 'Enable WebMCP agent', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Agent status' })).toHaveText('WebMCP agent enabled.');
  await expect
    .poll(async () => {
      const registered = await names();
      return registered.toSorted((left, right) => left.localeCompare(right));
    })
    .toStrictEqual(['act', 'query', 'snapshot']);
  const snapshot = JSON.stringify(await call('snapshot', {}));
  expect(snapshot).toContain('Review confidence');
  expect(snapshot).toContain('[redacted]');
  expect(snapshot).not.toContain('Private score');
  expect(snapshot).not.toContain('Human project name');
  expect(await call('query', { within: 'Review confidence' })).toStrictEqual(
    expect.arrayContaining([expect.objectContaining({ label: 'Review confidence' })])
  );
  expect(await set('Human project name', 'not allowed')).toMatchObject({ ok: false });
  expect(await set('Review confidence', -1)).toMatchObject({ ok: false });
  expect(await set('Review confidence', 2.5)).toMatchObject({ ok: false });
  expect(await set('Review confidence', 6)).toMatchObject({ ok: false });
  expect(await set('Review confidence', 4)).toMatchObject({ ok: true });
  const rating = page.getByRole('radiogroup', { name: 'Review confidence', exact: true });
  await expect(rating.getByRole('radio', { name: '4 of 5 stars' })).toBeChecked();
  const approval = page.getByRole('dialog', { name: 'Approve agent action' });
  const cancelled = set('Approval level', 2);
  await expect(approval).toContainText('Set Approval level to 2 of 5 stars?');
  await page.evaluate(() => {
    const controller: unknown = Reflect.get(globalThis.window, 'agentTestController');
    if (controller instanceof AbortController) {
      controller.abort();
    }
  });
  await expect(approval).toHaveCount(0);
  expect(await cancelled).toMatchObject({ ok: false });
  const rejected = set('Approval level', 3);
  await expect(approval).toContainText('Set Approval level to 3 of 5 stars?');
  await approval.getByRole('button', { name: 'Reject action' }).click();
  expect(await rejected).toMatchObject({ ok: false });
  const approved = set('Approval level', 3);
  await approval.getByRole('button', { name: 'Approve action' }).click();
  expect(await approved).toMatchObject({ ok: true });
  const pending = set('Approval level', 4);
  await expect(approval).toContainText('Set Approval level to 4 of 5 stars?');
  await approval.getByRole('button', { name: 'Stop agent' }).click();
  const stopped = await pending;
  expect(stopped).toMatchObject({ ok: false });
  expect(stopped).not.toHaveProperty('values');
  await expect.poll(names).toStrictEqual([]);
});

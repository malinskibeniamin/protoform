import { describe, expect } from '@rstest/playwright';
import type { Route } from 'playwright';
import { verifyAgentWorkbench } from './agent-workbench-journey';
import { test as base } from './e2e.test-utils';
import { reliabilityBaseURL } from './e2e-context';

const sessionModule = '**/assets/agent-workbench-session-*.js';

interface BrowserTool {
  name: string;
}

interface BrowserModelContext extends EventTarget {
  executeTool: (tool: BrowserTool, input: unknown, options?: { signal: AbortSignal }) => Promise<string>;
  getTools: () => Promise<BrowserTool[]>;
  registerTool: (tool: BrowserTool, options?: { signal: AbortSignal }) => Promise<void>;
}

type ToolRequest = { name: string; input: unknown; controller?: AbortController } | null;

async function nativeToolRequest(request: ToolRequest) {
  const { modelContext } = document as Document & { modelContext?: BrowserModelContext };
  if (modelContext === undefined || typeof modelContext.getTools !== 'function') {
    throw new Error('Native WebMCP is unavailable in the pinned Chromium runner');
  }
  const tools = await modelContext.getTools();
  if (request === null) {
    return tools.map(({ name }) => name).toSorted((left, right) => left.localeCompare(right));
  }
  const tool = tools.find(({ name }) => name === request.name);
  if (tool === undefined) {
    throw new Error(`WebMCP tool is not registered: ${request.name}`);
  }
  const options = request.controller ? { signal: request.controller.signal } : undefined;
  const result: unknown = JSON.parse(await modelContext.executeTool(tool, request.input, options));
  return result;
}

describe('native WebMCP', () => {
  const test = base.extend({
    playwright: { launchOptions: { args: ['--enable-features=WebMCP,WebMCPTesting'] } },
  });

  test('installed SDK enhancement honors its opt-in safety boundary without registering WebMCP', async ({ page }) => {
    await page.goto(`${reliabilityBaseURL}/agent.html`);
    await verifyAgentWorkbench(page);
    expect(await page.evaluate(nativeToolRequest, null)).toStrictEqual([]);
  });

  test('cancelling a download and starting a local session never exposes browser tools', async ({ page }) => {
    const download = Promise.withResolvers<Route>();
    await page.route(sessionModule, (route) => download.resolve(route), { times: 1 });
    await page.goto(`${reliabilityBaseURL}/agent.html`);
    const changed = await page.evaluateHandle(() => {
      const { modelContext } = document as Document & { modelContext?: BrowserModelContext };
      if (!modelContext) {
        throw new Error('Native WebMCP is unavailable');
      }
      const events = { count: 0 };
      modelContext.addEventListener('toolchange', () => {
        events.count += 1;
      });
      return events;
    });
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
      await page.getByRole('button', { name: 'Enable local agent' }).click();
    } finally {
      await blocked.continue();
    }
    await expect(status).toHaveText('Local agent enabled.');
    expect(await page.evaluate(nativeToolRequest, null)).toStrictEqual([]);
    expect(await changed.jsonValue()).toStrictEqual({ count: 0 });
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

  test('a WebMCP tool name collision rolls back the session without removing host tools', async ({ page }) => {
    await page.goto(`${reliabilityBaseURL}/agent.html`);
    await page.evaluate(async () => {
      const { modelContext } = document as Document & { modelContext?: BrowserModelContext };
      if (!modelContext) {
        throw new Error('Native WebMCP is unavailable');
      }
      const existing = {
        name: 'query',
        description: 'Existing host tool',
        inputSchema: { type: 'object' },
        execute: () => 'host',
      };
      await modelContext.registerTool(existing);
    });
    await page.getByRole('button', { name: 'Enable WebMCP agent' }).click();
    await expect(page.getByRole('alert')).toContainText('Could not register all WebMCP tools');
    await expect(page.getByRole('radiogroup')).toHaveCount(0);
    expect(await page.evaluate(nativeToolRequest, null)).toStrictEqual(['query']);
    await page.getByRole('button', { name: 'Enable local agent' }).click();
    await expect(page.getByRole('status', { name: 'Agent status' })).toHaveText('Local agent enabled.');
  });

  test('installed WebMCP opt-in invokes SDK tools with policy and unregisters on disable', async ({ page }) => {
    await page.goto(`${reliabilityBaseURL}/agent.html`);
    const names = () => page.evaluate(nativeToolRequest, null);
    const call = (name: string, input: unknown) => page.evaluate(nativeToolRequest, { name, input });
    const set = (ref: string, value: number | string) =>
      call('act', { steps: [{ ref, action: 'setValue', args: [value] }] });
    expect(await names()).toStrictEqual([]);
    await page.getByRole('button', { name: 'Enable WebMCP agent', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Agent status' })).toHaveText('WebMCP agent enabled.');
    await expect.poll(names).toStrictEqual(['act', 'query', 'snapshot']);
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
    const controller = await page.evaluateHandle(() => new AbortController());
    const cancelled = page.evaluate(nativeToolRequest, {
      name: 'act',
      input: { steps: [{ ref: 'Approval level', action: 'setValue', args: [2] }] },
      controller,
    });
    await expect(approval).toContainText('Set Approval level to 2 of 5 stars?');
    await Promise.all([
      expect(cancelled).rejects.toThrow('AbortError'),
      controller.evaluate((caller) => caller.abort()),
    ]);
    await expect(approval).toHaveCount(0);
    const rejected = set('Approval level', 3);
    await expect(approval).toContainText('Set Approval level to 3 of 5 stars?');
    await approval.getByRole('button', { name: 'Reject action' }).click();
    expect(await rejected).toMatchObject({ ok: false });
    const approved = set('Approval level', 3);
    await approval.getByRole('button', { name: 'Approve action' }).click();
    expect(await approved).toMatchObject({ ok: true });
    const level = page.getByRole('radiogroup', { name: 'Approval level', exact: true });
    await expect(level.getByRole('radio', { name: '3 of 5 stars' })).toBeChecked();
    const pending = set('Approval level', 4);
    await expect(approval).toContainText('Set Approval level to 4 of 5 stars?');
    await approval.getByRole('button', { name: 'Stop agent' }).click();
    const stopped = await pending;
    expect(stopped).toMatchObject({ ok: false });
    expect(stopped).not.toHaveProperty('values');
    await expect.poll(names).toStrictEqual([]);
    await page.getByRole('button', { name: 'Enable WebMCP agent', exact: true }).click();
    await expect.poll(names).toStrictEqual(['act', 'query', 'snapshot']);
    await page.getByRole('button', { name: 'Disable agent', exact: true }).click();
    await expect.poll(names).toStrictEqual([]);
  });
});

describe('without browser support', () => {
  const test = base.extend({
    playwright: { launchOptions: { args: ['--disable-features=WebMCP,WebMCPTesting'] } },
  });

  test('unsupported WebMCP stays off and the local agent is still usable', async ({ page }) => {
    await page.goto(`${reliabilityBaseURL}/agent.html`);
    await page.getByRole('button', { name: 'Enable WebMCP agent' }).click();
    await expect(page.getByRole('alert')).toContainText('WebMCP is unavailable');
    await expect(page.getByRole('radiogroup')).toHaveCount(0);
    await expect(page.getByRole('status', { name: 'Agent status' })).toHaveText('Agent access is off.');
    await page.getByRole('button', { name: 'Enable local agent' }).click();
    await expect(page.getByRole('radiogroup', { name: 'Review confidence' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

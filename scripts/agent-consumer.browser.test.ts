import { expect } from '@rstest/playwright';
import { verifyAgentWorkbench } from './agent-workbench-journey';
import { test as base } from './e2e.test-utils';
import { reliabilityBaseURL } from './e2e-context';

const test = base.extend({
  playwright: { launchOptions: { args: ['--enable-features=WebMCP,WebMCPTesting'] } },
});

interface BrowserTool {
  name: string;
}

interface BrowserModelContext {
  executeTool: (tool: BrowserTool, input: unknown) => Promise<string>;
  getTools: () => Promise<BrowserTool[]>;
}

type ToolRequest = { name: string; input: unknown } | null;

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
  const result: unknown = JSON.parse(await modelContext.executeTool(tool, request.input));
  return result;
}

test('installed SDK enhancement honors its opt-in safety boundary without registering WebMCP', async ({ page }) => {
  await page.goto(`${reliabilityBaseURL}/agent.html`);
  await verifyAgentWorkbench(page);
  expect(await page.evaluate(nativeToolRequest, null)).toStrictEqual([]);
});

test('installed WebMCP opt-in invokes SDK tools with policy and unregisters on disable', async ({ page }) => {
  await page.goto(`${reliabilityBaseURL}/agent.html`);
  const names = () => page.evaluate(nativeToolRequest, null);
  const call = (name: string, input: unknown) => page.evaluate(nativeToolRequest, { name, input });
  const set = (ref: string, value: number | string) =>
    call('act', { steps: [{ ref, action: 'setValue', args: [value] }] });
  expect(await names()).toStrictEqual([]);
  await page.getByRole('button', { name: 'Enable WebMCP agent', exact: true }).click();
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
  expect(await set('Review confidence', 4)).toMatchObject({ ok: true });
  const rating = page.getByRole('radiogroup', { name: 'Review confidence', exact: true });
  await expect(rating.getByRole('radio', { name: '4 of 5 stars' })).toBeChecked();
  const approval = page.getByRole('dialog', { name: 'Approve agent action' });
  const rejected = set('Approval level', 3);
  await approval.getByRole('button', { name: 'Reject action' }).click();
  expect(await rejected).toMatchObject({ ok: false });
  const approved = set('Approval level', 3);
  await approval.getByRole('button', { name: 'Approve action' }).click();
  expect(await approved).toMatchObject({ ok: true });
  const pending = set('Approval level', 4);
  await approval.getByRole('button', { name: 'Stop agent' }).click();
  expect(await pending).toMatchObject({ ok: false });
  await expect.poll(names).toStrictEqual([]);
});

import { render } from '@rstest/browser-react';
import { expect, test } from '@rstest/core';
import { StrictMode } from 'react';
import { AgentWorkbenchSession, type BrowserTools } from './agent-workbench-session';

test('a synchronous host refusal revokes every accepted tool before reporting failure', async () => {
  const { promise: stopped, resolve: handleStop } = Promise.withResolvers<string | undefined>();
  const registrations = new Map<string, AbortSignal>();
  const browser: BrowserTools = {
    registerTool({ name }, { signal }) {
      if (name === 'query') {
        throw new Error('Query access denied');
      }
      registrations.set(name, signal);
    },
  };
  await render(
    <StrictMode>
      <AgentWorkbenchSession browser={browser} onStop={handleStop} />
    </StrictMode>
  );
  expect(await stopped).toContain('Could not register all WebMCP tools');
  expect(registrations.get('act')?.aborted).toBe(true);
  expect(registrations.get('snapshot')?.aborted).toBe(true);
});

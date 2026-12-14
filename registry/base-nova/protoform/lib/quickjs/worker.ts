import { evaluateQuickJs } from './evaluator';

globalThis.addEventListener('message', async (event: MessageEvent<unknown>) => {
  try {
    const presentation = await evaluateQuickJs(event.data);
    globalThis.postMessage({ ok: true, presentation }, { transfer: [] });
  } catch {
    globalThis.postMessage({ ok: false }, { transfer: [] });
  }
});

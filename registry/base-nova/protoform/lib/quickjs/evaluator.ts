import RELEASE_SYNC from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant, newVariant, Scope } from 'quickjs-emscripten-core';
import { isRecord, parseQuickJsPresentation, parseQuickJsRequest, QUICKJS_TEXT_LIMIT } from './contract';
import { createQuickJsContext } from './runtime';

export async function evaluateQuickJs(request: unknown) {
  const { source, values, fields, fieldInfo } = parseQuickJsRequest(request);
  const input = JSON.stringify(values);
  if (source.length > QUICKJS_TEXT_LIMIT || input.length > QUICKJS_TEXT_LIMIT) {
    throw new Error('Input too large');
  }
  const program = `"use strict"; (() => {
      const stringify = JSON.stringify.bind(JSON);
      const freeze = value => {
        if (value !== null && typeof value === "object") {
          for (const child of Object.values(value)) freeze(child);
          Object.freeze(value);
        }
        return value;
      };
      const form = freeze(JSON.parse(${JSON.stringify(input)}));
      const fields = freeze(JSON.parse(${JSON.stringify(JSON.stringify(fieldInfo ?? {}))}));
      const evaluate = (${source}\n);
      return stringify(evaluate(form, fields));
    })()`;
  const QuickJS = await newQuickJSWASMModuleFromVariant(
    newVariant(RELEASE_SYNC, { wasmMemory: new WebAssembly.Memory({ initial: 256, maximum: 512 }) })
  );
  return Scope.withScope((scope) => {
    const context = createQuickJsContext(scope, QuickJS.newRuntime());
    const result = context.evalCode(program, 'form-rule.js');
    if (result.error) {
      result.error.dispose();
      throw new Error('Script failed, exceeded resources, or is incomplete');
    }
    let text: string;
    try {
      if (context.typeof(result.value) !== 'string') {
        throw new Error('Expected JSON output');
      }
      text = context.getString(result.value);
    } finally {
      result.value.dispose();
    }
    if (text.length > QUICKJS_TEXT_LIMIT) {
      throw new Error('Output too large');
    }
    const output: unknown = JSON.parse(text);
    if (!isRecord(output) || Object.keys(output).length !== 1 || !isRecord(output['fields'])) {
      throw new Error('Expected only a fields object');
    }
    return parseQuickJsPresentation(output['fields'], fields);
  });
}

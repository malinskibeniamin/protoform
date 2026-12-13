import { describe, expect, test } from '@rstest/core';
import { render, screen } from '@testing-library/react';

import type { AutoFormDiagnostic } from './configuration';
import { AutoForm } from './index';
import { createMockProvider } from './index.test-utils';

describe('autoForm diagnostic callback', () => {
  test('delivers configuration diagnostics and schema resolution causes without a logging dependency', async () => {
    const { promise: configurationDiagnostic, resolve: handleConfigurationDiagnostic } =
      Promise.withResolvers<AutoFormDiagnostic>();
    const schemaDiagnostic = Promise.withResolvers<AutoFormDiagnostic>();
    const renderDiagnostic = Promise.withResolvers<AutoFormDiagnostic>();
    function handleSchemaDiagnostic(diagnostic: AutoFormDiagnostic) {
      if (diagnostic.code === 'unsupported-schema') {
        schemaDiagnostic.resolve(diagnostic);
      } else if (diagnostic.code === 'render-error') {
        renderDiagnostic.resolve(diagnostic);
      }
    }
    const schema = createMockProvider([
      {
        fieldConfig: { customData: { dataProvider: 'regions' } },
        key: 'region',
        required: false,
        type: 'string',
      },
    ]);
    const brokenSchema = {
      getDefaultValues: () => ({}),
      parseSchema: () => {
        throw new TypeError('Unsupported schema shape.');
      },
      validateSchema: () => ({ data: {}, success: true as const }),
    };

    render(<AutoForm onDiagnostic={handleConfigurationDiagnostic} schema={schema} />);
    expect(await configurationDiagnostic).toMatchObject({
      code: 'missing-data-provider',
      fieldPath: 'region',
      severity: 'error',
    });

    render(<AutoForm onDiagnostic={handleSchemaDiagnostic} schema={brokenSchema} />);
    expect(await schemaDiagnostic.promise).toMatchObject({
      cause: expect.any(TypeError) as unknown,
      code: 'unsupported-schema',
      fieldPath: '$',
      severity: 'error',
    });
    expect(await renderDiagnostic.promise).toMatchObject({
      cause: expect.any(TypeError) as unknown,
      code: 'render-error',
      fieldPath: '$',
      severity: 'error',
    });
    expect(screen.getByText(/autoform failed to render/iu)).toBeVisible();
  });
});

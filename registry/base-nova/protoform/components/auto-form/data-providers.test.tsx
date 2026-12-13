import { describe, expect, rs, test } from '@rstest/core';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

import type { DataProviderProps, DataProviderRequest } from './data-providers';
import { AutoForm } from './index';
import { createMockProvider, observeCallback } from './index.test-utils';

const ReplaySignalContext = React.createContext<((signal: AbortSignal) => void) | null>(null);

function useReplayRegions({ signal }: DataProviderRequest) {
  const trackSignal = React.useContext(ReplaySignalContext);
  React.useEffect(() => {
    if (signal) {
      trackSignal?.(signal);
    }
  }, [signal, trackSignal]);
  return { options: [{ label: 'Europe', value: 'eu' }] };
}

const componentProviderRequests: DataProviderRequest[] = [];

function RegionsProvider({ children, request }: DataProviderProps) {
  componentProviderRequests.push(request);
  return children({ options: [{ label: 'Europe', value: 'eu' }] });
}

function useStatefulRegions() {
  React.useId();
  return { options: [{ label: 'Europe', value: 'eu' }] };
}

function useStaticRegions() {
  return { options: [{ label: 'Asia', value: 'asia' }] };
}

function useMethods() {
  React.useId();
  return { options: [{ label: 'GET', value: 'get' }] };
}

function useFailingMethods() {
  return { error: new Error('Service unavailable'), options: [] };
}

function EmptyRegionsProvider({ children }: DataProviderProps) {
  return children({ emptyState: <a href="/regions/new">Create a region</a>, options: [] });
}

describe('autoForm data providers v2', () => {
  test('keeps provider-ranked matches whose labels do not contain the typed query', async () => {
    const user = userEvent.setup();
    const onSubmit = rs.fn();
    const onSubmitSignal = observeCallback(onSubmit);
    const schema = createMockProvider([
      { key: 'region', type: 'string', required: false, fieldConfig: { customData: { dataProvider: 'regions' } } },
    ]);
    render(
      <AutoForm
        dataProviders={{
          regions: ({ query }) => ({
            options: query === 'polska' ? [{ label: 'Poland', value: 'PL' }] : [],
          }),
        }}
        onSubmit={onSubmitSignal.handleCall}
        schema={schema}
        withSubmit
      />
    );
    await user.click(screen.getByRole('combobox', { name: /Region/u }));
    await user.paste('polska');
    await screen.findByRole('option', { name: 'Poland' });
    await user.keyboard('{Enter}');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await onSubmitSignal.after(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toStrictEqual({ region: 'PL' });
  });

  test('provides a live signal after StrictMode effect replay and cancels it on unmount', async () => {
    const replayed = Promise.withResolvers<AbortSignal>();
    let initialSignal: AbortSignal | undefined;
    function trackSignal(signal: AbortSignal) {
      if (initialSignal?.aborted && initialSignal !== signal && !signal.aborted) {
        replayed.resolve(signal);
      }
      if (initialSignal === undefined) {
        initialSignal = signal;
      }
    }
    const schema = createMockProvider([
      { key: 'region', type: 'string', required: false, fieldConfig: { customData: { dataProvider: 'regions' } } },
    ]);
    const view = render(
      <React.StrictMode>
        <ReplaySignalContext value={trackSignal}>
          <AutoForm dataProviders={{ regions: useReplayRegions }} schema={schema} />
        </ReplaySignalContext>
      </React.StrictMode>
    );
    const liveSignal = await replayed.promise;
    expect(liveSignal.aborted).toBe(false);
    view.unmount();
    expect(liveSignal.aborted).toBe(true);
  });

  test('supplies search, cursor, dependencies, selected values, cancellation, and stale-selection policy', async () => {
    const user = userEvent.setup();
    const requests: DataProviderRequest[] = [];
    const dependenciesUpdated = Promise.withResolvers<DataProviderRequest>();
    const schema = createMockProvider(
      [
        { key: 'project', required: true, type: 'string' },
        {
          fieldConfig: { customData: { dataProvider: 'regions' } },
          key: 'region',
          required: true,
          type: 'string',
        },
      ],
      { project: 'project-a', region: 'retired-region' }
    );

    const view = render(
      <AutoForm
        dataProviders={{
          regions: {
            dependencies: ['project'],
            staleSelection: 'error',
            useProvider: (request) => {
              requests.push(request);
              if (request.dependencyValues?.['project'] === 'project-b') {
                dependenciesUpdated.resolve(request);
              }
              if (request.cursor) {
                return {
                  options: [{ label: 'Eurasia', value: 'eurasia' }],
                };
              }
              return {
                nextCursor: 'page-2',
                options: [{ label: 'Europe', value: 'eu' }],
              };
            },
          },
        }}
        formatMessage={(code, _params, fallback) =>
          code === 'auto_form.select.stale' ? 'Selection unavailable' : fallback
        }
        schema={schema}
      />
    );

    expect(requests.at(-1)).toMatchObject({
      cursor: undefined,
      dependencyValues: { project: 'project-a' },
      fieldPath: 'region',
      query: '',
      selectedValues: ['retired-region'],
    });
    const initialSignal = requests.at(-1)?.signal;
    expect(screen.queryByRole('alert')).toBeNull();

    await user.clear(screen.getByRole('textbox', { name: /Project/u }));
    await user.paste('project-b');
    const { dependencyValues } = await dependenciesUpdated.promise;
    expect(dependencyValues).toStrictEqual({ project: 'project-b' });
    expect(initialSignal?.aborted).toBe(true);

    await user.clear(screen.getByRole('combobox', { name: /Region/u }));
    await user.paste('eur');
    expect(requests.at(-1)).toMatchObject({ query: 'eur' });

    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    expect(requests.at(-1)).toMatchObject({ cursor: 'page-2', query: 'eur' });
    await user.click(screen.getByRole('combobox', { name: /Region/u }));
    expect(screen.getByText('Europe')).toBeVisible();
    expect(screen.getByText('Eurasia')).toBeVisible();

    const activeSignal = requests.at(-1)?.signal;
    expect(activeSignal?.aborted).toBe(false);
    view.unmount();
    expect(activeSignal?.aborted).toBe(true);
  });

  test('keeps a selected value present in the first page and clears optional numeric values without coercing them to zero', async () => {
    const user = userEvent.setup();
    const onSubmit = rs.fn();
    const onSubmitSignal = observeCallback(onSubmit);
    const schema = createMockProvider(
      [
        {
          fieldConfig: { customData: { dataProvider: 'regions' } },
          key: 'regionId',
          required: false,
          type: 'number',
        },
      ],
      { regionId: 7 }
    );

    render(
      <AutoForm
        dataProviders={{ regions: () => ({ options: [{ label: 'Europe', value: '7' }] }) }}
        onSubmit={onSubmitSignal.handleCall}
        schema={schema}
        withSubmit
      />
    );

    await user.click(screen.getByRole('button', { name: 'Clear selection' }));
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await onSubmitSignal.after(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ regionId: undefined });

    cleanup();
    const onSubmitKept = rs.fn();
    const onSubmitKeptSignal = observeCallback(onSubmitKept);
    const schemaKept = createMockProvider(
      [
        {
          fieldConfig: { customData: { dataProvider: 'regions' } },
          key: 'region',
          required: true,
          type: 'string',
        },
      ],
      { region: 'eu' }
    );

    render(
      <AutoForm
        dataProviders={{
          regions: {
            staleSelection: 'clear',
            useProvider: () => ({ options: [{ label: 'Europe', value: 'eu' }] }),
          },
        }}
        onSubmit={onSubmitKeptSignal.handleCall}
        schema={schemaKept}
        withSubmit
      />
    );

    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await onSubmitKeptSignal.after(1);
    expect(onSubmitKept).toHaveBeenCalledTimes(1);
    expect(onSubmitKept.mock.calls[0]?.[0]).toMatchObject({ region: 'eu' });
  });

  test('aborts a repeated-field provider when a dependency changes', async () => {
    const user = userEvent.setup();
    const requests: DataProviderRequest[] = [];
    const dependenciesUpdated = Promise.withResolvers<DataProviderRequest>();
    const schema = createMockProvider(
      [
        { key: 'project', required: true, type: 'string' },
        {
          key: 'methods',
          required: false,
          schema: [
            {
              fieldConfig: { customData: { dataProvider: 'methods' } },
              key: 'value',
              required: true,
              type: 'string',
            },
          ],
          type: 'array',
        },
      ],
      { methods: ['get'], project: 'project-a' }
    );

    render(
      <AutoForm
        dataProviders={{
          methods: {
            dependencies: ['project'],
            useProvider: (request) => {
              requests.push(request);
              if (request.dependencyValues?.['project'] === 'project-b') {
                dependenciesUpdated.resolve(request);
              }
              return { options: [{ label: 'GET', value: 'get' }] };
            },
          },
        }}
        schema={schema}
      />
    );

    const initialSignal = requests.at(-1)?.signal;
    await user.clear(screen.getByRole('textbox', { name: /Project/u }));
    await user.paste('project-b');
    const { dependencyValues } = await dependenciesUpdated.promise;
    expect(dependencyValues).toStrictEqual({ project: 'project-b' });
    expect(initialSignal?.aborted).toBe(true);
  });

  test('renders options from a component provider', async () => {
    const user = userEvent.setup();
    const schema = createMockProvider(
      [{ fieldConfig: { customData: { dataProvider: 'regions' } }, key: 'region', required: true, type: 'string' }],
      {}
    );

    render(<AutoForm dataProviders={{ regions: { component: RegionsProvider } }} schema={schema} />);

    expect(componentProviderRequests.at(-1)).toMatchObject({ fieldPath: 'region', query: '' });
    await user.click(screen.getByRole('combobox', { name: /Region/u }));
    expect(screen.getByText('Europe')).toBeVisible();
  });

  test('replaces a select provider with one that calls different hooks', async () => {
    const user = userEvent.setup();
    const schema = createMockProvider(
      [{ fieldConfig: { customData: { dataProvider: 'regions' } }, key: 'region', required: true, type: 'string' }],
      {}
    );
    const view = render(<AutoForm dataProviders={{ regions: useStatefulRegions }} schema={schema} />);
    view.rerender(<AutoForm dataProviders={{ regions: useStaticRegions }} schema={schema} />);

    await user.click(screen.getByRole('combobox', { name: /Region/u }));
    expect(screen.getByText('Asia')).toBeVisible();
  });

  test('renders a multi-select provider registered after the first render', async () => {
    const user = userEvent.setup();
    const schema = createMockProvider(
      [
        {
          key: 'methods',
          required: false,
          schema: [
            { fieldConfig: { customData: { dataProvider: 'methods' } }, key: 'value', required: true, type: 'string' },
          ],
          type: 'array',
        },
      ],
      { methods: [] }
    );
    const view = render(<AutoForm dataProviders={{}} schema={schema} />);
    view.rerender(<AutoForm dataProviders={{ methods: useMethods }} schema={schema} />);

    await user.click(screen.getByRole('button', { name: 'Multi-select trigger' }));
    expect(screen.getByText('GET')).toBeVisible();
  });

  test('keeps multi-select values and reports the failure when the provider errors', async () => {
    const user = userEvent.setup();
    const onSubmit = rs.fn();
    const onSubmitSignal = observeCallback(onSubmit);
    const schema = createMockProvider(
      [
        {
          key: 'methods',
          required: false,
          schema: [
            { fieldConfig: { customData: { dataProvider: 'methods' } }, key: 'value', required: true, type: 'string' },
          ],
          type: 'array',
        },
      ],
      { methods: ['get'] }
    );

    render(
      <AutoForm
        dataProviders={{
          methods: { staleSelection: 'clear', useProvider: useFailingMethods },
        }}
        onSubmit={onSubmitSignal.handleCall}
        schema={schema}
        withSubmit
      />
    );

    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await onSubmitSignal.after(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ methods: ['get'] });
    expect(screen.getByRole('alert')).toHaveTextContent('Failed to load options');
    expect(screen.getByRole('button', { name: 'Multi-select trigger' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('get')).toBeVisible();
  });

  test("renders the provider's empty state when it returns no options", async () => {
    const user = userEvent.setup();
    const schema = createMockProvider(
      [{ fieldConfig: { customData: { dataProvider: 'regions' } }, key: 'region', required: true, type: 'string' }],
      {}
    );

    render(<AutoForm dataProviders={{ regions: { component: EmptyRegionsProvider } }} schema={schema} />);

    await user.click(screen.getByRole('combobox', { name: /Region/u }));
    expect(await screen.findByRole('link', { name: 'Create a region' })).toBeVisible();
    expect(screen.queryByText('No options found.')).toBeNull();
  });

  test("puts the control test id on the provider select's input", () => {
    const schema = createMockProvider(
      [{ fieldConfig: { customData: { dataProvider: 'regions' } }, key: 'region', required: true, type: 'string' }],
      {}
    );

    render(<AutoForm dataProviders={{ regions: { component: RegionsProvider } }} schema={schema} testId="deploy" />);

    expect(screen.getByTestId('deploy-field-region-control')).toBe(screen.getByRole('combobox', { name: /Region/u }));
  });

  test("renders the provider's empty state in a multi-select with no options", async () => {
    const user = userEvent.setup();
    const schema = createMockProvider(
      [
        {
          key: 'methods',
          required: false,
          schema: [
            { fieldConfig: { customData: { dataProvider: 'methods' } }, key: 'value', required: true, type: 'string' },
          ],
          type: 'array',
        },
      ],
      { methods: [] }
    );

    render(<AutoForm dataProviders={{ methods: { component: EmptyRegionsProvider } }} schema={schema} />);

    await user.click(screen.getByRole('button', { name: 'Multi-select trigger' }));
    expect(await screen.findByRole('link', { name: 'Create a region' })).toBeVisible();
    expect(screen.queryByText('No items found')).toBeNull();
  });
});

test('multi-select preserves incomplete selections and clears only missing values after the last page', async () => {
  const user = userEvent.setup();
  const pagedRequests: DataProviderRequest[] = [];
  const selectionUpdated = Promise.withResolvers<DataProviderRequest>();
  function pagedMethodsProvider(request: DataProviderRequest) {
    pagedRequests.push(request);
    if (!request.selectedValues.includes('retired')) {
      selectionUpdated.resolve(request);
    }
    return request.cursor !== undefined && request.cursor !== ''
      ? { options: [{ label: 'POST', value: 'post' }] }
      : { options: [{ label: 'GET', value: 'get' }], nextCursor: 'page-2' };
  }
  const onSubmit = rs.fn();
  const onSubmitSignal = observeCallback(onSubmit);
  render(
    <AutoForm
      dataProviders={{ methods: { useProvider: pagedMethodsProvider, staleSelection: 'clear' } }}
      onSubmit={onSubmitSignal.handleCall}
      schema={createMockProvider(
        [
          {
            key: 'methods',
            type: 'array',
            required: false,
            schema: [
              {
                key: 'value',
                type: 'string',
                required: false,
                fieldConfig: { customData: { dataProvider: 'methods' } },
              },
            ],
          },
        ],
        { methods: ['get', 'post', 'retired'] }
      )}
      withSubmit
    />
  );
  await user.click(screen.getByRole('button', { name: 'Submit' }));
  await onSubmitSignal.after(1);
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ methods: ['get', 'post', 'retired'] });
  await user.click(screen.getByRole('button', { name: 'Load more' }));
  expect(pagedRequests.at(-1)?.cursor).toBe('page-2');
  const { selectedValues } = await selectionUpdated.promise;
  expect(selectedValues).toStrictEqual(['get', 'post']);
  await user.click(screen.getByRole('button', { name: 'Submit' }));
  await onSubmitSignal.after(2);
  expect(onSubmit).toHaveBeenCalledTimes(2);
  expect(onSubmit.mock.calls[1]?.[0]).toMatchObject({ methods: ['get', 'post'] });
  await user.click(screen.getByRole('button', { name: 'Multi-select trigger' }));
  expect(screen.getByRole('option', { name: 'GET' })).toBeVisible();
  expect(screen.getByRole('option', { name: 'POST' })).toBeVisible();
  await user.type(screen.getByPlaceholderText('Search…'), 'post');
  expect(pagedRequests.at(-1)).toMatchObject({ query: 'post', cursor: undefined, selectedValues: ['get', 'post'] });
});

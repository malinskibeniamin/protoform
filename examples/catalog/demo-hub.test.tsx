import { beforeEach, describe, expect, test } from '@rstest/core';
import { fireEvent, render, screen } from '@testing-library/react';

import { DemoHub } from './demo-hub';

const autoFormSource = /AutoForm/u;
const demoSchemaSource = /getDemoSchema/u;

describe('demoHub', () => {
  beforeEach(() => {
    globalThis.window.history.replaceState(null, '', '/docs/protobuf-examples');
  });

  test('opens a directly linked demo and keeps selection in the URL', async () => {
    globalThis.window.history.replaceState(null, '', '/docs/protobuf-examples#protobuf-oneof');

    render(<DemoHub category="protobuf" />);

    expect(screen.getByRole('heading', { name: 'Oneof branch selection' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading selected demo' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('combobox', { name: 'Choose a demo' }));
    const option = await screen.findByRole('option', {
      name: 'Protobuf maps',
    });
    fireEvent.pointerEnter(option, { pointerType: 'touch' });
    fireEvent.pointerDown(option, { pointerType: 'touch' });
    fireEvent.click(option);

    expect(globalThis.window.location.hash).toBe('#protobuf-maps');
    expect(screen.getByRole('heading', { name: 'Protobuf maps' })).toBeInTheDocument();
    expect(await screen.findByRole('group', { name: 'Bool Keys' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Loading selected demo' })).not.toBeInTheDocument();
  });

  test('keeps the selected demo source available without a wrapper page', async () => {
    globalThis.window.history.replaceState(null, '', '/docs/cel-examples#cel-safe-evaluation');

    render(<DemoHub category="cel" />);

    fireEvent.click(screen.getByRole('tab', { name: 'Code' }));

    expect(await screen.findByText(demoSchemaSource, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText(autoFormSource)).toBeInTheDocument();
  });
});

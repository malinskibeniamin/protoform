import { createProtoFormSchema } from './form-schema';
import { protoFormValuesToPayload } from './provider';
import { createPerformanceDescriptor } from './provider.performance.fixture';

declare const { expect, test }: typeof import('bun:test');

test.each([
  { fields: 50, conversion: 50, validation: 100 },
  { fields: 200, conversion: 100, validation: 250 },
  { fields: 500, conversion: 250, validation: 750 },
])('validates and serializes a $fields-field form within its submission budget', async (budget) => {
  const descriptor = createPerformanceDescriptor(budget.fields);
  const values = Object.fromEntries(
    Array.from({ length: budget.fields }, (_, index) => [`field${index + 1}`, `value-${index + 1}`])
  );
  const start = performance.now();
  const validation = await createProtoFormSchema(descriptor)['~standard'].validate(values);
  const validationMs = performance.now() - start;
  expect(validation.issues).toBeUndefined();
  expect(validationMs).toBeLessThan(budget.validation);

  const updated = { ...values, field1: 'updated' };
  const conversionStart = performance.now();
  const payload = protoFormValuesToPayload(descriptor, { ...updated, clientOnly: true });
  const conversionMs = performance.now() - conversionStart;
  expect(payload).toStrictEqual(updated);
  expect(conversionMs).toBeLessThan(budget.conversion);
});

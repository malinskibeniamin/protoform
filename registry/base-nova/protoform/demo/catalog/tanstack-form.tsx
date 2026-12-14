'use client';

import { useId, useState } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { formatSubmittedValue } from '@/registry/base-nova/protoform/demo/runtime/format-submitted-value';
import { EmailContractSchema } from '@/registry/base-nova/protoform/demo/runtime/gen/protoform/conformance/v1/conformance_pb';
import { useProtoForm } from '@/registry/base-nova/protoform/hooks/use-proto-form-tanstack';

function errorMessage(error: unknown) {
  if (typeof error === 'string') {
    return error;
  }
  const message: unknown = error !== null && typeof error === 'object' ? Reflect.get(error, 'message') : undefined;
  return typeof message === 'string' ? message : undefined;
}

export const client = 'only';

export function TanstackFormDemo() {
  const emailId = useId();
  const [submittedValue, setSubmittedValue] = useState<string>();
  const [submissionError, setSubmissionError] = useState<string>();
  const form = useProtoForm(EmailContractSchema, {
    defaultValues: { email: '' },
    onSubmit: ({ value }) => {
      setSubmittedValue(formatSubmittedValue(form.createMessage(value)));
    },
  });

  return (
    <div className="space-y-6">
      <Badge variant="primary-inverted">TanStack Form interop</Badge>
      <form
        className="space-y-6"
        onSubmit={async (event) => {
          event.preventDefault();
          event.stopPropagation();
          setSubmittedValue(undefined);
          setSubmissionError(undefined);
          try {
            await form.handleSubmit();
          } catch (error) {
            const message = errorMessage(error);
            setSubmissionError(message !== undefined && message !== '' ? message : 'Submission failed. Try again.');
          }
        }}
      >
        <form.Field name="email">
          {(field) => {
            const messages = field.state.meta.errors
              .map(errorMessage)
              .filter((message): message is string => Boolean(message));
            const invalid = messages.length > 0;
            return (
              <Field data-invalid={invalid}>
                <FieldLabel htmlFor={emailId} required>
                  Email
                </FieldLabel>
                <Input
                  aria-invalid={invalid || undefined}
                  id={emailId}
                  name={field.name}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  placeholder="ada@example.com"
                  type="email"
                  value={field.state.value}
                />
                <FieldError>{messages.join('\n')}</FieldError>
              </Field>
            );
          }}
        </form.Field>
        <Button type="submit">Validate with TanStack Form</Button>
      </form>
      {submissionError ? (
        <Alert role="alert" variant="destructive">
          <AlertTitle>Submission failed</AlertTitle>
          <AlertDescription>{submissionError}</AlertDescription>
        </Alert>
      ) : null}
      {submittedValue ? (
        <Alert role="status" variant="success">
          <AlertTitle>Submitted protobuf value</AlertTitle>
          <AlertDescription>
            <pre className="text-xs whitespace-pre-wrap">{submittedValue}</pre>
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

export default TanstackFormDemo;

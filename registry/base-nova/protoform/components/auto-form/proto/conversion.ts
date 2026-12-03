import type { DescMessage, MessageShape } from '@bufbuild/protobuf';
import { isMessage } from '@bufbuild/protobuf';
import { getFieldHints } from '@/registry/base-nova/protoform/lib/core/field-model';

import type { ParsedField } from '@/registry/base-nova/protoform/lib/form-types';
import type { ProtoMapFormEntry } from '@/registry/base-nova/protoform/lib/protobuf-provider';
import { protoToFormValues } from '@/registry/base-nova/protoform/lib/protobuf-provider/provider';

export {
  protoFormValuesToPayload,
  protoPayloadToFormValues,
  protoToFormValues,
} from '@/registry/base-nova/protoform/lib/protobuf-provider/provider';

export function getProtoJsonSchema(field: ParsedField): Record<string, unknown> {
  const hints = getFieldHints(field);

  switch (hints?.jsonKind) {
    case 'listValue':
      return { type: 'array' };
    case 'any':
      return {
        properties: {
          typeUrl: { title: 'Type URL', type: 'string' },
          valueBase64: { title: 'Base64 Payload', type: 'string' },
        },
        type: 'object',
      };
    default:
      return { type: 'object' };
  }
}

export function isProtoMapEntries(value: unknown): value is ProtoMapFormEntry[] {
  return Array.isArray(value);
}

export function resolveProtoSourceMessage<Desc extends DescMessage>(
  desc: Desc,
  ...candidates: unknown[]
): MessageShape<Desc> | undefined {
  return candidates.find((candidate): candidate is MessageShape<Desc> => isMessage(candidate, desc));
}

export function normalizeProtoInitialValues(
  desc: DescMessage,
  values?: Partial<Record<string, unknown>>
): Record<string, unknown> | undefined {
  if (!values) {
    return;
  }

  if (isMessage(values, desc)) {
    return protoToFormValues(desc, values);
  }

  return values;
}

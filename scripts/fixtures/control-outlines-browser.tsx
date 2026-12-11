import type { ReactNode } from 'react';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Checkbox } from '@/components/ui/checkbox';
import { Choicebox, ChoiceboxItem, ChoiceboxItemHeader, ChoiceboxItemTitle } from '@/components/ui/choicebox';
import { Combobox, ComboboxChips, ComboboxChipsInput, ComboboxInput } from '@/components/ui/combobox';
import { CopyButton } from '@/components/ui/copy-button';
import { Input, InputEnd, InputStart } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupTextarea } from '@/components/ui/input-group';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { MultiSelect, MultiSelectTrigger, MultiSelectValue } from '@/components/ui/multi-select';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';

function Case({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className="grid min-w-0 gap-3 p-3" data-testid={name}>
      <h2>{name}</h2>
      {children}
    </section>
  );
}

function App() {
  const [invalid, setInvalid] = useState(false);
  return (
    <main className="mx-auto grid max-w-xl gap-4 p-6">
      <h1>Control outline regression fixture</h1>
      <Button onClick={() => setInvalid(invalid !== true)} type="button">
        {invalid === true ? 'Clear errors' : 'Show errors'}
      </Button>
      <Case name="input">
        <Input aria-invalid={invalid} aria-label="Contact name" />
      </Case>
      <Case name="file">
        <Input aria-invalid={invalid} aria-label="File" type="file" />
      </Case>
      <Case name="password">
        <Input aria-invalid={invalid} aria-label="Password" type="password" />
      </Case>
      <Case name="number">
        <Input aria-invalid={invalid} aria-label="Number" showStepControls type="number" />
      </Case>
      <Case name="adorned">
        <Input aria-invalid={invalid} aria-label="Adorned">
          <InputStart>@</InputStart>
          <InputEnd>.com</InputEnd>
        </Input>
      </Case>
      <Case name="textarea">
        <Textarea aria-invalid={invalid} aria-label="Textarea" />
      </Case>
      {(['inline-start', 'inline-end', 'block-start', 'block-end'] as const).map((align) => (
        <Case key={align} name={`group-${align}`}>
          <InputGroup>
            <InputGroupInput aria-invalid={invalid} aria-label={`Group ${align}`} />
            <InputGroupAddon align={align}>@</InputGroupAddon>
          </InputGroup>
        </Case>
      ))}
      {(['inline-start', 'inline-end', 'block-start', 'block-end'] as const).map((align) => (
        <Case key={align} name={`textarea-${align}`}>
          <InputGroup>
            <InputGroupTextarea aria-invalid={invalid} aria-label={`Textarea ${align}`} />
            <InputGroupAddon align={align}>Notes</InputGroupAddon>
          </InputGroup>
        </Case>
      ))}
      <Case name="select">
        <Select>
          <SelectTrigger aria-invalid={invalid} aria-label="Select">
            <SelectValue placeholder="Choose" />
          </SelectTrigger>
        </Select>
      </Case>
      <Case name="native-select">
        <NativeSelect aria-invalid={invalid} aria-label="Native select">
          <NativeSelectOption value="">Choose</NativeSelectOption>
        </NativeSelect>
      </Case>
      {(['outline', 'primary', 'secondary'] as const).flatMap((variant) =>
        ([false, true, 'indeterminate'] as const).map((checked) => (
          <Case key={`${variant}-${checked}`} name={`checkbox-${variant}-${checked}`}>
            <Checkbox
              aria-invalid={invalid}
              aria-label={`Checkbox ${variant} ${checked}`}
              defaultChecked={checked}
              variant={variant}
            />
          </Case>
        ))
      )}
      {(['default', 'card'] as const).map((variant) => (
        <Case key={variant} name={`radio-${variant}`}>
          <RadioGroup aria-invalid={invalid} aria-label={`Radio ${variant}`} defaultValue="one">
            <RadioGroupItem aria-invalid={invalid} value="one" variant={variant}>
              One
            </RadioGroupItem>
            <RadioGroupItem aria-invalid={invalid} value="two" variant={variant}>
              Two
            </RadioGroupItem>
          </RadioGroup>
        </Case>
      ))}
      <Case name="choicebox">
        <Choicebox aria-invalid={invalid} aria-label="Choicebox" defaultValue="one">
          <ChoiceboxItem aria-invalid={invalid} value="one">
            <ChoiceboxItemHeader>
              <ChoiceboxItemTitle>One</ChoiceboxItemTitle>
            </ChoiceboxItemHeader>
          </ChoiceboxItem>
          <ChoiceboxItem aria-invalid={invalid} value="two">
            <ChoiceboxItemHeader>
              <ChoiceboxItemTitle>Two</ChoiceboxItemTitle>
            </ChoiceboxItemHeader>
          </ChoiceboxItem>
        </Choicebox>
      </Case>
      <Case name="switch">
        <Switch aria-invalid={invalid} aria-label="Switch" />
      </Case>
      <Case name="combobox">
        <Combobox items={['One', 'Two']}>
          <ComboboxInput aria-invalid={invalid} aria-label="Combobox" />
        </Combobox>
      </Case>
      <Case name="legacy-combobox">
        <Combobox
          aria-invalid={invalid}
          aria-label="Legacy combobox"
          onChange={() => undefined}
          options={[{ label: 'One', value: 'one' }]}
        />
      </Case>
      <Case name="chips">
        <Combobox items={['One', 'Two']} multiple>
          <ComboboxChips>
            <ComboboxChipsInput aria-invalid={invalid} aria-label="Chips" />
          </ComboboxChips>
        </Combobox>
      </Case>
      <Case name="multi-select">
        <MultiSelect items={[{ label: 'One', value: 'one' }]}>
          <MultiSelectTrigger aria-invalid={invalid} aria-label="Multi-select">
            <MultiSelectValue />
          </MultiSelectTrigger>
        </MultiSelect>
      </Case>
      <Case name="otp">
        <InputOTP aria-invalid={invalid} aria-label="Verification code" maxLength={3}>
          <InputOTPGroup>
            {[0, 1, 2].map((index) => (
              <InputOTPSlot index={index} key={index} />
            ))}
          </InputOTPGroup>
        </InputOTP>
      </Case>
      {(['accent-outline', 'dashed', 'destructive-outline', 'inverse-outline', 'secondary-outline'] as const).map(
        (variant) => (
          <Case key={variant} name={`button-${variant}`}>
            <Button aria-invalid={invalid} variant={variant}>
              {variant}
            </Button>
          </Case>
        )
      )}
      <Case name="toggle">
        <Toggle aria-invalid={invalid} variant="outline">
          Toggle
        </Toggle>
      </Case>
      {(['neutral-outline', 'simple-outline'] as const).map((variant) => (
        <Case key={variant} name={`badge-${variant}`}>
          <Badge aria-invalid={invalid} render={<a href="#outline-audit" />} variant={variant}>
            {variant}
          </Badge>
        </Case>
      ))}
      <Case name="copy">
        <CopyButton aria-invalid={invalid} content="Example" variant="outline">
          Copy example
        </CopyButton>
      </Case>
      <Case name="calendar">
        <Calendar
          captionLayout="dropdown"
          defaultMonth={new Date('2026-12-01T12:00:00Z')}
          endMonth={new Date('2030-12-01T12:00:00Z')}
          startMonth={new Date('2020-01-01T12:00:00Z')}
        />
      </Case>
    </main>
  );
}

const root = document.querySelector('#root');
if (!root) {
  throw new Error('Missing outline fixture root');
}
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
);

'use client';

import type { HistoryEntry } from '@ui-sdk/react/history';
import { describeEntry, stageChanges } from '@ui-sdk/react/history';
import { elementOf, observe } from '@ui-sdk/react/observe';
import { History, Undo2 } from 'lucide-react';
import type { ComponentProps } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Rating, RatingStar } from '@/components/ui/sdk/rating';
import type { AgentSessionOptions } from '@/registry/base-nova/protoform/lib/ui-sdk/session';
import { createAgentSession } from '@/registry/base-nova/protoform/lib/ui-sdk/session';

type Session = ReturnType<typeof createAgentSession>;
type Preview = Awaited<ReturnType<typeof stageChanges>>;
interface Confirmation {
  finish: (approved: boolean) => void;
  message: string;
}

type ScoreProps = Pick<ComponentProps<typeof Rating>, 'value' | 'defaultValue' | 'onValueChange'> & {
  label: string;
  confirmation?: string;
  secret?: boolean;
  access: string;
};
function Score({ label, value, defaultValue, onValueChange, confirmation, secret, access }: ScoreProps) {
  return (
    <div className="space-y-2">
      <p className="font-medium">
        {label} <span className="ms-1 text-xs font-normal text-muted-foreground">{access}</span>
      </p>
      <Rating
        aria-label={label}
        data-agent-confirm={confirmation}
        data-agent-secret={secret}
        defaultValue={defaultValue}
        onValueChange={onValueChange}
        value={value}
      >
        {[1, 2, 3, 4, 5].map((star) => (
          <RatingStar aria-label={`${star} of 5 stars`} key={star} value={String(star)}>
            ★
          </RatingStar>
        ))}
      </Rating>
    </div>
  );
}
function Settings() {
  const [confidence, setConfidence] = useState(2);
  const [approval, setApproval] = useState(0);
  const [saved, setSaved] = useState('Not saved');
  return (
    <section aria-label="Sample record" className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="text-base font-semibold">Sample record</h2>
      <label className="block space-y-2">
        Human project name
        <Input aria-label="Human project name" defaultValue="Apollo" />
      </label>
      <Score
        access="Agent can set up to 4"
        label="Review confidence"
        onValueChange={(value, details) => {
          if (details.source === 'agent' && value === 5) {
            details.cancel();
            return;
          }
          setConfidence(value);
        }}
        value={confidence}
      />
      <Score
        access="Requires approval"
        confirmation="Approval level"
        label="Approval level"
        onValueChange={setApproval}
        value={approval}
      />
      <Score access="Write only" defaultValue={1} label="Secret score" secret />
      <section data-agent-hidden>
        <Score access="Hidden from agent" defaultValue={2} label="Private score" />
      </section>
      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        <Button onClick={() => setSaved(JSON.stringify({ confidence, approval }))} type="button">
          Save local record
        </Button>
        <output aria-label="Saved local record" className="font-mono text-xs break-all text-muted-foreground">
          {saved}
        </output>
      </div>
    </section>
  );
}

function confirmationFor(value: unknown, signal: AbortSignal, show: (request: Confirmation | null) => void) {
  return new Promise<boolean>((resolve) => {
    function finish(approved: boolean) {
      signal.removeEventListener('abort', cancel);
      show(null);
      resolve(approved);
    }
    function cancel() {
      finish(false);
    }
    if (signal.aborted || typeof value !== 'number') {
      resolve(false);
      return;
    }
    signal.addEventListener('abort', cancel, { once: true });
    show({ message: value === 0 ? 'Clear Approval level?' : `Set Approval level to ${value} of 5 stars?`, finish });
  });
}

type BrowserTool = Session['agent']['tools'][number] & {
  annotations: { readOnlyHint: boolean; untrustedContentHint: boolean; consequentialHint: boolean };
  execute: (...args: never[]) => Promise<unknown>;
};
export interface BrowserTools {
  registerTool: (tool: BrowserTool, options: { signal: AbortSignal }) => Promise<void> | void;
}

async function registerSessionTools(browser: BrowserTools, { agent, signal }: Session) {
  const registration: { ready: boolean } = { ready: false };
  function guard<Input>(execute: (input: Input, context: { signal: AbortSignal }) => unknown) {
    return async (input: Input, context?: { signal?: AbortSignal }) => {
      const call = context?.signal ? AbortSignal.any([signal, context.signal]) : signal;
      const unavailable = { ok: false, error: { step: 0, message: 'Agent tool unavailable.' } };
      if (!registration.ready || call.aborted) {
        return unavailable;
      }
      try {
        const response = await execute(input, { signal: call });
        return call.aborted ? unavailable : response;
      } catch {
        return unavailable;
      }
    };
  }
  const commands = { act: guard(agent.act), query: guard(agent.query), snapshot: guard(agent.snapshot) };
  await Promise.all(
    agent.tools.map(async (tool) => {
      const { name } = tool;
      if (name !== 'act' && name !== 'query' && name !== 'snapshot') {
        throw new Error('Unsupported tool');
      }
      await browser.registerTool(
        {
          ...tool,
          description:
            name === 'act'
              ? 'Set sample ratings with setValue and one integer from 0 to 5. Cannot save.'
              : tool.description,
          annotations: {
            readOnlyHint: name === 'snapshot',
            untrustedContentHint: true,
            consequentialHint: name === 'act',
          },
          execute: commands[name],
        },
        { signal }
      );
    })
  );
  registration.ready = true;
}

interface SessionProps {
  browser: BrowserTools | undefined;
  onStop: (message?: string) => void;
}

function useAgentSession({ onStop, browser }: SessionProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [history, setHistory] = useState<{ entries: readonly HistoryEntry[]; position: number }>({
    entries: [],
    position: 0,
  });
  const [activity, setActivity] = useState('No activity yet.');

  useEffect(() => {
    statusRef.current?.focus();
    const within = () => panelRef.current;
    const allow: AgentSessionOptions['allow'] = (step, { signal }) => {
      const [value] = step.args;
      return (
        !signal.aborted &&
        step.component === 'protoform-rating' &&
        step.action === 'setValue' &&
        step.args.length === 1 &&
        typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= 0 &&
        value <= 5 &&
        within()?.contains(elementOf(step.ref)) === true
      );
    };
    const current = createAgentSession({
      allow,
      history: { within },
      confirm: (step, { signal }) => confirmationFor(step.args[0], signal, setConfirmation),
    });
    const stopHistory = current.history.subscribe(() =>
      setHistory({ entries: current.history.entries(), position: current.history.position() })
    );
    const stopObserve = observe(
      ({ component, key, source }) => setActivity(JSON.stringify({ component, key, source }, null, 2)),
      { within }
    );
    let cancelled = false;
    queueMicrotask(async () => {
      try {
        if (browser && !cancelled) {
          await registerSessionTools(browser, current);
        }
        if (!cancelled) {
          setSession(current);
        }
      } catch {
        if (!cancelled) {
          current.dispose();
          onStop('Could not register all WebMCP tools. Try the local agent instead.');
        }
      }
    });
    return () => {
      cancelled = true;
      stopObserve();
      stopHistory();
      current.dispose();
    };
  }, [browser, onStop]);

  return { activity, confirmation, history, panelRef, session, statusRef };
}

export function AgentWorkbenchSession(props: SessionProps) {
  const { activity, confirmation, history, panelRef, session, statusRef } = useAgentSession(props);
  const rejectRef = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState('Run a command to inspect its result.');
  const [busy, setBusy] = useState<boolean>(false);
  const [skipped, setSkipped] = useState(0);

  function disable() {
    session?.dispose();
    props.onStop();
  }

  async function run(action: (current: Session) => unknown) {
    if (session === null) {
      return;
    }
    setBusy(true);
    setSkipped(0);
    let resultText: string;
    try {
      resultText = JSON.stringify(await action(session), null, 2);
    } catch (error) {
      resultText = error instanceof Error ? error.message : String(error);
    }
    if (!session.signal.aborted) {
      setBusy(false);
      setResult(resultText);
    }
  }
  function restore(action: (timeline: Session['history']) => Promise<unknown[]>) {
    return run(async (current) => {
      const missed = await action(current.history);
      if (!current.signal.aborted) {
        setSkipped(missed.length);
      }
      return missed;
    });
  }
  function setRating(ref: string, value: string | number) {
    return run((current) =>
      current.agent.act({ steps: [{ ref, action: 'setValue', args: [value] }] }, { signal: current.signal })
    );
  }
  const unavailable: boolean = session === null || busy;
  const mode = props.browser ? 'WebMCP agent enabled.' : 'Local agent enabled.';
  const activeStatus = busy ? 'Waiting for the agent…' : mode;
  const status = session === null ? 'Starting agent…' : activeStatus;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-y py-3" data-agent-hidden>
        <p aria-label="Agent status" className="font-medium" ref={statusRef} role="status" tabIndex={-1}>
          {status}
        </p>
        <Button onClick={disable} type="button" variant="outline">
          Disable agent
        </Button>
      </div>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <div className="min-w-0" ref={panelRef}>
          {session === null ? null : <Settings />}
        </div>
        <div className="min-w-0 space-y-5" data-agent-hidden>
          <section aria-label="Agent commands" className="space-y-3">
            <h2 className="text-base font-semibold">Try a change</h2>
            <div className="flex flex-wrap gap-2">
              <Button disabled={unavailable} onClick={() => setRating('Review confidence', 4)}>
                Fill sample
              </Button>
              <Button disabled={unavailable} onClick={() => setRating('Approval level', 3)} variant="outline">
                Request approval
              </Button>
              <Button
                disabled={unavailable || preview !== null}
                onClick={() =>
                  run(async (current) => {
                    const staged = await stageChanges(current.agent, [{ ref: 'Review confidence', value: 3 }]);
                    if (!current.signal.aborted) {
                      setPreview(staged);
                    }
                    return staged.applied;
                  })
                }
                variant="outline"
              >
                Preview suggestion
              </Button>
              <Button
                disabled={preview === null || busy}
                onClick={() =>
                  run(async (current) => {
                    const unrestored = await preview?.revert();
                    if (!current.signal.aborted) {
                      setPreview(null);
                    }
                    return unrestored;
                  })
                }
                variant="outline"
              >
                Revert preview
              </Button>
            </div>
            {preview === null ? null : (
              <p className="text-xs text-muted-foreground">
                Reverting restores the value from before this preview, even if you edited it.
              </p>
            )}
          </section>
          <section aria-label="Change history" className="space-y-3 border-y py-4">
            <h2 className="flex items-center gap-2 font-semibold">
              <History aria-hidden="true" className="size-4" /> Change history
            </h2>
            {history.entries.length === 0 ? (
              <p className="text-muted-foreground">Fill the sample or choose a star to see who made each edit.</p>
            ) : (
              <ol aria-live="polite" className="max-h-40 space-y-1 overflow-auto">
                {history.entries.map((entry, index) => (
                  <li className="text-sm" key={entry.id}>
                    {describeEntry(entry)}
                    {entry.reverted ? ' · Undone' : null}
                    {index >= history.position ? ' · After selected point' : null}
                  </li>
                ))}
              </ol>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={unavailable || history.position === 0}
                onClick={() => restore((timeline) => timeline.undoSource('agent'))}
                variant="outline"
              >
                <Undo2 aria-hidden="true" /> Undo agent edits
              </Button>
              <Button
                disabled={unavailable || history.position === 0}
                onClick={() => restore((timeline) => timeline.seek(0))}
                variant="outline"
              >
                Seek to start
              </Button>
              <Button
                disabled={unavailable || history.position === history.entries.length}
                onClick={() => restore((timeline) => timeline.seek(timeline.entries().length))}
                variant="outline"
              >
                Replay history
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Undo keeps later edits. Saved records and secrets stay as they are.
            </p>
            {skipped > 0 ? <p role="status">Changes not restored: {skipped}</p> : null}
          </section>
          <section aria-label="Access checks" className="space-y-3">
            <h2 className="font-semibold">Test the boundaries</h2>
            <div className="flex flex-wrap gap-2">
              <Button disabled={unavailable} onClick={() => setRating('Review confidence', 5)} variant="outline">
                Try refused value
              </Button>
              <Button
                disabled={unavailable}
                onClick={() => setRating('Human project name', 'Agent edit')}
                variant="outline"
              >
                Try Base UI edit
              </Button>
              <Button disabled={unavailable} onClick={() => setRating('Secret score', 3)} variant="outline">
                Fill secret
              </Button>
            </div>
          </section>
        </div>
      </div>
      <section aria-label="Agent diagnostics" className="space-y-3 border-t pt-4" data-agent-hidden>
        <div className="flex flex-wrap gap-2">
          <Button disabled={unavailable} onClick={() => run((current) => current.agent.snapshot())} variant="outline">
            Inspect UI
          </Button>
          <Button
            disabled={unavailable}
            onClick={() => run((current) => current.agent.query({ within: 'Review confidence' }))}
            variant="outline"
          >
            Find ratings
          </Button>
          <Button disabled={unavailable} onClick={() => run((current) => current.agent.tools)} variant="outline">
            Inspect tool schemas
          </Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <section aria-label="Tool result" className="min-w-0 space-y-2">
            <h2 className="font-medium">Tool result</h2>
            <pre className="max-h-60 overflow-auto rounded-lg bg-muted p-3 text-xs">{result}</pre>
          </section>
          <section aria-label="Observed activity" className="min-w-0 space-y-2">
            <h2 className="font-medium">Observed activity</h2>
            <pre className="overflow-auto rounded-lg bg-muted p-3 text-xs">{activity}</pre>
          </section>
        </div>
      </section>
      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            confirmation?.finish(false);
          }
        }}
        open={confirmation !== null}
      >
        <DialogContent data-agent-hidden initialFocus={rejectRef}>
          <div className="space-y-4 overflow-y-auto p-5">
            <DialogTitle className="me-6">Approve agent action</DialogTitle>
            <DialogDescription>{confirmation?.message}</DialogDescription>
            <p className="text-sm text-muted-foreground">You decide when to save the record.</p>
            <div className="grid gap-2 sm:flex sm:items-center sm:justify-end max-sm:[&_button]:h-10">
              <Button className="sm:me-auto" onClick={disable} variant="ghost">
                Stop agent
              </Button>
              <Button onClick={() => confirmation?.finish(false)} ref={rejectRef} variant="outline">
                Reject action
              </Button>
              <Button onClick={() => confirmation?.finish(true)}>Approve action</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

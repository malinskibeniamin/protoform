'use client';

import { Globe, Laptop, ShieldCheck } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { AgentWorkbenchSession, BrowserTools } from './agent-workbench-session';

export const client = 'only';

type Mode = 'local' | 'webmcp';

type Workbench =
  | { status: 'off'; message?: string }
  | { status: 'loading'; mode: Mode }
  | { status: 'active'; Session: typeof AgentWorkbenchSession; browser: BrowserTools | undefined };

async function loadSession() {
  try {
    const { AgentWorkbenchSession: Session } = await import('./agent-workbench-session');
    return Session;
  } catch {
    return null;
  }
}

function supportsWebMcp(context: unknown): context is BrowserTools {
  return (
    typeof context === 'object' &&
    context !== null &&
    'registerTool' in context &&
    typeof context.registerTool === 'function'
  );
}

export default function AgentWorkbench() {
  const [view, setView] = useState<Workbench>({ status: 'off' });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pendingRef = useRef<ReturnType<typeof loadSession> | null>(null);
  const stop = useCallback((message?: string) => {
    pendingRef.current = null;
    setView(message === undefined ? { status: 'off' } : { status: 'off', message });
    headingRef.current?.focus();
  }, []);

  const loading = view.status === 'loading' ? view.mode : null;

  async function toggle(mode: Mode) {
    if (loading === mode) {
      stop();
      return;
    }
    let browser: BrowserTools | undefined;
    if (mode === 'webmcp') {
      const context = 'modelContext' in document ? document.modelContext : undefined;
      if (!supportsWebMcp(context)) {
        setView({ status: 'off', message: 'WebMCP is unavailable in this browser. Try the local agent instead.' });
        return;
      }
      browser = context;
    }
    setView({ status: 'loading', mode });
    const request = loadSession();
    pendingRef.current = request;
    const Session = await request;
    if (pendingRef.current !== request) {
      return;
    }
    pendingRef.current = null;
    if (Session === null) {
      stop('Could not load the agent. Check your connection and reload this page.');
      return;
    }
    setView({ status: 'active', Session, browser });
  }

  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 text-sm sm:p-8" data-testid="agent-workbench">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight" ref={headingRef} tabIndex={-1}>
          UI SDK agent workbench
        </h1>
        <p className="max-w-prose text-muted-foreground">
          Review rating suggestions and undo agent edits without losing yours.
        </p>
      </header>
      {view.status === 'active' ? (
        <view.Session browser={view.browser} onStop={stop} />
      ) : (
        <section aria-label="Agent controls" className="space-y-4" data-agent-hidden>
          <div className="grid gap-4 sm:grid-cols-2">
            <section className="flex flex-col items-start gap-3 rounded-xl border bg-card p-5">
              <Laptop aria-hidden="true" className="size-5" />
              <h2 className="text-base font-semibold">Local session</h2>
              <p className="grow text-muted-foreground">
                Try the sample commands on this page. No tools are shared with your browser.
              </p>
              <Button disabled={loading === 'webmcp'} onClick={() => toggle('local')} type="button">
                {loading === 'local' ? 'Cancel activation' : 'Enable local agent'}
              </Button>
            </section>
            <section className="flex flex-col items-start gap-3 rounded-xl border bg-card p-5">
              <Globe aria-hidden="true" className="size-5" />
              <h2 className="text-base font-semibold">Browser session</h2>
              <p className="grow text-muted-foreground">
                Share snapshot, query and act with a WebMCP browser. It can read exposed UI SDK controls across the
                page.
              </p>
              <Button disabled={loading === 'local'} onClick={() => toggle('webmcp')} type="button" variant="outline">
                {loading === 'webmcp' ? 'Cancel activation' : 'Enable WebMCP agent'}
              </Button>
            </section>
          </div>
          {view.status === 'off' && view.message !== undefined ? (
            <p className="text-destructive" role="alert">
              {view.message}
            </p>
          ) : null}
          <div className="flex items-start gap-2 text-muted-foreground">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <div>
              <p aria-label="Agent status" className="font-medium text-foreground" role="status">
                {view.status === 'loading' ? 'Loading agent…' : 'Agent access is off.'}
              </p>
              <p>The agent can only edit ratings. You control saving. Stopping clears the sample and its history.</p>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

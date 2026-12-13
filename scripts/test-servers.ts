import type { ChildProcess } from 'node:child_process';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { resolveDeniedGroupSignal } from './process-group-permissions.ts';

const processColumns = /\s+/u;

interface TestServer {
  args: string[];
  buildArgs?: string[];
  command: string;
  cwd?: string;
  timeout: number;
  url: string;
}

function liveGroupMembers(pid: number) {
  const processes = execFileSync('ps', ['-axo', 'pgid=,pid=,stat='], {
    encoding: 'utf8',
    timeout: 2000,
  });
  return processes.split('\n').filter((line) => {
    const { 0: group, 2: state } = line.trim().split(processColumns);
    return Number(group) === pid && state !== undefined && !state.startsWith('Z');
  });
}

const signalGroup: (pid: number, signal: NodeJS.Signals | 0, deadline?: number) => Promise<boolean> = async (
  pid,
  signal,
  deadline = Date.now() + 1000
) => {
  try {
    process.kill(-pid, signal);
    return true;
  } catch (error) {
    if (!(error instanceof Error && 'code' in error)) {
      throw error;
    }
    if (error.code === 'ESRCH') {
      return false;
    }
    if (error.code !== 'EPERM') {
      throw error;
    }
    if (resolveDeniedGroupSignal(error, pid, liveGroupMembers(pid), Date.now(), deadline) === 'exited') {
      return false;
    }
    await delay(50);
    return signalGroup(pid, signal, deadline);
  }
};

async function waitForGroupExit(pid: number, deadline: number) {
  if ((await signalGroup(pid, 0)) && Date.now() < deadline) {
    await delay(50);
    await waitForGroupExit(pid, deadline);
  }
}

async function stop(child: ChildProcess) {
  if (!child.pid) {
    return;
  }
  const exited = child.exitCode === null && child.signalCode === null ? once(child, 'exit') : Promise.resolve();
  await signalGroup(child.pid, 'SIGTERM');
  await waitForGroupExit(child.pid, Date.now() + 5000);
  await signalGroup(child.pid, 'SIGKILL');
  await exited;
}

async function isReady(url: string) {
  try {
    const response1 = await fetch(url, { signal: AbortSignal.timeout(500) });
    return response1.ok;
  } catch (error) {
    return { error };
  }
}

async function waitForServer(child: ChildProcess, server: TestServer, signal?: AbortSignal) {
  const deadline = Date.now() + server.timeout;
  let failure: unknown;
  child.on('error', (error) => {
    failure = error;
  });
  const poll: () => Promise<void> = async () => {
    if (Date.now() >= deadline) {
      throw new Error(`Test server ${server.url} did not become ready within ${server.timeout}ms`);
    }
    signal?.throwIfAborted();
    if (failure || child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`Test server ${server.url} exited before readiness (${child.exitCode ?? child.signalCode})`, {
        cause: failure,
      });
    }
    const ready = await isReady(server.url);
    if (ready === true) {
      return;
    }
    await delay(100, undefined, signal ? { signal } : undefined);
    await poll();
  };
  await poll();
}

async function requireAvailable(url: string) {
  if ((await isReady(url)) === true) {
    throw new Error(`Refusing to reuse an existing test server at ${url}`);
  }
}

async function prepareServer(server: TestServer, signal?: AbortSignal) {
  signal?.throwIfAborted();
  await requireAvailable(server.url);
  if (!server.buildArgs) {
    return;
  }
  const build = spawn(server.command, server.buildArgs, { cwd: server.cwd, detached: true, stdio: 'inherit' });
  try {
    await once(build, 'exit', signal ? { signal } : undefined);
    if (build.exitCode !== 0) {
      throw new Error(`Test server ${server.url} build exited with code ${build.exitCode ?? build.signalCode}`);
    }
  } catch (error) {
    await stop(build);
    throw error;
  }
  await requireAvailable(server.url);
}

export async function startTestServers(servers: TestServer[], signal?: AbortSignal) {
  const children: ChildProcess[] = [];
  const close = async () => {
    await Promise.all(children.map(stop));
  };
  try {
    await servers.reduce<Promise<void>>(async (previous: Promise<void>, server) => {
      await previous;
      await prepareServer(server, signal);
      signal?.throwIfAborted();
      const child = spawn(server.command, server.args, { cwd: server.cwd, detached: true, stdio: 'inherit' });
      children.push(child);
      await waitForServer(child, server, signal);
    }, Promise.resolve());
    return close;
  } catch (error) {
    await close();
    throw error;
  }
}

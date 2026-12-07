/**
 * A start for a run of that workflow already working (`toRun`): the dispatcher names the run, the platform decides
 * whether it takes the start. It travels beside the input on the HTTP trigger, and only with `async` — a running
 * run returns its own result, not this call's.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { dispatchSubgraph } from '../sub-graph-executor.js';
import { installTestChildRunTransport, removeTestChildRunTransport } from './helpers/child-run-transport.js';

const ORIG: Record<string, any> = {};
beforeEach(() => {
  for (const k of ['EXECUTION_ID', 'ZIBBY_INPROCESS_SUBGRAPH']) ORIG[k] = process.env[k];
  installTestChildRunTransport();
  process.env.EXECUTION_ID = 'parent-1';
  process.env.ZIBBY_INPROCESS_SUBGRAPH = '0';
});
afterEach(() => {
  for (const [k, v] of Object.entries(ORIG)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  vi.unstubAllGlobals();
  removeTestChildRunTransport();
});

const json = (body: any, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

describe('dispatchSubgraph — toRun', () => {
  it('sends the named run beside the input and returns the platform\'s answer', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ data: { status: 'coalesced', runningExecutionId: 'run-7', jobId: null } }, 202));
    vi.stubGlobal('fetch', fetchMock);
    const out: any = await dispatchSubgraph('developer', { input: { item: '1' }, async: true, toRun: ' run-7 ' });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.toRun).toBe('run-7');
    expect(body.input).toEqual({ item: '1' });
    expect(out).toMatchObject({ status: 'coalesced', runningExecutionId: 'run-7' });
  });
  it('is absent when not named; a waiting (sync) call that names one is refused before anything is sent', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ data: { jobId: 'j1' } }));
    vi.stubGlobal('fetch', fetchMock);
    await dispatchSubgraph('developer', { input: {}, async: true });
    expect('toRun' in JSON.parse(fetchMock.mock.calls[0][1].body)).toBe(false);
    await expect(dispatchSubgraph('developer', { input: {}, toRun: 'run-7' })).rejects.toMatchObject({ code: 'INVALID_TO_RUN' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

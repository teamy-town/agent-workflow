/**
 * `injectedTools` on a node: which of the host's tools its model calls get (injected-tools.ts). The node's
 * declaration reaches every call, a call may restate it, the host is handed it, and a host option never overrides
 * an option the node or the call set.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import { WorkflowGraph } from '../graph.js';
import { invokeAgent, registerStrategy } from '../strategy-registry.js';
import { registerHostFacts } from '../host-facts.js';
import { readInjectedTools, nodeInjectedTools, injectedToolAllowed } from '../injected-tools.js';
import * as pkg from '../index.js';

afterEach(() => registerHostFacts(null));

describe('the one reader', () => {
  it('absent → null; without / only → trimmed, de-duplicated names', () => {
    expect(nodeInjectedTools({})).toBeNull();
    expect(readInjectedTools(undefined)).toBeNull();
    expect(nodeInjectedTools({ injectedTools: { without: [' a ', 'a'] } })).toEqual({ without: ['a'] });
    expect(nodeInjectedTools({ injectedTools: { only: [] } })).toEqual({ only: [] });
  });
  it('malformed is refused, naming the node', () => {
    for (const injectedTools of ['a', ['a'], {}, { without: ['a'], only: ['b'] }, { except: ['a'] }, { only: 'a' }, { only: [''] },
      { only: Array.from({ length: 33 }, (_, i) => `t${i}`) }]) {
      expect(() => nodeInjectedTools({ injectedTools }, 'read')).toThrow(/Node 'read' declares injectedTools/);
    }
  });
  it('allowed: no declaration → every tool; without → all but; only → just', () => {
    expect(injectedToolAllowed(null, 'x')).toBe(true);
    expect(injectedToolAllowed({ without: ['x'] }, 'x')).toBe(false);
    expect(injectedToolAllowed({ without: ['x'] }, 'y')).toBe(true);
    expect(injectedToolAllowed({ only: ['x'] }, 'x')).toBe(true);
    expect(injectedToolAllowed({ only: ['x'] }, 'y')).toBe(false);
  });
  it('is exported from the package entry', () => {
    expect(pkg.injectedToolAllowed).toBe(injectedToolAllowed);
    expect(pkg.INJECTED_TOOLS).toBe('injectedTools');
  });
});

describe('invokeAgent hands the declaration to the host and keeps explicit options', () => {
  function capture(name: string) {
    const seen: any = {};
    registerStrategy({ name, getName: () => name, canHandle: () => true,
      invoke: async (_p: string, opts: any) => { seen.opts = opts; return 'ok'; } } as any);
    return seen;
  }

  it('the host reads the call\'s declaration; its option turns a tool on only where the call did not set it', async () => {
    const seen = capture('injected-tools-host');
    const asked: any[] = [];
    registerHostFacts((request) => {
      asked.push(request.injectedTools);
      return { parts: [], options: { extraTool: injectedToolAllowed(request.injectedTools, 'extra_tool'), other: 1 } };
    });
    const state = { agentType: 'injected-tools-host' };
    await invokeAgent('t', { state }, { model: 'm', injectedTools: { without: ['extra_tool'] } });
    expect(asked[0]).toEqual({ without: ['extra_tool'] });
    expect(seen.opts.extraTool).toBe(false);
    await invokeAgent('t', { state }, { model: 'm' });
    expect(asked[1]).toBeNull();
    expect(seen.opts.extraTool).toBe(true);
    await invokeAgent('t', { state }, { model: 'm', extraTool: false, other: 2 });
    expect(seen.opts).toMatchObject({ extraTool: false, other: 2 });
  });

  it('a malformed call option is refused', async () => {
    capture('injected-tools-bad');
    registerHostFacts(() => ({ parts: [] }));
    await expect(invokeAgent('t', { state: { agentType: 'injected-tools-bad' } }, { model: 'm', nodeName: 'n', injectedTools: ['x'] }))
      .rejects.toThrow(/Node 'n' call option injectedTools/);
  });
});

describe('a node declaring injectedTools', () => {
  function graphWith(config: any) {
    const seen: any[] = [];
    const invoke = vi.fn(async (_p, _c, opts) => { seen.push(opts); return { raw: '{"ok":true}', structured: { ok: true } }; });
    const graph = new WorkflowGraph({ invokeAgent: invoke });
    graph.addNode('work', config);
    graph.setEntryPoint('work'); graph.addEdge('work', 'END');
    return { graph, seen };
  }

  it('code node: every call carries it; a call that restates it keeps its own', async () => {
    const { graph, seen } = graphWith({
      name: 'work', _isCustomCode: true, injectedTools: { without: ['extra_tool'] },
      async execute(ctx) {
        await ctx.invokeAgent({}, { prompt: 'read' });
        await ctx.invokeAgent({}, { prompt: 'finish', injectedTools: { only: ['extra_tool'] } });
        return { ok: true };
      },
    });
    await graph.run({}, {});
    expect(seen.map((o) => o.injectedTools)).toEqual([{ without: ['extra_tool'] }, { only: ['extra_tool'] }]);
  });

  it('prompt node: the call carries it; undeclared → no key', async () => {
    const out = z.object({ ok: z.boolean() });
    const declared = graphWith({ name: 'work', prompt: 'p', outputSchema: out, injectedTools: { only: [] } });
    await declared.graph.run({}, {});
    expect(declared.seen[0].injectedTools).toEqual({ only: [] });
    const plain = graphWith({ name: 'work', prompt: 'p', outputSchema: out });
    await plain.graph.run({}, {});
    expect('injectedTools' in plain.seen[0]).toBe(false);
  });

  it('serialize(): on the node config; a malformed one fails', () => {
    const out = z.object({ ok: z.boolean() });
    const graph = new WorkflowGraph();
    graph.addNode('a', { name: 'a', prompt: 'x', outputSchema: out, injectedTools: { without: ['extra_tool'] } });
    graph.setEntryPoint('a'); graph.addEdge('a', 'END');
    expect(graph.serialize().nodeConfigs.a.injectedTools).toEqual({ without: ['extra_tool'] });
    const bad = new WorkflowGraph();
    bad.addNode('a', { name: 'a', prompt: 'x', outputSchema: out, injectedTools: 'extra_tool' });
    bad.setEntryPoint('a'); bad.addEdge('a', 'END');
    expect(() => bad.serialize()).toThrow(/Node 'a' declares injectedTools/);
  });
});

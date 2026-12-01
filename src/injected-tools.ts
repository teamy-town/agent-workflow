/**
 * injected-tools.ts — the ONE reading of a node's `injectedTools` declaration.
 *
 * A host may add tools of its own to a model call (host-facts.ts). A node declares which of them its calls get:
 *
 *   graph.addNode('read', { ...readNode, injectedTools: { without: ['some_tool'] } });   // all but these
 *   graph.addNode('finish', { ...finishNode, injectedTools: { only: ['some_tool'] } });  // just these
 *
 * graph.ts hands it to every model call the node makes, below the call's own options (a call may restate it);
 * invokeAgent hands it to the host (HostFactsRequest.injectedTools), which asks `injectedToolAllowed` per tool;
 * serialize() writes it on the node's config. Absent → null → every tool the host adds.
 */

export const INJECTED_TOOLS = 'injectedTools';
export const INJECTED_TOOLS_MAX = 32;

export type InjectedTools = { without: string[] } | { only: string[] };

/** A declaration, checked; null when absent. Malformed is refused loudly, naming where it was declared. */
export function readInjectedTools(raw: any, where = 'injectedTools'): InjectedTools | null {
  if (raw === undefined || raw === null) return null;
  const shape = `${where}: expected { without: [tool names] } or { only: [tool names] }`;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${shape}.`);
  const keys = Object.keys(raw);
  if (keys.length !== 1 || !['without', 'only'].includes(keys[0])) throw new Error(`${shape}, exactly one of the two.`);
  const key = keys[0] as 'without' | 'only';
  const list = raw[key];
  if (!Array.isArray(list) || list.length > INJECTED_TOOLS_MAX) throw new Error(`${shape}, at most ${INJECTED_TOOLS_MAX} names.`);
  const names = list.map((n: any) => (typeof n === 'string' ? n.trim() : ''));
  if (names.some((n: string) => !n)) throw new Error(`${where}.${key}: every entry must be a non-empty tool name.`);
  return key === 'only' ? { only: [...new Set(names)] } : { without: [...new Set(names)] };
}

/** The node's declaration (see readInjectedTools). */
export function nodeInjectedTools(nodeConfig: any, nodeName?: string): InjectedTools | null {
  const raw = nodeConfig && typeof nodeConfig === 'object' ? nodeConfig[INJECTED_TOOLS] : undefined;
  return readInjectedTools(raw, `Node${nodeName ? ` '${nodeName}'` : ''} declares ${INJECTED_TOOLS}`);
}

/** Whether a call with this declaration gets the host's tool `name`. PURE. */
export function injectedToolAllowed(declaration: any, name: string): boolean {
  const d = readInjectedTools(declaration);
  if (!d) return true;
  return 'only' in d ? d.only.includes(name) : !d.without.includes(name);
}

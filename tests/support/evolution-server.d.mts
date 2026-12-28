type Instance = { name: string; state: string; number?: string | null; ownerJid?: string; webhook?: { url: string; events: string[] }; groupsIgnore?: boolean };
export function startEvolutionServer(options?: { port?: number }): Promise<{ instances: Map<string, Instance>; failures: Set<string>; messages: { instance: string; number: string; text: string }[]; url: string; close(): Promise<void> }>;

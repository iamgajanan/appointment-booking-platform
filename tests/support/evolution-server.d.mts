type Instance = { name: string; state: string; number?: string | null; ownerJid?: string; webhook?: { url: string; events: string[] }; groupsIgnore?: boolean };
export function startEvolutionServer(options?: { port?: number }): Promise<{ instances: Map<string, Instance>; failures: Set<string>; url: string; close(): Promise<void> }>;

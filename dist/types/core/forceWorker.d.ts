export interface ForceWorkerRequest {
    nodes: {
        id: string;
        x?: number;
        y?: number;
        pinned?: boolean;
    }[];
    links: {
        source: string;
        target: string;
    }[];
    seed: number;
    iterations: number;
    width: number;
    height: number;
}
export interface ForceWorkerResponse {
    positions: Record<string, {
        x: number;
        y: number;
    }>;
}
export declare const FORCE_WORKER_SOURCE: string;
/**
 * Run force layout in an inlined Blob worker. Returns null when Workers
 * are unavailable (headless, old browser) so caller falls back to sync.
 */
export declare function runForceInWorker(request: ForceWorkerRequest, timeoutMs?: number): Promise<ForceWorkerResponse | null>;

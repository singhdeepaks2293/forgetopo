import type { TopologyData } from "./types.js";
export interface ValidationResult {
    ok: boolean;
    errors: string[];
}
export declare function validateTopology(data: unknown): ValidationResult;
export declare class TopologyValidationError extends Error {
    readonly errors: string[];
    constructor(errors: string[]);
}
export declare function assertValidTopology(data: unknown): asserts data is TopologyData;

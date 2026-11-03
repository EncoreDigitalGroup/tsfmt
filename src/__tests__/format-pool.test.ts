/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {ConfigDefaults, DEFAULT_PARALLEL_WORKERS} from "../core";
import {formatFilesInParallel, getParallelWorkerCount, MINIMUM_PARALLEL_FILES} from "../format-pool";

type WorkerBehavior = "success" | "format-error" | "worker-error" | "worker-exit" | "bad-ready";

class TestWorker {
    terminated = false;

    private readonly listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

    constructor(private readonly behavior: WorkerBehavior = "success") {}

    addEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
        const listeners = this.listeners.get(type) ?? new Set<EventListenerOrEventListenerObject>();
        listeners.add(listener);
        this.listeners.set(type, listeners);
    }

    private dispatch(type: string, event: Event): void {
        for (const listener of this.listeners.get(type) ?? []) {
            if (typeof listener === "function") {
                listener(event);
            } else {
                listener.handleEvent(event);
            }
        }
    }

    postMessage(message: { type: string; filePath?: string }): void {
        queueMicrotask(() => {
            if (message.type === "init") {
                if (this.behavior === "worker-error") {
                    this.dispatch("error", Object.assign(new Event("error"), {message: "worker failed"}));
                } else if (this.behavior === "worker-exit") {
                    this.dispatch("close", new Event("close"));
                } else {
                    this.dispatch(
                        "message",
                        {data: {type: this.behavior === "bad-ready" ? "unexpected" : "ready"}} as MessageEvent
                    );
                }

                return;
            }

            if (this.behavior === "worker-error") {
                this.dispatch("error", Object.assign(new Event("error"), {message: "worker failed"}));
            } else if (this.behavior === "worker-exit") {
                this.dispatch("close", new Event("close"));
            } else {
                this.dispatch("message", {data: {type: "start", filePath: message.filePath}} as MessageEvent);
                this.dispatch("message", {
                    data: {
                        type: "result",
                        filePath: message.filePath,
                        changed: this.behavior !== "format-error",
                        error: this.behavior === "format-error" ? "format failed" : undefined,
                    },
                } as MessageEvent);
            }
        });
    }

    removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
        this.listeners.get(type)?.delete(listener);
    }

    terminate(): void {
        this.terminated = true;
    }
}

describe("format pool", () => {
    it("uses the configured worker limit", () => {
        const files = ["a.ts", "b.ts", "c.ts", "d.ts"];
        const config = ConfigDefaults.getDefaultConfig();

        expect(DEFAULT_PARALLEL_WORKERS).toBe(3);
        expect(getParallelWorkerCount(files, config)).toBe(3);

        expect(getParallelWorkerCount(files, {
            ...config,
            parallel: {workers: 2},
        })).toBe(2);

        expect(getParallelWorkerCount(["a.ts"], config)).toBe(1);
    });

    it("keeps small batches serial", () => {
        expect(MINIMUM_PARALLEL_FILES).toBe(4);
    });

    it("initializes configured workers, schedules the shared queue, and terminates them", async () => {
        const files = ["a.ts", "b.ts", "c.ts", "d.ts"];
        const config = {...ConfigDefaults.getDefaultConfig(), parallel: {workers: 2}};
        const workers: TestWorker[] = [];
        const starts: string[] = [];
        const results = await formatFilesInParallel(
            files,
            config,
            false,
            filePath => starts.push(filePath),
            () => {
                const worker = new TestWorker();
                workers.push(worker);

                return worker as unknown as Worker;
            }
        );

        expect(workers).toHaveLength(2);
        expect(starts).toEqual(files);
        expect([...results].sort((left, right) => left.filePath.localeCompare(right.filePath)))
            .toEqual(files.map(filePath => ({filePath, changed: true, error: undefined})));
        expect(workers.every(worker => worker.terminated)).toBe(true);
    });

    it("uses the real worker factory and default termination", async () => {
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), "format-pool-real-"));
        const filePath = path.join(directory, "value.ts");
        fs.writeFileSync(filePath, "const value = 1;", "utf-8");
        try {
            const [result] = await formatFilesInParallel(
                [filePath],
                {
                    ...ConfigDefaults.getDisabledConfig(),
                    parallel: {workers: 1},
                },
                true,
                () => undefined
            );

            expect(result).toEqual({filePath, changed: false, error: undefined});
        } finally {
            fs.rmSync(directory, {recursive: true, force: true});
        }
    });

    it("returns format errors from worker result messages", async () => {
        const worker = new TestWorker("format-error");
        const [result] = await formatFilesInParallel(
            ["broken.ts"],
            {
                ...ConfigDefaults.getDefaultConfig(),
                parallel: {workers: 1},
            },
            false,
            () => undefined,
            () => worker as unknown as Worker
        );

        expect(result).toEqual({filePath: "broken.ts", changed: false, error: "format failed"});
        expect(worker.terminated).toBe(true);
    });

    it("rejects a worker error and cleans up every created worker", async () => {
        const workers: TestWorker[] = [];
        const promise = formatFilesInParallel(
            ["a.ts", "b.ts"],
            {
                ...ConfigDefaults.getDefaultConfig(),
                parallel: {workers: 2},
            },
            false,
            () => undefined,
            () => {
                const worker = new TestWorker("worker-error");
                workers.push(worker);

                return worker as unknown as Worker;
            }
        );

        await expect(promise).rejects.toThrow("worker failed");
        expect(workers).toHaveLength(2);
        expect(workers.every(worker => worker.terminated)).toBe(true);
    });

    it("rejects a worker exit before a response", async () => {
        const worker = new TestWorker("worker-exit");

        await expect(formatFilesInParallel(
            ["a.ts"],
            {
                ...ConfigDefaults.getDefaultConfig(),
                parallel: {workers: 1},
            },
            false,
            () => undefined,
            () => worker as unknown as Worker
        )).rejects.toThrow("Format worker exited before responding");

        expect(worker.terminated).toBe(true);
    });

    it("rejects an unexpected worker initialization message", async () => {
        const worker = new TestWorker("bad-ready");

        await expect(formatFilesInParallel(
            ["a.ts"],
            {
                ...ConfigDefaults.getDefaultConfig(),
                parallel: {workers: 1},
            },
            false,
            () => undefined,
            () => worker as unknown as Worker
        )).rejects.toThrow("Format worker failed to initialize");

        expect(worker.terminated).toBe(true);
    });

    it("terminates workers already created when construction fails", async () => {
        const first = new TestWorker();
        let creations = 0;

        await expect(formatFilesInParallel(
            ["a.ts", "b.ts"],
            {
                ...ConfigDefaults.getDefaultConfig(),
                parallel: {workers: 2},
            },
            false,
            () => undefined,
            () => {
                creations++;

                if (creations === 1) {
                    return first as unknown as Worker;
                }

                throw new Error("worker construction failed");
            }
        )).rejects.toThrow("worker construction failed");

        expect(first.terminated).toBe(true);
    });
});
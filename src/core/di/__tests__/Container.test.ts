/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {describe, expect, it} from "bun:test";
import {Container} from "../Container";

type Factory = () => { value: string };

describe("Container", () => {
    it("supports metadata injection, automatic dependency resolution, and the Container dependency", () => {
        class Dependency {
            readonly value = "dependency";
        }

        class Injected {
            constructor(readonly dependency: Dependency, readonly container: Container) {}
        }

        const Decorated = Container.inject("Dependency", "Container")(Injected);
        const container = new Container();
        const dependency = new Dependency();
        container.register("Dependency", dependency);
        container.singleton(Decorated);

        const resolved = container.resolve<Injected>("Injected");
        expect(resolved.dependency).toBe(dependency);
        expect(resolved.container).toBe(container);
    });

    it("constructs Rule classes with the container and constructs classes with no dependencies", () => {
        class ExampleRule {
            constructor(readonly container: Container) {}
        }

        class PlainService {
            readonly value = 42;
        }

        const container = new Container();
        container.singleton(ExampleRule);
        container.singleton(PlainService);
        expect(container.resolve<ExampleRule>("ExampleRule").container).toBe(container);
        expect(container.resolve<PlainService>("PlainService").value).toBe(42);
    });

    it("supports named instances, factories, generic registrations, and singleton caching", () => {
        const container = new Container();
        const instance = {value: 1};
        container.register("instance", instance);
        expect(container.has("instance")).toBe(true);
        expect(container.resolve<typeof instance>("instance")).toBe(instance);

        let factoryCalls = 0;

        container.singleton("factory", () => {
            factoryCalls++;

            return {value: factoryCalls};
        });

                expect(container.resolve<{ value: number }>("factory")).toEqual({value: 1});
                expect(container.resolve<{ value: number }>("factory")).toEqual({value: 1});
        expect(factoryCalls).toBe(1);

        const genericInstance = {value: "generic"};
                container.singleton<{ value: string }>(genericInstance);
                expect(container.resolve<{ value: string }>("{value: string}")).toBe(genericInstance);

        const namedFactory = () => ({value: "named"});
        const factoryContainer = new Container();
        factoryContainer.singleton<Factory>(namedFactory);
        expect(factoryContainer.resolve<ReturnType<Factory>>("Factory")).toEqual({value: "named"});
    });

    it("supports generic resolve and registration syntax, has checks, and clear", () => {
        class GenericService {
            readonly value = "generic";
        }

        const container = new Container();
        container.singleton<GenericService>(new GenericService());
        expect(container.resolve<GenericService>()).toBeInstanceOf(GenericService);
        expect(container.has("GenericService")).toBe(true);
        container.clear();
        expect(container.has("GenericService")).toBe(false);
        expect(() => container.resolve<GenericService>("GenericService")).toThrow("Service 'GenericService' not found");
    });

    it("reports undefined services and factories instead of returning them", () => {
        const container = new Container() as Container & {
            services: Map<string, unknown>;
            factories: Map<string, unknown>;
            singletons: Map<string, unknown>;
        };

        container.services.set("undefined-service", undefined);
        container.factories.set("undefined-factory", undefined);
        container.singletons.set("undefined-singleton", undefined);
        expect(() => container.resolve("undefined-service")).toThrow(
            "Service 'undefined-service' found but is undefined"
        );

        expect(() => container.resolve("undefined-factory")).toThrow(
            "Factory for service 'undefined-factory' found but is undefined"
        );

        expect(() => container.resolve("undefined-singleton")).toThrow(
            "Service 'undefined-singleton' found but is undefined"
        );
    });

    it("reports malformed generic call sites", () => {
        const container = new Container();
        expect(() => container.resolve()).toThrow("Cannot extract type name from resolve call");
        expect(() => container.singleton({value: true})).toThrow("Cannot extract type name from singleton call");
    });

    it("reports missing stacks and continues past unreadable stack frames", () => {
        const container = new Container();
        const originalError = globalThis.Error;
        const replaceError = (stack: string | undefined): void => {
            const FakeError = function (message?: string): { message?: string; stack?: string } {
                return {message, stack};
            } as unknown as typeof Error;

            FakeError.prototype = originalError.prototype;
            (globalThis as any).Error = FakeError;
        };
        try {
            replaceError(undefined);
            expect(() => (container as any).extractGenericTypeName()).toThrow("Cannot determine type name from stack");
            expect(() => (container as any).extractGenericTypeNameForRegistration()).toThrow(
                "Cannot determine type name from stack"
            );

            replaceError("Error\n    at Container.resolve (missing.ts:1:1)\n    at external (missing.ts:2:1)");
            expect(() => (container as any).extractGenericTypeName()).toThrow(
                "Cannot extract type name from resolve call"
            );

            replaceError("Error\n    at Container.singleton (missing.ts:1:1)\n    at external (missing.ts:2:1)");
            expect(() => (container as any).extractGenericTypeNameForRegistration()).toThrow(
                "Cannot extract type name from singleton call"
            );
        } finally {
            (globalThis as any).Error = originalError;
        }
    });
});
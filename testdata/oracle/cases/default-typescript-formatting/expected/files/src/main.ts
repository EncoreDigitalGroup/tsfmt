import {a} from "./a";
import {b} from "./b";

export const alpha = "a";

export class Example {
    private value = "value"

    constructor() {
    }

    public method() {
        return a + b;
    }
}

export const result = new Example().method();
export const zed = "z";
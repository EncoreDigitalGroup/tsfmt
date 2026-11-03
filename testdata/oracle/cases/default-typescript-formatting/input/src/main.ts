import {b} from "./b"
import {a} from "./a"

export const zed = "z"
export const alpha = "a"

export class Example {
    public method() {
        return a + b
    }

    private value = "value"

    constructor() {
    }
}

export const result = new Example().method()

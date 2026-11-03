import {zeta} from "./cycle-b"
import {alpha} from "./cycle-a"

/**
 * A single-line doc block that the rule can consolidate.
 */
@sealed
export class SourceCorpus {
    private value = 'café'
    public constructor(private readonly label: string, ...rest: string[]) {
        this.value = `${label}: ${rest.join("|")}`
    }
    public render({name, count}: {name: string; count: number}): string {
        const pattern = /[{}()[\]]+/g
        const values = {name, count, pattern}
        const template = `literal braces {${name}} and café`
        const joined = values.name && values.count > 0 || false
        return `${template} ${joined ? zeta : alpha}`
    }
}

function sealed(target: Function): void {
    Object.freeze(target)
}

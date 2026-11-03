import {SourceCorpus} from "./source-corpus";

export function Component({name}: { name: string }) {
    const value = new SourceCorpus(name, "é").render({name, count: 1});

    return (
        <Panel
            title='café'
            data-value={value}
        >
            <Label>{`text {${name}}`}</Label>
            <Button
                onClick={() => value}
            />
        </Panel>
    );
}
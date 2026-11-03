import {tsfmt} from "tsfmt";

export default tsfmt({
    paths: {include: ["src/existing.ts"]},
    indexGeneration: {
        enabled: true,
        directories: ["src/existing.ts"],
        options: {recursive: true},
        updateMainIndex: false,
    },
    codeStyle: {enabled: false},
    imports: {enabled: false},
    sorting: {enabled: false},
    spacing: {enabled: false},
    packageJson: {enabled: false},
    tsConfig: {enabled: false},
});

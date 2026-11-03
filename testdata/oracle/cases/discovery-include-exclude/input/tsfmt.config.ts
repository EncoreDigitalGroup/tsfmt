import {tsfmt} from "tsfmt";

export default tsfmt({
    paths: {
        include: ["skip/keep.ts", "build/pkg/hidden.ts"],
        exclude: ["tsfmt.config.ts", "skip/**"],
    },
    indexGeneration: {enabled: false},
    codeStyle: {enabled: true},
    imports: {enabled: false},
    sorting: {enabled: false},
    spacing: {enabled: false},
    packageJson: {enabled: false},
    tsConfig: {enabled: false},
});

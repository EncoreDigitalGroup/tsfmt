import {tsfmt} from "tsfmt";

export default tsfmt({
    indexGeneration: {
        enabled: true,
        directories: ["src"],
        options: {recursive: true},
        updateMainIndex: true,
    },
    codeStyle: {enabled: false},
    imports: {enabled: false},
    sorting: {enabled: false},
    spacing: {enabled: false},
    packageJson: {enabled: false},
    tsConfig: {enabled: false},
});

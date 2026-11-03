import {tsfmt} from "tsfmt";

export default tsfmt({
    paths: {exclude: ["tsfmt.config.ts"]},
    indexGeneration: {enabled: false},
    codeStyle: {enabled: false},
    imports: {enabled: false},
    sorting: {enabled: false},
    spacing: {enabled: false},
    packageJson: {enabled: true, indentation: 2},
    tsConfig: {enabled: true, indentation: 2},
});

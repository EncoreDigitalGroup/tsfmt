/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */
import {tsfmt} from "./src";

export default tsfmt({
    imports: {
        enabled: true,
    },
    indexGeneration: {
        enabled: true,
        directories: ["src/core/formatters/rules/style"],
        updateMainIndex: false,
    },
    paths: {
        exclude: [
            "scripts/tsfmt-bin.js",
            "testdata/oracle/cases/**/input/**",
            "testdata/oracle/cases/**/expected/**",
        ],
    },
});
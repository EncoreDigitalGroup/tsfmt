import {tsfmt} from "tsfmt";

export default tsfmt({
    paths: {exclude: ["tsfmt.config.ts"]},
    restrictions: {
        imports: [
            {
                files: ["src/**/*.ts"],
                forbid: [{pattern: "@/**"}],
            },
        ],
    },
});

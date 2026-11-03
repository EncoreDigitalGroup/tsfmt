import {tsfmt, FormatterOrder} from "tsfmt";

export default tsfmt({
    paths: {exclude: ["tsfmt.config.ts"]},
    parallel: {workers: 1},
    formatterOrder: 1 as unknown as FormatterOrder[],
});

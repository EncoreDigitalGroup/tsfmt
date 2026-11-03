import {tsfmt, FormatterOrder} from "tsfmt";

export default tsfmt({
    paths: {exclude: ["tsfmt.config.ts"]},
    formatterOrder: 1 as unknown as FormatterOrder[],
});

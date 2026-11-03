/*
 * Copyright (c) 2026. Encore Digital Group.
 * All Rights Reserved.
 */

/** Convert a filesystem path or path-bearing diagnostic to POSIX separators for stable CLI output. */
export function toPosixPath(value: string): string {
    return value.replace(/\\/g, "/");
}

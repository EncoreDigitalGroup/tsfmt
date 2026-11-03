export function helper(value) {
    const regex = /[{}()[\]]+/g;
    const template = `value: ${value}`;
    return {regex, template};
}
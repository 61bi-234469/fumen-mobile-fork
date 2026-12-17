// The app's own share URL carries only `d`: the opened page applies its own screen settings, and a tree travels
// as #TREE= in the pages (?screen=/?tree=/?treeView= are still read for older URLs)
export const buildShareUrl = (encoded: string): string => {
    const params = new URLSearchParams();
    params.set('d', `v115@${encoded}`);
    return `${window.location.origin}${window.location.pathname}#?${params.toString()}`;
};

// The size budget of the built HTML files (ARCHITECTURE 6): the one place these numbers live. Node only.

/**
 * Bytes. The release HTML gives a warning over releaseWarn and fails the build over releaseFail; the debug HTML
 * fails over debugFail.
 * @type {Readonly<{ releaseWarn: number, releaseFail: number, debugFail: number }>}
 */
export const SIZE_BUDGET = Object.freeze({ releaseWarn: 1400000, releaseFail: 1800000, debugFail: 6000000 });

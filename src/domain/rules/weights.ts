// The tiers of the score. Each outweighs everything below it, so that the generator settles the
// rules in the order of the design (§3.8): a hard must is never traded for anything, a shift left
// uncovered is traded only for a hard must, and so on down to the warnings. `weights.test.ts` holds
// the inequalities that keep this order.

/** Score of one broken hard must (M2, M4, M9, M11, W4c) or one person too many on a shift (M1). */
export const HARD = 1e9;
/** Score of one missing person on a shift (M1). */
export const GAP = 1e7;
/** Score of one hour below the working-time fund (M6). */
export const BELOW_FPD = 1e5;
/**
 * Score of a warning that has no weight of its own (ruling R24): each finding of M10, each weekend
 * shift below the minimum (M12), and each rest from 8 h up to 11 h that the next rest makes up
 * (M2). A warning adds no must unit.
 */
export const WARNING = 30;

/** Score of one hour above the person's FPD (W1, overtime). */
export const OVERTIME_PER_HOUR = 10;

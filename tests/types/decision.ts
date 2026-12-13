import type { ExtractedPost } from '../../src/sites/linkedin/post';
import type { FilterSettings } from '../../src/features/linkedin/types';
import { decidePostVisibility } from '../../src/features/linkedin/decision';

declare const extracted: ExtractedPost;
declare const settings: FilterSettings;
decidePostVisibility(extracted.facts, settings, 0);
// @ts-expect-error Evaluation takes no element handles.
decidePostVisibility(extracted.handle, settings, 0);
// @ts-expect-error The complete extraction record is not a set of facts.
decidePostVisibility(extracted, settings, 0);
const mixed = { ...extracted.facts, ...extracted.handle };
// @ts-expect-error Even a variable with all the fact fields cannot carry a root.
decidePostVisibility(mixed, settings, 0);

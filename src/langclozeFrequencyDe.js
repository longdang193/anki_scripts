// Compatibility media name for older synchronized rotation modules.
// The current rotation asset contains the licensed corpus directly.
import { getFrequencyRanks } from "./_langclozeRotation.js";
export const rankedWords = [...getFrequencyRanks().keys()];

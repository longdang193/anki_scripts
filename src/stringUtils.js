/**
 * @meta
 * name: stringUtils
 * type: utility
 * domain: shared
 * responsibility:
 *   - Shared string manipulation utilities
 *   - Re-exports regex escaping from domUtils for convenience
 * inputs:
 *   - Strings
 * outputs:
 *   - Processed strings, utilities for string manipulation
 * deploymentTarget: collection.media
 * mediaFiles:
 *   - _stringUtils.js
 * tags:
 *   - string-manipulation
 *   - shared-utilities
 * lifecycle:
 *   status: active
 */

/**
 * Re-export escapeRegExp from domUtils for convenience.
 * This allows importing string utilities separately if needed.
 */
export { escapeRegExp } from "./_domUtils.js";


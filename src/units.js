'use strict';

/*
 * Distances, in whichever unit the stat block prints them.
 *
 * German stat blocks are written in metres, Foundry's dnd5e stores feet
 * unless a world is set to metric - and the world this was built against is
 * not. So metres are converted on the way in, and nothing downstream has to
 * know which language the text was.
 *
 * The conversion is the one the rules themselves use: 5 ft is 1.5 m. That is
 * not the physical 1.524, and using the physical one would turn a clean 9 m
 * into 29.5 ft. Every distance in the printed tables comes out whole:
 *
 *   1.5 m -> 5 ft     9 m -> 30 ft     18 m -> 60 ft
 *     3 m -> 10 ft   12 m -> 40 ft     45 m -> 150 ft
 */

const FEET_PER_METRE = 10 / 3;

/** The units a distance may carry, for use inside a larger pattern. */
const UNIT = "ft\\.?|feet|foot|'|m\\.?|meter|metern|meters|metres";

/** "1,5" and "1.5" are the same number; German writes the comma. */
function number(raw) {
  if (raw === null || raw === undefined) return null;
  const n = Number(String(raw).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** True when this unit word means metres. */
function isMetric(unit) {
  return !!unit && /^m/i.test(String(unit).trim());
}

/**
 * A distance in feet.
 *
 * `metricDefault` decides what a bare number means. mythical.ink prints
 * "Geschwindigkeit: 3" with no unit at all, and in a German stat block that
 * is 3 metres, not 3 feet - read as feet the Aboleth would crawl at half a
 * pace instead of its proper ten.
 */
function toFeet(raw, unit, metricDefault) {
  const n = number(raw);
  if (n === null) return null;
  const metric = unit ? isMetric(unit) : !!metricDefault;
  return metric ? Math.round(n * FEET_PER_METRE) : n;
}

module.exports = { toFeet, number, isMetric, UNIT, FEET_PER_METRE };
